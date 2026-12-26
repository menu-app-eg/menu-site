'use strict';
const fs = require('node:fs');
const path = require('node:path');

function normalize(data) {
  if (!data || typeof data !== 'object') throw new Error('bad data');
  data.brand = typeof data.brand === 'string' ? data.brand : '';
  data.sections = Array.isArray(data.sections) ? data.sections : [];
  data.sections.forEach((s, si) => {
    s.id = s.id || 'sec_' + si;
    s.title = String(s.title || 'قسم');
    s.slug = String(s.slug || s.id);
    s.subtitle = String(s.subtitle || '');
    s.image = String(s.image || '');
    s.priceLabels = Array.isArray(s.priceLabels) ? [String(s.priceLabels[0] || ''), String(s.priceLabels[1] || '')] : ['', ''];
    s.items = Array.isArray(s.items) ? s.items : [];
    s.items.forEach((it, ii) => {
      it.id = it.id || s.id + '_' + ii;
      it.name = String(it.name || '');
      it.note = String(it.note || '');
      it.group = String(it.group || '');
      it.image = String(it.image || '');
      it.price = it.price === null || it.price === undefined || it.price === '' ? null : Number(it.price);
      it.price2 = it.price2 === null || it.price2 === undefined || it.price2 === '' ? null : Number(it.price2);
    });
  });
  return data;
}

module.exports = function createStore(dbFile, seedFile, hooks) {
  let data = null;
  const onSave = hooks && hooks.onSave;

  function persist() {
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
    const tmp = dbFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, dbFile);
  }

  function get() {
    if (data) return data;
    try {
      data = normalize(JSON.parse(fs.readFileSync(dbFile, 'utf8')));
    } catch (e) {
      data = normalize(JSON.parse(fs.readFileSync(seedFile, 'utf8')));
      persist();
    }
    return data;
  }

  function save() {
    get(); data.updatedAt = new Date().toISOString(); persist();
    if (onSave) onSave(data);
  }
  function replace(next) {
    data = normalize(next); data.updatedAt = new Date().toISOString(); persist();
    if (onSave) onSave(data);
  }

  return { get, save, replace, file: dbFile };
};
