(function () {
  'use strict';

  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');
  var state = { data: null, open: {}, qrUrl: location.origin };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var toastTimer;
  function toast(msg, bad) {
    toastEl.textContent = msg;
    toastEl.className = 'toast on' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = 'toast'; }, 1800);
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ accept: 'application/json' }, opts.headers || {});
    if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string') {
      headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    opts.headers = headers;
    return fetch(path, opts).then(function (r) {
      if (r.status === 401) { renderLogin(); throw new Error('unauthorized'); }
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || 'error');
        return j;
      });
    });
  }

  /* ---------------- login ---------------- */
  function renderLogin() {
    app.innerHTML =
      '<div class="login-wrap"><form class="login" id="login">' +
        '<h1>لوحة التحكم</h1>' +
        '<p>ادخل كلمة السر عشان تعدّل المنيو</p>' +
        '<input id="pw" type="password" placeholder="كلمة السر" autocomplete="current-password" autofocus>' +
        '<button type="submit">دخول</button>' +
        '<p class="err" id="err"></p>' +
      '</form></div>';
    var form = document.getElementById('login');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var pw = document.getElementById('pw').value;
      document.getElementById('err').textContent = '';
      api('/api/login', { method: 'POST', body: { password: pw } })
        .then(load)
        .catch(function (err) {
          document.getElementById('err').textContent =
            err.message === 'too_many_attempts' ? 'محاولات كتير، استنى 10 دقايق' :
            err.message === 'wrong_password' ? 'كلمة السر غلط' : 'حصلت مشكلة، جرّب تاني';
        });
    });
  }

  /* ---------------- data ---------------- */
  function load() {
    return api('/api/admin/menu').then(function (d) {
      state.data = d;
      renderDash();
    }).catch(function () {});
  }

  /* ---------------- dashboard ---------------- */
  function renderDash() {
    var d = state.data;
    app.innerHTML =
      '<div class="wrap">' +
        '<div class="top"><div class="top-in">' +
          '<h1>لوحة التحكم</h1><span class="sp"></span>' +
          '<a class="btn sm" href="/" target="_blank" rel="noopener">شوف الموقع</a>' +
          '<button class="btn sm ghost" id="logout">خروج</button>' +
        '</div></div>' +

        '<div class="card">' +
          '<h2>إعدادات عامة</h2>' +
          '<p class="hint">أي تعديل بتعمله هنا بيظهر للناس على طول، واللينك والـ QR ما بيتغيروش.</p>' +
          '<div class="row">' +
            '<div class="field"><label>اسم المحل (اختياري — سيبُه فاضي لو مش عايز اسم)</label>' +
              '<input id="brand" value="' + esc(d.brand || '') + '" placeholder="مثال: كافيه الواحة"></div>' +
          '</div>' +
          '<div class="divider"></div>' +
          '<div class="qr">' +
            '<img id="qrimg" alt="QR" src="/api/qr?url=' + encodeURIComponent(state.qrUrl) + '">' +
            '<div class="qrin">' +
              '<div class="field"><label>لينك الموقع (اللي بيتحول لـ QR)</label>' +
                '<input id="qrurl" value="' + esc(state.qrUrl) + '"></div>' +
              '<div class="row">' +
                '<button class="btn sm primary" id="qrgo">اعمل QR</button>' +
                '<a class="btn sm" id="qrdl" download="menu-qr.png" href="#">نزّل الصورة</a>' +
              '</div>' +
              '<p class="tip">اطبع الصورة دي وحطها على الترابيزة. اللينك ما بيتغيرش مهما عدّلت في المنيو.</p>' +
            '</div>' +
          '</div>' +
          '<div class="divider"></div>' +
          '<div class="row">' +
            '<a class="btn sm" href="/api/export" download="menu-data.json">نزّل نسخة من البيانات</a>' +
            '<label class="btn sm">استرجع نسخة<input type="file" id="importfile" accept="application/json" hidden></label>' +
          '</div>' +
          '<p class="tip">النسخة الاحتياطية مهمة لو الاستضافة المجانية بتصفّر الملفات بعد إعادة النشر.</p>' +
        '</div>' +

        '<div class="card">' +
          '<h2>الأقسام</h2>' +
          '<p class="hint">' + d.sections.length + ' قسم · ' + countItems() + ' صنف</p>' +
          '<div id="sections"></div>' +
          '<button class="btn primary" id="addsection" style="margin-top:6px">+ قسم جديد</button>' +
        '</div>' +
      '</div>';

    paintSections();
    document.getElementById('logout').addEventListener('click', function () {
      api('/api/logout', { method: 'POST' }).then(renderLogin);
    });
    document.getElementById('addsection').addEventListener('click', function () {
      var title = prompt('اسم القسم الجديد؟', 'قسم جديد');
      if (!title) return;
      api('/api/sections', { method: 'POST', body: { title: title } })
        .then(function (s) { state.open[s.id] = true; return load(); })
        .then(function () { toast('تم إضافة القسم'); });
    });
    bindSettings();
  }

  function countItems() {
    return state.data.sections.reduce(function (a, s) { return a + s.items.length; }, 0);
  }

  function bindSettings() {
    var brand = document.getElementById('brand');
    brand.addEventListener('change', function () {
      api('/api/settings', { method: 'PATCH', body: { brand: brand.value } })
        .then(function () { toast('تم الحفظ'); });
    });

    var url = document.getElementById('qrurl');
    function paintQR() {
      var u = url.value.trim();
      if (!/^https?:\/\//.test(u)) { toast('اللينك لازم يبدأ بـ http', true); return; }
      state.qrUrl = u;
      var src = '/api/qr?url=' + encodeURIComponent(u);
      document.getElementById('qrimg').src = src;
      document.getElementById('qrdl').href = src;
    }
    document.getElementById('qrgo').addEventListener('click', paintQR);
    url.addEventListener('keydown', function (e) { if (e.key === 'Enter') paintQR(); });

    document.getElementById('importfile').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(reader.result);
          if (!confirm('هيتم استبدال كل البيانات الحالية بالنسخة دي. متأكد؟')) return;
          api('/api/import', { method: 'POST', body: { data: parsed } })
            .then(load).then(function () { toast('تم الاسترجاع'); });
        } catch (err) { toast('الملف مش صالح', true); }
      };
      reader.readAsText(f);
    });
  }

  function paintSections() {
    var host = document.getElementById('sections');
    host.innerHTML = state.data.sections.map(function (s, si) {
      var open = !!state.open[s.id];
      return '<details class="sec" data-id="' + s.id + '"' + (open ? ' open' : '') + '>' +
        '<summary>' +
          '<span class="c">' + s.items.length + '</span>' +
          '<span class="t">' + esc(s.title) + '</span>' +
          '<span class="mini">' +
            '<button data-act="sec-up" title="فوق"' + (si === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button data-act="sec-down" title="تحت"' + (si === state.data.sections.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '<button data-act="sec-del" title="حذف">×</button>' +
          '</span>' +
        '</summary>' +
        '<div class="body">' +
          '<div class="row" style="margin-top:12px">' +
            '<div class="field"><label>اسم القسم</label><input data-sec-field="title" value="' + esc(s.title) + '"></div>' +
            '<div class="field"><label>سطر تحت الاسم</label><input data-sec-field="subtitle" value="' + esc(s.subtitle) + '" placeholder="اختياري"></div>' +
          '</div>' +
          '<div class="row" style="margin-top:10px">' +
            '<div class="field"><label>صورة القسم</label><input data-sec-field="image" value="' + esc(s.image) + '"></div>' +
            '<label class="btn sm" style="margin-top:18px">ارفع صورة<input type="file" accept="image/*" data-upload="' + s.id + '" hidden></label>' +
          '</div>' +
          '<div class="row" style="margin-top:10px;align-items:flex-end">' +
            '<img class="thumb-preview" src="' + esc(s.image) + '" alt="" style="width:72px;height:72px;border-radius:10px;object-fit:cover;border:1px solid var(--line)">' +
            '<div class="field narrow"><label>تسمية السعر ١</label><input data-sec-price="0" value="' + esc(s.priceLabels[0] || '') + '" placeholder="اختياري"></div>' +
            '<div class="field narrow"><label>تسمية السعر ٢</label><input data-sec-price="1" value="' + esc(s.priceLabels[1] || '') + '" placeholder="اختياري"></div>' +
          '</div>' +
          '<div class="items-head"><h3>الأصناف</h3>' +
            '<button class="btn sm primary" data-act="item-add">+ صنف</button></div>' +
          '<table class="items"><thead><tr>' +
            '<th>الصنف</th><th>المجموعة</th><th>تفاصيل</th><th>السعر</th><th>سعر ٢</th><th></th>' +
          '</tr></thead><tbody>' +
          s.items.map(function (it) {
            return '<tr data-item="' + it.id + '">' +
              '<td><input data-item-field="name" value="' + esc(it.name) + '"></td>' +
              '<td><input data-item-field="group" value="' + esc(it.group) + '" placeholder="—"></td>' +
              '<td><input data-item-field="note" value="' + esc(it.note) + '" placeholder="—"></td>' +
              '<td class="p"><input data-item-field="price" value="' + esc(it.price == null ? '' : it.price) + '" inputmode="numeric"></td>' +
              '<td class="p"><input data-item-field="price2" value="' + esc(it.price2 == null ? '' : it.price2) + '" inputmode="numeric"></td>' +
              '<td class="a"><div class="mini">' +
                '<button data-act="item-up">↑</button>' +
                '<button data-act="item-down">↓</button>' +
                '<button data-act="item-del">×</button>' +
              '</div></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table>' +
          (s.items.length ? '' : '<p class="tip">مفيش أصناف في القسم ده لسه.</p>') +
        '</div>' +
      '</details>';
    }).join('');

    host.querySelectorAll('details.sec').forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (d.open) state.open[d.dataset.id] = true; else delete state.open[d.dataset.id];
      });
    });
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.dataset.act;
    var details = btn.closest('details.sec');
    var secId = details && details.dataset.id;
    var row = btn.closest('tr[data-item]');
    var itemId = row && row.dataset.item;

    if (act === 'item-add') {
      e.preventDefault();
      api('/api/sections/' + secId + '/items', { method: 'POST', body: { name: 'صنف جديد', price: null } })
        .then(load).then(function () { toast('تم إضافة صنف'); });
      return;
    }
    if (act === 'sec-up' || act === 'sec-down') {
      e.preventDefault(); e.stopPropagation();
      api('/api/sections/' + secId + '/move', { method: 'POST', body: { dir: act === 'sec-down' ? 1 : -1 } }).then(load);
      return;
    }
    if (act === 'sec-del') {
      e.preventDefault(); e.stopPropagation();
      if (!confirm('تحذف القسم ده وكل أصنافه؟')) return;
      api('/api/sections/' + secId, { method: 'DELETE' }).then(load).then(function () { toast('تم الحذف'); });
      return;
    }
    if (act === 'item-up' || act === 'item-down') {
      api('/api/items/' + itemId + '/move', { method: 'POST', body: { dir: act === 'item-down' ? 1 : -1 } }).then(load);
      return;
    }
    if (act === 'item-del') {
      if (!confirm('تحذف الصنف ده؟')) return;
      api('/api/items/' + itemId, { method: 'DELETE' }).then(load).then(function () { toast('تم الحذف'); });
      return;
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;

    if (t.matches('[data-item-field]')) {
      var row = t.closest('tr[data-item]');
      var body = {};
      body[t.dataset.itemField] = t.value;
      api('/api/items/' + row.dataset.item, { method: 'PATCH', body: body })
        .then(function () { toast('تم الحفظ'); })
        .catch(function () { toast('مش قادر أحفظ', true); });
      return;
    }

    if (t.matches('[data-sec-field]')) {
      var details = t.closest('details.sec');
      var body2 = {};
      body2[t.dataset.secField] = t.value;
      api('/api/sections/' + details.dataset.id, { method: 'PATCH', body: body2 })
        .then(function (s) {
          if (t.dataset.secField === 'title') {
            details.querySelector('summary .t').textContent = s.title;
          }
          if (t.dataset.secField === 'image') {
            var img = details.querySelector('.thumb-preview');
            if (img) img.src = s.image;
          }
          toast('تم الحفظ');
        })
        .catch(function () { toast('مش قادر أحفظ', true); });
      return;
    }

    if (t.matches('[data-sec-price]')) {
      var d2 = t.closest('details.sec');
      var idx = Number(t.dataset.secPrice);
      var sec = state.data.sections.filter(function (s) { return s.id === d2.dataset.id; })[0];
      var labels = [sec.priceLabels[0] || '', sec.priceLabels[1] || ''];
      labels[idx] = t.value;
      api('/api/sections/' + sec.id, { method: 'PATCH', body: { priceLabels: labels } })
        .then(function () { toast('تم الحفظ'); });
      return;
    }

    if (t.matches('[data-upload]')) {
      var f = t.files && t.files[0];
      if (!f) return;
      var fd = new FormData();
      fd.append('image', f);
      toast('بيرفع الصورة…');
      api('/api/upload', { method: 'POST', body: fd })
        .then(function (res) {
          return api('/api/sections/' + t.dataset.upload, { method: 'PATCH', body: { image: res.url } });
        })
        .then(function (s) {
          var d3 = document.querySelector('details.sec[data-id="' + s.id + '"]');
          if (d3) {
            d3.querySelector('[data-sec-field="image"]').value = s.image;
            var img = d3.querySelector('.thumb-preview');
            if (img) img.src = s.image;
          }
          toast('تم رفع الصورة');
        })
        .catch(function () { toast('الرفع فشل', true); });
      return;
    }
  });

  /* ---------------- start ---------------- */
  api('/api/session').then(function (s) {
    if (s && s.ok) load(); else renderLogin();
  }).catch(renderLogin);
})();
