'use strict';
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const animate=(el,frames,duration)=>!reduced.matches&&el?.animate(frames,{duration,easing:'cubic-bezier(.18,.75,.24,1)'})
const locate=id=>editor.querySelector('.card[data-id="'+id+'"]')
function fly(g,rect){
 const dest=locate(g.id)
 if(!dest||reduced.matches)return
 const target=dest.querySelector('.art').getBoundingClientRect()
 if(target.top<0||target.bottom>innerHeight){animate($('#unrated'),[{transform:'scale(1.45)'},{transform:'none'}],300);toast(g.name+' · Без оценки');return}
 const copy=dest.querySelector('.art').cloneNode(true)
 copy.classList.add('ghost')
 Object.assign(copy.style,{left:target.x+'px',top:target.y+'px',width:target.width+'px',height:target.height+'px',transformOrigin:'left top'})
 document.body.append(copy)
 const flight=animate(copy,[{transform:`translate(${rect.x-target.x}px,${rect.y-target.y}px) scale(${rect.width/target.width}) rotate(-9deg)`},{transform:'none'}],285)
 animate(dest,[{opacity:0},{opacity:0,offset:.87},{opacity:1}],290)
 flight.onfinish=()=>copy.remove()
}
function settle(id,rect){
 const el=locate(id)
 if(!el)return
 const r=el.getBoundingClientRect()
 const dx=rect?rect.left-r.left:0,dy=rect?rect.top-r.top:-9
 animate(el,[{transform:`translate(${dx}px,${dy}px) scale(1.06) rotate(3deg)`},{transform:'scale(.966)',offset:.75},{transform:'none'}],220)
 animate(el.closest('.drop'),[{boxShadow:'inset 0 0 0 1px var(--rim)',backgroundColor:'var(--active)'},{boxShadow:'none',backgroundColor:'var(--soft)'}],340)
}
let drag=null,suppress=false
// A new press is deliberate even immediately after a drop.
document.addEventListener('pointerdown',()=>{suppress=false},true)
editor.addEventListener('pointerdown',e=>{
 const card=e.target.closest('.card')
 if(!card||e.button!==0||board?.readonly||!e.isPrimary||drag)return
 const r=card.getBoundingClientRect()
 drag={card,id:card.dataset.id,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,r,ptr:e.pointerId}
 if(e.pointerType==='touch')drag.timer=setTimeout(beginDrag,220)
})
function beginDrag(){
 if(!drag||drag.ghost)return
 const d=drag
 d.ghost=d.card.cloneNode(true)
 d.ghost.classList.add('ghost')
 d.ghost.removeAttribute('data-action')
 d.ghost.inert=true
 d.ghost.setAttribute('aria-hidden','true')
 Object.assign(d.ghost.style,{width:d.r.width+'px',height:d.r.height+'px',left:'0',top:'0'})
 document.body.append(d.ghost)
 d.card.classList.add('lifted')
 document.body.classList.add('dragging')
 position()
 d.frame=requestAnimationFrame(track)
}
function position(){
 const d=drag
 d.ghost.style.transform=`translate3d(${d.x-d.dx}px,${d.y-d.dy}px,0)`+(reduced.matches?'':' rotate(3deg) scale(1.045)')
}
// Read the release point one last time, even when pointerup precedes the next frame.
function targetAt(d){
 const zone=document.elementFromPoint(d.x,d.y)?.closest('.drop')
 let before
 if(zone){
   for(const node of zone.querySelectorAll('.card')){
     if(node===d.card)continue
     const r=node.getBoundingClientRect()
     if(d.y<r.top||d.y<r.bottom&&d.x<r.left+r.width*.5){before=node;break}
   }
 }
 return {zone,before}
}
function track(){
 const d=drag
 if(!d)return
 d.frame=null
 const step=d.y<68?-14:d.y>innerHeight-68?14:0
 const {zone,before}=targetAt(d)
 position()
 if(zone!==d.zone){d.zone?.classList.remove('over');zone?.classList.add('over');d.zone=zone}
 if(d.before!==before){d.before?.classList.remove('insert');before?.classList.add('insert');d.before=before}
 if(step)window.scrollBy(0,step)
}
function requestTrack(){
 if(drag?.ghost&&!drag.frame)drag.frame=requestAnimationFrame(track)
}
window.addEventListener('scroll',requestTrack,{capture:true,passive:true})
window.addEventListener('pointermove',e=>{
 if(!drag||e.pointerId!==drag.ptr)return
 drag.x=e.clientX;drag.y=e.clientY
 if(!drag.ghost&&Math.hypot(drag.x-drag.sx,drag.y-drag.sy)>5){
   if(e.pointerType==='touch'){clearTimeout(drag.timer);drag=null;return}
   beginDrag()
 }
 requestTrack()
})
window.addEventListener('touchmove',e=>{if(drag?.ghost)e.preventDefault()},{passive:false})
function finish(cancel,event){
 const d=drag;drag=null
 if(!d)return
 clearTimeout(d.timer);if(!d.ghost)return
 suppress=true;setTimeout(()=>suppress=false,80)
 cancelAnimationFrame(d.frame)
 const r=d.ghost.getBoundingClientRect()
 const target=cancel?null:targetAt({...d,x:event.clientX,y:event.clientY})
 d.ghost.remove()
 document.body.classList.remove('dragging')
 d.card.classList.remove('lifted')
 d.zone?.classList.remove('over');d.before?.classList.remove('insert')
 if(target?.zone&&board&&!board.readonly){
   const rank=target.zone.dataset.rank||null
   move(d.id,rank,target.before?.dataset.id)
   $('#searchMessage').textContent=rank?'Игра на полке '+rank:'Оценка снята'
 }
 settle(d.id,r)
}
document.addEventListener('click',e=>{if(suppress){e.preventDefault();e.stopImmediatePropagation()}},true)
window.addEventListener('pointerup',e=>{if(drag?.ptr===e.pointerId)finish(false,e)})
window.addEventListener('hashchange',()=>finish(true))
window.addEventListener('pointercancel',()=>finish(true))
window.addEventListener('blur',()=>finish(true))
window.addEventListener('keydown',e=>{if(e.key==='Escape')finish(true)})
editor.addEventListener('contextmenu',e=>{if(drag)e.preventDefault()})
