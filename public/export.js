'use strict';
async function artwork(g){
 for(const url of [...new Set([coverURL(g),...(!offlineFile&&!g.local?[directCover(g)]:[])])]){
  if(!url)continue
  try{
   const img=new Image()
   if(location.protocol!=='file:'||!g.local)img.crossOrigin='anonymous'
   img.src=url
   await Promise.race([img.decode(),new Promise((_,reject)=>setTimeout(reject,4700))])
   return img
  }catch{}
 }
}
async function exportPNG(b,button){
 const snapshot=structuredClone(b)
 const levels=ranks(snapshot),light=isLight(),original=button.innerHTML
 button.disabled=true;button.textContent='Готовим PNG…'
 try{
  const columns=10,cell=222,row=375
  const rows=levels.map(rank=>snapshot.items.filter(i=>i.rank===rank).map(entry))
  const heights=rows.map(games=>Math.max(165,Math.ceil(games.length/columns)*row+32))
  const c=document.createElement('canvas'),ctx=c.getContext('2d')
  c.width=2560;c.height=226+heights.reduce((n,h)=>n+h+16,0)
  if(c.height>31000)throw Error('Список слишком большой для одного PNG')
  const box=(x,y,w,h,r,color)=>{
   ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()
  }
  const fg=light?'#101015':'#fff'
  const text=(s,x,y,sz,width,color=fg,align='left')=>{
    ctx.font=`600 ${sz}px Onest, Arial, sans-serif`;ctx.fillStyle=color;ctx.textAlign=align
    let label=s
    while(label.length>1&&ctx.measureText(label).width>width)label=label.slice(0,-2)+'…'
    ctx.fillText(label,x,y)
  }
  box(0,0,c.width,c.height,0,light?'#fafafa':'#060608')
  text(snapshot.title,65,112,68,1980)
  text('TierStack',2496,105,46,360,fg,'right')
  let top=166
  for(let ix=0;ix<levels.length;ix++){
    const height=heights[ix],games=rows[ix]
    box(56,top,2448,height,30,light?'#eaeaec':'#17171a')
    box(56,top,190,height,30,tone(ix,levels.length))
    text(levels[ix],151,top+height/2+27,78,160,'#19191e','center')
    for(let o=0;o<games.length;o+=columns){
      await Promise.all(games.slice(o,o+columns).map(async(g,j)=>{
        const x=276+j*cell,y=top+26+Math.floor(o/columns)*row
        const image=await artwork(g)
        box(x,y,196,294,16,light?'#ccc':'#28282d')
        if(image){
          ctx.save();ctx.clip()
          const scale=Math.max(196/image.width,294/image.height)
          const w=image.width*scale,h=image.height*scale
          ctx.drawImage(image,x+(196-w)/2,y+(294-h)/2,w,h);ctx.restore()
        }
        if(!image){
          text(g.name,x+98,y+140,20,176,'#fafafa','center')
          text(g.year||'—',x+98,y+172,18,176,'#b9bac1','center')
        }
        text(g.name,x,y+325,23,199)
        text(g.year||'—',x,y+351,20,199,light?'#53535c':'#aaaab2')
      }))
    }
    top+=height+16
  }
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'))
  if(!blob)throw Error('Браузер не смог создать PNG')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=snapshot.title+'.png';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);toast('PNG готов')
 }catch(err){toast(err.message.startsWith('Список')?err.message:'Не удалось создать PNG. Повтори попытку.')}
 finally{button.innerHTML=original;button.disabled=false}
}
