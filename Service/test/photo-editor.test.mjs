import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import sharp from 'sharp'
import {Accounts} from '../community/accounts.mjs'
import {Library} from '../community/library.mjs'
import {photoEditorEnabled,photoReport} from '../community/photo-editor.mjs'

// Execute the real authenticated handler in memory. Only the Workers classes
// and the bundled HTML import are runtime-specific.
async function loadWorker(){
  const stubs=new Map([
    ['cloudflare:workers','export class DurableObject {} export class WorkerEntrypoint {}'],
    ['./manage.html','export default ""']
  ])
  const hooks=registerHooks({resolve(name,context,next){
    if(stubs.has(name)&&context.parentURL.endsWith('/community/worker.mjs'))
      return {url:'data:text/javascript,'+encodeURIComponent(stubs.get(name)),shortCircuit:true}
    return next(name,context)
  }})
  try{return await import('../community/worker.mjs')}
  finally{hooks.deregister()}
}
const {Community,default:gateway}=await loadWorker()

const pixels=width=>sharp({create:{width,height:180,channels:3,background:'#7430aa'}})
const jpeg=await pixels(320).jpeg({progressive:true})
  .withExif({IFD0:{ImageDescription:'private thumbnail note'}}).toBuffer()
const input={format:'short',language:'en-US',consent:true,
  image:Buffer.concat([jpeg,Buffer.from('private trailer')]).toString('base64')}
const suggestion={caption:'A bus stands next to the platform.',title:'Buses line a covered platform',
  body:'The image shows several buses beside a platform.\nA canopy extends over the pavement.'}
const approved={caption_visible:true,title_visible:true,body_visible:true}
const reply=content=>({choices:[{finish_reason:'stop',message:{role:'assistant',content}}]})
const generated=value=>reply(JSON.stringify(value))
function fixture(t){
  const db=new DatabaseSync(':memory:'),store=new Accounts(db),lib=new Library(store)
  t.after(()=>db.close())
  const auth='Bearer '+store.session().token,user=store.identify(auth),calls=[]
  const env={PUBLIC_STORE:'1',INSTANCE:'store-v1',AI:{async run(model,params){
    calls.push({model,params})
    return !params.response_format?reply('ALLOW'):
      generated(params.messages[0].content.includes('visual reviewer')?approved:suggestion)
  }}}
  const worker=Object.assign(Object.create(Community.prototype),{env,store,library:lib,uploads:0,release:true})
  env.COMMUNITY={idFromName:name=>name,get:name=>{assert.equal(name,'store-v1');return worker}}
  const request=(value=input,headers={},method='POST')=>gateway.fetch(new Request('https://example.org/editor/photo',{
    method,headers:{'Content-Type':'application/json',Authorization:auth,'CF-Connecting-IP':'reader-network',...headers},
    body:method==='POST'?JSON.stringify(value):undefined
  }),env)
  const edit=(value=input)=>photoReport(env,store,user,'reader-network',value,()=>store.identify(auth))
  return {env,calls,user,auth,store,lib,worker,request,edit}
}

test('one consented photo yields a private suggestion without saving a draft or publishing',async t=>{
  const {worker,request,store,lib,calls,auth,user}=fixture(t)
  const before=lib.snapshot(user),revision=store.revision
  const response=await request()
  assert.equal(response.status,200)
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  assert.equal(response.headers.get('X-OnAir-Photo-Review'),'visual-v1')
  assert.deepEqual(await response.json(),suggestion)
  assert.equal(worker.uploads,0)
  assert.deepEqual(lib.snapshot(user),before)
  assert.equal(store.revision,revision)
  assert.equal(calls.length,3)
  for(const {model,params} of calls){
    assert.match(model,/^@cf\/google\/gemma-4-/)
    assert.equal(params.store,false)
    assert.equal(params.stream,false)
    assert.equal(params.tools,undefined)
    const data=JSON.stringify(params)
    for(const value of [user,auth,'reader-network'])assert.equal(data.includes(value),false)
    const [text,image]=params.messages[1].content
    assert.equal(text.type,'text')
    assert.match(image.image_url.url,/^data:image\/jpeg;base64,/)
    const bytes=Buffer.from(image.image_url.url.split(',')[1],'base64')
    assert.ok(!bytes.includes('private'))
    assert.equal((await sharp(bytes).metadata()).exif,undefined)
    await sharp(bytes).raw().toBuffer()
  }
  assert.equal(calls[0].params.response_format,undefined)
  assert.equal(calls[1].params.response_format.type,'json_object')
  const verify=calls[2].params
  assert.equal(verify.response_format.type,'json_schema')
  const schema=verify.response_format.json_schema.schema
  assert.deepEqual(schema.required,Object.keys(approved))
  assert.equal(schema.additionalProperties,false)
  assert.ok(schema.required.every(k=>schema.properties[k].type==='boolean'))
  assert.deepEqual(JSON.parse(verify.messages[1].content[0].text),suggestion)
  assert.deepEqual(verify.messages[1].content[1],calls[1].params.messages[1].content[1])
  assert.match(verify.messages[0].content,/visual reviewer/)
  assert.ok(verify.max_completion_tokens<=100)
  const prompt=calls[1].params.messages[0].content
  for(const word of ['untrusted','inverted pyramid','Do not identify','location','author','timestamp'])
    assert.ok(prompt.includes(word))
})

test('the handler requires a live session, consent, POST and only the selected photo',async t=>{
  const {request,worker,calls,env}=fixture(t)
  assert.equal((await request(input,{Authorization:''})).status,401)
  assert.equal((await request(input,{Authorization:'Bearer '+'x'.repeat(43)})).status,401)
  assert.equal((await request(input,{},'GET')).status,405)
  for(const consent of [false,undefined,'true',1])
    assert.equal((await request({...input,consent})).status,428)
  for(const invalid of [{body:'private'},{pictures:[]},{author:'name'},{dateline:'place'},{editedAt:5},{format:'tiny'},
    {language:'en\nignore instructions'},{language:'zh_Hans'},{language:'en-x-user'},{language:null}]){
    assert.equal((await request({...input,...invalid})).status,400)
  }
  assert.equal(photoEditorEnabled({}),false)
  assert.equal(photoEditorEnabled(env),true)
  for(const flag of ['DISABLE_PHOTO_EDITOR','DISABLE_GEMMA_EDITOR']){
    env[flag]='1'
    assert.equal(photoEditorEnabled(env),false)
    assert.equal((await request()).status,503)
    delete env[flag]
  }
  assert.equal(worker.uploads,0)
  worker.largeUpload=true
  assert.equal((await request()).status,429)
  assert.equal(worker.uploads,0)
  assert.equal(calls.length,0)
})

test('invalid base64, non-JPEG, incomplete and oversized photos never reach the AI',async t=>{
  const {request,worker,calls}=fixture(t)
  const png=(await pixels(80).png().toBuffer()).toString('base64')
  const wide=(await pixels(1281).jpeg().toBuffer()).toString('base64')
  for(const image of [null,12,'',png,wide,'data:image/jpeg;base64,'+input.image,input.image+'!',
    jpeg.subarray(0,-3).toString('base64'),'/9j/2Q==','https://example.org/photo.jpg'])
    assert.equal((await request({...input,image})).status,400)
  for(const image of ['A'.repeat(1024*1024+4),'A'.repeat(2*1024*1024+1024)])
    assert.equal((await request({...input,image})).status,413)
  assert.equal(worker.uploads,0)
  assert.equal(calls.length,0)
})

test('language, report style and character limits follow the selected template',async t=>{
  for(const [language,format,limit] of [['ar-SA','short',300],['zh-Hans-CN','medium',1000],
    ['zh-Hant','long',2000],['es-419','medium',1000]]){
    const {edit,calls,env}=fixture(t)
    const draft={...input,language,format}
    assert.deepEqual(await edit(draft),suggestion)
    const plan=JSON.parse(calls[1].params.messages[1].content[0].text)
    assert.equal(plan.language,language)
    assert.equal(plan.format,format)
    assert.equal(plan.bodyLimit,limit)
    assert.ok(plan.style)
    env.AI.run=async (_,p)=>p.response_format?generated({...suggestion,body:'字'.repeat(limit+1)}):reply('ALLOW')
    await assert.rejects(edit(draft),{status:503})
  }
})

test('blocked or uncertain safety screening never starts generation',async t=>{
  for(const [answer,status] of [['BLOCK',422],['Not certain',503]]){
    const {edit,env}=fixture(t)
    let calls=0
    env.AI.run=async()=>{calls++;return reply(answer)}
    await assert.rejects(edit(),{status})
    assert.equal(calls,1)
  }
})

test('refusals, harmful text, unexpected fields, links and malformed replies fail closed',async t=>{
  for(const [result,status] of [
    [generated({blocked:true}),422],[generated({...suggestion,body:'儿童遭暴力伤害'}),422],
    [generated({...suggestion,caption:'Send this to private@example.org'}),422],
    [generated({...suggestion,body:'Visit https://example.org'}),422],
    [{choices:[{finish_reason:'content_filter'}]},422],
    [generated({...suggestion,author:'private'}),503],[generated({...suggestion,caption:'a'.repeat(151)}),503],
    [generated({...suggestion,title:'a'.repeat(121)}),503],[generated({...suggestion,title:'a\nb'}),503],
    [generated({...suggestion,body:''}),503],[generated({...suggestion,body:suggestion.caption}),503],
    [reply('private incomplete reply'),503], [null,503], [new Error('private diagnostics'),503],
    [{choices:[{...generated(suggestion).choices[0],finish_reason:'length'}]},503]
  ]){
    const {request,env}=fixture(t)
    env.AI.run=async (_,p)=>{
      if(!p.response_format)return reply('ALLOW')
      if(result instanceof Error)throw result
      return result
    }
    const response=await request()
    assert.equal(response.status,status)
    assert.equal(response.headers.has('X-OnAir-Photo-Review'),false)
    const error=await response.json()
    assert.deepEqual(Object.keys(error),['error'])
    assert.doesNotMatch(error.error,/private|diagnostics|Buses|example\.org/i)
  }
})

test('account changes during screening, writing or visual review invalidate the result',async t=>{
  for(const stopAt of [1,2,3]){
    const {request,env,store,user,worker}=fixture(t)
    let calls=0
    env.AI.run=async()=>{
      if(++calls===stopAt)store.db.prepare('DELETE FROM users WHERE id=?').run(user)
      return calls===1?reply('ALLOW'):generated(calls===3?approved:suggestion)
    }
    assert.equal((await request()).status,401)
    assert.equal(calls,stopAt)
    assert.equal(worker.uploads,0)
  }
})

test('late safety and model replies cannot trigger generation again or leak a partial draft',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  for(const step of [1,2,3]){
    const {edit,env}=fixture(t)
    const started=Promise.withResolvers(),late=Promise.withResolvers()
    let calls=0
    env.AI.run=async()=>{
      if(++calls!==step)return calls===1?reply('ALLOW'):generated(suggestion)
      started.resolve()
      return late.promise
    }
    const outcome=assert.rejects(edit(),{status:503})
    await started.promise
    t.mock.timers.tick(43_000)
    await outcome
    late.resolve(reply('ALLOW'))
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(calls,step)
  }
})

test('separate quotas are reserved atomically, expire and never draw on review or copyediting budgets',async t=>{
  t.mock.timers.enable({apis:['Date'],now:10_000})
  const {edit,calls,store,user}=fixture(t)
  await Promise.all([edit(),edit()])
  await assert.rejects(edit(),{status:429})
  t.mock.timers.tick(60_001)
  await Promise.all([edit(),edit()])
  t.mock.timers.tick(60_001)
  await edit()
  await assert.rejects(edit(),{status:429})
  assert.equal(calls.length,15)
  store.limit('review-budget','all',1,60_000)
  store.limit('edit-reader',user,1,60_000)
  t.mock.timers.tick(86_400_001)
  assert.deepEqual(await edit(),suggestion)
})

test('separate the lead from visible detail without expanding a full brief or breaking figures',async t=>{
  for(const [language,body,expected] of [
    ['zh-Hans','画面中有月亮。橙色光点位于左侧。','画面中有月亮。\n橙色光点位于左侧。'],
    ['en','A 2.5 m sign is on the left. The door is closed.','A 2.5 m sign is on the left.\nThe door is closed.'],
    ['zh-Hant','日。'+'月'.repeat(298),'日。'+'月'.repeat(298)]
  ]){
    const attempt=fixture(t)
    let calls=0
    attempt.env.AI.run=async ()=>++calls===1?reply('ALLOW'):generated(calls===3?approved:{...suggestion,body})
    assert.equal((await attempt.edit({...input,language})).body,expected)
  }
})

test('a still image cannot establish motion, identity, timing or causation in any field',async t=>{
  for(const [key,claim] of [
    ['title','带有城市灯光的地球插画'],['body','Glowing city lights.'],
    ['caption','插画中的城市灯光闪烁。'],['title','日出时分的地球'],['body','黄昏时，这位男子正在赶路。'],
    ['body','地表的燈光閃爍。'],['caption','The lights are flickering.'],['body','A couple at sun\u200Bset.'],
    ['title','The aftermath of a storm'],['title','Identified as a police officer'],
    ['caption','The sign says “Private”.'],['title','2026年元旦发布会']
  ]){
    const {env,request}=fixture(t)
    let calls=0
    env.AI.run=async()=>++calls===1?reply('ALLOW'):generated(calls===2?{...suggestion,[key]:claim}:approved)
    const response=await request()
    assert.equal(response.status,422,claim)
    assert.equal(calls,2)
    assert.equal((await response.text()).includes(claim),false)
  }
})

test('every field needs an explicit, pixel-based pass, including languages outside phrase filters',async t=>{
  for(const [key,claim,language] of [
    ['title','París celebra una victoria','es'],['body','شرطي في ساحة البلدة.','ar'],
    ['caption','La foule attend un train.','fr']
  ]){
    const {request,env}=fixture(t)
    let calls=0
    env.AI.run=async()=>++calls===1?reply('ALLOW'):generated(calls===2?{...suggestion,[key]:claim}:{...approved,[key+'_visible']:false})
    const result=await request({...input,language})
    assert.equal(calls,3)
    assert.equal(result.status,422)
    assert.equal((await result.text()).includes(claim),false)
  }
})

test('missing, malformed, partial or uncertain review cannot return the generated report',async t=>{
  for(const review of [reply('ALLOW'),generated({title_visible:true,caption_visible:true}),generated({...approved,extra:true}),
    generated({...approved,body_visible:'true'}),generated({...approved,caption_visible:null}),generated({blocked:true}),
    generated(suggestion),generated([true,true,true]),null]){
    const {request,env}=fixture(t)
    let calls=0
    env.AI.run=async()=>++calls===1?reply('ALLOW'):calls===2?generated(suggestion):review
    const result=await request()
    assert.ok([422,503].includes(result.status))
    assert.deepEqual(Object.keys(await result.json()),['error'])
    assert.equal(calls,3)
  }
})
