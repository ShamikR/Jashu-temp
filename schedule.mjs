function isAdmin(user){
 if(!user?.confirmedAt||!user.email)return false
 const emails=(process.env.WHISPER_BATCH_ADMINS||'').split(',').map(s=>s.trim().toLowerCase())
 return emails.includes(user.email.toLowerCase())||(Array.isArray(user.roles)&&user.roles.includes('admin'))
}
const seeded=[
 {location:'Kanha',start:'2027-01-15',end:'2027-01-20',spots:8},
 {location:'Gir Safari',start:'2027-03-05',end:'2027-03-12',spots:10}
]
const validDate=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}})
export async function schedule(req,store,getUser){
 const read=req.method==='GET'
 if(!read&&req.method!=='POST')return reply({message:'Unsupported method.'},405)
 const dashboard=read&&req.url&&new URL(req.url).searchParams.get('admin')==='1'
 let user
 if(!read||dashboard){
  try{user=await getUser()}catch{
   return reply({message:'Unable to verify your account right now. Please try again.'},503)
  }
  if(!isAdmin(user))return reply({message:user?.confirmedAt?'This account needs the admin role in Netlify Identity.':'Please sign in again to save changes.'},403)
 }
 if(read){
  const current=await store.getWithMetadata('schedule',{type:'json'})
  return reply({batches:current?.data??seeded,revision:current?.etag??null,...(dashboard?{email:user.email}:{})})
 }
 const {revision,batches}=await req.json().catch(()=>null)||{}
 if(!Array.isArray(batches)||batches.length>5||!(revision===null||typeof revision==='string'&&revision.length>0&&revision.length<=256))return reply({message:'Invalid schedule.'},400)
 const trips=[]
 for(const data of batches){
  const {location,start,end,spots}=data||{}
  if(typeof location!=='string'||!location.trim()||location.length>80||!validDate(start)||!validDate(end)||end<start||!Number.isInteger(spots)||spots<0||spots>9999)return reply({message:'Check the trip details.'},400)
  trips.push({location:location.trim(),start,end,spots})
 }
 trips.sort((a,b)=>a.start.localeCompare(b.start))
 const result=await store.setJSON('schedule',trips,revision===null?{onlyIfNew:true}:{onlyIfMatch:revision})
 if(!result.modified)return reply({message:'Schedule changed. Reload before editing.'},409)
 // A conditional PUT can succeed without returning an ETag. Retrieve the
 // committed revision from the strong store before allowing the next update.
 const saved=await store.getWithMetadata('schedule',{type:'json'})
 if(!saved?.etag)return reply({message:'Unable to confirm the save. Reload the dashboard to check the schedule.'},503)
 if(JSON.stringify(saved.data)!==JSON.stringify(trips))return reply({message:'Schedule changed. Reload before editing.'},409)
 return reply({batches:saved.data,revision:saved.etag})
}
