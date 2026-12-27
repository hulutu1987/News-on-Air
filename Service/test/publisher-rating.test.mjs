import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {Readable} from 'node:stream'
import {Accounts} from '../community/accounts.mjs'
import {Library} from '../community/library.mjs'
import {preferences} from '../community/recommendations.mjs'
import {articleID} from '../feeds/parse.mjs'
import {reference,validReadingSources} from '../feeds/reading.mjs'
import {RequestError} from '../fields.mjs'
import {rateStory,pendingRatings,sendRatings} from '../ratings.mjs'
import {route} from '../routes.mjs'
import {correctStory} from '../supervisors.mjs'
import {analyze} from '../trends/engine.mjs'
import {acceptRatings,recentRatings} from '../trends/ratings.mjs'
import {sampleEdition} from './fixtures/sample.mjs'

const primary='BBC Sport', alternate='The Straits Times'
const day=86_400_000
function database(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  return db
}
function fixture(t,trends=database(t)){
  const db=database(t),store=new Accounts(db)
  new Library(store)
  const now=Date.now()
  // Real publisher routes and server-generated article IDs, synthetic articles.
  const headlines=['Riverside Falcons clinch regional hockey championship',
    'Seaside Tigers win national basketball tournament']
  const media=sampleEdition().slice(0,12).map((item,i)=>{
    const url='https://www.bbc.co.uk/sport/articles/report-'+i
    return {...item,url,id:articleID(url),title:headlines[i]??item.title,source:primary,topic:'体育',
      publishedAt:new Date(now-(i+1)*60_000).toISOString(),related:[]}
  })
  const stories=media.slice(0,2)
  const donors=stories.map((story,i)=>{
    const url='https://www.straitstimes.com/sport/final-'+i
    const report={...media[i+2],id:articleID(url),url,title:story.title,source:alternate}
    media[i+2]=report
    story.readingSources=[reference(report)]
    story.imagePublisher='Euronews'
    story.imageSourceURL='https://www.euronews.com/sport/photo-'+i
    assert.ok(validReadingSources(story,now))
    return report
  })
  store.importNews(media)
  const account=()=>{
    const authorization='Bearer '+store.session().token
    const id=store.identify(authorization)
    const post=(story,score,readingSource)=>{
      const req=Readable.from([Buffer.from(JSON.stringify({score,readingSource}))])
      req.headers={authorization,'content-type':'application/json'}
      req.method='POST'
      return route(store,req,'/stories/'+story.id+'/rating')
    }
    return {id,post}
  }
  const a=account(),b=account()
  const attribution=(story,reader=a)=>db.prepare(
    'SELECT source,reportID FROM nm_rating_media WHERE storyID=? AND userID=?').get(story.id,reader.id)
  const rpc={ratings:(batch,stream)=>acceptRatings(trends,batch,Date.now(),stream)}
  const flush=async stream=>{
    assert.equal(await sendRatings(store,rpc,stream),true)
    assert.equal(pendingRatings(db),false)
  }
  // Test another topic and another article so neither the story score nor
  // the sports topic score can masquerade as a publisher preference.
  function boost(source,at=Date.now()){
    const item={id:articleID('https://example.invalid/new/'+encodeURIComponent(source)),
      source,topic:'科学',region:'全球',date:at-1000,title:'New telescope captures a distant galaxy'}
    const result=analyze([item],{},{},at,undefined,[],recentRatings(trends,at))
    return result.rankings[0].readerBoost??0
  }
  return {db,store,trends,media,stories,donors,a,b,attribution,flush,boost}
}

test('mobile rating resolves the visible report and moves a same-score choice without duplicating votes',async t=>{
  const {db,store,stories:[story],donors:[donor],a,attribution,flush}=fixture(t)
  assert.deepEqual(await a.post(story,9),{average:9,count:1,mine:9})
  assert.deepEqual({...attribution(story)},{source:primary,reportID:story.id})
  await flush()
  assert.deepEqual(await a.post(story,9,alternate),{average:9,count:1,mine:9})
  assert.ok(pendingRatings(db))
  assert.deepEqual({...attribution(story)},{source:alternate,reportID:donor.id})
  const profile=preferences(db,a.id,Date.now())
  assert.ok(profile.sources.get(alternate.toLowerCase())?.high>0)
  assert.equal(profile.sources.size,1)
  await flush()
  await a.post(story,9,alternate)
  assert.equal(pendingRatings(db),false)
  for(const bad of ['BBC News',story.imagePublisher,'Unknown desk',alternate.toUpperCase(),{source:alternate}])
    await assert.rejects(a.post(story,1,bad),RequestError)
  store.report(a.id,donor.id,'Hide this report')
  assert.equal(store.story(a.id,story.id).readingSources,undefined)
  await assert.rejects(a.post(story,1,alternate),RequestError)
  assert.equal(store.story(a.id,story.id).rating.mine,9)
  assert.equal(attribution(story).source,alternate)
})

test('an invalid or unverified publisher reference cannot claim a rating',async t=>{
  const {store,media,stories:[first,second],a}=fixture(t)
  first.readingSources[0].url='https://www.straitstimes.com.example.invalid/sport/forged'
  second.review={...second.review,sourceStatus:'unverified'}
  store.importNews(media)
  for(const story of [first,second]){
    assert.equal(store.story(a.id,story.id).readingSources,undefined)
    await assert.rejects(a.post(story,10,alternate),RequestError)
    assert.equal(store.story(a.id,story.id).rating.count,0)
  }
})

test('publisher feedback needs different readers on multiple reports and expires without erasing public ratings',async t=>{
  const {store,stories,a,b,flush,boost}=fixture(t)
  for(const story of stories)for(let i=0;i<3;i++)rateStory(store,a.id,story.id,10)
  await flush()
  assert.equal(boost(primary),0)
  rateStory(store,b.id,stories[0].id,10)
  await flush()
  assert.equal(boost(primary),0)
  rateStory(store,b.id,stories[1].id,10)
  await flush()
  assert.ok(boost(primary)>0&&boost(primary)<=7)
  assert.equal(boost('BBC News'),0)
  assert.equal(boost(alternate),0)
  assert.equal(boost(primary,Date.now()+7*day),0)
  assert.equal(store.story(a.id,stories[0].id).rating.count,2)
})

test('changing reports and removing an account retract previously accepted publisher feedback',async t=>{
  const {store,stories,a,b,flush,boost,attribution}=fixture(t)
  for(const {id} of [a,b])for(const story of stories)rateStory(store,id,story.id,1)
  await flush()
  assert.ok(boost(primary)<0)
  for(const {id} of [a,b])for(const story of stories)rateStory(store,id,story.id,1,alternate)
  await flush()
  assert.equal(boost(primary),0)
  assert.ok(boost(alternate)<0)
  store.deleteAccount(a.id)
  await flush()
  assert.equal(boost(alternate),0)
  for(const story of stories){
    assert.equal(attribution(story),undefined)
    assert.deepEqual(store.story(b.id,story.id).rating,{average:1,count:1,mine:1})
  }
})

test('withdrawal and editorial corrections clear the corresponding media attribution',async t=>{
  const {db,store,stories:[first,second],a,b,flush,boost,attribution}=fixture(t)
  for(const {id} of [a,b])for(const story of [first,second])rateStory(store,id,story.id,10)
  await flush()
  assert.ok(boost(primary)>0)
  correctStory(db,first.id,'no','https://example.invalid/correction','The result was corrected.')
  await flush()
  assert.equal(boost(primary),0)
  assert.throws(()=>rateStory(store,a.id,first.id,10),RequestError)
  store.remove(second.id)
  await flush()
  for(const reader of [a,b])for(const story of [first,second])assert.equal(attribution(story,reader),undefined)
})

test('a corrected alternate loses credit without transferring its votes to the main desk',async t=>{
  const {db,store,stories,donors,a,b,flush,boost,attribution}=fixture(t)
  for(const {id} of [a,b])for(const story of stories)rateStory(store,id,story.id,10,alternate)
  await flush()
  assert.ok(boost(alternate)>0)
  correctStory(db,donors[0].id,'no','https://example.invalid/notice','The standings were incorrect.')
  assert.ok(pendingRatings(db))
  await flush()
  assert.equal(boost(alternate),0)
  assert.equal(attribution(stories[0]),undefined)
  assert.equal(store.story(a.id,stories[0].id).rating.count,2)
  await assert.rejects(a.post(stories[0],8,alternate),RequestError)
  store.remove(donors[1].id)
  await flush()
  assert.equal(attribution(stories[1]),undefined)
  assert.equal(preferences(db,a.id,Date.now()).sources.size,0)
  assert.equal(boost(primary),0)
})

test('private streams merge equal sequence numbers and ignore a late retry after withdrawal',async t=>{
  const trends=database(t),live=fixture(t,trends),release=fixture(t,trends)
  const {stories,boost}=live
  for(const origin of [live,release])for(const story of stories)rateStory(origin.store,origin.a.id,story.id,10)
  let stale
  await assert.rejects(sendRatings(live.store,{ratings(batch,stream){
    assert.equal(stream,'live-v1')
    stale=structuredClone(batch)
    throw Error('offline')
  }},'live-v1'),/offline/)
  assert.ok(pendingRatings(live.db))
  const payload=JSON.stringify(stale)
  assert.ok(!payload.includes(live.a.id))
  assert.doesNotMatch(payload,/https?:|userID|authorization|email|deviceID|Riverside Falcons/i)
  await live.flush('live-v1')
  await release.flush('store-v1')
  const totals=()=>recentRatings(trends,Date.now()).find(x=>x.id===stories[0].id)
  assert.equal(totals().n,2)
  assert.equal(totals().total,20)
  assert.ok(acceptRatings(trends,stale,Date.now(),'live-v1'))
  assert.equal(totals().n,2)
  live.store.deleteAccount(live.a.id)
  await live.flush('live-v1')
  assert.ok(acceptRatings(trends,stale,Date.now(),'live-v1'))
  assert.equal(totals().n,1)
  assert.equal(boost(primary),0)
  release.store.deleteAccount(release.a.id)
  await release.flush('store-v1')
  assert.equal(totals(),undefined)
})

test('personal posts keep their own ratings and cannot create publisher reputation',async t=>{
  const {db,store,a,b,flush,boost,attribution}=fixture(t)
  const owner=store.identify('Bearer '+store.session().token)
  store.profile(owner,{name:'Local Writer',contact:'writer@example.invalid',jpeg:Buffer.from('portrait')})
  store.review(db.prepare('SELECT submissionID FROM profiles WHERE userID=?').get(owner).submissionID,true)
  for(const place of ['gardens','parks']){
    const story=store.publish(owner,{title:'New opening hours for '+place,body:'The '+place+' open in the morning.',
      format:'short',images:[],topic:'体育',review:{safety:'passed'}})
    await assert.rejects(a.post(story,10,primary),RequestError)
    for(const reader of [a,b])rateStory(store,reader.id,story.id,10)
    assert.equal(attribution(story),undefined)
    assert.equal(store.story(a.id,story.id).rating.count,2)
  }
  await flush()
  assert.equal(boost(primary),0)
  assert.equal(boost('Original'),0)
})

test('a legacy database replays only recent votes and never guesses a choice between reports',async t=>{
  const {db,a,media,store,flush,trends}=fixture(t)
  const [ambiguous,clear,stale]=media
  delete clear.readingSources
  store.importNews(media)
  db.exec(`DROP TRIGGER nm_media_removed; DROP TRIGGER nm_media_correct; DROP TRIGGER nm_media_correct_update;
    DROP TABLE nm_rating_media;
    DELETE FROM metadata WHERE key='ratingAttributionV1'`)
  for(const story of [ambiguous,clear,stale])db.prepare('INSERT INTO nm_ratings VALUES(?,?,?,?)')
    .run(story.id,a.id,8,Date.now()-(story===stale?9*day:0))
  db.exec('DELETE FROM nm_rating_outbox')
  const next=new Accounts(db)
  assert.equal(next.story(a.id,stale.id).rating.mine,8)
  assert.deepEqual(db.prepare('SELECT * FROM nm_rating_media').all().map(m=>m.storyID),[clear.id])
  assert.equal(db.prepare('SELECT count(*) n FROM nm_rating_outbox').get().n,2)
  await flush()
  assert.equal(recentRatings(trends,Date.now()).length,2)
  new Accounts(db)
  assert.equal(pendingRatings(db),false)
})

test('publisher windows must partition one real hour and cannot inject names or counts',t=>{
  const db=database(t),now=Date.now(),at=Math.floor(now/3600000)*3600000
  const id=articleID('https://www.bbc.co.uk/sport/story')
  const valid={id,seq:1,topic:'体育',count:2,total:18,at,windows:[[at,2,18]],publishers:[[at,2,18,primary]]}
  for(const invalid of [
    [[at,3,18,primary]],[[at,1,7,primary]],[[at,1,9,primary],[at,1,9,primary]],
    [[at,2,18,'Unknown']],[[at-3600000,2,18,primary]],[[at,1,9,primary,'extra']],{},null
  ])assert.equal(acceptRatings(db,[{...valid,publishers:invalid}],now,'store-v1'),false)
  assert.equal(acceptRatings(db,[valid],now,'not-a-stream'),false)
  assert.ok(acceptRatings(db,[valid],now))
  assert.ok(acceptRatings(db,[valid],now,'live-v1'))
  assert.ok(acceptRatings(db,[{...valid,seq:42}],now))
  assert.equal(recentRatings(db,now)[0].n,2)
})

test('bounded media adjustment leaves current story out and never exceeds collector limits',t=>{
  const now=Date.now()
  const articles=Array.from({length:30},(_,i)=>({id:articleID('https://www.bbc.co.uk/sport/'+i),
    topic:'体育',source:primary,title:'Local match '+i,date:now-5000,region:'全球'}))
  const rows=articles.slice(0,-1).map(({id,topic})=>({id,topic,n:200,total:2000,at:now,publishers:[[now,200,2000,primary]]}))
  const ranked=feedback=>analyze(articles,{}, {},now,undefined,[],feedback).rankings
  const two=ranked(rows.slice(0,2)), baseline=ranked(rows.slice(0,2).map(({publishers,...row})=>row))
  const lookup=(rankings,i)=>rankings.find(r=>r.id===articles[i].id).readerBoost
  assert.equal(lookup(two,0),lookup(baseline,0))
  assert.ok(lookup(two,2)>lookup(baseline,2))
  for(const r of ranked(rows))assert.ok(Math.abs(r.readerBoost)<=7)
})
