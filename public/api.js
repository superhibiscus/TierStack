'use strict';
const allGames=[...catalog,...steamCatalog]
const byId=new Map(allGames.map(g=>[g.id,g]))
const remote=new Map()
const escapeHTML=s=>String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]))
const base64url=s=>btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')
const rand=n=>base64url(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))))
const ranks=b=>b.mode==='ranks'?['S','A','B','C','D','F']:['10','9','8','7','6','5','4','3','2','1']
const emptyBoard=mode=>({id:rand(10),mode,title:'Мой тир-лист',items:[],modified:Date.now()})
const entry=i=>byId.get(i.id)||remote.get(i.id)||i
const msImage=url=>typeof url==='string'&&/^https:\/\/store-images\.s-microsoft\.com\/image\/apps\.[\w.-]{8,500}$/.test(url)
const directCover=g=>/^\d+$/.test(g.id)?'https://cdn.cloudflare.steamstatic.com/steam/apps/'+g.id+'/library_600x900.jpg':msImage(g.art)?g.art+'?w=400&h=600':''
const coverURL=g=>g.local?'covers/'+g.id+'.webp':byId.get(g.id)?.art||directCover(g)
const platforms=g=>Object.entries({s:'Steam',m:'Microsoft Store',c:'ПК',p:'PlayStation',x:'Xbox',n:'Nintendo'}).filter(([k])=>g.platforms?.includes(k)).map(([,v])=>v).join(' · ')
const norm=v=>(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ё/g,'е').replace(/[^\p{L}\p{N}]/gu,'')
const names=allGames.map(g=>[g.name,...(g.alias||'').split(',')].map(norm).filter(Boolean))
function localSearch(q){
  const n=norm(q)
  if(!n)return []
  const groups=[[],[],[]]
  names.forEach((list,i)=>{
    const group=list.includes(n)?0:list.some(a=>a.startsWith(n))?1:list.some(a=>a.includes(n))?2:-1
    if(group!==-1)groups[group].push(allGames[i])
  })
  return groups.flat()
}

const boardId=id=>typeof id==='string' && /^[a-zA-Z0-9_-]{14}$/.test(id)
const maxGames=1000
const maxFile=1500000
const maxLink=16000
function requireValue(valid){
  if(!valid)throw Error('Некорректный тир-лист')
}
// Only copy explicitly allowed data from links and files. No arbitrary cover URLs.
function cleanBoard(input){
  requireValue(input && ['points','ranks'].includes(input.mode) && Array.isArray(input.items) && input.items.length<=maxGames)
  requireValue(typeof input.title==='string' && input.title.trim() && input.title.length<=72)
  const levels=ranks(input),seen=new Set()
  const items=input.items.map(i=>{
    requireValue(i && typeof i.id==='string' && !seen.has(i.id) && (i.rank===null||levels.includes(i.rank)))
    const {id,rank}=i
    seen.add(id)
    const game=byId.get(id)
    if(game)return {id,rank,name:game.name,year:game.year||''}
    const ms=/^x[A-Z0-9]{12}$/.test(id)
    requireValue(ms||/^u[\w-]{11}$/.test(id)||/^\d{1,10}$/.test(id))
    requireValue(typeof i.name==='string' && i.name.trim() && i.name.length<=180)
    requireValue(i.year===undefined || typeof i.year==='string' && /^(?:\d{4})?$/.test(i.year))
    const row={id,rank,name:i.name.trim(),year:i.year||''}
    if(ms){
      row.platforms=i.platforms==='x'?'x':'m'
      if(msImage(i.art))row.art=i.art
    }
    return row
  })
  return {mode:input.mode,title:input.title.trim(),items}
}
function loadBoard(id){
  if(!boardId(id))return null
  try{
    const b=JSON.parse(localStorage.getItem('ts:board:'+id))
    if(b?.id!==id)return null
    return {...cleanBoard(b),id,modified:Number.isFinite(b.modified)?b.modified:Date.now()}
  }catch{return null}
}
function savedBoards(){
  try{
    return Object.keys(localStorage).filter(k=>k.startsWith('ts:board:')).map(k=>loadBoard(k.slice(9))).filter(Boolean).sort((a,b)=>b.modified-a.modified)
  }catch{return []}
}
function persist(b){
  if(b.readonly)return false
  b.modified=Date.now()
  try{
    localStorage.setItem('ts:board:'+b.id,JSON.stringify({...cleanBoard(b),id:b.id,modified:b.modified}))
    b.diskError=false
  }catch{b.diskError=true}
  showSync(b)
  return !b.diskError
}
function backupJSON(b){
  return JSON.stringify({format:'TierStack',version:1,...cleanBoard(b)},null,2)
}
function parseBackup(text){
  requireValue(text.length<=maxFile)
  const data=JSON.parse(text)
  requireValue(data?.format==='TierStack'&&data.version===1)
  return {...emptyBoard(data.mode),...cleanBoard(data)}
}

// The URL fragment is never sent to the static host. Exclude the unranked tray.
async function boardLink(b){
  const {title,mode,items}=cleanBoard(b)
  const rated=items.filter(i=>i.rank!==null).map(i=>byId.has(i.id)?[i.id,i.rank]:i)
  const text=JSON.stringify([b.id,mode,title,rated])
  let bytes=new TextEncoder().encode(text),kind='j'
  if(typeof CompressionStream!=='undefined'){
    const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
    const packed=new Uint8Array(await new Response(stream).arrayBuffer())
    if(packed.length<bytes.length){bytes=packed;kind='z'}
  }
  if(bytes.length>maxLink)throw Error('Ссылка слишком длинная. Отправь PNG.')
  const link=location.href.split(/[?#]/)[0]+'#/s1.'+kind+base64url(String.fromCharCode(...bytes))
  if(link.length>maxLink)throw Error('Ссылка слишком длинная. Отправь PNG.')
  return link
}
async function readLink(value){
  requireValue(value.length<=maxLink && /^s1\.[jz][a-zA-Z0-9_-]+$/.test(value))
  const raw=atob(value.slice(4).replace(/-/g,'+').replace(/_/g,'/'))
  let bytes=Uint8Array.from(raw,c=>c.charCodeAt(0))
  if(value[3]==='z'){
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    const parts=[]
    let size=0
    for(;;){
      const {done,value:part}=await reader.read()
      if(done)break
      size+=part.length
      if(size>maxFile){await reader.cancel();throw Error('Слишком много данных')}
      parts.push(part)
    }
    bytes=await new Blob(parts).arrayBuffer()
  }
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  requireValue(Array.isArray(data) && data.length===4)
  const [id,mode,title,rows]=data
  requireValue(boardId(id) && Array.isArray(rows) && rows.length<=maxGames)
  const items=rows.map(row=>Array.isArray(row)?{id:row[0],rank:row[1]}:row)
  const b=cleanBoard({mode,title,items})
  requireValue(b.items.every(i=>i.rank!==null))
  return {...b,id,readonly:true}
}

// Microsoft Store permits direct browser access. The built-in catalog works independently.
async function msData(query,signal){
  const res=await fetch('https://displaycatalog.mp.microsoft.com/v7.0/'+query,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Microsoft Store')
  return res.json()
}
const productIDs=items=>items.flatMap(s=>s.Products||[]).filter(p=>p.Type==='Game'&&/^[A-Z0-9]{12}$/.test(p.ProductId))
const microsoftImages=p=>p?.Images?.find(i=>i.ImagePurpose==='Poster')||p?.Images?.find(i=>i.ImagePurpose==='BoxArt')
function msGame(d){
 const p=d.LocalizedProperties.find(i=>i.Language?.startsWith('ru'))||d.LocalizedProperties[0]
 const pic=microsoftImages(p)||microsoftImages(d.LocalizedProperties[0])
 const src=pic?.Uri?.replace(/^\/\//,'https://')?.split('?')[0]
 const art=msImage(src)?src:undefined
 const date=d.MarketProperties?.[0]?.OriginalReleaseDate
 const year=date?.slice(0,4)
 const categories={'Action & adventure':'Приключения',Shooter:'Шутер','Role playing':'RPG','Racing & flying':'Гонки','Simulation':'Симулятор',Strategy:'Стратегия','Puzzle':'Головоломка','Sports':'Спорт'}
 const desc=(p.ShortDescription||p.ProductDescription||'').trim()
 return {id:'x'+d.ProductId,name:p.ProductTitle.slice(0,180),year,art,platforms:d.Properties?.XboxLiveTier||d.Properties?.XboxConsoleGenCompatible?.length?'x':'m',date:date?.slice(0,10).split('-').reverse().join('.'),genre:categories[d.Properties?.Category],description:desc.length>500?desc.slice(0,496)+'…':desc}
}
async function discover(q,signal){
  const lang=/[а-яё]/i.test(q)?'ru-ru':'en-us'
  const suggestions=await msData('productFamilies/autosuggest?market=US&languages='+lang+'&query='+encodeURIComponent(q)+'&productFamilyNames=Games',signal)
  const ids=[...new Set(productIDs(suggestions.Results||[]).map(p=>p.ProductId))].slice(0,9)
  if(!ids.length)return []
  const data=await msData('products?bigIds='+ids.join(',')+'&market=US&languages=ru-ru,en-us',signal)
  const games=data.Products.filter(d=>ids.includes(d.ProductId)&&d.ProductType==='Game'&&d.LocalizedProperties?.length).map(msGame)
  for(const g of games)remote.set(g.id,g)
  return games
}
