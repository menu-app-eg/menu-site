'use strict';

const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const multer = require('multer');
const QRCode = require('qrcode');

const createStore = require('./lib/store');
const createAuth = require('./lib/auth');
const pg = require('./lib/pg');
const gh = require('./lib/ghstore');
const createMedia = require('./lib/media');

const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Durability order: GitHub repo (no extra account) -> Postgres -> local disk.
const durable = gh.enabled ? gh : (pg.enabled ? pg : null);
const store = createStore(
  path.join(DATA_DIR, 'data.json'),
  path.join(ROOT, 'data', 'seed.json'),
  durable ? { onSave: (d) => durable.save(d) } : undefined
);
const media = createMedia(UPLOAD_DIR, [durable]);

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'menuka2026';
const SESSION_SECRET = process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update('menu-session|' + ADMIN_PASSWORD).digest('hex');
const auth = createAuth(SESSION_SECRET, ADMIN_PASSWORD, 12);
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

/* ------------------------------ helpers ------------------------------ */
const uid = () => crypto.randomBytes(6).toString('hex');
const str = (v, max = 120) => String(v === undefined || v === null ? '' : v).trim().slice(0, max);
const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

function slugify(title) {
  const clean = str(title, 60).replace(/[\\/#?%&"'<>.]+/g, ' ').replace(/\s+/g, '-').replace(/^-|-$/g, '');
  return clean || uid();
}

function uniqueSlug(data, slug, exceptId) {
  let base = slug, i = 2;
  const taken = (s) => data.sections.some((x) => x.slug === s && x.id !== exceptId);
  let out = base;
  while (taken(out)) out = `${base}-${i++}`;
  return out;
}

function findSection(data, id) { return data.sections.find((s) => s.id === id); }
function findItem(data, id) {
  for (const s of data.sections) {
    const it = s.items.find((x) => x.id === id);
    if (it) return { section: s, item: it };
  }
  return null;
}

function publicMenu() {
  const d = store.get();
  return {
    brand: d.brand || '',
    updatedAt: d.updatedAt || null,
    sections: d.sections.map((s) => ({
      id: s.id,
      slug: s.slug,
      title: s.title,
      subtitle: s.subtitle,
      image: s.image,
      priceLabels: s.priceLabels,
      items: s.items.map((i) => ({
        id: i.id,
        name: i.name,
        note: i.note,
        group: i.group,
        image: i.image,
        price: i.price,
        price2: i.price2
      }))
    }))
  };
}

/* ------------------------------ cookies / auth ------------------------------ */
function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function setSession(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sess=${auth.make()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${12 * 3600}${secure}`);
}
function clearSession(res) {
  res.setHeader('Set-Cookie', 'sess=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}
function requireAuth(req, res, next) {
  if (auth.valid(cookies(req).sess)) return next();
  res.status(401).json({ error: 'unauthorized' });
}

const attempts = new Map();
function loginBlocked(ip) {
  const rec = attempts.get(ip);
  return rec && rec.n >= 10 && Date.now() - rec.t < 10 * 60 * 1000;
}
function noteFail(ip) {
  const rec = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - rec.t > 10 * 60 * 1000) { rec.n = 0; rec.t = Date.now(); }
  rec.n += 1;
  attempts.set(ip, rec);
}

/* ------------------------------ uploads ------------------------------ */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /^image\/(jpeg|png|webp|gif|avif)$/.test(file.mimetype);
    cb(ok ? null : new Error('only images'), ok);
  }
});

/* ------------------------------ public API ------------------------------ */
app.get('/api/menu', (req, res) => res.json(publicMenu()));

app.post('/api/login', (req, res) => {
  const ip = req.ip || 'x';
  if (loginBlocked(ip)) return res.status(429).json({ error: 'too_many_attempts' });
  if (!auth.checkPassword(req.body && req.body.password)) {
    noteFail(ip);
    return res.status(401).json({ error: 'wrong_password' });
  }
  attempts.delete(ip);
  setSession(res);
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });

app.get('/api/session', (req, res) => res.json({ ok: auth.valid(cookies(req).sess) }));

/* ------------------------------ admin API ------------------------------ */
app.get('/api/admin/menu', requireAuth, (req, res) => res.json(store.get()));

app.patch('/api/settings', requireAuth, (req, res) => {
  const d = store.get();
  if (typeof req.body.brand === 'string') d.brand = str(req.body.brand, 60);
  store.save();
  res.json({ ok: true, brand: d.brand });
});

app.post('/api/sections', requireAuth, (req, res) => {
  const d = store.get();
  const title = str(req.body.title) || 'قسم جديد';
  const section = {
    id: 's_' + uid(),
    slug: uniqueSlug(d, slugify(title)),
    title,
    subtitle: str(req.body.subtitle),
    image: str(req.body.image, 300),
    priceLabels: ['', ''],
    items: []
  };
  d.sections.push(section);
  store.save();
  res.json(section);
});

app.patch('/api/sections/:id', requireAuth, (req, res) => {
  const d = store.get();
  const s = findSection(d, req.params.id);
  if (!s) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};
  if (typeof b.title === 'string' && str(b.title)) {
    s.title = str(b.title);
    s.slug = uniqueSlug(d, slugify(s.title), s.id);
  }
  if (typeof b.subtitle === 'string') s.subtitle = str(b.subtitle, 200);
  if (typeof b.image === 'string') s.image = str(b.image, 300);
  if (Array.isArray(b.priceLabels)) s.priceLabels = [str(b.priceLabels[0], 20), str(b.priceLabels[1], 20)];
  store.save();
  res.json(s);
});

app.delete('/api/sections/:id', requireAuth, (req, res) => {
  const d = store.get();
  const i = d.sections.findIndex((s) => s.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'not_found' });
  d.sections.splice(i, 1);
  store.save();
  res.json({ ok: true });
});

app.post('/api/sections/:id/move', requireAuth, (req, res) => {
  const d = store.get();
  const i = d.sections.findIndex((s) => s.id === req.params.id);
  const dir = req.body && Number(req.body.dir) === 1 ? 1 : -1;
  const j = i + dir;
  if (i < 0 || j < 0 || j >= d.sections.length) return res.json({ ok: false });
  [d.sections[i], d.sections[j]] = [d.sections[j], d.sections[i]];
  store.save();
  res.json({ ok: true });
});

app.post('/api/sections/:id/items', requireAuth, (req, res) => {
  const d = store.get();
  const s = findSection(d, req.params.id);
  if (!s) return res.status(404).json({ error: 'not_found' });
  const item = {
    id: 'i_' + uid(),
    name: str(req.body.name) || 'صنف جديد',
    note: str(req.body.note, 200),
    group: str(req.body.group, 60),
    image: '',
    price: num(req.body.price),
    price2: num(req.body.price2)
  };
  s.items.push(item);
  store.save();
  res.json(item);
});

app.patch('/api/items/:id', requireAuth, (req, res) => {
  const d = store.get();
  const hit = findItem(d, req.params.id);
  if (!hit) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};
  if (typeof b.name === 'string' && str(b.name)) hit.item.name = str(b.name);
  if (typeof b.note === 'string') hit.item.note = str(b.note, 200);
  if (typeof b.group === 'string') hit.item.group = str(b.group, 60);
  if (typeof b.image === 'string') hit.item.image = str(b.image, 300);
  if ('price' in b) hit.item.price = num(b.price);
  if ('price2' in b) hit.item.price2 = num(b.price2);
  store.save();
  res.json(hit.item);
});

app.delete('/api/items/:id', requireAuth, (req, res) => {
  const d = store.get();
  const hit = findItem(d, req.params.id);
  if (!hit) return res.status(404).json({ error: 'not_found' });
  hit.section.items = hit.section.items.filter((x) => x.id !== hit.item.id);
  store.save();
  res.json({ ok: true });
});

app.post('/api/items/:id/move', requireAuth, (req, res) => {
  const d = store.get();
  const hit = findItem(d, req.params.id);
  if (!hit) return res.status(404).json({ error: 'not_found' });
  const arr = hit.section.items;
  const i = arr.findIndex((x) => x.id === hit.item.id);
  const dir = req.body && Number(req.body.dir) === 1 ? 1 : -1;
  const j = i + dir;
  if (j < 0 || j >= arr.length) return res.json({ ok: false });
  [arr[i], arr[j]] = [arr[j], arr[i]];
  store.save();
  res.json({ ok: true });
});

app.post('/api/upload', requireAuth, upload.single('image'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'no_file' });
  try {
    const ext = (path.extname(req.file.originalname) || '.jpg').toLowerCase();
    const name = `${Date.now().toString(36)}-${uid()}${ext}`;
    await media.put(name, req.file.mimetype, req.file.buffer);
    res.json({ url: '/uploads/' + name });
  } catch (e) { next(e); }
});

app.get('/api/export', requireAuth, (req, res) => {
  res.setHeader('Content-Disposition', 'attachment; filename="menu-data.json"');
  res.type('application/json').send(JSON.stringify(store.get(), null, 2));
});

app.post('/api/import', requireAuth, (req, res) => {
  try {
    const next = req.body && req.body.data ? req.body.data : req.body;
    if (!next || !Array.isArray(next.sections)) throw new Error('bad');
    store.replace(next);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: 'bad_data' });
  }
});

app.get('/api/qr', requireAuth, async (req, res) => {
  try {
    const target = String(req.query.url || '').slice(0, 400);
    if (!/^https?:\/\//.test(target)) return res.status(400).json({ error: 'bad_url' });
    const buf = await QRCode.toBuffer(target, {
      type: 'png', width: 640, margin: 1,
      color: { dark: '#2A1A12', light: '#FFFFFF' }
    });
    res.type('png').send(buf);
  } catch (e) {
    res.status(500).json({ error: 'qr_failed' });
  }
});

/* ------------------------------ static + pages ------------------------------ */
app.get('/uploads/:name', async (req, res, next) => {
  try {
    const hit = await media.get(req.params.name);
    if (!hit) return res.status(404).end();
    res.set('Content-Type', hit.mime);
    res.set('Cache-Control', 'public, max-age=2592000, immutable');
    res.send(hit.buf);
  } catch (e) { next(e); }
});
app.use(express.static(path.join(ROOT, 'public'), { maxAge: process.env.NODE_ENV === 'production' ? '7d' : 0 }));

app.get('/admin', (req, res) => res.sendFile(path.join(ROOT, 'public', 'admin.html')));
app.get('/s/:slug', (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));
app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));

app.use((req, res) => res.status(404).sendFile(path.join(ROOT, 'public', 'index.html')));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err && err.message === 'only images' ? 400 : 500;
  res.status(status).json({ error: err.message || 'server_error' });
});

(async () => {
  if (durable) {
    const label = gh.enabled ? 'github' : 'postgres';
    let lastErr = null;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const remote = await durable.load();
        if (remote) {
          store.replace(remote);
          console.log(`data: ${label} (loaded)`);
        } else {
          store.get();
          await durable.save(store.get());
          console.log(`data: ${label} (seeded from data/seed.json)`);
        }
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        console.error(`${label} connect failed (attempt ${attempt}):`, e.message);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    if (lastErr) {
      console.error('could not reach the durable store, exiting');
      process.exit(1);
    }
  } else {
    store.get();
    console.log(`data: ${store.file} (no durable store configured)`);
  }

  app.listen(PORT, () => {
    console.log(`menu app on http://localhost:${PORT}`);
    console.log(`admin: http://localhost:${PORT}/admin`);
  });

  const bye = async () => { try { await durable.flush(); } catch (e) {} process.exit(0); };
  process.on('SIGTERM', bye);
  process.on('SIGINT', bye);
})();
