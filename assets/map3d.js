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
  var STYLE_URL = 'pilot3d/style.json?v=20270102a';

  /* ══════════════════════════════════════════════════════════════════════
     🛰️ 브이월드(VWorld) 위성지도 배경 레이어 — 2027-01-02 (기본 ON)
     · 인증키: assets/config.js 의 NBL_CONFIG.terrain.vworldKey / vworldDomain 만 그대로 읽습니다(하드코딩 없음).
     · 엔드포인트: VWorld WMTS 1.0.0 — Hybrid(영상+라벨) png→jpg → Satellite(영상) jpeg→jpg 순서로
       첫 타일을 탐사해 응답하는 소스만 깝니다.
     · 실패(키 없음·네트워크/CORS·403·타임아웃) → 원래 OpenFreeMap 벡터 배경을 그대로 두고 안내만 남깁니다(자동 폴백).
     ══════════════════════════════════════════════════════════════════════ */
  var M3_SAT_LAYERS = [
    { layer: 'Hybrid', ext: 'png' }, { layer: 'Hybrid', ext: 'jpg' },
    { layer: 'Satellite', ext: 'jpeg' }, { layer: 'Satellite', ext: 'jpg' }
  ];
  function m3SatCfg() {
    var C = window.NBL_CONFIG || {};
    var tr = C.terrain || {};
    var t3 = window.NBL_3D_TERRAIN || {};
    return { key: String(tr.vworldKey || t3.vworldKey || '').trim(), domain: String(tr.vworldDomain || t3.vworldDomain || '').trim() };
  }
  function m3SatUrl(key, layer, ext, z, x, y) {
    return 'https://api.vworld.kr/req/wmts/1.0.0/' + encodeURIComponent(key) + '/' + layer + '/' + z + '/' + y + '/' + x + '.' + ext;
  }
  function m3SatTileXY(lat, lng, z) {
    var n = Math.pow(2, z), r = lat * Math.PI / 180;
    return { x: Math.floor((lng + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n) };
  }
  function m3SatLoadImg(url, ms) {
    return new Promise(function (resolve) {
      var img = new Image(), done = false;
      img.crossOrigin = 'anonymous';
      var t = setTimeout(function () { if (done) return; done = true; try { img.src = ''; } catch (e) { } resolve(null); }, ms || 6000);
      img.onload = function () { if (done) return; done = true; clearTimeout(t); resolve(img && img.width ? img : null); };
      img.onerror = function () { if (done) return; done = true; clearTimeout(t); resolve(null); };
      try { img.src = url; } catch (e) { clearTimeout(t); if (!done) { done = true; resolve(null); } }
    });
  }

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

  /* ── 필지(연속지적도) 경계 기반 매스 (2027-01-01) ─────────────────────────
     · assets/nbl_parcels.js(NBL_PARCELS) — VWorld 연속지적도(LP_PA_CBND_BUBUN) 폴리곤 캐시(오프라인 렌더).
     · 건축면적 F 가 필지 면적 A 보다 작으면 필지 모양을 중심으로 sqrt(F/A) 만큼 줄여 풋프린트로
       앉히고(모양은 실제 필지), F ≥ A 면 필지 경계로 제한합니다(건폐율 100% 상한 · 과대 표시).
     · 지하층은 지상 매스보다 살짝 넓은 반투명 바닥(fill) + 테두리, 지하 램프는 지하 바닥의
       가장 긴 변에서 필지 안쪽으로 뻗은 띠로 표시합니다 (MapLibre fill-extrusion 은 음수 base 미지원). */
  function parcelOf(id) {
    try {
      var P = window.NBL_PARCELS; if (!P || !P.rows || !P.parcels) return null;
      var pnu = (P.rows[id] || [])[0]; if (!pnu) return null;
      var r = P.parcels[pnu]; if (!r || !r[3] || !r[3].length) return null;
      return { pnu: pnu, jibun: r[0], addr: r[1], areaM2: r[2], rings: r[3], npar: r[4] || 1 };
    } catch (e) { return null; }
  }
  function ringCentroid(ring) { var x = 0, y = 0, n = ring.length || 1; for (var i = 0; i < ring.length; i++) { x += ring[i][0]; y += ring[i][1]; } return [x / n, y / n]; }
  function scaleRing(ring, c, k) { var o = []; for (var i = 0; i < ring.length; i++) o.push([c[0] + (ring[i][0] - c[0]) * k, c[1] + (ring[i][1] - c[1]) * k]); return o; }
  function pointInRing(lng, lat, ring) {
    var inside = false, n = ring.length, j = n - 1;
    for (var i = 0; i < n; i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi)) inside = !inside;
      j = i;
    }
    return inside;
  }
  /* 지하 램프 — 지하 바닥 링의 가장 긴 변에서 바깥쪽(필지 안쪽)으로 뻗은 폭 6m 띠 */
  function rampStrip(baseRing, parcelRing, c) {
    var n = baseRing.length - 1; if (n < 3) return null;
    var kx = 111320 * Math.cos(c[1] * Math.PI / 180), ky = 110574;
    var best = -1, bi = 0;
    for (var i = 0; i < n; i++) {
      var dx = (baseRing[i + 1][0] - baseRing[i][0]) * kx, dy = (baseRing[i + 1][1] - baseRing[i][1]) * ky;
      var L = Math.sqrt(dx * dx + dy * dy);
      if (L > best) { best = L; bi = i; }
    }
    if (best <= 0) return null;
    var a = baseRing[bi], b = baseRing[bi + 1];
    var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    var ex = (b[0] - a[0]), ey = (b[1] - a[1]);
    var el = Math.sqrt(ex * ex + ey * ey) || 1e-12;
    var ux = ex / el, uy = ey / el;
    var nx = -uy, ny = ux;
    var s = (((mx - c[0]) * nx * kx * kx + (my - c[1]) * ny * ky * ky) >= 0) ? 1 : -1;
    nx *= s; ny *= s;
    var lenM = 18, tip = null;
    for (var t = 0; t < 6; t++) {
      var tx = mx + nx * (lenM / kx), ty = my + ny * (lenM / ky);
      if (pointInRing(tx, ty, parcelRing)) { tip = [tx, ty]; break; }
      lenM = lenM * 0.6;
    }
    if (!tip) { lenM = 12; tip = [mx + nx * (lenM / kx), my + ny * (lenM / ky)]; }
    var hw = 3;
    var p1 = [mx - ux * (hw / kx), my - uy * (hw / ky)];
    var p2 = [mx + ux * (hw / kx), my + uy * (hw / ky)];
    var p3 = [tip[0] + ux * (hw / kx), tip[1] + uy * (hw / ky)];
    var p4 = [tip[0] - ux * (hw / kx), tip[1] - uy * (hw / ky)];
    return [p1, p2, p3, p4, p1];
  }
  function parcelMass(spec, parcel) {
    var A = +parcel.areaM2 || 0; if (!(A > 0)) return null;
    var F = +spec.footprintM2 || 0;
    var c = ringCentroid(parcel.rings[0]);
    var ratio = F > 0 ? F / A : 1;
    /* mode: fit = 필지 안에 들어오게 축소 · cap = 소폭 초과(≤1.25배)라 필지 경계로 제한 ·
       over = 큰 초과(>1.25배 — 그 좌표 필지가 다필지 대지의 일부일 가능성) → 필지 모양을 건축면적에 맞게 확대 */
    var k = 1, mode = 'fit';
    if (ratio < 1) k = Math.sqrt(ratio);
    else if (ratio <= 1.25) { k = 1; mode = 'cap'; }
    else { k = Math.sqrt(ratio); mode = 'over'; }
    var foot = parcel.rings.map(function (r) { return scaleRing(r, c, k); });
    var base = [], ramp = null;
    if ((spec.floorsBelow || 0) > 0) {
      var kb = Math.min(1, Math.sqrt(Math.min(A, (F > 0 ? F : A) * 1.12) / A));
      if (mode === 'over') kb = k * 1.03;
      base = parcel.rings.map(function (r) { return scaleRing(r, c, kb); });
      ramp = rampStrip(base[0], parcel.rings[0], c);
    }
    return { rings: foot, basement: base, ramp: ramp, k: k, mode: mode, over: ratio >= 1, areaM2: A, parcelRings: parcel.rings };
  }
  function massGeoFrom(rings, hM, color, name) {
    var feats = [];
    for (var i = 0; i < rings.length; i++) feats.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [rings[i]] }, properties: { h: hM, color: color || '#2f6fed', name: name || '' } });
    return { type: 'FeatureCollection', features: feats };
  }
  /* 대지 표고 — DEM(NBL_3DSPEC.fetchTerrainGrid: 브이월드 → terrarium → open-meteo)으로 대지 범위 표고를 읽어
     패널(표고·기준 GL·절성토·램프 유형)을 채우고, 3D 지도에 지형 블록을 세웁니다. */
  function loadElevN(item) {
    var root = S.root; if (!root) return;
    var q = function (sel) { var e = root.querySelector('#p3panel ' + sel + ' b'); return e; };
    var sp = item && item.p ? item.p.spec : null; if (!sp) return;
    if (!window.NBL_3DSPEC || !NBL_3DSPEC.fetchTerrainGrid || !isFinite(item.lat) || !isFinite(item.lng)) {
      var e0 = q('[data-p3elev]'); if (e0) e0.textContent = '미확인';
      var e0g = q('[data-p3gl]'); if (e0g) e0g.textContent = '표고 미확인 — 평지(GL=0) 가정';
      var e0r = q('[data-p3ramp]'); if (e0r) e0r.textContent = '표고 미확인 — 평지 가정 → 인공 램프';
      return;
    }
    var span = NBL_3DSPEC.demSpan(sp.landM2 || (sp.parcel ? sp.parcel.areaM2 : 0) || 0, sp.footprintM2 || 0);
    NBL_3DSPEC.fetchTerrainGrid(item.lat, item.lng, span, 13, function (d) {
      var e1 = q('[data-p3elev]'), e2 = q('[data-p3gl]'), e3 = q('[data-p3ramp]');
      if (!e1 || !S.root) return;
      if (d && d.ok) {
        e1.textContent = '해발 ' + fmt1(d.minElev) + '~' + fmt1(d.maxElev) + 'm · 고저차 ' + fmt1(d.dh) + 'm · 평균 경사 ' + fmt1(d.slopePct) + '% (' + (d.providerLabel || d.provider) + ' · 대지 ' + Math.round(d.span || span) + 'm 범위 · 추정)';
        var mnR = Infinity, mxR = -Infinity;
        for (var i = 0; i < d.hs.length; i++) { if (d.hs[i] < mnR) mnR = d.hs[i]; if (d.hs[i] > mxR) mxR = d.hs[i]; }
        if (e2) e2.textContent = 'GL = 대지 표고 평균(해발 ' + fmt1(d.meanElev) + 'm) 기준 1F 바닥 · 최대 절토 +' + fmt1(mxR) + 'm · 최대 성토 −' + fmt1(-mnR) + 'm · 옹벽 최대 ' + fmt1(Math.max(mxR, -mnR)) + 'm(가정)';
        var sc = (NBL_3DSPEC.slopeClass ? NBL_3DSPEC.slopeClass(d.slopePct, d.dh) : null);
        if (e3) e3.textContent = sc ? (sc.kind === 'slope'
          ? '자연 램프 (경사지 단차 직결 접안 · 고저차 ' + fmt1(d.dh) + 'm · 평균 경사 ' + fmt1(d.slopePct) + '% ≥ 추정 기준 5%·5m → 지형 높은 쪽 층별 직결 접안)'
          : '인공 램프 (평지 — 고저차 ' + fmt1(d.dh) + 'm · 평균 경사 ' + fmt1(d.slopePct) + '% < 추정 기준 5%·5m → 측면 슬로프·교각 램프)') : '미확인';
        applyTerrainBlock(d);
      } else {
        e1.textContent = '표고 미확인 — 평지 가정';
        if (e2) e2.textContent = '표고 미확인 — 평지(GL=0) 가정';
        if (e3) e3.textContent = '표고 미확인 — 평지 가정 → 인공 램프';
      }
    });
  }
  /* ── DEM 지형 블록 (2027-01-01) — 단건 3D 전용
     대지 표고 격자(n×n, 평균 기준 상대고 hs)를 셀별 fill-extrusion 으로 세웁니다.
     바닥은 최저점(0), 꼭대기는 각 셀 표고. GL(대지 평균 표고)보다 높은 셀=절토(자연지반 높음·갈색),
     낮은 셀=성토(채움·청회색). 대지 경계는 GL 높이까지 판(기초·성토 플랫폼)으로 세우고
     건물 매스의 바닥(base)을 GL 에 앉힙니다. */
  function demBlockGeo(d, lat, lng, padRings, glH) {
    var n = d.n, hs = d.hs, span = d.span, feats = [];
    var dLat = 1 / 110574, dLng = 1 / (111320 * Math.cos(lat * Math.PI / 180));
    var mn = Infinity, mx = -Infinity;
    for (var i = 0; i < hs.length; i++) { if (hs[i] < mn) mn = hs[i]; if (hs[i] > mx) mx = hs[i]; }
    var step = span / (n - 1);
    var padRing = (padRings && padRings.length) ? padRings[0] : null;
    for (var r = 0; r < n - 1; r++) for (var c = 0; c < n - 1; c++) {
      var h00 = hs[r * n + c], h10 = hs[r * n + c + 1], h11 = hs[(r + 1) * n + c + 1], h01 = hs[(r + 1) * n + c];
      var avg = (h00 + h10 + h11 + h01) / 4;
      var x0 = -span / 2 + c * step, x1 = x0 + step, z0 = -span / 2 + r * step, z1 = z0 + step;
      var xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
      var inPad = padRing ? pointInRing(lng + xm * dLng, lat - zm * dLat, padRing) : false;
      var ring = [[lng + x0 * dLng, lat - z0 * dLat], [lng + x1 * dLng, lat - z0 * dLat], [lng + x1 * dLng, lat - z1 * dLat], [lng + x0 * dLng, lat - z1 * dLat], [lng + x0 * dLng, lat - z0 * dLat]];
      var col, h;
      if (inPad && glH != null) { col = '#a8b39a'; h = glH; }   /* 대지 안은 GL 로 평탄화(절토·성토한 부지 면) */
      else { col = avg > 0.3 ? '#b07a4a' : (avg < -0.3 ? '#5f8cbb' : '#9aa87f'); h = Math.max(0, Math.round((avg - mn) * 10) / 10); }
      feats.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { h: h, color: col } });
    }
    return { geo: { type: 'FeatureCollection', features: feats }, minRel: mn, maxRel: mx };
  }
  function applyTerrainBlock(d) {
    var map = S.map, st = S.singleTerrain; if (!map || !st || !d || !d.ok) return;
    var glH = Math.round(-Math.min.apply(null, d.hs) * 10) / 10;
    var blk = demBlockGeo(d, st.lat, st.lng, st.padRings, glH);
    try {
      ['jk-dem-ext', 'jk-pad-ext'].forEach(function (id) { if (map.getLayer(id)) map.removeLayer(id); });
      ['jk-dem', 'jk-pad'].forEach(function (id) { if (map.getSource(id)) map.removeSource(id); });
      map.addSource('jk-dem', { type: 'geojson', data: blk.geo });
      map.addLayer({ id: 'jk-dem-ext', type: 'fill-extrusion', source: 'jk-dem', paint: { 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-opacity': 0.78, 'fill-extrusion-vertical-gradient': true } });
      if (st.padRings && st.padRings.length) {
        var padGeo = { type: 'FeatureCollection', features: st.padRings.map(function (r) { return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [r] }, properties: { h: glH + 0.2 } }; }) };
        map.addSource('jk-pad', { type: 'geojson', data: padGeo });
        map.addLayer({ id: 'jk-pad-ext', type: 'fill-extrusion', source: 'jk-pad', paint: { 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-color': '#8d99a8', 'fill-extrusion-opacity': 0.95, 'fill-extrusion-vertical-gradient': true } });
      }
      if (st.massGeo) {
        var mg = JSON.parse(JSON.stringify(st.massGeo));
        mg.features.forEach(function (f) { f.properties.base = glH; f.properties.h = Math.round((glH + (+f.properties.h || 0)) * 10) / 10; });
        if (map.getSource('jk-mass')) { map.getSource('jk-mass').setData(mg); map.setPaintProperty('jk-mass-ext', 'fill-extrusion-base', ['get', 'base']); }
      }
      var nt = (S.root ? S.root.querySelector('#p3note') : null);
      if (nt) nt.textContent = '입체 = 필지 도형에 앉힌 건물 매스(허용 용적률·건폐율로 산출한 층수·높이) · 회색 판 = 기준 GL(대지 평균 표고) 대지 플랫폼 · 갈색 지형 = 절토(자연지반 높음) · 청회색 지형 = 성토(채움) · DEM 격자 ' + (d.providerLabel || d.provider) + ' · 핀·패널에서 「📐 실내외 3D 시뮬레이션」을 엽니다';
    } catch (e) { /* noop */ }
  }
  /* ── 단건 물건 → 추정 풋프린트 정방형(fill-extrusion) — 필지 폴리곤이 없을 때만 ── */
  function massGeojson(spec, lat, lng) {
    var fp = spec && spec.footprintM2 > 0 ? +spec.footprintM2 : 0;
    if (!(fp > 0)) return null;
    var half = Math.sqrt(fp) / 2;                       /* 정방형 가정 */
    var dLat = half / 110574;
    var dLng = half / (111320 * Math.cos(lat * Math.PI / 180));
    var ring = [[lng - dLng, lat - dLat], [lng + dLng, lat - dLat], [lng + dLng, lat + dLat], [lng - dLng, lat + dLat], [lng - dLng, lat - dLat]];
    var hM = Math.max(3, (spec.floorsAbove || 1) * (spec.fh || 10) + 0.5);
    return massGeoFrom([ring], hM, tempColor(spec.temp), spec.name || '');
  }
  /* 풋프린트가 화면의 약 40%를 차지하도록 확대 수준 계산 */
  function fitZoom(lat, sideM) {
    if (!(sideM > 0)) return 16.3;
    var targetPx = 220;
    var z = Math.log(78271.52 * Math.cos(lat * Math.PI / 180) * targetPx / sideM) / Math.LN2;
    if (!isFinite(z)) return 16.3;
    return Math.max(15.2, Math.min(19.2, z));
  }
  /* 전체 보기(다건) 시작 위치 — 701건 전국을 fitBounds 로 한 번에 담으면 zoom 6.3 이 되어
     3D 입체가 전혀 보이지 않고 점만 박힌 납작한 지도가 됩니다(2027-01-02 라이브 실측).
     가장 밀집한 권역(±15km 이웃 수 최다)을 골라 그 권역이 화면에 차도록 확대해 엽니다. */
  function densestCluster(pts) {
    if (!pts.length) return { lng: 126.978, lat: 37.5665, zoom: 11.5 };
    var R = 0.085;   /* ±8~9km — 이 구역 안 물건 수가 가장 많은 자리 */
    var best = 0, bestN = -1;
    for (var i = 0; i < pts.length; i++) {
      var n = 0;
      for (var j = 0; j < pts.length; j++) {
        var dLng = (pts[j].lng - pts[i].lng) * Math.cos(pts[i].lat * Math.PI / 180), dLat = pts[j].lat - pts[i].lat;
        if (Math.abs(dLng) <= R && Math.abs(dLat) <= R) n++;
      }
      if (n > bestN) { bestN = n; best = i; }
    }
    var cx = 0, cy = 0, k = 0, x0 = 999, x1 = -999, y0 = 999, y1 = -999;
    for (var j2 = 0; j2 < pts.length; j2++) {
      var eLng = (pts[j2].lng - pts[best].lng) * Math.cos(pts[best].lat * Math.PI / 180), eLat = pts[j2].lat - pts[best].lat;
      if (Math.abs(eLng) <= R && Math.abs(eLat) <= R) {
        cx += pts[j2].lng; cy += pts[j2].lat; k++;
        if (pts[j2].lng < x0) x0 = pts[j2].lng; if (pts[j2].lng > x1) x1 = pts[j2].lng;
        if (pts[j2].lat < y0) y0 = pts[j2].lat; if (pts[j2].lat > y1) y1 = pts[j2].lat;
      }
    }
    if (!k) return { lng: 126.978, lat: 37.5665, zoom: 11.5 };
    cx /= k; cy /= k;
    var spanX = Math.max(0.03, (x1 - x0) * Math.cos(cy * Math.PI / 180)), spanY = Math.max(0.03, y1 - y0);
    var span = Math.max(spanX, spanY);
    var z = Math.log2(360 / span * 0.52 * 0.55);
    z = Math.max(11.3, Math.min(13.2, z));   /* 최소 11.3 — 3D 건물 입체(building-3d minzoom 11)가 보이는 수준 */
    return { lng: cx, lat: cy, zoom: Math.round(z * 100) / 100, n: k };
  }

  /* ── 자산 3D 정보 패널 HTML ───────────────────────────────────────────── */
  function panelHTML(p, spec) {
    var rows = [];
    function add(k, v) { if (v != null && String(v).trim() !== '') rows.push([k, String(v).trim()]); }
    var parcel = parcelOf(p.id);
    var A = parcel ? +parcel.areaM2 : 0;
    var F = +spec.footprintM2 || 0;
    var over = !!(parcel && F > 0 && F >= A);
    var overBig = !!(parcel && F > 0 && F / A > 1.25);
    add('주소', spec.address || p.sub || '');
    if (spec.gfaM2) add('연면적', fmtInt(spec.gfaPy) + '평 (' + fmtInt(spec.gfaM2) + '㎡)');
    if (parcel) add('필지(지적)', parcel.jibun + ' · ' + fmtInt(A / PY) + '평 (' + fmtInt(A) + '㎡)' + (parcel.npar > 1 ? ' · 같은 본번 ' + parcel.npar + '필지 합' : ''));
    else if (spec.landM2) add('대지면적', fmtInt(spec.landPy) + '평 (' + fmtInt(spec.landM2) + '㎡)');
    add('토지 형상', parcel ? ('연속지적도 필지 도형(' + (parcel.rings && parcel.rings[0] ? parcel.rings[0].length : 0) + '각) — 건축면적만큼 ' + (F > 0 && A > 0 ? (Math.round(Math.sqrt(F / A) * 1000) / 10) + (F <= A ? '% 축소' : '% 확대(d>100% — 다필지 대지 가능)') + '해 그 모양 그대로 매스' : '축소')) : '필지 미확인·추정 형상(직사각형 정방형 가정)');
    var flTxt = spec.floorsAbove ? ('지상 ' + spec.floorsAbove + '층' + (spec.floorsBelow ? ' / 지하 ' + spec.floorsBelow + '층' : '') + (spec.grades && spec.grades.floors === '가정' ? ' (가정)' : '')) : '미확인';
    add('층수', flTxt);
    var asm = (spec.assumed || []).join(' ');
    add('층고 · 유효고', (spec.fh ? fmt1(spec.fh) + 'm' : '—') + ' · 유효고 ' + (spec.clearH ? fmt1(spec.clearH) + 'm' : '—') + (asm.indexOf('층고') >= 0 ? ' (가정)' : ''));
    if (parcel && F > 0) add('건폐율(추정)', overBig ? (Math.round(F / A * 1000) / 10) + '% — 건축면적 ' + fmtInt(F / PY) + '평 ÷ 필지 ' + fmtInt(A / PY) + '평 (필지의 ' + fmt1(F / A) + '배 · 다필지 대지 가능)' : (Math.round(Math.min(1, F / A) * 1000) / 10) + '% — 건축면적 ' + fmtInt(F / PY) + '평 ÷ 필지 ' + fmtInt(A / PY) + '평' + (over ? ' (100% 상한)' : ''));
    add('도크', spec.docks ? spec.docks + '개' : '미확인');
    add('상온 / 저온', spec.temp ? spec.temp : '미확인');
    add('상태', spec.status || '');
    add('규모', spec.scale || '');
    /* 허용 건폐율·용적률과 적용 설계값 (2027-01-01) — 출처가 확인값인지 용도지역 기준 추정인지 구분해 표기 */
    add('허용 건폐율', spec.bcr ? (fmt1(spec.bcr) + '% · ' + (spec.bcrGrade || '미확인') + ' — ' + (spec.bcrSrc || '')) : '미확인 (용도지역 없음)');
    add('허용 용적률', spec.far ? (fmt1(spec.far) + '% · ' + (spec.farGrade || '미확인') + ' — ' + (spec.farSrc || '')) : '미확인 (용도지역 없음)');
    if (spec.envelope && spec.envelope.footprintM2) {
      var ev = spec.envelope;
      add('적용 건축면적', fmtInt(ev.footprintM2) + '㎡ (' + fmtInt(ev.footprintM2 / PY) + '평) · 대지의 ' + fmt1(ev.bcrApplied) + '%' + (ev.fpMax ? ' ≤ 건폐 한도 ' + fmtInt(ev.fpMax) + '㎡' : ''));
      add('적용 지상연면적', fmtInt(ev.gfaDesignM2) + '㎡ (' + fmtInt(ev.gfaDesignM2 / PY) + '평) · 대지의 ' + fmt1(ev.farApplied) + '%' + (ev.gfaMax ? ' ≤ 용적 한도 ' + fmtInt(ev.gfaMax) + '㎡' : '') + ' · 지상 ' + ev.floorsAbove + '층');
      if (ev.notes && ev.notes.length) add('용적·건폐 조정', ev.notes.join(' / '));
    }

    var badge = '';
    if (parcel && F > 0) badge = '<span class="p3badge mes" title="VWorld 연속지적도 필지 경계에 맞춘 스펙 기반 추정 매스(높이는 연면적·층수에서 역산)">필지 경계</span>';
    else if (spec.grades && spec.grades.area === '실측') badge = '<span class="p3badge mes" title="실측 자료에서 온 치수">실측</span>';
    else if (F > 0) badge = '<span class="p3badge est" title="연면적·층수에서 역산한 추정 풋프린트 — 실제 도면 형상이 아닙니다">추정 매스</span>';
    else badge = '<span class="p3badge unk" title="면적이 없어 매스를 만들지 않습니다">면적 미확인</span>';

    var massLine = '';
    if (F > 0) {
      var hM = (spec.floorsAbove || 1) * (spec.fh || 10) + 0.5;
      massLine = (parcel ? '필지 경계에 앉힌 건축면적 약 ' : '건축면적 약 ') + fmtInt(F / PY) + '평 (' + fmtInt(F) + '㎡) · 높이 약 ' + fmt1(hM) + 'm' +
        (spec.floorsBelow ? ' (지하 ' + spec.floorsBelow + '층 약 ' + fmt1(spec.floorsBelow * 3.6) + 'm 별도 — 반투명 보라)' : '');
      if (overBig) massLine += ' · 건축면적이 필지 면적의 ' + fmt1(F / A) + '배 — 이 좌표의 필지가 대지 일부일 수 있어 필지 모양을 건축면적에 맞춰 확대(다필지 대지 가능)';
      else if (over) massLine += ' · 건축면적이 필지보다 커 필지 경계로 제한(건폐율 100% 상한)';
    } else {
      massLine = '면적 미확인 — 추정 매스를 그리지 않습니다(임의 수치를 만들지 않음).';
    }

    var h = '<div class="p3p-head"><div class="p3p-tt"><b>' + esc(spec.name || p.name || '') + '</b>' +
      '<span class="p3p-sub">' + badge + ' <em>' + esc(p.sub || spec.status || '') + '</em></span></div>' +
      '<button type="button" class="p3p-x" data-p3px aria-label="패널 닫기">×</button></div>';
    h += '<div class="p3p-body">';
    h += '<div class="p3p-rows">';
    rows.forEach(function (r) { h += '<div class="p3p-row"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>'; });
    h += '<div class="p3p-row" data-p3elev><span>대지 표고</span><b>표고 조회 중…</b></div>';
    h += '<div class="p3p-row" data-p3gl><span>기준 GL · 절·성토</span><b>표고 조회 중…</b></div>';
    h += '<div class="p3p-row" data-p3ramp><span>램프 유형</span><b>표고 조회 중…</b></div>';
    h += '</div>';
    h += '<div class="p3p-mass"><div class="k">🧊 3D 매스 <span class="tag">' + (F > 0 ? (parcel ? '필지' : '추정') : '불가') + '</span></div><div class="v">' + esc(massLine) + '</div>';
    if (spec.basis && spec.basis.length) h += '<div class="p3p-basis">근거: ' + esc(spec.basis.join(' · ')) + '</div>';
    if (spec.assumed && spec.assumed.length) h += '<div class="p3p-basis warn">가정: ' + esc(spec.assumed.join(' · ')) + '</div>';
    if (parcel) h += '<div class="p3p-basis">필지: VWorld 연속지적도 ' + esc(parcel.pnu) + ' → 흰 점선이 대지 경계입니다.</div>';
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
    S.root = null; S.map = null; S.open = false; S.singleTerrain = null; S.sat = null;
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
      '<span style="flex:1"></span>' +
      (single ? '' : '<button type="button" data-p3fit style="border:1px solid #2b4159;background:#14263a;color:#fff;border-radius:8px;padding:5px 10px;cursor:pointer">전체 보기</button>') +
      '<button type="button" data-p3sat style="border:1px solid #2b4159;background:#14263a;color:#fff;border-radius:8px;padding:5px 10px;cursor:pointer" title="브이월드 위성지도(영상+라벨)를 배경에 깝니다(기본 ON) — 불러오지 못하면 OpenFreeMap 벡터 배경으로 자동 복귀">🛰️ 위성지도</button>' +
      '<button type="button" data-p3close style="border:1px solid #2b4159;background:#14263a;color:#fff;border-radius:8px;padding:5px 10px;cursor:pointer">' + (single ? '닫기' : '2D 지도로 돌아가기') + '</button></div>';
    root.innerHTML = bar +
      '<div class="p3body"><div id="p3map" class="p3map"></div><aside id="p3panel" class="p3panel hide" aria-label="자산 3D 정보"></aside></div>' +
      '<div id="p3note" style="padding:6px 12px;background:#0e1c2c;border-top:1px solid #22344a;font-size:11.5px;color:#9fb0c4;flex:0 0 auto"></div>';
    document.body.appendChild(root);
    document.body.style.overflow = 'hidden';
    S.root = root; S.open = true;
    root.querySelector('[data-p3close]').addEventListener('click', close);
    document.addEventListener('keydown', onKey);

    var panelEl = root.querySelector('#p3panel');
    /* 🛰️ 브이월드 위성지도 배경 상태 (2027-01-02 기본 ON) */
    var satSt = { on: false, loading: false, failed: false, source: '', baseIds: [], tried: false };
    S.sat = satSt;
    var noteBase = '';
    function satSuffix() {
      if (satSt.loading) return '배경: 브이월드 위성지도 확인 중…';
      if (satSt.on) return '배경: 브이월드 위성지도(' + (String(satSt.source).indexOf('Hybrid') === 0 ? '영상·라벨' : '영상') + ') © VWorld(국토교통부)';
      if (satSt.failed) return '배경: OpenFreeMap 벡터 타일·건물 입체(위성지도 응답 없음 — 자동 폴백)';
      return '배경: OpenFreeMap 벡터 타일·건물 입체';
    }
    function applyNote() {
      try {
        var n = root.querySelector('#p3note');
        if (n) n.textContent = (noteBase ? noteBase + ' · ' : '') + satSuffix();
      } catch (e0) { }
    }
    function setSatBtn() {
      var b = root.querySelector('[data-p3sat]');
      if (!b) return;
      b.classList.toggle('on', !!satSt.on);
      b.setAttribute('aria-pressed', String(!!satSt.on));
      b.disabled = !!satSt.loading;
      b.style.background = satSt.on ? '#b08d3f' : '#14263a';
      b.style.borderColor = satSt.on ? '#b08d3f' : '#2b4159';
      b.style.color = satSt.on ? '#1c1405' : '#fff';
      b.textContent = satSt.loading ? '🛰️ 위성 확인 중…' : (satSt.on ? '🛰️ 위성지도 ON' : '🛰️ 위성지도');
    }
    function satApplyVis() {
      var m2 = S.map; if (!m2) return;
      try {
        for (var i = 0; i < satSt.baseIds.length; i++) {
          if (m2.getLayer(satSt.baseIds[i])) m2.setLayoutProperty(satSt.baseIds[i], 'visibility', satSt.on ? 'none' : 'visible');
        }
        if (m2.getLayer('vw-sat-layer')) m2.setLayoutProperty('vw-sat-layer', 'visibility', satSt.on ? 'visible' : 'none');
      } catch (e1) { }
    }
    function satProbeAndAdd() {
      var m2 = S.map; if (!m2) return;
      var C = m3SatCfg();
      if (!C.key) { satSt.failed = true; satSt.loading = false; setSatBtn(); applyNote(); return; }
      var ctr = m2.getCenter ? m2.getCenter() : { lat: 37.5, lng: 127 };
      var txy = m3SatTileXY(ctr.lat, ctr.lng, 16);
      satSt.loading = true; satSt.failed = false; setSatBtn(); applyNote();
      var si = 0;
      function next() {
        if (!S.root || S.map !== m2) return;
        if (si >= M3_SAT_LAYERS.length) { satSt.loading = false; satSt.failed = true; satSt.on = false; satApplyVis(); setSatBtn(); applyNote(); return; }
        var s = M3_SAT_LAYERS[si++];
        m3SatLoadImg(m3SatUrl(C.key, s.layer, s.ext, 16, txy.x, txy.y), 6000).then(function (img) {
          if (!S.root || S.map !== m2) return;
          if (!img) { next(); return; }
          try {
            if (!m2.getSource('vw-sat')) {
              m2.addSource('vw-sat', {
                type: 'raster', tiles: ['https://api.vworld.kr/req/wmts/1.0.0/' + encodeURIComponent(C.key) + '/' + s.layer + '/{z}/{y}/{x}.' + s.ext],
                tileSize: 256, maxzoom: 19, attribution: '© VWorld(국토교통부)'
              });
              var beforeId = null, ls = m2.getStyle().layers || [];
              for (var li = 0; li < ls.length; li++) { if (ls[li].id !== 'background' && ls[li].id.indexOf('jk-') !== 0 && ls[li].id !== 'vw-sat-layer') { beforeId = ls[li].id; break; } }
              m2.addLayer({ id: 'vw-sat-layer', type: 'raster', source: 'vw-sat', paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 } }, beforeId || undefined);
            }
            satSt.source = s.layer + '/' + s.ext;
            satSt.loading = false; satSt.failed = false; satSt.on = true; satSt.tried = true;
            satApplyVis(); setSatBtn(); applyNote();
          } catch (eAdd) { satSt.loading = false; satSt.failed = true; satSt.on = false; setSatBtn(); applyNote(); }
        });
      }
      next();
    }
    var satBtn = root.querySelector('[data-p3sat]');
    if (satBtn) satBtn.addEventListener('click', function () {
      if (satSt.loading) return;
      if (satSt.on) { satSt.on = false; satApplyVis(); setSatBtn(); applyNote(); return; }
      if (satSt.source && S.map && S.map.getLayer('vw-sat-layer')) { satSt.on = true; satApplyVis(); setSatBtn(); applyNote(); return; }
      satProbeAndAdd();
    });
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
      loadElevN(item);
      try { if (S.map) setTimeout(function () { try { S.map.resize(); } catch (e) { } }, 30); } catch (e2) { }
    }

    /* 다건 3D 지도에서 핀을 눌렀을 때 — 그 물건 자리로 날아가 3D 매스(필지·지하·램프·DEM)를 세웁니다 (2027-01-02).
       단건 보기(🧊 3D로 보기)와 같은 레이어 구성을 핀 선택 때마다 다시 그립니다. */
    function focusMass(x) {
      var m2 = S.map; if (!m2 || !m2.isStyleLoaded || !m2.isStyleLoaded()) return;
      var spec = x && x.p ? x.p.spec : null; if (!spec) return;
      var parcel = parcelOf(x.p.id);
      var pm = (parcel && spec) ? parcelMass(spec, parcel) : null;
      var hM = Math.max(3, (spec.floorsAbove || 1) * (spec.fh || 10) + 0.5);
      var mg = pm ? massGeoFrom(pm.rings, hM, tempColor(spec.temp), spec.name) : massGeojson(spec, x.lat, x.lng);
      ['jk-dem-ext', 'jk-pad-ext', 'jk-parcel-line', 'jk-base-fill', 'jk-base-line', 'jk-base-lab', 'jk-ramp-fill', 'jk-ramp-line', 'jk-mass-outline', 'jk-mass-ext'].forEach(function (id) { try { if (m2.getLayer(id)) m2.removeLayer(id); } catch (e0) { } });
      ['jk-dem', 'jk-pad', 'jk-parcel', 'jk-base', 'jk-ramp', 'jk-mass'].forEach(function (id) { try { if (m2.getSource(id)) m2.removeSource(id); } catch (e0) { } });
      S.singleTerrain = null;
      if (parcel) {
        try {
          m2.addSource('jk-parcel', { type: 'geojson', data: { type: 'FeatureCollection', features: parcel.rings.map(function (r) { return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [r] }, properties: {} }; }) } });
          m2.addLayer({ id: 'jk-parcel-line', type: 'line', source: 'jk-parcel', paint: { 'line-color': '#ffffff', 'line-width': 1.6, 'line-opacity': 0.95, 'line-dasharray': [2, 1.4] } });
        } catch (eP) { /* noop */ }
      }
      if (pm && pm.basement && pm.basement.length) {
        try {
          var bLab = '지하 ' + spec.floorsBelow + '층 · 약 ' + fmt1(spec.floorsBelow * 3.6) + 'm';
          m2.addSource('jk-base', { type: 'geojson', data: { type: 'FeatureCollection', features: pm.basement.map(function (r) { return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [r] }, properties: { lab: bLab } }; }) } });
          m2.addLayer({ id: 'jk-base-fill', type: 'fill', source: 'jk-base', paint: { 'fill-color': '#7c3aed', 'fill-opacity': 0.55 } });
          m2.addLayer({ id: 'jk-base-line', type: 'line', source: 'jk-base', paint: { 'line-color': '#c4b5fd', 'line-width': 1.5, 'line-opacity': 0.95 } });
          m2.addLayer({ id: 'jk-base-lab', type: 'symbol', source: 'jk-base', layout: { 'text-field': ['get', 'lab'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ede9fe', 'text-halo-color': '#2e1065', 'text-halo-width': 1.6 } });
        } catch (eB) { /* noop */ }
      }
      if (pm && pm.ramp) {
        try {
          m2.addSource('jk-ramp', { type: 'geojson', data: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [pm.ramp] }, properties: {} }] } });
          m2.addLayer({ id: 'jk-ramp-fill', type: 'fill', source: 'jk-ramp', paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.9 } });
          m2.addLayer({ id: 'jk-ramp-line', type: 'line', source: 'jk-ramp', paint: { 'line-color': '#78350f', 'line-width': 1.2 } });
        } catch (eR) { /* noop */ }
      }
      if (mg) {
        try {
          m2.addSource('jk-mass', { type: 'geojson', data: mg });
          m2.addLayer({ id: 'jk-mass-outline', type: 'line', source: 'jk-mass', paint: { 'line-color': '#ffffff', 'line-width': 1.6, 'line-opacity': 0.85 } });
          m2.addLayer({ id: 'jk-mass-ext', type: 'fill-extrusion', source: 'jk-mass', paint: { 'fill-extrusion-height': ['coalesce', ['get', 'h'], 10], 'fill-extrusion-base': 0, 'fill-extrusion-color': ['coalesce', ['get', 'color'], '#2f6fed'], 'fill-extrusion-opacity': 0.82, 'fill-extrusion-vertical-gradient': true } });
        } catch (eE) { /* noop */ }
      }
      S.singleTerrain = { lat: x.lat, lng: x.lng, massGeo: mg, hSingle: hM, padRings: (parcel ? parcel.rings : (pm ? pm.rings : null)) };
      try {
        var z = fitZoom(x.lat, Math.max(Math.sqrt(spec.footprintM2 || 0) * 2.2, pm ? Math.sqrt(pm.areaM2) * 1.8 : 0));
        m2.flyTo({ center: [x.lng, x.lat], zoom: z, pitch: 60, bearing: -18, speed: 0.9 });
      } catch (eF) { /* noop */ }
    }

    loadLib(function (err) {
      if (!S.root) return;
      if (err) { root.querySelector('#p3note').textContent = '3D 엔진(maplibre)을 불러오지 못했습니다 — 네트워크를 확인해 주세요.'; return; }
      var center = [126.978, 37.5665], zoom = 11.5;
      var multiCluster = null;
      if (pts.length) {
        if (single) {
          center = [focused.lng, focused.lat]; zoom = 16.3;
        } else if (pts.length === 1) {
          center = [pts[0].lng, pts[0].lat]; zoom = 15;
        } else {
          multiCluster = densestCluster(pts);
          center = [multiCluster.lng, multiCluster.lat]; zoom = multiCluster.zoom;
        }
      }
      var singleSpec = single && focused.p.spec ? focused.p.spec : null;
      /* 필지(연속지적도) 경계 — 있으면 그 모양에 매스를 앉힙니다. 없으면 기존 정방형 추정. */
      var singleParcel = single ? parcelOf(focused.p.id) : null;
      var singleMass = (singleSpec && singleParcel) ? parcelMass(singleSpec, singleParcel) : null;
      var hSingle = singleSpec ? Math.max(3, (singleSpec.floorsAbove || 1) * (singleSpec.fh || 10) + 0.5) : 0;
      var massGeo = singleSpec ? (singleMass ? massGeoFrom(singleMass.rings, hSingle, tempColor(singleSpec.temp), singleSpec.name) : massGeojson(singleSpec, focused.lat, focused.lng)) : null;
      var baseGeo = null, rampGeo = null, parcelGeo = null;
      if (singleMass && singleMass.basement && singleMass.basement.length) {
        var bLab = '지하 ' + singleSpec.floorsBelow + '층 · 약 ' + fmt1(singleSpec.floorsBelow * 3.6) + 'm';
        baseGeo = { type: 'FeatureCollection', features: singleMass.basement.map(function (r) { return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [r] }, properties: { lab: bLab } }; }) };
      }
      if (singleMass && singleMass.ramp) rampGeo = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [singleMass.ramp] }, properties: {} }] };
      if (singleParcel) parcelGeo = { type: 'FeatureCollection', features: singleParcel.rings.map(function (r) { return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [r] }, properties: {} }; }) };
      if (single && singleSpec && massGeo) zoom = fitZoom(focused.lat, Math.max(Math.sqrt(singleSpec.footprintM2) * 2.2, singleMass ? Math.sqrt(singleMass.areaM2) * 1.8 : 0));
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
        /* 단건 — 연속지적도 대지 경계(흰 점선) · 지하층(반투명 보라) · 지하 램프(주황 띠) */
        if (parcelGeo) {
          try {
            map.addSource('jk-parcel', { type: 'geojson', data: parcelGeo });
            map.addLayer({ id: 'jk-parcel-line', type: 'line', source: 'jk-parcel', paint: { 'line-color': '#ffffff', 'line-width': 1.4, 'line-opacity': 0.9, 'line-dasharray': [2, 1.4] } });
          } catch (ePcl) { /* noop */ }
        }
        if (baseGeo) {
          try {
            map.addSource('jk-base', { type: 'geojson', data: baseGeo });
            map.addLayer({ id: 'jk-base-fill', type: 'fill', source: 'jk-base', paint: { 'fill-color': '#7c3aed', 'fill-opacity': 0.55 } });
            map.addLayer({ id: 'jk-base-line', type: 'line', source: 'jk-base', paint: { 'line-color': '#c4b5fd', 'line-width': 1.5, 'line-opacity': 0.95 } });
            map.addLayer({ id: 'jk-base-lab', type: 'symbol', source: 'jk-base', layout: { 'text-field': ['get', 'lab'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ede9fe', 'text-halo-color': '#2e1065', 'text-halo-width': 1.6 } });
          } catch (eBs) { /* noop */ }
        }
        if (rampGeo) {
          try {
            map.addSource('jk-ramp', { type: 'geojson', data: rampGeo });
            map.addLayer({ id: 'jk-ramp-fill', type: 'fill', source: 'jk-ramp', paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.9 } });
            map.addLayer({ id: 'jk-ramp-line', type: 'line', source: 'jk-ramp', paint: { 'line-color': '#78350f', 'line-width': 1.2 } });
          } catch (eRp) { /* noop */ }
        }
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
          if (hit && !single) { try { focusMass(hit); } catch (eFM) { /* noop */ } showPanel(hit); }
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
          /* DEM 지형 블록·GL 판·매스 base 를 패널 조회 결과로 붙이기 위해 보관 */
          S.singleTerrain = { lat: focused.lat, lng: focused.lng, massGeo: massGeo, hSingle: hSingle, padRings: (singleParcel ? singleParcel.rings : (singleMass ? singleMass.rings : null)) };
          if (focused.p.spec) showPanel(focused);
        } else if (pts.length > 1) {
          /* 2027-01-02 — 전체를 fitBounds 로 담으면 zoom 6.3(전국) 이 되어 3D 가 보이지 않습니다.
             시작은 가장 밀집한 권역을 확대해 열고, 「전체 보기」를 누를 때만 전체를 담습니다. */
          var fitAll = function () {
            var b = new maplibregl.LngLatBounds();
            pts.forEach(function (x) { b.extend([x.lng, x.lat]); });
            try { map.fitBounds(b, { padding: 70, maxZoom: 14.5, pitch: 45, bearing: -18 }); } catch (e) { /* noop */ }
          };
          var fb2 = root.querySelector('[data-p3fit]');
          if (fb2) fb2.addEventListener('click', fitAll);
        }
        var noteTxt;
        if (single && massGeo) {
          noteTxt = (singleMass ? '흰 실선 입체 = 연속지적도 필지 경계에 앉힌 추정 매스 · 흰 점선 = 대지 경계' + (baseGeo ? ' · 보라 반투명 = 지하층 · 주황 띠 = 지하 램프(가정)' : '') : '흰 테두리 입체 = 물건 스펙에서 역산한 정방형 추정 매스(필지 경계 미확보 · 실제 도면 형상 아님)') + ' · 핀·패널에서 상세와 「📐 실내외 3D 시뮬레이션」을 엽니다.';
        } else if (single) {
          noteTxt = '이 물건 한 건만 표시 — 면적이 없어 추정 매스는 그리지 않았습니다. 핀을 누르면 상세 열기 버튼이 나옵니다.';
        } else {
          noteTxt = '핀을 누르면 자산 3D 정보 패널이 열립니다 · 가장 밀집한 권역(물건 ' + (multiCluster && multiCluster.n ? multiCluster.n : 0) + '건)부터 보여 줍니다 — 전국은 상단 「전체 보기」';
        }
        noteBase = noteTxt;
        applyNote();
        /* 🛰️ 위성지도 배경 — 기본 ON (실패하면 벡터 배경 그대로 + 안내) */
        try {
          var baseLayers = (map.getStyle().layers || []).filter(function (l) { return l.id.indexOf('jk-') !== 0 && l.id !== 'vw-sat-layer'; });
          satSt.baseIds = baseLayers.map(function (l) { return l.id; });
          satProbeAndAdd();
        } catch (eSat0) { /* noop */ }
      });
      map.on('error', function (e) {
        try {
          if (e && e.sourceId === 'vw-sat') return;   /* 위성 타일 일부 오류는 배경 오류로 덮지 않음 */
          var elN = root.querySelector('#p3note');
          if (elN) elN.textContent = (noteBase ? noteBase + ' · ' : '') + '3D 타일 오류 — ' + (e && e.error && e.error.message ? e.error.message : '네트워크 확인') + ' · ' + satSuffix();
        } catch (x) { /* noop */ }
      });
    });
  }
  window.NBL_3D = { open: open, close: close, isOpen: function () { return S.open; }, map: function () { return S.map; }, sat: function () { return S.sat || null; } };
})();
