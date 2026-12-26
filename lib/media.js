'use strict';
// Uploaded images: kept in whichever durable store is configured (GitHub repo or
// Postgres), falling back to the local disk when there is no durable store.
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

module.exports = function createMedia(dir, backends) {
  const stores = (backends || []).filter(Boolean);
  return {
    async put(name, mime, buf) {
      if (stores.length) {
        await stores[0].putUpload(name, mime, buf);
        return;
      }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), buf);
    },
    async get(name) {
      const clean = safeName(name);
      if (!clean) return null;
      for (const s of stores) {
        const row = await s.getUpload(clean);
        if (row && row.data) return { mime: mimeOf(clean), buf: Buffer.from(row.data, 'base64') };
      }
      try {
        const buf = fs.readFileSync(path.join(dir, clean));
        return { mime: mimeOf(clean), buf };
      } catch (e) { /* not on disk */ }
      return null;
    },
  };
};
