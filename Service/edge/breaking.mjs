import {articleID} from '../feeds/parse.mjs'
import {publicationTime} from '../feeds/publication.mjs'
import {sourceOf} from '../safety/portable.mjs'

const minute=60000
// These are newsroom markets. row.region is the location of the story and
// will often be identical for every report of the same international event.
const markets=new Map()
for(const [region,desks] of Object.entries({
  europe:['BBC News','France 24','Euronews','DW','RFI','The Guardian','Reuters'],
  asia:['The Hindu','The Straits Times','CNA','The Japan Times','South China Morning Post',
    'Liberty Times','China News Service','CGTN','The Economic Times'],
  northamerica:['NPR','CBC News','The New York Times','Los Angeles Times','CNBC','AP'],
  oceania:['ABC News Australia'],africa:['Africanews'],middleeast:['Al Jazeera'],
  southamerica:['Buenos Aires Times','Agência Brasil']
}))for(const desk of desks)markets.set(desk,region)

const locations=[
  ['us',/\b(?:u\.?s\.?a?|united states|american)\b\.?|美[国國军軍]/g],
  ['uk',/\b(?:uk|united kingdom|britain|british)\b|英[国國军軍]/g],
  ['china',/\bchinese\b|中[国國]/g],['taiwan',/台[湾灣]/g],
  ['russia',/俄[罗羅]斯|俄[军軍]|\brussian\b/g],['ukraine',/乌克兰|烏克蘭|\bukrainian\b/g],
  ['japan',/日本|\bjapanese\b/g],['indonesia',/印度尼西[亚亞]|印尼/g],
  ['india',/印度|\bindian\b/g],['pakistan',/巴基斯坦|\bpakistani\b/g],
  ['iran',/伊朗|\biranian\b/g],['israel',/以色列|以[军軍]|\bisraeli\b/g],
  ['northkorea',/朝[鲜鮮]|北[韩韓]|\bnorth korea\b/g],
  ['southkorea',/[韩韓][国國]|\bsouth korea\b/g],
  ['cuba',/古巴|\bcuban\b/g],['syria',/叙利亚|\bsyrian\b/g],
  ['iraq',/伊拉克/g],['lebanon',/黎巴嫩/g],['yemen',/也[门門]/g],['gaza',/加沙|加薩/g],
  ['chile',/智利/g],['nepal',/尼泊[尔爾]/g],['mexico',/墨西哥/g],
  ['philippines',/菲律[宾賓]/g],['turkey',/土耳其|\btürkiye\b/g]
]
const countries=locations.map(([name])=>name).join('|')
// Never infer an attack from a country pair, an official's name, a threat,
// workers on strike, or a reference to an earlier attack. Direction matters.
const dismiss=/[?？]|\b(?:if|could|would|may|might|will|threat\w*|warn\w*|plans?|planning|expected|possible|potential|fears?|considers?|prepares?|rules? out|den(?:y|ies|ied|ial)|disputes?|rejects?|unconfirmed|rumou?rs?|reportedly|claims?|false|fake|hoax|fact-check|alleged(?:ly)?|speculation|preparing|thwarted|averted|cancels?|not|never|no|drills?|simulat\w*|exercise|anniversary|last (?:year|week)|yesterday|after|before|since|response|react\w*|condemns?|critici\w*|opinion|analysis|explainer|what|why|how|fact check|recap|aftermath|sanctions?|betting|union|workers|protest\w*|football)\b|n['’]t\b|威胁|警告|谴责|反对|回应|发声|或将|即将|将对|否认|并未|尚未|传闻|计划|可能|据称|演习|回顾|评论|此前|预演|准备|拟对|疑似|未经证实|谣言|尚无|未对|将向|若|如果|威脅|譴責|回應|計劃|否認|並未|一年前|昨日/i
const attacks=new RegExp('\\b('+countries+') (?:military |forces |army |air force |jets )?(?:(?:has |have )?(?:launch(?:es|ed)?|carri(?:es|ed) out|conduct(?:s|ed)?|begins?|began) (?:a |an )?(?:precision |military |missile |drone |air )*(?:airstrikes?|strikes?|attacks?) (?:on|against|in)|(?:hit[s]?|struck|strikes?|attacked|targets?|bombs?|bombed) (?:military |naval |missile |drone )+(?:targets?|sites?|bases?|facilities|installations?) (?:in|across)|(?:bombs?|bombed|invades?|invaded|airstrikes?)) ('+countries+')\\b')
const attacksZH=new RegExp('\\b('+countries+') (?:已|宣布|证实|[军軍]方)*(?:对|向) ('+countries+') (?:已|发动|發動|实施|實施|展开)*(?:精[确確準准]|空中|[军軍]事|[导導]弹|大[规規]模)*(?:打[击擊]|空[袭襲]|[轰轟]炸|[袭襲][击擊])')
const directZH=new RegExp('\\b('+countries+') (?:已|发动|实施)*(?:空[袭襲]|[轰轟]炸|入侵) ('+countries+')\\b')
const place=new RegExp('\\b('+countries+')\\b','g')
const agency=/\b(reuters|associated press|ap|afp|agence france[- ]presse|xinhua)\b|新华社/i
const signature=s=>s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'')

function normalized(title) {
  let t=title.normalize('NFKC').toLowerCase()
  for(const [name,re] of locations)t=t.replace(re,' '+name+' ')
  return t.replace(/["“”‘’']/g,'').replace(/\s+/g,' ').trim()
}

// Matching a reading link needs more than a trending country pair. Accept
// only a complete, attributed declaration, with no sub-target or follow-up.
export function namedStrike(title) {
  const lead=/^([A-Z][a-z]{2,30}) (?:says|said) (.+)$/.exec(title)
  const tail=/^(.+), (?:says|said) ([A-Z][a-z]{2,30})$/.exec(title)
  const name=lead?.[1]??tail?.[2]
  if(!name||/^(Official|President|Minister|Source|Government|Report|Military|Police|Pentagon|Army|Witness)$/.test(name))return
  const statement=normalized(lead?.[2]??tail[1])
  if(!/ (?:hit military targets in|(?:has )?launched (?:a )?(?:precision |military )?strikes? (?:against|on)) /.test(statement))return
  const pair=attacks.exec(statement)
  if(pair&&pair[0]===statement&&pair[1]!==pair[2])return [name,pair[1],pair[2]].join(':')
}

// Reading only. Some desks update a declaration with details but keep
// the original headline in the article path. Require BOTH versions to
// attribute the same directed action to the same speaker. Do not infer
// anything from a matching location, URL query, or a count alone.
const sortie=new RegExp('^('+countries+') (?:fighter jets?|jets?|aircraft|bombers?) dropped [1-9][0-9]{0,3} bombs? on ('+countries+')$')
export function revisedStrike({title,url,publishedAt}) {
  if(typeof title!=='string'||!title.includes(' dropped ')||typeof url!=='string')return
  const lead=/^([A-Z][a-z]{2,30}) (?:says|said) (.+)$/.exec(title)
  const pair=lead&&sortie.exec(normalized(lead[2]))
  if(!pair||pair[1]===pair[2])return
  const path=URL.parse(url)?.pathname
  const slug=path?.match(/\/([a-z]+(?:-[a-z]+)+)\/?$/)?.[1]
  if(!slug||slug.length>180)return
  const day=path.match(/\/(\d{4}\/\d\d\/\d\d)\//)?.[1]
  if(day&&day.replaceAll('/','-')!==publishedAt?.slice(0,10))return
  const original=namedStrike(slug[0].toUpperCase()+slug.slice(1).replaceAll('-',' '))
  if(original===[lead[1],pair[1],pair[2]].join(':'))return original
}

export function eventKey(title) {
  if(dismiss.test(title))return
  const t=normalized(title)
  const pair=attacks.exec(t)??attacksZH.exec(t)??directZH.exec(t)
  if(pair && pair[1]!==pair[2])return 'strike:'+pair[1]+':'+pair[2]
  if(!/\b(?:earthquake|quake)\b|地震/.test(t) || !/\b(?:hits?|strikes?|rocks?|shakes?|struck)\b|发生|發生/.test(t))return
  const magnitude=t.match(/(?:\b(?:magnitude|m)[ -]*)([789](?:\.\d)?)(?![\d.])|\b([789](?:\.\d)?)(?:[- ]magnitude|\s*级|\s*級)/)
  const targets=new Set(t.match(place))
  if(magnitude && targets.size===1)return 'quake:' + [...targets][0] + ':' + Number(magnitude[1]||magnitude[2]).toFixed(1)
}

function eligible(row,story,now) {
  if(!row || row.kind && row.kind!=='media' || row.author||row.owner||row.voice||row.submittedBy||
      row.platform||row.linkShared||row.forwardedBy||row.originalID||row.handle||
      row.correction?.verdict==='no'||row.oversight?.correction?.verdict==='no'||
      typeof row.title!=='string'||row.title.length>500||typeof row.url!=='string'||
      row.url.length>2048||!markets.has(row.source)||row.id!==articleID(row.url))return
  if((story||row.review) && (row.review?.sourceStatus!=='matched'||row.review.safety!=='passed'||row.review.status==='flagged'))return
  const date=publicationTime(row.publishedAt)
  if(!(date<=now&&now-date<90*minute) || sourceOf(row)!=='matched')return
  const key=eventKey(row.title)
  if(!key)return
  const {trendBoost=0,searchMarkets=0,trendPlatforms=0}=row.ranking??{}
  const hot=story&&Number.isFinite(trendBoost)&&trendBoost>=38&&trendBoost<=45&&
    Number.isInteger(searchMarkets)&&searchMarkets>=7&&searchMarkets<=21&&
    Number.isInteger(trendPlatforms)&&trendPlatforms>=2&&trendPlatforms<=3
  const summary=typeof row.summary==='string'?row.summary:''
  const quote=signature((row.title+' '+summary).match(/["“「]([^"”」]{36,})["”」]/u)?.[1]??'')
  const agencyName=signature((summary.match(agency)??[''])[0])
  const desk=({ap:'associatedpress',agencefrancepresse:'afp','新华社':'xinhua'})[agencyName]||agencyName||
    ({'RFI':'France 24',Africanews:'Euronews',AP:'associatedpress',Reuters:'reuters'})[row.source]||row.source
  return {row,story,key,date,hot,desk,quote,region:markets.get(row.source),title:signature(row.title),lead:signature(summary).slice(0,90)}
}

// Coverage measures the reach of a report, NOT whether its claims were
// independently verified. Never increase the published fact-check status,
// count links inside an article, or synthesize new headlines from these hits.
export function breakingEvents(stories,bulletins,now) {
  const groups=new Map()
  for(const [rows,story] of [[stories,true],[bulletins,false]])for(const row of rows){
    const item=eligible(row,story,now)
    if(!item)continue
    if(!groups.has(item.key))groups.set(item.key,[])
    groups.get(item.key).push(item)
  }
  const results=[]
  for(const [key,items] of groups) {
    const byTime=(a,b)=>a.date-b.date||a.row.id.localeCompare(b.row.id)
    const desks=new Set(),regions=new Set(),titles=new Set(),leads=new Set(),quotes=new Set(),ids=new Set()
    let latest=0
    for(const item of items.sort(byTime)){
      const {row,desk,region,title,lead,quote,date}=item
      if(ids.has(row.id)||titles.has(title)||lead.length>=28&&leads.has(lead)||quote&&quotes.has(quote))continue
      ids.add(row.id);titles.add(title);leads.add(lead);quotes.add(quote)
      if(desks.has(desk))continue
      desks.add(desk);regions.add(region)
      latest=Math.max(latest,date)
    }
    if(desks.size<4 || regions.size<3 || now-latest>=60*minute)continue
    const candidates=items.filter(x=>x.story&&!x.row.ranking?.headlineOnly&&!/^live\b|\blive[: ]|直播/i.test(x.row.title))
    if(!candidates.some(x=>x.hot))continue
    const quality=x=>(x.hot?8:0)+(x.row.imageURL&&x.row.imageCredit&&x.row.imageSourceURL?4:0)+
      (x.row.ranking?.recentSources>=2?2:0)+(x.row.title.length<=95?1:0)
    candidates.sort((a,b)=>quality(b)-quality(a)||byTime(b,a))
    results.push({key,ids:[...new Set(candidates.map(x=>x.row.id))],desks:desks.size,regions:regions.size,latest})
  }
  return results.sort((a,b)=>b.regions-a.regions || b.desks-a.desks || b.latest-a.latest || a.key.localeCompare(b.key))
}
