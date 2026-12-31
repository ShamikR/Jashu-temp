import {refreshSession,getUser,login,logout,handleAuthCallback,acceptInvite,requestPasswordRecovery,updateUser} from '@netlify/identity'
let signedInEmail
let invite
const el=id=>document.getElementById(id)
let revision, draft
async function api(route,body){
 if(body||route.includes('?admin'))await refreshSession()
 const headers={'Content-Type':'application/json'}
 const response=await fetch('/api/'+route,{cache:'no-store',credentials:'same-origin',headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
 const result=await response.json().catch(()=>{throw Error("Unable to connect. Refresh the page and sign in again.")})
 if(response.status===409){
  populate(await api('batches'))
  throw Error('The schedule changed. Review the latest list and try again.')
 }
 if(response.status===401||response.status===403){
  if(!el('edit').hidden)draft={email:signedInEmail,revision,editing,data:Object.fromEntries(new FormData(el('edit')))}
  el('panel').hidden=true
  el('signin').hidden=false
 }
 if(!response.ok)throw Error(result.message||'Please try again.')
 return result
}
async function run(fn,button){
 el('status').textContent='Please wait…'
 if(button)button.disabled=true
 try{el('status').textContent=(await fn())||''}
 catch(err){el('status').textContent=err.message;el('status').scrollIntoView({block:'nearest'})}
 finally{if(button)button.disabled=false}
}
let batches=[],editing=-1
const fields=el('edit').elements
function showList(){
 el('edit').hidden=true
 el('listing').hidden=false
}
function openForm(index,data=batches[index]||{}){
 editing=index
 el('formTitle').textContent=index<0?'Add batch':'Edit batch'
 for(const key of ['location','start','end','spots'])fields[key].value=data[key]??''
 fields.end.min=data.start||'2000-01-01'
 el('listing').hidden=true
 el('edit').hidden=false
 el('status').textContent=''
 fields.location.focus()
}
function confirmRemoval(trip,range){
 const dialog=el('deleteDialog')
 el('deleteDetails').textContent=trip.location+' · '+range
 dialog.returnValue='cancel'
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>resolve(dialog.returnValue==='delete'),{once:true})
  dialog.showModal()
 })
}
function populate(data){
 revision=data.revision
 batches=data.batches
 el('capacity').textContent=batches.length+' of 5 batches saved.'+(batches.length===5?' Edit or delete a batch to make room.':'')
 el('add').hidden=batches.length>=5
 el('rows').replaceChildren()
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date())
 batches.forEach((trip,i)=>{
  const row=document.createElement('article')
  row.innerHTML='<h3></h3><p></p><button>Edit</button><button>Delete</button>'
  row.querySelector('h3').textContent=trip.location
  const range=[trip.start,trip.end].map(d=>new Date(d).toLocaleDateString('en-GB',{dateStyle:'medium',timeZone:'UTC'})).join(' – ')
  row.querySelector('p').textContent=range+' · '+(trip.end<today?'Ended · Hidden on website':trip.spots+' spots left')
  const [edit,remove]=row.querySelectorAll('button')
  edit.onclick=()=>openForm(i)
  remove.setAttribute('aria-label','Delete '+trip.location+' batch')
  remove.onclick=async()=>{
   if(!await confirmRemoval(trip,range))return
   el('listing').inert=true
   try{
    await run(async()=>{
     const updated=await api('batches',{batches:batches.filter((_,j)=>i!==j),revision})
     populate(updated)
     return trip.location+' batch deleted.'
    },remove)
   }finally{el('listing').inert=false}
  }
  el('rows').append(row)
 })
 showList()
}
el('add').onclick=()=>openForm(-1)
el('cancel').onclick=showList
fields.start.onchange=()=>fields.end.min=fields.start.value
el('reveal').onclick=()=>{
 const input=el('signin').elements.password
 input.type=input.type==='password'?'text':'password'
 el('reveal').textContent=input.type==='password'?'Show password':'Hide password'
}
async function init(){
 el('signin').hidden=false
 const callback=await handleAuthCallback()
 if(callback?.type==='invite'||callback?.type==='recovery'){
  invite=callback.token
  el('signin').hidden=el('requestReset').hidden=true
  el('recovery').hidden=el('reset').hidden=false
  el('instructions').textContent=invite?'Set your admin password.':'Choose a new password.'
  return
 }
 const user=await getUser()
 if(!user)return location.search==='?invited=1'?'Password created. Sign in with your invited email.':''
 const schedule=await api('batches?admin=1')
 signedInEmail=schedule.email
 populate(schedule)
 el('signin').hidden=true
 el('panel').hidden=false
 if(draft){
  const pending=draft
  draft=null
  if(pending.email!==signedInEmail)return
  if(pending.revision!==revision)return 'The schedule changed while you were signed out. Review it before editing again.'
  openForm(pending.editing,pending.data)
  return 'Your changes are ready to review. Tap Save batch to finish.'
 }
}
function submit(id,handler){
 el(id).onsubmit=e=>{
  e.preventDefault()
  run(()=>handler(Object.fromEntries(new FormData(e.target))),e.submitter)
 }
}
submit('signin',async data=>{
 await login(data.email.trim().toLowerCase(),data.password)
 el('signin').reset()
 return init()
})
submit('change',async data=>{
 if(data.next!==data.confirm)throw Error('The new passwords do not match.')
 await login(signedInEmail,data.current)
 await updateUser({password:data.next})
 el('change').reset()
 return 'Password updated.'
})
submit('reset',async data=>{
 if(data.next!==data.confirm)throw Error('Passwords do not match.')
 if(invite){
  const account=await acceptInvite(invite,data.next)
  // Establish the Identity cookie for the newly accepted account.
  try{await login(account.email,data.next)}catch{
   location.replace('/admin?invited=1')
   return
  }
 }else await updateUser({password:data.next})
 location.replace('/admin')
})
el('forgot').onclick=()=>{
 el('requestReset').elements.email.value=el('signin').elements.email.value
 el('signin').hidden=true
 el('recovery').hidden=false
 el('status').textContent=''
}
submit('requestReset',async data=>{
 await requestPasswordRecovery(data.email.trim().toLowerCase())
 return 'Check your inbox for the password reset link.'
})
el('logout').onclick=()=>run(async()=>{await logout();location.replace('/admin')},el('logout'))
submit('edit',async data=>{
 const next=batches.slice()
 const trip={...data,location:data.location.trim(),spots:Number(data.spots)}
 if(!trip.location)throw Error('Enter a location.')
 if(trip.end<trip.start)throw Error('End date must be on or after the start date.')
 const adding=editing<0
 next[adding?next.length:editing]=trip
 el('edit').inert=true
 try{
  populate(await api('batches',{batches:next,revision}))
  return trip.location+(adding?' batch added.':' batch updated.')
 }finally{el('edit').inert=false}
})
run(init)
