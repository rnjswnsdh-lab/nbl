/* =============================================================================
   NBL — 3D 지도 (2026-12-22 · 물건별 추정 매스·실내외 3D 연동 2027-01-01)
   -----------------------------------------------------------------------------
   · MapLibre GL JS 4.7.1(로컬 사본 vendor/maplibre-gl.js) + OpenFreeMap 벡터 타일
     (pilot3d/style.json, 인증키 없음) + 건물 fill-extrusion.
   · 지도 탭의 [🧊 3D] 버튼으로 전체 화면 3D 를 엽니다. 2D 지도에 걸린 물건 목록을
     섹터 색 핀으로 찍고, 핀을 누르면 그 물건의 3D 정보 패널이 열립니다.
   · 물건 상세의 「🧊 3D로 보기」는 opts.focus(키: 'props:log-041')로 그 물건 한 건만 찍고
     카메라를 그 좌표로 옮깁니다. 이때 물건 스펙(연면적·대지·층수·층고·온도·도크)에서
     추정한 풋프린트를 fill-extrusion 매스로 지도 위에 올리고(추정 매스 배지),
     오른쪽 정보 패널에 핵심 스펙과 「📐 실내외 3D 시뮬레이션」 버튼을 띄웁니다.
     버튼을 누르면 NBL3DSim 오버레이가 그 물건의 실제 스펙으로 만든 3D 모델로 열립니다.
   · 면적이 없으면 매스를 만들지 않고 '면적 미확인 — 추정 매스 불가'만 표시합니다.
   ========================================================================== */
(function () {
  'use strict';
  var S = { root: null, map: null, open: false, onPick: null, items: [], sim: null };
  var PY = 3.305785;

  /* ── 우클릭(컨텍스트 메뉴) 위치 안내 (2026-12-31) ───────────────────────
     좌클릭은 등록 자산(핀)만 상세로 가고, 우클릭은 그 지점의 주소·지번과
     카카오맵·로드뷰 링크를 보여 줍니다. 로드뷰는 2D 지도와 같은 NBL_ROADVIEW 모달을 씁니다. */
  var CTX = { el: null, seq: 0, point: null, geo: null };
  function ctxClose() { if (CTX.el) CTX.el.style.display = 'none'; CTX.seq++; }
  function ctxEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function ctxReverse(lat, lng, cb) {
    try {
      if (!(window.kakao && kakao.maps && kakao.maps.services && typeof kakao.maps.services.Geocoder === 'function')) { cb(null, '주소 서비스를 불러오지 못했습니다'); return; }
      if (!CTX.geo) CTX.geo = new kakao.maps.services.Geocoder();
      CTX.geo.coord2Address(lng, lat, function (res, st) {
        if (st === kakao.maps.services.Status.OK && res && res[0]) {
          var a = res[0].address || {}, ra = res[0].road_address || res[0].roadAddress || null;
          cb({ jibun: a.address_name || '', road: (ra && ra.address_name) || '', building: (ra && ra.building_name) || '' }, '');
        } else cb(null, '주소를 확인할 수 없습니다');
      });
    } catch (e) { cb(null, '주소를 확인할 수 없습니다'); }
  }
  function ctxHtml(p) {
    var rows = [];
    if (p.loading) rows.push('<div class="p3ctx-row"><span>주소</span><b>주소를 확인하는 중…</b></div>');
    else {
      if (p.jibun) rows.push('<div class="p3ctx-row"><span>지번</span><b>' + ctxEsc(p.jibun) + '</b></div>');
      if (p.road) rows.push('<div class="p3ctx-row"><span>도로명</span><b>' + ctxEsc(p.road) + '</b></div>');
      if (p.building) rows.push('<div class="p3ctx-row"><span>건물명</span><b>' + ctxEsc(p.building) + '</b></div>');
      if (!p.jibun && !p.road && !p.building) rows.push('<div class="p3ctx-row"><span>주소</span><b>' + ctxEsc(p.note || '주소를 확인할 수 없습니다') + '</b></div>');
    }
    rows.push('<div class="p3ctx-row"><span>좌표</span><b>' + p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) + '</b></div>');
    var nm = p.building || p.jibun || '위치';
    var kakao = 'https://map.kakao.com/link/map/' + encodeURIComponent(nm) + ',' + p.lat + ',' + p.lng;
    return '<div class="p3ctx-head"><b>📍 ' + ctxEsc(p.title || '우클릭 위치') + '</b><button type="button" class="p3ctx-x" data-p3ctxclose aria-label="닫기">×</button></div>' +
      '<div class="p3ctx-rows">' + rows.join('') + '</div>' +
      '<div class="p3ctx-acts">' +
      '<button type="button" class="p3ctx-btn rv" data-p3ctxrv' + (window.NBL_ROADVIEW ? '' : ' disabled') + '>📷 로드뷰</button>' +
      '<a class="p3ctx-btn" href="' + kakao + '" target="_blank" rel="noopener noreferrer">카카오맵 ↗</a>' +
      '</div>';
  }
  function ctxOpen(root, mapEl, lngLat, point) {
    if (!CTX.el) {
      CTX.el = document.createElement('div');
      CTX.el.className = 'p3ctx';
      root.appendChild(CTX.el);
      CTX.el.addEventListener('click', function (ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest('[data-p3ctxclose],[data-p3ctxrv]') : null;
        if (!t) return;
        if (t.hasAttribute('data-p3ctxclose')) { ctxClose(); return; }
        if (t.hasAttribute('data-p3ctxrv')) {
          var p = CTX.point;
          if (p && window.NBL_ROADVIEW) window.NBL_ROADVIEW.open({ lat: p.lat, lng: p.lng, name: p.building || p.jibun || '' });
        }
      });
    }
    var lat = +lngLat.lat, lng = +lngLat.lng;
    if (!isFinite(lat) || !isFinite(lng)) return;
    var seq = ++CTX.seq;
    var p = { lat: lat, lng: lng, title: '우클릭 위치', loading: true, jibun: '', road: '', building: '', note: '' };
    CTX.point = p;
    CTX.el.innerHTML = ctxHtml(p);
    CTX.el.style.display = 'block';
    var rr = root.getBoundingClientRect(), mr = mapEl.getBoundingClientRect();
    var x = (mr.left - rr.left) + point.x + 10, y = (mr.top - rr.top) + point.y + 10;
    var w = CTX.el.offsetWidth, h = CTX.el.offsetHeight;
    if (x + w > rr.width - 8) x = Math.max(8, (mr.left - rr.left) + point.x - w - 10);
    if (y + h > rr.height - 8) y = Math.max(8, rr.height - h - 8);
    CTX.el.style.left = Math.round(x) + 'px'; CTX.el.style.top = Math.round(y) + 'px';
    ctxReverse(lat, lng, function (r, err) {
      if (seq !== CTX.seq) return;
      var np = { lat: lat, lng: lng, title: '우클릭 위치', loading: false,
        jibun: (r && r.jibun) || '', road: (r && r.road) || '', building: (r && r.building) || '', note: err || '' };
      CTX.point = np;
      var keepX = CTX.el.style.left, keepY = CTX.el.style.top;
      CTX.el.innerHTML = ctxHtml(np);
      CTX.el.style.left = keepX; CTX.el.style.top = keepY;
    });
  }

  var COLORS = { '오피스': '#12a06b', '물류': '#2f6fed', '호텔': '#e5484d', '데이터센터': '#8b5cf6', '골프': '#eab308' };
  var LIB_URL = 'vendor/maplibre-gl.js';
  var CSS_URL = 'vendor/maplibre-gl.css';
  var STYLE_URL = 'pilot3d/style.json';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmtInt(v) { return (v == null || !isFinite(+v)) ? '—' : Math.round(+v).toLocaleString('ko-KR'); }
  function fmt1(v) { return (v == null || !isFinite(+v)) ? '—' : (Math.round(+v * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 }); }
  function tempColor(t) {
    if (t === '저온') return '#2f8fd6';
    if (t === '복합') return '#7c3aed';
    if (t === '상온') return '#e08a2e';
    return '#2f6fed';
  }
  function loadLib(cb) {
    if (window.maplibregl) { cb(null); return; }
    if (!document.getElementById('p3css')) {
      var l = document.createElement('link'); l.id = 'p3css'; l.rel = 'stylesheet'; l.href = CSS_URL;
      document.head.appendChild(l);
    }
    var sc = document.createElement('script'); sc.src = LIB_URL;
    sc.onload = function () { cb(null); };
    sc.onerror = function () { cb(new Error('maplibre_load_failed')); };
    document.head.appendChild(sc);
  }

  /* ── 단건 물건 → 추정 풋프린트 폴리곤 (fill-extrusion) ───────────────── */
  function massGeojson(spec, lat, lng) {
    var fp = spec && spec.footprintM2 > 0 ? +spec.footprintM2 : 0;
    if (!(fp > 0)) return null;
    var half = Math.sqrt(fp) / 2;                       /* 정방형 가정 */
    var dLat = half / 110574;
    var dLng = half / (111320 * Math.cos(lat * Math.PI / 180));
    var ring = [[lng - dLng, lat - dLat], [lng + dLng, lat - dLat], [lng + dLng, lat + dLat], [lng - dLng, lat + dLat], [lng - dLng, lat - dLat]];
    var hM = Math.max(3, (spec.floorsAbove || 1) * (spec.fh || 10) + 0.5);
    return {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [ring] },
        properties: { h: hM, color: tempColor(spec.temp), name: spec.name || '' }
      }]
    };
  }
  /* 풋프린트가 화면의 약 40%를 차지하도록 확대 수준 계산 */
  function fitZoom(lat, sideM) {
    if (!(sideM > 0)) return 16.3;
    var targetPx = 220;
    var z = Math.log(78271.52 * Math.cos(lat * Math.PI / 180) * targetPx / sideM) / Math.LN2;
    if (!isFinite(z)) return 16.3;
    return Math.max(15.2, Math.min(19.2, z));
  }

  /* ── 자산 3D 정보 패널 HTML ───────────────────────────────────────────── */
  function panelHTML(p, spec) {
    var rows = [];
    function add(k, v) { if (v != null && String(v).trim() !== '') rows.push([k, String(v).trim()]); }
    add('주소', spec.address || p.sub || '');
    if (spec.gfaM2) add('연면적', fmtInt(spec.gfaPy) + '평 (' + fmtInt(spec.gfaM2) + '㎡)');
    if (spec.landM2) add('대지면적', fmtInt(spec.landPy) + '평 (' + fmtInt(spec.landM2) + '㎡)');
    var flTxt = spec.floorsAbove ? ('지상 ' + spec.floorsAbove + '층' + (spec.floorsBelow ? ' / 지하 ' + spec.floorsBelow + '층' : '') + (spec.grades && spec.grades.floors === '가정' ? ' (가정)' : '')) : '미확인';
    add('층수', flTxt);
    var asm = (spec.assumed || []).join(' ');
    add('층고 · 유효고', (spec.fh ? fmt1(spec.fh) + 'm' : '—') + ' · 유효고 ' + (spec.clearH ? fmt1(spec.clearH) + 'm' : '—') + (asm.indexOf('층고') >= 0 ? ' (가정)' : ''));
    add('도크', spec.docks ? spec.docks + '개' : '미확인');
    add('상온 / 저온', spec.temp ? spec.temp : '미확인');
    add('상태', spec.status || '');
    add('규모', spec.scale || '');

    var badge = '';
    if (spec.grades && spec.grades.area === '실측') badge = '<span class="p3badge mes" title="실측 자료에서 온 치수">실측</span>';
    else if (spec.footprintM2 > 0) badge = '<span class="p3badge est" title="연면적·층수에서 역산한 추정 풋프린트 — 실제 도면 형상이 아닙니다">추정 매스</span>';
    else badge = '<span class="p3badge unk" title="면적이 없어 매스를 만들지 않습니다">면적 미확인</span>';

    var massLine = '';
    if (spec.footprintM2 > 0) {
      var hM = (spec.floorsAbove || 1) * (spec.fh || 10) + 0.5;
      massLine = '건축면적 약 ' + fmtInt(spec.footprintM2 / PY) + '평 (' + fmtInt(spec.footprintM2) + '㎡) · 높이 약 ' + fmt1(hM) + 'm' +
        (spec.floorsBelow ? ' (지하 ' + fmt1(spec.floorsBelow * 3.6) + 'm 별도)' : '');
    } else {
      massLine = '면적 미확인 — 추정 매스를 그리지 않습니다(임의 수치를 만들지 않음).';
    }

    var h = '<div class="p3p-head"><div class="p3p-tt"><b>' + esc(spec.name || p.name || '') + '</b>' +
      '<span class="p3p-sub">' + badge + ' <em>' + esc(p.sub || spec.status || '') + '</em></span></div>' +
      '<button type="button" class="p3p-x" data-p3px aria-label="패널 닫기">×</button></div>';
    h += '<div class="p3p-body">';
    h += '<div class="p3p-rows">';
    rows.forEach(function (r) { h += '<div class="p3p-row"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>'; });
    h += '</div>';
    h += '<div class="p3p-mass"><div class="k">🧊 3D 매스 <span class="tag">' + (spec.footprintM2 > 0 ? '추정' : '불가') + '</span></div><div class="v">' + esc(massLine) + '</div>';
    if (spec.basis && spec.basis.length) h += '<div class="p3p-basis">근거: ' + esc(spec.basis.join(' · ')) + '</div>';
    if (spec.assumed && spec.assumed.length) h += '<div class="p3p-basis warn">가정: ' + esc(spec.assumed.join(' · ')) + '</div>';
    h += '</div>';
    h += '<button type="button" class="p3p-sim" data-p3sim>📐 실내외 3D 시뮬레이션</button>';
    h += '<div class="p3p-foot">실제 도면(CAD) 형상이 아닌 스펙 기반 추정 매스입니다. 도면은 시뮬레이션 화면에서 DXF·이미지로 올릴 수 있습니다.</div>';
    h += '</div>';
    return h;
  }

  function closeSim() {
    if (S.sim) {
      try { S.sim.inst.destroy(); } catch (e) { /* noop */ }
      if (S.sim.ov && S.sim.ov.parentNode) S.sim.ov.parentNode.removeChild(S.sim.ov);
      S.sim = null;
    }
  }
  function openSim(p, spec) {
    if (S.sim) closeSim();
    if (!window.NBL3DSim) { setNote('3D 시뮬레이션 모듈을 불러오지 못했습니다 — 새로 고침해 주세요.'); return; }
    var ov = document.createElement('div');
    ov.className = 'p3sim';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', '실내외 3D 시뮬레이션');
    ov.innerHTML = '<div class="p3sim-bar"><b>📐 ' + esc(spec.name || p.name || '') + '</b>' +
      '<span class="p3sim-sub">실내외 3D 시뮬레이션 · 물건 스펙 기반 추정 모델</span><span class="sp"></span>' +
      '<button type="button" class="p3sim-x" data-p3simx>닫기 ✕</button></div>' +
      '<div class="p3sim-host" id="p3simHost"></div>';
    document.body.appendChild(ov);
    var specForSim = spec;
    if (!(spec.footprintM2 > 0)) specForSim = { origin: 'asset', key: spec.key, name: spec.name, address: spec.address, lat: spec.lat, lng: spec.lng, gate: '연면적·층수 미확인 — 이 물건은 3D 매스를 만들 수 없습니다' };
    var inst = null;
    try { inst = window.NBL3DSim.mount('#p3simHost', { spec: specForSim }); }
    catch (e) { setNote('3D 시뮬레이션을 열지 못했습니다: ' + (e && e.message ? e.message : e)); if (ov.parentNode) ov.parentNode.removeChild(ov); return; }
    S.sim = { ov: ov, inst: inst };
    ov.querySelector('[data-p3simx]').addEventListener('click', closeSim);
  }
  function setNote(html) {
    try { if (S.root) S.root.querySelector('#p3note').innerHTML = html; } catch (e) { /* noop */ }
  }

  function close() {
    closeSim();
    document.removeEventListener('keydown', onKey);
    if (S.root && S.root.parentNode) S.root.parentNode.removeChild(S.root);
    if (S.map) { try { S.map.remove(); } catch (e) { /* noop */ } }
    S.root = null; S.map = null; S.open = false;
    CTX.el = null; CTX.seq++; CTX.point = null;
    document.body.style.overflow = '';
  }
  function onKey(ev) {
    if (!ev || ev.key !== 'Escape') return;
    if (S.sim) { closeSim(); }
    else close();
  }

  function open(items, onPick, opts) {
    if (S.open) close();
    opts = opts || {};
    S.items = items || []; S.onPick = onPick || null;
    var focusKey = opts.focus ? String(opts.focus) : '';
    var root = document.createElement('div');
    root.className = 'p3wrap';
    root.style.cssText = 'position:fixed;inset:0;z-index:9990;background:#0b1420;color:#fff;display:flex;flex-direction:column';
    var pts = [], seen = {};
    S.items.forEach(function (p) {
      var lat = Number(p.lat), lng = Number(p.lng);
      if (!isFinite(lat) || !isFinite(lng) || lat < 33 || lat > 38.9 || lng < 124.2 || lng > 132.2) return;
      if (seen[p.id]) return; seen[p.id] = 1;
      pts.push({ p: p, lat: lat, lng: lng });
    });
    /* 단건 보기 — focus 로 지정한 물건 하나만 남깁니다. */
    var focused = null;
    if (focusKey) {
      focused = pts.filter(function (x) { return String(x.p.id) === focusKey; })[0] || null;
      if (!focused && pts.length === 1) focused = pts[0];
      if (focused) pts = [focused];
    }
    var single = !!(focusKey && focused);
    var title = single ? esc(focused.p.name || focused.p.id) : '🧊 3D 지도';
    var sub = single
      ? '이 물건 3D 보기 · 드래그=이동, 오른쪽 드래그=회전, 휠=확대'
      : '물건 ' + pts.length + '건 · 지금 2D 지도에 걸린 목록을 그대로 옮겼습니다 · 드래그=이동, 오른쪽 드래그=회전·기울기, 휠=확대 · 핀을 누르면 자산 3D 정보';
    var bar = '<div class="p3bar" style="display:flex;align-items:center;gap:10px;padding:8px 12px;background:#0e1c2c;border-bottom:1px solid #22344a;font-size:13px;flex:0 0 auto">' +
      '<b>' + title + '</b><span style="color:#9fb0c4">' + sub + '</span>' +
      '<span style="flex:1"></span><button type="button" data-p3close style="border:1px solid #2b4159;background:#14263a;color:#fff;border-radius:8px;padding:5px 10px;cursor:pointer">' + (single ? '닫기' : '2D 지도로 돌아가기') + '</button></div>';
    root.innerHTML = bar +
      '<div class="p3body"><div id="p3map" class="p3map"></div><aside id="p3panel" class="p3panel hide" aria-label="자산 3D 정보"></aside></div>' +
      '<div id="p3note" style="padding:6px 12px;background:#0e1c2c;border-top:1px solid #22344a;font-size:11.5px;color:#9fb0c4;flex:0 0 auto"></div>';
    document.body.appendChild(root);
    document.body.style.overflow = 'hidden';
    S.root = root; S.open = true;
    root.querySelector('[data-p3close]').addEventListener('click', close);
    document.addEventListener('keydown', onKey);

    var panelEl = root.querySelector('#p3panel');
    function showPanel(item) {
      if (!panelEl) return;
      var spec = item && item.p ? item.p.spec : null;
      if (!spec) {
        panelEl.classList.add('hide'); panelEl.innerHTML = '';
        return;
      }
      panelEl.innerHTML = panelHTML(item.p, spec);
      panelEl.classList.remove('hide');
      var bx = panelEl.querySelector('[data-p3px]'); if (bx) bx.addEventListener('click', function () { panelEl.classList.add('hide'); });
      var bs = panelEl.querySelector('[data-p3sim]'); if (bs) bs.addEventListener('click', function () { openSim(item.p, spec); });
      try { if (S.map) setTimeout(function () { try { S.map.resize(); } catch (e) { } }, 30); } catch (e2) { }
    }

    loadLib(function (err) {
      if (!S.root) return;
      if (err) { root.querySelector('#p3note').textContent = '3D 엔진(maplibre)을 불러오지 못했습니다 — 네트워크를 확인해 주세요.'; return; }
      var center = [126.978, 37.5665], zoom = 11.5;
      if (pts.length) {
        var avglng = pts.reduce(function (s, x) { return s + x.lng; }, 0) / pts.length;
        var avglat = pts.reduce(function (s, x) { return s + x.lat; }, 0) / pts.length;
        center = [avglng, avglat];
        zoom = single ? 16.3 : (pts.length === 1 ? 15 : 12.2);
      }
      var singleSpec = single && focused.p.spec ? focused.p.spec : null;
      var massGeo = singleSpec ? massGeojson(singleSpec, focused.lat, focused.lng) : null;
      if (single && singleSpec && massGeo) zoom = fitZoom(focused.lat, Math.sqrt(singleSpec.footprintM2) * 1.9);
      var geo = { type: 'FeatureCollection', features: pts.map(function (x) {
        return { type: 'Feature', geometry: { type: 'Point', coordinates: [x.lng, x.lat] }, properties: {
          id: x.p.id, name: x.p.name || x.p.id, color: x.p.color || '#2f6fed', sub: x.p.sub || x.p.where || x.p.region || '',
          hasSpec: (x.p.spec && x.p.spec.footprintM2 > 0) ? 1 : 0 } };
      }) };
      var map = new maplibregl.Map({
        container: root.querySelector('#p3map'), style: STYLE_URL, center: center, zoom: zoom, pitch: single ? 60 : 55, bearing: -18, attributionControl: true
      });
      S.map = map;
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
      map.on('load', function () {
        map.addSource('jk-assets', { type: 'geojson', data: geo });
        /* 단건 — 추정 풋프린트 3D 매스 (fill-extrusion) */
        if (massGeo) {
          try {
            map.addSource('jk-mass', { type: 'geojson', data: massGeo });
            map.addLayer({ id: 'jk-mass-outline', type: 'line', source: 'jk-mass', paint: { 'line-color': '#ffffff', 'line-width': 1.6, 'line-opacity': 0.85 } });
            map.addLayer({ id: 'jk-mass-ext', type: 'fill-extrusion', source: 'jk-mass', paint: {
              'fill-extrusion-height': ['coalesce', ['get', 'h'], 10],
              'fill-extrusion-base': 0,
              'fill-extrusion-color': ['coalesce', ['get', 'color'], '#2f6fed'],
              'fill-extrusion-opacity': 0.82,
              'fill-extrusion-vertical-gradient': true
            } });
          } catch (eEx) { /* fill-extrusion 미지원 엔진이면 핀만 표시 */ }
        }
        map.addLayer({ id: 'jk-assets-circle', type: 'circle', source: 'jk-assets', paint: {
          'circle-radius': single ? 8 : 7,
          'circle-color': ['coalesce', ['get', 'color'], '#2f6fed'],
          'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff'
        } });
        map.addLayer({ id: 'jk-assets-label', type: 'symbol', source: 'jk-assets', layout: {
          'text-field': ['get', 'name'], 'text-size': single ? 13 : 11, 'text-offset': [0, single && massGeo ? -4.2 : 1.3], 'text-anchor': 'top', 'text-allow-overlap': single,
          'text-font': ['Noto Sans Regular']
        }, paint: { 'text-color': '#0f1b2a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 } });
        map.on('click', 'jk-assets-circle', function (e) {
          var f = e.features && e.features[0]; if (!f) return;
          var pr = f.properties || {};
          var el = root.querySelector('#p3note');
          el.innerHTML = '<b>' + esc(pr.name) + '</b> · ' + esc(pr.sub) +
            ' <button type="button" data-p3go style="margin-left:8px;border:1px solid #2b4159;background:#14263a;color:#fff;border-radius:6px;padding:2px 8px;cursor:pointer">상세 열기</button>';
          var go = el.querySelector('[data-p3go]');
          if (go) go.addEventListener('click', function () { var id = pr.id; close(); if (S.onPick) S.onPick(id); });
          var hit = null;
          pts.forEach(function (x) { if (String(x.p.id) === String(pr.id)) hit = x; });
          if (hit && !single) showPanel(hit);
        });
        map.on('mouseenter', 'jk-assets-circle', function () { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'jk-assets-circle', function () { map.getCanvas().style.cursor = ''; });
        /* 우클릭: 그 지점 주소·지번 + 카카오맵·로드뷰 링크 (좌클릭은 등록 자산 핀만 반응) */
        map.on('contextmenu', function (ev) {
          if (!ev || !ev.lngLat) return;
          var ll = (typeof ev.lngLat.wrap === 'function') ? ev.lngLat.wrap() : ev.lngLat;
          ctxOpen(root, root.querySelector('#p3map'), ll, ev.point || { x: 0, y: 0 });
        });
        map.on('click', function () { ctxClose(); });
        if (single) {
          /* 단건 — 그 좌표로 카메라 고정: 기울기 60° · 풋프린트에 맞춘 확대 */
          try { map.jumpTo({ center: [focused.lng, focused.lat], zoom: zoom, pitch: 60, bearing: map.getBearing() || -18 }); } catch (e) { /* noop */ }
          if (focused.p.spec) showPanel(focused);
        } else if (pts.length > 1) {
          var b = new maplibregl.LngLatBounds();
          pts.forEach(function (x) { b.extend([x.lng, x.lat]); });
          try { map.fitBounds(b, { padding: 70, maxZoom: 14.5, pitch: 55, bearing: -18 }); } catch (e) { /* noop */ }
        }
        var noteTxt;
        if (single && massGeo) {
          noteTxt = '흰 테두리 입체 = 물건 스펙에서 역산한 추정 매스(실제 도면 형상 아님) · 핀·패널에서 상세와 「📐 실내외 3D 시뮬레이션」을 엽니다. · 배경: OpenFreeMap 벡터 타일·건물 입체';
        } else if (single) {
          noteTxt = '이 물건 한 건만 표시 — 면적이 없어 추정 매스는 그리지 않았습니다. 핀을 누르면 상세 열기 버튼이 나옵니다. · 배경: OpenFreeMap 벡터 타일·건물 입체';
        } else {
          noteTxt = '핀을 누르면 자산 3D 정보 패널이 열립니다 · 배경: OpenFreeMap 벡터 타일·건물 입체 · 브이월드 3D 키는 이 화면에서 쓰지 않습니다.';
        }
        root.querySelector('#p3note').textContent = noteTxt;
      });
      map.on('error', function (e) { try { root.querySelector('#p3note').textContent = '3D 타일 오류 — ' + (e && e.error && e.error.message ? e.error.message : '네트워크 확인'); } catch (x) { /* noop */ } });
    });
  }
  window.NBL_3D = { open: open, close: close, isOpen: function () { return S.open; }, map: function () { return S.map; } };
})();
