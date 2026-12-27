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
 const x=e.clientX,y=e.clientY
 drag={card,id:card.dataset.id,sx:x,sy:y,x,y,ptr:e.pointerId,touch:e.pointerType==='touch'}
 if(drag.touch)drag.timer=setTimeout(beginDrag,220)
})
function beginDrag(){
 if(!drag||drag.ghost)return
 const d=drag
 d.ghost=d.card.querySelector('.art').cloneNode(true)
 d.ghost.classList.add('ghost','held')
 d.badge=document.createElement('span')
 d.badge.className='dropBadge'
 d.badge.setAttribute('aria-hidden','true')
 document.body.append(d.ghost,d.badge)
 d.card.classList.add('lifted')
 document.body.classList.add('dragging')
 track()
}
function position(d){
 const x=Math.min(innerWidth-76,Math.max(8,d.x+(d.touch?-32:16)))
 const y=Math.min(innerHeight-123,Math.max(8,d.y-(d.touch?148:76)))
 d.ghost.style.transform=`translate3d(${x}px,${y}px,0)`+(reduced.matches?'':' rotate(4deg)')
 const badgeX=statusMeta[d.zone?.dataset.rank]?Math.max(76,Math.min(innerWidth-76,x+32)):x+32
 d.badge.style.transform=`translate3d(${badgeX}px,${y+87}px,0) translateX(-50%)`
}
// Measure layout slots, never the translated covers. Crossing a card can't
// move its own hit target. A wrapped row has its own first and last slots.
function dropIndex(slots,x,y,sorting){
 if(!slots.length)return 0
 let start=0
 for(let i=0;i<slots.length;i++){
   const here=slots[i],next=slots[i+1]
   if(next&&next.top===here.top)continue
   if(next&&y>=(here.top+here.height+next.top)/2){start=i+1;continue}
   for(let j=start;j<=i;j++){
     const slot=slots[j]
     const edge=sorting&&j<i?(slot.left+slot.width+slots[j+1].left)/2:slot.left+slot.width/2
     if(x<edge)return j
   }
   return sorting?i:i+1
 }
}
function targetAt(d){
 const zone=document.elementFromPoint(d.x,d.y)?.closest('.drop')
 if(!zone)return {}
 const lane=zone.querySelector('.lane')||zone
 const slots=d.zone===zone?d.slots:Array.from(lane.querySelectorAll('.card'),node=>({
   node,left:node.offsetLeft,top:node.offsetTop,width:node.offsetWidth,height:node.offsetHeight
 }))
 const rect=lane.getBoundingClientRect(),sorting=lane===d.card.parentElement
 const index=dropIndex(slots,d.x-rect.left+lane.scrollLeft,d.y-rect.top+lane.scrollTop,sorting)
 const from=sorting?slots.findIndex(s=>s.node===d.card):-1
 const before=slots[from>=0&&index>=from?index+1:index]?.node
 return {zone,slots,from,index,before}
}
function clearPreview(d){
 d.zone?.classList.remove('over')
 d.marker?.classList.remove('insertBefore','insertAfter')
 d.marker=null
 for(const el of d.shifted||[])el.style.removeProperty('transform')
 d.shifted=[]
 d.card.removeAttribute('data-position')
}
function preview(d,target){
 const {zone,slots,from,index,before}=target
 if(zone===d.zone&&index===d.index)return
 clearPreview(d)
 Object.assign(d,{zone,slots,index})
 if(!zone){d.badge.hidden=true;return}
 zone.classList.add('over')
 const rank=zone.dataset.rank
 d.badge.hidden=false
 d.badge.textContent=(rank?shelfTitle(rank)+' · ':'')+'№ '+(index+1)
 if(from>=0){
   // Move neighbours into the vacated slot without changing the saved order.
   for(let i=Math.min(index,from);i<=Math.max(index,from);i++){
     const item=slots[i],dest=slots[i===from?index:i+Math.sign(from-index)]
     item.node.style.transform=`translate3d(${dest.left-item.left}px,${dest.top-item.top}px,0)`
     d.shifted.push(item.node)
   }
   d.card.dataset.position='№ '+(index+1)
 }else if(slots.length){
   // A line keeps a full destination shelf from rewrapping under the pointer.
   d.marker=before||slots.at(-1).node
   d.marker.classList.add(before?'insertBefore':'insertAfter')
 }
}
function track(){
 const d=drag
 if(!d)return
 d.frame=null
 const target=targetAt(d)
 preview(d,target)
 position(d)
 // Continue scrolling at the edge even when a finger stops moving.
 const tray=target.zone?.matches('.tray')?target.zone:null
 if(tray){
   const r=tray.getBoundingClientRect(),top=tray.scrollTop
   if(d.y<r.top+28)tray.scrollTop-=9
   else if(d.y>r.bottom-28)tray.scrollTop+=9
   if(tray.scrollTop!==top)return
 }
 const step=d.y<56?-12:d.y>innerHeight-56?12:0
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
   if(drag.touch){clearTimeout(drag.timer);drag=null;return}
   beginDrag()
 }
 requestTrack()
})
window.addEventListener('touchmove',e=>{if(drag?.ghost&&e.cancelable)e.preventDefault()},{passive:false})
function finish(cancel,event){
 const d=drag;drag=null
 if(!d)return
 clearTimeout(d.timer);if(!d.ghost)return
 suppress=true;setTimeout(()=>suppress=false,80)
 cancelAnimationFrame(d.frame)
 const r=d.ghost.getBoundingClientRect()
 // pointerup can arrive before the scheduled animation frame.
 const target=cancel?null:targetAt({...d,x:event.clientX,y:event.clientY})
 d.ghost.remove();d.badge.remove()
 clearPreview(d)
 d.card.classList.remove('lifted')
 if(target?.zone&&board&&!board.readonly){
   const rank=target.zone.dataset.rank||null
   if(target.index!==target.from)move(d.id,rank,target.before?.dataset.id)
   $('#searchMessage').textContent=(rank?'Полка '+shelfTitle(rank):'Без оценки')+' · Позиция '+(target.index+1)
 }
 document.body.classList.remove('dragging')
 settle(d.id,r)
}
document.addEventListener('click',e=>{if(suppress){e.preventDefault();e.stopImmediatePropagation()}},true)
window.addEventListener('pointerup',e=>{if(drag?.ptr===e.pointerId)finish(false,e)})
window.addEventListener('hashchange',()=>finish(true))
window.addEventListener('pointercancel',()=>finish(true))
window.addEventListener('blur',()=>finish(true))
window.addEventListener('resize',()=>finish(true))
window.addEventListener('keydown',e=>{if(e.key==='Escape')finish(true)})
editor.addEventListener('contextmenu',e=>{if(drag)e.preventDefault()})

// The game banner spans the full width. Keep native scrolling and put its handle
// in the sticky layer below the artwork, out of the sliding game content.
function watchGameScroll(body){
 const rail=document.createElement('div'),thumb=document.createElement('div')
 rail.className='gameRail'
 rail.hidden=true
 rail.setAttribute('aria-hidden','true')
 rail.append(thumb)
 body.querySelector('.gameBar').append(rail)
 let range=0,travel=0,grab=0
 function update(){
   modal.classList.toggle('scrolled',body.scrollTop>102)
   modal.classList.toggle('moreBelow',range-body.scrollTop>1)
   if(!travel)return
   const progress=Math.max(0,Math.min(1,body.scrollTop/range))
   thumb.style.transform='translateY('+progress*travel+'px)'
 }
 body.addEventListener('scroll',update,{passive:true})
 if(typeof ResizeObserver==='undefined')return
 function measure(){
   // The previous handle can extend past a shorter card. Exclude it from scrollHeight.
   rail.hidden=true
   const height=body.clientHeight,content=body.scrollHeight
   range=content-height
   if(range<=0){travel=0;update();return}
   rail.hidden=false
   const length=rail.clientHeight
   const size=Math.min(96,length*.6,Math.max(32,length*height/content))
   travel=length-size
   thumb.style.height=size+'px'
   update()
 }
 function seek(e){
   if(!travel)return
   body.scrollTop=(e.clientY-rail.getBoundingClientRect().top-grab)*range/travel
 }
 // Keep a fast handle drag from starting a fling that swallows the next tap.
 rail.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false})
 rail.addEventListener('pointerdown',e=>{
   if(e.button!==0||!e.isPrimary)return
   if(e.pointerType==='mouse')e.preventDefault()
   rail.setPointerCapture(e.pointerId)
   grab=e.target===thumb?e.clientY-thumb.getBoundingClientRect().top:thumb.offsetHeight/2
   seek(e)
 })
 rail.addEventListener('pointermove',e=>{if(rail.hasPointerCapture(e.pointerId))seek(e)})
 const observer=new ResizeObserver(measure)
 observer.observe(body)
 observer.observe(body.querySelector('.gameContent'))
 body.classList.add('withGameRail')
 return observer
}

// Keep native vertical scrolling, pinch zoom and interactions with the rating controls.
let gameSwipe
function swipeStep(dx,dy){
 return Math.abs(dx)>=48&&Math.abs(dx)>Math.abs(dy)*1.5?(dx<0?1:-1):0
}
modal.addEventListener('pointerdown',e=>{
 gameSwipe=null
 if(modalState!=='game'||!e.isPrimary||e.pointerType!=='touch'||!e.target.closest('.gameContent')||
    e.target.closest('button,a,input,label,summary,.family,.similar'))return
 gameSwipe={pointer:e.pointerId,x:e.clientX,y:e.clientY,game:dialogGame}
})
modal.addEventListener('pointercancel',()=>{gameSwipe=null})
modal.addEventListener('pointerup',e=>{
 const start=gameSwipe
 gameSwipe=null
 if(!start||start.pointer!==e.pointerId||start.game!==dialogGame)return
 const step=swipeStep(e.clientX-start.x,e.clientY-start.y)
 if(step)browseGame(step)
})
