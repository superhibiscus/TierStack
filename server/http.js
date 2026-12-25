import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {extname} from 'node:path'
import {api} from './api.js'
import {media} from './media.js'

const publicDir = new URL('../public/',import.meta.url)
const mime = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.webp':'image/webp', '.svg':'image/svg+xml'
}
// Only the explicitly supported files in public/ are ever served.
const assets = new Map()
const digest = value => createHash('sha256').update(value).digest('base64')
for (const name of readdirSync(publicDir,{recursive:true})) {
  const type = mime[extname(name)]
  if (!type || !/^(?:covers\/)?[a-zA-Z0-9_-]+\.[a-z]+$/.test(name)) continue
  const body = readFileSync(new URL(name,publicDir))
  assets.set('/'+name,{type,body,etag:'"'+digest(body)+'"'})
}
const initTheme = assets.get('/index.html').body.toString().match(/<script>([^<]+)<\/script>/)[1]
const csp = [
  "default-src 'self'", "script-src 'self' 'sha256-"+digest(initTheme)+"'",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.steamstatic.com https://*.wikimedia.org https://store-images.s-microsoft.com",
  "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"
].join('; ')

function json(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  res.end(JSON.stringify(data))
}
function serveFile(req,res,path) {
  const asset = assets.get(path==='/'?'/index.html':path)
  if (!asset) return json(res,404,{message:'Страница не найдена'})
  res.setHeader('Cache-Control',asset.type.startsWith('image/')?'public, max-age=86400':'no-cache')
  res.setHeader('ETag',asset.etag)
  if (req.headers['if-none-match']===asset.etag) {
    res.writeHead(304)
    return res.end()
  }
  res.writeHead(200,{'Content-Type':asset.type,'Content-Length':asset.body.length})
  res.end(req.method==='HEAD'?undefined:asset.body)
}

// Limits apply only to API traffic. Game covers and other static assets cost no requests here.
function limiter() {
  const windows = new Map()
  return req => {
    const key = req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress
    const now = Date.now()
    const entry = windows.get(key)
    if (!entry || entry.until <= now) {
      if (windows.size>=4096) windows.delete(windows.keys().next().value)
      windows.set(key,{until:now+60000,count:1})
      return true
    }
    return ++entry.count <= 240
  }
}

const limit = 500000
async function serveApi(req,res,url,store) {
  const oversized = () => json(res,413,{message:'Список слишком большой'})
  if (Number(req.headers['content-length'])>limit) return oversized()
  const headers = {}
  if (req.headers['x-tierstack-key']) headers['X-TierStack-Key'] = req.headers['x-tierstack-key']
  let body
  if (req.method==='PUT') {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size>limit) return oversized()
      chunks.push(chunk)
    }
    body = Buffer.concat(chunks)
  }
  const response = await api(new Request(url,{method:req.method,headers,body}),store)
  res.writeHead(response.status,Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}

export function appServer(store) {
  const allow = limiter()
  return createServer({requestTimeout:30000,headersTimeout:15000},async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',csp)
    try {
      if (!req.url.startsWith('/') || req.url.startsWith('//')) return json(res,400,{message:'Неверный адрес'})
      const url = new URL('http://localhost'+req.url)
      const path = url.pathname
      const methods = path.startsWith('/api/boards/') ? ['GET','PUT','DELETE'] : ['GET','HEAD']
      if (!methods.includes(req.method)) return json(res,405,{message:'Метод недоступен'})
      if (path==='/healthz') return json(res,200,{ok:true})
      if (path.startsWith('/api/') || path.startsWith('/media/')) {
        if (!allow(req)) {
          res.setHeader('Retry-After','60')
          return json(res,429,{message:'Слишком много запросов. Повтори через минуту.'})
        }
        if (path.startsWith('/media/')) {
          const asset = await media(path).catch(() => null)
          if (!asset) return json(res,404,{message:'Файл недоступен'})
          res.writeHead(200,{'Content-Type':asset.type,'Cache-Control':'public, max-age=86400'})
          return res.end(req.method==='HEAD'?undefined:asset.body)
        }
        await serveApi(req,res,url,store)
      } else {
        serveFile(req,res,path)
      }
    } catch {
      if (!res.headersSent) json(res,500,{message:'Сбой сервера. Повтори попытку.'})
      else res.end()
    }
  })
}
