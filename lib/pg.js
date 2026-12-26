'use strict';
// Postgres persistence for hosts without a persistent disk (Render free plan).
// One row holds the whole menu document; uploaded images live in their own table.
const { Pool } = require('pg');

const URL = process.env.DATABASE_URL;
let pool = null;
let ready = null;

function p() {
  if (!pool) {
    pool = new Pool({
      connectionString: URL,
      ssl: /localhost|127\.0\.0\.1/.test(URL) ? false : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', (e) => console.error('pg pool error:', e.message));
  }
  return pool;
}

async function ensure() {
  if (!ready) {
    ready = (async () => {
      await p().query(`CREATE TABLE IF NOT EXISTS menu_state (
        id text primary key,
        data jsonb not null,
        updated_at timestamptz not null default now())`);
      await p().query(`CREATE TABLE IF NOT EXISTS uploads (
        name text primary key,
        mime text not null,
        data text not null,
        created_at timestamptz not null default now())`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function load() {
  await ensure();
  const r = await p().query("SELECT data FROM menu_state WHERE id = 'main'");
  return r.rows.length ? r.rows[0].data : null;
}

// Writes are queued one after another so a fast burst of edits cannot interleave.
let chain = Promise.resolve();
function save(data) {
  chain = chain
    .then(async () => {
      await ensure();
      await p().query(
        "INSERT INTO menu_state (id, data, updated_at) VALUES ('main', $1, now()) " +
        'ON CONFLICT (id) DO UPDATE SET data = $1, updated_at = now()',
        [JSON.stringify(data)]
      );
    })
    .catch((e) => console.error('pg save failed:', e.message));
  return chain;
}

async function flush() {
  await chain;
}

async function putUpload(name, mime, base64) {
  await ensure();
  await p().query(
    'INSERT INTO uploads (name, mime, data) VALUES ($1, $2, $3) ' +
    'ON CONFLICT (name) DO UPDATE SET mime = $2, data = $3',
    [name, mime, base64]
  );
}

async function getUpload(name) {
  await ensure();
  const r = await p().query('SELECT mime, data FROM uploads WHERE name = $1', [name]);
  return r.rows.length ? r.rows[0] : null;
}

module.exports = { enabled: !!URL, load, save, flush, putUpload, getUpload };
