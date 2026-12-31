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
 for(const [name,,id,seasons] of awardRecords){
   const season=seasons.find(s=>s[0]===year)
   if(!season)continue
   const [,wins,others]=season
   for(const category of wins.concat(others)){
     const [key,person]=category.split(':')
     if(!groups.has(key))groups.set(key,{key,label:awardCategories[key],nominees:[]})
     const group=groups.get(key)
     const entry={id,name,person,wins:wins.length,total:wins.length+others.length}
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
 return groups.filter(g=>norm(g.label).includes(q)||awardMatch(g.winner,q)||g.nominees.some(n=>awardMatch(n,q)))
}

// Use the bundled covers first. The archive doesn't need to download the Steam search index.
function awardPoster(item){
 const local=archiveGame(item.id)
 if(local)return art(local,true)
 const url=item.name==='Overwatch'?'https://upload.wikimedia.org/wikipedia/en/5/51/Overwatch_cover_art.jpg':directCover(item)
 return `<span class="art"><span>${esc(item.name)}</span>${url?`<img alt="" src="${esc(url)}">`:''}</span>`
}
function finalistStack({winner,nominees}){
 const peers=nominees.filter(n=>n.id).sort((a,b)=>Number(!!archiveGame(b.id))-Number(!!archiveGame(a.id)))
 const lines=Array.from({length:15},(_,i)=>`M-12 ${200+5*i}Q210 ${224-10*i} 373 ${202+i}T850 ${35-i*4}`).join('')
 return `<svg class="goldLines" viewBox="0 0 820 320" aria-hidden="true"><path d="${lines}"/></svg>
   <div class="finalistStack" aria-hidden="true">
     ${peers.slice(0,2).map(awardPoster).join('')}${awardPoster(winner)}
   </div>`
}
function nomineeName(item){
 return item.person?`${esc(item.person)} <small>${esc(item.name)}</small>`:esc(item.name)
}
function runnersUp(group,q){
 return `<ul aria-label="Остальные номинанты">${group.nominees.map(n=>
   `<li${q&&awardMatch(n,q)?' class="matched"':''}>${nomineeName(n)}</li>`
 ).join('')}</ul>`
}
function awardSpotlight(group){
 const {winner}=group
 return `<section class="awardFeature" aria-labelledby="winnerTitle">
   <div class="awardScene">${finalistStack(group)}</div>
   <div class="awardCopy">
     <div class="awardKicker">${icon('trophy',21)}Игра года</div>
     <h2 id="winnerTitle">${esc(winner.name)}</h2>
     <p>${awardCount(winner.wins,true)} <span>·</span> ${awardCount(winner.total)}</p>
     <details class="finalists">
       <summary>Другие номинанты ${icon('down',17)}</summary>
       ${runnersUp(group,'')}
     </details>
   </div>
 </section>`
}
function categoryRow(group,q){
 const {winner,key,label}=group
 return `<details class="categoryRow" data-category="${key}"${q?' open':''}>
   <summary>
     <span class="categoryName">${esc(label)}</span>
     <span class="laureate">${icon('trophy',17)}<span><span class="sr">Победитель — </span>${nomineeName(winner)}</span></span>
     ${icon('down',18)}
   </summary>
   <div class="otherEntries"><span>Номинанты</span>${runnersUp(group,q)}</div>
 </details>`
}
function syncArchiveToggle(){
 const rows=$('#categoryRows'),toggle=$('#allCategories')
 const expanded=!!rows.children.length&&!rows.querySelector('details:not([open])')
 if(toggle.getAttribute('aria-expanded')===String(expanded))return
 toggle.innerHTML=(expanded?'Свернуть все':'Развернуть все')+icon('down',16)
 toggle.setAttribute('aria-expanded',String(expanded))
}
function centerYear(){
 const active=$('.archiveYears [aria-current]')
 if(!active)return
 const tabs=active.parentNode
 tabs.scrollLeft=active.offsetLeft+(active.offsetWidth-tabs.clientWidth)/2
}
function yearControls(){
 const tabs=$('.archiveYears'),newer=$('#newerYears'),older=$('#olderYears')
 function edges(){
   newer.disabled=tabs.scrollLeft<1
   older.disabled=tabs.scrollLeft+tabs.clientWidth>=tabs.scrollWidth-1
 }
 function scroll(direction){
   tabs.scrollBy({left:direction*tabs.clientWidth,behavior:reduced.matches?'instant':'smooth'})
 }
 newer.onclick=()=>scroll(-1)
 older.onclick=()=>scroll(1)
 tabs.onscroll=edges
 const observer=new ResizeObserver(()=>{centerYear();edges()})
 observer.observe(tabs)
 return observer
}
let yearObserver
function renderArchive(requested){
 const ceremonyYears=awardYears()
 const year=ceremonyYears.includes(requested)?requested:ceremonyYears[0]
 document.title='The Game Awards '+year+' · TierStack'
 if(!$('#awardArchive')){
   editor.innerHTML=`<div id="awardArchive">
     <div class="archiveHead">
       <h1>The Game Awards</h1>
       <label class="archiveSearch">${icon('search',19)}
         <input type="search" id="awardSearch" aria-label="Найти игру, актёра или категорию за выбранный год" placeholder="Игра, актёр или категория" autocomplete="off" maxlength="100">
       </label>
     </div>
     <nav class="yearRail" aria-label="Год церемонии">
       <button id="newerYears" aria-label="Показать более поздние годы">${icon('prev',18)}</button>
       <div class="archiveYears">${ceremonyYears.map(y=>`<a href="#/awards/${y}">${y}</a>`).join('')}</div>
       <button id="olderYears" aria-label="Показать более ранние годы">${icon('next',18)}</button>
     </nav>
     <div id="ceremony"></div>
     <div class="archiveTable">
       <div class="archiveBar">
         <h2>Номинации <span id="categoryCount"></span></h2>
         <button id="allCategories" aria-controls="categoryRows"></button>
       </div>
       <div id="categoryRows"></div>
       <div class="sr" role="status" id="archiveStatus"></div>
     </div>
     <footer class="awardFoot"><a href="https://thegameawards.com/rewind" target="_blank" rel="noopener noreferrer">Официальный архив The Game Awards ${icon('external',15)}</a></footer>
   </div>`
   $('#categoryRows').addEventListener('toggle',syncArchiveToggle,true)
   yearObserver=yearControls()
 }
 const tabs=$('.archiveYears'),links=[...tabs.children],active=links[ceremonyYears.indexOf(year)]
 for(const link of links)link.removeAttribute('aria-current')
 active.setAttribute('aria-current','page')
 centerYear()
 const input=$('#awardSearch'),rows=$('#categoryRows'),toggle=$('#allCategories')
 const groups=ceremony(year)
 $('#ceremony').innerHTML=awardSpotlight(groups[0])
 function filter(){
   const q=norm(input.value)
   const visible=q?matchingGroups(groups,q):groups.slice(1)
   $('#ceremony').hidden=!!q
   $('#categoryCount').textContent=visible.length
   $('#archiveStatus').textContent=year+' · Категорий в списке — '+visible.length
   rows.innerHTML=visible.map(g=>categoryRow(g,q)).join('')||
     `<div class="noAwards"><p>За ${year} год совпадений нет</p><button class="glass">Сбросить поиск</button></div>`
   if(!visible.length)rows.querySelector('button').onclick=()=>{input.value='';filter();input.focus()}
   toggle.hidden=!visible.length
   syncArchiveToggle()
 }
 input.oninput=filter
 toggle.onclick=()=>{
   const open=toggle.getAttribute('aria-expanded')!=='true'
   for(const row of rows.querySelectorAll('details'))row.open=open
   syncArchiveToggle()
 }
 filter()
}
