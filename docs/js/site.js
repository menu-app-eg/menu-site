(function () {
  'use strict';

  var app = document.getElementById('app');
  var state = { menu: null, route: { name: 'home', slug: null }, q: '' };

  var ICON_SEARCH = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>';
  var ICON_GLASS = '<svg viewBox="0 0 24 24"><path d="M6 4h12l-1.6 14.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8L6 4z"></path><path d="M6.6 9h10.8"></path></svg>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function n(x) { return x == null ? '' : String(x); }

  function priceHTML(it) {
    var p1 = it.price, p2 = it.price2;
    if (p1 == null && p2 == null) {
      if (it.note && /موسم/.test(it.note)) return '<span class="pr season">حسب الموسم</span>';
      return '';
    }
    if (p1 != null && p2 != null) return '<span class="pr">' + p1 + '<i>/</i>' + p2 + '</span>';
    return '<span class="pr">' + (p1 != null ? p1 : p2) + '</span>';
  }

  function noteHTML(it) {
    if (!it.note) return '';
    if (it.price == null && it.price2 == null && /موسم/.test(it.note)) return '';
    return '<small>' + esc(it.note) + '</small>';
  }

  function brandName() { return (state.menu && state.menu.brand) || ''; }

  function topBar(backHref) {
    var brand = brandName();
    return '<header class="top"><div class="top-in">' +
      (backHref ? '<a class="back" href="' + backHref + '" data-link>' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>' +
        'كل الأقسام</a><span class="spacer"></span>' : '') +
      '<div class="brand"><span class="mark">' + ICON_GLASS + '</span>' + esc(brand || 'المنيو') + '</div>' +
      '</div></header>';
  }

  function footer() {
    return '<footer class="foot"><p>كل الأسعار بالجنيه المصري · الأسعار قابلة للتغيير</p></footer>';
  }

  /* ---------------- home ---------------- */
  function renderHome() {
    var m = state.menu;
    var brand = brandName();
    var heroArt = ['juices', 'cocktail', 'mango'].map(function (k) {
      return '<img src="img/sections/' + k + '.jpg" alt="">';
    }).join('');

    app.innerHTML = topBar(null) +
      '<main class="wrap">' +
      '<section class="hero">' +
        '<div class="hero-txt">' +
          '<p class="eyebrow">' + (brand ? 'المنيو' : 'قائمة المشروبات والحلويات') + '</p>' +
          '<h1>' + esc(brand || 'المنيو') + '</h1>' +
          '<p class="sub">عصائر طبيعية · ميلك شيك · آيس كريم · حلويات</p>' +
        '</div>' +
        '<div class="hero-art">' + heroArt + '</div>' +
      '</section>' +
      '<div class="searchbar"><span class="ico">' + ICON_SEARCH + '</span>' +
        '<input id="q" type="search" inputmode="search" placeholder="دوّر على قسم أو صنف…" value="' + esc(state.q) + '"></div>' +
      '<nav class="chips" id="chips"></nav>' +
      '<div id="list"></div>' +
      footer() +
      '</main>';

    paintChips();
    paintHomeList();
    document.title = brand || 'المنيو';
  }

  function paintChips() {
    var chips = document.getElementById('chips');
    if (!chips) return;
    chips.innerHTML = state.menu.sections.map(function (s) {
      return '<a class="chip" href="#/s/' + encodeURIComponent(s.slug) + '" data-link>' + esc(s.title) + '</a>';
    }).join('');
  }

  function paintHomeList() {
    var list = document.getElementById('list');
    if (!list) return;
    var q = state.q.trim();
    var sections = state.menu.sections;

    if (q) {
      var hits = [];
      sections.forEach(function (s) {
        s.items.forEach(function (it) {
          if (it.name.indexOf(q) > -1 || (it.note || '').indexOf(q) > -1) hits.push({ s: s, it: it });
        });
      });
      var secHits = sections.filter(function (s) { return s.title.indexOf(q) > -1; });

      var html = '';
      if (secHits.length) {
        html += '<div class="res-head"><h2>أقسام</h2><span>' + secHits.length + '</span></div>';
        html += '<div class="grid">' + secHits.map(cardHTML).join('') + '</div>';
      }
      if (hits.length) {
        html += '<div class="res-head"><h2>أصناف</h2><span>' + hits.length + ' نتيجة</span></div>';
        html += '<div>' + hits.slice(0, 60).map(function (h) {
          return '<a class="hit" href="#/s/' + encodeURIComponent(h.s.slug) + '" data-link>' +
            '<span class="nm"><b>' + esc(h.it.name) + '</b><small>' + esc(h.s.title) + '</small></span>' +
            priceHTML(h.it) + '</a>';
        }).join('') + '</div>';
      }
      if (!html) html = '<div class="empty">مفيش حاجة بالاسم ده… جرّب كلمة تانية</div>';
      list.innerHTML = html;
      return;
    }

    list.innerHTML = '<div class="grid">' + sections.map(cardHTML).join('') + '</div>';
  }

  function cardHTML(s) {
    var count = s.items.length;
    var min = null;
    s.items.forEach(function (i) {
      var v = i.price != null ? i.price : i.price2;
      if (v != null && (min == null || v < min)) min = v;
    });
    return '<a class="card" href="#/s/' + encodeURIComponent(s.slug) + '" data-link>' +
      '<span class="ph"><img src="' + esc(s.image) + '" alt="" loading="lazy" decoding="async"></span>' +
      '<span class="arrow">' +
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>' +
      '</span>' +
      '<span class="body"><h3>' + esc(s.title) + '</h3>' +
      '<span class="meta">' + count + ' صنف' + (min != null ? ' · من <b>' + min + '</b>' : '') + '</span></span>' +
      '</a>';
  }

  /* ---------------- section ---------------- */
  function currentSection() {
    if (state.route.name !== 'section') return null;
    return state.menu.sections.filter(function (s) { return s.slug === state.route.slug; })[0] || null;
  }

  function renderSection() {
    var s = currentSection();
    if (!s) { renderHome(); return; }
    var brand = brandName();

    app.innerHTML = topBar('/') +
      '<main class="wrap">' +
      '<section class="sec-head">' +
        '<img src="' + esc(s.image) + '" alt="">' +
        '<div class="in"><h1>' + esc(s.title) + '</h1>' +
          (s.subtitle ? '<p>' + esc(s.subtitle) + '</p>' : '') +
          '<span class="pill">' + s.items.length + ' صنف</span>' +
        '</div>' +
      '</section>' +
      '<div class="searchbar"><span class="ico">' + ICON_SEARCH + '</span>' +
        '<input id="q" type="search" inputmode="search" placeholder="دوّر في ' + esc(s.title) + '…" value="' + esc(state.q) + '"></div>' +
      '<div id="list"></div>' +
      footer() +
      '</main>';

    paintSectionList();
    document.title = (brand ? brand + ' · ' : '') + s.title;
  }

  function paintSectionList() {
    var list = document.getElementById('list');
    var s = currentSection();
    if (!list || !s) return;
    var q = state.q.trim();
    var items = q ? s.items.filter(function (i) {
      return i.name.indexOf(q) > -1 || (i.note || '').indexOf(q) > -1 || (i.group || '').indexOf(q) > -1;
    }) : s.items;

    if (!items.length) {
      list.innerHTML = '<div class="empty">مفيش صنف بالاسم ده في ' + esc(s.title) + '</div>';
      return;
    }

    var html = '<ul class="items">';
    var lastGroup = null;
    items.forEach(function (it) {
      if (it.group && it.group !== lastGroup) {
        html += '<li class="grp">' + esc(it.group) + '</li>';
      }
      lastGroup = it.group || lastGroup;
      html += '<li class="item">' +
        (it.image ? '<img class="thumb" src="' + esc(it.image) + '" alt="" loading="lazy">' : '') +
        '<span class="nm"><b>' + esc(it.name) + '</b>' + noteHTML(it) + '</span>' +
        priceHTML(it) +
        '</li>';
    });
    html += '</ul>';
    list.innerHTML = html;
  }

  /* ---------------- router ---------------- */
  function routeFromPath() {
    var h = (location.hash || '').replace(/^#/, '');
    var m = /^\/s\/(.+)$/.exec(h);
    if (m) return { name: 'section', slug: decodeURIComponent(m[1]) };
    return { name: 'home', slug: null };
  }

  function render() {
    if (state.route.name === 'section') renderSection();
    else renderHome();
  }

  function navigate(path, push) {
    state.route = routeFromPath(path);
    state.q = '';
    if (push) {
      var h = path === '/' ? '#' : (path.charAt(0) === '#' ? path : '#' + path);
      if (location.hash !== h) { location.hash = h; }
    }
    render();
    window.scrollTo(0, 0);
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-link]');
    if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(a.getAttribute('href'), true);
  });

  document.addEventListener('input', function (e) {
    if (!e.target || e.target.id !== 'q') return;
    state.q = e.target.value;
    if (state.route.name === 'section') paintSectionList();
    else paintHomeList();
  });

  window.addEventListener('hashchange', function () {
    state.route = routeFromPath();
    state.q = '';
    render();
  });

  fetch('data/menu.json?t=' + Date.now(), { cache: 'no-store', headers: { accept: 'application/json' } })
    .then(function (r) { return r.json(); })
    .then(function (menu) {
      state.menu = menu;
      state.route = routeFromPath();
      render();
    })
    .catch(function () {
      app.innerHTML = '<div class="empty">مش قادر أحمل المنيو دلوقتي… حدّث الصفحة.</div>';
    });
})();
