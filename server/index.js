import * as http from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import {openDatabase} from './postgres.js'
import {appServer} from './http.js'

http.setGlobalProxyFromEnv?.()
const port = Number(process.env.PORT || 10000)
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Deploy the Render Blueprint or set a PostgreSQL connection URL in Environment.')
  process.exit(1)
}

async function start() {
  // A new database can still be provisioning when the web service starts.
  let store
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      store = await openDatabase(process.env.DATABASE_URL)
      break
    } catch (error) {
      const code = /^[A-Z0-9_]{2,30}$/.test(error.code) ? error.code : 'DB_ERROR'
      console.error('Cannot initialize PostgreSQL:',code,'attempt',attempt)
      if (attempt === 5) throw error
      await delay(2000 * attempt)
    }
  }
  const server = appServer(store)
  server.listen(port, '0.0.0.0', () => console.log('TierStack ready on port',port))
  let closing = false
  function stop() {
    if (closing) return
    closing = true
    setTimeout(() => process.exit(1), 25000).unref()
    server.close(async () => { await store.close() })
  }
  process.once('SIGTERM',stop)
  process.once('SIGINT',stop)
}
start().catch(() => {
  console.error('Startup failed. Check DATABASE_URL, database availability and schema permissions.')
  process.exitCode = 1
})
