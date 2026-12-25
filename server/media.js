import {steamDetails} from './api.js'

// Same-origin access for browser canvas exports, without accepting arbitrary URLs.
const fonts = new Map([
  ['/media/onest-cyrillic.woff2','gNMKW3F-SZuj7xmb-HY6EQ'],
  ['/media/onest-latin.woff2','gNMKW3F-SZuj7xmf-HY']
])
const fontCache = new Map()
const images = new Set(['image/jpeg','image/webp','image/png','image/avif'])

async function download(url,font=false) {
  const result = await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'})
  const type = result.headers.get('content-type')?.split(';')[0]
  if (!result.ok || (font ? type!=='font/woff2' : !images.has(type))) {
    await result.body?.cancel()
    return null
  }
  const chunks = []
  let size = 0
  for await (const part of result.body) {
    size += part.length
    if (size>3000000) return null
    chunks.push(part)
  }
  return {type,body:Buffer.concat(chunks)}
}

export async function media(path) {
  if (fonts.has(path)) {
    if (fontCache.has(path)) return fontCache.get(path)
    const font = await download('https://fonts.gstatic.com/s/onest/v11/'+fonts.get(path)+'.woff2',true)
    if (font) fontCache.set(path,font)
    return font
  }
  const ms = /^\/media\/ms\/(apps\.[A-Za-z0-9._-]{8,500})$/.exec(path)
  if (ms) return download('https://store-images.s-microsoft.com/image/'+ms[1]+'?w=400&h=600')
  const id = /^\/media\/steam\/(\d{1,10})$/.exec(path)?.[1]
  if (!id) return null
  const portrait = await download('https://cdn.cloudflare.steamstatic.com/steam/apps/'+id+'/library_600x900.jpg')
  if (portrait) return portrait
  // Newer store listings sometimes expose only a versioned header image.
  const header = (await steamDetails(id))?.header_image
  if (header && /^https:\/\/[a-z0-9.-]+\.steamstatic\.com\//.test(header)) return download(header)
  return null
}
