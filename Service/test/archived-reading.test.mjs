import test from 'node:test'
import assert from 'node:assert/strict'
import {Store} from '../store.mjs'
import {articleID} from '../feeds/parse.mjs'
import {validWire} from '../feeds/wire.mjs'
import {readingReports,sameEventReports} from '../edge/event-match.mjs'
import {validReadingSources,reference} from '../feeds/reading.mjs'
import {eventKey} from '../edge/breaking.mjs'

const now=Date.now()-5000
const ago=minutes=>new Date(now-minutes*60000).toISOString()
const review={sourceStatus:'matched',safety:'passed',status:'uncertain'}
const headline='US hit military targets in Cuba, says Trump'
const updated='Trump says US fighter jets dropped 32 bombs on Cuba'
const slug='trump-says-us-launched-precision-strike-against-cuba'
const report=(source,url,title,age)=>({
  id:articleID(url),publishedAt:ago(age),title,summary:'An independently reported account of the announcement.',
  source,url,topic:'国际',region:'全球'
})
const wire=report('Euronews','https://www.euronews.com/world/'+slug,updated,179)
const media=(r,i)=>({...r,body:'',related:[],review,score:20-i,ranking:{version:3,language:'en',home:i<10},
  ...(i<10&&{englishRank:i+1})})
const main=media(report('The Hindu','https://www.thehindu.com/world/direct-report',headline,180),10)
const regular=Array.from({length:10},(_,i)=>media(report('BBC News','https://www.bbc.co.uk/news/articles/item'+i,'Another newsroom report '+i,10),i))

test('a revised article needs the same speaker, time, direction and complete original slug, for reading only',()=>{
  const valid=(other,story=main)=>validReadingSources({...story,readingSources:[reference(other)]},now)
  const donor=media(wire,12)
  assert.equal(valid(wire),true)
  assert.deepEqual(readingReports(main,[donor]),[donor])
  assert.deepEqual(sameEventReports(main,[donor]),[])
  assert.equal(eventKey(updated),undefined)
  for(const change of [
    {title:'Trump says Cuba fighter jets dropped 32 bombs on US'},
    {title:'Trump says US fighter jets dropped 32 bombs on Iran'},
    {title:'Jones says US fighter jets dropped 32 bombs on Cuba'},
    {title:'Trump denies US fighter jets dropped 32 bombs on Cuba'},
    {title:'Trump says US fighter jets dropped 32 bombs on Cuba yesterday'},
    {title:'Trump says US fighter jets dropped 32 bombs on Cuba again'},
    {title:'Trump says US fighter jets dropped 32 bombs on Cuba and Iran'},
    {title:'Trump says US fighter jets dropped 0 bombs on Cuba'},
    {publishedAt:ago(159)}, {url:wire.url.replace('trump','smith')},
    {url:wire.url.replace('us-launched','cuba-launched')},
    {url:wire.url.replace('-cuba','-iran')}, {url:'https://www.euronews.com/news/story?title='+slug},
    {url:wire.url.replace('world/','2000/01/01/')}
  ])assert.equal(valid({...wire,...change}),false,JSON.stringify(change))
  const other={...wire,title:'Putin says Russian aircraft dropped 7 bombs on Ukraine',
    url:'https://www.euronews.com/world/putin-says-russia-launched-a-strike-on-ukraine'}
  assert.ok(valid(other,{...main,title:'Russia hit military targets in Ukraine, says Putin'}))
})

test('retired articles renew reading links from the live wire only on visible detail and saved views',t=>{
  const db=new Store(':memory:')
  t.after(()=>db.close())
  const reader=db.identify('Bearer '+db.session().token)
  const other=db.identify('Bearer '+db.session().token)
  let revision=now
  const publish=(stories,items,live=true)=>{
    const at=new Date(revision++).toISOString()
    db.importNews([...regular,...stories],at,live?{lastSuccessAt:at,wireCount:items.length}:null,items)
  }
  const views=id=>[db.story(id,main.id),db.savedStories(id,[main.id]).get(main.id)]
  const check=(id,expected)=>{for(const row of views(id))assert.deepEqual(row.readingSources,expected)}
  assert.ok(validWire([wire],now))
  publish([main,media(wire,12)],[wire])
  check(reader,undefined)
  publish([],[wire])
  check(reader,[reference(wire)])
  const record=db.db.prepare('SELECT rank,payload FROM stories WHERE id=?').get(main.id)
  assert.equal(record.rank,null)
  assert.equal(JSON.parse(record.payload).readingSources,undefined)
  assert.equal(JSON.parse(record.payload).fullText,undefined)
  assert.equal(db.feed(reader).stories.some(r=>r.id===main.id),false)
  db.report(reader,wire.id,'Hide the other report')
  check(reader,undefined)
  check(other,[reference(wire)])
  for(const patch of [
    {title:'Trump denies ordering strikes on Cuba'}, {publishedAt:ago(24*60+5)}, {publishedAt:ago(144)},
    {summary:'Child abuse and sexual exploitation of minors'}, {owner:'private'}, {voice:true}
  ]){
    publish([],[{...wire,...patch}])
    check(other,undefined)
  }
  publish([],[wire],false)
  check(other,undefined)
  publish([],[])
  check(other,undefined)
})
