import {Pool} from 'pg'

// A private schema keeps board data outside public API schemas on hosted databases.
export async function openDatabase(connectionString) {
  if (!connectionString) throw new Error('DATABASE_URL is required')
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    query_timeout: 12000
  })
  // Do not log connection URLs, user input, or recovery credentials.
  pool.on('error', () => console.error('PostgreSQL connection interrupted'))
  try {
    await pool.query(`
      CREATE SCHEMA IF NOT EXISTS tierstack;
      CREATE TABLE IF NOT EXISTS tierstack.boards (
        id text PRIMARY KEY,
        owner text NOT NULL,
        version integer NOT NULL CHECK (version > 0),
        updated bigint NOT NULL,
        shared boolean NOT NULL,
        board jsonb NOT NULL
      )
    `)
  } catch (error) {
    await pool.end()
    throw error
  }
  return {
    async read(id) {
      const result = await pool.query(
        'SELECT owner,version,updated,shared,board FROM tierstack.boards WHERE id=$1', [id]
      )
      const row = result.rows[0]
      if (row) row.updated = Number(row.updated)
      return row
    },
    async write(id, {owner,version,updated,shared,board}, prev) {
      const values = [id,owner,version,updated,shared,board]
      // Test ownership and revision again inside the write to prevent races across instances.
      const result = prev
        ? await pool.query(`
            UPDATE tierstack.boards SET version=$3, updated=$4, shared=$5, board=$6
            WHERE id=$1 AND owner=$2 AND version=$7`, [...values,prev.version])
        : await pool.query(`
            INSERT INTO tierstack.boards(id,owner,version,updated,shared,board)
            VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`, values)
      return result.rowCount === 1
    },
    async remove(id, {owner,version}) {
      const result = await pool.query(
        'DELETE FROM tierstack.boards WHERE id=$1 AND owner=$2 AND version=$3',
        [id,owner,version]
      )
      return result.rowCount === 1
    },
    close: () => pool.end()
  }
}
