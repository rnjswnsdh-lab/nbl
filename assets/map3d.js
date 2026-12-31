/* =============================================================================
   NAI 비스킷 로지스틱스(NBL) — 3D 지도 (딜브릿지 3D 지도 반영, 2026-12-22)
   -----------------------------------------------------------------------------
   · 딜브릿지(pilot3d.js)의 3D 배경과 같은 구성입니다: MapLibre GL JS 4.7.1(로컬 사본
     vendor/maplibre-gl.js) + OpenFreeMap 벡터 타일(pilot3d/style.json, 인증키 없음)
     + 건물 fill-extrusion. 브이월드 3D 키는 딜브릿지 도메인 전용이라 쓰지 않습니다.
   · 지도 탭의 [🧊 3D] 버튼으로 전체 화면 3D 를 엽니다. 지금 2D 지도에 걸린 물건 목록을
     그대로 옮겨 섹터 색 핀으로 찍고, 핀을 누르면 그 물건 상세로 갑니다.
   · 물건 상세의 「🧊 3D로 보기」는 opts.focus(키: 'props:log-041')로 그 물건 한 건만 찍고
     카메라를 그 좌표로 바로 옮겨(pitch 60 · zoom 16.3) 건물 매스를 3D 로 보여 줍니다(2026-12-23).
   · 강남 17블록 지도는 이번에 3D 로 바꾸지 않고 기존 2D(지적도 폴리곤)를 유지합니다
     (사용자 확정 전 — 미확정).
   ========================================================================== */
(function () {
  'use strict';
  var S = { root: null, map: null, open: false, onPick: null, items: [] };
  /* ── 우클릭(컨텍스트 메뉴) 위치 안내 (2026-12-31) ───────────────────────
     2D 지도와 같은 규칙입니다: 좌클릭은 등록 자산(핀)만 상세로 가고, 우클릭은 그 지점의
     주소·지번과 카카오맵·로드뷰 링크를 보여 줍니다. 로드뷰는 2D 지도와 같은 NBL_ROADVIEW 모달을 씁니다. */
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
  function close() {
    if (S.root && S.root.parentNode) S.root.parentNode.removeChild(S.root);
    if (S.map) { try { S.map.remove(); } catch (e) { /* noop */ } }
    S.root = null; S.map = null; S.open = false;
    CTX.el = null; CTX.seq++; CTX.point = null;
    document.body.style.overflow = '';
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
      : '물건 ' + pts.length + '건 · 지금 2D 지도에 걸린 목록을 그대로 옮겼습니다 · 드래그=이동, 오른쪽 드래그=회전·기울기, 휠=확대';
    var bar = '<div style="display:flex;align-items:center;gap:10px;padding:8px 12px;background:#0e1c2c;border-bottom:1px solid #22344a;font-size:13px">' +
      '<b>' + title + '</b><span style="color:#9fb0c4">' + sub + '</span>' +
      '<span style="flex:1"></span><button type="button" data-p3close style="border:1px solid #2b4159;background:#14263a;color:#fff;border-radius:8px;padding:5px 10px;cursor:pointer">' + (single ? '닫기' : '2D 지도로 돌아가기') + '</button></div>';
    root.innerHTML = bar + '<div id="p3map" style="flex:1;min-height:0"></div>' +
      '<div id="p3note" style="padding:6px 12px;background:#0e1c2c;border-top:1px solid #22344a;font-size:11.5px;color:#9fb0c4"></div>';
    document.body.appendChild(root);
    document.body.style.overflow = 'hidden';
    S.root = root; S.open = true;
    root.querySelector('[data-p3close]').addEventListener('click', close);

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
      var geo = { type: 'FeatureCollection', features: pts.map(function (x) {
        return { type: 'Feature', geometry: { type: 'Point', coordinates: [x.lng, x.lat] }, properties: {
          id: x.p.id, name: x.p.name || x.p.id, color: x.p.color || '#2f6fed', sub: x.p.sub || x.p.where || x.p.region || '' } };
      }) };
      var map = new maplibregl.Map({
        container: root.querySelector('#p3map'), style: STYLE_URL, center: center, zoom: zoom, pitch: single ? 60 : 55, bearing: -18, attributionControl: true
      });
      S.map = map;
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
      map.on('load', function () {
        map.addSource('jk-assets', { type: 'geojson', data: geo });
        map.addLayer({ id: 'jk-assets-circle', type: 'circle', source: 'jk-assets', paint: {
          'circle-radius': single ? 8 : 7,
          'circle-color': ['coalesce', ['get', 'color'], '#2f6fed'],
          'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff'
        } });
        map.addLayer({ id: 'jk-assets-label', type: 'symbol', source: 'jk-assets', layout: {
          'text-field': ['get', 'name'], 'text-size': single ? 13 : 11, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-allow-overlap': single
        }, paint: { 'text-color': '#0f1b2a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 } });
        map.on('click', 'jk-assets-circle', function (e) {
          var f = e.features && e.features[0]; if (!f) return;
          var pr = f.properties || {};
          var el = root.querySelector('#p3note');
          el.innerHTML = '<b>' + esc(pr.name) + '</b> · ' + esc(pr.sub) +
            ' <button type="button" data-p3go style="margin-left:8px;border:1px solid #2b4159;background:#14263a;color:#fff;border-radius:6px;padding:2px 8px;cursor:pointer">상세 열기</button>';
          var go = el.querySelector('[data-p3go]');
          if (go) go.addEventListener('click', function () { var id = pr.id; close(); if (S.onPick) S.onPick(id); });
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
          /* 단건 — 로드 직후 그 좌표로 카메라를 고정: 기울기 60°·확대 16.3(건물 매스가 3D 로 보임) */
          try { map.jumpTo({ center: [focused.lng, focused.lat], zoom: 16.3, pitch: 60, bearing: map.getBearing() || -18 }); } catch (e) { /* noop */ }
        } else if (pts.length > 1) {
          var b = new maplibregl.LngLatBounds();
          pts.forEach(function (x) { b.extend([x.lng, x.lat]); });
          try { map.fitBounds(b, { padding: 70, maxZoom: 14.5, pitch: 55, bearing: -18 }); } catch (e) { /* noop */ }
        }
        root.querySelector('#p3note').textContent = (single ? '이 물건 한 건만 표시 — 핀을 누르면 상세 열기 버튼이 나옵니다. ' : '') +
          '배경: OpenFreeMap 벡터 타일·건물 입체(딜브릿지 3D와 같은 구성) · 브이월드 3D 키는 딜브릿지 도메인 전용이라 이 화면에서는 쓰지 않습니다.';
      });
      map.on('error', function (e) { try { root.querySelector('#p3note').textContent = '3D 타일 오류 — ' + (e && e.error && e.error.message ? e.error.message : '네트워크 확인'); } catch (x) { /* noop */ } });
    });
  }
  window.NBL_3D = { open: open, close: close, isOpen: function () { return S.open; } };
})();
