import test from 'node:test'
import assert from 'node:assert/strict'
import {articleID} from './parse.mjs'
import {groupEdition,linkEvents,markEvents} from './events.mjs'
const start=Date.parse('2026-12-27T13:00:00Z')
function story(title,language='zh',i=0,delta=0) {
  const url='https://www.example.org/articles/'+i
  return {url,id:articleID(url),source:'Source '+i,title,topic:'国际',summary:'Desk '+i,related:[],
    review:{sourceStatus:'matched',safety:'passed'},publishedAt:new Date(start+delta).toISOString(),ranking:{language}}
}
const a=story('巴黎标志性百货商店BHV在营业170年后永久关门')
const b=story('Bazar no more: Historic Paris department store BHV shuts for good','en',1,-1800000)
const group=(...rows)=>linkEvents(groupEdition(rows))
test('cross-language coverage preserves both stories and links in both directions',()=>{
 const [x,y]=group(a,b)
 assert.ok(x.eventID && x.eventID===y.eventID)
 assert.equal(x.eventID,group(b,a)[0].eventID)
 assert.deepEqual(x.related,[{source:b.source,title:b.title,publishedAt:b.publishedAt,url:b.url}])
 assert.equal(y.related[0].url,a.url)
 assert.equal(y.id,b.id);assert.equal(y.summary,b.summary)
 assert.deepEqual(a.related,[])
 assert.deepEqual(group(x,y),[x,y])
})
test('other publishers, scripts, currencies and disasters are matched using independent facts',()=>{
 for(const [left,right,lang] of [
  ['日本发生7.2级地震','Magnitude 7.2 earthquake hits Japan','en'],
  ['美联储降息25个基点','Federal Reserve cuts interest rates by 25 basis points','en'],
  ['巴西圣保罗机场关闭','Aeroporto de São Paulo fecha no Brasil','pt'],
  ['特斯拉發布新款 Model Y','Tesla launches new Model Y','en'],
  ['巴黎 ABC 百货公司重新开业','Paris ABC department store re-opens','en'],
  ['巴黎 ABC 百货公司推迟重开','Paris ABC department store delays reopening','en'],
  ['以色列空袭加沙造成3人死亡','Israeli airstrike kills 3 in Gaza','en'],
  ['台北 ABC 百貨公司結業','Historic ABC department store closes in Taipei','en'],
  ['SpaceX 发射 23 颗卫星','SpaceX launches 23 satellites','en']
 ]){
  const rows=group(story(left),story(right,lang,2))
  assert.ok(rows[0].eventID&&rows[0].eventID===rows[1].eventID,left)
 }
})
test('a shared venue and count, touring production or completed repair identify the same event',()=>{
 for(const [left,right,hours] of [
  ['加州锡克教寺庙传枪响 6人送医伤势未明','Six people hospitalised after shooting at Sikh temple in California',1],
  ['德州教堂发生枪击 三人受伤','Three injured in Texas church shooting',1],
  ['美剧《咸美顿》中港六市巡演取消 评论忧「一国两制」渐失影响推动「文化之都」',
    'Hamilton tour dates cancelled in Hong Kong and mainland China',2],
  ['《Cats》悉尼巡演取消','Cats tour cancelled in Sydney',1],
  ['历时 6 小时 9 分钟，两名宇航员成功拆换国际空间站 354 公斤故障冷却泵模块',
    'ISS astronauts complete second spacewalk for pump module replacement',4],
  ['航天员已更换国际空间站天线','Astronauts replaced the antenna on the International Space Station',1]
 ]){
  const [x,y]=group(story(left),story(right,'en',1,-hours*3600000))
  assert.ok(x.eventID&&x.eventID===y.eventID,right)
  assert.equal(x.related[0].url,y.url)
  assert.equal(y.related[0].url,x.url)
 }
})
test('similar incidents, performances and spacewalks retain conflicting facts and later developments',()=>{
 const shooting='加州锡克教寺庙传枪响 6人送医伤势未明'
 const tour='《汉密尔顿》香港巡演取消'
 const repair='宇航员成功拆换国际空间站冷却泵模块'
 for(const [left,right] of [
  [shooting,'Seven injured in California Sikh temple shooting'],
  [shooting,'Twenty-six injured in California Sikh temple shooting'],
  [shooting,'Six days after shooting at California Sikh temple'],
  [shooting,'Six injured in California church shooting'],
  [shooting,'Six people hospitalised after shooting at Sikh temple in Texas'],
  [shooting,'Six dead after shooting at Sikh temple in California'],
  [shooting,'Police arrest suspect after California gurdwara shooting leaves six injured'],
  [tour,'Cats tour cancelled in Hong Kong'],
  [tour,'Hamilton tour cancelled in Tokyo'],
  [tour,'Hamilton tour delayed in Hong Kong'],
  [repair,'ISS astronauts complete spacewalk for battery replacement'],
  [repair,'ISS astronauts begin spacewalk for pump replacement'],
  [repair,'ISS astronauts will complete spacewalk for pump replacement'],
  ['宇航员成功拆换国际空间站 354 公斤冷却泵','ISS astronauts replaced 650 kg pump']
 ])assert.ok(group(story(left),story(right,'en',1)).every(x=>!x.eventID),right)
})
test('do not merge denials, delayed reopenings, different products or unrelated casualties',()=>{
 for(const [left,right] of [
  ['巴黎 ABC 百货公司重开','Paris ABC department store delays reopening'],
  ['巴黎 ABC 百货公司重开','Paris ABC department store cancels reopening'],
  ['巴黎 ABC 百货公司关门','Paris ABC department store will not close'],
  ['巴黎 ABC 百货公司关门','Paris ABC department store isn’t closing'],
  ['巴黎 ABC 百货公司不会关门','Paris ABC department store closes'],
  ['美联储降息25个基点','Fed rules out rate cut of 25 basis points'],
  ['特斯拉发布新款 Model Y','Tesla launches new Model X'],
  ['日本大阪发生7.2级地震','Magnitude 7.2 earthquake hits Tokyo, Japan'],
  ['以色列空袭加沙造成3人死亡','Israeli airstrike kills 3 in Lebanon'],
  ['以色列空袭加沙造成3人死亡','Israeli airstrike kills 3 in Syria'],
  ['以色列空袭造成3人死亡','Israeli airstrike kills 3 in Lebanon']
 ])assert.ok(group(story(left),story(right,'en',1)).every(x=>!x.eventID),right)
})
test('a related link alone cannot override an incompatible action or a negation',()=>{
 for(const title of ['History of the BHV department store in Paris','Paris BHV department store is not closing']){
  const other={...b,title}
  const linked={...a,related:[{title,source:b.source,url:b.url,publishedAt:b.publishedAt}]}
  assert.ok(group(linked,other).every(x=>!x.eventID),title)
 }
})
test('preserve new developments, disjoint places, incompatible figures and distinct actions',()=>{
 for(const [left,right] of [
  ['贝鲁特大爆炸案调查再推进 黎巴嫩前军方高层遭逮捕',"Serbia's former PM Vucevic arrested in corruption investigation"],
  ['美联储降息25个基点','Fed raises rates by 25 basis points'],
  ['日本发生7.2级地震','Magnitude 6.1 earthquake hits Japan'],
  ['巴黎 ABC 百货商店关门','Paris department store XYZ closes'],
  ['巴黎 ABC 百货商店关门','London department store ABC closes'],
  ['巴黎 ABC 百货商店关门','ABC department store in Paris reopens'],
  ['巴黎 ABC 百货商店关门','Paris department store ABC plans to close'],
  ['巴黎 ABC 百货商店关门','Paris department store ABC closes after fire'],
  ['巴西圣保罗机场关闭','Police investigate a theft at São Paulo airport in Brazil']
 ])assert.ok(group(story(left),story(right,'en',1)).every(x=>!x.eventID),left)
})
test('never group untrusted rows, archived lookalikes, personal posts or delayed updates',()=>{
 for(const changes of [{platform:'X'},{platform:'Bluesky'},{author:{}},{kind:'repost'},{kind:'original'},
  {review:{safety:'passed',sourceStatus:'unknown'}},{review:{safety:'blocked'}},{correction:{verdict:'no'}},
  {publishedAt:new Date(start+17*3600000).toISOString()}]){
  const rows=markEvents([a,{...b,...changes,eventID:a.id}])
  assert.ok(rows.every(r=>!r.eventID))
 }
})
test('a held global chart replaces just the duplicate slot with an already illustrated English lead',()=>{
 const rows=[a,b,...Array.from({length:9},(_,i)=>story('Desk report '+i,'en',i+2))].map((x,i)=>
  ({...x,imageURL:'image'+i,englishRank:i||null,ranking:{...x.ranking,home:i<10}}))
 const marked=group(...rows), top=marked.filter(x=>x.ranking.home)
 assert.equal(top.length,10)
 assert.equal(new Set(top.map(x=>x.eventID??x.id)).size,10)
 assert.equal(top[0].id,a.id);assert.equal(top[1].id,rows[10].id)
 assert.deepEqual(top.slice(2).map(x=>x.id),rows.slice(2,10).map(x=>x.id))
 assert.equal(marked.filter(r=>r.englishRank).length,10)
 assert.deepEqual(marked,group(...marked))
})

function confirmations(){
  const zh='古共中央机关报确认哈瓦那港遭美军袭击'
  const en='Cuban state media confirms US strikes on Havana port'
  const summary='古巴的官方媒体确认，哈瓦那港部分设施在当天凌晨遭到袭击。'
  const news=(title,source,url,lead,offset,extra={})=>({
    ...story(title,title===en?'en':'zh',0,offset),source,url,id:articleID(url),summary:lead,body:'',
    region:'全球',score:1,...extra
  })
  const cns=news(zh,'China News Service','https://www.chinanews.com.cn/gj/2026/12-28/10756143.shtml',summary,0)
  const sina=news(zh,'Sina News','https://news.sina.com.cn/w/2026-12-28/doc-inkfssvz4614567.shtml','央视 · '+summary,-26000,{platform:'Sina'})
  const reuters=news(en,'Reuters','https://bsky.app/profile/reuters.com/post/3n5pwx4c2hc2q','State-run newspaper reports a strike on the port.',17*60000,{
    platform:'Bluesky',handle:'@reuters.com',
    related:[{source:'Reuters',title:en,original:true,url:'https://www.reuters.com/world/americas/cuban-state-media-confirms-us-strikes-havana-port-2026-12-28/'}]
  })
  return [cns,sina,reuters]
}
test('an attributed port strike confirmation groups across languages and exact reprints only',()=>{
  const [cns,sina,rt]=confirmations()
  const rows=group(cns,sina,rt)
  assert.ok(rows.every(r=>r.eventID&&r.eventID===rows[0].eventID))
  assert.deepEqual(rows[0].related.map(ref=>ref.platform),['Sina','Bluesky'])
  assert.equal(rows[0].related[1].handle,rt.handle)
  assert.deepEqual(rows[2].related[0],rt.related[0])
  assert.deepEqual(group(...rows),rows)
  assert.deepEqual(group(rt,sina,cns).map(r=>r.eventID),rows.map(r=>r.eventID))
  assert.deepEqual(rows.map(r=>[r.id,r.url,r.summary]),[cns,sina,rt].map(r=>[r.id,r.url,r.summary]))
  const [a,b]=group(story('乌克兰官媒证实敖德萨机场遭俄军空袭'),
    story('Ukrainian state media confirms Russian airstrikes on Odesa airport','en',1))
  assert.ok(a.eventID&&a.eventID===b.eventID)
})
test('a different speaker, site, facility, actor, denial, personal post or later update stays separate',()=>{
  const [cns,sina,rt]=confirmations()
  const separate=x=>assert.ok(group(cns,x).every(r=>!r.eventID),x.title)
  for(const title of [
    'Cuban state media confirms US strikes on Havana airport',
    'Cuban state media confirms US strikes on Santiago port',
    'Cuban official news agency confirms US strikes on Havana port',
    'Russian state media confirms US strikes on Havana port',
    'Cuban state media confirms Russian strikes on Havana port',
    'Cuban state media denies US strikes on Havana port',
    'US state media confirms Cuban strikes on Havana port',
    'Cuba condemns US strikes on Havana port',
    'US strikes Havana port: satellite images show aftermath'
  ]) separate(story(title,'en',1))
  separate({...sina,summary:'A separate development in the same town.'})
  for(const change of [
    {publishedAt:new Date(start+3600001).toISOString()},{author:{}},{forwardedBy:{}},{linkShared:true},
    {kind:'repost'},{review:{safety:'passed',sourceStatus:'unknown'}},{handle:'@example.net'},
    {related:[]},{related:[{...rt.related[0],url:'https://example.org/invalid'}]},
    {related:[{...rt.related[0],title:'Unrelated update'}]},{platform:'X'},{originalID:cns.id}
  ])separate({...rt,...change})
  separate({...sina,url:'https://example.org/invalid',id:articleID('https://example.org/invalid')})
})

test('published platform groups revalidate the article and respect per-reader reporting', async t=>{
  const {formatEdition}=await import('../edition.mjs')
  const {validPublishedEdition}=await import('../published.mjs')
  const {Store}=await import('../store.mjs')
  const time=Date.now()-1000
  const stamp=new Date(time).toISOString()
  const other=Array.from({length:10},(_,i)=>{
    const url='https://www.bbc.co.uk/news/articles/edition'+i
    return {...story('Other newsletter '+i,'en',i),url,id:articleID(url),source:'BBC News',
      region:'全球',score:30-i,body:'',englishRank:i+1,ranking:{language:'en',home:true},
      publishedAt:new Date(time-5000).toISOString()}
  })
  const rows=confirmations().map(r=>({...r,publishedAt:new Date(time-1800000+Date.parse(r.publishedAt)-start).toISOString()}))
  const edition=formatEdition({stories:[...other,...rows],lastAttemptAt:stamp,updatedAt:stamp,feedCount:12})
  assert.ok(validPublishedEdition(edition))
  const invalid=structuredClone(edition)
  invalid.stories.at(-1).related=invalid.stories.at(-1).related.filter(r=>!r.original)
  assert.equal(validPublishedEdition(invalid),false)
  const db=new Store(':memory:')
  t.after(()=>db.close())
  const [reader,otherReader]=[0,1].map(()=>db.identify('Bearer '+db.session().token))
  db.importNews(edition.stories,stamp,null,[])
  const [cns,sina,rt]=rows
  const links=id=>db.story(id,cns.id).related.map(r=>r.url)
  assert.deepEqual(links(reader),[sina.url,rt.url])
  db.report(reader,rt.id,'Do not show this report')
  assert.deepEqual(links(reader),[sina.url])
  db.report(reader,sina.id,'Do not show this report')
  assert.deepEqual(links(reader),[])
  assert.deepEqual(links(otherReader),[sina.url,rt.url])
})
