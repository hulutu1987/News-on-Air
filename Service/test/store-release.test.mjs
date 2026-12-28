import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {Accounts} from '../community/accounts.mjs'
import {articleID} from '../feeds/parse.mjs'
import {storeEdition,publicAccess,canReadCover,publicNews,initInbox,submitRequest,expireRequests,inbox,resolveRequest,publishedImage,termsVersion} from '../community/release.mjs'
import {administer} from '../community/admin.mjs'

function fixture(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const store=new Accounts(db)
  initInbox(db)
  return store
}
test('store activation is explicit and cannot switch the paired or verification namespace',()=>{
  for(const env of [undefined,{}, {PUBLIC_STORE:'1'}, {INSTANCE:'store-v1'}, {INSTANCE:'live-v1',PUBLIC_STORE:'1'}])assert.equal(storeEdition(env),false)
  assert(storeEdition({INSTANCE:'store-v1',PUBLIC_STORE:'1'}))
})
test('public requests need individual credentials and current publication consent',()=>{
  const headers=new Headers()
  const check=(path,method='GET')=>publicAccess(method,path,headers)
  check('/session','POST')
  check('/health')
  check('/media/safe-'+'0'.repeat(64))
  assert.throws(()=>check('/media/safe-'+'0'.repeat(63)),{status:404})
  for(const path of ['/events','/me','/feed','/library'])assert.throws(()=>check(path),{status:401})
  headers.set('Authorization','Bearer '+'x'.repeat(43))
  check('/feed')
  check('/library','POST')
  check('/account','DELETE')
  for(const path of ['/stories','/links','/profile','/videos','/stories/feed-a/comments','/stories/post-a/repost']){
    const method=path==='/profile'?'PUT':'POST'
    headers.set('X-OnAir-Consent','old')
    assert.throws(()=>check(path,method),{status:428})
    headers.set('X-OnAir-Consent',termsVersion)
    check(path,method)
  }
})
test('both home rankings preserve published summaries, attribution, reading links, and player URLs',t=>{
  const store=fixture(t),date=new Date().toISOString()
  const media=Array.from({length:14},(_,i)=>({
    id:'feed-'+i.toString(16).padStart(24,'0'),source:'Africanews',title:'Archive '+i,topic:'科技',region:'World',
    url:'https://www.africanews.com/'+i,summary:'Brief '+i,body:'Article '+i,score:14-i,
    imageURL:'/media/safe-'+i.toString(16).padStart(64,'0'),imageCredit:'Reporter '+i,
    imageSourceURL:'https://www.africanews.com/'+i,readingSources:[{source:'Source B'}],
    review:{safety:'passed',sourceStatus:'matched'},ranking:{language:'en',home:i<10,version:3},publishedAt:date,
    related:[{title:'Follow-up '+i,source:'Other'}],
    video:{kind:'mp4',source:'Africanews',url:'https://video.euronews.com/mp4/news/clip.mp4'}
  }))
  const rows=publicNews(media,date)
  assert.equal(rows.filter(r=>r.englishRank).length,10)
  for(const [i,row] of rows.entries())for(const key of Object.keys(media[i]))assert.deepEqual(row[key],media[i][key])
  store.importNews(rows,date)
  const id=rows[0].imageURL.slice(7)
  assert(canReadCover(store.db,id))
  assert(!canReadCover(store.db,'safe-'+'c'.repeat(64)))
  store.remove(rows[0].id)
  assert(!canReadCover(store.db,id))
})
test('support inbox accepts only bound requests, throttles, expires, and never deletes the reader with the message',t=>{
  const s=fixture(t),bucket='c'.repeat(64),created=Date.now()
  const profile=s.session(),user=s.identify('Bearer '+profile.token)
  const request={kind:'deletion',email:'review@example.invalid',message:''}
  assert.throws(()=>submitRequest(s,request,'bad'),{status:400})
  assert.throws(()=>submitRequest(s,{...request,message:'0123456789'},bucket),{status:400})
  for(let i=0;i<5;i++)assert(submitRequest(s,request,bucket,created).ok)
  assert.throws(()=>submitRequest(s,request,bucket,created),{status:429})
  const before=inbox(s.db)
  assert.equal(before.length,5)
  assert(resolveRequest(s.db,before[0].id).ok)
  assert.throws(()=>resolveRequest(s.db,before[0].id),{status:404})
  assert.equal(expireRequests(s.db,created+30*86400000),Infinity)
  assert.equal(inbox(s.db).length,0)
  assert.equal(s.me(user).id,user)
})
test('private creator photos are not published through the media endpoint before approval',t=>{
  const s=fixture(t),user=s.identify('Bearer '+s.session().token)
  s.profile(user,{name:'Example Reporter',contact:'reader@example.invalid',jpeg:Buffer.from([0xff,0xd8,0xff,0xd9])})
  const item=administer(s,{action:'list'}).profiles[0]
  assert.throws(()=>publishedImage(s,item.submissionID),{status:404})
  s.review(item.submissionID,true)
  const id=s.me(user).avatarURL.split('/').at(-1)
  assert.equal(publishedImage(s,id).length,4)
  s.deleteAccount(user)
  assert.throws(()=>publishedImage(s,id),{status:404})
})
test('English ranking uses screened English items and the global home flags stay untouched',()=>{
 const now=Date.now(),homeSince=new Date(now-3000000).toISOString()
 const items=Array.from({length:15},(_,i)=>({id:'item-'+i,source:'Outlet '+i,title:i===5?'中文报道':'Report number '+i,
   publishedAt:new Date(now-300000).toISOString(),englishRank:i<10?i+1:undefined,
   ranking:{language:i===2?'zh':'en',home:i<10},review:{safety:'passed',sourceStatus:'matched'}}))
 const result=publicNews(items,homeSince,{},now)
 const ordered=list=>list.filter(v=>v.englishRank).sort((x,y)=>x.englishRank-y.englishRank).map(v=>v.id)
 assert.equal(ordered(result).length,10)
 assert(!result[2].englishRank&&!result[5].englishRank)
 assert.deepEqual(result.map(s=>s.ranking.home),items.map(s=>s.ranking.home))
 const prev={homeSince,listings:Object.fromEntries(result.map(row=>[row.id,{englishRank:row.englishRank}]))}
 assert.deepEqual(ordered(publicNews(items.toReversed(),homeSince,prev,now)),ordered(result))
})

const chart=rows=>rows.filter(r=>r.englishRank).sort((a,b)=>a.englishRank-b.englishRank).map(r=>r.id)
function breakingEdition(){
  const now=Date.parse('2026-12-28T08:10:00.000Z'),stamp=new Date(now-3600000).toISOString()
  const titles=['Island authorities confirm coastal emergency','New library opens at town square',
    'Astronomers spot rare comet','Ferries resume after storm','Researchers map coral reefs',
    'Basketball finals end in overtime','Central bank holds rates','Debut novel wins literary prize',
    'Satellite reaches orbit','Mountain trails reopen for hikers','Museum restores historic painting']
  const items=titles.map((title,i)=>{
    const url='https://www.bbc.com/news/articles/abc1234567'+i
    return {id:articleID(url),url,title,source:i?'Desk '+i:'BBC News',related:[],
      imageURL:'/media/safe-'+i.toString(16).padStart(64,'0'),imageCredit:'Photographer',imageSourceURL:url,
      publishedAt:new Date(now-600000).toISOString(),englishRank:i<10?i+1:undefined,
      ranking:{language:'en',home:i<10,version:3},review:{safety:'passed',sourceStatus:'matched'}}
  })
  const previous={homeSince:stamp,listings:Object.fromEntries(items.slice(1).map((s,i)=>[s.id,{englishRank:i+1}]))}
  const lead={id:items[0].id,key:'world:event-1.2',at:new Date(now).toISOString()}
  return {items,previous,stamp,now,lead}
}

test('verified charts never promote an unchecked English cover, even from the held public chart',()=>{
  const {items,previous,stamp,now,lead}=breakingEdition()
  const reading={global:10,english:10}
  items[5].ranking.language='zh'
  items[5].title='国际新闻报道'
  // The new verified charts can legitimately differ from each other.
  items[8].ranking.home=false
  items[10].ranking.home=true
  items.push({...items[3],id:'unchecked',englishRank:undefined,ranking:{language:'en',home:false}})
  previous.listings.unchecked={englishRank:5}
  for(const prior of [{},previous]){
    const result=publicNews(items,stamp,prior,now,lead,reading)
    assert.deepEqual(chart(result),chart(items))
    assert.deepEqual(result.filter(r=>r.ranking.home),items.filter(r=>r.ranking.home))
    assert.ok(!result.at(-1).englishRank)
  }
  assert.throws(()=>publicNews(items,stamp,previous,now,lead,{...reading,english:9}),/Incomplete reading/)
  items[2].englishRank=1
  assert.throws(()=>publicNews(items,stamp,previous,now,lead,reading),/Incomplete reading/)
})

test('an eligible collector lead changes only the first held English slot or swaps with its prior slot',()=>{
  const {items,previous,stamp,now,lead}=breakingEdition()
  const input=structuredClone(items),prior=items.slice(1).map(s=>s.id)
  assert.deepEqual(chart(publicNews(items,stamp,previous,now)),prior)
  const added=publicNews(items,stamp,previous,now,lead)
  assert.deepEqual(chart(added),[lead.id,...prior.slice(1)])
  assert.deepEqual(added.map(s=>s.ranking.home),items.map(s=>s.ranking.home))
  delete previous.listings[prior[6]]
  previous.listings[lead.id]={englishRank:7}
  const promoted=chart(publicNews(items,stamp,previous,now,lead))
  assert.deepEqual(promoted,[lead.id,...prior.slice(1,6),prior[0],...prior.slice(7)])
  assert.equal(new Set(promoted).size,10)
  assert.deepEqual(items,input)
  const next={homeSince:stamp,listings:Object.fromEntries(promoted.map((id,i)=>[id,{englishRank:i+1}]))}
  assert.deepEqual(chart(publicNews(items,stamp,next,now+60000,lead)),promoted)
})

test('the breaking lead also overrides a normal vacancy repair, without moving unaffected slots',()=>{
  const {items,previous,stamp,now,lead}=breakingEdition()
  const remaining=items.filter((_,i)=>i!==4)
  const repaired=chart(publicNews(remaining,stamp,previous,now))
  assert.equal(repaired[3],lead.id)
  const expected=[...repaired]
  expected[0]=lead.id
  expected[3]=repaired[0]
  assert.deepEqual(chart(publicNews(remaining,stamp,previous,now,lead)),expected)
})

test('stale, future, untrusted or unqualified promotions leave the ordinary projection unchanged',()=>{
  const {items,previous,stamp,now,lead}=breakingEdition()
  const first=items[0]
  const ordinary=publicNews(items,stamp,previous,now)
  for(const invalid of [null,{}, {id:'bogus'},{id:items[1].id},{at:'not a date'},
    {at:new Date(Date.parse(stamp)-1).toISOString()},{at:new Date(now+1).toISOString()},
    {key:''},{key:'Mixed Case'},{key:'x'.repeat(129)}]){
    const marker=invalid&&Object.keys(invalid).length?{...lead,...invalid}:invalid
    assert.deepEqual(publicNews(items,stamp,previous,now,marker),ordinary)
  }
  for(const change of [{platform:'Sina'},{englishRank:2},{ranking:{...first.ranking,home:false}},
    {ranking:{...first.ranking,language:'zh'}},{review:{...first.review,status:'flagged'}},
    {review:{...first.review,sourceStatus:'unknown'}},{correction:{verdict:'no'}},
    {imageRestricted:true},{imageURL:'https://example.org/image.jpg'},{imageCredit:'File photo'},
    {imageSourceURL:items[3].url},{url:items[4].url},{kind:'original'}]){
    const rows=[{...first,...change},...items.slice(1)]
    assert.deepEqual(publicNews(rows,stamp,previous,now,lead),publicNews(rows,stamp,previous,now))
  }
  const reversed=items.toReversed()
  assert.deepEqual(publicNews(reversed,stamp,previous,now,lead),publicNews(reversed,stamp,previous,now))
})

test('a lost slot never displaces another retained article merely to rebalance publishers',()=>{
  const {items,previous,stamp,now,lead}=breakingEdition()
  for(const i of [2,5,9])items[i].source='Shared newsroom'
  const other={...items[4],id:'other',englishRank:undefined,title:'Tourists visit reopened royal palace',source:'Another desk'}
  const remaining=[...items.filter((_,i)=>i!==4),other]
  const expected=items.slice(1).map(row=>row.id)
  expected[3]=expected[0]
  expected[0]=lead.id
  assert.deepEqual(chart(publicNews(remaining,stamp,previous,now,lead)),expected)
})

test('an older public report of the same event provides the swap slot across publishers',()=>{
  const {items,previous,stamp,now,lead}=breakingEdition()
  items[0].title='Japan struck by magnitude 7.8 earthquake'
  items[6].title='Powerful 7.8-magnitude earthquake strikes Japan'
  lead.key='quake:japan:7.8'
  const expected=items.slice(1).map(s=>s.id)
  expected[5]=expected[0]
  expected[0]=lead.id
  assert.deepEqual(chart(publicNews(items,stamp,previous,now,lead)),expected)
})
