'use strict';
// A rating counts as a finish unless the player opts out. Never infer it from a status.
function boardStats(list){
 const scale=ranks(list),groups=new Map()
 const totals={total:list.items.length,finished:0,unfinished:0,playing:0,dropped:0,unrated:0}
 let sum=0
 for(const item of list.items){
   if(!scale.includes(item.rank)){
     totals[statusIds.includes(item.rank)?item.rank:'unrated']++
     continue
   }
   if(item.unfinished){totals.unfinished++;continue}
   const game=entry(item)
   const genre=game.genre||'Без жанра'
   if(!groups.has(genre))groups.set(genre,[])
   groups.get(genre).push({name:game.name,year:game.year,rank:item.rank})
   totals.finished++
   if(list.mode==='points')sum+=Number(item.rank)
 }
 const rows=Array.from(groups,([label,games])=>({label,games,size:games.length}))
 rows.sort((a,b)=>Number(a.label==='Без жанра')-Number(b.label==='Без жанра')||b.size-a.size||a.label.localeCompare(b.label,'ru'))
 const average=list.mode==='points'&&totals.finished?sum/totals.finished:null
 return {...totals,average,rows}
}
const statNumber=new Intl.NumberFormat('ru',{maximumFractionDigits:1})
const percent=(n,total)=>statNumber.format(100*n/total)+'%'
function chartRows(rows){
 // Keep missing metadata visible even if there are many larger categories.
 const unknown=rows.filter(row=>row.label==='Без жанра')
 const known=rows.filter(row=>row.label!=='Без жанра')
 const limit=4-unknown.length
 if(known.length<=limit)return [...known,...unknown]
 const size=known.slice(limit-1).reduce((sum,row)=>sum+row.size,0)
 return [...known.slice(0,limit-1),{label:'Остальные',size},...unknown]
}
function chartColor(row,i){
 if(row.label==='Без жанра')return 'var(--unknown)'
 if(row.label==='Остальные')return 'var(--others)'
 return 'var(--slice'+i%4+')'
}
function genreChart({finished,rows,unfinished}){
 if(!finished)return `<p class="statsEmpty">${unfinished?'Отметь пройденные игры в их карточках, чтобы увидеть доли жанров.':'Оцени первую игру, чтобы увидеть распределение по жанрам.'}</p>`
 const visible=chartRows(rows)
 let offset=0
 const arcs=visible.map((row,i)=>{
   const part=100*row.size/finished
   const gap=visible.length===1?0:Math.min(1.05,part*.13)
   const arc=`<circle cx="54" cy="54" r="48" pathLength="100" stroke="${chartColor(row,i)}" stroke-dasharray="${part-gap} 100" stroke-dashoffset="${-offset-gap/2}"/>`
   offset+=part
   return arc
 })
 const key=visible.map((row,i)=>`<li><i style="background:${chartColor(row,i)}"></i><span>${esc(row.label)}</span><b>${percent(row.size,finished)}</b></li>`)
 return `<div class="donut">
   <svg viewBox="0 0 108 108" aria-hidden="true" fill="none" stroke-width="10">${arcs.join('')}</svg>
   <strong>${finished}</strong><span>пройдено</span>
 </div><ul class="genreKey" aria-label="Доли жанров среди пройденных игр">${key.join('')}</ul>`
}
function drawStats(list){
 const chart=$('#genreChart')
 const html=genreChart(boardStats(list))
 // Reordering a row or changing a score need not restart the animation.
 if(chart.lastMarkup===html)return
 chart.innerHTML=html
 chart.lastMarkup=html
}
function genreDetails(row,total){
 const games=row.games.map(g=>`<li><span>${esc(g.name)}${g.year?` <small>${esc(g.year)}</small>`:''}</span><b>${esc(g.rank)}</b></li>`).join('')
 return `<details class="genreRow">
   <summary><span>${esc(row.label)} <small aria-hidden="true">${row.size}</small><span class="sr">${count(row.size)}</span></span>
    <i aria-hidden="true"><i style="width:${100*row.size/total}%"></i></i>
    <b>${percent(row.size,total)}</b>${icon('down',16)}
   </summary><ul>${games}</ul>
 </details>`
}
function genreBreakdown(data){
 if(!data.finished)return `<p class="statsEmpty">Здесь появятся жанры, когда ты отметишь первую игру пройденной.</p>`
 const rows=data.rows.map(row=>genreDetails(row,data.finished))
 const limit=5
 const more=rows.length>limit?`<div id="moreGenres" hidden>${rows.slice(limit).join('')}</div>
   <button class="moreGenres" data-action="genres" aria-expanded="false" aria-controls="moreGenres">
    <span>Все жанры · ${rows.length}</span><span>Свернуть</span>${icon('down',16)}
   </button>`:''
 return `<p class="statsBase">${data.average!==null?'Доли и средний балл':'Доли жанров'} · пройдено ${count(data.finished)}</p>
   ${rows.slice(0,limit).join('')}${more}`
}
function progressBreakdown(data){
 const rows=[
  ['Пройдено',data.finished,'var(--slice1)'],
  [shelfTitle('playing'),data.playing,'var(--slice0)'],
  [shelfTitle('dropped'),data.dropped,'var(--slice2)'],
  ['Оценено до финала',data.unfinished,'var(--slice3)'],
  ['Без оценки',data.unrated,'var(--others)']
 ].filter(([,n])=>n)
 return `<p class="statsBase">Весь список · ${count(data.total)}</p><div class="progressTrack" aria-hidden="true">
    ${rows.map(([,n,color])=>`<i style="flex:${n};background:${color}"></i>`).join('')}
  </div>
  <ul class="progressRows">${rows.map(([label,n,color])=>`<li>
   <i style="background:${color}"></i><span>${label}</span><small>${count(n)}</small><b>${percent(n,data.total)}</b>
  </li>`).join('')}</ul>
  <p class="statsNote">Если оценил игру до финала, отключи «Игра пройдена» в её карточке.</p>`
}
function showStats(list){
 if(!list||list.readonly)return
 const data=boardStats(list)
 const facts=[['Всего игр',data.total],['Пройдено',data.finished]]
 if(data.average!==null)facts.push(['Средний балл',statNumber.format(data.average)])
 const views=data.total?`<div class="statsSwitch" role="group" aria-label="Раздел статистики">
   <label><input class="sr" type="radio" name="statsView" aria-controls="byGenre" ${data.finished?'checked':''}>Жанры</label>
   <label><input class="sr" type="radio" name="statsView" aria-controls="byProgress" ${data.finished?'':'checked'}>Прогресс</label>
  </div>
  <div id="byGenre">${genreBreakdown(data)}</div>
  <div id="byProgress">${progressBreakdown(data)}</div>`:
  '<p class="statsEmpty">Добавь игры и поставь первую оценку, чтобы увидеть статистику.</p>'
 modal.style.removeProperty('--statsHeight')
 popup('stats','Статистика',`<div class="statsDetails" role="region" aria-label="Показатели тир-листа" tabindex="0">
   <dl>${facts.map(([label,n])=>`<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl>
   ${views}
 </div>`)
 // Anchor the switch to its opening position as the user expands or changes views.
 modal.style.setProperty('--statsHeight',modal.offsetHeight+'px')
}
