import {test} from 'node:test'
import assert from 'node:assert/strict'
import {schedule} from './schedule.mjs'
process.env.WHISPER_BATCH_ADMINS='owner@example.org'
test('only verified admin can update batches, conflicts are preserved',async()=>{
 let row=null
 const store={getWithMetadata:()=>row,setJSON:(key,data,opts)=>{
 if(row?opts.onlyIfMatch!==row.etag:!opts.onlyIfNew)return {modified:false}
 row={data,etag:crypto.randomUUID()}
 return {modified:true,etag:row.etag}
 }}
 const admin={email:'owner@example.org',confirmedAt:'2026-12-31'}
 const read=async()=> (await schedule({method:'GET'},store)).json()
 const write=(payload,user=admin)=>schedule({method:'POST',json:async()=>payload},store,()=>user)
 const initial=await read()
 assert.equal(initial.batches.length,2)
 for(const person of [null,{email:admin.email},{...admin,email:'other@example.org'}])assert.equal((await write(initial,person)).status,403)
 const trip=initial.batches[0]
 for(const batches of [Array(6).fill(trip),[{...trip,spots:-1}],[{...trip,start:'2027-02-30'}]])assert.equal((await write({...initial,batches})).status,400)
 const five=await (await write({...initial,batches:Array(5).fill(trip)})).json()
 assert.deepEqual(five,await read())
 assert.equal(five.batches.length,5)
 assert.equal((await write(initial)).status,409)
 assert.equal((await write({...five,batches:[]})).status,200)
 assert.deepEqual((await read()).batches,[])
})

import {currentAdmin} from './netlify/functions/batches.mjs'
import {getUser} from '@netlify/identity'
test('Identity claims without confirmedAt can delete only after same-account verification',async t=>{
 const email='owner@example.org', id=crypto.randomUUID()
 const identity={url:'https://example.invalid/.netlify/identity',token:'test-operator',user:{sub:id,email}}
 const old=globalThis.netlifyIdentityContext
 globalThis.netlifyIdentityContext=identity
 t.after(()=>{globalThis.netlifyIdentityContext=old})
 let profile={id,email,confirmed_at:'2026-12-31T00:00:00Z'}
 t.mock.method(globalThis,'fetch',async url=>{
  if(url===identity.url+'/user')return new Response(null,{status:401})
  assert.equal(url,identity.url+'/admin/users/'+id)
  return Response.json(profile)
 })
 let row=null
 const store={getWithMetadata:()=>row,setJSON:(key,data,opts)=>{
  assert.equal(row?opts.onlyIfMatch:opts.onlyIfNew,row?row.etag:true)
  row={data,etag:crypto.randomUUID()}
  return {modified:true,etag:row.etag}
 }}
 const read=async()=> (await schedule({method:'GET'},store)).json()
 const remove=async (payload,auth=currentAdmin)=>schedule(new Request('https://example.invalid/api/batches',{method:'POST',body:JSON.stringify(payload)}),store,auth)
 const initial=await read()
 const deletion={revision:null,batches:[initial.batches[1]]}
 assert.equal((await getUser()).confirmedAt,undefined)
 assert.equal((await remove(deletion,getUser)).status,403)
 assert.equal((await remove(deletion)).status,200)
 const after=await read()
 assert.deepEqual(after.batches,[initial.batches[1]])
 const last={revision:after.revision,batches:[]}
 const verified=profile
 for(const other of [{id,email},{...verified,id:crypto.randomUUID()},{...verified,email:'other@example.org'}]){
  profile=other
  assert.equal((await remove(last)).status,403)
  assert.deepEqual(await read(),after)
 }
 profile=verified
 assert.equal((await remove(last)).status,200)
 assert.deepEqual((await read()).batches,[])
})

test('a confirmed visitor session supports back-to-back adds, edits and deletion even without a write ETag',async t=>{
 const email='owner@example.org',id=crypto.randomUUID()
 const context={cookies:{get:name=>name==='nf_jwt'?'visitor-session':undefined}}
 let profile={id,email,confirmed_at:'2026-12-31T00:00:00Z'}, status=200
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  assert.equal(url.pathname,'/.netlify/identity/user')
  assert.equal(options.headers.Authorization,'Bearer visitor-session')
  assert.equal(options.redirect,'error')
  return Response.json(profile,{status})
 })
 let row=null
 const store={getWithMetadata:()=>row,setJSON:(key,data,opts)=>{
  if(row?opts.onlyIfMatch!==row.etag:!opts.onlyIfNew)return {modified:false}
  row={data,etag:crypto.randomUUID()}
  return {modified:true,etag:''}
 }}
 const read=async()=> (await schedule({method:'GET'},store)).json()
 const write=async(revision,batches)=>schedule({method:'POST',json:async()=>({revision,batches})},store,()=>currentAdmin(context))
 const initial=await read()
 const newTrip={location:' Test ',start:'2027-02-01',end:'2027-02-04',spots:6}
 const added=await (await write(null,[...initial.batches,newTrip])).json()
 assert.deepEqual(added,await read())
 assert.equal(added.batches[1].location,'Test')
 assert.ok(added.revision)
 const edit={...newTrip,location:'Changed',start:'2027-04-04',end:'2027-04-11',spots:0}
 const edited=await (await write(added.revision,[...initial.batches,edit])).json()
 assert.deepEqual(edited,await read())
 assert.deepEqual(edited.batches,[...initial.batches,edit])
 assert.equal((await write(added.revision,[])).status,409)
 const valid=profile
 for(const invalid of [{id,email},{...valid,email:'unknown@example.org'}]){
  profile=invalid
  assert.equal((await write(edited.revision,[])).status,403)
 }
 profile=valid
 status=401
 assert.equal((await write(edited.revision,[])).status,403)
 status=503
 assert.equal((await write(edited.revision,[])).status,503)
 assert.deepEqual(edited,await read())
 status=200
 assert.equal((await write(edited.revision,initial.batches)).status,200)
 assert.deepEqual((await read()).batches,initial.batches)
})

test('both admins can manage the same schedule, ordinary accounts and user-supplied roles cannot',async t=>{
 const owner={id:crypto.randomUUID(),email:'owner@example.org',confirmed_at:'2026-12-31'}
 const second={...owner,id:crypto.randomUUID(),email:'second@example.org',app_metadata:{roles:['admin']}}
 const third={...owner,id:crypto.randomUUID(),email:'other@example.org',user_metadata:{roles:['admin']}}
 let profile=second,row=null
 const context={cookies:{get:()=> 'mock-session'}}
 t.mock.method(globalThis,'fetch',async()=>Response.json(profile))
 const store={getWithMetadata:()=>row,setJSON:(key,data)=>{
  row={data,etag:crypto.randomUUID()}
  return {modified:true}
 }}
 const send=req=>schedule(req,store,()=>currentAdmin(context))
 const dashboard=()=>send(new Request('https://example.org/api/batches?admin=1'))
 const write=data=>send(new Request('https://example.org/api/batches',{method:'POST',body:JSON.stringify(data)}))
 const snapshot=await (await dashboard()).json()
 assert.equal(snapshot.email,second.email)
 assert.equal((await write({revision:snapshot.revision,batches:snapshot.batches.slice(1)})).status,200)
 profile=owner
 const updated=await (await dashboard()).json()
 assert.equal(updated.email,owner.email)
 assert.deepEqual(updated.batches,snapshot.batches.slice(1))
 assert.equal((await write({revision:updated.revision,batches:snapshot.batches})).status,200)
 for(profile of [third,{...second,confirmed_at:null},{...second,app_metadata:{roles:['member']}}]){
  assert.equal((await dashboard()).status,403)
  assert.equal((await write({...snapshot,roles:['admin']})).status,403)
 }
 const publicData=await (await send(new Request('https://example.org/api/batches'))).json()
 assert.equal('email' in publicData,false)
})
