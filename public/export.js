'use strict';
// Keep short labels on one line. For longer ones prefer a word boundary near the middle.
function captionLines(ctx,label){
 if(ctx.measureText(label).width<=176)return [label]
 const chars=Array.from(label)
 const middle=Math.ceil(chars.length/2)
 const spaces=chars.map((c,i)=>c===' '?i:-1).filter(i=>Math.abs(i-middle)<=chars.length/4)
 const split=spaces.sort((a,b)=>Math.abs(a-middle)-Math.abs(b-middle))[0]??middle
 return [chars.slice(0,split).join(''),chars.slice(split).join('').trim()]
}
async function artwork(g){
 for(const url of offlineFile&&g.local?[coverURL(g)]:coverSources(g)){
  if(!url)continue
  let timeout
  try{
   const img=new Image()
   if(location.protocol!=='file:'||!g.local)img.crossOrigin='anonymous'
   img.src=url
   await Promise.race([img.decode(),new Promise((_,reject)=>{timeout=setTimeout(reject,4700)})])
   return img
  }catch{}finally{clearTimeout(timeout)}
 }
}
async function exportPNG(b,button){
 const snapshot=structuredClone(b)
 const levels=shelfIds(snapshot),scaleSize=ranks(snapshot).length,light=isLight(),original=button.innerHTML
 button.disabled=true
 button.setAttribute('aria-busy','true')
 button.innerHTML='<span>Готовим PNG…</span>'
 try{
  const columns=10,cell=222,row=323,width=202,heightCover=303
  const rows=levels.map(rank=>snapshot.items.filter(i=>i.rank===rank).map(entry))
  const heights=rows.map(games=>Math.max(165,Math.ceil(games.length/columns)*row+32))
  const gap=levels.length>scaleSize?24:0
  const totalHeight=226+gap+heights.reduce((n,h)=>n+h+16,0)
  if(totalHeight>31000)throw Error('Список слишком большой для одного PNG')
  const c=document.createElement('canvas')
  c.width=2560;c.height=totalHeight
  const ctx=c.getContext('2d')
  const box=(x,y,w,h,r,color)=>{
   ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()
  }
  const fg=light?'#101015':'#fff'
  const text=(s,x,y,sz,width,color=fg,align='left',font='Onest')=>{
    ctx.font=`600 ${sz}px ${font}, Arial, sans-serif`;ctx.fillStyle=color;ctx.textAlign=align
    let label=s
    while(label.length>1&&ctx.measureText(label).width>width)label=label.slice(0,-2)+'…'
    ctx.fillText(label,x,y)
  }
  const logo=$('.brand img')
  await Promise.allSettled([document.fonts.load('600 68px Unbounded'),logo.decode()])
  if(logo.naturalWidth){
    ctx.save()
    ctx.font='600 44px Unbounded, Onest, Arial, sans-serif'
    const x=2496-ctx.measureText('TierStack').width-91
    ctx.drawImage(logo,x,51,74,74)
    ctx.globalCompositeOperation='source-in'
    box(x,51,74,74,0,fg)
    ctx.restore()
  }
  ctx.globalCompositeOperation='destination-over'
  box(0,0,c.width,c.height,0,light?'#fafafa':'#060608')
  ctx.globalCompositeOperation='source-over'
  text(snapshot.title,65,112,68,1980,fg,'left','Unbounded, Onest')
  text('TierStack',2496,105,44,360,fg,'right','Unbounded, Onest')
  let top=166
  for(let ix=0;ix<levels.length;ix++){
    if(ix===scaleSize)top+=gap
    const height=heights[ix],games=rows[ix],status=statusMeta[levels[ix]],caption=rankCaption(snapshot,levels[ix])
    box(56,top,2448,height,30,light?'#eaeaec':'#17171a')
    box(56,top,190,height,30,status?.color||tone(ix,scaleSize))
    if(status){
      ctx.save()
      ctx.translate(124,top+height/2-48)
      ctx.scale(2.25,2.25)
      ctx.strokeStyle='#19191e';ctx.lineWidth=1.7;ctx.lineJoin='round'
      ctx.stroke(new Path2D(paths[levels[ix]]))
      ctx.restore()
      text(status.label,151,top+height/2+46,32,172,'#19191e','center')
    }else if(caption){
      ctx.font='600 25px Onest, Arial, sans-serif'
      const lines=captionLines(ctx,caption)
      const baseline=top+height/2-13-(lines.length-1)*15
      text(levels[ix],151,baseline,games.length?72:62,166,'#19191e','center')
      if(games.length)text(count(games.length),151,baseline+37,23,172,'#383339','center')
      ctx.font='600 25px Onest, Arial, sans-serif'
      lines.forEach((line,i)=>ctx.fillText(line,151,baseline+(games.length?88:52)+i*30,174))
    }else text(levels[ix],151,top+height/2+27,78,160,'#19191e','center')
    for(let o=0;o<games.length;o+=columns){
      await Promise.all(games.slice(o,o+columns).map(async(g,j)=>{
        const x=276+j*cell,y=top+26+Math.floor(o/columns)*row
        const image=await artwork(g)
        box(x,y,width,heightCover,16,light?'#ccc':'#28282d')
        if(image){
          ctx.save();ctx.clip()
          const scale=Math.max(width/image.width,heightCover/image.height)
          const w=image.width*scale,h=image.height*scale
          if(wideCover(image)){
            ctx.save()
            ctx.filter='brightness(.45) blur(16px)'
            ctx.drawImage(image,x+width/2-w*.6,y+heightCover/2-h*.6,w*1.2,h*1.2)
            ctx.restore()
            const fit=width*image.height/image.width
            ctx.drawImage(image,x,y+(heightCover-fit)/2,width,fit)
          }else ctx.drawImage(image,x+(width-w)/2,y+(heightCover-h)/2,w,h)
          ctx.restore()
        }
        // Manual entries and unavailable artwork still need an identifier.
        if(!image)text(g.name,x+width/2,y+heightCover/2,20,width-18,light?'#101015':'#fafafa','center')
      }))
    }
    top+=height+16
  }
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'))
  c.width=c.height=0
  if(!blob)throw Error('Браузер не смог создать PNG')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=snapshot.title+'.png';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);toast('PNG готов')
 }catch(err){toast(err.message.startsWith('Список')?err.message:'Не удалось создать PNG. Повтори попытку.')}
 finally{button.innerHTML=original;button.removeAttribute('aria-busy');button.disabled=false}
}
