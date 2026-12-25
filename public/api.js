'use strict';
const byId=new Map(catalog.map(g=>[g.id,g]))
const remote=new Map()
const escapeHTML=s=>String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]))
const rand=n=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')
const read=(key,fallback=null)=>{try{return JSON.parse(localStorage.getItem('ts:'+key))??fallback}catch{return fallback}}
const lists=()=>Object.keys(localStorage).filter(k=>k.startsWith('ts:board:')).map(k=>read(k.slice(3))).filter(Boolean).sort((a,b)=>b.modified-a.modified)
function storeBoard(b){
  try{localStorage.setItem('ts:board:'+b.id,JSON.stringify(b));return true}
  catch{return false}
}
const emptyBoard=mode=>({id:rand(10),key:rand(24),mode,title:'Мой тир-лист',items:[],version:0,modified:Date.now(),shared:false,dirty:true})
const savedBoards=()=>{try{return lists()}catch{return []}}
const entry=i=>byId.get(i.id)||remote.get(i.id)||{...i,platforms:i.id.startsWith('x')?'m':'s'}
const ranks=b=>b.mode==='ranks'?['S','A','B','C','D','F']:['10','9','8','7','6','5','4','3','2','1']
const boardLink=b=>location.href.split(/[?#]/)[0]+'#/'+b.id
const directCover=g=>g.art||(/^\d+$/.test(g.id)?'https://cdn.cloudflare.steamstatic.com/steam/apps/'+g.id+'/library_600x900.jpg':'')
const msImage=g=>/^https:\/\/store-images\.s-microsoft\.com\/image\/(apps\.[A-Za-z0-9._-]{8,500})(?:\?|$)/.exec(g.art)?.[1]
const coverURL=g=>g.local?'covers/'+g.id+'.webp':/^\d+$/.test(g.id)?'media/steam/'+g.id:msImage(g)?'media/ms/'+msImage(g):directCover(g)
const platforms=g=>Object.entries({s:'Steam',m:'Microsoft Store',c:'ПК',p:'PlayStation',x:'Xbox',n:'Nintendo'}).filter(([k])=>g.platforms?.includes(k)).map(([,v])=>v).join(' · ')
const norm=v=>(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'')
function localSearch(q){
  const n=norm(q)
  if(!n)return []
  return catalog.map(g=>{
    const names=[g.name,...g.alias.split(',')].map(norm)
    const relevance=names.some(a=>a===n)?0:names.some(a=>a.startsWith(n))?1:names.some(a=>a.includes(n))?2:3
    return {g,relevance}
  }).filter(a=>a.relevance<3).sort((a,b)=>a.relevance-b.relevance).map(a=>a.g)
}
async function request(path,options={}){
  const res=await fetch('api/'+path,{signal:AbortSignal.timeout(10500),...options})
  const data=await res.json().catch(()=>null)
  if(!res.ok||!data)throw Object.assign(Error(data?.message||'Сервис временно недоступен'),{status:res.status})
  return data
}
async function discover(q,provider='search',signal){
  const options=signal&&AbortSignal.any?{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])}:{}
  if(provider==='microsoft'){
    const found=await request('microsoft?q='+encodeURIComponent(q),options)
    for(const g of found)remote.set(g.id,{...g,enriched:true})
    return found
  }
  const results=await request('search?q='+encodeURIComponent(q),options)
  return results.filter(g=>!byId.has(g.id)&&!/(soundtrack|demo|season pass|artbook|bonus content|dlc|upgrade|саундтрек|набор|дополнение)/i.test(g.name)).map(g=>{
    if(!remote.has(g.id))remote.set(g.id,g)
    return remote.get(g.id)
  })
}
async function enrich(g){
  if(g.local||byId.has(g.id)||g.enriched)return g
  const next=await request('game/'+g.id)
  remote.set(g.id,{...g,...next,enriched:true})
  return remote.get(g.id)
}
function boardAPI(b,method='GET',body){
  const headers={}
  if(b.key)headers['X-TierStack-Key']='Bearer '+b.key
  if(body)headers['Content-Type']='application/json'
  // Render Free can take about a minute to wake after inactivity.
  const text=body?JSON.stringify(body):undefined
  return request('boards/'+b.id,{
    method,headers,body:text,signal:AbortSignal.timeout(90000),
    keepalive:method==='PUT'&&text.length<16000
  })
}
const syncs=new Map()
let autosave
function persist(b){
  b.dirty=true
  b.modified=Math.max(Date.now(),b.modified+1)
  b.diskError=!storeBoard(b)
  b.syncState=''
  if(b.version||syncs.has(b.id)){
    clearTimeout(autosave)
    autosave=setTimeout(()=>pushBoard(b).catch(()=>{}),450)
  }
  showSync(b)
}
async function pushBoard(b,share=false){
  while(syncs.has(b.id)){
    await syncs.get(b.id)
    if(!b.dirty&&(!share||b.shared))return
  }
  if(b.deleted)return
  const job=(async()=>{
    b.syncState='saving';showSync(b)
    try{
      do{
        const {modified,mode,items,title,version}=b
        const result=await boardAPI(b,'PUT',{board:{mode,items,title},version,share})
        Object.assign(b,result)
        b.dirty=b.modified!==modified
        b.syncState=''
        b.diskError=!storeBoard(b)
      }while(b.dirty)
    }catch(err){
      b.syncState=err.status===409?'conflict':'error'
      throw err
    }finally{showSync(b);syncs.delete(b.id)}
  })()
  syncs.set(b.id,job)
  return job
}
async function loadBoard(id,key,force=false){
  if(syncs.has(id))await syncs.get(id).catch(()=>{})
  const b=read('board:'+id)
  if(b&&!key&&!force&&(!b.version||b.dirty))return b
  try{
    const data=await boardAPI({id,key:key||b?.key})
    if(key&&!data.canEdit)throw Error('Проверь код восстановления')
    const {board,updated,version,shared,canEdit}=data
    const fresh={id,...board,modified:updated,updated,version,shared,readonly:!canEdit,key:canEdit?(key||b.key):null,dirty:false}
    if(canEdit)fresh.diskError=!storeBoard(fresh)
    return fresh
  }catch(err){
    if(b&&!key&&!force&&(!err.status||err.status>=500||err.status===429))return {...b,syncState:'error'}
    throw err
  }
}
