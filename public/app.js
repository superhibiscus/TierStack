'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const esc=escapeHTML,editor=$('#editor'),modal=$('#modal'),home=$('#home')
let board,selected,deleteTarget,routeToken=0,searchToken=0,searchTimer,dialogGame,modalState=''
let modalOpener,gameScrollObserver,queryRequest,metadataRequest,remainingResults=[],removedGame,rankChanged=false
// A phone still needs the bottom search sheet after rotating into landscape.
const phone=matchMedia('(max-width:760px), (pointer:coarse) and (max-width:980px) and (max-height:520px)')
const offlineFile=location.protocol==='file:'
const onlineStores=!offlineFile&&location.protocol==='https:'
let steam,catalogReady
const pendingScripts=new Map()
// Wait for the other deferred editor scripts, including on direct links.
const pageReady=new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}))
function loadCatalogFile(src){
 if(pendingScripts.has(src))return pendingScripts.get(src)
 const loading=new Promise((resolve,reject)=>{
   const script=document.createElement('script')
   script.onload=resolve
   script.onerror=()=>{pendingScripts.delete(src);reject(new Error(src))}
   script.src=src
   document.head.append(script)
 })
 pendingScripts.set(src,loading)
 return loading
}
function ensureCatalog(){
 // The standalone HTML already contains the catalog. Concurrent actions share one load.
 return catalogReady??=pageReady.then(async()=>{
   await Promise.all([
     typeof catalog==='undefined'&&loadCatalogFile('catalog.js'),
     typeof steamCatalog==='undefined'&&loadCatalogFile('steam.js'),
     typeof boardLink==='undefined'&&loadCatalogFile('links.js'),
     typeof gameAwards==='undefined'&&loadCatalogFile('awards.js').catch(()=>{})
   ])
   initCatalog()
   steam=steamFeed()
   return true
 }).catch(()=>false)
}
let chartTimer,shownChart
const statusMeta={
 playing:{label:'Прохожу',color:'#bba4ff'},
 dropped:{label:'Дропнул',color:'#a9a9b5'}
}
const shelfTitle=id=>statusMeta[id]?.label||id
const paths={
 flame:'M12 2c1 5-4 6-3 10-1.6-.7-2.6-2-2.8-3.8A8 8 0 1 0 20 14c0-5.3-4.3-9.5-8-12Zm0 20a3.5 3.5 0 0 1-3.5-3.5c0-2 2-3.1 3.5-5.5 1.5 2.4 3.5 3.5 3.5 5.5A3.5 3.5 0 0 1 12 22Z',
 controller:'M7 6h10c2 0 3 2 3.5 4l1.5 7a2.5 2.5 0 0 1-4.3 2L15 16H9l-2.7 3A2.5 2.5 0 0 1 2 17l1.5-7C4 8 5 6 7 6Zm-.5 5.5h4M8.5 9.5v4M15 12.5h.2M17 10.5h.2',
 categories:'M3.5 3.5h6v6h-6zM14.5 3.5h6v6h-6zM3.5 14.5h6v6h-6zM14.5 14.5h6v6h-6z',
 captions:'M4 5h16M4 10h16M4 15h11M4 20h8',
 playing:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M10 8l6 4-6 4Z',
 dropped:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9h6v6H9Z',
 folder:'M3 7V5a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 2h18',
 plus:'M12 5v14M5 12h14',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1-1.5 2.4m0 3v.1',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42',
 moon:'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z',close:'M6 6l12 12M6 18 18 6',
 search:'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0Zm-2.2 5.3L21 21',
 check:'m4 12 5 5L20 6',down:'m6 9 6 6 6-6',
 prev:'m15 6-6 6 6 6',next:'m9 6 6 6-6 6',
 external:'M6 18 18 6M6 6h12v12',
 reset:'M3 11a9 9 0 1 1 2.4 7.1M3 5v6h6',
 undo:'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
 compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-2.5 5.5L8 16l2.5-5.5Z',
 share:'M8 9H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-9a2 2 0 0 0-2-2h-3M12 15V2m-5 5 5-5 5 5',
 save:'M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M7 3v6h9V3M7 21v-8h10v8',
 png:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M3 16l5-5 5 5 3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
 stack:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
 trophy:'M6 3h12v5c0 4-2.5 7-6 7s-6-3-6-7zM6 5H2v1c0 3 2 5 4.7 5M18 5h4v1c0 3-2 5-4.7 5M12 15v3m-4 3h8m-6 0 2-3 2 3',
 trash:'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
 copy:'M5 16H3V3h13v2M8 8h13v13H8z',
 pen:'m14 5 5 5m-16 11 5-1L21 7a2 2 0 0 0-4-4L4 16z',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.4',
 upload:'M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4',
 settings:'M9.6 3.4a1.6 1.6 0 0 1 1.5-1.2h1.8a1.6 1.6 0 0 1 1.5 1.2l.4 1.3 2 1.2 1.4-.3a1.6 1.6 0 0 1 1.8.8L21 8a1.6 1.6 0 0 1-.2 1.9l-1 1v2.2l1 1a1.6 1.6 0 0 1 .2 1.9l-1 1.6a1.6 1.6 0 0 1-1.8.8l-1.4-.3-2 1.2-.4 1.3a1.6 1.6 0 0 1-1.5 1.2h-1.8a1.6 1.6 0 0 1-1.5-1.2l-.4-1.3-2-1.2-1.4.3a1.6 1.6 0 0 1-1.8-.8L3 16a1.6 1.6 0 0 1 .2-1.9l1-1v-2.2l-1-1A1.6 1.6 0 0 1 3 8l1-1.6a1.6 1.6 0 0 1 1.8-.8l1.4.3 2-1.2.4-1.3ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z'
}
const icon=(name,size=19)=>name==='cup'
 ?`<svg class="winnerCup" aria-hidden="true" width="${size}" height="${size}"><use href="#tierCup"/></svg>`
 :`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
const btn=(action,text,ico='',style='glass',attr='')=>`<button class="${style}" data-action="${action}" ${attr}>${ico?icon(ico):''}${text}</button>`
const circle=(action,ico,label,attr='')=>btn(action,'',ico,'circle',`aria-label="${label}" title="${label}" ${attr}`)
const attr=id=>`data-id="${esc(id)}"`
const count=n=>`${n} ${n%10===1&&n%100!==11?'игра':[2,3,4].includes(n%10)&&![12,13,14].includes(n%100)?'игры':'игр'}`
const isLight=()=>document.documentElement.dataset.theme==='light'
function updateTheme(change=false){
 if(change){
   document.documentElement.classList.add('changing');setTimeout(()=>document.documentElement.classList.remove('changing'),300)
   document.documentElement.dataset.theme=isLight()?'dark':'light'
   try{localStorage.setItem('ts:theme',document.documentElement.dataset.theme)}catch{}
 }
 const theme=$('#theme'),label=isLight()?'Тёмная тема':'Светлая тема'
 theme.innerHTML=icon(isLight()?'moon':'sun',21)+'<span>'+label+'</span>'
 theme.title=label
 theme.setAttribute('aria-label',label)
 $('meta[name=theme-color]').content=isLight()?'#ffffff':'#000000'
}
// Back navigation can restore an editor cached before a theme change on the about page.
window.addEventListener('pageshow',event=>{
 if(!event.persisted)return
 try{document.documentElement.dataset.theme=localStorage.getItem('ts:theme')==='light'?'light':'dark'}catch{return}
 updateTheme()
})
// Use the January year so a December opt-out lasts through the same holiday.
function winterSeason(date){
 const month=date.getMonth(),day=date.getDate()
 if(month===11&&day>=20)return date.getFullYear()+1
 if(month===0&&day<=5)return date.getFullYear()
 return 0
}
function snowflakes(){
 return Array.from({length:20},(_,i)=>{
   const crystal=i%3===0,fall=15+(i*7%11)
   const size=crystal?11+i%6:2+i%3,delay=(i*.618%1*fall).toFixed(2)
   const style=`--x:${2+i*11%19}%;--size:${size}px;--fall:${fall}s;--delay:-${delay}s`
   return crystal?`<svg viewBox="-12 -12 24 24" style="${style}"><use href="#crystal"/></svg>`:`<b style="${style}"></b>`
 }).join('')
}
function initWinter(){
 const toggle=$('#winterToggle'),snow=$('.snow'),key='ts:winterOff'
 let timer,disabledSeason
 try{disabledSeason=Number(localStorage.getItem(key))}catch{}
 function sync(){
   clearTimeout(timer)
   snow.classList.toggle('paused',document.hidden)
   if(document.hidden)return
   const now=new Date(),season=winterSeason(now)
   const active=!!season&&season!==disabledSeason
   toggle.hidden=!season
   toggle.setAttribute('aria-pressed',String(active))
   toggle.title=(active?'Выключить':'Включить')+' новогоднее оформление'
   document.body.classList.toggle('winter',active)
   if(active&&!snow.childElementCount)snow.innerHTML=snowflakes()
   if(!active)snow.replaceChildren()
   const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
   timer=setTimeout(sync,midnight-now)
 }
 toggle.addEventListener('click',()=>{
   disabledSeason=toggle.getAttribute('aria-pressed')==='true'?winterSeason(new Date()):0
   try{localStorage.setItem(key,String(disabledSeason))}catch{}
   sync()
 })
 window.addEventListener('storage',event=>{
   if(event.key===key||event.key===null){disabledSeason=Number(event.newValue);sync()}
 })
 document.addEventListener('visibilitychange',sync)
 window.addEventListener('pageshow',event=>{if(event.persisted)sync()})
 sync()
}
pageReady.then(initWinter)
const toastBox=$('#toast')
let toastTimer,toastClock
function stopToastClock(){
 clearTimeout(toastTimer)
 if(toastClock){
   toastClock.onfinish=null
   toastClock.cancel()
   toastClock=null
 }
}
function hideToast(){
 stopToastClock()
 toastBox.classList.remove('visible')
 toastBox.inert=true
}
function syncToastClock(){
 if(!toastClock)return
 const hovering=matchMedia('(hover:hover)').matches&&toastBox.matches(':hover')
 if(document.hidden||hovering||toastBox.matches(':focus-within'))toastClock.pause()
 else if(toastClock.playState==='paused')toastClock.play()
}
function toast(text,action=''){
 stopToastClock()
 const track=action?'<span class="toastTrack" aria-hidden="true"><i></i></span>':''
 toastBox.innerHTML=`<span class="toastMessage">${esc(text)}</span>${action}${track}`
 toastBox.inert=false
 toastBox.classList.add('visible')
 if(!action){
   toastTimer=setTimeout(hideToast,2700)
   return
 }
 // The shrinking bar is the clock. Pausing it also pauses dismissal.
 toastClock=toastBox.querySelector('.toastTrack i').animate(
   [{transform:'scaleX(1)'},{transform:'scaleX(0)'}],
   {duration:5000,easing:reduced.matches?'steps(5)':'linear',fill:'both'}
 )
 toastClock.onfinish=hideToast
 syncToastClock()
}
for(const event of ['focusin','focusout','pointerenter','pointerleave'])toastBox.addEventListener(event,syncToastClock)
document.addEventListener('visibilitychange',syncToastClock)
function reveal(target){
 if(!target)return
 hideToast()
 target.focus({preventScroll:true})
 target.scrollIntoView({block:target.matches('.shelves')?'start':'center',behavior:reduced.matches?'instant':'smooth'})
}
const modalHeading=title=>`<h2 tabindex="-1" id="modalTitle">${esc(title)}</h2>`
function popup(kind,title,html){
 gameScrollObserver?.disconnect()
 gameScrollObserver=null
 if(!modal.open)modalOpener=document.activeElement
 modalState=kind
 modal.className=({game:'gameDialog',stats:'statsDialog',captions:'captionsDialog',award:'awardDialog'})[kind]||''
 const heading=modalHeading(title)
 const content=typeof html==='function'?html(heading):heading+html
 const close=circle('close','close','Закрыть','id="dismiss"')
 const controls=kind==='game'?`<div class="gameBar"><span aria-hidden="true">${esc(title)}</span>${close}</div>`:close
 const body=`<div class="dialogBody">${controls}${content}</div>`
 modal.innerHTML=kind==='game'?gameNavigation()+body:body
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
 $('#modalTitle').focus({preventScroll:true})
 watchViewport(fitForm,['rename','captions','custom'].includes(kind))
}
function closeModal(){
 if(!modal.open)return
 watchViewport(fitForm,false)
 gameScrollObserver?.disconnect()
 gameScrollObserver=null
 if(modalState==='captions')finishCaptionEdit()
 const game=modalState==='game'&&dialogGame
 const target=game?locate(game.id)||$('[data-action=manage]'):modalOpener
 modal.close();modalState='';dialogGame=null;modalOpener=null
 if(target?.isConnected){
   target.focus({preventScroll:true})
   if(target.matches(':focus-visible')&&game)target.scrollIntoView({block:'nearest'})
 }
 if(game&&rankChanged&&phone.matches){
   const item=board.items.find(i=>i.id===game.id)
   if(item)toast(game.name+' → '+(item.rank?shelfTitle(item.rank):'Без оценки'),btn('reveal','Показать','','',attr(game.id)))
 }
 rankChanged=false
}
modal.addEventListener('cancel',e=>{e.preventDefault();closeModal()})
modal.addEventListener('click',e=>{if(e.target===modal)closeModal()})
function altButton(){
 const latest=latestBoard()
 if(!latest&&$('#alt').dataset.action==='tutorial')return
 $('#alt').outerHTML=latest?btn('open','Продолжить','folder','glass',attr(latest.id)+' id="alt" title="'+esc(latest.title)+'"'):btn('tutorial','Как это работает','help','glass','id="alt"')
}
function howItWorks(inEditor=false){
 const steps=[
   ['search','Найди игру',(phone.matches?'Нажми «Поиск игр» внизу экрана. ':'')+'Введи название по-русски или по-английски. Нажми «+», чтобы добавить игру в «Без оценки».'],
   ['stack','Выбери полку','Перетащи обложку или выбери полку в карточке игры. На телефоне сначала удерживай обложку. В настройках можно включить «Прохожу» и «Дропнул».'],
   ['pen','Измени порядок','Передвинь игру внутри полки. Номер под обложкой покажет её новое место. Можно также открыть игру и нажать «Раньше» или «Позже».'],
   ['save','Сохрани результат',offlineFile?'Список сохраняется в этом браузере. В настройках можно экспортировать его целиком. Кнопка «Скачать PNG» сохранит картинку со всеми полками.':'Список сохраняется в этом браузере. По ссылке из «Поделиться» друзья увидят игры на полках. После изменений отправь новую ссылку.']
 ]
 popup('tutorial','Как это работает',`
 <div class="steps">${steps.map(([i,t,s])=>`<div><div class="symbol">${icon(i,22)}</div><div><h3>${t}</h3><p>${s}</p></div></div>`).join('')}</div>
 ${inEditor?btn('close','Понятно','','primary full'):btn('start','Создать тир-лист','plus','primary full')}`)
}
function shelfSwitches(list){
 const switches=statusIds.map(id=>{
   const {label,color}=statusMeta[id]
   return `<label class="shelfSwitch" style="--tone:${color}">
    ${icon(id,21)}${label}
    <input type="checkbox" role="switch" name="shelf" value="${id}" ${list?.statuses?.includes(id)?'checked':''}>
   </label>`
 }).join('')
 const captions=list?`<label class="shelfSwitch captionSwitch">
   ${icon('captions',21)}Подписи к оценкам
   <input type="checkbox" role="switch" id="showCaptions" aria-controls="editCaptions" ${list.showCaptions?'checked':''}>
 </label>
 <button class="editCaptions" id="editCaptions" data-action="captions" ${list.showCaptions?'':'hidden'}>Изменить подписи ${icon('next',16)}</button>`:''
 return `<fieldset class="shelfOptions"><legend>${list?'Вид полок':'Дополнительные полки'}</legend><div>${switches}${captions}</div></fieldset>`
}
function choose(){
 ensureCatalog()
 selected=''
 const choice=(mode,label)=>{
   const levels=ranks({mode})
   const preview=mode==='points'?[...levels.slice(0,4),'…',levels.at(-1)]:levels
   const samples=preview.map(r=>{
     const colour=r==='…'?'var(--grey)':tone(levels.indexOf(r),levels.length)
     return `<strong style="--tone:${colour}">${r}</strong>`
   }).join('')
   return `<button class="choice" data-action="mode" data-id="${mode}" aria-pressed="false">
     <span>${label}<i>${icon('check',15)}</i></span><span class="scale">${samples}</span>
   </button>`
 }
 popup('choose','Выбери шкалу',`
 <div class="choices">${choice('ranks','По рангам')}${choice('points','По баллам')}</div>
 ${shelfSwitches()}
 ${btn('create','Создать тир-лист','plus','primary full','disabled')}`)
}
function savedRow(b){
 const title=esc(b.title)
 const games=b.items.slice(0,3).map(i=>art(entry(i))).join('')
 const preview=`<span class="savedPreview" aria-hidden="true">${games||icon('stack',22)}</span>`
 const date=new Date(b.modified)
 const stamp=date.toDateString()===new Date().toDateString()?date.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'}):date.toLocaleDateString('ru')
 const meta=`<span class="scaleName">${b.mode==='ranks'?'Ранги':'Баллы'} · </span>${count(b.items.length)} · ${stamp}`
 return `<div class="savedRow">
   <button data-action="open" ${attr(b.id)} title="${title}">
     ${preview}<span><b>${title}</b><small>${b.diskError?'<span class="danger">Только в этой вкладке</span>':meta}</small></span>
   </button>
   ${btn('backupSaved','Экспорт','download','exportList',`aria-label="Экспортировать тир-лист «${title}»" title="Экспортировать тир-лист" ${attr(b.id)}`)}
   ${circle('delete','trash','Удалить · '+title,attr(b.id))}
 </div>`
}
function showLists(){
 const all=savedBoards()
 const hint=drafts.size?'Есть несохранённые изменения. Экспортируй тир-лист перед закрытием вкладки.':'Списки сохраняются в этом браузере. Экспортируй тир-лист, чтобы открыть его на другом устройстве.'
 popup('lists','Мои тир-листы',`<p class="sub">${hint}</p>
 <div class="saved">${all.length?all.map(savedRow).join(''):`<div class="empty">${icon('folder',36)}Сохранённых тир-листов пока нет</div>`}</div>
 ${btn('start','Создать тир-лист','plus','primary full')}${btn('import','Импортировать тир-лист','upload','text full')}
 ${fileControls()}`)
}
function fileControls(){
 return `<input hidden type="file" accept=".json,application/json" id="importFile" aria-label="Выбрать файл тир-листа">
 <p class="error" role="alert" id="importError"></p><span class="sr" id="downloadStatus" role="status"></span>`
}
function openList(id){
 closeModal()
 if(location.hash==='#/'+id)route()
 else location.hash='/'+id
}
function tone(i,n){return ['#ff978f','#ffb181','#ffd588','#dfe990','#a2e8b3','#81dece','#99ceff','#b3b0fc','#d2acf6','#f0a6d6'][n===6?[0,1,2,4,6,7][i]:i]}
function fallback(text='Список недоступен'){
 editor.innerHTML=`<section class="errorPage"><h1>${esc(text)}</h1><p>Личные списки хранятся в браузере, где их создали. Если это ссылка от друга, проверь, что она скопирована целиком.</p><div class="actions">${btn('lists','Мои тир-листы','folder')}${btn('start','Создать тир-лист','plus','primary')}</div></section>`
}
// The site menu and the year picker are non-modal disclosures. Tab can leave either.
let flyout
function closeFlyout(restore=false){
 if(!flyout)return
 const {trigger,panel}=flyout
 flyout=null
 trigger.setAttribute('aria-expanded','false')
 if(restore&&trigger.isConnected)trigger.focus({preventScroll:true})
 panel.inert=true
}
function toggleFlyout(trigger,panel,focusTarget){
 const same=flyout?.trigger===trigger
 closeFlyout(same)
 if(same)return
 flyout={trigger,panel}
 panel.inert=false
 trigger.setAttribute('aria-expanded','true')
 focusTarget?.focus({preventScroll:true})
}
function dismissOutside({target}){
 if(flyout&&!flyout.panel.contains(target)&&!flyout.trigger.contains(target))closeFlyout()
}
// Keep the backdrop under the finger until the browser has chosen the click target.
document.addEventListener('click',dismissOutside,true)
document.addEventListener('focusin',dismissOutside)
document.addEventListener('keydown',event=>{
 if(flyout&&event.key==='Escape'){
   event.preventDefault()
   closeFlyout(true)
 }
})
const menuToggle=$('#menuToggle'),siteNav=$('#siteNav')
menuToggle.addEventListener('click',()=>toggleFlyout(menuToggle,siteNav))
siteNav.addEventListener('click',event=>{
 if(event.target.closest('a,.my'))closeFlyout(true)
})
phone.addEventListener?.('change',({matches})=>{
 if(!matches){
   closeFlyout()
   siteNav.inert=false
 }
})

function archiveNavigation(active,previous){
 const link=$('.awardLink')
 if(active===document.body.classList.contains('archivePage'))return
 document.body.classList.toggle('archivePage',active)
 if(active){
   const label=previous?'К тир-листу':'На главную'
   link.href=previous||'#'
   link.innerHTML=icon('prev')+'<span>'+label+'</span>'
   link.setAttribute('aria-label',label)
   link.title=label
 }else{
   link.href='#/awards'
   link.innerHTML=icon('cup')+'<span>Награды</span>'
   link.setAttribute('aria-label','Награды The Game Awards')
   link.title='The Game Awards'
 }
}
async function showArchive(year,token){
 const entering=!$('#awardArchive')
 if(entering)editor.innerHTML='<div class="empty" role="status">Загружаем награды…</div>'
 try{
   await pageReady
   await Promise.all([
     typeof catalog==='undefined'&&loadCatalogFile('catalog.js'),
     typeof gameAwards==='undefined'&&loadCatalogFile('awards.js'),
     typeof renderArchive==='undefined'&&loadCatalogFile('archive.js')
   ])
   if(token!==routeToken)return
   renderArchive(year)
   if(entering)editor.focus({preventScroll:true})
 }catch{
   if(token===routeToken)editor.innerHTML=`<section class="errorPage"><h1>Не удалось загрузить награды</h1><div>${btn('reload','Обновить страницу')}</div></section>`
 }
}
async function route(event){
 closeFlyout()
 const token=++routeToken
 closeModal()
 collapseSearch()
 hideToast()
 removedGame=null
 clearTimeout(chartTimer);clearTimeout(searchTimer);queryRequest?.abort();metadataRequest?.abort();searchToken++
 remote.clear()
 remainingResults=[]
 const old=board
 const id=location.hash.slice(2)
 const archive=location.hash.match(/^#\/awards(?:\/(\d{4}))?$/)
 archiveNavigation(!!archive,archive&&old&&event?.oldURL?new URL(event.oldURL).hash:'')
 board=null
 home.hidden=!!id;editor.hidden=!id
 document.body.classList.toggle('editing',!!id)
 // Reuse the same flakes outside the hidden home page and editor redraws.
 const backdrop=id?document.body:home
 backdrop.append($('.snow'))
 document.title='TierStack — игровые тир-листы'
 window.scrollTo(0,0)
 if(!id){editor.replaceChildren?.();altButton();if(old)home.focus({preventScroll:true});return}
 if(archive)return showArchive(Number(archive[1]),token)
 const shared=/^s[12]\./.test(id)
 if(!location.hash.startsWith('#/')||id.length>maxLink||(!boardId(id)&&!shared))return fallback()
 editor.innerHTML='<div class="empty">Загружаем тир-лист…</div>'
 if(!steam&&!(await ensureCatalog())){
   if(token===routeToken)catalogError()
   return
 }
 if(token!==routeToken)return
 try{
   const next=shared?await readLink(id):loadBoard(id)
   if(token!==routeToken)return
   if(!next)return fallback()
   board=next;renderEditor();editor.focus({preventScroll:true})
 }catch{if(token===routeToken)fallback()}
}
function originalAction(){
 return loadBoard(board.id)?btn('open','Открыть оригинал','folder','glass',attr(board.id)):btn('duplicate','Создать копию','copy')
}
function refreshOriginal(){
 const button=$('.tools [data-action=open],.tools [data-action=duplicate]')
 if(button)button.outerHTML=originalAction()
}
function renderEditor(){
 document.title=board.title+' · TierStack'
 const readOnly=board.readonly
 const title=`<span id="boardTitle">${esc(board.title)}</span>`
 const editTitle=btn('rename',title+icon('pen',17),'','titleEdit',`aria-label="Переименовать список «${esc(board.title)}»"`)
 const saveButton=btn('save','<span>Сохранить</span>','save','fileAction','aria-label="Сохранить тир-лист" title="Сохранить"')
 const download=btn('export','<span>Скачать PNG</span>','png',readOnly?'primary':'fileAction','aria-label="Скачать PNG" title="Скачать PNG"')
 const fileTools=`<div class="glass fileTools">${saveButton}${download}</div>`
 const shareButton=btn('share','Поделиться','share','primary')
 editor.innerHTML=`<div class="toolbar">
  <div class="documentName"><h1>${readOnly?title:editTitle}</h1><div class="status" role="status" aria-atomic="true"></div></div>
  <div class="tools">${readOnly?originalAction()+download:fileTools+(offlineFile?'':shareButton)+circle('manage','settings','Настройки тир-листа')}</div>
  </div>
  ${readOnly?'':btn('toSearch','К поиску игр','','skip')+`
    <button class="searchFab" data-action="toSearch" aria-haspopup="dialog" aria-controls="searchSheet">${icon('search',22)}Поиск игр</button>
    <dialog id="searchSheet" aria-label="Поиск игр">
      <button id="searchTray" data-action="toInbox" hidden>
        <span class="trayPreview"></span>Без оценки<span class="trayTotal"></span>${icon('next',20)}
      </button>
    </dialog>`}
  <div class="workspace ${readOnly?'readonly':''}">
    <section class="shelves" tabindex="-1" aria-label="Полки"></section>
    ${readOnly?'':`<aside aria-label="Каталог игр и статистика">
     <div class="panel catalogPanel">
      <div class="lookup">
       <div class="bar"><h2><label for="gameSearch">Поиск игр</label></h2>${circle('help','help','Как это работает')}${circle('collapse','close','Закрыть поиск')}</div>
       <div class="search">${icon('search',21)}<input id="gameSearch" type="search" autocomplete="off" placeholder="Название игры" aria-keyshortcuts="/" aria-controls="results" maxlength="100" enterkeyhint="search"></div>
       <div id="results"></div>
       <div id="searchMessage" class="sr" role="status" aria-atomic="true"></div>
      </div>
      <section class="inbox"><div class="bar"><h2>Без оценки</h2><span id="unrated"></span>${btn('toShelves','К полкам','down','toShelves')}</div><div class="tray drop" data-rank=""></div></section>
     </div>
     <section class="panel statsPanel" aria-labelledby="statsTitle">
       <div class="bar"><h2 id="statsTitle">Статистика</h2>
        <button class="statsOpen" data-action="stats" aria-label="Подробнее о статистике" aria-haspopup="dialog">
         <span>Подробнее${icon('next',15)}</span>
        </button>
       </div>
       <div id="genreChart"></div>
     </section>
    </aside>`}
  </div>`
 drawBoard()
 // Start the first shelf even when the mobile tray and statistics push it below the fold.
 // Keep the remaining (potentially 1000) covers on the browser's lazy loading path.
 for(const img of $$('.shelves .card img').slice(0,phone.matches?6:10)){
   img.fetchPriority='high'
   img.loading='eager'
 }
 metadataRequest?.abort()
 if(onlineStores){
   metadataRequest=new AbortController()
   restoreMetadata(board.items,metadataRequest.signal,refreshMetadata)
 }
 if(!readOnly){
   const input=$('#gameSearch'),sheet=$('#searchSheet')
   input.addEventListener('input',search)
   sheet.addEventListener('click',e=>{
     if(e.target!==sheet)return
     const r=sheet.getBoundingClientRect()
     if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)collapseSearch()
   })
   sheet.addEventListener('cancel',e=>{e.preventDefault();collapseSearch()})
   $('.lookup').addEventListener('keydown',e=>{
     if(e.isComposing)return
     if(e.key==='Enter'&&e.target===input&&phone.matches)input.blur()
     if(e.key==='Escape'&&!phone.matches){
       e.preventDefault()
       input.focus();input.value='';search()
     }
   })
   arrangeEditor()
 }
}
function arrangeEditor(){
 if(!board||board.readonly)return
 const area=$('.workspace'),panel=$('aside'),lookup=$('.lookup')
 const focused=lookup.contains(document.activeElement)
 if(phone.matches){
   area.prepend(panel)
   $('#searchSheet').prepend(lookup)
   if(focused)openSearch()
 }else{
   collapseSearch()
   $('.catalogPanel').prepend(lookup)
   area.append(panel)
   if(focused)$('#gameSearch').focus({preventScroll:true})
   if(!$('#results').children.length)search()
 }
 scheduleChart()
}
// One small hint for this tab, not a second copy of the user's collection.
window.addEventListener('pagehide',()=>{
 if(offlineFile||!board||board.readonly||board.diskError||location.hash!=='#/'+board.id)return
 try{
   const first=[...$$('.tray .card img:not([hidden])').slice(0,4),...$$('.shelves .card img:not([hidden])').slice(0,10)]
   const paths=first.filter(img=>img.naturalWidth).slice(0,10).map(img=>img.getAttribute('src'))
   sessionStorage.setItem('ts:coverHints',JSON.stringify({route:location.hash,paths}))
 }catch{} // A hint must never interfere with saving or navigation.
})
phone.addEventListener?.('change',arrangeEditor)
function refreshMetadata(changed){
 drawBoard()
 const current=changed.find(i=>i.id===dialogGame?.id)
 if(!current||modalState!=='game')return
 dialogGame=entry(current)
 const header=$('.aboutGame')
 const title=modalHeading(dialogGame.name)
 $('.gameBar span').textContent=dialogGame.name
 const focused=document.activeElement===header.querySelector('h2')
 const awards=modal.querySelector('.gameAwards')
 const awardFocus=awards?.contains(document.activeElement)
 const selectedYear=awards?.querySelector('input:checked')
 const yearFocused=selectedYear===document.activeElement
 awards?.remove()
 modal.querySelector('.desc')?.remove()
 const markup=document.createElement('template')
 markup.innerHTML=description(dialogGame,title,awards?.open,Number(selectedYear?.value))
 const next=markup.content.querySelector('.aboutGame')
 const banner=header.querySelector('.gameBanner'),replacement=next.querySelector('.gameBanner')
 if((banner&&replacement)||(header.querySelector('.art')&&next.querySelector('.art'))){
   // Asynchronous store details often change only the text. Leave the painted hero mounted.
   if(banner){
     const src=replacement.getAttribute('src')
     if(banner.getAttribute('src')!==src)banner.src=src
   }else syncPoster(header.querySelector('.art'),next.querySelector('.art'))
   header.querySelector('.gameHeading').replaceWith(next.querySelector('.gameHeading'))
   next.remove()
   header.after(markup.content)
 }else header.replaceWith(markup.content)
 if(awardFocus)modal.querySelector(yearFocused?'.gameAwards input:checked':'.gameAwards summary')?.focus({preventScroll:true})
 if(focused)$('#modalTitle').focus({preventScroll:true})
 if(!board.readonly)$('.related').innerHTML=relatedGroups(dialogGame)
 refreshRelated()
 fetchScore(dialogGame)
}
// The keyboard may resize the page, shrink only the visible area, or overlay it.
// Take the nearest edge so the same keyboard is never subtracted twice.
function searchBounds(height,view,keyboard){
 const top=Math.max(0,view?.offsetTop||0)
 const visibleBottom=view?.height>0?top+view.height:height
 const keyboardTop=keyboard?.height>0&&keyboard.y>0?keyboard.y:height
 const edge=Math.floor(Math.min(height,visibleBottom,keyboardTop))
 return {height:Math.max(0,edge-Math.ceil(top)),inset:height-edge}
}
function watchViewport(handler,enabled){
 const listen=enabled?'addEventListener':'removeEventListener'
 window[listen]('resize',handler)
 window.visualViewport?.[listen]('resize',handler)
 window.visualViewport?.[listen]('scroll',handler)
 navigator.virtualKeyboard?.[listen]('geometrychange',handler)
 if(enabled)handler()
 else if(handler===fitForm)resetFormBounds()
}
function resetFormBounds(){
 modal.style.removeProperty('--offset')
 modal.style.removeProperty('--keyboard')
}
// Safari can pan the visual viewport as well as shrink it when focusing a field.
function fitForm(){
 const view=window.visualViewport
 if(!modal.open||!phone.matches||view?.scale>1.01)return resetFormBounds()
 const layout=document.documentElement.clientHeight
 const {height,inset}=searchBounds(layout,view,navigator.virtualKeyboard?.boundingRect)
 modal.style.setProperty('--offset',layout-height-inset+'px')
 modal.style.setProperty('--keyboard',inset+'px')
 const input=modal.querySelector('input:focus')
 if(input&&height<layout)input.scrollIntoView({block:'nearest',behavior:'instant'})
}
function fitSearch(){
 const sheet=$('#searchSheet')
 if(!sheet?.open)return
 const {height,inset}=searchBounds(document.documentElement.clientHeight,window.visualViewport,navigator.virtualKeyboard?.boundingRect)
 sheet.style.setProperty('--view',height+'px')
 sheet.style.setProperty('--keyboard',inset+'px')
}
function updateSearchTray(){
 const tray=$('#searchTray'),games=board.items.filter(i=>!i.rank)
 tray.hidden=!games.length
 tray.querySelector('.trayTotal').textContent=games.length
 const preview=tray.querySelector('.trayPreview')
 const old=new Map([...preview.children].map(el=>[el.dataset.id,el]))
 games.slice(0,3).forEach(({id},index)=>{
   let poster=old.get(id)
   if(!poster){
     poster=copyPoster(locate(id))
     poster.dataset.id=id
   }
   if(preview.children[index]!==poster)preview.insertBefore(poster,preview.children[index]||null)
   old.delete(id)
 })
 for(const poster of old.values())poster.remove()
}
function openSearch(){
 const input=$('#gameSearch'),sheet=$('#searchSheet')
 if(!phone.matches)return input.focus()
 if(sheet.open||modal.open)return
 hideToast()
 updateSearchTray()
 input.autofocus=true
 sheet.showModal()
 input.focus({preventScroll:true})
 input.select()
 watchViewport(fitSearch,true)
 if(!$('#results').children.length)search()
 scheduleChart()
}
function collapseSearch(){
 const sheet=$('#searchSheet')
 if(!sheet?.open)return
 watchViewport(fitSearch,false)
 sheet.close()
 $('#gameSearch').autofocus=false
 scheduleChart()
}
function updateTitle(){
 $('#boardTitle').textContent=board.title
 $('.titleEdit').setAttribute('aria-label','Переименовать список «'+board.title+'»')
 document.title=board.title+' · TierStack'
}
function showSync(b){
 watchDrafts()
 if(b!==board||!$('.status'))return
 if(b.forked&&location.hash!=='#/'+b.id){
   history.replaceState(null,'','#/'+b.id)
   updateTitle()
 }
 const status=$('.status')
 const total=count(b.items.length)
 status.removeAttribute('title')
 if(b.diskError){
   status.innerHTML=`<span class="danger">Браузер не сохранил изменения</span> ${btn('backup','Экспортировать тир-лист','download','rescue')}`
   return
 }
 if(b.readonly){status.textContent=total+' · Копия по ссылке';return}
 status.title='Последнее сохранение — '+new Date(b.modified).toLocaleString('ru')
 const message=b.forked?'Правки из этой вкладки сохранены отдельно':'Сохранено в браузере'
 status.innerHTML=`${total} · <span class="savedState">${icon('check',15)}${message}</span>`
}
function warnOnClose(event){
 event.preventDefault()
 event.returnValue=true
}
function watchDrafts(){
 if([...drafts.values()].some(b=>!b.backedUp))window.addEventListener('beforeunload',warnOnClose)
 else window.removeEventListener('beforeunload',warnOnClose)
}
window.addEventListener('storage',event=>{
 if(event.key&&!event.key.startsWith('ts:board:'))return
 if(!home.hidden)altButton()
 if(!board||event.key&&event.key!==boardKey(board.id))return
 if(board.readonly){refreshOriginal();return}
 if(!board.diskError){
   $('.status').removeAttribute('title')
   $('.status').textContent='Список изменился в другой вкладке. Твои правки сохранятся отдельно.'
 }
})
// Don't retry a broken primary on every copy of a poster. Only reuse a URL
// that is still in this game's trusted source list, never a URL from a save.
const workingPosters=new Map()
function posterMarkup(title,sources,eager,frame){
 const best=workingPosters.get(sources[0])
 const [url,...rest]=best&&sources.includes(best)?[best,...sources.filter(s=>s!==best)]:sources
 const backup=rest.length?` data-fallback="${esc(rest.join(' '))}"`:''
 const framing=frame?` data-frame="${esc(frame)}"`:''
 const image=url?`<img alt="" draggable="false" width="160" height="240" loading="${eager?'eager':'lazy'}"${eager?' fetchpriority="high"':''} src="${esc(url)}"${framing}${backup}>`:''
 return `<span class="art" aria-hidden="true"><span>${esc(title)}</span>${image}</span>`
}
function art(g,full=false){
 return posterMarkup(g.name,offlineFile&&g.local?[coverURL(g)]:coverSources(g),full)
}
function copyPoster(card){
 const copy=card.querySelector('.art').cloneNode(true)
 copy.querySelector('img[hidden]')?.remove()
 const img=copy.querySelector('img')
 if(img)img.loading='eager'
 return copy
}
// Fill the card with portrait art, including IGDB's 3:4 and older PS box covers.
// Only square and landscape art needs a separate background (also used in PNG).
const wideCover=img=>img.naturalWidth>=img.naturalHeight*.9
document.addEventListener('load',e=>{
 const img=e.target
 if(img.tagName!=='IMG'||!img.matches('.art > img'))return
 if(img.dataset.original){
   if(workingPosters.size>=128)workingPosters.delete(workingPosters.keys().next().value)
   workingPosters.set(img.dataset.original,img.getAttribute('src'))
 }
 if(img.hidden){
   img.previousElementSibling.remove()
   img.hidden=false
 }
 const layer=img.previousElementSibling
 if(!wideCover(img)||['level','meaning','quasar','liff'].includes(img.dataset.frame)){
   layer.classList.remove('artBackdrop')
   layer.style.removeProperty('background-image')
   return
 }
 layer.style.backgroundImage='url("'+img.currentSrc+'")'
 layer.classList.add('artBackdrop')
},true)
document.addEventListener('error',e=>{
 const img=e.target
 if(img.tagName!=='IMG')return
 if(img.matches('.gameBanner')){
   img.outerHTML=dialogGame&&coverURL(dialogGame)?art(dialogGame,true):''
   return
 }
 if(!img.closest('.art'))return
 if(!img.dataset.fallback)return img.remove()
 const [next,...rest]=img.dataset.fallback.split(' ')
 img.dataset.original??=img.getAttribute('src')
 delete img.dataset.frame
 img.dataset.fallback=rest.join(' ')
 img.src=next
},true)
function card(item,eager=false){
 const g=entry(item)
 const caption=item.rank===null?`<span class="caption">${esc(g.name)}</span><small>${esc(g.year||'—')}</small>`:''
 const label=[g.name,g.year,item.rank?'Полка '+shelfTitle(item.rank):'Без оценки'].filter(Boolean).join(' · ')
 return `<button type="button" class="card" data-action="details" ${attr(g.id)} aria-label="${esc(label)}" title="${esc(label)}" draggable="false">${art(g,eager)}${caption}</button>`
}
// A change of rank or title doesn't invalidate the decoded image. If a store
// really provides new artwork, keep the current cover until its successor loads.
function syncPoster(poster,next){
 const img=poster.querySelector('img'),candidate=next.querySelector('img')
 poster.firstElementChild.textContent=next.firstElementChild.textContent
 if(!candidate)return
 if(!img)return poster.append(candidate)
 const pending=poster.querySelector('img[hidden]')
 const src=candidate.getAttribute('src')
 if(pending?.getAttribute('src')===src)return
 pending?.remove()
 if(img.getAttribute('src')===src||img.dataset.original===src)return
 if(!img.naturalWidth)return img.replaceWith(candidate)
 candidate.hidden=true
 candidate.loading='eager'
 poster.append(candidate)
}
function updateCard(node,next){
 node.title=next.title
 node.setAttribute('aria-label',next.title)
 syncPoster(node.firstElementChild,next.firstElementChild)
 node.querySelector('.caption')?.remove()
 node.querySelector('small')?.remove()
 node.append(...next.querySelectorAll('.caption,small'))
}
function shelfMarkup(id,index,scaleSize){
 const status=statusMeta[id]
 const title=shelfTitle(id)
 const label=status?icon(id,23)+`<strong>${title}</strong>`:title
 return `<div class="shelf drop${status?' statusShelf':''}" role="group" aria-label="Полка ${title}" data-rank="${id}" style="--tone:${status?.color||tone(index,scaleSize)}">
   <div class="rank" aria-hidden="true">${label}<small></small>${status?'':'<span class="rankCaption"></span>'}</div><div class="lane"></div></div>`
}
// Keep cover nodes even when adding or removing optional shelves.
function drawBoard(departingId){
 const current=board.items,levels=shelfIds(board)
 const shelves=$('.shelves')
 const oldCards=new Map($$('#editor .card').map(el=>[el.dataset.id,el]))
 // Keep the remaining cards in their slots when a card leaves a long shelf.
 oldCards.get(departingId)?.remove()
 const layout=levels.join(',')
 if(shelves.dataset.layout!==layout){
   shelves.dataset.layout=layout
   const scaleSize=ranks(board).length
   shelves.innerHTML=levels.map((id,i)=>shelfMarkup(id,i,scaleSize)).join('')
 }
 const lanes=new Map($$('.shelf').map(el=>[el.dataset.rank,el.querySelector('.lane')]))
 if(!board.readonly)lanes.set(null,$('.tray'))
 const cursors=new Map()
 for(const item of current){
   const lane=lanes.get(item.rank)
   if(!lane)continue
   const game=entry(item)
   let node=oldCards.get(item.id)
   const i=cursors.get(item.rank)||0
   const stamp=JSON.stringify([item.rank,game.name,game.year,game.coverId,game.portrait,game.local?null:game.art||game.capsule])
   if(!node||node.dataset.stamp!==stamp){
     const markup=document.createElement('template')
     markup.innerHTML=card(item,item.rank===null&&i<4)
     const next=markup.content.firstElementChild
     if(node)updateCard(node,next)
     else node=next
     node.dataset.stamp=stamp
   }
   if(lane.children[i]!==node)lane.insertBefore(node,lane.children[i]||null)
   cursors.set(item.rank,i+1)
   oldCards.delete(item.id)
 }
 for(const node of oldCards.values())node.remove()
 shelves.classList.toggle('captioned',ranks(board).some(id=>rankCaption(board,id)))
 for(const shelf of $$('.shelf')){
   const id=shelf.dataset.rank,n=cursors.get(id)||0
   const total=n?count(n):''
   shelf.querySelector('.rank small').textContent=total
   const caption=rankCaption(board,id)
   if(!statusMeta[id])shelf.querySelector('.rankCaption').textContent=caption
   shelf.setAttribute('aria-label',['Полка '+shelfTitle(id),total,caption].filter(Boolean).join(' · '))
 }
 if(!board.readonly){
   const n=cursors.get(null)||0
   const tray=lanes.get(null)
   if(n)tray.querySelector('.empty')?.remove()
   else if(!tray.children.length)tray.innerHTML=`<div class="empty">${icon('stack',27)}${current.length?'Все игры на полках':'Здесь появятся игры из поиска'}</div>`
   $('#unrated').textContent=n
   $('.inbox').classList.toggle('vacant',!n)
   drawStats(board)
 }
 updateRows()
 showSync(board)
}
function updateRows(){
 const index=new Map(board.items.map(i=>[catalogId(i),i]))
 for(const row of $$('.result')){
   const item=index.get(row.dataset.id)
   const marker=row.querySelector('.marker')
   const state=item?item.rank||'in':'out'
   if(!marker||row.dataset.state===state)continue
   row.dataset.state=state
   if(!item)marker.innerHTML=icon('plus',18)
   else if(!item.rank)marker.innerHTML=icon('check',16)
   else marker.innerHTML=statusMeta[item.rank]?icon(item.rank,20):esc(item.rank)
   const action=item?item.rank?'На полке '+shelfTitle(item.rank):'В списке':'Добавить'
   const label=[action,row.querySelector('b').textContent,row.querySelector('small').textContent].filter(Boolean).join(' · ')
   row.title=label
   row.setAttribute('aria-label',label)
   row.classList.toggle('added',!!item)
   row.setAttribute('aria-disabled',String(Boolean(item)))
 }
}
function gameMeta(g){
 return [g.year,platforms(g)].filter(Boolean).join(' · ')
}
function resultContent(g,meta){
 return `${art(g)}<span class="meta"><b>${esc(g.name)}</b><small>${esc(meta)}</small></span><i class="marker"></i>`
}
function resultRow(g,meta){
 return `<button class="result" data-action="add" ${attr(g.id)}>${resultContent(g,meta)}</button>`
}
function result(g){return resultRow(g,gameMeta(g))}
function moreResults(){
 const trigger=$('[data-action=moreResults]')
 if(!trigger)return
 const batch=remainingResults.splice(0,16)
 trigger.insertAdjacentHTML('beforebegin',batch.map(result).join(''))
 const firstNew=trigger.parentElement.querySelector(`[data-id="${batch[0].id}"]`)
 if(remainingResults.length)trigger.textContent='Показать ещё · '+remainingResults.length
 else trigger.remove()
 updateRows()
 firstNew?.focus({preventScroll:true})
 firstNew?.scrollIntoView({block:'nearest'})
}
function chartVisible(){
 return !document.hidden&&$('#steamStamp')&&(!phone.matches||$('#searchSheet')?.open)&&!$('#gameSearch').value.trim()
}
function scheduleChart(){
 clearTimeout(chartTimer)
 if(!onlineStores||!chartVisible())return
 chartTimer=setTimeout(async()=>{
   if(!chartVisible())return
   await steam.refresh()
   if(!chartVisible())return
   showPopular()
 },steam.delay)
}
document.addEventListener('visibilitychange',scheduleChart)
function chartWeek(start){
 const from=new Date(start*1000),to=new Date((start+weekSeconds)*1000)
 const range=options=>{
   const format=new Intl.DateTimeFormat('ru',{timeZone:'UTC',day:'numeric',...options})
   return format.formatRange?format.formatRange(from,to):format.format(from)+' – '+format.format(to)
 }
 return {
   short:range({month:'short'}),full:range({month:'long',year:'numeric'}),
   url:'https://store.steampowered.com/charts/topsellers/global/'+from.toISOString().slice(0,10)
 }
}
function showPopular(){
 const box=$('#results'),data=steam.chart
 const week=chartWeek(data.start_date)
 const archived=!onlineStores||steam.failed||Date.now()>(data.start_date+2*weekSeconds+86400)*1000
 shownChart={...week,archived}
 const title='Сюжетные хиты'
 const rows=data.ranks.map(({appid,rank})=>{
   const g=byId.get(String(appid))
   return resultRow(g,[g.genre,'№ '+rank+' в Steam'].filter(Boolean).join(' · '))
 }).join('')
 const focus=box.contains(document.activeElement)?document.activeElement:null
 const scroll=box.querySelector('.chartRows')?.scrollTop||0
 box.innerHTML=`<div class="hint chartTitle">${title}
   <button id="steamStamp" data-action="aboutChart" aria-label="Как отобраны игры за ${week.full}" title="Как отобраны игры · ${week.full}">${week.short}${icon('info',15)}</button>
 </div>${archived?'<div class="chartArchive">Сохранённая подборка</div>':''}<div class="matches chartRows">${rows}</div>`
 box.querySelector('.chartRows').scrollTop=scroll
 box.setAttribute('aria-busy','false')
 $('#searchMessage').textContent=title+' · '+week.full
 updateRows()
 if(focus){
   const next=focus.dataset.id?box.querySelector(`[data-id="${focus.dataset.id}"]`):null
   ;(next||$('#steamStamp')).focus({preventScroll:true})
 }
 scheduleChart()
}
function aboutChart(){
 const {full,url,archived}=shownChart
 const note=archived?'Показана сохранённая подборка.':'Steam публикует новый чарт по вторникам.'
 popup('aboutChart','Сюжетные хиты',`<p class="sub">Выбираем до 10 игр из каталога TierStack с одиночным режимом и меткой Steam «Глубокий сюжет».</p>
 <p class="sub">По меткам отсеиваем MMO, PvP и игры с упором на сетевые матчи. Кооператив может быть дополнительным режимом.</p>
 <p class="sub">Число рядом с жанром — место в мировом чарте Steam по выручке за неделю. Текущий онлайн и оценки игроков не учитываются.</p>
 <p class="chartNote">${full}<br>${note}</p>
 <a class="button glass full" href="${url}" target="_blank" rel="noopener noreferrer">Открыть чарт Steam ${icon('share',17)}</a>`)
}
function search(){
 clearTimeout(chartTimer);clearTimeout(searchTimer)
 queryRequest?.abort()
 remote.clear()
 const token=++searchToken,q=$('#gameSearch').value.trim(),box=$('#results')
 if(!q){
   remainingResults=[]
   return showPopular()
 }
 const local=localSearch(q)
 remainingResults=local.slice(16)
 const more=remainingResults.length?btn('moreResults','Показать ещё · '+remainingResults.length,'','text full'):''
 const live=q.length>1&&!offlineFile
 const searching=onlineStores?'Поиск в Steam, PlayStation Store и Microsoft Store…':'Поиск в PlayStation Store и Microsoft Store…'
 const nothing='В каталоге нет совпадений.'
 const hint='Результаты'
 const status=$('#searchMessage')
 const manual=btn('custom','Добавить вручную','plus','inline')
 box.innerHTML=`<div class="hint">${hint}${manual}</div><div class="matches">${local.slice(0,16).map(result).join('')}${more}<div class="remoteState">${live?searching:!local.length?nothing:''}</div></div>`
 box.setAttribute('aria-busy',String(live))
 status.textContent=local.length?hint+' · '+count(local.length):live?'Идёт поиск':nothing
 updateRows()
 if(!live)return
 const controller=queryRequest=new AbortController()
 searchTimer=setTimeout(async()=>{
   const limit=setTimeout(()=>controller.abort(),9000)
   const presented=[...local]
   function append(found){
     if(token!==searchToken)return
     const matches=mergeStoreResults(presented,found,(previous,game)=>{
       remote.set(game.id,game)
       const row=box.querySelector(`.result[data-id="${previous.id}"]`)
       if(row){
         row.dataset.id=game.id
         const markup=document.createElement('template')
         markup.innerHTML=art(game)
         syncPoster(row.querySelector('.art'),markup.content.firstElementChild)
         row.querySelector('b').textContent=game.name
         row.querySelector('small').textContent=gameMeta(game)
         delete row.dataset.state
       }
       if(board.items.some(item=>item.id===previous.id))drawBoard()
     })
     for(const g of matches)if(!byId.has(g.id))remote.set(g.id,g)
     presented.push(...matches)
     // Keep focus and scroll position when a second platform arrives.
     for(const row of $$('#results .result')){
       const game=byId.get(row.dataset.id)||remote.get(row.dataset.id),meta=row.querySelector('small')
       if(game&&meta.textContent!==gameMeta(game)){
         meta.textContent=gameMeta(game)
         delete row.dataset.state
       }
     }
     const message=$('.remoteState')
     const interacting=box.matches(':focus-within')||box.querySelector('.result:hover')
     const exact=interacting?[]:matches.filter(g=>(g.platforms?.includes('s')||psId(g.id))&&norm(g.name)===norm(q))
     if(exact.length)box.querySelector('.matches').insertAdjacentHTML('afterbegin',exact.map(result).join(''))
     message.insertAdjacentHTML('beforebegin',matches.filter(g=>!exact.includes(g)).map(result).join(''))
     updateRows()
     if(presented.length)status.textContent=hint+' · '+count(presented.length)
   }
   try{
     const [stores]=await Promise.allSettled([
       discover(q,controller.signal,onlineStores,append),
       searchIndex(q,controller.signal).then(games=>{if(games.length)append(games)})
     ])
     if(stores.status==='rejected'&&!presented.length)throw stores.reason
     if(token!==searchToken)return
     $('.remoteState').textContent=presented.length?'':nothing
     if(!presented.length)status.textContent=nothing
   }catch{
     if(token!==searchToken)return
     const text=local.length?'':'Встроенный каталог проверен. Поиск в магазинах недоступен.'
     $('.remoteState').textContent=text
     if(text)status.textContent=text
   }finally{
     clearTimeout(limit)
     if(token===searchToken)box.setAttribute('aria-busy','false')
   }
 },360)
}
function customGame(){
 popup('custom','Добавить игру',`<label for="gameName">Название</label>
 <div class="field"><input id="gameName" maxlength="120" value="${esc($('#gameSearch').value.trim())}" aria-describedby="gameError"></div>
 <label for="gameYear">Год выхода, если известен</label>
 <div class="field"><input id="gameYear" maxlength="4" inputmode="numeric" placeholder="Например, 2024" aria-describedby="gameError"></div>
 <p class="error" role="alert" id="gameError"></p>${btn('addCustom','Добавить без оценки','plus','primary full')}`)
 $('#gameName').focus()
}
function addCustom(){
 const name=$('#gameName').value.trim(),year=$('#gameYear').value.trim()
 if(!name)return invalidField('#gameName','Введи название игры.')
 if(year&&!/^[0-9]{4}$/.test(year))return invalidField('#gameYear','Введи год из четырёх цифр.')
 if(board.items.some(i=>entry(i).name.toLowerCase()===name.toLowerCase()&&(!year||entry(i).year===year)))return invalidField('#gameName','Эта игра уже в списке.')
 const exact=localSearch(name).filter(g=>norm(g.name)===norm(name)&&(!year||g.year===year))
 const id=exact.length===1?exact[0].id:'u'+rand(8)
 if(!byId.has(id))remote.set(id,{id,name,year})
 closeModal()
 add([id])
 remote.delete(id)
 $('.tray').scrollTop=0
 if(phone.matches)collapseSearch()
 settle(id)
}
function add(ids,source){
 const existing=new Set(board.items.map(catalogId))
 const fresh=ids.filter(id=>!existing.has(id)).map(id=>byId.get(id)||remote.get(id)).filter(Boolean)
 if(!fresh.length)return
 if(board.items.length+fresh.length>maxGames)return toast(`В списке может быть до ${maxGames} игр`)
 const inSearch=$('#searchSheet')?.open
 const rect=inSearch?null:source?.querySelector('.art')?.getBoundingClientRect()
 const tray=rect&&!modal.open?$('.tray'):null
 const shift=tray&&!tray.scrollTop?rememberSlots([tray]):null
 if(removedGame&&fresh.some(game=>game.id===catalogId(removedGame.item))){
   removedGame=null
   hideToast()
 }
 const added=fresh.map(game=>savedItem(game))
 board.items.unshift(...added)
 persist(board);drawBoard()
 if(onlineStores&&metadataRequest)restoreMetadata(added,metadataRequest.signal,refreshMetadata)
 if(inSearch){
   $('.tray').scrollTop=0
   updateSearchTray()
   $('#searchMessage').textContent=fresh[0].name+' добавлена в «Без оценки»'
   animate(source?.querySelector('.marker'),[{transform:'scale(.78)'},{transform:'none'}],230)
   animate($('#searchTray .art'),[{transform:'translateY(-5px)',opacity:.5},{transform:'none',opacity:1}],260)
 }else if(modal.open){
    $('#addedNote').textContent='Добавлено в «Без оценки» · '+count(fresh.length)
    if(dialogGame&&board.items.find(i=>i.id===dialogGame.id)?.rank===null)refreshRating()
    refreshRelated()
 }else if(tray){
   tray.scrollTop=0
   $('#searchMessage').textContent=fresh[0].name+' · Без оценки — '+count(board.items.filter(i=>!i.rank).length)
   fly(fresh[0],rect,source)
   shift?.()
 }
}
function removeGame(){
 const index=board.items.findIndex(i=>i.id===dialogGame?.id)
 if(index<0||board.readonly)return
 const [item]=board.items.splice(index,1)
 const name=dialogGame.name
 removedGame={item,index,next:board.items[index]}
 persist(board)
 drawBoard(item.id)
 closeModal()
 toast('Удалено · '+name,btn('undoRemoval','Вернуть','undo','primary'))
}
function undoRemoval(){
 if(!removedGame||!board||board.readonly)return
 if(board.items.length>=maxGames)return toast('Освободи место в списке, чтобы вернуть игру')
 const {item,index,next}=removedGame
 removedGame=null
 if(board.items.some(i=>catalogId(i)===catalogId(item)))return
 if(statusIds.includes(item.rank))toggleShelf(board,item.rank,true)
 const before=board.items.indexOf(next)
 board.items.splice(before<0?index:before,0,item)
 persist(board)
 drawBoard()
 closeModal()
 reveal(locate(item.id))
 toast('Игра возвращена · '+entry(item).name)
}
function move(id,rank,before){
 if(board.readonly)return
 const old=board.items.find(i=>i.id===id)
 if(!old||id===before)return
 const sameShelf=old.rank===rank
 old.rank=rank
 if(!ranks(board).includes(rank))delete old.unfinished
 const others=board.items.filter(i=>i.id!==id)
 const index=others.findIndex(i=>i.id===before)
 others.splice(index<0?others.length:index,0,old)
 board.items=others
 persist(board)
 // In-row drags change neither the card nor the counts and statistics.
 if(sameShelf){
   const card=locate(id),anchor=before?locate(before):null
   if(card?.parentElement&&(!before||anchor?.parentElement===card.parentElement)){
     card.parentElement.insertBefore(card,anchor)
     return
   }
 }
 drawBoard(id)
}
// One logical shelf can wrap over several rows. Use its saved order, including the tray.
function shelfPosition(items,id){
 const item=items.find(i=>i.id===id)
 if(!item)return {peers:[],position:-1}
 const peers=items.filter(i=>i.rank===item.rank)
 return {item,peers,position:peers.indexOf(item)}
}
function reorderIndex(items,id,delta){
 const {item,peers,position}=shelfPosition(items,id)
 const neighbour=peers[position+delta]
 if(!neighbour)return false
 const a=items.indexOf(item),b=items.indexOf(neighbour)
 ;[items[a],items[b]]=[items[b],items[a]]
 return true
}
function reorder(delta){
 if(!dialogGame||board.readonly||!reorderIndex(board.items,dialogGame.id,delta))return
 persist(board);drawBoard()
 refreshRating(delta<0?'[data-action=earlier]':'[data-action=later]')
}
function gameNavigation(){
 return `<div class="gameNav" role="group" aria-label="Просмотр игр на полке" hidden>
  ${btn('prevGame','','prev','gameArrow','aria-label="Предыдущая игра" aria-keyshortcuts="ArrowLeft"')}
  <div class="gamePosition" role="status" aria-atomic="true">${icon('stack',15)}<span></span><span class="sr"></span></div>
  ${btn('nextGame','','next','gameArrow','aria-label="Следующая игра" aria-keyshortcuts="ArrowRight"')}
 </div>`
}
function updateGameNav({peers,position}){
 const nav=modal.querySelector('.gameNav')
 nav.hidden=peers.length<2
 nav.querySelector('[data-action=prevGame]').disabled=position<=0
 nav.querySelector('[data-action=nextGame]').disabled=position>=peers.length-1
 nav.querySelector('.gamePosition span').textContent=`${position+1} из ${peers.length}`
 nav.querySelector('.gamePosition .sr').textContent=' · '+dialogGame.name
}
function browseGame(delta){
 if(modalState!=='game'||!dialogGame)return
 const {peers,position}=shelfPosition(board.items,dialogGame.id)
 const next=peers[position+delta]
 if(next)details(entry(next),delta)
}
function rating({item,peers,position}=shelfPosition(board.items,dialogGame.id)){
 if(!item)return ''
 const levels=ranks(board)
 const status=statusMeta[item.rank]
 if(board.readonly){
   if(status)return `<div class="sharedRating">Статус у автора <b class="sharedStatus" style="--tone:${status.color}">${icon(item.rank)}${status.label}</b></div>`
   return `<div class="sharedRating">Оценка автора <b style="--tone:${tone(levels.indexOf(item.rank),levels.length)}">${esc(item.rank)}</b></div>`
 }
 const order=peers.length>1?`<div class="reorder" role="group" aria-label="Порядок игр">
   <span>Порядок на полке</span>
   ${btn('earlier','Раньше','','glass',position?'':'disabled')}
   ${btn('later','Позже','','glass',position<peers.length-1?'':'disabled')}</div>`:''
 const option=(id,i)=>{
   const meta=statusMeta[id],active=item.rank===id
   const label=rankCaption(board,id)
   const hint=label?` title="${esc(label)}" aria-label="${id} · ${esc(label)}"`:''
   return btn('rank',shelfTitle(id),meta?id:'',active?'on':'',
     `data-rank="${id}" aria-pressed="${active}" style="--tone:${meta?.color||tone(i,levels.length)}"${hint}`)
 }
 const extra=board.statuses?.length?`<div class="statusChoices" role="group" aria-label="Статус игры">${board.statuses.map(option).join('')}</div>`:''
 const completion=levels.includes(item.rank)?`<label class="shelfSwitch completion">Игра пройдена
   <input type="checkbox" role="switch" id="finished" ${item.unfinished?'':'checked'}>
 </label>`:''
 return `<div class="bar"><h3 id="rateLabel">${extra?'Оценка или статус':'Твоя оценка'}</h3>${item.rank?btn('clearRank',extra?'Сбросить':'Снять оценку','reset','clearRating'):''}</div>
 <div class="rate" role="group" aria-labelledby="rateLabel">${levels.map(option).join('')}</div>${extra}${completion}${order}`
}
function refreshRating(selector){
 const shelf=shelfPosition(board.items,dialogGame.id)
 const el=$('#rating')
 el.innerHTML=rating(shelf)
 updateGameNav(shelf)
 if(!selector)return
 const focus=el.querySelector(selector+':not(:disabled)')||el.querySelector('.reorder button:not(:disabled)')||el.querySelector('[data-action=rank]')
 focus?.focus({preventScroll:true})
}
function series(g){
 return g.series?allGames.filter(v=>v.series===g.series&&v.id!==catalogId(g)).sort((a,b)=>a.year-b.year):[]
}
function relatedGroups(g){
 const similar=allGames.filter(i=>g.genre&&i.genre===g.genre&&i.id!==catalogId(g)&&(!g.series||g.series!==i.series)).slice(0,7)
 const family=series(g)
 const section=(symbol,title,size,body)=>size?`<details>
  <summary>${icon(symbol,20)}${title}<span>${size}</span>${icon('down',18)}</summary>${body}
 </details>`:''
 const matches=section('compass','Похожие игры',similar.length,`<div class="similar">${similar.map(result).join('')}</div>`)
 const sequels=section('stack','Игры серии',family.length,'<div id="seriesBody"></div>')
 return matches+sequels
}
function related(g){
 if(board.readonly)return ''
 return `<div class="related">${relatedGroups(g)}</div><div role="status" class="sr" id="addedNote"></div>
 ${btn('remove','Убрать из тир-листа','trash','removeGame')}`
}
function refreshRelated(){
 if(!dialogGame||board.readonly)return
 const body=$('#seriesBody')
 if(body){
   if(!body.firstElementChild){
     body.innerHTML=`<div class="family">${series(dialogGame).map(g=>`<div><label class="tick"><input type="checkbox" aria-label="Выбрать ${esc(g.name)} ${g.year}" value="${g.id}"></label>${result(g)}</div>`).join('')}</div>
     <div class="actions">${btn('selected','Добавить выбранные','','primary','disabled')}${btn('series','Добавить все','','glass')}</div>`
   }
   const existing=new Set(board.items.map(catalogId))
   const focused=body.contains(document.activeElement)?document.activeElement:null
   for(const input of body.querySelectorAll('.family input')){
     input.disabled=existing.has(input.value)
     if(input.disabled)input.checked=false
   }
   const all=body.querySelector('[data-action=series]')
   all.disabled=!body.querySelector('.family input:enabled')
   refreshSelection()
   if(focused?.disabled)(all.disabled?body.previousElementSibling:all).focus({preventScroll:true})
 }
 updateRows()
}
modal.addEventListener('toggle',({target})=>{
 if(target.open&&target.matches('.related details')){
   target.scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'})
 }
},true)
modal.addEventListener('change',({target})=>{
 if(target.matches('.gameAwardYears input')){
   for(const season of modal.querySelectorAll('.gameAwardSeason')){
     season.hidden=season.id!==target.getAttribute('aria-controls')
   }
 }else refreshSelection()
})
function refreshSelection(){
 const n=$$('.family :checked').length,button=$('[data-action=selected]')
 if(button){button.disabled=!n;button.textContent='Добавить выбранные'+(n?' ('+n+')':'')}
}
function gameText(g){
 const info=g.description
 if(!info)return ''
 if(info.length<=215)return `<p class="desc">${esc(info)}</p>`
 const visible=info.slice(0,174).replace(/\s+\S*$/,'').replace(/[,.:;]$/,'')
 return `<p class="desc"><span id="synopsis">${esc(visible)}…</span> ${btn('synopsis','Подробнее','','inline','aria-controls="synopsis" aria-expanded="false"')}</p>`
}
// Reuse the platform marks from the home page. Keep their names for screen readers.
const platformMarks=new Map($$('.platforms svg').map(svg=>[svg.querySelector('title').textContent,svg.outerHTML]))
function gamePlatforms(g){
 const names=platforms(g)
 if(!names)return ''
 const logos=names.split(' · ').map(name=>platformMarks.get(name)||esc(name)).join('')
 return `<span class="systems"><span class="sub sr">${esc(names)}</span><span aria-hidden="true">${logos}</span></span>`
}
const mcPlatforms={ПК:'pc',PS1:'playstation',PS2:'playstation-2',PS3:'playstation-3',PS4:'playstation-4',PS5:'playstation-5',
 'Xbox One':'xbox-one','Xbox 360':'xbox-360','Xbox Series X':'xbox-series-x',Switch:'nintendo-switch','Wii U':'wii-u'}
function scoreLink(g,loading=false){
 const platform=g.scorePlatform||'ПК'
 const reviews=g.userScore?'user-reviews':'critic-reviews'
 const suffix=mcPlatforms[platform]?reviews+'/?platform='+mcPlatforms[platform]:''
 const path=g.mc?'game/'+encodeURIComponent(g.mc)+'/'+suffix:'search/'+encodeURIComponent(g.name)+'/'
 let text=loading?'Ищем Metascore…':'Metacritic · нет данных'
 if(g.score){
   const tone=g.score>=75?'positive':g.score>=50?'mixed':'negative'
   text=`<b class="${tone}">${g.score}</b> <span>Metascore · ${esc(platform)}</span>`
 }else if(g.userScore){
   text=`<b class="userScore">${g.userScore.toFixed(1).replace('.',',')}<small>/10</small></b> <span>Игроки Metacritic · ${esc(platform)}</span>`
 }
 return `<a class="mc" target="_blank" rel="noopener noreferrer" href="https://www.metacritic.com/${path}">${text} ${icon('external',15)}</a>`
}
const canLookup=g=>onlineStores&&!g.score&&!g.userScore&&/^\d+$/.test(catalogId(g))
async function fetchScore(game){
 if(!canLookup(game))return
 const data=await lookupScore(catalogId(game)).catch(()=>null)
 if(modalState!=='game'||game!==dialogGame)return
 const link=modal.querySelector('.mc')
 const focused=document.activeElement===link
 link.outerHTML=scoreLink({...game,...data})
 if(focused)modal.querySelector('.mc').focus({preventScroll:true})
}
function description(g,heading,awardsOpen=false,awardYear){
 const banner=bannerURL(g),date=g.date||g.year
 const image=banner?`<img class="gameBanner" fetchpriority="high" style="--subject:${g.bannerFocus??50}%" src="${esc(banner)}" alt="" draggable="false">`:coverURL(g)?art(g,true):''
 const genre=g.genre?`<span class="genre">${esc(g.genre)}</span>`:''
 return `<header class="aboutGame">
  ${image}
  <div class="gameHeading">
   <div class="release">${genre}${esc(date)}</div>
   ${heading}
   <div class="gameSources">${gamePlatforms(g)}
    ${scoreLink(g,canLookup(g))}
   </div>
  </div>
 </header>${typeof gameAwards==='function'?gameAwards(g,awardsOpen,awardYear):''}${gameText(g)}`
}
// Warm just the adjacent, locally hosted banners after a swipe settles.
function warmBanners(g,{peers,position}){
 if(offlineFile||peers.length<2||navigator.connection?.saveData)return
 setTimeout(()=>{
   if(dialogGame!==g||!modal.open)return
   for(const item of [peers[position-1],peers[position+1]]){
     if(!item)continue
     const game=entry(item)
     const src=game.local&&bannerURL(game)
     if(!src)continue
     const img=new Image()
     img.fetchPriority='low'
     img.src=src
   }
 },160)
}
function details(g,direction=0){
 dialogGame=g
 rankChanged=false
 const shelf=shelfPosition(board.items,g.id)
 const content=heading=>description(g,heading)+`<div id="rating">${rating(shelf)}</div>`+related(g)
 if(!direction){
   popup('game',g.name,heading=>`<div class="gameContent">${content(heading)}</div>`)
   updateGameNav(shelf)
   gameScrollObserver=watchGameScroll(modal.querySelector('.dialogBody'))
 }else{
   // Keep the dialog, close button and arrows mounted while replacing this game's contents.
   const body=modal.querySelector('.dialogBody'),sheet=body.querySelector('.gameContent')
   sheet.innerHTML=content(modalHeading(g.name))
   $('.gameBar span').textContent=g.name
   body.scrollTop=0
   modal.classList.remove('scrolled')
   updateGameNav(shelf)
   if(!document.activeElement.matches('.gameArrow:enabled,#dismiss'))$('#modalTitle').focus({preventScroll:true})
   // Keep the rating controls still when paging through a shelf.
   for(const part of sheet.querySelectorAll('.aboutGame,.gameAwards,.desc')){
     animate(part,[{opacity:.55,transform:`translateX(${direction*14}px)`},{opacity:1,transform:'none'}],280)
   }
 }
 refreshRelated()
 fetchScore(g)
 warmBanners(g,shelf)
 if(!offlineFile&&psId(g.id)&&!g.coverId&&!g.description)fetchPlayStationDescription(g)
}
async function fetchPlayStationDescription(g){
 const info=await playStationDescription(g.id,AbortSignal.timeout(6000)).catch(()=>null)
 if(!info||modalState!=='game'||dialogGame!==g||g.description)return
 g.description=info
 const anchor=$('.gameAwards')||$('.aboutGame')
 anchor.insertAdjacentHTML('afterend',gameText(g))
}
function setRank(rank){
 if(board.items.find(i=>i.id===dialogGame.id)?.rank===rank)return
 move(dialogGame.id,rank)
 rankChanged=true
 refreshRating(rank?`[data-action=rank][data-rank="${rank}"]`:'[data-action=rank]')
 if(rank)animate($('#rating .on'),[{transform:'scale(.95)'},{transform:'none'}],245)
 $('#addedNote').textContent=rank?'Игра на полке '+shelfTitle(rank):'Игра возвращена в «Без оценки»'
 settle(dialogGame.id)
}
function save(){
 if(persist(board))toast('Тир-лист сохранён в этом браузере')
 else popup('saveError','Браузер не сохранил список',`<p class="sub">Экспортируй тир-лист, прежде чем закрыть страницу.</p>${backupButton()}`)
}
function backupButton(){
 return btn('backup','Экспортировать тир-лист','download','glass full')
}
function downloadBackup(source,button){
 if(!source){
   showLists()
   $('#importError').textContent='Список больше недоступен в этом браузере.'
   return
 }
 const file=new Blob([backupJSON(source)],{type:'application/json'})
 const a=document.createElement('a')
 a.href=URL.createObjectURL(file)
 a.download=backupName(source.title)
 a.click()
 if(source.diskError){
   source.backedUp=true
   watchDrafts()
 }
 const status=$('#downloadStatus')
 if(status){
   status.textContent='Началось скачивание тир-листа «'+source.title+'»'
   button.querySelector('svg').outerHTML=icon('check')
   setTimeout(()=>{if(button.isConnected)button.querySelector('svg').outerHTML=icon('download')},1800)
 }
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function openCopy(data){
 const copy={...emptyBoard(data.mode),...cleanBoard(data)}
 copy.title=copyTitle(copy.title)
 persist(copy)
 openList(copy.id)
}
modal.addEventListener('change',async event=>{
 if(event.target.id!=='importFile')return
 const input=event.target,file=input.files[0]
 if(!file)return
 try{
   $('#importError').textContent=''
   if(file.size>maxFile){
     $('#importError').textContent='Размер файла не должен превышать 1,5 МБ.'
     return
   }
   const data=parseBackup(await file.text())
   if(input.isConnected&&modal.open){
     openCopy(data)
     if(!drafts.size)toast('Тир-лист импортирован как отдельная копия')
   }
 }catch{
   if(input.isConnected)$('#importError').textContent='Не удалось открыть файл. Выбери тир-лист, экспортированный из TierStack. Твои списки не изменились.'
 }finally{input.value=''}
})
async function share(button){
 const b=board
 persist(b)
 if(!b.items.some(i=>i.rank!==null)){
   popup('share',b.statuses?.length?'Положи игру на полку':'Поставь первую оценку',`<p class="sub">По ссылке видны только игры на полках. Перетащи игру или выбери полку в её карточке.</p>${btn('close','К списку','','primary full')}`)
   return
 }
 button.setAttribute('aria-disabled','true')
 try{
   const url=await boardLink(b)
   if(b!==board)return
   popup('link','Поделиться тир-листом',`<p class="sub">По ссылке видны все полки. Игры из «Без оценки» останутся у тебя. После правок отправь новую ссылку. Старую копию отозвать нельзя.</p>
   <div class="field"><input readonly aria-label="Ссылка на тир-лист" value="${esc(url)}">${btn('copy','Копировать','copy','primary')}</div>
   ${b.diskError?'<p class="error" role="alert">Оригинал не сохранился. Экспортируй тир-лист, чтобы не потерять изменения.</p>'+backupButton():''}`)
 }catch{
   if(b===board)popup('linkError','Не удалось создать ссылку',`<p class="sub">Попробуй скачать рейтинг как картинку. Чтобы перенести все игры вместе с неоценёнными, экспортируй тир-лист.</p>${btn('export','Скачать PNG','png','primary full')}${backupButton()}`)
 }finally{
   button.removeAttribute('aria-disabled')
   if(board===b&&modal.open)modalOpener=button
 }
}
function invalidField(selector,message){
 const input=$(selector)
 if(!input)return
 $('.error').textContent=message
 input.setAttribute('aria-invalid','true')
 input.focus()
}
modal.addEventListener('input',event=>{
 if(modalState==='captions'&&event.target.matches('.captionField input'))return queueCaptions()
 if(!event.target.matches('#gameName,#gameYear,#newTitle'))return
 event.target.removeAttribute('aria-invalid')
 $('.error').textContent=''
})
function applyShelf(id,enabled){
 if(!board||board.readonly)return
 toggleShelf(board,id,enabled)
 persist(board)
 drawBoard()
}
modal.addEventListener('change',({target})=>{
 if(modalState==='game'&&!board.readonly&&target.matches('#finished')){
   const item=board.items.find(i=>i.id===dialogGame.id)
   if(!item)return
   if(target.checked)delete item.unfinished
   else item.unfinished=true
   persist(board)
   drawStats(board)
   return
 }
 if(modalState!=='manage'||board.readonly)return
 if(target.id==='showCaptions'){
   board.showCaptions=target.checked
   $('#editCaptions').hidden=!board.showCaptions
   persist(board)
   drawBoard()
   return
 }
 if(!target.matches('input[name=shelf]'))return
 const id=target.value
 if(!target.checked&&board.items.some(i=>i.rank===id)){
   popup('disableShelf',`Отключить «${shelfTitle(id)}»?`,`
    <p class="sub">Игры с этой полки вернутся в «Без оценки». Их можно будет снова расставить в любой момент.</p>
    <div class="actions">${btn('manage','Отмена')}${btn('disableShelf','Отключить','','primary',attr(id))}</div>`)
   return
 }
 applyShelf(id,target.checked)
})
function manage(){
 const row=(action,ico,label,note)=>btn(action,`<span>${label}<small>${note}</small></span>`,ico,'setting',`aria-label="${label}"`)
 popup('manage','Настройки тир-листа',`${shelfSwitches(board)}<div class="settings">
   ${removedGame?row('undoRemoval','reset','Вернуть удалённую игру',esc(entry(removedGame.item).name)):''}
   ${row('rename','pen','Изменить название',esc(board.title))}
   ${row('backup','download','Экспортировать тир-лист','Скачать все игры и полки в одном файле')}
   ${row('import','upload','Импортировать тир-лист','Открыть файл как отдельный список')}
 </div>
 ${fileControls()}
 ${btn('delete','Удалить тир-лист','trash','text danger full',attr(board.id))}`)
}
let initialCaptions,captionTimer
function editCaptions(){
 if(!board.showCaptions||board.readonly)return
 initialCaptions=Object.fromEntries(ranks(board).map(id=>[id,rankCaption(board,id)]))
 // One history entry keeps Back in the editor even after multiple edits.
 if(history.state?.captions!==board.id)history.pushState({captions:board.id},'')
 const levels=ranks(board)
 const fields=levels.map((id,i)=>`<label class="captionField" style="--tone:${tone(i,levels.length)}">
  <span>${id}</span>
  <input type="text" data-level="${id}" maxlength="${captionLimit}" aria-label="Подпись к оценке ${id}" placeholder="Без подписи" value="${esc(rankCaption(board,id))}">
 </label>`).join('')
 popup('captions','Подписи к оценкам',`<p class="captionHint">До ${captionLimit} символов. Пустое поле скроет подпись. Изменения сохраняются автоматически.</p>
  <div class="captionFields">${fields}</div>
  <div class="actions">${btn('resetCaptions','По умолчанию','','text')}${btn('undoCaptions','Отменить','','text','disabled aria-label="Отменить изменения подписей"')}${btn('saveCaptions','Готово','','primary')}</div>`)
}
function queueCaptions(){
 const fields=$$('.captionField input')
 $('[data-action=undoCaptions]').disabled=fields.every(el=>el.value===initialCaptions[el.dataset.level])
 clearTimeout(captionTimer)
 captionTimer=setTimeout(flushCaptions,250)
}
function flushCaptions(){
 if(modalState!=='captions'||board.readonly||!captionTimer)return
 clearTimeout(captionTimer)
 captionTimer=null
 const values=Object.fromEntries($$('.captionField input').map(el=>[el.dataset.level,cleanCaption(el.value)]))
 if(ranks(board).every(id=>values[id]===rankCaption(board,id)))return
 board.captions=values
 persist(board)
}
function finishCaptionEdit(){
 flushCaptions()
 drawBoard()
 if(history.state?.captions===board.id)history.back()
}
window.addEventListener('pagehide',flushCaptions)
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushCaptions()})
window.addEventListener('popstate',event=>{
 if(modalState==='captions'&&!event.state?.captions)closeModal()
 else if(board&&event.state?.captions===board.id&&!modal.open)editCaptions()
})
function saveCaptions(){
 if(modalState!=='captions'||board.readonly)return
 finishCaptionEdit()
 manage()
 $('#editCaptions').focus({preventScroll:true})
}
function rename(){
 popup('rename','Название тир-листа',`<div class="field"><input id="newTitle" value="${esc(board.title)}" maxlength="72" aria-labelledby="modalTitle" aria-describedby="nameError"></div><p class="error" id="nameError" role="alert"></p>${btn('renamed','Готово','','primary full')}`)
 $('#newTitle').select()
}
function confirmDelete(id){
 const b=modalState==='manage'?board:loadBoard(id)
 if(!b||b.id!==id||b.readonly)return showLists()
 deleteTarget=b
 popup('delete','Удалить тир-лист?',`<p class="sub">«${esc(b.title)}» будет удалён из этого браузера. Отправленные копии останутся доступны.</p><p class="error" role="alert"></p><div class="actions">${btn('close','Отмена')}${btn('erase','Удалить','trash','danger glass',attr(id))}</div>`)
}
function erase(id){
 if(deleteTarget?.id!==id)return
 try{
   if(!deleteBoard(deleteTarget)){
     popup('changed','Список изменился',`<p class="sub">Другая вкладка изменила или удалила этот список. Проверь актуальную версию перед удалением.</p>${btn('lists','Мои тир-листы','folder','primary full')}`)
     return
   }
 }catch{
   $('#modal .error').textContent='Браузер не разрешил удалить список. Проверь доступ к данным сайта.'
   return
 }
 deleteTarget=null
 watchDrafts()
 if(board?.id===id&&!board.readonly)location.hash=''
 else{
   if(board?.readonly&&board.id===id)refreshOriginal()
   showLists()
   altButton()
 }
}
function start(){
 const created=emptyBoard(selected)
 created.statuses=$$('.shelfSwitch input:checked').map(input=>input.value)
 const names=new Set(savedBoards().map(b=>b.title))
 for(let i=2;names.has(created.title);i++)created.title='Мой тир-лист '+i
 persist(created)
 openList(created.id)
}
function catalogError(){
 popup('loadError','Каталог не загрузился',`<p class="sub">Проверь соединение и обнови страницу. Сохранённые тир-листы останутся в браузере.</p>${btn('reload','Обновить страницу','reset','primary full')}`)
}
async function act(button){
 const {action:a,id,rank}=button.dataset
 if(!steam&&(a==='create'||a==='lists')){
   const token=routeToken
   button.setAttribute('aria-disabled','true')
   if(a==='create')button.textContent='Загружаем игры…'
   else toast('Загружаем тир-листы…')
   const ready=await ensureCatalog()
   button.removeAttribute('aria-disabled')
   if(!button.isConnected||token!==routeToken||a==='create'&&(!modal.open||modalState!=='choose'))return
   if(a==='lists'&&modal.open)return
   if(a==='lists')hideToast()
   if(!ready)return catalogError()
 }
 if(board?.readonly&&['add','custom','addCustom','save','share','rename','manage','remove','rank','clearRank','renamed'].includes(a))return
 switch(a){
   case 'close':return closeModal()
   case 'reload':return location.reload()
   case 'skip':return (home.hidden?editor:home).focus()
   case 'toSearch':return openSearch()
   case 'toInbox':
     collapseSearch()
     return reveal($('.tray .card'))
   case 'toShelves':return reveal($('.shelves'))
   case 'reveal':return reveal(locate(id))
   case 'undoRemoval':return undoRemoval()
   case 'earlier':return reorder(-1)
   case 'later':return reorder(1)
   case 'prevGame':return browseGame(-1)
   case 'nextGame':return browseGame(1)
   case 'collapse':return collapseSearch()
   case 'theme':return updateTheme(true)
   case 'start':return choose()
   case 'tutorial':return howItWorks()
   case 'help':return howItWorks(true)
   case 'mode':
     selected=id
     for(const el of $$('.choice'))el.setAttribute('aria-pressed',el===button)
     $('[data-action=create]').disabled=false
     return
   case 'create':if(selected)start();return
   case 'lists':return showLists()
   case 'aboutChart':return aboutChart()
   case 'stats':return showStats(board)
   case 'genres':{
     const extra=$('#moreGenres')
     extra.hidden=!extra.hidden
     button.setAttribute('aria-expanded',String(!extra.hidden))
     if(!extra.hidden)extra.querySelector('summary').focus({preventScroll:true})
     else button.scrollIntoView({block:'nearest'})
     return
   }
   case 'open':return openList(id)
   case 'add':return add([id],button)
   case 'custom':return customGame()
   case 'addCustom':return addCustom()
   case 'moreResults':return moreResults()
   case 'details':return details(entry(board.items.find(i=>i.id===id)))
   case 'synopsis':{
     if(button.getAttribute('aria-expanded')==='false'){
       $('#synopsis').textContent=dialogGame.description
       button.textContent='Свернуть'
       button.setAttribute('aria-expanded','true')
     }else{
       $('.desc').outerHTML=gameText(dialogGame)
       $('[data-action=synopsis]').focus({preventScroll:true})
     }
     return
   }
   case 'rank':return setRank(rank)
   case 'clearRank':return setRank(null)
   case 'selected':return add($$('.family :checked').map(i=>i.value))
   case 'series':return add(series(dialogGame).map(i=>i.id))
   case 'remove':return removeGame()
   case 'rename':return rename()
   case 'renamed':
     if(!$('#newTitle').value.trim())return invalidField('#newTitle','Введи название тир-листа.')
     board.title=$('#newTitle').value.trim();persist(board)
     updateTitle();return closeModal()
   case 'manage':return manage()
   case 'captions':return editCaptions()
   case 'resetCaptions':
   case 'undoCaptions':
     for(const el of $$('.captionField input'))el.value=(a==='resetCaptions'?defaultCaptions:initialCaptions)[el.dataset.level]
     return queueCaptions()
   case 'saveCaptions':return saveCaptions()
   case 'disableShelf':
     if(modalState!=='disableShelf'||board.readonly)return
     applyShelf(id,false)
     return manage()
   case 'delete':return confirmDelete(id)
   case 'erase':return erase(id)
   case 'save':return save()
   case 'backup':return downloadBackup(board,button)
   case 'backupSaved':return downloadBackup(loadBoard(id),button)
   case 'import':return $('#importFile').click()
   case 'share':return share(button)
   case 'duplicate':return openCopy(board)
   case 'export':return exportPNG(board,button)
   case 'copy':{
     const input=button.parentElement.querySelector('input')
     input.select()
     let message
     try{await navigator.clipboard.writeText(input.value);message='Скопировано'}
     catch{input.focus();input.select();message='Выделено. Скопируй вручную.'}
     let note=button.closest('.field').nextElementSibling
     if(!note?.matches('.copyNote')){
       note=document.createElement('p');note.className='copyNote';note.setAttribute('role','status')
       button.closest('.field').after(note)
     }
     note.textContent=message
     return
   }
 }
}
document.addEventListener('keydown',event=>{
 if(!board||board.readonly||modal.open||event.isComposing||event.defaultPrevented||
    event.target.isContentEditable||event.target.matches('input,textarea,select'))return
 if(event.key==='/'&&!event.altKey&&!event.ctrlKey&&!event.metaKey){
   event.preventDefault()
   openSearch()
 }
})
document.addEventListener('click',event=>{
 const button=event.target.closest('button[data-action]')
 if(button&&!button.disabled&&button.getAttribute('aria-disabled')!=='true')act(button).catch(err=>{
   if(modal.open&&$('.error'))$('.error').textContent=err.status?err.message:'Не удалось выполнить действие. Проверь соединение и повтори попытку.'
   else toast(err.message)
 })
})
modal.addEventListener('keydown',e=>{
 if(modalState==='game'&&!e.defaultPrevented&&!e.isComposing&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&
    (e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.target.isContentEditable&&!e.target.matches('input,textarea,select')){
   e.preventDefault()
   browseGame(e.key==='ArrowLeft'?-1:1)
   return
 }
 if(e.key==='Enter'&&!e.isComposing&&e.target.matches('.captionField input')){
   e.preventDefault()
   const next=e.target.closest('label').nextElementSibling
   if(next)next.querySelector('input').select()
   else saveCaptions()
 }
 if(e.key==='Enter'&&e.target.matches('#newTitle,#gameName,#gameYear'))modal.querySelector('.primary').click()
})
window.addEventListener('hashchange',route)
document.querySelectorAll('i[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon))
$('.my').setAttribute('aria-label','Мои тир-листы')
let seed=513
const prng=()=>((seed=seed*16807%2147483647)/2147483647)
$('.sky').innerHTML=Array.from({length:160},()=>`<b style="left:${prng()*100}%;top:${prng()*95}%;--s:${prng()*1.7+.55}px;opacity:${prng()*.66+.1}"></b>`).join('')
updateTheme()
if(location.hash)route()
else altButton()
if(typeof earlyClick==='function'){
 document.removeEventListener('click',earlyClick)
 if(!location.hash)earlyClick.button?.click()
 delete earlyClick.button
}
