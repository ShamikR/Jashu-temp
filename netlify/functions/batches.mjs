import {getStore} from '@netlify/blobs'
import {getUser,admin,verifyRequestOrigin} from '@netlify/identity'
import {schedule} from '../../schedule.mjs'
export const config={path:'/api/batches'}

// Netlify may supply a verified session with only the subject and email.
// The confirmation timestamp belongs to the full Identity record.
export async function currentAdmin(context){
 // The injected Identity context token may be the operator token. Use the
 // visitor's session cookie for /user, and only send it to our own site.
 const jwt=context?.cookies?.get('nf_jwt')
 if(jwt){
  const url=new URL('/.netlify/identity/user',process.env.URL||'https://whisper-of-the-wild.netlify.app')
  const response=await fetch(url,{headers:{Authorization:'Bearer '+jwt},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)})
  if([401,403].includes(response.status))return null
  if(!response.ok)throw Error('Identity unavailable')
  const profile=await response.json()
  if(!profile.id||!profile.email||!profile.confirmed_at)return null
  return {id:profile.id,email:profile.email,confirmedAt:profile.confirmed_at,roles:profile.app_metadata?.roles}
 }
 // Some runtimes supply verified claims instead of forwarding the cookie.
 const session=await getUser()
 if(!session?.id||!session.email)return null
 if(session.confirmedAt)return session
 const profile=await admin.getUser(session.id)
 return profile.id===session.id&&profile.email?.toLowerCase()===session.email.toLowerCase()&&profile.confirmedAt?profile:null
}

export default async (req,context)=>{
 if(req.method==='POST'){
  try{verifyRequestOrigin(req)}catch{
   console.warn('Batch update rejected by origin check')
   return Response.json({message:'Please reopen the dashboard on this website.'},{status:403})
  }
 }
 const response=await schedule(req,getStore({name:'wildlife-trips',consistency:'strong'}),()=>currentAdmin(context))
 if(req.method==='POST'&&!response.ok)console.warn('Batch update failed',response.status)
 return response
}
