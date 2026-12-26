'use strict';
// Uploaded images: on a persistent disk when there is one, otherwise in Postgres.
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
};

function mimeOf(name) {
  return MIME[path.extname(name).toLowerCase()] || 'application/octet-stream';
}

function safeName(name) {
  return /^[a-z0-9][a-z0-9._-]{0,120}$/i.test(name) ? name : null;
}

module.exports = function createMedia(dir, pg) {
  return {
    async put(name, mime, buf) {
      if (pg && pg.enabled) {
        await pg.putUpload(name, mime, buf.toString('base64'));
        return;
      }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), buf);
    },
    async get(name) {
      const clean = safeName(name);
      if (!clean) return null;
      const f = path.join(dir, clean);
      try {
        const buf = fs.readFileSync(f);
        return { mime: mimeOf(clean), buf };
      } catch (e) { /* not on disk */ }
      if (pg && pg.enabled) {
        const row = await pg.getUpload(clean);
        if (row) return { mime: row.mime, buf: Buffer.from(row.data, 'base64') };
      }
      return null;
    },
  };
};
