'use strict';
// Offline fallback from ISteamChartsService/GetGamesByConcurrentPlayers, with the original Steam timestamp.
const steamSnapshot={last_update:1798245680,ranks:[
  [730,651548],[570,430770],[2694490,365921],[4262460,286768],[3419430,174647],
  [1422450,148871],[578080,116084],[440,113346],[1782210,84313],[252490,81064]
].map(([appid,concurrent_in_game])=>({appid,concurrent_in_game}))}

const chartPeriod=15*60*1000
const chartKey='ts:steam:concurrent:v1'
function steamLeaders(data,now=Date.now()){
  const timestamp=data?.last_update
  if(!Number.isSafeInteger(timestamp)||timestamp<1609459200||timestamp*1000>now+300000)return null
  if(!Array.isArray(data.ranks)||data.ranks.length>100)return null
  const players=new Map()
  for(const row of data.ranks){
    const id=row?.appid,n=row?.concurrent_in_game
    if(!Number.isSafeInteger(id)||!Number.isSafeInteger(n)||n<=0)continue
    if(!byId.get(String(id))?.platforms.includes('s'))continue
    players.set(id,Math.max(players.get(id)||0,n))
  }
  if(!players.size)return null
  const ranks=[...players].sort((a,b)=>b[1]-a[1]).slice(0,10)
    .map(([appid,concurrent_in_game])=>({appid,concurrent_in_game}))
  return {last_update:timestamp,ranks}
}

// Cache only Steam numbers, never games picked by the user. Refresh at most once per 15 minutes.
function steamFeed(){
  let chart=steamSnapshot,checked=0,failed=false,pending
  try{
    const cache=JSON.parse(sessionStorage.getItem(chartKey))
    const saved=steamLeaders(cache?.chart)
    if(saved&&Number.isSafeInteger(cache.checked)&&cache.checked>0&&cache.checked<=Date.now()){
      chart=saved
      checked=cache.checked
    }
  }catch{}
  return {
    get chart(){return chart},
    get failed(){return failed},
    get delay(){return Math.max(0,checked+chartPeriod-Date.now())},
    refresh(){
      if(pending)return pending
      if(this.delay)return Promise.resolve()
      const controller=new AbortController()
      const stop=setTimeout(()=>controller.abort(),8000)
      pending=(async()=>{
        try{
          const res=await fetch('charts/steam',{signal:controller.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'})
          if(!res.ok)throw Error('Steam')
          const next=steamLeaders((await res.json()).response)
          if(!next||(chart!==steamSnapshot&&next.last_update<chart.last_update))throw Error('Steam')
          chart=next
          failed=false
        }catch{failed=true}
        finally{
          clearTimeout(stop)
          checked=Date.now()
          if(!failed){
            try{sessionStorage.setItem(chartKey,JSON.stringify({chart,checked}))}catch{}
          }
        }
      })().finally(()=>{pending=null})
      return pending
    }
  }
}
