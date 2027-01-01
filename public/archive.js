'use strict'
// A ceremony is another view of the same records used in the game dialogs.
let archiveGames
function archiveGame(id){
 archiveGames??=new Map(catalog.map(game=>[game.id,game]))
 return archiveGames.get(id)
}
function awardYears(){
 return [...new Set(awardRecords.flatMap(record=>record[3].map(s=>s[0])))].sort((a,b)=>b-a)
}
function ceremony(year){
 const groups=new Map()
 for(const [name,releaseYear,id,seasons] of awardRecords){
   const season=seasons.find(s=>s[0]===year)
   if(!season)continue
   const [,wins,others]=season
   for(const category of wins.concat(others)){
     const [key,person]=category.split(':')
     if(!groups.has(key))groups.set(key,{key,label:awardCategories[key],nominees:[]})
     const group=groups.get(key)
     const entry={id,name,releaseYear,person,wins:wins.length,total:wins.length+others.length}
     if(wins.includes(category))group.winner=entry
     else group.nominees.push(entry)
   }
 }
 return Object.keys(awardCategories).filter(k=>groups.has(k)).map(k=>groups.get(k))
}
function awardMatch(item,q){
 const game=archiveGame(item.id)
 return [item.name,decimalTitle(item.name),item.person,game?.name,...(game?.alias||'').split(',')].some(s=>norm(s).includes(q))
}
function matchingGroups(groups,q){
 return groups.filter(g=>norm(g.label).includes(q)||participants(g).some(n=>awardMatch(n,q)))
}
function participants(group){
 return group.winner?[group.winner,...group.nominees]:group.nominees
}

// One card per title. Nominees without wins follow the winners.
function ceremonyGames(groups,q=''){
 const games=new Map()
 for(const group of groups){
   for(const entry of participants(group)){
     const won=entry===group.winner
     if(q&&!awardMatch(entry,q)&&!((won||!group.winner)&&norm(group.label).includes(q)))continue
     if(!games.has(entry.name))games.set(entry.name,entry)
   }
 }
 return [...games.values()].sort((a,b)=>b.wins-a.wins||b.total-a.total)
}
// Limit the discovery view to releases from that year. Search still spans the entire ceremony.
function archiveGamesForYear(groups,year,q=''){
 const games=ceremonyGames(groups,q)
 if(q)return games
 return games.filter(g=>g.releaseYear===year&&g.name!==groups[0].winner?.name&&igdbVotes[g.name]>0)
   .sort((a,b)=>igdbVotes[b.name]-igdbVotes[a.name]||b.total-a.total||b.wins-a.wins)
   .slice(0,18)
}
function awardPoster(item,eager=false){
 const local=archiveGame(item.id)
 const src=local?coverURL(local):item.id?directCover({...item,capsule:archiveCapsules[item.id]}):archiveCovers[item.name]||''
 const sources=offlineFile&&local?[src]:coverSources(local||item,src,local?.portrait||archivePortraits[item.name])
 const poster=archiveSteamPosters[item.name]
 if(poster)sources.unshift(steamArt(poster[0],poster[1]||'library_600x900.jpg'))
 const alternate=archiveOriginals[item.name]
 if(alternate)sources.unshift(alternate)
 return posterMarkup(item.name,offlineFile?sources:preferredCover(item.id||item.name,sources),eager,archiveFrames[item.name])
}
// Each band narrows towards the trough. Three periods cover the whole viewBox
// while the browser moves the path by exactly one period, with no reset seam.
function awardWave(period,lower){
 const quarter=period/4,half=period/2
 // Split alternating strands so small screens can show just one set.
 const paths=['','']
 for(let i=0;i<24;i++){
   const x=lower?-80+3*i:-2*i
   const crest=lower?98+4*i:42+5*i
   const depth=(lower?253+2*i:184+2*i)-crest
   const cycle=`c${quarter} 0 ${quarter} ${depth} ${half} ${depth}s${quarter} ${-depth} ${half} ${-depth}`
   paths[i%2]+=`M${x} ${crest}${cycle.repeat(3)}`
 }
 return `<g class="threadWave" style="--period:${period}px"><path d="${paths[0]}"/><path d="${paths[1]}"/></g>`
}
function awardRibbons(){
 return `<svg class="awardRibbons" viewBox="0 0 1200 320" preserveAspectRatio="none" aria-hidden="true">
   <defs>
     <linearGradient id="goldThread">
       <stop stop-color="currentColor" stop-opacity="0"/>
       <stop offset=".28" stop-color="currentColor" stop-opacity=".16"/>
       <stop offset=".49" stop-color="currentColor" stop-opacity=".7"/>
       <stop offset=".69" stop-color="currentColor" stop-opacity=".24"/>
       <stop offset=".88" stop-color="currentColor" stop-opacity=".75"/>
       <stop offset="1" stop-color="currentColor" stop-opacity=".4"/>
     </linearGradient>
     <linearGradient id="threadLight" x2="1" y2=".12" class="threadHighlight">
       <stop stop-color="currentColor" stop-opacity="0"/>
       <stop offset=".34" stop-color="currentColor" stop-opacity=".38"/>
       <stop offset=".52" stop-color="currentColor"/>
       <stop offset=".72" stop-color="currentColor" stop-opacity=".25"/>
       <stop offset="1" stop-color="currentColor" stop-opacity="0"/>
     </linearGradient>
     <mask id="threadMask" maskUnits="userSpaceOnUse" x="0" y="0" width="1200" height="320">
       <g class="threadSwell" fill="none" stroke="white" stroke-width="1">
         ${awardWave(900,false)}${awardWave(1100,true)}
       </g>
     </mask>
   </defs>
   <g mask="url(#threadMask)">
     <rect width="1200" height="320" fill="url(#goldThread)"/>
     <rect class="threadLight" width="580" height="320" x="-280" fill="url(#threadLight)"/>
   </g>
 </svg>`
}
function finalistStack({winner,nominees}){
 const peers=[...nominees].sort((a,b)=>Number(!!archiveGame(b.id))-Number(!!archiveGame(a.id))||Number(!!b.id)-Number(!!a.id))
 return `<div class="finalistStack">
   ${[peers[0],peers[1],winner||peers[2]].map(n=>awardPoster(n,true)).join('')}
 </div>`
}
function nomineeName(item){
 return item.person?`${esc(item.person)} <small>${esc(item.name)}</small>`:esc(item.name)
}
function awardSpotlight(group){
 const {winner}=group
 if(!winner)return `<section class="awardFeature" aria-labelledby="winnerTitle">
   ${awardRibbons()}
   <div class="awardScene" aria-hidden="true">${finalistStack(group)}</div>
   <div class="awardCopy">
     <div class="awardKicker">${icon('cup',40)}Игра года</div>
     <h2 id="winnerTitle">Номинанты</h2>
     <div class="awardActions"><button class="finalists" aria-haspopup="dialog">
       ${icon('stack',19)}<span>Смотреть всех</span>
     </button></div>
   </div>
 </section>`
 const wins=awardCount(winner.wins,true),total=awardCount(winner.total)
 return `<section class="awardFeature" aria-labelledby="winnerTitle">
   ${awardRibbons()}
   <div class="awardScene" aria-hidden="true">${finalistStack(group)}</div>
   <div class="awardCopy">
     <div class="awardKicker">${icon('cup',40)}Игра года</div>
     <h2 id="winnerTitle">${esc(winner.name)}</h2>
     <div class="awardActions">
       <button class="winnerStats" aria-haspopup="dialog" aria-label="Награды ${esc(winner.name)} · ${wins} · ${total}">
         <span class="winnerAction">${wins} <i aria-hidden="true"></i> ${total}
           <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
         </span>
       </button>
       <button class="finalists" aria-haspopup="dialog" aria-label="Все номинанты на игру года">
         <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="10" y="5" width="11" height="16" rx="2.5"/><path d="m6.5 18-3-12q-.5-2 1.5-2.5l8-2"/></svg>
         <span><span class="allNominees">Все </span>номинанты</span>
       </button>
     </div>
   </div>
 </section>`
}
// Pause the decorative layers while the banner is offscreen, including after a year change.
const awardVisibility=typeof IntersectionObserver==='function'&&new IntersectionObserver((entries,observer)=>{
 for(const {target,isIntersecting} of entries){
   if(target.isConnected)target.classList.toggle('offscreen',!isIntersecting)
   else observer.unobserve(target)
 }
})
function followWinner(feature){
 if(awardVisibility){
   awardVisibility.disconnect()
   awardVisibility.observe(feature)
 }
 const covers=feature.querySelector('.finalistStack')
 const mouse=matchMedia('(hover:hover) and (pointer:fine)')
 let frame=0
 feature.onpointermove=event=>{
   if(event.pointerType!=='mouse'||!mouse.matches||reduced.matches||frame)return
   frame=requestAnimationFrame(()=>{
     frame=0
     const box=feature.getBoundingClientRect()
     if(!box.width||!box.height)return
     covers.style.setProperty('--aim-x',((event.clientX-box.left)/box.width-.5).toFixed(3))
     covers.style.setProperty('--aim-y',((event.clientY-box.top)/box.height-.5).toFixed(3))
   })
 }
 feature.onpointerleave=feature.onpointercancel=()=>{
   cancelAnimationFrame(frame)
   frame=0
   covers.style.removeProperty('--aim-x')
   covers.style.removeProperty('--aim-y')
 }
}
function participantList(group,q='',selected){
 const row=item=>{
   const won=item===group.winner
   const match=selected===item||(q&&awardMatch(item,q))
   return `<li${match?' class="matched"':''}${selected===item?' aria-current="true"':''}>
     ${awardPoster(item)}
     <div>${won?`<b>${icon('trophy',16)}Победитель</b>`:''}<span>${nomineeName(item)}</span></div>
   </li>`
 }
 const title=group.winner?'Остальные номинанты':'Победитель ещё не объявлен'
 return `<div class="awardPeople">
   ${group.winner?`<ul class="winningEntry">${row(group.winner)}</ul>`:''}
   ${selected?`<h4>${title}</h4>`:`<h3>${title}</h3>`}
   <ul class="otherEntries">${group.nominees.map(row).join('')}</ul>
 </div>`
}
function awardHeader(heading,year,game){
 return `<header class="awardIdentity">
   ${game?awardPoster(game,true):icon('cup',46)}
   <div>
     <div class="awardEdition">The Game Awards · ${year}</div>
     ${heading}
     ${game?`<div class="awardTally">
       ${game.wins?`<span>${icon('trophy',16)}${awardCount(game.wins,true)}</span>`:''}
       <span>${icon('stack',16)}${awardCount(game.total)}</span>
     </div>`:''}
   </div>
 </header>`
}
function showCategory(group,year,q){
 popup('award',group.label,heading=>`
   ${awardHeader(heading,year)}
   <div class="awardScroll" tabindex="0" role="region" aria-label="Участники категории">${participantList(group,q)}</div>`)
}
function gameHonors(game,groups){
 const honors=[]
 for(const group of groups){
   for(const entry of participants(group)){
     if(entry.name===game.name)honors.push({entry,group,won:entry===group.winner})
   }
 }
 return honors.sort((a,b)=>Number(b.won)-Number(a.won))
}
function honorGroups(honors){
 return honors.map(({entry,group,won},index)=>{
   const start=!index||honors[index-1].won!==won
   const label=won?'Победы':index?'Другие номинации':'Номинации'
   const expanded=index===0&&honors.length<=2
   return `${start?`<h3 class="honorLabel${won?' victories':''}">${icon(won?'trophy':'stack',16)}${label}</h3>`:''}
     <details name="honor"${expanded?' open':''}>
       <summary>
         <span>${esc(group.label)}${entry.person?`<small>${esc(entry.person)}</small>`:''}</span>
         ${icon('down',18)}
       </summary>
       <div data-honor="${index}">${expanded?participantList(group,'',entry):''}</div>
     </details>`
 }).join('')
}
function showWinner(game,groups,year){
 const honors=gameHonors(game,groups)
 popup('award',game.name,heading=>`
   ${awardHeader(heading,year,game)}
   <div class="awardScroll awardHonors">${honorGroups(honors)}</div>`)
 const list=$('.awardHonors')
 list.addEventListener('toggle',event=>{
   const row=event.target
   if(!row.open)return
   // Keep one category open even on browsers without native details grouping.
   for(const other of list.querySelectorAll('details[open]'))if(other!==row)other.open=false
   const slot=row.querySelector('[data-honor]')
   if(!slot.childElementCount){
     const {entry,group}=honors[slot.dataset.honor]
     slot.innerHTML=participantList(group,'',entry)
   }
   // Reveal the expanded content inside the dialog without moving the page or the header.
   const viewport=getComputedStyle(list).overflowY==='visible'?list.parentElement:list
   const top=row.getBoundingClientRect().top-viewport.getBoundingClientRect().top
   const overflow=top+row.offsetHeight-viewport.clientHeight+10
   if(top<0)viewport.scrollTop+=top-6
   else if(overflow>0&&top>6)viewport.scrollBy({top:Math.min(top-6,overflow),behavior:reduced.matches?'instant':'smooth'})
 },true)
}
function archiveCard(item,byCategory,index,q){
 const pending=byCategory&&!item.winner
 const game=byCategory?item.winner||item.nominees[0]:item
 const label=byCategory?item.label:game.name
 const result=game.wins?awardCount(game.wins,true):awardCount(game.total)
 const subtitle=pending?'Номинанты · '+item.nominees.length:byCategory?nomineeName(game):result
 const match=byCategory&&q&&item.nominees.find(n=>awardMatch(n,q))
 return `<button class="awardCard" data-index="${index}" style="--order:${index%6}" aria-haspopup="dialog">
   ${awardPoster(game)}
   <span class="awardInfo">
     <strong>${esc(label)}</strong>
     <span class="awardResult${!byCategory&&!game.wins?' nominated':''}">
       ${icon(!pending&&(byCategory||game.wins)?'trophy':'stack',16)}
       <span>${byCategory&&!pending?'<span class="sr">Победитель — </span>':''}${subtitle}</span>
     </span>
     ${match?`<small>В номинации — ${esc(match.person||match.name)}</small>`:''}
   </span>
   ${byCategory?icon('next',17):''}
 </button>`
}
function yearPicker(years){
 return `<div class="yearRail">
   <button id="olderYears" class="yearStep" aria-label="Предыдущий год">${icon('prev',19)}</button>
   <button id="awardYear" aria-expanded="false" aria-controls="yearPanel"><span></span>${icon('down',16)}</button>
   <div id="yearPanel" role="group" aria-label="Год церемонии">
     ${years.map((year,i)=>`<button data-year="${year}">${i?'':icon('cup',20)+'<span>Последняя церемония</span>'}${year}</button>`).join('')}
   </div>
   <button id="newerYears" class="yearStep" aria-label="Следующий год">${icon('next',19)}</button>
 </div>`
}
function updateYearPicker(years,year){
 const trigger=$('#awardYear'),panel=$('#yearPanel'),older=$('#olderYears'),newer=$('#newerYears')
 const pos=years.indexOf(year),buttons=$$('#yearPanel button')
 const move=y=>{location.hash='/awards/'+y}
 trigger.querySelector('span').textContent=year
 trigger.setAttribute('aria-label','Год церемонии — '+year)
 buttons.forEach((b,i)=>b.setAttribute('aria-current',String(i===pos)))
 trigger.onclick=()=>{
   toggleFlyout(trigger,panel,buttons[pos])
   if(flyout?.panel===panel)panel.scrollTop=Math.max(0,buttons[pos].offsetTop-panel.clientHeight/2)
 }
 panel.onclick=event=>{
   const option=event.target.closest('[data-year]')
   if(!option)return
   closeFlyout(true)
   if(Number(option.dataset.year)!==year)move(option.dataset.year)
 }
 panel.onkeydown=event=>{
   const i=buttons.indexOf(event.target)
   if(i<0)return
   // The latest ceremony spans the first row, the archive has four columns.
   const next={ArrowLeft:i-1,ArrowRight:i+1,ArrowDown:i?i+4:1,ArrowUp:Math.max(0,i-4),Home:0,End:buttons.length-1}
   if(!Object.hasOwn(next,event.key))return
   event.preventDefault()
   buttons[next[event.key]]?.focus()
 }
 if((!pos&&document.activeElement===newer)||(pos===years.length-1&&document.activeElement===older))trigger.focus({preventScroll:true})
 older.disabled=pos===years.length-1
 newer.disabled=pos===0
 older.onclick=()=>move(years[pos+1])
 newer.onclick=()=>move(years[pos-1])
}
// Keep the previous cards only for their exit. The live grid, its ID and all
// controls are ready immediately, even when switching again during the fade.
function leaveAwardGrid(grid,byCategory){
 const stage=grid.parentElement
 const switching=!reduced.matches&&byCategory!==grid.classList.contains('categories')
 const height=switching?stage.getBoundingClientRect().height:0
 stage.querySelector('.awardGrid[inert]')?.remove()
 for(const animation of stage.getAnimations())animation.cancel()
 if(!height)return 0
 const outgoing=grid.cloneNode(false)
 outgoing.removeAttribute('id')
 outgoing.inert=true
 outgoing.append(...grid.children)
 stage.prepend(outgoing)
 const shift=byCategory?-16:16
 const fade=outgoing.animate([{opacity:1},{opacity:0,transform:`translateX(${shift}px)`}],{
   duration:165,easing:'ease-in-out',fill:'forwards'
 })
 fade.onfinish=()=>outgoing.remove()
 return height
}
function renderArchive(requested){
 const years=awardYears(),year=years.includes(requested)?requested:years[0]
 document.title='The Game Awards '+year+' · TierStack'
 if(!$('#awardArchive')){
   editor.innerHTML=`<div id="awardArchive">
     <div class="archiveHead">
       <h1>The Game Awards</h1>
       ${yearPicker(years)}
     </div>
     <div id="ceremony"></div>
     <div class="archiveBar">
       <div class="awardModes" role="group" aria-label="Показать">
         <button id="showGames" aria-controls="awardGrid" aria-pressed="true"></button>
         <button id="showCategories" aria-controls="awardGrid" aria-pressed="false">${icon('categories',18)}По категориям</button>
       </div>
       <label class="archiveSearch">${icon('search',19)}
         <input type="search" id="awardSearch" aria-label="Игра, актёр или категория за выбранный год" placeholder="Игра, актёр или категория" autocomplete="off" maxlength="100">
       </label>
     </div>
     <div class="awardStage"><div class="awardGrid" id="awardGrid"></div></div>
     <div class="sr" role="status" id="archiveStatus"></div>
     <button id="moreAwards" class="glass" aria-controls="awardGrid">Показать ещё ${icon('down',17)}</button>
     <p id="awardMethod"></p>
     <footer class="awardFoot"><a href="https://thegameawards.com/rewind" target="_blank" rel="noopener noreferrer">Официальный архив The Game Awards ${icon('external',15)}</a></footer>
   </div>`
 }
 updateYearPicker(years,year)
 const groups=ceremony(year),hero=groups[0]
 const input=$('#awardSearch'),grid=$('#awardGrid'),more=$('#moreAwards')
 const games=$('#showGames'),categories=$('#showCategories')
 const method=$('#awardMethod')
 const popular=archiveGamesForYear(groups,year)
 method.textContent=popular.length?'Релизы '+year+' года по числу оценок игроков на IGDB':'Все участники церемонии '+year+' года'
 $('#ceremony').innerHTML=awardSpotlight(hero)
 followWinner($('.awardFeature'))
 if(hero.winner)$('.winnerStats').onclick=()=>showWinner(hero.winner,groups,year)
 $('.finalists').onclick=()=>showCategory(hero,year)
 function filter(byCategory=categories.getAttribute('aria-pressed')==='true'){
   const q=norm(input.value)
   const height=leaveAwardGrid(grid,byCategory)
   games.setAttribute('aria-pressed',String(!byCategory))
   categories.setAttribute('aria-pressed',String(byCategory))
   games.innerHTML=q||!popular.length?icon('controller',19)+'По играм':icon('flame',19)+'Популярные'
   input.placeholder=byCategory?'Игра, актёр или категория':'Поиск по всем номинантам'
   method.hidden=byCategory||!!q
   const items=byCategory?matchingGroups(groups,q):q||!popular.length?ceremonyGames(groups,q):popular
   grid.classList.toggle('categories',byCategory)
   grid.classList.toggle('searching',!!q)
   grid.classList.toggle('switched',!!height)
   grid.replaceChildren()
   function append(){
     const first=grid.childElementCount
     const end=Math.min(first+6,items.length)
     grid.insertAdjacentHTML('beforeend',items.slice(first,end).map((item,i)=>archiveCard(item,byCategory,first+i,q)).join(''))
     more.hidden=end===items.length
     if(first){
       const card=grid.children[first]
       card.focus({preventScroll:true})
       card.scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'})
     }
     $('#archiveStatus').textContent=year+' · '+(byCategory?categories.textContent:games.textContent)+' · Показано '+end+' из '+items.length
   }
   append()
   more.onclick=append
   grid.onclick=event=>{
     const card=event.target.closest('.awardCard')
     if(!card)return
     const item=items[card.dataset.index]
     if(byCategory)showCategory(item,year,q)
     else showWinner(item,groups,year)
   }
   if(!items.length){
     grid.innerHTML=`<div class="noAwards"><p>За ${year} год совпадений нет</p><button class="glass">Сбросить поиск</button></div>`
     grid.querySelector('button').onclick=()=>{input.value='';filter();input.focus()}
   }
   if(height)animate(grid.parentElement,[
     {height:height+'px'},{height:grid.getBoundingClientRect().height+'px'}
   ],360,'cubic-bezier(.33,0,.2,1)')
 }
 input.oninput=()=>filter()
 games.onclick=()=>{if(grid.classList.contains('categories'))filter(false)}
 categories.onclick=()=>{if(!grid.classList.contains('categories'))filter(true)}
 filter()
}

// Archive-only art. Keep the Steam capsule paths here so this page can skip the full search index.
const archiveCapsules={
 "230410": "6b78d938c935aad3d5b0fc32df0b113d2d454fa6/library_capsule.jpg",
 "256290": "portrait.png",
 "257850": "9f773147298cb427046ee20c59c587d5565e8b57/library_600x900.jpg",
 "260230": "c2073595cd289af189428a1549dcd50ab7a7d0fa/library_capsule.jpg",
 "275850": "2012c0098b08cdff7665a6a808e218b1ab1c6399/library_capsule.jpg",
 "298110": "969e351930dfd526bfb5f52ce0e06ff7244c9f71/library_capsule.jpg",
 "359550": "5878a9291aaf2334e08424c6db8e9635d9fa05b4/library_capsule.jpg",
 "435150": "17d2c60b4165c5d84b375752ea44ca77141f5d9a/library_capsule.jpg",
 "552520": "17a8fde1e04966697669485d53f4c03d0afb7efd/library_capsule.jpg",
 "588430": "c5b77e14d43e61e57de2b3c4ac669a2a5b104ea7/library_capsule.jpg",
 "620980": "32cd3b46c3e819e59c06ba531eecd1c907f79e51/library_capsule.jpg",
 "686060": "ea77c084fe08e1654380778ef73f613185e7a6ca/library_600x900.jpg",
 "740130": "960b6585abd4d02af0ca81733e0859b25e918f4b/library_capsule.jpg",
 "801800": "2b7ed6a84485e94108c4cedd2388040858302242/library_600x900.jpg",
 "972660": "library_600x900_russian.jpg",
 "1004640": "988d2f00c81b45d6aab89e5a1737d0737165f905/library_600x900.jpg",
 "1215940": "744e274929b880897af4febe86366997c51842aa/library_capsule.jpg",
 "1244090": "2306cf262e41bcd626e119da04e59c86925c5b47/library_capsule.jpg",
 "1313140": "e2e2cf16f2bffc9f4cb22d952442d328f48e908d/library_capsule.jpg",
 "1364780": "68211efdd07a0e530070fe5a620cc8cab54cb17b/library_600x900.jpg",
 "1382070": "9bf630d0d007c477b0543547aa3f0e01a8d32951/library_capsule.jpg",
 "1384160": "62dee2877ec4c14948137c642bc591223900d79b/library_capsule.jpg",
 "1449110": "71710d0ac331340ac2b639d1221224c5c6944acb/library_600x900.jpg",
 "1458140": "bad8b3b75b9301b33807e02c13fa360f2c464e03/library_capsule.jpg",
 "1478500": "5ce4747b1a7c3f3431fefd16976ce4316ac3615e/library_capsule.jpg",
 "1538550": "c694b5ecf9a4f3b0b2708f7c7b24a295a3a928b8/library_600x900.jpg",
 "1601570": "d30e4e6a4f274b201a48011933460364e7a3b0a4/library_600x900.jpg",
 "1659040": "893b14fe999e64777ad2660cf88c52f1f403053f/library_capsule.jpg",
 "1677280": "0d79a6f951260ba7a76912145a4887899cbfe46e/library_capsule.jpg",
 "1808500": "e33d26c3175e3f590a0153fdcf0f4863f6c84288/library_600x900.jpg",
 "1875580": "74178eabb5a8d7c2150ea655af0ef4b8fa12c4db/library_600x900.jpg",
 "1904480": "ade63b00f9dd2b767dc1fd7c0df0cd17013c7eed/library_capsule.jpg",
 "1969370": "c63c47363a0624867ba5ffcea865b449911b5cad/library_600x900.jpg",
 "2062430": "b6cabe1940c55119820eee4ed2d0b604bd5b3af4/library_600x900.jpg",
 "2075800": "b31bf93081c683ceab8ec3c4e5be085acda444c9/library_capsule.jpg",
 "2288340": "a1fb5685d2c140309d5549af1ddc725a7114d889/library_capsule.jpg",
 "2333000": "d3ec5903e61ed810ba94c7c1c75bfbefbb9de010/library_capsule.jpg",
 "2353060": "9528e5227ba0d6cbf1c314fb66329e8ae3b37d14/library_capsule.jpg",
 "2361770": "513cf8ee31770c462947ada17bf6e7cbe0847e5f/library_capsule.jpg",
 "2362050": "3437665f2038de1269e6ed635a138fe299bcf9bb/library_600x900.jpg",
 "2424420": "3f1601d47f43025ebe5a57ff3b865c6fdf3f000b/library_capsule.jpg",
 "2457220": "daca2b22832ca67d1a675b02cdeca255eb318da2/library_600x900.jpg",
 "2482940": "ed39081e676cec35ededda962bf907aca4de04b4/library_capsule.jpg",
 "2483190": "711e39803402def82a90e1f31578c64744f952f3/library_capsule.jpg",
 "2486820": "84ae4990235bc6697a8505538abf10dc1756bab7/library_600x900.jpg",
 "2492040": "62dd65a4e88803ef3a720aa444767affcd7eadac/library_capsule.jpg",
 "2495100": "46195fc1a307e876ffe84a40129d3c9e49675dae/library_capsule.jpg",
 "2510710": "8d73f3d6700fd9a92d1f0573554429e7d96f38e3/library_600x900.jpg",
 "2524850": "822cc45bd73f35ba4012e55d1f0351232fe8cdb5/library_capsule.jpg",
 "2582320": "a392d647446fb58123fb1e1651c7fa7ab234e2ee/library_600x900.jpg",
 "2592160": "6754ae9d2f555ee1cf37f9d44021d34554d9991d/library_600x900.jpg",
 "2624870": "30bf25dcab56c81a003570c80c0dcfd286eff0e9/library_capsule.jpg",
 "2627260": "ee9b05a8120a3a4270461da133db1a10933346c9/library_600x900.jpg",
 "2769570": "2ec61bc4af6cbd99d7a25ad392e66f17bb6cb0fb/library_capsule.jpg",
 "2800080": "cf27ddcf5854c22b840668c9446bb199642deda4/library_600x900.jpg",
 "2807960": "5efba891507f611d94ef6685cc2af7cd0640f55d/library_capsule.jpg",
 "2842040": "1af87b1f9a2acb205ea5d4220cdae3228dfe0d83/library_600x900.jpg",
 "2852190": "a7879e082b00ccb27a0ef4ef4dbe10d755aefe96/library_capsule.jpg",
 "2909400": "771d94cceea4bf97bd8afeee5e09e31f15bd0196/library_600x900.jpg",
 "2958130": "317faa59ced4fff3eae44f72df7785b841340eb5/library_600x900.jpg",
 "3059520": "660d69e1717e93fcabc23f85100d123892ace85c/library_capsule.jpg",
 "3065800": "75b92a517816b2eb953b5e27e2bd0b8a0484ab6b/library_capsule.jpg",
 "3112260": "2e12da8653caeab100a44cf0dcf459a85f4c30c1/library_capsule.jpg",
 "3159330": "bdab6ed673aea5877d76e8c99c696ced92cf0d12/library_capsule.jpg",
 "3219030": "cc1d879275c41850ecd2e7296f314240e8cb768a/library_capsule.jpg",
 "3259780": "21d8a7c692803448c79426fc88910d8658a058a8/library_capsule.jpg",
 "3280350": "7d43f3df2fb732172fb27cf9ab35031fb1d6b4c8/library_capsule.jpg",
 "3405690": "3e62e7456809a5cf182104711ed7465762d3b5fb/library_capsule.jpg",
 "3454980": "2d6a1358d97213c46e04a96063a5ec84c5590e6f/library_600x900.jpg",
 "3513350": "7e9a8e28de4ee160563b127ad5aa794a81b5d408/library_capsule.jpg",
 "3564740": "2ca8b95c52577eae830c347ff9292369fc950d57/library_capsule.jpg",
 "3669870": "7d4b4f430dc4d07e6562eb445456f9615cb52f77/library_capsule.jpg",
 "3751950": "36a1644b03afce1a648ab90b232196609e827539/library_capsule.jpg",
 "3787240": "1afd2601e56e4714995a4f08743ac8e4fe39334b/library_capsule.jpg",
 "4078430": "16514821db6559e75c9067285fee5dd198492aee/library_capsule.jpg",
 "4080220": "81210d536b70c14e4cf9725f3f03d82bf64e5e25/library_capsule.jpg",
 "4162040": "bae92fe95e33651e06bf6fdaa877bcf44ac11918/library_capsule.jpg",
 "4225980": "a9d6db3134feed4bb6a2495bcd6b7ecf88d395ed/library_capsule.jpg",
 "4354570": "4ef64a06f35ba298f12ea3f64421756cd5dff9b6/library_capsule.jpg",
 "4435490": "c71bc2cb60e440d1a0d2435d0c06c4d4a4050edf/library_capsule.jpg",
 "4508340": "f468614e4e48af3f13437c874d4102631df8d4d0/library_capsule.jpg",
 "4732690": "82aaec80559546dd309e7a9c93ba1a659c71ad91/library_capsule.jpg",
 "4824610": "249c95eeaf9a26ffc90b6a55f3eda7fc72b1545c/library_capsule.jpg"
}
// Student projects with names reused by other games. Keep local artwork as a fallback.
const archiveOriginals={
 "From Light":"https://img.itch.zone/aW1hZ2UvMTQ0MTUyLzY2MDM3My5qcGc=/original/Zw4Sh4.jpg",
 "Meaning":igdbCover('kyhcm9rwe8muvclxdful')
}
const archiveFrames={
 "Dash Quasar":"quasar","Level Squared":"level","Meaning":"meaning",
 "LIFF":"liff","Combat 2018":"combat","jx3 HD":"jx3"
}
// Only artwork is matched here. Award IDs stay independent of store editions.
const archiveSteamPosters={
 "Among Us VR": [1849900, "f0a559a45cd6851e90bd0d246eedfa6e7e77bb55/library_capsule.jpg"],
 "Arizona Sunshine Remake": [2897700],
 "Block'hood": [416210],
 "Broken Age Act I": [232790],
 "Dragon Quest XI": [742120],
 "Dressmaker": [4019220, "6182ce74d95456b557ef361a78866173dc157b58/library_capsule.jpg"],
 "I Expect You to Die 2: The Spy and the Liar": [1499120, "3ebe3fb8b6f6338d94c1625f2f776449b163a6eb/library_capsule.jpg"],
 "If Found...": [1041920],
 "Job Simulator": [448280],
 "Kentucky Route Zero": [231200],
 "Meccha Chameleon": [4704690, "ac3c3c6d61e772101de5f95ac08b425e1b878ca8/library_capsule.jpg"],
 "Metro Awakening": [2669410, "db92f1c45a4056f3329617d697f28364eda57af1/library_capsule.jpg"],
 "Monument Valley 2": [1927740, "6b7b5f8bbb738d3a7af7b4c3474760119c033ce3/library_600x900.jpg"],
 "Never Alone": [295790],
 "New World": [1063730, "255c7dcb96af4a81a6b76404a4fc973e62d053c8/library_capsule.jpg"],
 "Ni no Kuni II: Revenant Kingdom": [589360],
 "Orwell": [491950],
 "Peak": [3527290, "480bd879ac737921bfa2529a6fea15961267ad21/library_600x900.jpg"],
 "Persona 5: The Phantom X": [3061570, "96007ac7a4ddb8e1ff70c9531431e84e25f72eab/library_capsule.jpg"],
 "Riders Republic": [2290180, "2d8b6957dd44011ce53faeaa60ccef5d37ff07e4/library_capsule.jpg"],
 "Samurai Shodown": [1342260],
 "Screamer": [2814990, "ebba0c804c254f584e311ea1f30e32652790c62b/library_capsule.jpg"],
 "Sonic Rumble": [2951690, "fa7be6ab3b4977d87058ee02c9f4ebfddbfe454f/library_capsule.jpg"],
 "Tchia": [1496590],
 "Tony Hawk's Pro Skater 1 + 2": [2395210],
 "Umamusume: Pretty Derby": [3224770, "3852b4c1eabeaa0e0e63a8d7ab3497c45fa80776/library_capsule.jpg"],
 "eFootball Pro Evolution Soccer 2020": [996470]
}
// Portraits from IGDB matched by title and edition. Keep the original art as backup.
const archivePortraits={
 "Cadence of Hyrule": "cob88s",
 "Fire Emblem Fates": "coccg3",
 "Pokémon Omega Ruby and Alpha Sapphire": "cocjde",
 "Synapse": "co6z2p",
 "The Legend of Zelda: Link's Awakening": "co1qve",
 "The Legend of Zelda: Ocarina of Time": "cocv5r",
 "Unicorn Overlord": "co7310",
 "Xenoblade Chronicles X": "coavor",
 "11-11: Memories Retold": "co28r9",
 "13 Sentinels: Aegis Rim": "co2uls",
 "1979 Revolution: Black Friday": "co2839",
 "2XKO": "coc7pp",
 "A Space for the Unbound": "co62kn",
 "AFK Journey": "co8fu9",
 "ARMS": "co1mxn",
 "Advance Wars 1+2: Re-Boot Camp": "cobblq",
 "Age of Wonders: Planetfall": "co1r6n",
 "Alien: Rogue Incursion": "co8a5b",
 "As Dusk Falls": "co4v2t",
 "Asgard's Wrath": "co980d",
 "Astral Chain": "cobd39",
 "Astro Bot Rescue Mission": "cocjqn",
 "Axiom Verge": "co1kml",
 "Batman: Arkham VR": "co22zo",
 "Bayonetta 3": "co4z2i",
 "Blood & Truth": "co1rh8",
 "Bravely Default": "co25nj",
 "Call of Duty: Black Ops 4": "co1wkf",
 "Call of Duty: Black Ops 6": "co8zis",
 "Call of Duty: Mobile": "co1vqe",
 "Call of Duty: Modern Warfare": "co1rsg",
 "Call of Duty: Modern Warfare II": "co4sbw",
 "Call of Duty: Warzone": "co20o8",
 "Chants of Sennaar": "co9mjo",
 "Cibele": "co1nsp",
 "Clash Royale": "cobb48",
 "Consume Me": "coajxj",
 "Crash Bandicoot 4: It's About Time": "co2hp4",
 "DNF Duel": "co4kpk",
 "Dead or Alive 6": "co1nzf",
 "Destiny": "co1rco",
 "Destiny: Rising": "coabtg",
 "Destiny: The Taken King": "co1z9q",
 "Diablo Immortal": "co2pwy",
 "Disney Illusion Island": "co6vch",
 "Downwell": "co284e",
 "Dragon Quest Builders": "cob9mq",
 "Dreams": "co84g8",
 "Dune: Spice Wars": "co4a96",
 "EA Sports FC 24": "co6qqa",
 "EA Sports FC 25": "coa755",
 "Elden Ring: Shadow of the Erdtree": "co7sly",
 "Endling: Extinction is Forever": "co6pmo",
 "Eve: Valkyrie": "co1htn",
 "Evil Genius 2: World Domination": "co2urs",
 "Evolve": "coa2ha",
 "F1 2019": "co1n7i",
 "F1 23": "co6g3a",
 "F1 24": "co845w",
 "FIFA 15": "co206w",
 "FIFA 17": "co206t",
 "FIFA 18": "co1uxd",
 "FIFA 19": "co206s",
 "FIFA 20": "co206p",
 "FIFA 23": "co4zw5",
 "Farpoint": "co237p",
 "Final Fantasy VII: Ever Crisis": "co6x3j",
 "Final Fantasy XIV: Dawntrail": "cobjbh",
 "Fire Emblem Echoes: Shadows of Valentia": "coba3w",
 "Fire Emblem Engage": "coc5d3",
 "Fire Emblem Heroes": "co1rc1",
 "Fire Emblem: Three Houses": "co1n8t",
 "Forefront": "co9j03",
 "Forza Horizon 2": "co2f5s",
 "Forza Horizon 3": "co2e25",
 "Forza Motorsport": "co6lzd",
 "Forza Motorsport 6": "co2q6p",
 "Forza Motorsport 7": "co24hd",
 "Gears Tactics": "co1uzk",
 "Gears of War 4": "co2y29",
 "Genshin Impact": "coa9dy",
 "God of Rock": "co54f2",
 "Golf Story": "co2q9e",
 "Granblue Fantasy Versus": "co2whi",
 "Granblue Fantasy Versus: Rising": "co6wn2",
 "Grand Theft Auto Online": "co4rq1",
 "Gumballs & Dungeons": "co9j3i",
 "Halo Wars 2": "co2807",
 "Hearthstone": "co1sh2",
 "Her Story": "co2gzl",
 "Hidden Folks": "co1h5i",
 "Hindsight": "co84si",
 "Hollowed": "co280f",
 "Honkai: Star Rail": "cod0ux",
 "Honor of Kings": "co69y0",
 "Humanity": "co66z7",
 "HyperDot": "co1wl6",
 "I Was a Teenage Exocolonist": "cob5iq",
 "Indika": "co85mc",
 "JERA": "co39px",
 "Jump Force": "co2qgv",
 "Kena: Bridge of Spirits": "co9hwy",
 "Kind Words": "co1q4r",
 "Kingdom Hearts III": "co1tpy",
 "Kirby and the Forgotten Land": "co3vlw",
 "Lara Croft Go": "co1xo1",
 "League of Legends: Wild Rift": "co1s08",
 "Legends of Runeterra": "cocsma",
 "Lego Dimensions": "co8ghf",
 "Lego Star Wars: The Force Awakens": "co1wnc",
 "Live a Live": "cob9qs",
 "Lone Echo": "co2olq",
 "Lone Echo II": "co3ofn",
 "Lorelei and the Laser Eyes": "co4x7e",
 "Luigi's Mansion 3": "co22a9",
 "MLB The Show 16": "co2qpp",
 "Mario Kart Live: Home Circuit": "co2fuw",
 "Mario Party Superstars": "cob9yl",
 "Mario Tennis Aces": "co1tfw",
 "Marvel Future Revolution": "co3dk9",
 "Marvel Snap": "co8l47",
 "Marvel vs. Capcom: Infinite": "co1wqa",
 "Marvel's Deadpool VR": "co9yq1",
 "Mega Man 11": "co1zyu",
 "Megabonk": "coagq6",
 "Melty Blood: Type Lumina": "co2w8y",
 "Metal: Hellsinger VR": "co8eb1",
 "Metroid Prime 4: Beyond": "cob9xh",
 "Metroid: Samus Returns": "co3j82",
 "Mobile Legends: Bang Bang": "co7lqm",
 "Monster Hunter 4 Ultimate": "co2gkk",
 "Monster Hunter Generations": "co3xrh",
 "Monster Hunter Now": "co6y5y",
 "Monster Hunter Outlanders": "coaust",
 "Monster Hunter Stories": "co5j9q",
 "Monster Hunter World: Iceborne": "co1pds",
 "Monument Valley": "coaeoe",
 "Moss": "co1i1j",
 "Moss: Book II": "co4hdf",
 "Mr. Shifty": "co209u",
 "MultiVersus": "co7yle",
 "NBA 2K19": "co3wfy",
 "NBA 2K21": "co2eck",
 "NBA 2K23": "co55zj",
 "NBA 2K25": "co8te0",
 "New Pokémon Snap": "co2oil",
 "Nickelodeon All-Star Brawl": "co4upo",
 "Nickelodeon All-Star Brawl 2": "co756t",
 "Nidhogg 2": "co1hub",
 "Nintendo Labo": "co2kdm",
 "Nioh": "co20xg",
 "No Longer Home": "co6l5y",
 "Old Man's Journey": "co22s9",
 "OlliOlli World": "co2xvs",
 "One-Punch Man: A Hero Nobody Knows": "co2dik",
 "Oxenfree": "co2hlq",
 "PUBG Mobile": "co1njn",
 "Pac-Man 256": "co1mw3",
 "Persona 4 Arena Ultimax": "co5k1y",
 "Pikmin 4": "coba9h",
 "Pokkén Tournament": "co1zj1",
 "Pokémon Café Mix": "co2aa9",
 "Pokémon Champions": "co9gu3",
 "Pokémon Go": "co9gmb",
 "Pokémon Legends: Arceus": "co3d03",
 "Pokémon Trading Card Game Pocket": "cobiw3",
 "Pokémon Unite": "co9avm",
 "Princess Peach: Showtime!": "cobaup",
 "Pro Evolution Soccer 2017": "co1mxt",
 "Pro Evolution Soccer 2018": "co1ug5",
 "Pro Evolution Soccer 2019": "co1ug4",
 "Raji: An Ancient Epic": "co1xhp",
 "Resident Evil 4 VR": "co3zab",
 "Return to Monkey Island": "co56kr",
 "Rez Infinite": "co7koc",
 "Rhythm Heaven Groove": "cobwkn",
 "Ring Fit Adventure": "cobcnq",
 "Rise of Incarnates": "co1rbl",
 "Rising Thunder": "co1w74",
 "Rocket League": "codzmk",
 "Röki": "co9913",
 "Sayonara Wild Hearts": "co2gx1",
 "Sea Hero Quest": "co257m",
 "Severed": "co2h32",
 "Sky: Children of the Light": "cocxvo",
 "Skylanders: Imaginators": "co21a3",
 "Skylanders: SuperChargers": "co21a1",
 "Skylanders: Trap Team": "co1ysd",
 "Sniper Elite VR": "co3dd5",
 "Sonic Superstars": "cobbw4",
 "Soulcalibur VI": "co1x6j",
 "Splatoon": "cob8ra",
 "Splatoon 2": "cob8r9",
 "Splatoon 3": "co59x3",
 "Street Fighter V Champion Edition": "co2041",
 "Street Fighter V: Arcade Edition": "co1yeo",
 "Sunset": "co6v5m",
 "Super Mario Maker 2": "co21vy",
 "Super Mario Party": "cobaa9",
 "Super Mario Party Jamboree": "cob9yk",
 "Super Mario Run": "co1te0",
 "Super Smash Bros. for Nintendo 3DS": "co1wvk",
 "Super Smash Bros. for Wii U": "co213x",
 "Superhot VR": "co7ybq",
 "Teenage Mutant Ninja Turtles: Empire City": "coat4i",
 "Tempest Rising": "co9pe5",
 "Tetris 99": "cock8f",
 "Tetris Effect": "co2kfy",
 "That Dragon, Cancer": "co1lls",
 "The King of Fighters XIV": "co1uf2",
 "The Legend of Zelda: Echoes of Wisdom": "co8d9b",
 "The Plucky Squire": "co6z44",
 "The Walking Dead: Saints & Sinners": "co1tgc",
 "The Witcher 3: Wild Hunt – Blood and Wine": "co2lgo",
 "Threes": "co2hvl",
 "Through the Darkest of Times": "co1xel",
 "Thumper": "co1z4e",
 "Titanfall": "co3wo1",
 "Tomodachi Life": "co6tg3",
 "Tooth and Tail": "co1rk6",
 "TopSpin 2K25": "co84fw",
 "Tower of Fantasy": "codpce",
 "Triangle Strategy": "co8wc0",
 "UFO 50": "co24v0",
 "Venba": "co6vn4",
 "Virtua Fighter 5: Ultimate Showdown": "co3186",
 "WWE 2K24": "co7nta",
 "Wargroove": "co4hgb",
 "WarioWare: Get It Together!": "coba9o",
 "What the Golf?": "co1rgr",
 "Xenoblade Chronicles 3": "co4ocq",
 "Yoshi and the Mysterious Book": "cobr0r",
 "Yoshi's Crafted World": "cobav7"
}
// Additional cover URLs from Steam, game articles and developer pages.
const archiveCovers={
 "Combat 2018": "https://assets.thegameawards.com/2026/07/d953ec26-combat2018-1920x1080-1.jpg",
 "jx3 HD": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/d7/JX_Online_3_cover.jpg/250px-JX_Online_3_cover.jpg",
 "Level Squared": "https://img.itch.zone/aW1hZ2UvMTk2NzA1LzkxOTU2OS5wbmc=/original/A9wPuB.png",
 "LIFF": "https://img.itch.zone/aW1hZ2UvMjY3MjQwLzEzNDk3NzkuanBn/original/rmeVom.jpg",
 "Dash Quasar": "https://img.itch.zone/aW1nLzE1NDI2MDIucG5n/original/%2F%2BDD1L.png",
 "Falling Sky": "posters/falling-sky.svg",
 "From Light": "posters/from-light.svg",
 "Meaning": "posters/meaning.svg",
 "RE: Charge": "posters/re-charge.svg",
 "11-11: Memories Retold": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a0/11-11_Memories_Retold_cover_art.jpg/250px-11-11_Memories_Retold_cover_art.jpg",
 "12 Minutes": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/d0/Twelve_minutes_cover.png/250px-Twelve_minutes_cover.png",
 "13 Sentinels: Aegis Rim": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3f/13_Sentinels_Aegis_Rim_cover_art.jpg/250px-13_Sentinels_Aegis_Rim_cover_art.jpg",
 "1979 Revolution: Black Friday": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/1979_Revolution_game_logo.png/250px-1979_Revolution_game_logo.png",
 "2XKO": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/2XKO_game_logo.svg/250px-2XKO_game_logo.svg.png",
 "A Memoir Blue": "https://upload.wikimedia.org/wikipedia/en/0/07/A_Memoir_Blue_Header.png",
 "A Space for the Unbound": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a8/A_Space_for_the_Unbound.jpg/250px-A_Space_for_the_Unbound.jpg",
 "Advance Wars 1+2: Re-Boot Camp": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/71/Advance_Wars_1-2_Re-Boot_Camp.jpg/250px-Advance_Wars_1-2_Re-Boot_Camp.jpg",
 "AFK Journey": "https://upload.wikimedia.org/wikipedia/en/9/99/AFK_Journey_app_icon.jpg",
 "After the Fall": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/751630/library_600x900.jpg",
 "Age of Wonders: Planetfall": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3d/Age_of_Wonders_Planetfall_cover_art.jpg/250px-Age_of_Wonders_Planetfall_cover_art.jpg",
 "Alien: Rogue Incursion": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/02/Alien_Rogue_Incursion_cover_art.png/250px-Alien_Rogue_Incursion_cover_art.png",
 "Among Us VR": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c7/Among_Us_VR.jpg/250px-Among_Us_VR.jpg",
 "Apex Legends Mobile": "https://upload.wikimedia.org/wikipedia/en/d/db/Apex_legends_cover.jpg",
 "Arizona Sunshine Remake": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/cb/Arizona_Sunshine.jpg/250px-Arizona_Sunshine.jpg",
 "Arken Age": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2274200/library_600x900.jpg",
 "ARMS": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/cc/Arms_%28video_game%29.jpg/250px-Arms_%28video_game%29.jpg",
 "As Dusk Falls": "https://upload.wikimedia.org/wikipedia/en/8/8e/As_Dusk_Falls_cover_art.jpg",
 "Asgard's Wrath": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/7e/Asgard%27s_Wrath_cover_art.jpg/250px-Asgard%27s_Wrath_cover_art.jpg",
 "Asgard's Wrath 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b4/Asgard%27s_Wrath_2_cover.jpg/250px-Asgard%27s_Wrath_2_cover.jpg",
 "Astral Chain": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/67/Astral_Chain.jpg/250px-Astral_Chain.jpg",
 "Astro Bot Rescue Mission": "https://upload.wikimedia.org/wikipedia/en/2/2c/Astro_Bot_Rescue_Mission_NA_Box_Art.jpg",
 "Axiom Verge": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a1/Axiom_Verge_Title.png/250px-Axiom_Verge_Title.png",
 "Batman: Arkham Shadow": "https://upload.wikimedia.org/wikipedia/en/a/a7/Batman_Arkham_Shadow_cover_art.png",
 "Batman: Arkham VR": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/22/Batman-Arkham-VR-Cover-Art.jpg/250px-Batman-Arkham-VR-Cover-Art.jpg",
 "Bayonetta 2": "https://upload.wikimedia.org/wikipedia/en/b/b1/Bayonetta_2_box_artwork.png",
 "Bayonetta 3": "https://upload.wikimedia.org/wikipedia/en/f/fe/Bayonetta_3_cover.webp",
 "BlazBlue: Cross Tag Battle": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/35/BlazBlue_Cross_Tag_Battle.png/250px-BlazBlue_Cross_Tag_Battle.png",
 "Block'hood": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0a/Block%27hood.jpeg/250px-Block%27hood.jpeg",
 "Blood & Truth": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/6c/Blood_and_Truth_cover_art.jpg/250px-Blood_and_Truth_cover_art.jpg",
 "Boyfriend Dungeon": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/10/Boyfriend_Dungeon.jpg/250px-Boyfriend_Dungeon.jpg",
 "Bravely Default": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/be/BDFF_Logo.jpg/250px-BDFF_Logo.jpg",
 "Broken Age Act I": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3f/Broken_Age_cover_art.jpg/250px-Broken_Age_cover_art.jpg",
 "Bury Me, My Love": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c4/Bury_Me%2C_My_Love_image.jpg/250px-Bury_Me%2C_My_Love_image.jpg",
 "Cadence of Hyrule": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b1/Cadence_of_Hyrule.jpg/250px-Cadence_of_Hyrule.jpg",
 "Call of Duty: Advanced Warfare": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3b/Advanced_Warfare.jpg/250px-Advanced_Warfare.jpg",
 "Call of Duty: Black Ops 4": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1c/Call_of_Duty_Black_Ops_4_official_box_art.jpg/250px-Call_of_Duty_Black_Ops_4_official_box_art.jpg",
 "Call of Duty: Black Ops 6": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c9/Call_of_Duty_Black_Ops_6_Key_Art.png/250px-Call_of_Duty_Black_Ops_6_Key_Art.png",
 "Call of Duty: Mobile": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/Call_of_Duty_Mobile_2023_logo.svg/250px-Call_of_Duty_Mobile_2023_logo.svg.png",
 "Call of Duty: Modern Warfare": "https://upload.wikimedia.org/wikipedia/en/1/1f/Call_of_Duty_Modern_Warfare_%282019%29_cover.jpg",
 "Call of Duty: Modern Warfare II": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4a/Call_of_Duty_Modern_Warfare_II_Key_Art.jpg/250px-Call_of_Duty_Modern_Warfare_II_Key_Art.jpg",
 "Call of Duty: Warzone": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/65/COD_Warzone_Cover_Art.jpg/250px-COD_Warzone_Cover_Art.jpg",
 "Chants of Sennaar": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/6b/Chants_of_Sennaar_cover.png/250px-Chants_of_Sennaar_cover.png",
 "Chicory: A Colorful Tale": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f0/Chicory_A_Colorful_Tale_cover_art.jpg/250px-Chicory_A_Colorful_Tale_cover_art.jpg",
 "Cibele": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/Cibele_video_game_logo.png/250px-Cibele_video_game_logo.png",
 "Citizen Sleeper": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/31/Citizen_Sleeper_cover_art.jpg/250px-Citizen_Sleeper_cover_art.jpg",
 "Clash Royale": "https://upload.wikimedia.org/wikipedia/en/b/b8/Clash_Royale_game_logo.png",
 "Closer the Distance": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1991300/library_600x900.jpg",
 "Cocoon": "https://upload.wikimedia.org/wikipedia/en/9/96/Cocoon_Cover_Art.png",
 "Consume Me": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/99/Consume_Me_steam_header.jpg/250px-Consume_Me_steam_header.jpg",
 "Counter-Strike: Global Offensive": "https://upload.wikimedia.org/wikipedia/en/6/6e/CSGOcoverMarch2020.jpg",
 "Crash Bandicoot 4: It's About Time": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/39/Crash_Bandicoot_4_Box_Art.jpeg/250px-Crash_Bandicoot_4_Box_Art.jpeg",
 "Crash Team Racing Nitro-Fueled": "https://upload.wikimedia.org/wikipedia/en/3/36/Crash_Team_Racing_Nitro-Fueled_cover_art.jpg",
 "Cyberpunk 2077: Phantom Liberty": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/de/Cyberpunk_2077_Phantom_Liberty_cover_art.jpg/250px-Cyberpunk_2077_Phantom_Liberty_cover_art.jpg",
 "Dead or Alive 6": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1d/Dead_or_Alive_6_decalless.jpg/250px-Dead_or_Alive_6_decalless.jpg",
 "Destiny": "https://upload.wikimedia.org/wikipedia/en/0/06/Destiny_XBO.jpg",
 "Destiny 2: Beyond Light": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/be/Destiny_2_Beyond_Light_cover.jpeg/250px-Destiny_2_Beyond_Light_cover.jpeg",
 "Destiny 2: Forsaken": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/ec/Destiny_2_Forsaken_cover.png/250px-Destiny_2_Forsaken_cover.png",
 "Destiny 2: The Final Shape": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c1/Destiny_2-_The_Final_Shape_cover_art.png/250px-Destiny_2-_The_Final_Shape_cover_art.png",
 "Destiny 2: The Witch Queen": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9c/Destiny_2_Witch_Queen_cover.jpg/250px-Destiny_2_Witch_Queen_cover.jpg",
 "Destiny: Rising": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/ee/Destiny_Rising_Artwork.png/250px-Destiny_Rising_Artwork.png",
 "Destiny: The Taken King": "https://upload.wikimedia.org/wikipedia/en/2/2c/Destiny_The_Taken_King_cover.png",
 "Diablo Immortal": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c0/Diablo_Immortal_App_Logo.png/250px-Diablo_Immortal_App_Logo.png",
 "Diablo IV": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1c/Diablo_IV_cover_art.png/250px-Diablo_IV_cover_art.png",
 "Diablo IV: Vessel of Hatred": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/18/Diablo_IV_Vessel_of_Hatred_key_art.png/250px-Diablo_IV_Vessel_of_Hatred_key_art.png",
 "Dirt 5": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2d/Dirt_5_cover_art.jpg/250px-Dirt_5_cover_art.jpg",
 "Disney Illusion Island": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b5/Disney_Illusion_Island_cover.jpg/250px-Disney_Illusion_Island_cover.jpg",
 "Disney Infinity 3.0": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/61/Disney_Infinity_3.0_%282015%29_cover.jpg/250px-Disney_Infinity_3.0_%282015%29_cover.jpg",
 "Disney Infinity: Marvel Super Heroes": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/63/Disney_Infinity_2.0_%282014%29_cover.jpg/250px-Disney_Infinity_2.0_%282014%29_cover.jpg",
 "DNF Duel": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/8d/DNF_Duel_cover_art.jpg/250px-DNF_Duel_cover_art.jpg",
 "Donkey Kong Bananza": "https://upload.wikimedia.org/wikipedia/en/0/01/Donkey_Kong_Bananza_updated_box_art.png",
 "Downwell": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/30/Downwell_logo.png/250px-Downwell_logo.png",
 "Dragon Quest Builders": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/cd/Dragon_quest_builders_art.jpg/250px-Dragon_quest_builders_art.jpg",
 "Dragon Quest XI": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4c/Dragon_Quest_XI_cover_art.jpg/250px-Dragon_Quest_XI_cover_art.jpg",
 "Dragon's Dogma 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c7/Dragon%27s_Dogma_2_cover_art.jpg/250px-Dragon%27s_Dogma_2_cover_art.jpg",
 "Dreams": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3f/Dreams_cover_art.jpg/250px-Dreams_cover_art.jpg",
 "Dressmaker": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a5/Dressmaker_steam_art.jpg/250px-Dressmaker_steam_art.jpg",
 "Dune: Spice Wars": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/ba/Dune_Spice_Wars_Cover_Art.jpg/250px-Dune_Spice_Wars_Cover_Art.jpg",
 "EA Sports FC 24": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b3/EA_FC24_Cover.jpg/250px-EA_FC24_Cover.jpg",
 "EA Sports FC 25": "https://upload.wikimedia.org/wikipedia/en/0/09/EA_FC_25_Cover.jpg",
 "eFootball Pro Evolution Soccer 2020": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2b/Pro_Evolution_Soccer_2020.jpg/250px-Pro_Evolution_Soccer_2020.jpg",
 "Elden Ring: Shadow of the Erdtree": "https://upload.wikimedia.org/wikipedia/en/d/de/Elden-Ring-Shadow-of-the-Erdtree-cover-art.jpg",
 "Endling: Extinction is Forever": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b1/Endling_cover_art.jpg/250px-Endling_cover_art.jpg",
 "Esoteric Ebb": "https://upload.wikimedia.org/wikipedia/en/d/d0/Esoteric_Ebb_artwork.jpg",
 "Eve: Valkyrie": "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1htn.jpg",
 "Ever Oasis": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c9/Ever_Oasis_NA_and_PAL_Cover_Artwork.png/250px-Ever_Oasis_NA_and_PAL_Cover_Artwork.png",
 "Evil Genius 2: World Domination": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bf/Evil_Genius_2_cover_art.jpg/250px-Evil_Genius_2_cover_art.jpg",
 "Evolve": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/11/Evolve_Box_Art.png/250px-Evolve_Box_Art.png",
 "F1 2019": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2c/F1_2019_cover_art.png/250px-F1_2019_cover_art.png",
 "F1 2020": "https://upload.wikimedia.org/wikipedia/en/8/84/F1_2020_Cover.jpg",
 "F1 2021": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/86/F1_2021_cover_art.jpg/250px-F1_2021_cover_art.jpg",
 "F1 22": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/be/F1_22_cover_art.jpg/250px-F1_22_cover_art.jpg",
 "F1 23": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/5b/F1_23_cover_art.jpg/250px-F1_23_cover_art.jpg",
 "F1 24": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/55/F1_24_cover_art.jpg/250px-F1_24_cover_art.jpg",
 "Fall Guys": "https://upload.wikimedia.org/wikipedia/en/9/90/Fall_Guys_Lick_of_Paint_2025_keyart.jpeg",
 "Fantasia: Music Evolved": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/45/Fantasia_Music_Evolved_artwork.jpeg/250px-Fantasia_Music_Evolved_artwork.jpeg",
 "Fantasian": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3c/Fantasian_Cover_Art.png/250px-Fantasian_Cover_Art.png",
 "Far Cry 6": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/35/Far_cry_6_cover.jpg/250px-Far_cry_6_cover.jpg",
 "Farpoint": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/ec/Farpoint_cover_art.png/250px-Farpoint_cover_art.png",
 "FIFA 15": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/23/FIFA_15_Cover_Art.jpg/250px-FIFA_15_Cover_Art.jpg",
 "FIFA 16": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/27/FIFA_16_cover.jpg/250px-FIFA_16_cover.jpg",
 "FIFA 17": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/08/FIFA_17_cover.jpeg/250px-FIFA_17_cover.jpeg",
 "FIFA 18": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/d4/FIFA18cover.png/250px-FIFA18cover.png",
 "FIFA 19": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/71/FIFA_19_cover.jpg/250px-FIFA_19_cover.jpg",
 "FIFA 20": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/21/FIFA_20_Standard_Edition_Cover.jpg/250px-FIFA_20_Standard_Edition_Cover.jpg",
 "FIFA 21": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bb/FIFA_21_Standard_Edition_Cover.jpg/250px-FIFA_21_Standard_Edition_Cover.jpg",
 "FIFA 23": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a6/FIFA_23_Cover.jpg/250px-FIFA_23_Cover.jpg",
 "Final Fantasy VII: Ever Crisis": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/46/Ever_Crisis_logo.png/250px-Ever_Crisis_logo.png",
 "Final Fantasy XIV: Dawntrail": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0d/Final_Fantasy_XIV_Dawntrail_box_cover.jpg/250px-Final_Fantasy_XIV_Dawntrail_box_cover.jpg",
 "Fire Emblem Echoes: Shadows of Valentia": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/98/Fire_Emblem_Echoes_cover.png/250px-Fire_Emblem_Echoes_cover.png",
 "Fire Emblem Engage": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f6/Fire_Emblem_Engage.jpg/250px-Fire_Emblem_Engage.jpg",
 "Fire Emblem Fates": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1c/Fire_Emblem_Fates_special_edition_cover_art.jpg/250px-Fire_Emblem_Fates_special_edition_cover_art.jpg",
 "Fire Emblem Heroes": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f6/Fire_Emblem_Heroes_logo.png/250px-Fire_Emblem_Heroes_logo.png",
 "Fire Emblem: Fortune's Weave": "https://upload.wikimedia.org/wikipedia/en/a/af/Fire_Emblem_Fortune%27s_Weave_cover.jpg",
 "Fire Emblem: Three Houses": "https://upload.wikimedia.org/wikipedia/en/1/16/Fire_Emblem_Three_Houses.jpg",
 "Firewall: Zero Hour": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9f/Firewall_Zero_Hour.jpg/250px-Firewall_Zero_Hour.jpg",
 "Forza Horizon 2": "https://upload.wikimedia.org/wikipedia/en/2/2e/Forza_Horizon_2_Cover_Art.png",
 "Forza Horizon 3": "https://upload.wikimedia.org/wikipedia/en/5/54/Forza_horizon_3_cover_art.jpg",
 "Forza Motorsport": "https://upload.wikimedia.org/wikipedia/en/7/7e/Forza_Motorsport_%282023%29_cover_art.png",
 "Forza Motorsport 6": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/44/Forza_Motorsport_6_Cover.jpg/250px-Forza_Motorsport_6_Cover.jpg",
 "Forza Motorsport 7": "https://upload.wikimedia.org/wikipedia/en/2/2f/Forza_7_art.jpg",
 "Gears of War 4": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/ff/Gears_of_War_4.jpg/250px-Gears_of_War_4.jpg",
 "Gears of War: E-Day": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9e/Gears_of_War_E-Day_cover_art.png/250px-Gears_of_War_E-Day_cover_art.png",
 "Gears Tactics": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/44/Gears_Tactics_Steam_promotional_artwork.jpg/250px-Gears_Tactics_Steam_promotional_artwork.jpg",
 "Genshin Impact": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/5d/Genshin_Impact_logo.svg/250px-Genshin_Impact_logo.svg.png",
 "Ghost Town": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2496180/library_600x900.jpg",
 "Ghostrunner 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/40/Ghostrunner_2_cover_art.jpg/250px-Ghostrunner_2_cover_art.jpg",
 "God of Rock": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/51/God_of_Rock_cover.png/250px-God_of_Rock_cover.png",
 "Golf Story": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/70/Golf_Story.jpg/250px-Golf_Story.jpg",
 "Goodbye Volcano High": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/82/Goodbye_Volcano_High.png/250px-Goodbye_Volcano_High.png",
 "Granblue Fantasy Versus": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/23/Granblue_Fantasy_Versus.png/250px-Granblue_Fantasy_Versus.png",
 "Granblue Fantasy Versus: Rising": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bf/Granblue_Fantasy_Versus_Rising.png/250px-Granblue_Fantasy_Versus_Rising.png",
 "Grand Theft Auto Online": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/ab/Grand_Theft_Auto_Online.jpg/250px-Grand_Theft_Auto_Online.jpg",
 "Guilty Gear Xrd –SIGN–": "https://upload.wikimedia.org/wikipedia/en/d/d8/Guilty_Gear_Xrd_-SIGN-_Cover.png",
 "Halo Wars 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f6/Hw2_coverart.png/250px-Hw2_coverart.png",
 "Hearthstone": "https://upload.wikimedia.org/wikipedia/en/f/f2/Hearthstone_2016_logo.png",
 "Her Story": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fa/Her_Story_store_art.jpg/250px-Her_Story_store_art.jpg",
 "Hidden Folks": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/fc/Hidden_Folks_cover.jpg/250px-Hidden_Folks_cover.jpg",
 "Hindsight": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f1/Hindsight_%28video_game%29_cover.jpg/250px-Hindsight_%28video_game%29_cover.jpg",
 "Hitman": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/84/Hitman_2015.jpg/250px-Hitman_2015.jpg",
 "Honkai: Star Rail": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/8e/Honkai_Star_Rail_logo.svg/250px-Honkai_Star_Rail_logo.svg.png",
 "Honor of Kings": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/7d/Honor_of_Kings_logo.png/250px-Honor_of_Kings_logo.png",
 "Horizon Call of the Mountain": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a5/Horizon_Call_of_the_Mountain_cover_art.jpg/250px-Horizon_Call_of_the_Mountain_cover_art.jpg",
 "Hot Wheels Unleashed": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/91/Hot_Wheels_Unleashed_cover_art.jpeg/250px-Hot_Wheels_Unleashed_cover_art.jpeg",
 "Hot Wheels Unleashed 2: Turbocharged": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/18/Hot_Wheels_Unleashed_2_Turbocharged_cover_art.jpg/250px-Hot_Wheels_Unleashed_2_Turbocharged_cover_art.jpg",
 "Humanity": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b2/Humanity_cover_art.png/250px-Humanity_cover_art.png",
 "HyperDot": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c5/HyperDot_Cover_Image.jpeg/250px-HyperDot_Cover_Image.jpeg",
 "I Expect You to Die 2: The Spy and the Liar": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/d6/I_Expect_You_to_Die_2_cover.jpg/250px-I_Expect_You_to_Die_2_cover.jpg",
 "I Was a Teenage Exocolonist": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0c/I_Was_a_Teenage_Exocolonist_cover_art.png/250px-I_Was_a_Teenage_Exocolonist_cover_art.png",
 "If Found...": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1b/Cover_of_If_Found...jpg/250px-Cover_of_If_Found...jpg",
 "Immortality": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/d4/Immortality_%28video_game%29_cover_art.jpg/250px-Immortality_%28video_game%29_cover_art.jpg",
 "Impulsion": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/811270/library_600x900.jpg",
 "Indika": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/df/Indika_game_cover.jpg/250px-Indika_game_cover.jpg",
 "Into the Radius 2": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2307350/library_600x900.jpg",
 "Job Simulator": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4d/Jobsim_capsule_big_full.png/250px-Jobsim_capsule_big_full.png",
 "Jump Force": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0c/Jumpforcegame.jpg/250px-Jumpforcegame.jpg",
 "Kena: Bridge of Spirits": "https://upload.wikimedia.org/wikipedia/en/6/65/Kena_Bridge_of_Spirits_key_art.jpg",
 "Kentucky Route Zero": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/67/Kentucky_Route_Zero_title.png/250px-Kentucky_Route_Zero_title.png",
 "Killer Instinct Season Three": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/92/Killer_Instinct_retail_cover_art.jpg/250px-Killer_Instinct_retail_cover_art.jpg",
 "Killer Instinct: Season Two": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/92/Killer_Instinct_retail_cover_art.jpg/250px-Killer_Instinct_retail_cover_art.jpg",
 "Kind Words": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1e/Kind_Words_%28video_game%29_-_Steam_header.jpg/250px-Kind_Words_%28video_game%29_-_Steam_header.jpg",
 "Kingdom Hearts III": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/5c/Kingdom_Hearts_III_box_art.jpg/250px-Kingdom_Hearts_III_box_art.jpg",
 "Kirby and the Forgotten Land": "https://upload.wikimedia.org/wikipedia/en/e/e7/Kirby_and_The_Forgotten_Land_Icon.jpg",
 "Knockout City": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1f/Knockout_City_cover_art.png/250px-Knockout_City_cover_art.png",
 "Lara Croft Go": "https://upload.wikimedia.org/wikipedia/en/9/90/Lara_croft_go_logo.png",
 "League of Legends: Wild Rift": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/League_of_Legends_Wild_Rift_logo.svg/250px-League_of_Legends_Wild_Rift_logo.svg.png",
 "Legends of Runeterra": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b0/Legends_of_Runeterra_logo.png/250px-Legends_of_Runeterra_logo.png",
 "Lego Batman: Legacy of the Dark Knight": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/83/Lego_Batman_Legacy_of_the_Dark_Knight_cover_art.jpg/250px-Lego_Batman_Legacy_of_the_Dark_Knight_cover_art.jpg",
 "Lego Dimensions": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/ff/Lego_Dimensions_PS4_Box_Cover.jpg/250px-Lego_Dimensions_PS4_Box_Cover.jpg",
 "Lego Star Wars: The Force Awakens": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/df/LegoStarWarsTheForceAwakens.jpg/250px-LegoStarWarsTheForceAwakens.jpg",
 "Life Is Strange: Double Exposure": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0a/Life_Is_Strange_Double_Exposure.jpg/250px-Life_Is_Strange_Double_Exposure.jpg",
 "Like a Dragon: Infinite Wealth": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0f/Like_a_Dragon_Infinite_Wealth_Cover_Art.jpg/250px-Like_a_Dragon_Infinite_Wealth_Cover_Art.jpg",
 "lily's world XD": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1e/Lily%27s_World_XD_cover_art.webp/250px-Lily%27s_World_XD_cover_art.webp",
 "Live a Live": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b8/LiveALiveBoxArt.jpg/250px-LiveALiveBoxArt.jpg",
 "Lone Echo": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/ef/Lone_Echo_game.png/250px-Lone_Echo_game.png",
 "Lone Echo II": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e3/Lone_Echo_II_Game.jpg/250px-Lone_Echo_II_Game.jpg",
 "Lorelei and the Laser Eyes": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/74/Lorelei_and_the_Laser_Eyes_cover_art.jpg/250px-Lorelei_and_the_Laser_Eyes_cover_art.jpg",
 "Luigi's Mansion 3": "https://upload.wikimedia.org/wikipedia/en/3/38/Luigi%27s_Mansion_3.jpg",
 "Mario + Rabbids Kingdom Battle": "https://upload.wikimedia.org/wikipedia/en/f/f5/Mario_%2B_Rabbids_Kingdom_Battle.jpg",
 "Mario + Rabbids Sparks of Hope": "https://upload.wikimedia.org/wikipedia/en/6/66/Mario_%2B_Rabbids_Sparks_of_Hope_cover_art.jpg",
 "Mario Kart 8 Deluxe": "https://upload.wikimedia.org/wikipedia/en/b/b5/MarioKart8Boxart.jpg",
 "Mario Kart Live: Home Circuit": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f5/Mario_Kart_Live_Home_Circuit.jpeg/250px-Mario_Kart_Live_Home_Circuit.jpeg",
 "Mario Kart World": "https://upload.wikimedia.org/wikipedia/en/6/65/Mario_Kart_World_Cover_Artwork.png",
 "Mario Party Superstars": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1a/Mario_Party_Superstars_cover_art.jpg/250px-Mario_Party_Superstars_cover_art.jpg",
 "Mario Tennis Aces": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/13/Mario_Tennis_Aces.jpg/250px-Mario_Tennis_Aces.jpg",
 "Marvel Future Revolution": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/37/Marvel_Future_Revolution_logo.jpg/250px-Marvel_Future_Revolution_logo.jpg",
 "Marvel Snap": "https://upload.wikimedia.org/wikipedia/en/3/3b/Marvel_Snap.png",
 "Marvel vs. Capcom Fighting Collection: Arcade Classics": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/68/Marvel_vs_Capcom_Fighting_Collection_Arcade_Classics_cover.jpg/250px-Marvel_vs_Capcom_Fighting_Collection_Arcade_Classics_cover.jpg",
 "Marvel vs. Capcom: Infinite": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/62/MvCI_Cover.png/250px-MvCI_Cover.png",
 "Marvel's Deadpool VR": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f3/Deadpool_VR_cover_art.jpg/250px-Deadpool_VR_cover_art.jpg",
 "Marvel's Iron Man VR": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f0/Iron_Man_VR_cover_art.jpg/250px-Iron_Man_VR_cover_art.jpg",
 "Meccha Chameleon": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/8f/Meccha_Chameleon_Steam_Header.jpg/250px-Meccha_Chameleon_Steam_Header.jpg",
 "Mega Man 11": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/90/MM11JPNPS4.jpg/250px-MM11JPNPS4.jpg",
 "Megabonk": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/d5/Megabonk_cover_art.jpg/250px-Megabonk_cover_art.jpg",
 "Melty Blood: Type Lumina": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/fd/Melty_Blood_Type_Lumina_package_art.jpg/250px-Melty_Blood_Type_Lumina_package_art.jpg",
 "Metal: Hellsinger VR": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4b/Metal_Hellsinger_cover_art.jpg/250px-Metal_Hellsinger_cover_art.jpg",
 "Metro Awakening": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c2/Metro_Awakening_cover_art.jpg/250px-Metro_Awakening_cover_art.jpg",
 "Metroid Dread": "https://upload.wikimedia.org/wikipedia/en/f/f7/Metroid_Dread_Banner.png",
 "Metroid Prime 4: Beyond": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/48/Metroid_Prime_4_Beyond_cover_art.png/250px-Metroid_Prime_4_Beyond_cover_art.png",
 "Metroid: Samus Returns": "https://upload.wikimedia.org/wikipedia/en/1/16/Metroid_Samus_Returns.jpg",
 "MLB The Show 16": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b8/MLBTheShow16.jpg/250px-MLBTheShow16.jpg",
 "Mobile Legends: Bang Bang": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a0/Mobile_Legends_Bang_Bang_2025_logo.png/250px-Mobile_Legends_Bang_Bang_2025_logo.png",
 "Monster Hunter 4 Ultimate": "https://upload.wikimedia.org/wikipedia/en/3/39/Monster-Hunter_4Boxart.png",
 "Monster Hunter Generations": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/23/Monster_hunter_generations_cover_art.jpg/250px-Monster_hunter_generations_cover_art.jpg",
 "Monster Hunter Now": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a7/Monster_Hunter_Now_logo.png/250px-Monster_Hunter_Now_logo.png",
 "Monster Hunter Outlanders": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/79/Logo_Monster_Hunter_Outlanders.png/250px-Logo_Monster_Hunter_Outlanders.png",
 "Monster Hunter Stories": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c5/Monster_hunter_stories_cover_art.jpg/250px-Monster_hunter_stories_cover_art.jpg",
 "Monster Hunter World: Iceborne": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/be/Monster_Hunter_World_Iceborne_cover_art.png/250px-Monster_Hunter_World_Iceborne_cover_art.png",
 "Monument Valley": "https://upload.wikimedia.org/wikipedia/en/1/1a/Monument_Valley_icon_unrounded.jpg",
 "Monument Valley 2": "https://upload.wikimedia.org/wikipedia/en/3/34/Monument_valley_2_icon.jpg",
 "Mortal Kombat 11: Ultimate Edition": "https://upload.wikimedia.org/wikipedia/en/7/7e/Mortal_Kombat_11_cover_art.png",
 "Mortal Shell": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c3/Mortal_Shell_cover_art.jpg/250px-Mortal_Shell_cover_art.jpg",
 "Moss": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/91/Moss_%28video_game%29.png/250px-Moss_%28video_game%29.png",
 "Moss: Book II": "https://upload.wikimedia.org/wikipedia/en/6/66/Moss_Book_II_Cover_Art.jpg",
 "Mouse: P.I. for Hire": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/44/Mouse_P.I._for_Hire_Video_Game_Banner.jpg/250px-Mouse_P.I._for_Hire_Video_Game_Banner.jpg",
 "Mr. Shifty": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/29/Mr._Shifty_game.jpg/250px-Mr._Shifty_game.jpg",
 "MultiVersus": "https://upload.wikimedia.org/wikipedia/en/1/1d/MultiVersus_Cover_Art.png",
 "NBA 2K15": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f9/NBA_2K15_cover_art.jpg/250px-NBA_2K15_cover_art.jpg",
 "NBA 2K16": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e0/NBA_2K16_cover_art.jpg/250px-NBA_2K16_cover_art.jpg",
 "NBA 2K17": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a0/NBA_2K17_cover_art.jpg/250px-NBA_2K17_cover_art.jpg",
 "NBA 2K18": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/82/NBA_2K18_cover_art.jpg/250px-NBA_2K18_cover_art.jpg",
 "NBA 2K19": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/ac/NBA_2K19_cover_art.jpg/250px-NBA_2K19_cover_art.jpg",
 "NBA 2K21": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a2/NBA_2K21_-_Damian_Lilliard_cover_art.jpg/250px-NBA_2K21_-_Damian_Lilliard_cover_art.jpg",
 "NBA 2K23": "https://upload.wikimedia.org/wikipedia/en/d/d7/NBA_2K23_cover_art.jpg",
 "NBA 2K25": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2f/NBA_2K25_cover_art.jpg/250px-NBA_2K25_cover_art.jpg",
 "Neva": "https://upload.wikimedia.org/wikipedia/en/7/72/Neva_cover_art.jpg",
 "Never Alone": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/8a/Never_Alone_Box_Art%2C_Box_art_1080x1080.png/250px-Never_Alone_Box_Art%2C_Box_art_1080x1080.png",
 "New Pokémon Snap": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f1/Newpokemonsnap.png/250px-Newpokemonsnap.png",
 "New World": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bb/New_World_Cover_art.jpg/250px-New_World_Cover_art.jpg",
 "Ni no Kuni II: Revenant Kingdom": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/27/Ni_no_Kuni_II_Revenant_Kingdom_cover_art.jpg/250px-Ni_no_Kuni_II_Revenant_Kingdom_cover_art.jpg",
 "Nickelodeon All-Star Brawl": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/45/Nickelodeon_All-Star_Brawl_Nintendo_Switch_Cover.jpeg/250px-Nickelodeon_All-Star_Brawl_Nintendo_Switch_Cover.jpeg",
 "Nickelodeon All-Star Brawl 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2a/Nickelodeon_All-Star_Brawl_2_cover.jpg/250px-Nickelodeon_All-Star_Brawl_2_cover.jpg",
 "Nidhogg 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bd/Nidhogg_2_cover_art.png/250px-Nidhogg_2_cover_art.png",
 "Nintendo Switch Sports": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/29/Nintendo_Switch_Sports_cover_art.jpg/250px-Nintendo_Switch_Sports_cover_art.jpg",
 "Nintendo Switch Sports Resort": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3e/Nintendo_Switch_Sports_Resort_cover_art.png/250px-Nintendo_Switch_Sports_Resort_cover_art.png",
 "Nioh": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/fd/Nioh_cover_art.jpg/250px-Nioh_cover_art.jpg",
 "No Longer Home": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c0/No_Longer_Home_cover.jpg/250px-No_Longer_Home_cover.jpg",
 "Norco": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/cf/Norco_Steam_artwork.jpg/250px-Norco_Steam_artwork.jpg",
 "Old Man's Journey": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/01/Old_Man%27s_Journey_video_game_logo_2017.png/250px-Old_Man%27s_Journey_video_game_logo_2017.png",
 "OlliOlli World": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/49/Olli_Olli_World_Cover_Art.jpg/250px-Olli_Olli_World_Cover_Art.jpg",
 "One-Punch Man: A Hero Nobody Knows": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/91/One-Punch_Man_game.jpg/250px-One-Punch_Man_game.jpg",
 "Orbitals": "https://upload.wikimedia.org/wikipedia/en/1/1b/Orbitals_cover_art.jpg",
 "Orwell": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ec/Orwell_video_game_header_B_capsule.png/250px-Orwell_video_game_header_B_capsule.png",
 "Overwatch": "https://upload.wikimedia.org/wikipedia/en/5/51/Overwatch_cover_art.jpg",
 "Overwatch 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/89/Overwatch_2_Steam_artwork.jpg/250px-Overwatch_2_Steam_artwork.jpg",
 "Oxenfree": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/388880/library_600x900.jpg",
 "Pac-Man 256": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e3/PAC-MAN_256_key_art.png/250px-PAC-MAN_256_key_art.png",
 "Paper Mario: The Origami King": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/59/Paper_Mario_The_Origami_King.jpg/250px-Paper_Mario_The_Origami_King.jpg",
 "Peak": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0f/PEAK_cover_image.jpg/250px-PEAK_cover_image.jpg",
 "Persona 4 Arena Ultimax": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/84/Persona_4_Arena_Ultimax.png/250px-Persona_4_Arena_Ultimax.png",
 "Persona 5": "https://upload.wikimedia.org/wikipedia/en/b/b0/Persona_5_cover_art.jpg",
 "Persona 5: The Phantom X": "https://upload.wikimedia.org/wikipedia/en/d/d2/Persona_5X_app_icon.png",
 "Pikmin 4": "https://upload.wikimedia.org/wikipedia/en/4/4d/Pikmin_icon_4.jpg",
 "Pizza Tower": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/60/Pizza_Tower_Promo_Art.jpg/250px-Pizza_Tower_Promo_Art.jpg",
 "Please Knock on My Door": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/613450/library_600x900.jpg",
 "Pocket Bravery": "https://upload.wikimedia.org/wikipedia/en/b/bd/Pocket_Bravery_-_promotional_cover_art.jpg",
 "Pokémon Café Mix": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/93/Pok%C3%A9mon_Caf%C3%A9_Mix_Cover_Art.jpg/250px-Pok%C3%A9mon_Caf%C3%A9_Mix_Cover_Art.jpg",
 "Pokémon Champions": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4c/Pok%C3%A9mon_Champions_key_art_logo.jpg/250px-Pok%C3%A9mon_Champions_key_art_logo.jpg",
 "Pokémon Go": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0f/Pokemon_Go.svg/250px-Pokemon_Go.svg.png",
 "Pokémon Legends: Arceus": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9c/Pokemon_Legends_Arceus_cover.jpg/250px-Pokemon_Legends_Arceus_cover.jpg",
 "Pokémon Omega Ruby and Alpha Sapphire": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f1/AlphaSapphire.jpg/250px-AlphaSapphire.jpg",
 "Pokémon Pokopia": "https://upload.wikimedia.org/wikipedia/en/6/6a/Pok%C3%A9mon_Pokopia_box_art.png",
 "Pokémon Trading Card Game Pocket": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c2/Pokemon_TCG_Pocket_logo.png/250px-Pokemon_TCG_Pocket_logo.png",
 "Pokémon Unite": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c5/Pokemon_Unite_logo.png/250px-Pokemon_Unite_logo.png",
 "Pokkén Tournament": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/99/PokkenTournamentBoxart.png/250px-PokkenTournamentBoxart.png",
 "Poochy and Yoshi's Woolly World": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b9/UK_box_art_of_Yoshi%27s_Woolly_World.jpg/250px-UK_box_art_of_Yoshi%27s_Woolly_World.jpg",
 "Prince of Persia: The Lost Crown": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a0/Prince_of_Persia_The_Lost_Crown_cover_art.jpg/250px-Prince_of_Persia_The_Lost_Crown_cover_art.jpg",
 "Princess Peach: Showtime!": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/86/Peachshowtime.png/250px-Peachshowtime.png",
 "Pro Evolution Soccer 2016": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/38/Pro_Evolution_Soccer_2016_cover_art.jpg/250px-Pro_Evolution_Soccer_2016_cover_art.jpg",
 "Pro Evolution Soccer 2017": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f7/Pro_Evolution_2017_Cover_Art.png/250px-Pro_Evolution_2017_Cover_Art.png",
 "Pro Evolution Soccer 2018": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f7/Pro_Evolution_Soccer_2018_Cover_Art.png/250px-Pro_Evolution_Soccer_2018_Cover_Art.png",
 "Pro Evolution Soccer 2019": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/cf/Pro_Evolution_Soccer_2019_Cover_Art.jpg/250px-Pro_Evolution_Soccer_2019_Cover_Art.jpg",
 "Project Cars 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/d7/Project_CARS_2_cover_art.jpg/250px-Project_CARS_2_cover_art.jpg",
 "PUBG Mobile": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/PUBG_Mobile_simple_logo_black.svg/250px-PUBG_Mobile_simple_logo_black.svg.png",
 "Pyre": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/ad/Pyre_cover_art.jpg/250px-Pyre_cover_art.jpg",
 "Raji: An Ancient Epic": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b4/Raji_game_logo.webp/250px-Raji_game_logo.webp",
 "Ratchet & Clank": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/37/Ratchet_and_Clank_cover.jpg/250px-Ratchet_and_Clank_cover.jpg",
 "Red Matter 2": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2081470/library_600x900.jpg",
 "Reigns: Game of Thrones": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9f/Reigns_Game_of_Thrones_cover.jpg/250px-Reigns_Game_of_Thrones_cover.jpg",
 "Rematch": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/47/Rematch_game_cover_art.jpg/250px-Rematch_game_cover_art.jpg",
 "Replaced": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/eb/Replaced_cover_art.jpg/250px-Replaced_cover_art.jpg",
 "Return to Monkey Island": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4f/Return-to-Monkey-Island.jpg/250px-Return-to-Monkey-Island.jpg",
 "Rez Infinite": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/71/RezBoxArt.jpg/250px-RezBoxArt.jpg",
 "Rhythm Heaven Groove": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/90/Rhythm_Heaven_Groove.jpg/250px-Rhythm_Heaven_Groove.jpg",
 "Riders Republic": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/8d/Riders_Republic_cover_art.jpg/250px-Riders_Republic_cover_art.jpg",
 "Ring Fit Adventure": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/0e/Ringfitadventure.jpg/250px-Ringfitadventure.jpg",
 "Rise of Incarnates": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9f/Rise_of_Incarnates_logo.jpg/250px-Rise_of_Incarnates_logo.jpg",
 "Rising Thunder": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/06/Rising_Thunder_cover.png/250px-Rising_Thunder_cover.png",
 "Rocket League": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/Rocket_League_coverart.jpg/250px-Rocket_League_coverart.jpg",
 "Röki": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1a/R%C3%B6ki_cover.png/250px-R%C3%B6ki_cover.png",
 "Sable": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4c/Sable_cover_art.jpg/250px-Sable_cover_art.jpg",
 "Samurai Shodown": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/ac/Samurai_Shodown_2019_cover_art.png/250px-Samurai_Shodown_2019_cover_art.png",
 "Sayonara Wild Hearts": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/ca/Sayonara_wild_hearts_cover.png/250px-Sayonara_wild_hearts_cover.png",
 "Screamer": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c1/Screamer_%282026%29_-_cover_art.png/250px-Screamer_%282026%29_-_cover_art.png",
 "Sea Hero Quest": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/be/Sea_Hero_Quest_cover.jpg/250px-Sea_Hero_Quest_cover.jpg",
 "Sea of Solitude": "https://upload.wikimedia.org/wikipedia/en/b/b3/Sea_of_Solitude.png",
 "Senua's Saga: Hellblade II": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/ed/Senua%27s_Saga_Hellblade_II_cover_art.png/250px-Senua%27s_Saga_Hellblade_II_cover_art.png",
 "Severed": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/da/Severed_video_game_logo.png/250px-Severed_video_game_logo.png",
 "Shin Megami Tensei V": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bd/Shin_Megami_Tensei_V.png/250px-Shin_Megami_Tensei_V.png",
 "Sifu": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e3/Sifu_cover_art.jpg/250px-Sifu_cover_art.jpg",
 "Sky: Children of the Light": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/69/Sky_video_game.jpg/250px-Sky_video_game.jpg",
 "Skylanders: Imaginators": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/45/Skylanders_Imaginators_cover_art.jpg/250px-Skylanders_Imaginators_cover_art.jpg",
 "Skylanders: SuperChargers": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e1/Skylanders_SuperChargers_cover_art.jpg/250px-Skylanders_SuperChargers_cover_art.jpg",
 "Skylanders: Trap Team": "https://upload.wikimedia.org/wikipedia/en/8/8f/Skylanders_Trap_Team_cover_art.jpg",
 "Sniper Elite VR": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/37/Sniper_Elite_VR_Cover_Art.jpg/250px-Sniper_Elite_VR_Cover_Art.jpg",
 "Sonic Rumble": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/09/Sonic_Rumble_icon.jpg/250px-Sonic_Rumble_icon.jpg",
 "Sonic Superstars": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f7/Sonic_Superstars_Cover_Art.png/250px-Sonic_Superstars_Cover_Art.png",
 "Soulcalibur VI": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/84/Soulcalibur_VI_cover_art.jpg/250px-Soulcalibur_VI_cover_art.jpg",
 "Splatoon": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bb/Splatoon.jpg/250px-Splatoon.jpg",
 "Splatoon 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/49/Splatoon_2.jpg/250px-Splatoon_2.jpg",
 "Splatoon 3": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4f/Splatoon.3.jpg/250px-Splatoon.3.jpg",
 "Star Trek: Bridge Crew": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/85/Star_Trek_Bridge_Crew.jpg/250px-Star_Trek_Bridge_Crew.jpg",
 "Star Wars Battlefront": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/22/Star_Wars_Battlefront_2015_box.jpg/250px-Star_Wars_Battlefront_2015_box.jpg",
 "Starlink: Battle for Atlas": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a3/Starlink_Battle_for_Atlas.jpg/250px-Starlink_Battle_for_Atlas.jpg",
 "Street Fighter V Champion Edition": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/80/Street_Fighter_V_box_artwork.png/250px-Street_Fighter_V_box_artwork.png",
 "Street Fighter V: Arcade Edition": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/80/Street_Fighter_V_box_artwork.png/250px-Street_Fighter_V_box_artwork.png",
 "Sunset": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2a/Sunset_game_cover.png/250px-Sunset_game_cover.png",
 "Super Mario 3D World + Bowser's Fury": "https://upload.wikimedia.org/wikipedia/en/5/5e/Super_Mario_3D_World_box_art.jpg",
 "Super Mario Maker": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/da/Super_Mario_Maker_Artwork.jpg/250px-Super_Mario_Maker_Artwork.jpg",
 "Super Mario Maker 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c7/Super_Mario_Maker_2.jpg/250px-Super_Mario_Maker_2.jpg",
 "Super Mario Party": "https://thumb.wikimedia.org/wikipedia/en/thumb/6/6c/Super_Mario_Party.jpg/250px-Super_Mario_Party.jpg",
 "Super Mario Party Jamboree": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/3a/Super_Mario_Party_Jamboree_cover_art.jpg/250px-Super_Mario_Party_Jamboree_cover_art.jpg",
 "Super Mario Run": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/49/Super_Mario_Run_logo.svg/250px-Super_Mario_Run_logo.svg.png",
 "Super Smash Bros. for Nintendo 3DS": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c1/Super_Smash_Bros._for_Nintendo_3DS_and_Wii_U.png/250px-Super_Smash_Bros._for_Nintendo_3DS_and_Wii_U.png",
 "Super Smash Bros. for Wii U": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c1/Super_Smash_Bros._for_Nintendo_3DS_and_Wii_U.png/250px-Super_Smash_Bros._for_Nintendo_3DS_and_Wii_U.png",
 "Superhot VR": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/617830/library_600x900.jpg",
 "Synapse": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/16/Synpase_cover_art.jpeg/250px-Synpase_cover_art.jpeg",
 "Tales of Kenzera: Zau": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/fc/Tales_of_Kenzera_Zau_cover_art.jpg/250px-Tales_of_Kenzera_Zau_cover_art.jpg",
 "Tchia": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/28/Tchia_cover_art.jpg/250px-Tchia_cover_art.jpg",
 "Tempest Rising": "https://thumb.wikimedia.org/wikipedia/en/thumb/0/02/Tempest_Rising_Steam_header.jpg/250px-Tempest_Rising_Steam_header.jpg",
 "Terra Nil": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2b/Terra_Nil_gameplay_screenshot.jpg/250px-Terra_Nil_gameplay_screenshot.jpg",
 "Tetris 99": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/76/Tetris99-coverart.png/250px-Tetris99-coverart.png",
 "Tetris Effect": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/ae/Tetris_Effect_cover.jpg/250px-Tetris_Effect_cover.jpg",
 "That Dragon, Cancer": "https://upload.wikimedia.org/wikipedia/en/c/cc/That_dragon_cancer_cover_art.png",
 "The Artful Escape": "https://upload.wikimedia.org/wikipedia/en/f/f9/Artful_Escape_Header.png",
 "The Banner Saga 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4a/The_banner_saga_2_art.jpg/250px-The_banner_saga_2_art.jpg",
 "The Banner Saga 3": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/26/The_Banner_Saga_3_cover_art.jpeg/250px-The_Banner_Saga_3_cover_art.jpeg",
 "The King of Fighters XIV": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/4c/King_of_Fighters_XIV_cover_art.jpg/250px-King_of_Fighters_XIV_cover_art.jpg",
 "The King of Fighters XV": "https://upload.wikimedia.org/wikipedia/en/d/df/KOF_XV.png",
 "The Last of Us: Left Behind": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/ed/The_Last_of_Us_Left_Behind_cover.jpg/250px-The_Last_of_Us_Left_Behind_cover.jpg",
 "The Legend of Zelda: Echoes of Wisdom": "https://thumb.wikimedia.org/wikipedia/en/thumb/1/1e/The_Legend_of_Zelda_%E2%80%93_Echoes_of_Wisdom.jpg/250px-The_Legend_of_Zelda_%E2%80%93_Echoes_of_Wisdom.jpg",
 "The Legend of Zelda: Link's Awakening": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/74/The_Legend_of_Zelda_Link%27s_Awakening_%282019_video_game%29.jpg/250px-The_Legend_of_Zelda_Link%27s_Awakening_%282019_video_game%29.jpg",
 "The Legend of Zelda: Ocarina of Time": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/7a/OcarinaofTime2026.jpeg/250px-OcarinaofTime2026.jpeg",
 "The Missing: J.J. Macfield and the Island of Memories": "https://upload.wikimedia.org/wikipedia/en/8/82/The_Missing_J.J._Macfield_and_the_Island_of_Memories.jpg",
 "The Outer Worlds": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e7/The_Outer_Worlds_cover_art.png/250px-The_Outer_Worlds_cover_art.png",
 "The Plucky Squire": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/81/The_Plucky_Squire_cover_art.jpg/250px-The_Plucky_Squire_cover_art.jpg",
 "The Vale: Shadow of the Crown": "https://upload.wikimedia.org/wikipedia/en/1/1f/The_Vale_Shadow_of_the_Crown_cover.png",
 "The Vanishing of Ethan Carter": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/98/The_Vanishing_of_Ethan_Carter.jpg/250px-The_Vanishing_of_Ethan_Carter.jpg",
 "The Walking Dead: Saints & Sinners": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/81/Saints_and_Sinners_cover_art.jpg/250px-Saints_and_Sinners_cover_art.jpg",
 "The Witcher 3: Wild Hunt – Blood and Wine": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/bb/Blood_and_wine_art.jpg/250px-Blood_and_wine_art.jpg",
 "Threes": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d3/Threes%21_app_icon.png/250px-Threes%21_app_icon.png",
 "Through the Darkest of Times": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/2b/Through_the_Darkest_of_Times.jpg/250px-Through_the_Darkest_of_Times.jpg",
 "Thumper": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e5/Thumper_%28video_game%29.jpg/250px-Thumper_%28video_game%29.jpg",
 "Titanfall": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/84/Titanfall_box_art.jpg/250px-Titanfall_box_art.jpg",
 "Tom Clancy's The Division 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/af/The_Division_2_art.jpg/250px-The_Division_2_art.jpg",
 "Tomb Raider: Definitive Edition": "https://thumb.wikimedia.org/wikipedia/en/thumb/f/f1/TombRaider2013.jpg/250px-TombRaider2013.jpg",
 "Tomodachi Life": "https://thumb.wikimedia.org/wikipedia/en/thumb/b/b4/TomodachiLifeBoxartNA.jpg/250px-TomodachiLifeBoxartNA.jpg",
 "Tony Hawk's Pro Skater 1 + 2": "https://thumb.wikimedia.org/wikipedia/en/thumb/8/8f/Tony_Hawk_Pro_Skater_Remaster_cover_art.png/250px-Tony_Hawk_Pro_Skater_Remaster_cover_art.png",
 "Tooth and Tail": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/ca/Tooth_and_Tail_logo.png/250px-Tooth_and_Tail_logo.png",
 "TopSpin 2K25": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/55/Topspin2k25.jpeg/250px-Topspin2k25.jpeg",
 "Tower of Fantasy": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e5/TowerOfFantasy_cover.jpg/250px-TowerOfFantasy_cover.jpg",
 "Trials Fusion": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/43/Trials_Fusion_cover_art.jpg/250px-Trials_Fusion_cover_art.jpg",
 "Triangle Strategy": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e9/Triangle_Strategy_cover_art.jpg/250px-Triangle_Strategy_cover_art.jpg",
 "Trover Saves the Universe": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9f/Trover_Saves_the_Universe_cover_art.jpg/250px-Trover_Saves_the_Universe_cover_art.jpg",
 "Two Point Campus": "https://thumb.wikimedia.org/wikipedia/en/thumb/e/e7/Two_Point_Campus_cover_art.jpg/250px-Two_Point_Campus_cover_art.jpg",
 "UFO 50": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a6/UFO_50_cover.png/250px-UFO_50_cover.png",
 "Umamusume: Pretty Derby": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/31/Umamusume_Pretty_Derby_game_cover.jpg/250px-Umamusume_Pretty_Derby_game_cover.jpg",
 "Under Night In-Birth Exe:Late[cl-r]": "https://upload.wikimedia.org/wikipedia/en/b/b8/UnderNightGameCover.jpg",
 "Unicorn Overlord": "https://thumb.wikimedia.org/wikipedia/en/thumb/a/a1/Unicorn_Overlord_cover.jpg/250px-Unicorn_Overlord_cover.jpg",
 "Valkyria Chronicles 4": "https://upload.wikimedia.org/wikipedia/en/6/69/Valkyria_Chronicles_4.png",
 "Venba": "https://thumb.wikimedia.org/wikipedia/en/thumb/9/9d/Venba-steam-header.jpg/250px-Venba-steam-header.jpg",
 "Virtua Fighter 5: Ultimate Showdown": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c0/Virtua_Fighter_5_Box_Art.jpg/250px-Virtua_Fighter_5_Box_Art.jpg",
 "Wargroove": "https://thumb.wikimedia.org/wikipedia/en/thumb/5/50/WarGroove_logo.jpg/250px-WarGroove_logo.jpg",
 "WarioWare: Get It Together!": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c5/WarioWare_Get_it_Together_icon.png/250px-WarioWare_Get_it_Together_icon.png",
 "Watch Dogs Legion": "https://thumb.wikimedia.org/wikipedia/en/thumb/d/dc/Watch_Dogs_Legion_cover_art.webp/250px-Watch_Dogs_Legion_cover_art.webp",
 "What the Golf?": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/47/WhatTheGolf.png/250px-WhatTheGolf.png",
 "World of Warcraft: Legion": "https://thumb.wikimedia.org/wikipedia/en/thumb/2/22/Legion_cover.jpg/250px-Legion_cover.jpg",
 "WWE 2K24": "https://thumb.wikimedia.org/wikipedia/en/thumb/c/c5/WWE_2K24_Standard_Cover.png/250px-WWE_2K24_Standard_Cover.png",
 "XCOM 2: War of the Chosen": "https://upload.wikimedia.org/wikipedia/en/7/78/War_of_the_Chosen_cover_art.jpg",
 "Xenoblade Chronicles 3": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/76/Xenoblade_3.png/250px-Xenoblade_3.png",
 "Xenoblade Chronicles X": "https://thumb.wikimedia.org/wikipedia/en/thumb/7/7f/Xenoblade_Chronicles_X_-_Boxart.jpg/250px-Xenoblade_Chronicles_X_-_Boxart.jpg",
 "Yoku's Island Express": "https://upload.wikimedia.org/wikipedia/en/b/b9/Yoku%27s_Island_Express_cover.png",
 "Yoshi and the Mysterious Book": "https://thumb.wikimedia.org/wikipedia/en/thumb/4/47/Yoshi_Book.png/250px-Yoshi_Book.png",
 "Yoshi's Crafted World": "https://thumb.wikimedia.org/wikipedia/en/thumb/3/38/Yoshi%27s_Crafted_World.jpg/250px-Yoshi%27s_Crafted_World.jpg"
}

// IGDB public game pages. AggregateRating.ratingCount, not ratingValue.
// Only positively matched releases with ratings are included. Missing data never
// removes a title from category lists, search or the Game of the Year banner.
const igdbVotes={
 "007 First Light": 219,
 "11-11: Memories Retold": 32,
 "12 Minutes": 221,
 "13 Sentinels: Aegis Rim": 113,
 "1979 Revolution: Black Friday": 33,
 "2XKO": 32,
 "A Memoir Blue": 42,
 "A Plague Tale: Innocence": 827,
 "A Plague Tale: Requiem": 300,
 "A Space for the Unbound": 35,
 "A Way Out": 687,
 "AFK Journey": 19,
 "ARC Raiders": 280,
 "ARMS": 70,
 "Absolum": 35,
 "Abzû": 477,
 "Ace Combat 8: Wings of Theve": 19,
 "Advance Wars 1+2: Re-Boot Camp": 13,
 "After the Fall": 3,
 "Age of Empires IV": 126,
 "Age of Mythology: Retold": 23,
 "Age of Wonders: Planetfall": 34,
 "Alan Wake 2": 349,
 "Alien: Isolation": 729,
 "Alien: Rogue Incursion": 7,
 "Animal Crossing: New Horizons": 510,
 "Animal Well": 126,
 "Anno 1800": 141,
 "Apex Legends": 675,
 "Apex Legends Mobile": 8,
 "Arizona Sunshine Remake": 1,
 "Arken Age": 1,
 "Arknights: Endfield": 73,
 "Armored Core VI: Fires of Rubicon": 113,
 "As Dusk Falls": 102,
 "Asgard's Wrath 2": 2,
 "Assassin's Creed Black Flag Resynced": 43,
 "Assassin's Creed Odyssey": 995,
 "Assassin's Creed Shadows": 154,
 "Assassin's Creed Syndicate": 849,
 "Assassin's Creed Unity": 986,
 "Assassin's Creed Valhalla": 485,
 "Assassin's Creed: Origins": 1127,
 "Astral Chain": 103,
 "Astro Bot": 184,
 "Astro Bot Rescue Mission": 36,
 "Atomfall": 42,
 "Avatar Legends: The Fighting Game": 6,
 "Avowed": 109,
 "Axiom Verge": 155,
 "Baba Is You": 197,
 "Back 4 Blood": 124,
 "Balatro": 428,
 "Baldur's Gate 3": 1714,
 "Ball x Pit": 63,
 "Batman: Arkham Knight": 1550,
 "Batman: Arkham Shadow": 7,
 "Batman: Arkham VR": 31,
 "BattleTech": 33,
 "Battlefield 1": 907,
 "Battlefield 6": 197,
 "Bayonetta 2": 237,
 "Bayonetta 3": 51,
 "Beat Saber": 195,
 "Before Your Eyes": 84,
 "Big Walk": 30,
 "Black Myth: Wukong": 262,
 "BlazBlue: Cross Tag Battle": 36,
 "Block'hood": 3,
 "Blood & Truth": 9,
 "Bloodborne": 1909,
 "Blue Prince": 135,
 "Bonelab": 13,
 "Borderlands 3": 603,
 "Boyfriend Dungeon": 20,
 "Broken Age Act I": 188,
 "Bury Me, My Love": 3,
 "Cadence of Hyrule": 54,
 "Cairn": 42,
 "Call of Duty: Advanced Warfare": 640,
 "Call of Duty: Black Ops 4": 199,
 "Call of Duty: Black Ops 6": 195,
 "Call of Duty: Black Ops III": 601,
 "Call of Duty: Mobile": 168,
 "Call of Duty: Modern Warfare": 485,
 "Call of Duty: Modern Warfare 4": 68,
 "Call of Duty: Modern Warfare II": 194,
 "Call of Duty: WWII": 619,
 "Call of Duty: Warzone": 191,
 "Capcom Fighting Collection 2": 6,
 "Carrion": 199,
 "Celeste": 1498,
 "Chants of Sennaar": 111,
 "Chicory: A Colorful Tale": 29,
 "Child of Light": 373,
 "Chivalry II": 57,
 "Cibele": 15,
 "Cities: Skylines II": 58,
 "Citizen Sleeper": 85,
 "Civilization VI": 641,
 "Civilization VII": 26,
 "Clair Obscur: Expedition 33": 1036,
 "Clash Royale": 209,
 "Closer the Distance": 5,
 "Cocoon": 159,
 "Company of Heroes 3": 21,
 "Concrete Genie": 60,
 "Control": 992,
 "Control Resonant": 59,
 "Counter-Strike 2": 382,
 "Crash Bandicoot 4: It's About Time": 147,
 "Crash Team Racing Nitro-Fueled": 102,
 "Crusader Kings III": 203,
 "Cult of the Lamb": 260,
 "Cuphead": 943,
 "Cyberpunk 2077: Phantom Liberty": 258,
 "DNF Duel": 17,
 "Dark Souls II": 865,
 "Dark Souls III": 2015,
 "Dave the Diver": 195,
 "Dead Cells": 649,
 "Dead Island 2": 159,
 "Dead Space": 246,
 "Dead or Alive 6": 41,
 "Death Stranding": 921,
 "Death Stranding 2: On the Beach": 122,
 "Death's Door": 194,
 "Deathloop": 267,
 "Demon Slayer: Kimetsu no Yaiba – The Hinokami Chronicles": 24,
 "Denshattack!": 11,
 "Despelote": 10,
 "Desperados III": 112,
 "Destiny": 492,
 "Destiny 2": 643,
 "Destiny 2: Beyond Light": 24,
 "Destiny 2: Forsaken": 52,
 "Destiny 2: The Final Shape": 13,
 "Destiny 2: The Witch Queen": 27,
 "Destiny: Rising": 8,
 "Destiny: The Taken King": 40,
 "Detroit: Become Human": 1332,
 "Deus Ex: Mankind Divided": 582,
 "Devil May Cry 5": 570,
 "Diablo IV": 386,
 "Diablo IV: Vessel of Hatred": 23,
 "Diablo Immortal": 105,
 "Dirt 5": 69,
 "Dirt Rally 2.0": 90,
 "Disco Elysium": 1242,
 "Dishonored 2": 810,
 "Disney Illusion Island": 6,
 "Dispatch": 326,
 "Divinity: Original Sin": 255,
 "Divinity: Original Sin II": 474,
 "Donkey Kong Bananza": 90,
 "Donut County": 225,
 "Doom": 1943,
 "Doom Eternal": 779,
 "Doom: The Dark Ages": 166,
 "Downwell": 123,
 "Dragon Age: Inquisition": 1091,
 "Dragon Age: The Veilguard": 147,
 "Dragon Ball FighterZ": 235,
 "Dragon Ball: Sparking! Zero": 81,
 "Dragon Quest Builders": 31,
 "Dragon Quest XI": 135,
 "Dragon's Dogma 2": 90,
 "Dreams": 35,
 "Dredge": 248,
 "Dressmaker": 8,
 "Dune: Spice Wars": 24,
 "EA Sports FC 24": 143,
 "EA Sports FC 25": 94,
 "EA Sports FC 26": 46,
 "EA Sports FC 27": 12,
 "Elden Ring": 2401,
 "Elden Ring Nightreign": 110,
 "Elden Ring: Shadow of the Erdtree": 125,
 "Endling: Extinction is Forever": 31,
 "Esoteric Ebb": 15,
 "Eve: Valkyrie": 6,
 "Ever Oasis": 16,
 "Evil Genius 2: World Domination": 8,
 "F1 2019": 50,
 "F1 2020": 52,
 "F1 2021": 38,
 "F1 22": 39,
 "F1 23": 34,
 "F1 24": 20,
 "F1 25": 31,
 "FIFA 15": 272,
 "FIFA 16": 225,
 "FIFA 17": 263,
 "FIFA 18": 275,
 "FIFA 19": 223,
 "FIFA 20": 172,
 "FIFA 21": 129,
 "FIFA 22": 110,
 "FIFA 23": 109,
 "Fall Guys": 579,
 "Fallout 4": 1766,
 "Fallout Shelter": 415,
 "Fantasia: Music Evolved": 1,
 "Fantasian": 7,
 "Far Cry 4": 1183,
 "Far Cry 5": 879,
 "Far Cry 6": 259,
 "Farpoint": 12,
 "Fatal Fury: City of the Wolves": 9,
 "Final Fantasy Resonance": 5,
 "Final Fantasy Tactics: The Ivalice Chronicles": 12,
 "Final Fantasy VII Rebirth": 161,
 "Final Fantasy VII Remake": 504,
 "Final Fantasy VII: Ever Crisis": 20,
 "Final Fantasy XIV: Dawntrail": 12,
 "Final Fantasy XV": 600,
 "Final Fantasy XVI": 225,
 "Fire Emblem Echoes: Shadows of Valentia": 107,
 "Fire Emblem Engage": 57,
 "Fire Emblem Heroes": 86,
 "Fire Emblem: Fortune's Weave": 2,
 "Fire Emblem: Three Houses": 334,
 "Firewall: Zero Hour": 6,
 "Firewatch": 1214,
 "Florence": 133,
 "Forever Ago": 6,
 "Fortnite": 1036,
 "Forza Horizon 2": 138,
 "Forza Horizon 3": 197,
 "Forza Horizon 4": 436,
 "Forza Horizon 5": 368,
 "Forza Horizon 6": 117,
 "Forza Motorsport": 65,
 "Forza Motorsport 6": 53,
 "Forza Motorsport 7": 73,
 "Frostpunk": 441,
 "Frostpunk 2": 47,
 "Gears 5": 287,
 "Gears Tactics": 62,
 "Gears of War 4": 250,
 "Gears of War: E-Day": 30,
 "Genshin Impact": 691,
 "Ghost Town": 1,
 "Ghost of Tsushima": 1194,
 "Ghost of Yōtei": 114,
 "Ghostrunner 2": 52,
 "God of Rock": 4,
 "God of War": 3699,
 "God of War Ragnarök": 1230,
 "Golf Story": 45,
 "Goodbye Volcano High": 8,
 "Gran Turismo 7": 103,
 "Gran Turismo Sport": 110,
 "Granblue Fantasy Versus": 21,
 "Granblue Fantasy Versus: Rising": 14,
 "Grand Theft Auto VI": 475,
 "Grindstone": 15,
 "Grounded": 129,
 "Guilty Gear Strive": 70,
 "Guilty Gear Xrd –SIGN–": 20,
 "Hades": 1812,
 "Hades II": 187,
 "Half-Life: Alyx": 265,
 "Halo 5: Guardians": 257,
 "Halo Infinite": 309,
 "Halo Wars 2": 57,
 "Halo: The Master Chief Collection": 300,
 "Hearthstone": 732,
 "Hellblade: Senua's Sacrifice": 1104,
 "Helldivers II": 324,
 "Hello Kitty Island Adventure": 11,
 "Her Story": 284,
 "Hi-Fi Rush": 194,
 "Hidden Folks": 66,
 "Hindsight": 2,
 "Hitman": 581,
 "Hitman 3": 231,
 "Hollow Knight": 2309,
 "Hollow Knight: Silksong": 543,
 "Honkai: Star Rail": 202,
 "Honor of Kings": 12,
 "Horizon Call of the Mountain": 11,
 "Horizon Forbidden West": 391,
 "Horizon Zero Dawn": 2506,
 "Hot Wheels Unleashed": 60,
 "Hot Wheels Unleashed 2: Turbocharged": 18,
 "Humanity": 34,
 "Humankind": 46,
 "Hyper Light Drifter": 259,
 "HyperDot": 5,
 "I Was a Teenage Exocolonist": 28,
 "Icey": 26,
 "If Found...": 20,
 "Immortality": 54,
 "Impulsion": 1,
 "Indika": 91,
 "Injustice 2": 254,
 "Inscryption": 403,
 "Inside": 1667,
 "Into the Breach": 273,
 "Invincible VS": 13,
 "It Takes Two": 1213,
 "JoJo's Bizarre Adventure: All Star Battle R": 20,
 "Job Simulator": 32,
 "Jump Force": 83,
 "Jurassic World Evolution 3": 1,
 "Katana Zero": 353,
 "Kena: Bridge of Spirits": 235,
 "Kentucky Route Zero": 22,
 "Kind Words": 16,
 "Kingdom Come: Deliverance II": 299,
 "Kingdom Hearts III": 246,
 "Kirby and the Forgotten Land": 106,
 "Knockout City": 42,
 "Kunitsu-Gami: Path of the Goddess": 19,
 "Lara Croft Go": 98,
 "League of Legends: Wild Rift": 53,
 "Legends of Runeterra": 79,
 "Lego Batman: Legacy of the Dark Knight": 42,
 "Lego Dimensions": 24,
 "Lego Party": 7,
 "Lego Star Wars: The Force Awakens": 108,
 "Lego Star Wars: The Skywalker Saga": 155,
 "Lego Voyagers": 18,
 "Lies of P": 353,
 "Life Is Strange": 1918,
 "Life Is Strange 2": 332,
 "Life Is Strange: Before the Storm": 504,
 "Life Is Strange: Double Exposure": 52,
 "Life Is Strange: Reunion": 12,
 "Life Is Strange: True Colors": 230,
 "Like a Dragon: Infinite Wealth": 72,
 "Live a Live": 23,
 "Lone Echo": 10,
 "Lone Echo II": 1,
 "Loop Hero": 160,
 "Lorelei and the Laser Eyes": 26,
 "Lost Records: Bloom & Rage": 33,
 "Luigi's Mansion 3": 222,
 "MLB The Show 16": 10,
 "Mafia III": 497,
 "Manor Lords": 36,
 "Marathon": 65,
 "Mario + Rabbids Kingdom Battle": 192,
 "Mario + Rabbids Sparks of Hope": 24,
 "Mario Kart 8": 679,
 "Mario Kart 8 Deluxe": 636,
 "Mario Kart Live: Home Circuit": 6,
 "Mario Kart World": 137,
 "Mario Party Superstars": 67,
 "Mario Tennis Aces": 91,
 "Marvel Snap": 118,
 "Marvel Tōkon: Fighting Souls": 12,
 "Marvel vs. Capcom Fighting Collection: Arcade Classics": 7,
 "Marvel vs. Capcom: Infinite": 52,
 "Marvel's Deadpool VR": 1,
 "Marvel's Guardians of the Galaxy": 401,
 "Marvel's Iron Man VR": 6,
 "Marvel's Spider-Man": 2222,
 "Marvel's Spider-Man 2": 402,
 "Marvel's Wolverine": 52,
 "Meccha Chameleon": 93,
 "Mega Man 11": 71,
 "Megabonk": 57,
 "Melty Blood: Type Lumina": 24,
 "Metal Gear Solid V: The Phantom Pain": 1193,
 "Metal: Hellsinger": 88,
 "Metal: Hellsinger VR": 1,
 "Metaphor: ReFantazio": 114,
 "Metro Awakening": 7,
 "Metro Exodus": 696,
 "Metroid Dread": 215,
 "Metroid: Samus Returns": 113,
 "Mewgenics": 45,
 "Microsoft Flight Simulator": 118,
 "Middle-earth: Shadow of Mordor": 1408,
 "Mina the Hollower": 32,
 "Minecraft Dungeons": 162,
 "Mixtape": 69,
 "Monster Hunter 4 Ultimate": 58,
 "Monster Hunter Generations": 31,
 "Monster Hunter Now": 6,
 "Monster Hunter Rise": 126,
 "Monster Hunter Stories 3: Twisted Reflection": 5,
 "Monster Hunter Wilds": 78,
 "Monster Hunter World: Iceborne": 83,
 "Monster Hunter: World": 584,
 "Monument Valley": 234,
 "Monument Valley 2": 103,
 "Mortal Kombat 11": 332,
 "Mortal Kombat X": 494,
 "Mortal Kombat: Legacy Kollection": 6,
 "Mortal Shell": 111,
 "Moss": 43,
 "Moss: Book II": 8,
 "Mountain": 26,
 "Mr. Shifty": 22,
 "MultiVersus": 106,
 "My Friend Pedro": 193,
 "My Hero Academia: All's Justice": 3,
 "NBA 2K15": 67,
 "NBA 2K16": 73,
 "NBA 2K17": 52,
 "NBA 2K18": 48,
 "NBA 2K19": 62,
 "NBA 2K21": 50,
 "NBA 2K23": 33,
 "NBA 2K25": 25,
 "Neon White": 131,
 "Neva": 70,
 "Never Alone": 182,
 "New Pokémon Snap": 50,
 "Ni no Kuni II: Revenant Kingdom": 135,
 "Nickelodeon All-Star Brawl": 28,
 "Nickelodeon All-Star Brawl 2": 8,
 "Nidhogg 2": 28,
 "Nier: Automata": 1602,
 "Night in the Woods": 315,
 "Ninja Gaiden 4": 27,
 "Nintendo Labo": 5,
 "Nintendo Switch Sports": 48,
 "Nintendo Switch Sports Resort": 8,
 "Nioh": 194,
 "Nioh 2": 67,
 "No Longer Home": 2,
 "Norco": 53,
 "Octopath Traveler": 160,
 "Old Man's Journey": 98,
 "OlliOlli World": 29,
 "One-Punch Man: A Hero Nobody Knows": 7,
 "Onimusha: Way of the Sword": 40,
 "Orbitals": 10,
 "Ori and the Blind Forest": 1552,
 "Ori and the Will of the Wisps": 594,
 "Outer Wilds": 909,
 "Overcooked": 361,
 "Overcooked 2": 318,
 "Overwatch": 1181,
 "Oxenfree": 425,
 "PUBG Mobile": 149,
 "Pac-Man 256": 37,
 "Pacific Drive": 80,
 "Paper Mario: The Origami King": 69,
 "Party Animals": 53,
 "Peak": 163,
 "Persona 4 Arena Ultimax": 41,
 "Persona 5": 1131,
 "Persona 5 Royal": 689,
 "Phantom Blade Zero": 38,
 "Phasmophobia": 254,
 "Pikmin 4": 42,
 "Pillars of Eternity": 327,
 "Pillars of Eternity II: Deadfire": 111,
 "Pizza Tower": 79,
 "Planet Zoo 2": 1,
 "PlayerUnknown's Battlegrounds": 620,
 "Please Knock on My Door": 1,
 "Pokkén Tournament": 37,
 "Pokémon Café Mix": 19,
 "Pokémon Champions": 25,
 "Pokémon Go": 505,
 "Pokémon Legends: Arceus": 223,
 "Pokémon Pokopia": 31,
 "Pokémon Trading Card Game Pocket": 51,
 "Pokémon Unite": 106,
 "Poochy and Yoshi's Woolly World": 10,
 "Pragmata": 160,
 "Prey": 707,
 "Prince of Persia: The Lost Crown": 142,
 "Princess Peach: Showtime!": 27,
 "Pro Evolution Soccer 2016": 94,
 "Pro Evolution Soccer 2017": 102,
 "Pro Evolution Soccer 2018": 84,
 "Pro Evolution Soccer 2019": 75,
 "Project Cars 2": 52,
 "Psychonauts 2": 209,
 "Pyre": 132,
 "Raji: An Ancient Epic": 36,
 "Ratchet & Clank": 473,
 "Ratchet & Clank: Rift Apart": 323,
 "Red Dead Redemption 2": 4009,
 "Red Matter 2": 5,
 "Reigns: Game of Thrones": 18,
 "Rematch": 47,
 "Remnant 2": 106,
 "Replaced": 50,
 "Resident Evil 2": 1469,
 "Resident Evil 3": 637,
 "Resident Evil 4": 717,
 "Resident Evil 4 VR": 8,
 "Resident Evil 7: Biohazard": 1129,
 "Resident Evil Requiem": 381,
 "Resident Evil Village": 630,
 "Return of the Obra Dinn": 514,
 "Return to Monkey Island": 89,
 "Returnal": 196,
 "Rez Infinite": 26,
 "Rhythm Heaven Groove": 12,
 "Riders Republic": 37,
 "Ring Fit Adventure": 53,
 "Rise of the Tomb Raider": 1365,
 "Rocket League": 1241,
 "Röki": 30,
 "Sable": 65,
 "Samurai Shodown": 35,
 "Saros": 13,
 "Sayonara Wild Hearts": 111,
 "Scarlet Nexus": 95,
 "Scorn": 157,
 "Screamer": 9,
 "Sea of Solitude": 59,
 "Sea of Stars": 137,
 "Sea of Thieves": 303,
 "Sekiro: Shadows Die Twice": 1437,
 "Senua's Saga: Hellblade II": 193,
 "Severed": 26,
 "Shadow of the Tomb Raider": 704,
 "Shin Megami Tensei V": 43,
 "Shinobi: Art of Vengeance": 24,
 "Shovel Knight": 531,
 "Sifu": 228,
 "Silent Hill 2": 306,
 "Silent Hill f": 136,
 "Silver Pines": 18,
 "Sky: Children of the Light": 79,
 "Skylanders: Imaginators": 20,
 "Skylanders: SuperChargers": 13,
 "Skylanders: Trap Team": 19,
 "Slay the Spire": 556,
 "Slay the Spire II": 52,
 "Slime Rancher": 254,
 "Sniper Elite VR": 4,
 "Sonic Frontiers": 90,
 "Sonic Mania": 333,
 "Sonic Racing: CrossWorlds": 36,
 "Sonic Rumble": 9,
 "Sonic Superstars": 17,
 "Soulcalibur VI": 125,
 "South Park: The Fractured but Whole": 354,
 "South Park: The Stick of Truth": 1242,
 "South of Midnight": 77,
 "Spelunky 2": 58,
 "Spider-Man: Miles Morales": 597,
 "Spiritfarer": 144,
 "Splatoon": 156,
 "Splatoon 2": 202,
 "Splatoon 3": 97,
 "Split Fiction": 254,
 "Star Trek: Bridge Crew": 3,
 "Star Wars Battlefront": 451,
 "Star Wars Jedi: Fallen Order": 1061,
 "Star Wars Jedi: Survivor": 334,
 "Star Wars Outlaws": 104,
 "Star Wars Squadrons": 145,
 "Star Wars Zero Company": 17,
 "Star Wars: Galactic Racer": 16,
 "Stardew Valley": 1852,
 "Starfield": 353,
 "Starlink: Battle for Atlas": 16,
 "Stellar Blade": 165,
 "Stray": 773,
 "Street Fighter 6": 119,
 "Street Fighter V": 170,
 "Street Fighter V Champion Edition": 13,
 "Street Fighter V: Arcade Edition": 12,
 "Streets of Rage 4": 209,
 "Sunset": 8,
 "Sunset Overdrive": 171,
 "Super Mario 3D World + Bowser's Fury": 113,
 "Super Mario Bros. Wonder": 230,
 "Super Mario Maker": 206,
 "Super Mario Maker 2": 207,
 "Super Mario Odyssey": 1920,
 "Super Mario Party": 168,
 "Super Mario Party Jamboree": 31,
 "Super Mario Run": 127,
 "Super Smash Bros. for Nintendo 3DS": 198,
 "Super Smash Bros. for Wii U": 335,
 "Superhot VR": 94,
 "Synapse": 2,
 "Tales from the Borderlands": 584,
 "Tales of Arise": 91,
 "Tales of Kenzera: Zau": 23,
 "Tchia": 21,
 "Teenage Mutant Ninja Turtles: Shredder's Revenge": 184,
 "Tekken 7": 277,
 "Tekken 8": 133,
 "Tell Me Why": 144,
 "Tempest Rising": 12,
 "Terra Nil": 47,
 "Tetris 99": 106,
 "Tetris Effect": 87,
 "That Dragon, Cancer": 28,
 "The Alters": 89,
 "The Artful Escape": 58,
 "The Banner Saga 2": 121,
 "The Banner Saga 3": 63,
 "The Blood of Dawnwalker": 64,
 "The Crew Motorfest": 45,
 "The Forgotten City": 158,
 "The King of Fighters XIV": 24,
 "The King of Fighters XV": 16,
 "The Last of Us Part I": 833,
 "The Last of Us Part II": 1866,
 "The Last of Us Remastered": 1709,
 "The Last of Us: Left Behind": 349,
 "The Legend of Zelda: Breath of the Wild": 3042,
 "The Legend of Zelda: Echoes of Wisdom": 85,
 "The Legend of Zelda: Link's Awakening": 312,
 "The Legend of Zelda: Ocarina of Time": 134,
 "The Legend of Zelda: Tears of the Kingdom": 959,
 "The Messenger": 196,
 "The Midnight Walk": 28,
 "The Outer Worlds": 648,
 "The Outer Worlds 2": 52,
 "The Plucky Squire": 47,
 "The Quarry": 248,
 "The Vanishing of Ethan Carter": 393,
 "The Walking Dead: Saints & Sinners": 20,
 "The Witcher 3: Wild Hunt": 5591,
 "The Witcher 3: Wild Hunt – Blood and Wine": 481,
 "The Witness": 529,
 "This War of Mine": 407,
 "Threes": 23,
 "Through the Darkest of Times": 10,
 "Thumper": 95,
 "Titanfall": 248,
 "Titanfall 2": 868,
 "Tom Clancy's The Division 2": 309,
 "Tomb Raider: Definitive Edition": 170,
 "Tomodachi Life": 65,
 "Tony Hawk's Pro Skater 1 + 2": 124,
 "Tooth and Tail": 24,
 "TopSpin 2K25": 6,
 "Total War: Three Kingdoms": 48,
 "Total War: Warhammer": 121,
 "Total War: Warhammer II": 109,
 "Total War: Warhammer III": 59,
 "Tower of Fantasy": 37,
 "Trails in the Sky 2nd Chapter": 6,
 "Transistor": 488,
 "Trials Fusion": 122,
 "Triangle Strategy": 35,
 "Tropico 6": 59,
 "Trover Saves the Universe": 30,
 "Tunic": 259,
 "Two Point Campus": 33,
 "Two Point Museum": 13,
 "UFO 50": 28,
 "Ultra Street Fighter IV": 114,
 "Umamusume: Pretty Derby": 37,
 "Uncharted 4: A Thief's End": 2711,
 "Uncharted: The Lost Legacy": 548,
 "Under Night In-Birth Exe:Late[cl-r]": 7,
 "Undertale": 1921,
 "Unicorn Overlord": 38,
 "Until Dawn": 734,
 "Untitled Goose Game": 276,
 "Valheim": 341,
 "Valiant Hearts: The Great War": 450,
 "Valkyria Chronicles 4": 31,
 "Valorant": 523,
 "Vampire Survivors": 403,
 "Venba": 60,
 "Victoria 3": 42,
 "Viewfinder": 116,
 "Virtua Fighter 5: Ultimate Showdown": 6,
 "WWE 2K24": 25,
 "Wanderstop": 12,
 "Wargroove": 46,
 "Warhammer 40,000: Space Marine 2": 185,
 "WarioWare: Get It Together!": 29,
 "Wasteland 3": 107,
 "Watch Dogs Legion": 168,
 "What Remains of Edith Finch": 1007,
 "What the Golf?": 44,
 "Wolfenstein II: The New Colossus": 646,
 "Wolfenstein: The New Order": 1343,
 "World of Warcraft: Legion": 148,
 "Wuthering Waves": 306,
 "XCOM 2": 426,
 "XCOM 2: War of the Chosen": 82,
 "XCOM: Chimera Squad": 46,
 "Xenoblade Chronicles 3": 65,
 "Xenoblade Chronicles X": 77,
 "Yakuza: Like a Dragon": 184,
 "Yoku's Island Express": 114,
 "Yoshi and the Mysterious Book": 6,
 "Yoshi's Crafted World": 54,
 "Zenless Zone Zero": 174,
 "eFootball Pro Evolution Soccer 2020": 65
}
