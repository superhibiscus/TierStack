'use strict'
// A direct link works without the editor, game data or access to saved tier lists.
const root=document.documentElement
function setTheme(theme){
 root.dataset.theme=theme==='light'?'light':'dark'
 const light=root.dataset.theme==='light'
 document.querySelector('meta[name=theme-color]').content=light?'#ffffff':'#000000'
 const button=document.querySelector('#aboutTheme')
 if(!button)return
 button.hidden=false
 button.title=light?'Тёмная тема':'Светлая тема'
 button.setAttribute('aria-label',button.title)
}
function savedTheme(){
 try{return localStorage.getItem('ts:theme')}catch{return null}
}
setTheme(savedTheme())
window.addEventListener('pageshow',event=>{if(event.persisted)setTheme(savedTheme())})
document.addEventListener('DOMContentLoaded',()=>{
 setTheme(root.dataset.theme)
 document.querySelector('#aboutTheme').onclick=()=>{
   setTheme(root.dataset.theme==='light'?'dark':'light')
   try{localStorage.setItem('ts:theme',root.dataset.theme)}catch{}
 }
 const links=[...document.querySelectorAll('.contents a')]
 const sections=links.map(link=>document.getElementById(link.hash.slice(1)))
 const nav=document.querySelector('.contents')
 const commons=document.querySelector('#commons')
 function openCredits(){
   if(location.hash==='#commons')commons.open=true
 }
 openCredits()
 window.addEventListener('hashchange',openCredits)
 let current,frame
 function highlight(){
   frame=0
   const edge=Math.max(innerHeight*.24,nav.getBoundingClientRect().bottom+24)
   let active=0
   if(scrollY+innerHeight>=root.scrollHeight-2)active=sections.length-1
   else sections.forEach((section,i)=>{
     if(section.getBoundingClientRect().top<=Math.min(edge,innerHeight*.45))active=i
   })
   if(current===links[active])return
   current?.removeAttribute('aria-current')
   current=links[active]
   current.setAttribute('aria-current','location')
 }
 function schedule(){
   if(!frame)frame=requestAnimationFrame(highlight)
 }
 window.addEventListener('scroll',schedule,{passive:true})
 window.addEventListener('resize',schedule)
 window.addEventListener('pageshow',schedule)
 highlight()
})
