// node Tools/verify-reading.mjs [--feed-json sanitized-feed.json] [report.json]
// The community /feed can have a different English chart from /edition.json.
// Re-fetch only public publisher pages. Never persist page content or credentials.
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {parseArgs} from 'node:util'
import {resolve} from 'node:path'
import {target} from '../Service/live.mjs'
import {validPublishedEdition} from '../Service/published.mjs'
import {primaryPage,validReadingSources} from '../Service/feeds/reading.mjs'
import {validText} from '../Service/feeds/text.mjs'
import {probe} from '../Service/edge/probe.mjs'

const {values,positionals}=parseArgs({options:{'feed-json':{type:'string'}},allowPositionals:true})
assert.ok(positionals.length<=1,'Specify at most one report path')
const snapshot=values['feed-json']
if(snapshot&&positionals[0])assert.notEqual(resolve(snapshot),resolve(positionals[0]),'Choose a separate report path')
async function published(){
  const endpoint=process.env.NEWSMAN_ENDPOINT??JSON.parse(await readFile(new URL('../.build-live/cloud/newsman-cloud.json',import.meta.url),'utf8')).endpoint
  target(endpoint)
  const r=await fetch(endpoint+'/edition.json',{redirect:'error',signal:AbortSignal.timeout(20000)})
  assert.ok(r.ok,'Cannot read the published edition')
  const edition=await r.json()
  assert.equal(createHash('sha256').update(edition.payload).digest('hex'),edition.digest)
  const feed=JSON.parse(edition.payload)
  assert.ok(validPublishedEdition(feed))
  return feed
}
async function community(path){
  const feed=JSON.parse(await readFile(path,'utf8'))
  assert.ok(feed.editionOrigin==='live'&&Number.isFinite(Date.parse(feed.updatedAt))&&
    feed.editionStatus?.lastSuccessAt===feed.updatedAt&&Array.isArray(feed.stories)&&
    Array.isArray(feed.top)&&feed.top.every(id=>/^feed-[0-9a-f]{24}$/.test(id)),'Expected a live /feed snapshot')
  // Only genuine media records may lose the community discriminator.
  // primaryPage still checks the URL-derived ID, source, review and original link.
  const personal=['owner','userID','author','originalID','original','linkShared','forwardedBy','submittedBy']
  const stories=feed.stories.filter(s=>s?.kind==='media'&&!s.format&&personal.every(k=>s[k]==null))
    .map(({kind,...story})=>story)
  return {...feed,stories}
}
const feed=snapshot===undefined?await published():await community(snapshot)
assert.ok(feed.editionStatus.reading,'Edition predates the reading checks')
const top=feed.top.map(row=>typeof row==='string'?row:row.id)
const english=feed.stories.filter(s=>s.englishRank!=null)
assert.ok(top.length<=10&&new Set(top).size===top.length&&
  new Set(feed.stories.map(s=>s.id)).size===feed.stories.length&&
  english.every(s=>Number.isInteger(s.englishRank)&&s.englishRank>=1&&s.englishRank<=10)&&
  new Set(english.map(s=>s.englishRank)).size===english.length,'Invalid or duplicate headline ranks')
const readings=new Map()
function measure(page){
  if(!readings.has(page.url))readings.set(page.url,(async()=>{
    let status
    const size=await probe(page,async(url,options)=>{
      const response=await fetch(url,options)
      status=response.status
      return response
    })
    return {source:page.source,status:status??'unreachable',...size}
  })())
  return readings.get(page.url)
}
const entries=feed.stories.filter(s=>s.englishRank||top.includes(s.id)||s.readingSources?.length)
const rows=new Array(entries.length)
let next=0
async function run() {
  while(next<entries.length){
    const index=next++
    const story=entries[index]
    const {id,source,englishRank,fullText}=story
    const global=top.indexOf(id)+1
    const main=primaryPage(story)
    const pages=[]
    if(main&&fullText&&validText(fullText,story))pages.push({source,status:'licensed',paragraphs:fullText.paragraphs.length,characters:fullText.paragraphs.join('').length})
    else if(main)pages.push(await measure(main))
    if(main&&story.readingSources&&validReadingSources(story,Date.parse(feed.updatedAt))){
      for(const alternate of story.readingSources)pages.push(await measure(alternate))
    }
    const result=pages.find(p=>p.paragraphs>0)
    rows[index]={id,global:global||undefined,english:englishRank,source,pages,actual:result?.source??null,readable:!!result}
  }
}
await Promise.all(Array.from({length:4},run))
const board=key=>rows.filter(row=>row[key]&&row.readable).length
const report={input:snapshot===undefined?'/edition.json':'/feed',publicRules:feed.editionStatus.publicRules,
  checkedAt:new Date().toISOString(),updatedAt:feed.updatedAt,homeSince:feed.editionStatus.homeSince,
  homeRefreshAfter:feed.editionStatus.homeRefreshAfter,cloud:feed.editionStatus.reading,global:board('global'),
  english:board('english'),usedAlternative:rows.filter(row=>row.actual&&row.source!==row.actual).length,
  method:'Fresh editor network requests with the detached reader. Page script and external loads disabled. Not a phone test.',rows}
if(positionals[0])await writeFile(positionals[0],JSON.stringify(report,null,2)+'\n')
console.table(rows.map(({global,english,source,actual,pages})=>({global,english,source,actual,
  attempts:pages.map(p=>p.status+'/'+(p.paragraphs??0)).join(', ')})))
console.log(report.updatedAt,report.global,report.english,report.usedAlternative)
if(report.global!==10||report.english!==10)process.exitCode=2
