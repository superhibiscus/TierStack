// Local development only. Production starts server/index.js and requires Postgres.
import * as http from 'node:http'
import {readFile,mkdir,writeFile,rename,unlink} from 'node:fs/promises'
import {appServer} from '../server/http.js'

http.setGlobalProxyFromEnv?.()
const dir = '.local/boards/'
await mkdir(dir,{recursive:true})
const file = id => dir + id + '.json'
let pending = Promise.resolve()
function serialize(work) {
  const operation = pending.then(work)
  pending = operation.catch(() => {})
  return operation
}
const store = {
  async read(id) {
    try {return JSON.parse(await readFile(file(id),'utf8'))}
    catch (error) {if (error.code !== 'ENOENT') throw error}
  },
  write(id,row,prev) {
    return serialize(async () => {
      const current = await this.read(id)
      if (current?.version!==prev?.version || current?.owner!==prev?.owner) return false
      await writeFile(file(id)+'.tmp',JSON.stringify(row))
      await rename(file(id)+'.tmp',file(id))
      return true
    })
  },
  remove(id,prev) {
    return serialize(async () => {
      const current = await this.read(id)
      if (current?.version!==prev.version || current?.owner!==prev.owner) return false
      await unlink(file(id))
      return true
    })
  }
}
const arg = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name)+1] : undefined
const port = Number(arg('--port') || process.env.PORT || 5173)
const host = arg('--host') || '127.0.0.1'
appServer(store).listen(port,host,() => console.log('Local TierStack:',host,port))
