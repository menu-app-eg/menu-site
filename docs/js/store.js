/* Static admin backend: the menu document lives in the GitHub repo, and this
   module plays the part the Express API played on the server. */
window.MENU_ADMIN = (function () {
  'use strict';

  var OWNER = 'yhyyalnahl-ai';
  var REPO = 'menu-site';
  var BRANCH = 'main';
  var API = 'https://api.github.com';
  var MENU_PATH = 'docs/data/menu.json';
  var LOCK_URL = 'data/lock.json';   // browser path (the site root is docs/)
  var UPLOAD_DIR = 'docs/img/uploads';

  var token = null;
  var doc = null;
  var sha = null;
  var queue = Promise.resolve();

  /* ---------- helpers ---------- */
  function b64ToBuf(b64) {
    var bin = atob(b64);
    var buf = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return buf;
  }
  function bufToB64(buf) {
    var bytes = new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s);
  }
  function uid() {
    return Math.random().toString(16).slice(2, 8) + Date.now().toString(36).slice(-4);
  }
  function str(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max || 120);
  }
  function num(v) {
    if (v === '' || v == null) return null;
    var n = Number(String(v).replace(/[^\d.-]/g, ''));
    return isFinite(n) ? n : null;
  }
  function slugify(t) {
    return String(t || '').trim().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 60) || ('sec-' + uid());
  }
  function normImage(v) {
    v = String(v || '');
    if (v.indexOf('/uploads/') === 0) return 'img/uploads/' + v.slice(9);
    if (v.charAt(0) === '/') return v.slice(1);
    return v;
  }
  function normalizeDoc(d) {
    d.brand = typeof d.brand === 'string' ? d.brand : '';
    d.sections = Array.isArray(d.sections) ? d.sections : [];
    d.sections.forEach(function (s, si) {
      s.id = s.id || 'sec_' + si;
      s.title = String(s.title || 'قسم');
      s.slug = String(s.slug || s.id);
      s.subtitle = String(s.subtitle || '');
      s.image = normImage(s.image);
      s.priceLabels = Array.isArray(s.priceLabels) ? [String(s.priceLabels[0] || ''), String(s.priceLabels[1] || '')] : ['', ''];
      s.items = Array.isArray(s.items) ? s.items : [];
      s.items.forEach(function (it, ii) {
        it.id = it.id || s.id + '_' + ii;
        it.name = String(it.name || '');
        it.note = String(it.note || '');
        it.group = String(it.group || '');
        it.image = normImage(it.image);
        it.price = it.price === '' || it.price == null ? null : Number(it.price);
        it.price2 = it.price2 === '' || it.price2 == null ? null : Number(it.price2);
      });
    });
    return d;
  }

  /* ---------- github ---------- */
  function headers() {
    return {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json'
    };
  }
  function ghRead(path) {
    var url = API + '/repos/' + OWNER + '/' + REPO + '/contents/' + path + '?ref=' + BRANCH + '&t=' + Date.now();
    return fetch(url, { headers: headers(), cache: 'no-store' }).then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('auth');
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('read_' + r.status);
      return r.json();
    });
  }
  function ghWrite(path, base64, message, fileSha) {
    var body = { message: message, content: base64, branch: BRANCH };
    if (fileSha) body.sha = fileSha;
    return fetch(API + '/repos/' + OWNER + '/' + REPO + '/contents/' + path, {
      method: 'PUT', headers: headers(), body: JSON.stringify(body)
    }).then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('auth');
      if (!r.ok) {
        var e = new Error('write_' + r.status);
        e.status = r.status;
        throw e;
      }
      return r.json();
    });
  }

  function loadMenu() {
    return ghRead(MENU_PATH).then(function (f) {
      if (!f) throw new Error('no_menu');
      sha = f.sha;
      doc = normalizeDoc(JSON.parse(decodeURIComponent(escape(atob(f.content.replace(/\s/g, ''))))));
      return doc;
    });
  }

  function persist(message) {
    queue = queue.then(function () {
      var body = JSON.stringify(doc, null, 1);
      return ghWrite(MENU_PATH, bufToB64(new TextEncoder().encode(body)), message, sha)
        .then(function (res) { sha = res.content.sha; })
        .catch(function (e) {
          if (e.status !== 409) throw e;
          return ghRead(MENU_PATH).then(function (f) {
            sha = f.sha;
            return ghWrite(MENU_PATH, bufToB64(new TextEncoder().encode(body)), message, sha);
          }).then(function (res) { sha = res.content.sha; });
        });
    });
    return queue;
  }

  /* ---------- unlock ---------- */
  function unlock(password) {
    return fetch(LOCK_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (lock) {
        var enc = new TextEncoder();
        return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
          .then(function (km) {
            return crypto.subtle.deriveKey(
              { name: 'PBKDF2', salt: b64ToBuf(lock.salt), iterations: lock.iter || 250000, hash: 'SHA-256' },
              km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
          })
          .then(function (key) {
            return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(lock.iv) }, key, b64ToBuf(lock.ct));
          })
          .then(function (pt) { return new TextDecoder().decode(pt); })
          .catch(function () { throw new Error('wrong_password'); });
      });
  }

  function start(tok) {
    token = tok;
    return ghRead(MENU_PATH).then(function (f) {
      if (!f) throw new Error('auth');
      return true;
    }).catch(function () { throw new Error('wrong_password'); });
  }

  /* ---------- upload ---------- */
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1400;
        var w = img.naturalWidth, h = img.naturalHeight;
        var scale = Math.min(1, max / Math.max(w, h));
        var cw = Math.round(w * scale), ch = Math.round(h * scale);
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        c.getContext('2d').drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        c.toBlob(function (blob) { resolve(blob); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('bad_image')); };
      img.src = url;
    });
  }

  function upload(file) {
    return shrink(file).then(function (blob) {
      return blob.arrayBuffer().then(function (buf) {
        var name = Date.now().toString(36) + '-' + uid() + '.jpg';
        return ghWrite(UPLOAD_DIR + '/' + name, bufToB64(buf), 'menu: image ' + name, null)
          .then(function () { return { url: 'img/uploads/' + name }; });
      });
    });
  }

  /* ---------- routes ---------- */
  function findSection(id) {
    return doc.sections.filter(function (s) { return s.id === id; })[0];
  }
  function findItem(id) {
    for (var i = 0; i < doc.sections.length; i++) {
      var s = doc.sections[i];
      for (var j = 0; j < s.items.length; j++) if (s.items[j].id === id) return { s: s, it: s.items[j], i: j };
    }
    return null;
  }
  function move(arr, idx, dir) {
    var to = dir === 'up' ? idx - 1 : idx + 1;
    if (to < 0 || to >= arr.length) return false;
    var t = arr[idx]; arr[idx] = arr[to]; arr[to] = t;
    return true;
  }

  function route(path, method, body) {
    var m;
    if (path === '/api/login') return Promise.resolve({ ok: true });
    if (path === '/api/logout') { token = null; return Promise.resolve({ ok: true }); }
    if (path === '/api/session') return Promise.resolve({ ok: !!token });
    if (path === '/api/admin/menu') return loadMenu();

    if (path === '/api/settings') {
      doc.brand = str(body.brand, 60);
      return persist('menu: brand').then(function () { return { ok: true, brand: doc.brand }; });
    }
    if (path === '/api/sections' && method === 'POST') {
      var sec = {
        id: 's_' + uid(), slug: slugify(body.title), title: str(body.title) || 'قسم جديد',
        subtitle: str(body.subtitle, 120), image: normImage(body.image),
        priceLabels: ['', ''], items: []
      };
      doc.sections.push(sec);
      return persist('menu: add section').then(function () { return sec; });
    }
    if ((m = /^\/api\/sections\/([^/]+)\/items$/.exec(path)) && method === 'POST') {
      var s1 = findSection(m[1]);
      if (!s1) return Promise.reject(new Error('not_found'));
      var item = {
        id: 'i_' + uid(), name: str(body.name) || 'صنف جديد', note: str(body.note, 200),
        group: str(body.group, 60), image: '', price: num(body.price), price2: num(body.price2)
      };
      s1.items.push(item);
      return persist('menu: add item').then(function () { return item; });
    }
    if ((m = /^\/api\/sections\/([^/]+)\/move$/.exec(path))) {
      var s2 = findSection(m[1]);
      if (!s2) return Promise.reject(new Error('not_found'));
      move(doc.sections, doc.sections.indexOf(s2), body.dir);
      return persist('menu: move section').then(function () { return { ok: true }; });
    }
    if ((m = /^\/api\/sections\/([^/]+)$/.exec(path))) {
      var s3 = findSection(m[1]);
      if (!s3) return Promise.reject(new Error('not_found'));
      if (method === 'DELETE') {
        doc.sections = doc.sections.filter(function (s) { return s.id !== s3.id; });
        return persist('menu: delete section').then(function () { return { ok: true }; });
      }
      ['title', 'subtitle'].forEach(function (k) { if (typeof body[k] === 'string') s3[k] = str(body[k], 120); });
      if (typeof body.image === 'string') s3.image = normImage(body.image);
      if (Array.isArray(body.priceLabels)) s3.priceLabels = [str(body.priceLabels[0], 20), str(body.priceLabels[1], 20)];
      return persist('menu: edit section').then(function () { return s3; });
    }
    if ((m = /^\/api\/items\/([^/]+)\/move$/.exec(path))) {
      var hit = findItem(m[1]);
      if (!hit) return Promise.reject(new Error('not_found'));
      move(hit.s.items, hit.i, body.dir);
      return persist('menu: move item').then(function () { return { ok: true }; });
    }
    if ((m = /^\/api\/items\/([^/]+)$/.exec(path))) {
      var h2 = findItem(m[1]);
      if (!h2) return Promise.reject(new Error('not_found'));
      if (method === 'DELETE') {
        h2.s.items = h2.s.items.filter(function (it) { return it.id !== h2.it.id; });
        return persist('menu: delete item').then(function () { return { ok: true }; });
      }
      var b = body || {};
      if (typeof b.name === 'string' && str(b.name)) h2.it.name = str(b.name);
      if (typeof b.note === 'string') h2.it.note = str(b.note, 200);
      if (typeof b.group === 'string') h2.it.group = str(b.group, 60);
      if (typeof b.image === 'string') h2.it.image = normImage(b.image);
      if ('price' in b) h2.it.price = num(b.price);
      if ('price2' in b) h2.it.price2 = num(b.price2);
      return persist('menu: edit item').then(function () { return h2.it; });
    }
    if (path === '/api/import') {
      doc = normalizeDoc(body.data);
      return persist('menu: import backup').then(function () { return { ok: true }; });
    }
    if (path === '/api/upload') {
      return upload(body.get('image')).then(function (r) { return r; });
    }
    return Promise.reject(new Error('not_found'));
  }

  return {
    api: function (path, opts) {
      opts = opts || {};
      var method = (opts.method || 'GET').toUpperCase();
      var body = opts.body;
      if (body && !(body instanceof FormData) && typeof body === 'string') {
        try { body = JSON.parse(body); } catch (e) { body = {}; }
      }
      return route(path, method, body);
    },
    unlock: unlock,
    start: start,
    loadMenu: loadMenu,
    getDoc: function () { return doc; },
    token: function (v) {
      if (v === undefined) return token;
      token = v;
    }
  };
})();
