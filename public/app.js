'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const esc=escapeHTML,editor=$('#editor'),modal=$('#modal'),home=$('#home')
let board,selected,transient,routeToken=0,searchToken=0,searchTimer,toastTimer,dialogGame,modalState=''
let modalOpener,queryRequest,remainingResults=[]
const phone=matchMedia('(max-width:760px)')
const offlineFile=location.protocol==='file:'
const paths={
 folder:'M3 7V5a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 2h18',
 plus:'M12 5v14M5 12h14',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1-1.5 2.4m0 3v.1',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42',
 moon:'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z',close:'M6 6l12 12M6 18 18 6',
 search:'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0Zm-2.2 5.3L21 21',
 check:'m4 12 5 5L20 6',down:'m6 9 6 6 6-6',
 share:'M8 9H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-9a2 2 0 0 0-2-2h-3M12 15V2m-5 5 5-5 5 5',
 save:'M6 19a4.5 4.5 0 0 1-.7-8.94 7 7 0 0 1 13.5-1.33A5.2 5.2 0 0 1 19 19M8 15l4 4 4-4M12 19V9',
 png:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M3 16l5-5 5 5 3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
 stack:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
 trash:'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
 copy:'M5 16H3V3h13v2M8 8h13v13H8z',
 pen:'m14 5 5 5m-16 11 5-1L21 7a2 2 0 0 0-4-4L4 16z',
 key:'M14 13a6 6 0 1 0-3-3l-8 8v3h4v-3h3v-2zM17 7h.01',
 bookmark:'M6 3h12v18l-6-4-6 4z',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.4',
 more:'M5 12h.2M12 12h.2M19 12h.2'
}
const icon=(name,size=19)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name==='more'?3.5:1.75}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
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
 $('#theme').innerHTML=icon(isLight()?'moon':'sun',21)
 $('#theme').title=isLight()?'Тёмная тема':'Светлая тема'
 $('#theme').setAttribute('aria-label','Включить '+(isLight()?'тёмную':'светлую')+' тему')
 $('meta[name=theme-color]').content=isLight()?'#ffffff':'#000000'
}
function toast(text){
 const t=$('#toast')
 t.textContent=text;t.classList.add('visible')
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('visible'),2700)
}
function popup(kind,title,html,wide=false){
 if(!modal.open)modalOpener=document.activeElement
 modalState=kind
 modal.className=wide?'wide':''
 const step=['start','choose'].indexOf(kind)+1
 modal.innerHTML=`<div class="dialogBody">${circle('close','close','Закрыть','id="dismiss"')}${step?`<div class="wizardStep">Шаг ${step} из 2</div>`:''}<h2 tabindex="-1" id="modalTitle">${esc(title)}</h2>${html}</div>`
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
 $('#modalTitle').focus({preventScroll:true})
}
function closeModal(){
 if(!modal.open)return
 const game=modalState==='game'&&dialogGame
 const target=game?editor.querySelector(`.card[data-id="${game.id}"]`)||$('#gameSearch'):modalOpener
 modal.close();modalState='';dialogGame=null;modalOpener=null
 if(target?.isConnected){
   target.focus({preventScroll:true})
   if(target.matches(':focus-visible')&&game)target.scrollIntoView({block:'nearest'})
 }
}
modal.addEventListener('cancel',e=>{e.preventDefault();closeModal()})
modal.addEventListener('click',e=>{if(e.target===modal)closeModal()})
function altButton(){
 const latest=savedBoards()[0]
 $('#alt').outerHTML=latest?btn('open','Продолжить','folder','glass',attr(latest.id)+' id="alt" title="'+esc(latest.title)+'"'):btn('tutorial','Как это работает','help','glass','id="alt"')
}
function intro(help=false){
 selected=''
 const steps=[
   ['search','Найди игру','Введи название по-русски или по-английски. Нажми «+», чтобы добавить игру в список «Без оценки».'],
   ['stack','Поставь оценку','Перетащи обложку на полку или нажми на неё и выбери ранг или балл.'],
   ['save','Сохрани результат',offlineFile?'Черновик хранится в браузере. Чтобы показать рейтинг друзьям, скачай PNG.':'Черновик сохраняется в браузере. Нажми «Сохранить», чтобы записать его на сервер, или «Поделиться», чтобы получить ссылку.']
 ]
 popup(help?'tutorial':'start',help?'Как это работает':'Создай свой тир-лист',`
 <div class="steps">${steps.map(([i,t,s])=>`<div><div class="symbol">${icon(i,22)}</div><div><h3>${t}</h3><p>${s}</p></div></div>`).join('')}</div>
 ${btn('choose',help?'Создать тир-лист':'Далее','','primary full')}`)
}
function choose(){
 popup('choose','Выбери шкалу',`<p class="sub">Как тебе удобнее оценивать игры?</p>
 <div class="choices">${[['ranks','По рангам','S,A,B,C,D,F'],['points','По баллам','10,9,8,7,…,1']].map(([id,t,s])=>`<button class="choice" data-action="mode" data-id="${id}" aria-pressed="false"><span>${t}<i>${icon('check',15)}</i></span><span class="scale">${s.split(',').map((r,i)=>`<strong style="--tone:${tone(i,6)}">${r}</strong>`).join('')}</span></button>`).join('')}</div>
 <div class="actions">${btn('start','Назад')}${btn('create','Создать тир-лист','plus','primary','disabled')}</div>`)
}
function showLists(){
 const all=savedBoards()
 popup('lists','Мои тир-листы',`<p class="sub">Списки, доступные в этом браузере</p><div class="saved">${all.length?all.map(b=>`<div class="savedRow"><button data-action="open" ${attr(b.id)}>${icon('stack',22)}<span><b>${esc(b.title)}</b><small>${b.mode==='ranks'?'Ранги':'Баллы'} · ${count(b.items.length)} · ${new Date(b.modified).toLocaleDateString('ru')}</small></span></button>${circle('delete','trash','Удалить список',attr(b.id))}</div>`).join(''):`<div class="empty">${icon('folder',36)}Сохранённых тир-листов пока нет</div>`}</div>
 ${btn('start','Создать тир-лист','plus','primary full')}${offlineFile?'':btn('recover','Восстановить доступ','key','text full')}`)
}
function openList(id){
 closeModal()
 if(location.hash==='#/'+id)route()
 else location.hash='/'+id
}
function tone(i,n){return ['#ff978f','#ffb181','#ffd588','#dfe990','#a2e8b3','#81dece','#99ceff','#b3b0fc','#d2acf6','#f0a6d6'][n===6?[0,1,2,4,6,7][i]:i]}
function fallback(text='Список недоступен'){
 editor.innerHTML=`<section class="errorPage"><h1>${esc(text)}</h1><p>Проверь ссылку или восстанови права автора с помощью кода.</p><div class="actions">${btn('recover','Ввести код','key')}${btn('retry','Повторить','','primary')}</div></section>`
}
async function route(){
 const token=++routeToken
 closeModal()
 clearTimeout(searchTimer);queryRequest?.abort();searchToken++
 const old=board
 if(old?.dirty&&old.version&&!old.deleted)pushBoard(old).catch(()=>{})
 const id=location.hash.slice(2)
 board=null
 home.hidden=!!id;editor.hidden=!id
 document.body.classList.toggle('editing',!!id)
 document.title='TierStack — игровые тир-листы'
 window.scrollTo(0,0)
 if(!id){editor.replaceChildren?.();altButton();if(old)home.focus({preventScroll:true});return}
 editor.innerHTML='<div class="empty">Загружаем тир-лист…</div>'
 if(!/^[a-zA-Z0-9_-]{14}$/.test(id))return fallback()
 try{
   const next=transient?.id===id?transient:await loadBoard(id)
   if(token!==routeToken)return
   transient=null;board=next;renderEditor();editor.focus({preventScroll:true})
   if(board.dirty&&board.version)pushBoard(board).catch(()=>{})
 }catch{if(token===routeToken)fallback()}
}
function renderEditor(){
 document.title=board.title+' · TierStack'
 const readOnly=board.readonly
 const title=`<span id="boardTitle">${esc(board.title)}</span>`
 const editTitle=btn('rename',title+icon('pen',17),'','titleEdit',`aria-label="Переименовать список «${esc(board.title)}»"`)
 const saveButton=btn('save','<span>Сохранить</span>','save','glass','aria-label="Сохранить тир-лист" title="Сохранить"')
 const download=btn('export','<span>Скачать PNG</span>','png',readOnly?'primary':'glass','aria-label="Скачать PNG" title="Скачать PNG"')
 const shareButton=btn('share','Поделиться','share','primary')
 editor.innerHTML=`<div class="toolbar">
  <div class="documentName"><h1>${readOnly?title:editTitle}</h1><div class="status" role="status" aria-atomic="true"></div></div>
  <div class="tools">${readOnly?btn('recover','Я автор','key')+download:saveButton+download+(offlineFile?'':shareButton)+circle('manage','more','Управление списком')}</div>
  </div>
  <div class="workspace ${readOnly?'readonly':''}">
    <section class="shelves" aria-label="Полки"></section>
    ${readOnly?'':`<aside class="panel" aria-label="Каталог игр">
      <div class="lookup">
       <div class="bar"><h2><label for="gameSearch">Поиск игр</label></h2>${circle('help','help','Как оценивать игры')}</div>
       <div class="search">${icon('search',21)}<input id="gameSearch" type="search" autocomplete="off" placeholder="Название игры" aria-controls="results" maxlength="100">
       ${btn('collapse','Готово','','inline','id="collapse" hidden')}</div>
       <div id="results"></div>
       <div id="searchMessage" class="sr" role="status" aria-atomic="true"></div>
      </div>
      <section class="inbox"><div class="bar"><h2>Без оценки</h2><span id="unrated"></span></div><div class="tray drop" data-rank=""></div></section>
    </aside>`}
  </div>`
 drawBoard()
 if(!readOnly){
   const input=$('#gameSearch')
   input.addEventListener('focus',openSearch)
   input.addEventListener('click',openSearch)
   input.addEventListener('input',()=>{setResultsOpen(true);search()})
   $('.lookup').addEventListener('keydown',e=>{
     if(e.key==='Escape'){
       e.preventDefault()
       if(phone.matches)collapseSearch()
       else {input.focus();input.value='';search()}
     }
   })
   arrangeEditor()
 }
}
function arrangeEditor(){
 if(!board||board.readonly)return
 const area=$('.workspace'),panel=$('aside')
 const visible=!phone.matches||panel.contains(document.activeElement)
 if(phone.matches)area.prepend(panel)
 else area.append(panel)
 setResultsOpen(visible)
 if(visible&&!$('#results').children.length)search()
}
phone.addEventListener?.('change',arrangeEditor)
function setResultsOpen(open){
 $('#results').hidden=!open
 $('#collapse').hidden=!(phone.matches&&open)
 $('.lookup').classList.toggle('expanded',open)
}
function openSearch(){
 if(!$('#results').hidden)return
 setResultsOpen(true)
 if(!$('#results').children.length)search()
}
function collapseSearch(){
 if(!phone.matches||!$('#results')||$('#results').hidden)return
 setResultsOpen(false)
 if($('.lookup').contains(document.activeElement)){
   document.activeElement.blur()
   const first=$('.tray .card')||$('.shelves .card')
   if(first)first.focus({preventScroll:true})
 }
}
function showSync(b){
 if(b!==board||!$('.status'))return
 let msg=b.readonly?'Только просмотр':b.diskError?'Ошибка записи в браузере':b.syncState==='conflict'?'Версия изменилась':b.syncState==='error'?'Только на устройстве · Повторить':b.syncState==='saving'?'Сохраняем…':!b.version?'Сохранено в браузере':b.dirty?'Сохраняем…':'Сохранено в '+new Date(b.updated).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})
 $('.status').innerHTML=`<span>${count(b.items.length)}</span> · ${b.syncState==='error'||b.syncState==='conflict'?btn(b.syncState==='error'?'save':'conflict',msg,'','inline'):msg}`
}
function art(g,full=false){
 const url=coverURL(g),backup=offlineFile?'':directCover(g)
 return `<span class="art" aria-hidden="true"><span>${esc(g.name)}</span>${url?`<img draggable="false" alt="" ${!full?'loading="lazy"':''} src="${esc(url)}" ${backup&&backup!==url?`data-fallback="${esc(backup)}"`:''}>`:''}</span>`
}
document.addEventListener('error',e=>{
 const img=e.target
 if(img.tagName!=='IMG'||!img.closest('.art'))return
 if(img.dataset.fallback){img.src=img.dataset.fallback;delete img.dataset.fallback}
 else img.remove()
},true)
function card(item){
 const g=entry(item)
 const label=[g.name,g.year,item.rank?'Полка '+item.rank:'Без оценки'].filter(Boolean).join(' · ')
 return `<button type="button" class="card" data-action="details" ${attr(g.id)} aria-label="${esc(label)}" title="${esc(label)}" draggable="false">${art(g)}<span class="caption">${esc(g.name)}</span><small>${esc(g.year||'—')}</small></button>`
}
// Preserve card elements and cover images when the user moves one game.
function drawBoard(){
 const current=board.items,levels=ranks(board)
 const shelves=$('.shelves')
 if(!shelves.children.length){
   shelves.innerHTML=levels.map((rank,i)=>`<div class="shelf drop" role="group" aria-label="Полка ${rank}" data-rank="${rank}" style="--tone:${tone(i,levels.length)}">
     <div class="rank" aria-hidden="true">${rank}</div><div class="lane"></div></div>`).join('')
 }
 const lanes=new Map($$('.shelf').map(el=>[el.dataset.rank,el.querySelector('.lane')]))
 if(!board.readonly)lanes.set(null,$('.tray'))
 const oldCards=new Map($$('#editor .card').map(el=>[el.dataset.id,el]))
 const cursors=new Map()
 for(const item of current){
   const lane=lanes.get(item.rank)
   if(!lane)continue
   const game=entry(item)
   let node=oldCards.get(item.id)
   const stamp=JSON.stringify([item.rank,game.name,game.year,game.local?null:game.art])
   if(!node||node.dataset.stamp!==stamp){
     const markup=document.createElement('template')
     markup.innerHTML=card(item)
     const next=markup.content.firstElementChild
     next.dataset.stamp=stamp
     if(node){
       const focused=document.activeElement===node
       node.replaceWith(next)
       if(focused)next.focus({preventScroll:true})
     }
     node=next
   }
   const i=cursors.get(item.rank)||0
   if(lane.children[i]!==node)lane.insertBefore(node,lane.children[i]||null)
   cursors.set(item.rank,i+1)
   oldCards.delete(item.id)
 }
 for(const node of oldCards.values())node.remove()
 if(!board.readonly){
   const n=cursors.get(null)||0
   const tray=lanes.get(null)
   if(n)tray.querySelector('.empty')?.remove()
   else if(!tray.children.length)tray.innerHTML=`<div class="empty">${icon('stack',27)}${current.length?'Все игры на полках':'Здесь появятся игры из поиска'}</div>`
   $('#unrated').textContent=n
   $('.inbox').classList.toggle('vacant',!n)
 }
 updateRows()
 showSync(board)
}
function updateRows(){
 const index=new Map(board.items.map(i=>[i.id,i]))
 for(const row of $$('.result')){
   const item=index.get(row.dataset.id)
   const marker=row.querySelector('.marker')
   const state=item?item.rank||'in':'out'
   if(!marker||row.dataset.state===state)continue
   row.dataset.state=state
   marker.innerHTML=item?item.rank?esc(item.rank):icon('check',16):icon('plus',18)
   const action=item?item.rank?'На полке '+item.rank:'В списке':'Добавить'
   const label=[action,row.querySelector('b').textContent,row.querySelector('small').textContent].filter(Boolean).join(' · ')
   row.title=label
   row.setAttribute('aria-label',label)
   row.classList.toggle('added',!!item)
   row.setAttribute('aria-disabled',String(Boolean(item)))
 }
}
function result(g){
 return `<button class="result" data-action="add" ${attr(g.id)}>${art(g)}<span class="meta"><b>${esc(g.name)}</b><small>${esc([g.year,platforms(g)].filter(Boolean).join(' · '))}</small></span><i class="marker"></i></button>`
}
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
function search(){
 clearTimeout(searchTimer)
 queryRequest?.abort()
 const token=++searchToken,q=$('#gameSearch').value.trim(),box=$('#results')
 const local=q?localSearch(q):catalog.slice(0,4)
 remainingResults=local.slice(16)
 const more=remainingResults.length?btn('moreResults','Показать ещё · '+remainingResults.length,'','text full'):''
 const live=q.length>1&&!offlineFile
 const nothing='Ничего не найдено. Проверь название или попробуй другой язык.'
 const hint=q?'Результаты':'Популярные игры'
 const status=$('#searchMessage')
 box.innerHTML=`<div class="hint">${hint}</div><div class="matches">${local.slice(0,16).map(result).join('')}${more}<div class="remoteState">${live?'Ищем в Steam и Microsoft Store…':!local.length?nothing:''}</div></div>`
 box.setAttribute('aria-busy',String(live))
 status.textContent=local.length?hint+' · '+count(local.length):live?'Идёт поиск':nothing
 updateRows()
 if(!live)return
 const controller=queryRequest=new AbortController()
 searchTimer=setTimeout(async()=>{
   const included=new Set(catalog.map(g=>norm(g.name)))
   const matches=[]
   let errors=0
   await Promise.all(['search','microsoft'].map(async provider=>{
    try{
     const found=await discover(q,provider,controller.signal)
     if(token!==searchToken)return
     const unique=found.filter(g=>{
       const name=norm(g.name)
       if(included.has(name)||byId.has(g.id))return false
       included.add(name);return true
     })
     matches.push(...unique)
     if(unique.length){
       $('.remoteState').insertAdjacentHTML('beforebegin',unique.map(result).join(''))
       updateRows()
     }
    }catch{errors++}
   }))
   if(token!==searchToken)return
   const total=local.length+matches.length
   const failure=errors===2?'Внешние каталоги недоступны.':'Один из каталогов недоступен.'
   $('.remoteState').innerHTML=errors?failure+' '+btn('search','Повторить','','inline'):!total?nothing:''
   box.setAttribute('aria-busy','false')
   status.textContent=total?hint+' · '+count(total):errors?failure:nothing
 },320)
}
function add(ids,source){
 const currentBoard=board
 const fresh=ids.filter(id=>!board.items.some(i=>i.id===id)).map(id=>byId.get(id)||remote.get(id)).filter(Boolean)
 if(!fresh.length)return
 const rect=source?.querySelector('.art')?.getBoundingClientRect()
 board.items.unshift(...fresh.map(({id,name,year,art})=>({id,rank:null,name,year:year||'',...(id.startsWith('x')?{art}:{} )})))
 persist(board);drawBoard()
 if(modal.open){
    $('#addedNote').textContent='Добавлено в «Без оценки» · '+count(fresh.length)
    refreshRelated()
 }else if(rect){
   $('.tray').scrollTop=0
   $('#searchMessage').textContent=fresh[0].name+' · Без оценки — '+count(board.items.filter(i=>!i.rank).length)
   fly(fresh[0],rect)
 }
 for(const g of fresh)if(!byId.has(g.id))enrich(g).then(game=>{
   const i=board?.items.find(i=>i.id===game.id)
   if(currentBoard===board&&i&&!board.readonly&&game.name){i.year=game.year;i.name=game.name;persist(board);drawBoard()}
 }).catch(()=>{})
}
function move(id,rank,before){
 const old=board.items.find(i=>i.id===id)
 if(!old||id===before)return
 old.rank=rank
 const others=board.items.filter(i=>i.id!==id)
 const index=others.findIndex(i=>i.id===before)
 others.splice(index<0?others.length:index,0,old)
 board.items=others
 persist(board);drawBoard()
}
function reorderIndex(items,id,delta){
 const item=items.find(i=>i.id===id)
 if(!item)return false
 const row=items.filter(i=>i.rank===item.rank)
 const neighbour=row[row.indexOf(item)+delta]
 if(!neighbour)return false
 const a=items.indexOf(item),b=items.indexOf(neighbour)
 ;[items[a],items[b]]=[items[b],items[a]]
 return true
}
function reorder(delta){
 if(!dialogGame||board.readonly||!reorderIndex(board.items,dialogGame.id,delta))return
 persist(board);drawBoard()
 const rank=board.items.find(i=>i.id===dialogGame.id).rank
 const peers=board.items.filter(i=>i.rank===rank)
 const pos=peers.findIndex(i=>i.id===dialogGame.id)+1
 refreshRating(delta<0?'[data-action=earlier]':'[data-action=later]')
 $('#addedNote').textContent=`Позиция ${pos} из ${peers.length}`
}
function rating(){
 const item=board.items.find(i=>i.id===dialogGame.id)
 if(!item||board.readonly)return ''
 const levels=ranks(board),peers=board.items.filter(i=>i.rank===item.rank)
 const position=peers.indexOf(item)
 const order=peers.length>1?`<div class="reorder" role="group" aria-label="Порядок игр">
   <span>Позиция ${position+1} из ${peers.length}</span>
   ${btn('earlier','Раньше','','glass',position?'':'disabled')}
   ${btn('later','Позже','','glass',position<peers.length-1?'':'disabled')}</div>`:''
 return `<div class="bar"><h3 id="rateLabel">Твоя оценка</h3>${item.rank?btn('clearRank','Снять оценку','','inline'):''}</div>
 <div class="rate" role="group" aria-labelledby="rateLabel">${levels.map((r,j)=>btn('rank',r,'',item.rank===r?'on':'',`data-rank="${r}" aria-pressed="${item.rank===r}" style="--tone:${tone(j,levels.length)}"`)).join('')}</div>${order}`
}
function refreshRating(selector){
 const el=$('#rating')
 el.innerHTML=rating()
 const focus=el.querySelector(selector+':not(:disabled)')||el.querySelector('.reorder button:not(:disabled)')||el.querySelector('[data-action=rank]')
 focus?.focus({preventScroll:true})
}
function series(g){
 return g.series?catalog.filter(v=>v.series===g.series&&v.id!==g.id).sort((a,b)=>a.year-b.year):[]
}
function related(g){
 if(board.readonly)return ''
 const similar=catalog.filter(i=>i.genre===g.genre&&i.id!==g.id&&(!g.series||g.series!==i.series)).slice(0,7)
 const family=series(g)
 return `<div class="related"><details><summary>Похожие игры ${icon('down')}</summary>${similar.length?similar.map(result).join(''):'Нет данных о похожих играх'}</details>
 <details><summary>Игры серии ${icon('down')}</summary><div id="seriesBody">${family.length?'':'Нет данных о других играх серии'}</div></details><div role="status" id="addedNote"></div></div>
 ${btn('remove','Убрать из тир-листа','trash','text subtle full')}`
}
function refreshRelated(){
 if(!dialogGame||!$('#seriesBody'))return
 const games=series(dialogGame)
 if(games.length){
   const has=g=>board.items.some(i=>i.id===g.id)
   const checked=new Set($$('.family :checked').map(i=>i.value))
   const position=$('.family')?.scrollTop||0
   const focused=$('#seriesBody').contains(document.activeElement)?document.activeElement:null
   $('#seriesBody').innerHTML=`<div class="family">${games.map(g=>`<div><label class="tick"><input type="checkbox" aria-label="Выбрать ${esc(g.name)} ${g.year}" value="${g.id}" ${has(g)?'disabled':checked.has(g.id)?'checked':''}></label>${result(g)}</div>`).join('')}</div>
   <div class="actions">${btn('selected','Добавить выбранные','','primary','disabled')}${btn('series','Добавить все','','glass',games.every(has)?'disabled':'')}</div>`
   $('.family').scrollTop=position
   refreshSelection()
   if(focused){
     const oldId=focused.dataset.id
     const next=oldId?$('#seriesBody').querySelector(`[data-id="${oldId}"]`):$('#seriesBody [data-action=series]:not(:disabled)')
     const target=next||$('#seriesBody').previousElementSibling
     target?.focus({preventScroll:true})
   }
 }
 updateRows()
}
modal.addEventListener('change',refreshSelection)
function refreshSelection(){
 const n=$$('.family :checked').length,button=$('[data-action=selected]')
 if(button){button.disabled=!n;button.textContent='Добавить выбранные'+(n?' ('+n+')':'')}
}
function gameText(g){
 const info=g.description||'Описание пока недоступно.'
 if(info.length<190)return `<p class="desc">${esc(info)}</p>`
 const visible=info.slice(0,170).replace(/\s+\S*$/,'')
 return `<p class="desc"><span id="synopsis">${esc(visible)}…</span> ${btn('synopsis','Подробнее','','inline','aria-controls="synopsis" aria-expanded="false"')}</p>`
}
function description(g){
 return `<div class="aboutGame">${art(g,true)}<div>
 <span class="tag">${esc(g.genre||'Игра')}${g.date||g.year?' · '+esc(g.date||g.year):''}</span>
 <p class="sub">${esc(platforms(g))}</p>${gameText(g)}
 <a class="mc" target="_blank" rel="noopener noreferrer" href="https://www.metacritic.com/search/${encodeURIComponent(g.name)}/">${g.score?`<b>${g.score}</b> Metascore · ПК (Steam)`:'Найти на Metacritic'}</a></div></div>`
}
function details(g){
 dialogGame=g
 popup('game',g.name,description(g)+`<div id="rating">${rating()}</div>`+related(g),true)
 refreshRelated()
 if(!byId.has(g.id)&&!g.enriched)enrich(g).then(next=>{
   if(modalState!=='game'||dialogGame!==g)return
   dialogGame=next
   $('#modalTitle').textContent=next.name
   $('.aboutGame').outerHTML=description(next)
   if(!board.readonly){
     const similar=catalog.filter(i=>i.genre===next.genre&&i.id!==next.id).slice(0,7)
     if(similar.length){
       const group=$('.related details')
       group.innerHTML=group.querySelector('summary').outerHTML+similar.map(result).join('')
       updateRows()
     }
   }
 }).catch(()=>{})
}
function setRank(rank){
 if(board.items.find(i=>i.id===dialogGame.id)?.rank===rank)return
 move(dialogGame.id,rank)
 refreshRating(rank?`[data-action=rank][data-rank="${rank}"]`:'[data-action=rank]')
 $('#addedNote').textContent=rank?'Игра на полке '+rank:'Игра возвращена в «Без оценки»'
 settle(dialogGame.id)
}
function codeBlock(b){
 return `<details class="secret"><summary>Код восстановления ${icon('down')}</summary><p class="sub">Сохрани код отдельно. Он даёт право редактировать и удалить этот список. Не отправляй его друзьям.</p><div class="field"><input aria-label="Код восстановления" readonly value="${b.id}.${b.key}">${circle('copy','copy','Скопировать код')}</div></details>`
}
function shareDialog(){
 popup('share','Поделиться тир-листом',`<p class="sub">Любой, у кого есть ссылка, увидит оценённые игры и последующие изменения. Игры без оценки останутся видны только тебе.</p>${btn('publish','Сохранить и получить ссылку','share','primary full')}`)
}
async function save(share){
 if(offlineFile)return toast(storeBoard(board)?'Сохранено в браузере':'Браузер не смог сохранить список. Скачай PNG.')
 const b=board,first=!b.version
 if(share&&!b.shared&&modalState!=='share')return shareDialog()
 const button=modal.open?modal.querySelector('[data-action=publish]'):$('[data-action='+(share?'share':'save')+']')
 const label=button?.innerHTML
 if(button){button.disabled=true;button.setAttribute('aria-busy','true');if(button.closest('dialog'))button.textContent='Сохраняем…'}
 try{
    await pushBoard(b,share)
    if(b!==board)return
    if(share){
      popup('link','Ссылка на тир-лист',`<p class="sub">Отправь ссылку друзьям. После твоих правок им достаточно обновить страницу.</p>
      <div class="field"><input readonly aria-label="Ссылка на тир-лист" value="${esc(boardLink(b))}">${btn('copy','Копировать','copy','primary')}</div>
      ${first?'<p class="sub">Для входа с другого устройства сохрани код ниже.</p>':''}${codeBlock(b)}`)
    }else if(first)popup('saved','Тир-лист сохранён',`<p class="sub">Список доступен в «Моих тир-листах». Для редактирования на другом устройстве сохрани код восстановления.</p>${codeBlock(b)}${btn('close','Готово','','primary full')}`)
    else toast('Изменения сохранены')
 }catch(e){
   if(b===board)popup('saveError','Не удалось сохранить',`<p class="sub">${esc(e.status?e.message:'Проверь соединение и повтори сохранение.')} ${b.diskError?'Не закрывай вкладку.':'Твои правки остались в браузере.'}</p>${btn(e.status===409?'conflict':share?'share':'save',e.status===409?'Выбрать версию':'Повторить','','primary full')}`)
 }finally{if(button){button.disabled=false;button.removeAttribute('aria-busy');button.innerHTML=label}}
}
function invalidField(selector,message){
 const input=$(selector)
 if(!input)return
 $('.error').textContent=message
 input.setAttribute('aria-invalid','true')
 input.focus()
}
modal.addEventListener('input',event=>{
 if(!event.target.matches('#code,#newTitle'))return
 event.target.removeAttribute('aria-invalid')
 $('.error').textContent=''
})
function recover(){
 popup('recover','Восстановить доступ',`<p class="sub" id="codeHint">Вставь код из настроек своего тир-листа. Не отправляй его другим людям.</p>
 <label for="code">Код восстановления</label><div class="field"><input id="code" type="password" aria-describedby="codeHint codeError" autocomplete="current-password"></div>
 <p class="error" role="alert" id="codeError"></p>${btn('restore','Открыть редактор','key','primary full')}`)
 $('#code').focus()
}
function manage(){
 popup('manage','Настройки тир-листа',`<p class="sub">${esc(board.title)} · ${board.shared?'Доступен по ссылке':'Личный'}</p>
 ${offlineFile?'<p class="sub">Список хранится только в этом браузере.</p>':board.version?codeBlock(board):'<p class="sub">Чтобы получить код восстановления, сохрани список на сервере.</p>'}
 ${btn('rename','Изменить название','pen','glass full')}${btn('delete','Удалить тир-лист','trash','text danger full',attr(board.id))}`)
}
function rename(){
 popup('rename','Название тир-листа',`<div class="field"><input id="newTitle" value="${esc(board.title)}" maxlength="72" aria-labelledby="modalTitle" aria-describedby="nameError"></div><p class="error" id="nameError" role="alert"></p>${btn('renamed','Готово','','primary full')}`)
 $('#newTitle').select()
}
function confirmDelete(id){
 const b=board?.id===id?board:read('board:'+id)
 popup('delete','Удалить тир-лист?',`<p class="sub">«${esc(b.title)}» и все оценки будут удалены. Ссылка перестанет работать. Отменить удаление нельзя.</p><p class="error" role="alert"></p><div class="actions">${btn('close','Отмена')}${btn('erase','Удалить','trash','danger glass',attr(id))}</div>`)
}
async function erase(id){
 const b=board?.id===id?board:read('board:'+id)
 if(syncs.has(id))await syncs.get(id).catch(()=>{})
 if(b.version)await boardAPI(b,'DELETE')
 b.deleted=true
 localStorage.removeItem('ts:board:'+id)
 if(board?.id===id)location.hash=''
 else{showLists();altButton()}
}
function start(){
 transient=emptyBoard(selected);persist(transient);openList(transient.id)
}
async function act(button){
 const {action:a,id,rank}=button.dataset
 if(board?.readonly&&['add','save','share','rename','manage','remove','rank','clearRank','publish','renamed'].includes(a))return
 switch(a){
   case 'close':return closeModal()
   case 'skip':return (home.hidden?editor:home).focus()
   case 'earlier':return reorder(-1)
   case 'later':return reorder(1)
   case 'collapse':return collapseSearch()
   case 'theme':return updateTheme(true)
   case 'start':return intro()
   case 'tutorial':return intro(true)
   case 'help':return popup('info','Как оценивать игры',`<p class="sub">Найди игру и нажми «+». Перетащи карточку из «Без оценки» на полку или нажми на неё, чтобы выбрать оценку. Для смены порядка внутри ряда открой игру и нажми «Раньше» или «Позже».</p>${btn('close','Понятно','','primary full')}`)
   case 'choose':return choose()
   case 'mode':
     selected=id
     for(const el of $$('.choice'))el.setAttribute('aria-pressed',el===button)
     $('[data-action=create]').disabled=false
     return
   case 'create':if(selected)start();return
   case 'lists':return showLists()
   case 'open':return openList(id)
   case 'add':return add([id],button)
   case 'search':return search()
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
   case 'remove':
     board.items=board.items.filter(i=>i.id!==dialogGame.id);persist(board);drawBoard();closeModal();return
   case 'rename':return rename()
   case 'renamed':
     if(!$('#newTitle').value.trim())return invalidField('#newTitle','Введи название тир-листа.')
     board.title=$('#newTitle').value.trim();persist(board)
     $('#boardTitle').textContent=board.title;$('.titleEdit').setAttribute('aria-label','Переименовать список «'+board.title+'»');document.title=board.title+' · TierStack';return closeModal()
   case 'manage':return manage()
   case 'delete':return confirmDelete(id)
   case 'erase':{
     button.disabled=true;button.textContent='Удаляем…'
     try{await erase(id)}finally{button.disabled=false;button.textContent='Удалить'}
     return
   }
   case 'save':if(modal.open)closeModal();return save(false)
   case 'share':case 'publish':return save(true)
   case 'retry':return route()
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
   case 'recover':return recover()
   case 'restore':{
     const code=$('#code').value.trim()
     if(!/^[a-zA-Z0-9_-]{14}\.[a-zA-Z0-9_-]{32}$/.test(code))return invalidField('#code','Вставь код целиком, включая точку между двумя частями.')
     const [i,k]=code.split('.')
     const label=button.innerHTML
     button.disabled=true;button.textContent='Проверяем код…'
     try{
       const restored=await loadBoard(i,k)
       if(!button.isConnected||!modal.open)return
       transient=restored
       return openList(i)
     }catch(err){
       if(button.isConnected&&modal.open)invalidField('#code',err.status===404||err.message==='Проверь код восстановления'?'Код не подходит. Проверь его или скопируй заново.':'Не удалось проверить код. Повтори попытку.')
     }finally{button.disabled=false;button.innerHTML=label}
     return
   }
   case 'conflict':return popup('conflict','Выбери версию',`<p class="sub">Список изменился на другом устройстве. Загрузить его с сервера и отменить местные правки?</p><div class="actions">${btn('close','Отмена')}${btn('refresh','Загрузить','','primary')}</div>`)
   case 'refresh':transient=await loadBoard(board.id,null,true);return route()
 }
}
document.addEventListener('click',event=>{
 const button=event.target.closest('button[data-action]')
 if(button&&!button.disabled&&button.getAttribute('aria-disabled')!=='true')act(button).catch(err=>{
   if(modal.open&&$('.error'))$('.error').textContent=err.status?err.message:'Не удалось выполнить действие. Проверь соединение и повтори попытку.'
   else toast(err.message)
 })
})
modal.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.matches('#newTitle,#code'))modal.querySelector('.primary').click()
})
window.addEventListener('hashchange',route)
window.addEventListener('online',()=>{if(board?.dirty&&board.version)pushBoard(board).catch(()=>{})})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&board?.dirty&&board.version)pushBoard(board).catch(()=>{})})
document.querySelectorAll('i[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon))
$('.my').setAttribute('aria-label','Мои тир-листы')
let seed=513
const prng=()=>((seed=seed*16807%2147483647)/2147483647)
$('.sky').innerHTML=Array.from({length:160},()=>`<b style="left:${prng()*100}%;top:${prng()*95}%;--s:${prng()*1.7+.55}px;opacity:${prng()*.66+.1}"></b>`).join('')
updateTheme();route()
