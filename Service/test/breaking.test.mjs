import assert from 'node:assert/strict'
import test from 'node:test'
import {breakingEvents} from '../edge/breaking.mjs'
import {articleID} from '../feeds/parse.mjs'
import {readingReports,sameEventReports} from '../edge/event-match.mjs'
import {validReadingSources,reference} from '../feeds/reading.mjs'
import {breakingPool} from '../edge/breaking-pool.mjs'

const now=Date.parse('2026-12-28T08:10:51Z')
const sites=[
  ['The Hindu','thehindu.com'],['CNBC','cnbc.com'],['Euronews','euronews.com'],
  ['CNA','channelnewsasia.com'],['ABC News Australia','abc.net.au'],
  ['South China Morning Post','scmp.com'],['The Straits Times','straitstimes.com']
]
const titles=[
  'U.S. hit military targets in Cuba, says Trump',
  'Trump says U.S. launched a ‘precision strike’ against Cuba',
  "Trump says US launched 'precision' strike against Cuba",
  'Trump says US military launched precision strike against Cuba',
  "Live: US launches 'precision strike' against Cuba, Trump says",
  'US carries out strike against Cuba targeting drone and missile programme: Trump',
  'US hit military targets in Cuba, says Trump'
]
const review={safety:'passed',sourceStatus:'matched',status:'uncertain'}
const ranking={trendBoost:45,searchMarkets:13,trendPlatforms:3}
function item(i,title=titles[i],age=40){
  const [source,host]=sites[i]
  const url='https://www.'+host+'/news/'+i
  return {id:articleID(url),source,url,title,region:'北美洲',publishedAt:new Date(now-age*60000).toISOString()}
}
const story=(i=0,title,age)=>({...item(i,title,age),review,ranking})
const wire=[item(1,undefined,21),item(2),item(3),item(4,undefined,48)]
const run=(s=[story()],w=wire,at=now)=>breakingEvents(s,w,at)

test('two well-sourced illustrated candidates form one cross-market event without counting duplicate bulletins',()=>{
  const lead={...story(),imageURL:'cover',imageSourceURL:story().url,imageCredit:'The Hindu'}
  const input=[story(5),lead]
  const other=[...wire,item(0),item(6),item(5),item(1,undefined,3)]
  const data=structuredClone(input)
  const events=run(input,other)
  assert.deepEqual(events,[{key:'strike:us:cuba',ids:[lead.id,story(5).id],desks:6,regions:4,latest:now-21*60000}])
  assert.deepEqual(run(input.toReversed(),other.toReversed()),events)
  assert.deepEqual(input,data)
  assert.equal(lead.review.status,'uncertain')
})

test('requires fresh direct reports, distinct desks, cross-region coverage and broad social AND search support',()=>{
  const good=story()
  for(const weak of [{trendBoost:37.99},{searchMarkets:6},{trendPlatforms:1},{trendBoost:NaN},{searchMarkets:80}])
    assert.deepEqual(run([{...good,ranking:{...ranking,...weak}}]),[])
  assert.deepEqual(run([story(0,undefined,90)]),[])
  assert.deepEqual(run([story(0,undefined,-1)]),[])
  assert.deepEqual(run([story(0,undefined,70)],wire.map((x,i)=>item(i+1,x.title,61))),[])
  assert.equal(run([story(0,undefined,70)]).length,1)
  assert.deepEqual(run([good],wire.map(x=>({...x,title:titles[4]}))),[])
  for(const summary of ['Reuters','The government released a statement on this development.'])
    assert.deepEqual(run([good],wire.map(x=>({...x,summary}))),[])
  assert.deepEqual(run([good],wire.map(x=>({...x,summary:x.source+' quotes: “We have launched a precision strike against the military base.”'}))),[])
  assert.deepEqual(run([good],[item(3),item(5),item(6,'US has launched airstrikes on Cuba'),item(2)]),[])
  for(const change of [{voice:{}},{author:{}},{owner:{}},{kind:'repost'},{platform:'X'},{ranking:{...ranking,headlineOnly:true}},
    {review:{...review,status:'flagged'}},{review:{...review,sourceStatus:'unverified'}},
    {review:{...review,safety:'blocked'}},{correction:{verdict:'no'}},{id:'not-a-feed'},{source:'CNBC'}])
    assert.deepEqual(run([{...good,...change}]),[])
})

test('never elevate conditional, reaction, unrelated, reversed, historical or speculative coverage',()=>{
  for(const title of [
    'Iran condemns US precision strikes on Cuba','US may launch airstrikes on Cuba',
    'US launches a precision strike against Iran','Cuba launches military strike against US',
    'US workers strike over Cuba pay dispute','Could US forces attack Cuba?',
    'Live: Trump says US launched precision strikes against Cuba',
    'Iran condemns attack after US hit military targets in Cuba',
    'Opinion: US strikes in Cuba','Trump vows to attack as US considers military strike against Cuba',
    'US denies it launched airstrikes against Cuba','US launched a strike against Cuba last year',
    '美方回应美国对古巴发动军事打击','美军将对古巴实施精确打击'
  ])assert.deepEqual(run([story(0,title)]),[],title)
  assert.deepEqual(run([story()],wire.map(x=>({...x,title:'Russia launched a military strike against Ukraine'}))),[])
})

test('supports directed attacks in other theaters, Chinese leads, and major measured earthquakes',()=>{
  const attack=wire.map(x=>({...x,title:x.title.replace(/\bU\.?S\.?/g,'Russia').replace(/Cuba/g,'Ukraine')}))
  assert.equal(run([story(0,'俄罗斯对乌克兰发动军事打击')],attack)[0].key,'strike:russia:ukraine')
  const quake=wire.map((x,i)=>({...x,title:['Magnitude 7.8 quake hits Japan','Powerful 7.8-magnitude earthquake strikes Japan',
    'Japan rocked as M7.8 earthquake hits coast','M7.8 quake shakes eastern Japan'][i]}))
  assert.equal(run([story(0,'日本发生7.8级地震')],quake)[0].key,'quake:japan:7.8')
  for(const title of ['日本发生6.1级地震','日本发生7.3级地震','印尼发生7.8级地震'])assert.deepEqual(run([story(0,title)],quake),[])
})

test('same named statement supports only an attributed reading link within 20 minutes',()=>{
  const main=story(),other=story(2)
  const valid=ref=>validReadingSources({...main,readingSources:[reference(ref)]},now)
  assert.deepEqual(readingReports(main,[other]),[other])
  assert.equal(valid(other),true)
  assert.deepEqual(sameEventReports(main,[other]),[])
  for(const title of [
    'Trump says Cuba launched precision strike against US',
    'Official says US launched precision strike against Cuba',
    'Trump says US launched another strike against Cuba',
    'Trump says US launched precision strike against Cuba yesterday',
    'Trump denies US launched precision strike against Cuba',
    'Trump says US launched precision strike against Iran'
  ])assert.equal(valid(story(2,title)),false,title)
  assert.equal(valid(story(2,undefined,10)),false)
})

test('a clustered original can compete with its own signals, but a live page cannot lend it a rank',async()=>{
  const original={...item(2),date:now-40*60000,summary:'Publisher account of the announcement.',language:'en',scope:'world',topic:'国际'}
  const blog=story(0,'US strikes Cuba LIVE: latest reactions to announcement',10)
  const run=(rows,signal)=>breakingPool({stories:[blog],candidates:rows,bulletins:wire,
    scores:new Map([[original.id,signal],[blog.id,ranking]]),now})
  const {reserve,events}=await run([original],ranking)
  assert.deepEqual(events.map(e=>e.ids),[[original.id]])
  assert.equal(reserve[0].review.sourceStatus,'matched')
  assert.equal(reserve[0].ranking.home,false)
  assert.equal(reserve[0].englishRank,undefined)
  assert.equal((await run([original],{})).reserve.length,0)
  assert.equal((await run([{...original,author:'reader'}],ranking)).reserve.length,0)
  assert.equal((await run([{...original,headlineOnly:true}],ranking)).reserve.length,0)
  assert.equal((await run([original,{...original,title:'Publisher retracts earlier report'}],ranking)).reserve.length,0)
  assert.equal((await run([],ranking)).reserve.length,0)
})
