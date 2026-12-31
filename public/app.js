const $=s=>document.querySelector(s)
const photos={
 b7:'Bengal tiger',a5:'Sunbird in flight',a11:'Deer in the forest',b8:'Leopard',b5:'Resting tiger',a9:'Rhinoceros beneath red blossoms',
 a6:'Tiger in the mist',b3:'Roller spreading its wings',a7:'Sloth bear',a4:'Owl on a branch',a8:'Tiger in the water',b14:'A wild cat in the grass',
 b4:'Sunbird beneath orange flowers',a3:'Tiger on a bend',b9:'Tiger on a wooded bank',b1:'Tiger walking towards the camera',a12:'Green bird on a branch',a2:'Tiger on a misty track',
 b2:'Tiger peering around a rock',a10:'Bird among the leaves',b10:'Sunlit forest trail',b11:'Tiger between trees',a1:'Tiger on a winding road',b13:'Tiger on a sandy path'
}
const ids=Object.keys(photos)
const src=id=>'photos/'+id+'.webp'
const viewer=$('#viewer')
let current=0,selected=0
function view(i){
 selected=(i+ids.length)%ids.length
 const id=ids[selected]
 $('#full').src=src(id)
 $('#full').alt=photos[id]
 $('.viewerBar span').textContent=(selected+1)+' / '+ids.length
 if(!viewer.open)viewer.showModal()
}
ids.forEach((id,i)=>{
 const button=document.createElement('button')
 button.innerHTML='<img loading="lazy" src="'+src(id)+'" alt="'+photos[id]+'">'
 button.hidden=i>=6
 button.onclick=()=>view(i)
 $('.wall').append(button)
})
$('#more').onclick=function(){
 const show=$('.wall').lastChild.hidden
 Array.from($('.wall').children).slice(6).forEach(el=>el.hidden=!show)
 this.textContent=show?'Show fewer':'Show all 24 photographs'
 if(!show)$('#gallery').scrollIntoView()
}
function advance(step){
 if(viewer.open)return view(selected+step)
 current=(current+step+5)%5
 const id=ids[current]
 $('#cover').src=src(id)
 $('#cover').alt=$('#caption').textContent=photos[id]
 $('#count').textContent='0'+(current+1)
 $('.line i').style.transform='translateX('+current*100+'%)'
}
document.querySelectorAll('.back,.forward').forEach(b=>b.onclick=()=>advance(b.classList.contains('back')?-1:1))
$('.expand').onclick=()=>view(current)
document.querySelectorAll('dialog').forEach(d=>{
 d.querySelector('.close').onclick=()=>d.close()
 d.onclick=e=>{if(e.target===d)d.close()}
})
const toggle=open=>{
 $('#menu').classList.toggle('open',open)
 $('.menu').setAttribute('aria-expanded',open)
}
document.onclick=e=>toggle(!!e.target.closest('.menu')&&!$('#menu').classList.contains('open'))
document.onkeydown=e=>{
 if(e.key==='Escape')toggle(false)
 if(!viewer.open&&$('.hero').getBoundingClientRect().bottom<100)return
 if(e.key==='ArrowLeft')advance(-1)
 if(e.key==='ArrowRight')advance(1)
}
for(const target of [$('.hero'),viewer]){
 let start
 target.ontouchstart=e=>start=e.touches[0]
 target.ontouchend=e=>{
 const end=e.changedTouches[0],dx=end.clientX-start.clientX
 if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(end.clientY-start.clientY))advance(dx<0?1:-1)
 }
}

const whatsapp='https://wa.me/918336915731?text='
function chatLink(label,message){
 const link=document.createElement('a')
 link.href=whatsapp+encodeURIComponent(message)
 link.className='primary'
 link.target='_blank'
 link.rel='noopener'
 link.textContent=label
 return link
}
function renderTrips(batches){
 const list=$('#trips')
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date())
 const active=batches.filter(t=>t.end>=today)
 const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
 $('#nextTitle').textContent=active.length===1?'Next trip from Kolkata':'Upcoming trips from Kolkata'
 list.replaceChildren()
 for(const trip of active){
  const range=fmt.formatRange?fmt.formatRange(new Date(trip.start),new Date(trip.end)):[trip.start,trip.end].map(d=>fmt.format(new Date(d))).join(' – ')
  const article=document.createElement('article')
  article.className='trip'
  article.innerHTML='<h3></h3><span>Dates<strong></strong></span><span>Spots left<strong></strong></span>'
  article.querySelector('h3').textContent=trip.location
  const [dates,spots]=article.querySelectorAll('strong')
  dates.textContent=range
  spots.textContent=trip.spots||'Full'
  const request=trip.spots?'I’d like to enquire about':'Please add me to the waitlist for'
  article.append(chatLink(trip.spots?'Enquire on WhatsApp':'Waitlist on WhatsApp','Hi Subhradeep, '+request+' the '+trip.location+' trip from Kolkata ('+range+').'))
  list.append(article)
 }
 if(!active.length)list.append(chatLink('Ask about upcoming dates','Hi Subhradeep, when is your next trip from Kolkata?'))
}
async function loadBatch(){
 try{
  const response=await fetch('/api/batches',{cache:'no-store'})
  if(!response.ok)throw Error()
  renderTrips((await response.json()).batches)
 }catch{renderTrips([])}
}
window.addEventListener('pageshow',loadBatch)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadBatch()})
