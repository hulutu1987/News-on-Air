import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {Accounts} from '../community/accounts.mjs'
import {Library} from '../community/library.mjs'
import {moderate} from '../community/moderation.mjs'
import {storyInput} from '../community/inputs.mjs'
import {publicStory} from '../community/public-story.mjs'
import {serve,origin} from '../share/worker.mjs'
import {route} from '../routes.mjs'
import {readPage} from '../reading.mjs'

const editedAt=Date.now()-86400000
const draft={title:'New library wing',body:'The new wing has a study area.\nAn atrium links the two floors.',
  topic:'文化',country:'',format:'medium',pictures:[],autoFormat:true}
function fixture(t){
  const db=new DatabaseSync(':memory:'),store=new Accounts(db)
  t.after(()=>db.close())
  const user=()=>{
    const authorization='Bearer '+store.session().token
    return {authorization,id:store.identify(authorization)}
  }
  return {store,db,user}
}
test('photo feature, reporting place and edit timestamp survive linked drafts and recovery without claiming a byline',t=>{
  const {store,user}=fixture(t),phone=user(),other=user(),tablet=user()
  const lib=new Library(store,true,true)
  const deviceID=randomUUID()
  const patch=(draft,baseDraftVersion)=>lib.patch(phone.id,{operationID:randomUUID(),deviceID,draft,baseDraftVersion})
  const updated={...draft,dateline:'St. John’s ',editedAt}
  patch({...updated,author:'Unauthorised'},0)
  const linked=store.redeem(tablet.id,store.issue(phone.id).code,'link').userID
  const snapshot=lib.snapshot(linked)
  assert.equal(snapshot.photoEditorEnabled,true)
  assert.deepEqual(snapshot.draft,updated)
  assert.equal(lib.snapshot(other.id).draft,null)
  patch(draft,1)
  assert.deepEqual(lib.snapshot(linked).draft,updated)
  assert.equal(lib.snapshot(linked).draftVersion,1)
  const olderClient={...draft,title:'Changed on older client'}
  patch(olderClient,1)
  assert.deepEqual(lib.snapshot(linked).history[0].draft,updated)
  assert.deepEqual(lib.snapshot(linked).draft,olderClient)
  assert.throws(()=>patch({...draft,dateline:'City\nForged byline'},2),{status:400})
  assert.equal(lib.snapshot(linked).draftVersion,2)
  patch(updated,2)
  patch({...draft,editedAt:editedAt+1000},3)
  assert.equal(lib.snapshot(linked).draft.dateline,undefined)
  assert.equal(lib.snapshot(linked).draft.editedAt,editedAt+1000)
})

test('publishing includes the checked dateline, account byline and device edit time across readers and shares',async t=>{
  const {store,db,user}=fixture(t),reporter=user(),viewer=user()
  const verify=(id,name)=>{
    store.profile(id,{name,contact:id+'@example.invalid',jpeg:Buffer.from('private-avatar')})
    store.review(db.prepare('SELECT submissionID FROM profiles WHERE userID=?').get(id).submissionID,true)
  }
  const place='Château <East> & South'
  const json={...draft,editedAt,dateline:' '+place+' ',author:'Spoofed',publishedAt:'2020-01-01',contact:'private-info'}
  const req={method:'POST',headers:{'content-type':'application/json',authorization:reporter.authorization},
    async *iterator(){yield Buffer.from(JSON.stringify(json))}}
  const checked=[]
  const screen=item=>moderate({AI:{run:async(_,input)=>{
    checked.push(JSON.parse(input.messages[1].content))
    return {choices:[{finish_reason:'stop',message:{role:'assistant',content:'ALLOW'}}]}
  }}},item)
  await assert.rejects(route(store,req,'/stories',screen),{status:403})
  verify(reporter.id,'Avery Ellis')
  verify(viewer.id,'Kai Lin')
  const result=await route(store,req,'/stories',screen)
  assert.deepEqual(checked,[{title:draft.title,body:draft.body,dateline:place,captions:[]}])
  const repost=store.repost(viewer.id,result.id)
  for(const post of [result,store.story(viewer.id,result.id),repost]){
    assert.equal(post.author.name,'Avery Ellis')
    assert.equal(post.dateline,place)
    assert.equal(post.editedAt,editedAt)
    assert.ok(Date.parse(post.publishedAt)>editedAt)
    const shared=publicStory(store,post.id)
    assert.equal(shared.author,'Avery Ellis')
    assert.equal(shared.dateline,place)
    assert.equal(shared.editedAt,editedAt)
    const res=await serve(new Request(origin+'/read/'+post.id),{STORIES:{getStory:async()=>shared}})
    const html=await res.text()
    assert.equal(res.status,200)
    assert.ok(html.includes('Château &lt;East&gt; &amp; South'))
    assert.ok(html.includes(new Date(editedAt).toISOString()))
    assert.doesNotMatch(html,/Spoofed|private-info|private-avatar|<East>/)
  }
  const local=readPage(db,result.id)
  assert.match(local,/Edited /)
  assert.ok(local.includes('&lt;East&gt;'))
})
test('legacy edits remain undated, malformed fields are rejected and unsafe locations are screened',async()=>{
  const legacy=await storyInput(draft)
  assert.equal(Object.hasOwn(legacy,'editedAt'),false)
  assert.equal(Object.hasOwn(legacy,'dateline'),false)
  for (const invalid of [{editedAt:Date.now()+3600000},{editedAt:1.5},{editedAt:String(editedAt)},
    {dateline:'x'.repeat(81)},{dateline:'x'.repeat(80)+' '},{dateline:'a\u0085b'},{dateline:'Town\u202Ename'},{dateline:'City\nCity'},{dateline:1}]){
    await assert.rejects(storyInput({...draft,...invalid}),{status:400})
  }
  await assert.rejects(moderate({},{...legacy,kind:'creator',dateline:'恐怖照片'}),{status:422})
})
