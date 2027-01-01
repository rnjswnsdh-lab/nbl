/* =========================================================================
   NBL — 개략 설계 (신축부지 중심 개략 가설계 · 사업수지 · 용적률 시뮬레이션)
   -------------------------------------------------------------------------
   JK 캐피탈마켓(캐마)의 개략설계 모듈 구성을 그대로 참고·이식해 NBL 물류
   신축부지용으로 맞춘 화면입니다. (2026-12-31 전면 재구축)
     · 매스 스터디  ← 캐마 mass_study.js 의 calc() 흐름(대지 × 건폐율 → 건축면적,
                      대지 × 용적률 → 지상 연면적, 건축면적 × 0.92 × 지하층수 = 지하,
                      전용률·층고·물류 지표[램프·도크·접안장·주차]) + 단면·배치 도식
     · 사업수지      ← 캐마 devcase.js 의 model()/solveLand() 구조(사업비 → NOI → Exit Cap
                      → IRR → 역산 매입가 → 민감도)에 PF 금융비용·YoC·개발이익(+마진)을 더함
     · 공사비 단가   ← 캐마 construction_cost.js(범CM 2026.02 공개 공사비) + Newmark 1H26
     · 용적률 비교   ← 현재 입력 vs 법정 허용(프리셋) vs 상한(인센티브 가정) vs 확인 허가 연면적
   · 값이 없는 칸은 0이나 임의값으로 만들지 않고 '미확인 · 산출 불가'와 사유를 표시합니다.
   · 바꾼 값은 이 브라우저에만 저장되는 로컬 미리보기입니다(서버·다른 팀원에게 저장 안 됨).
   · 공개 화면이므로 비공개 메모·담당자 연락처·내부 문구는 표시하지 않습니다.
   공개 API: window.NBL_MASS.view() · .mount() · .calcMass() · .calcCase() · .state
   ========================================================================= */
(function () {
  'use strict';

  var PY = 3.305785;                 /* 1평 = 3.305785㎡ */
  var SKEY = 'nbl:mass:v1';
  var DISCLAIM = '초기 사업성 검토용 개략 가설계이며 인허가·실시설계 CAD 도면이 아닙니다.';

  /* ── util ───────────────────────────────────────────────────────────── */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function isNum(v) { return v !== null && v !== undefined && v !== '' && isFinite(+v); }
  function cN(v) { return isNum(v) ? Math.round(+v).toLocaleString('ko-KR') : '—'; }
  function cD1(v) { return isNum(v) ? (Math.round(+v * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) : '—'; }
  function cD2(v) { return isNum(v) ? (Math.round(+v * 100) / 100).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : '—'; }
  function numIn(v) { return isNum(v) ? String(Math.round(+v * 100) / 100) : ''; }
  function toast(msg) {
    var t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2400);
  }
  /* 화면에 보내는 텍스트 정리 — 내부 레코드 표기·연락처는 내보내지 않습니다. */
  function cleanText(s) {
    return String(s == null ? '' : s)
      .replace(/\s*·?\s*NAI\s*내부\s*레코드\s*\S+/g, '')
      .replace(/NAI\s*내부\s*레코드/g, 'DB 레코드')
      .replace(/내부\s*레코드/g, 'DB 레코드');
  }
  /* 등급 표기 — 확정 / 확인 / 실측·산출 / 추정 / 직접 / 미확인 */
  function gradeTag(g) {
    var s = String(g || '미확인');
    var u = s.replace(/미확인/g, '');
    function tag(cls, tx) { return '<span class="gr ' + cls + '" title="' + esc(s) + '">' + tx + '</span>'; }
    if (/확정/.test(u)) return tag('ok', '확정');
    if (/^확인|확인\(|확인(?![가-힣])/.test(s)) return tag('ok', '확인');
    if (/실측/.test(u)) return tag('mes', '실측');
    if (/산출/.test(u)) return tag('mes', '산출');
    if (/추정|가정/.test(u)) return tag('est', '추정');
    if (/직접입력/.test(u)) return tag('est', '직접');
    return tag('unk', '미확인');
  }

  /* ── 1. 용도지역 프리셋 — 물류센터(창고) 주요 용도지역 ────────────────
     근거: 국토의 계획 및 이용에 관한 법률 시행령 §84(건폐율)·§85(용적률).
     값은 "법정 상한"이며 실제 한도는 시·군 도시계획조례·지구단위계획이 더 낮게 정합니다. */
  var ZONES = [
    { k: '계획관리', n: '계획관리지역(창고)', bcr: 40, far: 120 },
    { k: '생산관리', n: '생산관리지역', bcr: 40, far: 100 },
    { k: '보전관리', n: '보전관리지역', bcr: 20, far: 80 },
    { k: '자연녹지', n: '자연녹지지역', bcr: 20, far: 100 },
    { k: '자연보전', n: '자연보전지역', bcr: 20, far: 80 },
    { k: '농림', n: '농림지역', bcr: 20, far: 100 },
    { k: '일반공업', n: '일반공업지역', bcr: 70, far: 350 },
    { k: '준공업', n: '준공업지역', bcr: 70, far: 400 },
    { k: '전용공업', n: '전용공업지역', bcr: 70, far: 300 },
    { k: '유통상업', n: '유통상업지역', bcr: 80, far: 1100 },
    { k: '일반상업', n: '일반상업지역', bcr: 80, far: 1300 },
    { k: '근린상업', n: '근린상업지역', bcr: 70, far: 900 },
    { k: '준주거', n: '준주거지역', bcr: 70, far: 500 }
  ];
  function zoneOfKey(k) { for (var i = 0; i < ZONES.length; i++) if (ZONES[i].k === k) return ZONES[i]; return null; }
  function zoneOfText(s) {
    s = String(s || '');
    var order = ['계획관리', '생산관리', '보전관리', '자연녹지', '자연보전', '농림', '일반공업', '전용공업', '준공업', '유통상업', '근린상업', '일반상업', '준주거'];
    for (var i = 0; i < order.length; i++) if (s.indexOf(order[i]) >= 0) return order[i];
    return '';
  }

  /* ── 2. 물류센터 실무 지표 기본값 — 캐마 mass_study.js LOGI 와 같은 값
     램프 경사 10%(1:10) · 유효폭 7.5m+여유 1.5m · 도크 피치 3.8m · 접안장 깊이 32m ·
     일일 도크 처리 15대 · 대당 150㎡ · 유효고 10m · 바닥하중 2.0t/㎡ · 둘레 활용 45% */
  var LOGI = { clearH: 10, floorLoad: 2.0, slope: 10, rampW: 7.5, rampShoulder: 1.5, dockPitch: 3.8, apronD: 32, dockPerDay: 15, m2PerTruck: 150, usablePerim: 0.45 };
  var PARK_M2 = 400;              /* 주차장법 시행령 별표1 — 창고 400㎡당 1대 */
  var DEF = {
    basement: 0, eff: 92, fh상온: 10, fh저온: 12, clearH상온: 10, clearH저온: 12,
    acqPct: 4.6, designPct: 6, reservePct: 5, opexPct: 8, devYears: 2, holdYears: 5, growthPct: 2,
    stabMonths: 12, ltv: 60, finRate: 5.2, exitCostPct: 0.5, tgt: 12, inc: 20
  };
  /* 공사비 단가 프리셋 (만원/평) — Newmark 1H26(캐마 devcase.js) · 범CM 2026.02(캐마 construction_cost.js) */
  var COST_PRESETS = [
    { v: 525, temp: '상온', n: 'Newmark 상온 525', src: '물류센터 상온 450~600만원/평 중앙값 — Newmark 1H26', grade: '추정(근거)' },
    { v: 850, temp: '저온', n: 'Newmark 저온 850', src: '물류센터 저온 700~1,000만원/평 중앙값 — Newmark 1H26', grade: '추정(근거)' },
    { v: 400, temp: '상온', n: '범CM 상온 400', src: '범CM 건축물 유형별 공사비 2026.02 — 물류창고(상온) 3,800~4,200천원/평 중앙값 · VAT 별도 · 연면적 1만평 기준 · 간접비 포함(2026-12-20 조회)', grade: '확인(공개 단가)' },
    { v: 510, temp: '저온', n: '범CM 저온 510', src: '범CM 건축물 유형별 공사비 2026.02 — 물류창고(냉동/냉장) 4,800~5,400천원/평 중앙값 · VAT 별도 · 연면적 1만평 기준 · 간접비 포함(2026-12-20 조회)', grade: '확인(공개 단가)' }
  ];
  /* 목표 수익률 — 캐마 devcase.js PROFILES (2026-12-28 사내 기준) */
  var PROFILES = [
    { k: '코어 앤 코어플러스', irr: 10.0 },
    { k: '밸류애드', irr: 12.0 },
    { k: '오퍼튜닉', irr: 18.0 }
  ];

  /* ── 3. 상태 (브라우저 로컬 미리보기) ─────────────────────────────── */
  var ST = { q: '', filter: 'site', mreg: '', sort: 'land', target: 30000, only: false, sel: '', tgt: DEF.tgt, inc: DEF.inc, ov: {} };
  (function loadST() {
    try {
      var o = JSON.parse(localStorage.getItem(SKEY) || 'null');
      if (!o || typeof o !== 'object') return;
      if (typeof o.filter === 'string') ST.filter = o.filter;
      if (typeof o.mreg === 'string') ST.mreg = o.mreg;
      if (typeof o.sort === 'string') ST.sort = o.sort;
      if (isNum(o.target) && +o.target >= 1000) ST.target = Math.round(+o.target);
      if (o.only) ST.only = true;
      if (typeof o.sel === 'string') ST.sel = o.sel;
      if (isNum(o.tgt)) ST.tgt = +o.tgt;
      if (isNum(o.inc)) ST.inc = +o.inc;
      if (o.ov && typeof o.ov === 'object') ST.ov = o.ov;
    } catch (e) { /* 저장소 차단 시 기본값 */ }
  })();
  function saveST() {
    try {
      localStorage.setItem(SKEY, JSON.stringify({ filter: ST.filter, mreg: ST.mreg, sort: ST.sort, target: ST.target, only: ST.only, sel: ST.sel, tgt: ST.tgt, inc: ST.inc, ov: ST.ov }));
    } catch (e) { /* noop */ }
  }
  function ovOf(key) { return ST.ov[key] || {}; }
  function ovMut(key) { if (!ST.ov[key]) ST.ov[key] = {}; return ST.ov[key]; }

  /* ── 4. 후보(신축부지) 목록 구성 ──────────────────────────────────────
     · dev    개발(인허가) — 창고·물류 인허가 건(건축HUB · RSQUARE 공급예정 포함)
     · mpl    물류 가능 후보 부지(대지 3,000평 이상)
     · vestas 3트랙 후보 28건(기존 19 + 신규 9) — data/nbl_vestas.js
     · props  물류 물건(기존 자산) — 기존 화면의 물류 물건 후보를 그대로 흡수 */
  function pctOf(s) { var m = String(s || '').match(/([\d.]+)\s*%/); return m ? +m[1] : null; }
  function numFromM2(s) { var m = String(s || '').match(/([\d,]+(?:\.\d+)?)\s*㎡/); return m ? (parseFloat(m[1].replace(/,/g, '')) / PY) : null; }
  function parseEok(s) { var m = String(s || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*억/); return m ? +m[1] : null; }
  function landFromScale(x) {
    var sc = String((x && x.scale) || ''); if (!/대지/.test(sc)) return null;
    var seg = sc.split('대지')[1] || '';
    var m = seg.match(/([\d,]+(?:\.\d+)?)\s*평/); if (m) return parseFloat(m[1].replace(/,/g, ''));
    var l = numFromM2(seg); return l > 0 ? l : null;
  }
  function landOfProps(x) {
    var t = String(x.zone_daeji || '');
    var m = t.match(/([\d,]+(?:\.\d+)?)\s*평/);
    if (m) return parseFloat(m[1].replace(/,/g, ''));
    var l = numFromM2(t); if (l > 0) return l;
    var s = String(x.land || ''); var p = s.match(/([\d,]+(?:\.\d+)?)\s*평/); if (p) return parseFloat(p[1].replace(/,/g, ''));
    var l2 = numFromM2(s); if (l2 > 0) return l2;
    return landFromScale(x);
  }
  function landOfDev(x) {
    var l = numFromM2(x.land); if (l > 0) return l;
    var s = landFromScale(x); if (s) return s;
    return null;
  }
  function tempOf(s) {
    s = String(s || '');
    var c = /저온|냉동|냉장/.test(s), w = /상온/.test(s);
    if (c && w) return '복합';
    if (c) return '저온';
    if (w) return '상온';
    if (/복합/.test(s)) return '복합';
    return '';
  }
  function hasCoord(x) {
    if (!x) return false;
    var la = parseFloat(x.lat), ln = parseFloat(x.lng);
    return isFinite(la) && isFinite(ln) && Math.abs(la) > 0.1 && Math.abs(ln) > 0.1;
  }
  /* 지도로 넘길 수 있는 건인지 — 스타일 후보는 지도 레이어에 올라간 건(핵심 권역)만 */
  function canMap(c) {
    if (!c || !c.coord) return false;
    if (c.src !== 'vestas') return true;
    var arr = (window.NBL && window.NBL.all) ? window.NBL.all('vestas') : [];
    for (var i = 0; i < arr.length; i++) if (String(arr[i].id) === c.id || String(arr[i].no) === c.id) return true;
    return false;
  }
  var CAND = null, CAND_SIG = '';
  function getCands() {
    var NB = window.NBL || {};
    var all = NB.all || function () { return []; };
    var dev = all('dev') || [], mpl = all('mpl') || [], props = all('props') || [];
    var VX = window.NBL_VESTAS || {}; var vitems = VX.items || [];
    var sig = [dev.length, mpl.length, props.length, vitems.length].join('|');
    if (CAND && CAND_SIG === sig) return CAND;
    var out = [];
    var TRCOL = { A: '#b08d3f', B: '#0f766e', D: '#7c3aed' };

    /* 개발(인허가) — 창고·물류 인허가 건 */
    dev.forEach(function (x) {
      var hay = String(x.name || '') + ' ' + String(x.use || '') + ' ' + String(x.grp || '') + ' ' + String(x.sub || '');
      if (!/창고|물류/.test(hay)) return;
      var rsq = /rsquare|공급예정/i.test([x.sub, x.src, x.source, x.status, x.grp].join(' '));
      out.push({
        key: 'dev:' + x.id, src: 'dev', id: x.id, x: x,
        name: x.name || x.id, region: x.region || '', address: x.address || '',
        kind: '개발(인허가)', subKind: x.use || '', badge: rsq ? '공급예정' : '인허가', color: rsq ? '#0e7490' : '#8b5cf6',
        landPy: landOfDev(x), gfaPermitPy: (+x.size_py > 0 ? +x.size_py : null), permitLabel: '허가 연면적(건축HUB)', existingPy: 0,
        zoneText: x.zone || '', zoneKey: zoneOfText(x.zone), zoneGrade: x.zone ? '확인(건축HUB)' : '미확인', zoneSrc: '',
        bcr: null, far: null, msBasis: '', msGrade: '',
        temp: tempOf(x.use), use: x.use || '', stage: x.stage || '', permit: x.permit || '', status: x.status || '',
        owner: x.owner || '', amc: x.amc || '', priceStr: x.price || '', scale: x.scale || '',
        rsq: rsq, vestasNew: false, track: '', tier: 9,
        coord: hasCoord(x)
      });
    });

    /* 후보 부지(mpl) */
    mpl.forEach(function (x) {
      if (!(+x.size_py > 0)) return;
      out.push({
        key: 'mpl:' + x.id, src: 'mpl', id: x.id, x: x,
        name: x.name || x.id, region: x.region || '', address: x.address || '',
        kind: '후보 부지(mpl)', subKind: x.sub || '', badge: '부지', color: '#65a30d',
        landPy: +x.size_py, gfaPermitPy: null, permitLabel: '', existingPy: 0,
        zoneText: x.zone || '', zoneKey: zoneOfText(x.zone), zoneGrade: x.zone ? '확인(DB)' : '미확인', zoneSrc: '',
        bcr: null, far: null, msBasis: '', msGrade: '',
        temp: '', use: x.use || '', stage: '', permit: '', status: x.status || '',
        owner: x.owner || '', amc: x.amc || '', priceStr: x.price || '', scale: x.scale || '',
        rsq: false, vestasNew: false, track: '', tier: 9,
        coord: hasCoord(x)
      });
    });

    /* 3트랙 후보(베스타스) — 기존 19 + 신규 9 */
    vitems.forEach(function (x) {
      var ms = x.mass_study || {};
      var z = (x.zone && typeof x.zone === 'object') ? x.zone : { zone: String(x.zone || '') };
      var zt = String(z.zone || '');
      var zk = zoneOfText(zt);
      var bcr = ms.bcr != null ? +ms.bcr : (x.code && x.code.bcr != null ? +x.code.bcr : null);
      var far = ms.far != null ? +ms.far : (x.code && x.code.far != null ? +x.code.far : null);
      var isNew = /^N-/.test(String(x.no || ''));
      out.push({
        key: 'vestas:' + x.no, src: 'vestas', id: String(x.no), x: x,
        name: x.name || x.no, region: x.region || '', address: x.address || x.jibun || '',
        kind: '3트랙 후보', subKind: (x.track === 'A' ? 'A 신축부지' : (x.track === 'B' ? 'B 리모델링·증축' : (x.track === 'D' ? 'D 운용사 보유' : ''))) + (isNew ? ' · 신규' : ''),
        badge: (x.track || '?') + (isNew ? 'N' : ''), color: TRCOL[x.track] || '#94a3b8',
        landPy: (+x.land_py > 0 ? +x.land_py : (+ms.land_py > 0 ? +ms.land_py : null)),
        gfaPermitPy: (+x.gfa_py > 0 ? +x.gfa_py : null), permitLabel: '허가·표기 연면적', existingPy: +x.existing_py || 0,
        zoneText: zt, zoneKey: zk, zoneGrade: (z.grade || '미확인') + (z.src ? ' · ' + z.src : ''), zoneSrc: '',
        bcr: bcr, far: far,
        msBasis: (ms.grade ? String(ms.grade) : ((x.code && x.code.basis) ? String(x.code.basis) : '후보 데이터 가정')) + (ms.src ? ' · ' + ms.src : ''),
        msGrade: (ms.grade ? String(ms.grade) : ((x.code && x.code.basis) ? String(x.code.basis) : '')),
        temp: tempOf(x.temp), use: '', stage: /공사중/.test(String(x.status || '')) ? '공사중' : '', permit: '', status: x.status || '',
        owner: x.owner || x.landlord || '', amc: '', priceStr: x.price || '', scale: x.land || '',
        rsq: false, vestasNew: isNew, track: x.track || '', tier: (x.region && ['용인', '오산', '화성', '수원'].indexOf(x.region) >= 0) ? 0 : (['안성', '이천'].indexOf(x.region) >= 0 ? 1 : 2),
        coord: hasCoord(x)
      });
    });

    /* 물류 물건(기존 자산) — 기존 화면의 후보를 그대로 흡수 */
    props.forEach(function (x) {
      if (!(+x.size_py > 0)) return;
      var farA = pctOf(x.zone_far_applied);
      var tsrc = String(x.zone_src || '');
      out.push({
        key: 'props:' + x.id, src: 'props', id: x.id, x: x,
        name: x.name || x.id, region: x.region || '', address: x.address || '',
        kind: '물류 물건(기존)', subKind: x.sub || '', badge: '물건', color: '#2f6fed',
        landPy: landOfProps(x), gfaPermitPy: +x.size_py, permitLabel: '기존 연면적(물류 물건 DB)', existingPy: +x.size_py,
        zoneText: x.zone || '', zoneKey: zoneOfText(x.zone), zoneGrade: (tsrc || x.zone ? '확인(' + (tsrc ? tsrc.slice(0, 22) : 'DB') + ')' : '미확인'), zoneSrc: tsrc,
        bcr: pctOf(x.zone_bcr) || pctOf(x.bcr), far: farA,
        msBasis: x.zone_far_applied ? ('적용 용적률 ' + x.zone_far_applied + (x.zone_far_legal ? ' (법정 ' + x.zone_far_legal + ')' : '') + (x.zone_src ? ' — ' + x.zone_src : '')) : '',
        msGrade: farA != null ? '확인(공부·토지이음)' : '',
        temp: tempOf(x.scale), use: x.use || '', stage: x.stage || '', permit: x.permit || '', status: x.status || '',
        owner: x.owner || '', amc: x.amc || '', priceStr: x.price || '', scale: x.scale || '',
        rsq: false, vestasNew: false, track: '', tier: 9,
        coord: hasCoord(x)
      });
    });

    out.forEach(function (c) { c.mreg = mktRegionOf(c); });
    CAND = out; CAND_SIG = sig;
    return out;
  }
  function candOfKey(key) {
    var list = getCands();
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }

  /* ── 5. 권역·시장 참고치 (NBL_MARKET) ─────────────────────────────── */
  var MK = window.NBL_MARKET || null;
  function mk() { return window.NBL_MARKET || MK || { latest: { rows: [] }, reference: null }; }
  function mktRegionOf(c) {
    var rg = String((c.region || '')).trim();
    var ad = String(c.address || '');
    /* 3트랙 후보는 region 자체가 시·군(용인·이천·안성…)입니다. */
    if (rg === '용인' || rg === '오산' || rg === '화성' || rg === '수원') return '수도권 동남';
    if (rg === '이천' || rg === '광주') return '이천·광주';
    if (rg === '안성' || rg === '평택') return '안성·평택';
    if (rg === '안산') return '수도권 서부';
    if (/^서울/.test(rg)) return '서울';
    if (/^인천/.test(rg)) return '수도권 서부';
    if (/^경기/.test(rg) || rg === '수도권') {
      if (/이천시|광주시/.test(ad)) return '이천·광주';
      if (/안성시|평택시|오산시/.test(ad)) return '안성·평택';
      if (/안산시|시흥시|김포시|부천시|고양시|파주시/.test(ad)) return '수도권 서부';
      return '수도권 동남';
    }
    if (/^(충북|충남|세종|대전|충청)/.test(rg)) return '충청';
    if (/^(전남|전북|광주|전남광주)/.test(rg)) return '호남';
    if (/^(경북|경남|부산|대구|울산)/.test(rg)) return '영남';
    if (/^강원/.test(rg)) return '강원';
    if (/^제주/.test(rg) || rg === '해외') return '';
    /* 권역 표기가 없을 때만 주소의 시·군으로 보완 */
    if (/이천시/.test(ad)) return '이천·광주';
    if (/안성시|평택시|오산시/.test(ad)) return '안성·평택';
    if (/용인시|화성시|성남시|수원시|하남시|남양주시|구리시|안양시|군포시|의왕시|과천시|광명시/.test(ad)) return '수도권 동남';
    if (/안산시|시흥시|인천|김포시|부천시|고양시|파주시/.test(ad)) return '수도권 서부';
    if (/충청|충북|충남|천안시|아산시|청주시|진천군|음성군/.test(ad)) return '충청';
    if (/전남|전북|전라|광주광역/.test(ad)) return '호남';
    if (/경북|경남|부산|대구|울산|창원시|김해시|양산시/.test(ad)) return '영남';
    if (/강원|춘천시|원주시|강릉시/.test(ad)) return '강원';
    if (/서울/.test(ad)) return '서울';
    return '';
  }
  function mkRow(snap, region, temp) {
    var rows = (snap && snap.rows) || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].region === region && rows[i].temp === temp) return rows[i];
    return null;
  }
  function refLast(key, k) {
    var MK0 = mk(); var ref = (MK0.reference && MK0.reference.series) || {}, s = ref[key];
    if (!s) return null;
    var idx = (s.keys || []).indexOf(k);
    if (idx < 0) return null;
    var vals = (s.values || [])[idx] || [];
    for (var i = vals.length - 1; i >= 0; i--) if (vals[i] != null) return { v: vals[i], label: (s.labels || [])[i], meta: s };
    return null;
  }
  /* 권역 평균 임대료 — 표본 2건 이상인 권역·온도 값만. 표본 부족이면 전국 참고치로 대체(명시). */
  function rentRef(c, temp) {
    var t = (temp === '저온') ? '저온' : '상온';
    var rg = c.mreg || '';
    var latest = (mk().latest) || {};
    var row = rg ? mkRow(latest, rg, t) : null;
    var fb = false;
    if (!row || !(row.n >= 2)) {
      var nat = mkRow(latest, '전국', t);
      if (nat && nat.n >= 2) { row = nat; fb = true; }
    }
    if (!row || !(row.n >= 2)) return { v: 0, rg: rg, row: null, fallback: false, label: '권역·전국 집계 없음' };
    return { v: Math.round(row.rent_avg * 10000), rg: rg, row: row, fallback: fb, temp: t };
  }
  function rentBasis(rr) {
    if (!rr || !rr.row) return '집계 없음';
    var r = rr.row;
    var s = (rr.fallback ? ('전국 참고치(권역 표본 부족 대체) ' + rr.temp) : ((rr.rg || '권역') + ' ' + rr.temp)) +
      ' 평균 ' + cD1(r.rent_avg) + '만원/평·월 (n=' + r.n + ' · ' + (r.asof || '') + ')';
    return s;
  }

  /* ── 6. 매스 스터디 계산 (캐마 mass_study.calc 이식 · 물류센터) ─────── */
  /* ── 차량 램프 자동 설계 (2027-01-01, 지형 표고 반영) ─────────────────
     스펙(신축) 매스의 차량 램프를 경사·폭·접합·지형 표고 기준으로 배치한다.
     · 경사: 스펙 rampSlope 또는 10%(1:10). 길이를 줄여 경사를 키우지 않는다.
     · 폭: 스펙 rampWidth 우선, 없으면 9.0m(편도 7.5m+여유 1.5m), 2단 지그재그는 2차선 19.0m.
     · 상단은 착지대(12m)로 각 층 바닥에 접합, 램프는 접안장·도크 남측 경계(bz1) 이북에만 둔다.
     · 지형 표고(DEM): 외부 램프는 진입부(남측) 실제 지면 표고(entryWest/entryEast, 1F 바닥 0m 기준)에서
       2F 바닥까지의 실제 높이차로 상승고·수평거리를 계산한다. 미확인(groundKnown=false)이면 0m 평지 가정 + 표기.
     · 지하: 지하층 전체 심도(층당 3.6m)를 외부 트렌치 직선으로 내려가며 같은 경사 기준. 진입부 표고 반영.
     · 순서: 외부 직선 → 외부 지그재그(2단) → 내부 직선 → 내부 지그재그(램프코어) → 배치 불가 표시.
     좌표계는 buildSpecModel·nbl_mass 도식과 동일(정방형 대지 S · 정방형 건물 B · z+ 남쪽 · 북측 여유 0.28·남측 0.72).
     ※ nbl_mass.js 에 같은 함수본이 복사되어 있습니다(두 파일 모두 독립 IIFE). 수정 시 함께 고칠 것. */
  function planRampLayout(g) {
    g = g || {};
    function n1(v) { return isFinite(v) ? String(Math.round(v * 10) / 10) : '-'; }
    function sgn1(v) { return (v > 0 ? '+' : '') + n1(v); }
    var S = +g.S || 0, B = +g.B || 0, fh = +g.fh || 10;
    var floorsAbove = Math.max(1, Math.round(+g.floorsAbove || 1));
    var floorsBelow = Math.max(0, Math.round(+g.floorsBelow || 0));
    var slopePct = (+g.slopePct > 0) ? Math.max(5, Math.min(20, +g.slopePct)) : 10;
    var apronD = (g.apronD == null || !isFinite(+g.apronD)) ? 32 : Math.max(0, +g.apronD);
    var margin = Math.max(2, S * 0.03);
    var free = Math.max(0, S - 2 * margin - B);
    var im0 = -S / 2 + margin, im1 = S / 2 - margin;
    var bx0 = -B / 2, bx1 = B / 2;
    var bz0 = im0 + free * 0.28, bz1 = bz0 + B;
    var gw = bx0 - im0, ge = im1 - bx1, gn = bz0 - im0;
    var yardD = im1 - bz1;
    var roadDepth = Math.min(8, Math.max(0, yardD * 0.28));
    var yardAvail = Math.max(0, yardD - (roadDepth >= 4 ? roadDepth + 1 : 1));
    var apDUse = Math.max(0, Math.min(apronD, yardAvail));
    var widthWarnings = [];

    /* 지형 표고 (1F 바닥 = 0m 기준, m) */
    var gKnown = !!g.groundKnown;
    var eWraw = (gKnown && isFinite(+g.entryWest)) ? +g.entryWest : 0;
    var eEraw = (gKnown && isFinite(+g.entryEast)) ? +g.entryEast : 0;
    var gMin = (gKnown && isFinite(+g.groundMin)) ? +g.groundMin : 0;
    function entryOf(side) {
      var v = (side === 'west') ? eWraw : eEraw;
      return Math.max(-15, Math.min(v, fh - 2));
    }
    function groundNote(ent) {
      if (!gKnown) return '표고 미확인·평지 가정';
      return '지형 표고 반영(진입부 ' + sgn1(ent) + 'm)';
    }

    var specW = (+g.specWidth > 0) ? +g.specWidth : 0;
    var width = specW > 0 ? specW : 9.0;
    if (specW > 0 && specW < 8.95) widthWarnings.push('스펙 램프 폭 ' + n1(specW) + 'm — 기준 9.0m(편도 7.5m+여유 1.5m) 미달');
    var levels = Math.max(0, floorsAbove - 1);
    var neededAbove = levels > 0;
    var specLen = (+g.specLen > 0) ? Math.round(+g.specLen) : 0;

    /* 상승고 riseAmt(m) → 기준 경사 유지 수평거리·스펙 길이 검증 */
    function calcMeter(riseAmt) {
      var r = Math.max(1, riseAmt);
      var lreq = Math.ceil(r * 100 / slopePct - 1e-6);
      var rl = lreq, used = false, rej = 0;
      if (specLen > 0) {
        var ss = r / specLen * 100;
        if (ss > slopePct + 0.2) rej = ss; else { rl = specLen; used = true; }
      }
      var sl = r / rl * 100;
      var warn = [];
      if (rej > 0) warn.push('스펙 램프 길이 ' + specLen + 'm → 경사 ' + n1(rej) + '%(기준 ' + n1(slopePct) + '% 초과) — 기준 길이 ' + lreq + 'm로 재산정');
      return { rise: r, Lreq: lreq, runLen: rl, halfRun: rl / 2, specUsed: used, specRejected: rej, slopeActual: Math.round(sl * 100) / 100, ratio: Math.round(100 / sl), warn: warn };
    }
    var defMeter = calcMeter(fh);

    var landL = Math.max(12, Math.round(width));
    var divider = 1.0;
    var swW = 2 * width + divider;
    var entryD = Math.min(10, Math.max(4, Math.round(B * 0.12)));
    var zS = bz1 - 0.5;                     /* 남측 경계 — 접안장·도크와 0.5m 이격 */
    function sideFree(side) { return side === 'west' ? gw : ge; }
    function sideName(side) { return side === 'west' ? '서측' : '동측'; }

    function basePlan(type, typeLabel, meter, ent) {
      return {
        neededAbove: true, feasible: true, type: type, typeLabel: typeLabel, side: null,
        slopePct: slopePct, slopeActual: meter.slopeActual, ratio: meter.ratio,
        rise: meter.rise, runLen: meter.runLen, halfRun: meter.halfRun, Lreq: meter.Lreq,
        width: width, swW: swW, landing: landL, levels: levels,
        entryElev: gKnown ? ent : 0, groundKnown: gKnown,
        flights: [], landings: [], entries: [], labels: [], rects: [], internalStrip: null,
        warnings: widthWarnings.concat(meter.warn), specLenUsed: meter.specUsed, summary: '', reason: ''
      };
    }

    /* 1) 외부 직선 — 2F까지만. 건물 측면을 따라 남(진입부 지면)→북(상단) 직선, 상단 착지대가 건물 길이 안에서 2F 바닥 진입 */
    function tryExtStraight(side) {
      if (levels !== 1) return null;
      if (sideFree(side) < width - 0.001) return null;
      var ent = entryOf(side), mtr = calcMeter(fh - ent);
      var zHi = zS - mtr.runLen, zLandN = zHi - landL;
      if (zLandN < bz0 + 0.7 - 0.01) return null;
      var x0 = side === 'west' ? bx0 - width : bx1, x1 = x0 + width;
      var p = basePlan('ext-straight', '외부 직선 램프', mtr, ent);
      p.side = side;
      p.flights.push({ x0: x0, x1: x1, z0: zHi, z1: zS, ya: fh, yb: ent, kind: 'ground', baseY: Math.min(ent, gMin) });
      p.landings.push({ x0: x0, x1: x1, z0: zLandN, z1: zHi, y: fh, kind: 'floor' });
      var ex0 = side === 'west' ? bx0 : bx1 - entryD, ex1 = ex0 + entryD;
      p.entries.push({ x0: ex0, x1: ex1, z0: zLandN, z1: zHi, y: fh });
      p.rects.push({ x0: x0, x1: x1, z0: zLandN, z1: zS, kind: 'above', part: 'straight' });
      p.labels.push({ x: (x0 + x1) / 2, z: (zHi + zS) / 2, y: fh / 2 + 2.4, text: '차량 램프 ' + mtr.runLen + 'm · 1:' + mtr.ratio + ' · 폭 ' + n1(width) + 'm' });
      p.summary = '외부 직선 램프(' + sideName(side) + ') · 폭 ' + n1(width) + 'm · 경사 ' + n1(mtr.slopeActual) + '%(1:' + mtr.ratio + ') · 수평 ' + mtr.runLen + 'm(상승 ' + n1(fh - ent) + 'm) · 착지대 ' + landL + 'm → 2F 바닥 연결 · ' + groundNote(ent);
      return p;
    }
    /* 2) 외부 지그재그(2단) — 측면 2차선(2×W+중앙 1m). 한 층 = flight 2개 + 북측 180° 착지대, 남측 층 착지대에서 각 층 진입. 층수만큼 적층 */
    function tryExtSwitch(side) {
      if (sideFree(side) < swW - 0.001) return null;
      var ent = entryOf(side);
      var govern = (levels === 1) ? (fh - ent) : Math.max(fh, fh - ent);
      var mtr = calcMeter(govern), halfRun = mtr.halfRun;
      var zFs = zS - landL, zFn = zFs - halfRun, zLandN = zFn - landL;
      if (zLandN < im0 - 0.01) return null;
      if (zFs < bz0 + 0.7 - 0.01) return null;
      var p = basePlan('ext-switch', (levels > 1 ? '외부 지그재그(2단) 다층 램프' : '외부 지그재그(2단) 램프'), mtr, ent);
      p.side = side;
      var xOut0, xOut1, xIn0, xIn1;
      if (side === 'west') { xOut0 = bx0 - swW; xOut1 = xOut0 + width; xIn1 = bx0; xIn0 = bx0 - width; }
      else { xIn0 = bx1; xIn1 = bx1 + width; xOut0 = bx1 + swW - width; xOut1 = bx1 + swW; }
      var e0 = Math.max(zFs, bz0 + 0.7), e1 = Math.min(zS, bz1 - 0.7);
      var ex0 = side === 'west' ? bx0 : bx1 - entryD, ex1 = ex0 + entryD;
      for (var k = 1; k <= levels; k++) {
        var y0 = (k === 1) ? ent : (k - 1) * fh;
        var dl = (k === 1) ? (fh - ent) : fh;
        p.flights.push({ x0: xOut0, x1: xOut1, z0: zFn, z1: zFs, ya: y0 + dl / 2, yb: y0, kind: 'elev', thick: 0.5, rail: 0.9 });
        p.flights.push({ x0: xIn0, x1: xIn1, z0: zFn, z1: zFs, ya: y0 + dl, yb: y0 + dl / 2, kind: 'elev', thick: 0.5, rail: 0.9 });
        p.landings.push({ x0: xOut0, x1: xIn1, z0: zLandN, z1: zFn, y: y0 + dl / 2, kind: 'mid' });
        p.landings.push({ x0: xOut0, x1: xIn1, z0: zFs, z1: zS, y: y0 + dl, kind: 'floor' });
        p.entries.push({ x0: ex0, x1: ex1, z0: e0, z1: e1, y: y0 + dl });
      }
      p.rects.push({ x0: xOut0, x1: xIn1, z0: zLandN, z1: zS, kind: 'above', part: 'switch' });
      p.labels.push({ x: (xOut0 + xIn1) / 2, z: (zFn + zFs) / 2, y: fh / 2 + 2.6, text: '램프 2단 ' + n1(halfRun) + 'm×2' + (levels > 1 ? '×' + levels + '층' : '') + ' · 1:' + mtr.ratio + ' · 폭 ' + n1(swW) + 'm' });
      p.summary = '외부 지그재그(2단) 램프(' + sideName(side) + ') · 전체 폭 ' + n1(swW) + 'm(1차선 ' + n1(width) + 'm×2 + 중앙 ' + n1(divider) + 'm) · 경사 ' + n1(mtr.slopeActual) + '%(1:' + mtr.ratio + ') · flight ' + n1(halfRun) + 'm×2/층 · 착지대 ' + landL + 'm · ' + (levels > 1 ? ('지상 2~' + (levels + 1) + 'F ' + levels + '개 층 적층') : '2F 바닥 연결') + ' · ' + groundNote(ent);
      return p;
    }
    /* 3) 내부 직선 — 건물 동측 벽 안쪽 띠(폭 9m)를 1F 바닥(0m)→2F로 직결. 1F 랙·기둥은 띠를 비운다 (실내 기준, 지형 표고 무관) */
    function tryIntStraight() {
      if (levels !== 1) return null;
      var x1 = bx1 - 0.7, x0 = x1 - width;
      var zLo = bz1 - 0.7, zHi = zLo - defMeter.runLen;
      if (zHi < bz0 + 0.7 - 0.01) return null;
      if (x0 < bx0 + 0.7 - 0.01) return null;
      var p = basePlan('int-straight', '내부 직선 램프', defMeter, 0);
      p.side = 'east';
      p.flights.push({ x0: x0, x1: x1, z0: zHi, z1: zLo, ya: fh, yb: 0, kind: 'ground', baseY: 0 });
      p.rects.push({ x0: x0, x1: x1, z0: zHi, z1: zLo, kind: 'above', part: 'straight' });
      p.internalStrip = { x0: x0, x1: x1, z0: zHi, z1: zLo, scope: '1F', side: 'east' };
      p.labels.push({ x: (x0 + x1) / 2, z: (zHi + zLo) / 2, y: fh / 2 + 2.4, text: '차량 램프 ' + defMeter.runLen + 'm · 1:' + defMeter.ratio + ' · 폭 ' + n1(width) + 'm' });
      p.summary = '내부 직선 램프(동측 벽면 안쪽) · 폭 ' + n1(width) + 'm · 경사 ' + n1(defMeter.slopeActual) + '%(1:' + defMeter.ratio + ') · 수평 ' + defMeter.runLen + 'm → 2F 바닥 직결(1F 랙·기둥 제외) · 실내 기준(1F 바닥 0m)';
      return p;
    }
    /* 4) 내부 지그재그 — 동측 벽 안쪽 램프코어(2차선 폭). 전 층 랙·기둥을 비운다 */
    function tryIntSwitch() {
      var halfRun = defMeter.halfRun;
      var x1 = bx1 - 0.7, x0 = x1 - swW;
      var zS2 = bz1 - 0.7, zFs = zS2 - landL, zFn = zFs - halfRun, zLandN = zFn - landL;
      if (zLandN < bz0 + 0.7 - 0.01) return null;
      if (x0 < bx0 + 0.7 - 0.01) return null;
      var p = basePlan('int-switch', (levels > 1 ? '내부 지그재그 램프코어(2단·다층)' : '내부 지그재그 램프코어(2단)'), defMeter, 0);
      p.side = 'east';
      var xIn0 = x1 - width, xIn1 = x1, xOut0 = x0, xOut1 = x0 + width;
      for (var k = 1; k <= levels; k++) {
        var yb = (k - 1) * fh;
        p.flights.push({ x0: xOut0, x1: xOut1, z0: zFn, z1: zFs, ya: yb + fh / 2, yb: yb, kind: 'elev', thick: 0.5, rail: 0.9 });
        p.flights.push({ x0: xIn0, x1: xIn1, z0: zFn, z1: zFs, ya: yb + fh, yb: yb + fh / 2, kind: 'elev', thick: 0.5, rail: 0.9 });
        p.landings.push({ x0: x0, x1: x1, z0: zLandN, z1: zFn, y: yb + fh / 2, kind: 'mid' });
        p.landings.push({ x0: x0, x1: x1, z0: zFs, z1: zS2, y: yb + fh, kind: 'floor' });
      }
      p.rects.push({ x0: x0, x1: x1, z0: zLandN, z1: zS2, kind: 'above', part: 'switch' });
      p.internalStrip = { x0: x0, x1: x1, z0: zLandN, z1: zS2, scope: 'all', side: 'east' };
      p.labels.push({ x: (x0 + x1) / 2, z: (zFn + zFs) / 2, y: fh / 2 + 2.6, text: '램프코어 2단 ' + n1(halfRun) + 'm×2' + (levels > 1 ? '×' + levels + '층' : '') + ' · 1:' + defMeter.ratio + ' · 폭 ' + n1(swW) + 'm' });
      p.summary = '내부 지그재그 램프코어(동측) · 폭 ' + n1(swW) + 'm(1차선 ' + n1(width) + 'm×2 + 중앙 ' + n1(divider) + 'm) · 경사 ' + n1(defMeter.slopeActual) + '%(1:' + defMeter.ratio + ') · flight ' + n1(halfRun) + 'm×2/층 · 착지대 ' + landL + 'm · ' + (levels > 1 ? ('지상 2~' + (levels + 1) + 'F ' + levels + '개 층 적층') : '2F 바닥 직결') + ' · 전 층 랙·기둥 제외';
      return p;
    }

    var above = null;
    if (neededAbove) {
      if (levels === 1) {
        above = tryExtStraight('west') || tryExtStraight('east') || tryExtSwitch('west') || tryExtSwitch('east') || tryIntStraight() || tryIntSwitch();
      } else {
        above = tryExtSwitch('west') || tryExtSwitch('east') || tryIntSwitch();
      }
      if (!above) {
        above = basePlan('none', '램프 배치 불가 — 대지 여유 확인 필요', defMeter, 0);
        above.feasible = false;
        above.reason = '경사 ' + n1(slopePct) + '% 유지 시(진입부 표고: ' + (gKnown ? ('서 ' + sgn1(eWraw) + 'm·동 ' + sgn1(eEraw) + 'm') : '표고 미확인·평지 가정') + ') 직선 ' + defMeter.runLen + 'm+착지 ' + landL + 'm(건물 측면 ' + n1(B) + 'm·측면 여유 ' + n1(Math.max(gw, ge)) + 'm 필요) / 지그재그 2단 폭 ' + n1(swW) + 'm·길이 ' + n1(landL + defMeter.halfRun + landL) + 'm 필요(건물 안쪽 ' + n1(B - 1.4) + 'm) — 대지 여유·건물 규모 확인 필요';
        above.summary = above.typeLabel;
      }
    }

    /* 지하 램프 — 지하 층 전체 심도(층당 3.6m)를 외부 트렌치 직선으로 내려간다. 진입부 표고 반영, 경사·폭 동일 기준 */
    function planBasement() {
      if (floorsBelow <= 0) return null;
      var totalD = Math.round(floorsBelow * 3.6 * 10) / 10;
      var landB = landL;
      var sides = (above && above.feasible && (above.type === 'ext-straight' || above.type === 'ext-switch') && above.side === 'west') ? ['east', 'west'] : ['west', 'east'];
      var b = {
        floors: floorsBelow, depth: totalD, width: width, landing: landB, slopePct: slopePct,
        runLen: 0, slopeActual: 0, ratio: 10, side: null, feasible: false, type: 'none',
        typeLabel: '지하 램프 배치 불가 — 대지 여유 확인 필요', entryElev: 0, groundKnown: gKnown,
        flights: [], landings: [], entries: [], labels: [], rects: [], hole: null, summary: '', reason: ''
      };
      var tried = [];
      for (var si = 0; si < 2; si++) {
        var sd = sides[si];
        if (sideFree(sd) < width - 0.001) { tried.push(sideName(sd) + ' 폭 ' + n1(sideFree(sd)) + 'm<' + n1(width) + 'm'); continue; }
        var ent = entryOf(sd);
        var drop = totalD + ent;
        if (drop < 0.6) drop = 0.6;
        var runB = Math.ceil(drop * 100 / slopePct - 1e-6);
        var zBot = zS - runB;
        if (zBot - landB < bz0 + 0.7 - 0.01) { tried.push(sideName(sd) + ' 길이 ' + n1(runB + landB) + 'm>건물 ' + n1(B - 1.2) + 'm'); continue; }
        var x0 = sd === 'west' ? bx0 - width : bx1, x1 = x0 + width;
        var bSlope = drop / runB * 100, bRatio = Math.round(100 / bSlope);
        b.feasible = true; b.side = sd; b.type = 'trench-straight'; b.typeLabel = '지하 램프(외부 트렌치 직선)';
        b.runLen = runB; b.slopeActual = Math.round(bSlope * 100) / 100; b.ratio = bRatio; b.entryElev = gKnown ? ent : 0;
        b.flights.push({ x0: x0, x1: x1, z0: zBot, z1: zS, ya: -totalD, yb: ent, kind: 'trench', baseY: Math.min(-totalD, gMin) });
        var lx0 = sd === 'west' ? x0 : bx1 - entryD, lx1 = sd === 'west' ? bx0 + entryD : x1;
        b.landings.push({ x0: lx0, x1: lx1, z0: zBot - landB, z1: zBot, y: -totalD, kind: 'basement' });
        b.rects.push({ x0: x0, x1: x1, z0: zBot, z1: zS, kind: 'below', part: 'trench' });
        b.hole = { x0: x0, x1: x1, z0: zBot - landB, z1: zS };
        b.labels.push({ x: (x0 + x1) / 2, z: (zBot + zS) / 2, y: 2.4, text: '지하 ' + floorsBelow + '층 램프 ' + runB + 'm · 1:' + bRatio + ' · 폭 ' + n1(width) + 'm' });
        b.summary = '지하 ' + floorsBelow + '층 램프(외부 ' + sideName(sd) + ' 트렌치 직선) · 폭 ' + n1(width) + 'm · 경사 ' + n1(bSlope) + '%(1:' + bRatio + ') · 수평 ' + runB + 'm(하강 ' + n1(drop) + 'm · 굴착 ' + n1(totalD) + 'm) · B' + floorsBelow + ' 직결 · ' + groundNote(ent);
        b.warnings = widthWarnings.slice();
        break;
      }
      if (!b.feasible) {
        b.runLen = Math.ceil(totalD * 100 / slopePct);
        b.reason = '지하 램프 소요 ' + Math.ceil(totalD * 100 / slopePct) + 'm+착지 ' + landB + 'm(경사 ' + n1(slopePct) + '%) — ' + (tried.join(' / ') || ('측면 여유 ' + n1(Math.min(gw, ge)) + 'm·건물 안쪽 ' + n1(B - 1.4) + 'm 부족'));
      }
      return b;
    }
    var basement = planBasement();

    var topMeter = (above && above.feasible) ? { slopeActual: above.slopeActual, ratio: above.ratio, runLen: above.runLen, halfRun: above.halfRun, rise: above.rise, Lreq: above.Lreq } : defMeter;
    var topWarn = (above && above.feasible) ? above.warnings : (basement && basement.feasible ? basement.warnings : widthWarnings.concat(defMeter.warn));
    return {
      needed: neededAbove || floorsBelow > 0, neededAbove: neededAbove,
      feasibleAbove: !!(above && above.feasible), above: above || null, basement: basement,
      slopePct: slopePct, slopeActual: topMeter.slopeActual, ratio: topMeter.ratio,
      runLen: topMeter.runLen, Lreq: topMeter.Lreq, halfRun: topMeter.halfRun, width: width, swW: swW, landL: landL,
      specLenUsed: !!(above && above.specLenUsed), warnings: topWarn || [],
      groundKnown: gKnown, entryWest: gKnown ? Math.round(eWraw * 10) / 10 : 0, entryEast: gKnown ? Math.round(eEraw * 10) / 10 : 0,
      groundMin: gMin, basementDefault: floorsBelow > 0,
      S: S, B: B, margin: margin, free: free, im0: im0, im1: im1, bx0: bx0, bx1: bx1, bz0: bz0, bz1: bz1,
      gw: gw, ge: ge, gn: gn, yardD: yardD, roadDepth: roadDepth, yardAvail: yardAvail, apDUse: apDUse
    };
  }

  function calcMass(c, ov, target) {
    ov = ov || {};
    target = +(target || 30000);
    var o = { c: c, target: target, gates: [], basis: '', grade: c.msGrade || '미확인' };
    var landPy = (ov.landPy !== undefined) ? +ov.landPy : (c.landPy || 0);
    if (!(landPy > 0)) landPy = 0;
    o.landPy = landPy; o.landM2 = landPy * PY;

    var zoneKey = (ov.zone !== undefined) ? String(ov.zone || '') : (c.zoneKey || '');
    var zp = zoneOfKey(zoneKey);
    var zChosen = (ov.zone !== undefined && ov.zone !== '');
    var autoKey = c.zoneKey || '';
    var zpAuto = zoneOfKey(autoKey);
    o.zoneKey = zoneKey; o.zoneName = zp ? zp.n : (zpAuto ? zpAuto.n : ''); o.zonePicked = zChosen; o.zoneLegal = zp || null;

    var bcr, far;
    if (ov.bcr !== undefined) bcr = +ov.bcr; else if (zChosen && zp) bcr = zp.bcr; else if (c.bcr != null) bcr = +c.bcr; else if (zp) bcr = zp.bcr; else if (zpAuto && !zoneKey) bcr = zpAuto.bcr; else bcr = null;
    if (ov.far !== undefined) far = +ov.far; else if (zChosen && zp) far = zp.far; else if (c.far != null) far = +c.far; else if (zp) far = zp.far; else if (zpAuto && !zoneKey) far = zpAuto.far; else far = null;

    if (ov.bcr !== undefined || ov.far !== undefined) { o.basis = '직접 입력(화면)'; o.grade = '직접입력'; }
    else if (zChosen && zp) { o.basis = zp.n + ' 법정 상한(국토계획법 시행령 §84·§85)'; o.grade = '확정(법령 상한)'; }
    else if (c.bcr != null && c.far != null) { o.basis = c.msBasis || '후보 데이터 적용 값'; o.grade = c.msGrade || c.grade || '확인'; }
    else if (c.far != null && zp) { o.basis = '용적률 ' + cD1(c.far) + '%(공부·DB 적용값) · 건폐 ' + cD1(zp.bcr) + '%(' + zp.n + ' 가정)'; o.grade = '확인(적용 용적률)·추정(건폐)'; }
    else if (zp) { o.basis = zp.n + ' 법정 상한(국토계획법 시행령 §84·§85)'; o.grade = '확정(법령 상한)'; }
    else if (zpAuto) { o.basis = zpAuto.n + ' 법정 상한(국토계획법 시행령 §84·§85)'; o.grade = '확정(법령 상한)'; }

    if (!(landPy > 0)) o.gates.push('대지면적 미확인 — 대지면적을 입력하세요');
    if (!(bcr > 0) || !(far > 0)) o.gates.push('용도지역·용적률 미확인 — 용도지역을 고르거나 건폐율·용적률을 입력하세요');
    if (o.gates.length) { o.bcr = bcr; o.far = far; return o; }
    bcr = clamp(bcr, 1, 100); far = clamp(far, 1, 2500);
    o.bcr = bcr; o.far = far;

    o.siteM2 = landPy * PY;
    o.siteW = Math.sqrt(o.siteM2); o.siteD = o.siteW;      /* 정방형 가정(캐마 기본 aspect 1.0) */
    o.buildM2 = o.siteM2 * bcr / 100; o.buildPy = o.buildM2 / PY;
    o.aboveM2 = o.siteM2 * far / 100; o.gfaPy = landPy * far / 100;
    o.baseM2 = o.buildM2 * 0.92;                             /* 지하층당 바닥면적(외곽·램프 제외) */
    o.basePy = o.baseM2 / PY;
    /* 지하층 기본 포함(2027-01-01 지시) — 지하 창고·주차 1층을 기본 가정으로 넣는다(화면에서 0으로 바꿀 수 있음) */
    o.basementAssumed = !(ov.basement !== undefined && ov.basement !== '' && isFinite(+ov.basement));
    o.basement = (ov.basement !== undefined && ov.basement !== '' && isFinite(+ov.basement)) ? clamp(Math.round(+ov.basement), 0, 8) : ((c.ms && c.ms.basement != null && isFinite(+c.ms.basement)) ? clamp(Math.round(+c.ms.basement), 0, 8) : 1);
    o.basementM2 = o.baseM2 * o.basement; o.basementPy = o.basementM2 / PY;
    o.totalM2 = o.aboveM2 + o.basementM2; o.totalPy = o.gfaPy + o.basementPy;

    o.floorsAuto = Math.max(1, Math.ceil(o.gfaPy / Math.max(1, o.buildPy) - 1e-6));
    o.floorsSpecified = (ov.floors !== undefined && ov.floors !== '' && +ov.floors > 0);
    o.floors = o.floorsSpecified ? clamp(Math.round(+ov.floors), 1, 30) : o.floorsAuto;
    o.floorPy = o.gfaPy / o.floors; o.floorM2 = o.floorPy * PY;
    o.footprintPy = o.floorsSpecified ? Math.min(o.buildPy, o.floorPy) : o.buildPy;
    o.footprintM2 = o.footprintPy * PY;
    o.footprintOver = o.floorsSpecified && o.floorPy > o.buildPy + 0.05;
    o.bcrUsed = o.floorsSpecified ? (o.floorPy / landPy * 100) : bcr;
    o.farUsed = far;

    o.temp = (ov.temp !== undefined && ov.temp) ? String(ov.temp) : (c.temp || '상온');
    if (o.temp !== '저온' && o.temp !== '상온' && o.temp !== '복합') o.temp = '상온';
    o.letTemp = (o.temp === '저온') ? '저온' : '상온';
    o.fh = (ov.fh !== undefined) ? clamp(+ov.fh, 4, 16) : (o.letTemp === '저온' ? DEF.fh저온 : DEF.fh상온);
    o.eff = (ov.eff !== undefined) ? clamp(+ov.eff, 20, 100) : DEF.eff;
    o.heightM = o.floors * o.fh; o.heightTotalM = o.heightM + o.basement * 3.6;
    o.effM2 = o.aboveM2 * o.eff / 100; o.effPy = o.gfaPy * o.eff / 100;
    o.parkSlots = Math.floor(o.aboveM2 / PARK_M2);
    o.parkM2 = o.parkSlots * 30;

    var fpScale = Math.sqrt(clamp(o.footprintM2 / (o.siteW * o.siteD || 1), 0.01, 1));
    o.bW = o.siteW * fpScale; o.bD = o.siteD * fpScale;

    /* 물류센터 지표 — 캐마 mass_study.js LOGI 와 같은 산식.
       차량 램프는 2027-01-01부터 planRampLayout(3D 스펙 모델과 같은 함수)이 경사·폭·착지 접합·겹침을
       검증해 배치를 정한다(길이를 줄여 경사를 키우지 않음). 배치 불가면 rampType에 사유가 그대로 들어간다. */
    var floorsAbove = o.floors;
    var rampNeeded = floorsAbove >= 2 || o.basement > 0;
    var slopePct = LOGI.slope;
    var rampW = LOGI.rampW + LOGI.rampShoulder;
    var rampPlan = rampNeeded ? planRampLayout({
      S: o.siteW, B: o.bW, fh: o.fh, floorsAbove: floorsAbove, floorsBelow: o.basement,
      slopePct: slopePct, apronD: LOGI.apronD, specLen: 0, specWidth: 0
    }) : null;
    var rampLen = rampPlan ? rampPlan.runLen : 0;
    var rampLevels = Math.max(0, floorsAbove - 1);
    var rampArea = (rampPlan && rampLevels > 0) ? rampLen * rampW * rampLevels : 0;
    var perim = 2 * (o.bW + o.bD);
    var usablePerim = perim * LOGI.usablePerim;
    var docksByPerim = Math.floor(usablePerim / LOGI.dockPitch);
    var trucksPerDay = Math.round(o.footprintM2 * floorsAbove / LOGI.m2PerTruck);
    var docksByFlow = Math.ceil(trucksPerDay / LOGI.dockPerDay);
    var docks = Math.max(1, Math.min(docksByFlow, Math.max(1, docksByPerim)));
    var rampType = '불필요(1층)';
    if (rampNeeded && rampPlan) {
      var rtParts = [];
      if (rampPlan.above) rtParts.push(rampPlan.above.feasible ? rampPlan.above.typeLabel : rampPlan.above.typeLabel);
      if (rampPlan.basement) rtParts.push(rampPlan.basement.feasible ? rampPlan.basement.typeLabel : rampPlan.basement.typeLabel);
      rampType = rtParts.join(' + ');
    }
    o.logi = {
      clearH: (o.letTemp === '저온' ? DEF.clearH저온 : DEF.clearH상온), floorLoad: LOGI.floorLoad,
      rampNeeded: rampNeeded, rampType: rampType, slopePct: slopePct, rampLen: rampLen, rampW: rampW,
      rampLevels: rampLevels, rampArea: rampArea, rampAreaPy: rampArea / PY, rampShare: rampArea / Math.max(1, o.siteM2),
      rampPlan: rampPlan, rampFeasible: !!(rampPlan && (!rampPlan.above || rampPlan.above.feasible) && (!rampPlan.basement || rampPlan.basement.feasible)),
      dockPitch: LOGI.dockPitch, apronD: LOGI.apronD, docks: docks, docksByPerim: docksByPerim, docksByFlow: docksByFlow,
      trucksPerDay: trucksPerDay, dockPerDay: LOGI.dockPerDay, apronM2: docks * LOGI.dockPitch * LOGI.apronD, apronPy: docks * LOGI.dockPitch * LOGI.apronD / PY,
      perimLimited: docksByFlow > docksByPerim
    };

    o.needLand = target / (far / 100);
    o.achv = o.gfaPy / target * 100;
    o.short = o.gfaPy - target;
    o.existing = +(c.existingPy || 0);
    o.expand = o.existing > 0 ? Math.max(0, o.gfaPy - o.existing) : 0;

    /* 법정 상한 초과 여부 (용도지역 프리셋이 있는 경우) */
    o.overFar = null; o.overBcr = null;
    var leg = zp || (zpAuto && !zoneKey ? zpAuto : null);
    if (leg) {
      if (far > leg.far + 0.001) o.overFar = leg;
      if (bcr > leg.bcr + 0.001) o.overBcr = leg;
    }
    return o;
  }

  /* ── 7. 토지비 기본값 — DB 표시 가격(성격을 함께 표기) ─────────────── */
  function priceList(c) {
    var x = c.x || {}, out = [];
    (x.price_now || []).forEach(function (p) {
      var kind = p.k || p.kind || '';
      var text = p.v || p.text || '';
      var eok = (p.eok != null && isFinite(+p.eok)) ? +p.eok : parseEok(text);
      if (eok > 0) out.push({ kind: kind, text: text, eok: eok, per_py: p.per_py || '', src: p.src || '', asof: p.asof || '', grade: p.grade || '확인(DB 표기)' });
    });
    return out;
  }
  function pickLand(c) {
    var x = c.x || {};
    var now = priceList(c);
    var prefs = [/최저/, /호가|검토/, /매입|매수|인수/, /감정/];
    for (var i = 0; i < prefs.length; i++) {
      for (var j = 0; j < now.length; j++) {
        if (prefs[i].test(now[j].kind)) return { v: now[j].eok, label: now[j].kind + ' ' + now[j].text, src: now[j].src, grade: now[j].grade, asof: now[j].asof };
      }
    }
    var deals = (x.deals || []).filter(function (d) { return (d.eok || parseEok(d.text)) > 0; });
    if (deals.length) {
      var d = deals[deals.length - 1], dv = d.eok || parseEok(d.text);
      return { v: +dv, label: '최근 거래 ' + (d.date || '') + ' ' + (d.text || '') + (d.type ? ' (' + d.type + ')' : ''), src: d.src || '', grade: d.grade || '확인(보도)', asof: '' };
    }
    var ps = String(x.price || '');
    if (ps && !/미확인|미공개|비공개/.test(ps) && /최저|호가|검토|감정|매입|매수|인수|매매|매각/.test(ps)) {
      var pv = parseEok(ps);
      if (pv > 0) return { v: pv, label: 'DB 가격란 — ' + ps.slice(0, 70), src: '물류 DB 가격 표기', grade: '확인(DB 표기)', asof: '' };
    }
    return null;
  }

  /* ── 8. 사업수지 엔진 (캐마 devcase.js model 이식 + PF 금융비·YoC·개발이익) */
  function irrOf(cf) {
    var hasP = false, hasN = false, i;
    for (i = 0; i < cf.length; i++) { if (cf[i] > 0) hasP = true; if (cf[i] < 0) hasN = true; }
    if (!hasP || !hasN) return NaN;
    function npv(r) { var s = 0; for (var t = 0; t < cf.length; t++) s += cf[t] / Math.pow(1 + r, t); return s; }
    var lo = -0.95, hi = 3;
    if (npv(lo) * npv(hi) > 0) { hi = 10; if (npv(lo) * npv(hi) > 0) return NaN; }
    for (var k = 0; k < 200; k++) {
      var mid = (lo + hi) / 2, v = npv(mid);
      if (Math.abs(v) < 1e-7) return mid * 100;
      if (npv(lo) * v <= 0) hi = mid; else lo = mid;
    }
    return (lo + hi) / 2 * 100;
  }
  function npvOf(cf, ratePct) {
    var s = 0, r = ratePct / 100;
    for (var t = 0; t < cf.length; t++) s += cf[t] / Math.pow(1 + r, t);
    return s;
  }
  function costPresetOf(v) {
    for (var i = 0; i < COST_PRESETS.length; i++) if (Math.abs(COST_PRESETS[i].v - +v) < 0.01) return COST_PRESETS[i];
    return null;
  }

  function caseInputs(c, m, ov) {
    var temp = m.temp; var lt = (temp === '저온') ? '저온' : '상온';
    var rr = rentRef(c, temp);
    var rent = (ov.rent !== undefined) ? +ov.rent : (rr.v || 0);
    var vacRefR = refLast('vac', lt), capRefR = refLast('cap', '수도권');
    var vac = (ov.vac !== undefined) ? +ov.vac : (vacRefR ? vacRefR.v : 0);
    var cap = (ov.cap !== undefined) ? +ov.cap : (capRefR ? capRefR.v : 0);
    var buildUnit = (ov.build !== undefined) ? +ov.build : (lt === '저온' ? 850 : 525);
    var bp = costPresetOf(buildUnit);
    var built = (c.src === 'props' && c.existingPy > 0);
    var gfaPy = built ? c.existingPy : m.gfaPy;
    var basPy = built ? 0 : m.basementPy;
    var totalPy = gfaPy + basPy;
    var ld = pickLand(c);
    var landAuto = ld ? ld.v : 0;
    var land = (ov.land !== undefined) ? +ov.land : landAuto;
    return {
      c: c, m: m, ov: ov, built: built, temp: temp, letTemp: lt, site: m.landPy, gfaPy: gfaPy, basPy: basPy, totalPy: totalPy,
      effPct: m.eff, rent: rent, rentRef: rr, vacPct: vac, vacMeta: vacRefR, capPct: cap, capMeta: capRefR,
      buildUnit: buildUnit,
      buildSrc: bp ? bp.src : '직접 입력 — 시공사 견적·실적 단가 확인 필요',
      buildGrade: bp ? bp.grade : '직접입력',
      land: land,
      landLabel: (ov.land !== undefined) ? '직접 입력' : (ld ? ld.label : '미확인'),
      landSrc: (ov.land !== undefined) ? '사용자 입력' : (ld ? ld.src : ''),
      landGrade: (ov.land !== undefined) ? '직접입력' : (ld ? ld.grade : '미확인'),
      landAuto: landAuto, landHas: !!(ov.land !== undefined || ld),
      acqPct: (ov.acq !== undefined) ? +ov.acq : DEF.acqPct, designPct: (ov.design !== undefined) ? +ov.design : DEF.designPct,
      reservePct: (ov.reserve !== undefined) ? +ov.reserve : DEF.reservePct, opexPct: (ov.opex !== undefined) ? +ov.opex : DEF.opexPct,
      devYears: (ov.devY !== undefined) ? Math.max(1, Math.round(+ov.devY)) : DEF.devYears,
      holdYears: (ov.holdY !== undefined) ? Math.max(1, Math.round(+ov.holdY)) : DEF.holdYears,
      growthPct: (ov.growth !== undefined) ? +ov.growth : DEF.growthPct, stabMonths: DEF.stabMonths,
      ltv: (ov.ltv !== undefined) ? clamp(+ov.ltv, 0, 90) : DEF.ltv, finRate: (ov.rate !== undefined) ? +ov.rate : DEF.finRate,
      exitCostPct: DEF.exitCostPct, target: ST.tgt
    };
  }
  function runCase(inp, land) {
    land = +land || 0;
    var acq = land * inp.acqPct / 100;
    var build = inp.built ? 0 : inp.totalPy * inp.buildUnit / 1e4;
    var design = build * inp.designPct / 100;
    var reserve = build * inp.reservePct / 100;
    var costEx = land + acq + build + design + reserve;
    var debt = costEx * inp.ltv / 100, equity = costEx - debt;
    var intY = debt * inp.finRate / 100;
    var Td = inp.devYears, H = inp.holdYears;
    var pfInt = inp.built ? 0 : intY * Td;
    var cost = costEx + pfInt;
    var leasable = inp.gfaPy * inp.effPct / 100;
    var gross = leasable * inp.rent * 12 / 1e8;
    var egi = gross * (1 - (inp.vacPct || 0) / 100);
    var opex = egi * inp.opexPct / 100;
    var noi = egi - opex;
    var g = inp.growthPct / 100, cf = [], opYears = [];
    cf[0] = -(land + acq);
    for (var y = 1; y <= Td; y++) cf[y] = -(build + design + reserve) / Td;
    var stab = Math.max(0, Math.min(36, inp.stabMonths)) / 12;
    for (var h = 1; h <= H; h++) {
      var ny = noi * Math.pow(1 + g, h - 1);
      if (h === 1 && stab > 0) ny *= Math.max(0, 1 - stab * 0.5);
      opYears.push(ny); cf[Td + h] = ny;
    }
    var exitVal = opYears[H - 1] * (1 + g) / (inp.capPct / 100);
    var netSale = exitVal * (1 - inp.exitCostPct / 100);
    cf[Td + H] += netSale;
    var sum = 0; for (var q = 0; q < cf.length; q++) sum += cf[q];
    var eqIrr = NaN, eqCf = [];
    if (equity > 0) {
      eqCf[0] = -equity;
      for (var k2 = 1; k2 <= Td; k2++) eqCf[k2] = 0;
      for (var h2 = 1; h2 <= H; h2++) eqCf[Td + h2] = (opYears[h2 - 1] || 0) - intY;
      eqCf[Td + H] = (eqCf[Td + H] || 0) + netSale - debt - pfInt;
      eqIrr = irrOf(eqCf);
    }
    var profit = sum - pfInt;                  /* 총사업비(PF 금융비 포함) 기준 개발이익 */
    var yoc = cost > 0 ? noi / cost * 100 : NaN;
    return {
      land: land, acq: acq, build: build, design: design, reserve: reserve, pfInt: pfInt, costEx: costEx, cost: cost,
      debt: debt, equity: equity, intY: intY, Td: Td, H: H, opYears: opYears, leasable: leasable,
      gross: gross, egi: egi, opex: opex, noi: noi, yoc: yoc, spread: (isFinite(yoc) && inp.capPct > 0) ? (yoc - inp.capPct) : NaN,
      cf: cf, irr: irrOf(cf), npv: npvOf(cf, inp.target), eqIrr: eqIrr, exitVal: exitVal, netSale: netSale,
      profit: profit, profitUnlev: sum, margin: cost > 0 ? profit / cost * 100 : NaN,
      landPerPy: inp.site > 0 ? land * 1e4 / inp.site : NaN,
      costPerPy: inp.totalPy > 0 ? cost * 1e4 / inp.totalPy : NaN,
      buildPerPy: inp.totalPy > 0 ? build * 1e4 / inp.totalPy : NaN,
      coc: (equity > 0 && opYears.length) ? (opYears[0] - intY) / equity * 100 : NaN,
      dscr: intY > 0 ? (opYears[0] || 0) / intY : NaN
    };
  }
  function solveLand(inp, targetIrr) {
    var hi = Math.max(500, inp.totalPy * 2000 / 1e4);   /* 상한: 평당 2,000만원 */
    var lo = 1;
    var f = function (L) { return runCase(inp, L).irr; };
    var fHi = f(hi); if (!isFinite(fHi)) return { v: NaN, why: '수입·공사비 가정으로 IRR 계산 불가' };
    if (fHi > targetIrr) return { v: hi, why: '상한(평당 2,000만원)까지 목표를 넘음' };
    var fLo = f(lo); if (!isFinite(fLo)) return { v: NaN, why: '공사비·수입 가정 미입력' };
    if (fLo < targetIrr) return { v: NaN, why: '공사비 대비 수입이 목표 수익률에 못 미침 — 이 조건에서는 지불 가능 매입가가 없습니다' };
    for (var i = 0; i < 120; i++) { var mid = (lo + hi) / 2; if (f(mid) >= targetIrr) lo = mid; else hi = mid; }
    return { v: (lo + hi) / 2, why: '' };
  }
  function calcCase(c, m, ov) {
    ov = ov || {};
    var out = { gates: [], inp: null, r: null, sv: { v: NaN, why: '' } };
    /* 기존 자산(물류 물건)은 용도지역이 없어 신축 매스가 막혀도 기존 연면적으로 수지를 계산합니다
       (기존 화면의 물류 물건 수지 흐름 유지 — 공사비 없음). */
    if ((!m || m.gates.length) && c.src === 'props' && c.existingPy > 0) {
      var t0 = (c.temp === '저온') ? '저온' : '상온';
      m = {
        c: c, target: ST.target || 30000, gates: [], basis: '기존 연면적 기준(용도지역 미확인 — 신축 매스 미산출)', grade: '확인(물류 물건 DB)',
        landPy: c.landPy || 0, landM2: (c.landPy || 0) * PY, bcr: null, far: null, gfaPy: c.existingPy, basementPy: 0, basement: 0,
        eff: DEF.eff, effPy: c.existingPy * DEF.eff / 100, temp: t0, letTemp: t0, fh: (t0 === '저온' ? DEF.fh저온 : DEF.fh상온),
        floors: null, floorsAuto: null, bcrUsed: null, farUsed: null, builtOnly: true
      };
    }
    if (!m || (m.gates && m.gates.length)) { out.gates = (m && m.gates) ? m.gates.slice() : ['대지면적·용도지역 미확인']; return out; }
    var inp = caseInputs(c, m, ov);
    out.inp = inp;
    if (!(inp.rent > 0)) out.gates.push('권역 임대료 집계 없음 — 평당 임대료를 직접 입력하세요');
    if (!inp.built && !(inp.buildUnit > 0)) out.gates.push('공사비 단가(만원/평) 미입력 — 수지 산출 불가');
    if (!(inp.capPct > 0)) out.gates.push('Exit Cap 미입력');
    if (out.gates.length) return out;
    out.r = runCase(inp, inp.land);
    out.sv = solveLand(inp, inp.target);
    return out;
  }

  /* ── 9. 용적률 비교 행 ─────────────────────────────────────────────── */
  function farRows(c, ov, m) {
    var rows = [];
    if (m.gates && m.gates.length) return rows;
    rows.push({
      k: '현재 입력(시뮬레이션)', bcr: m.bcrUsed, far: m.farUsed, buildPy: m.footprintPy, gfaPy: m.gfaPy, floors: m.floors,
      note: m.basis + (m.floorsSpecified ? ' · 층수 직접 지정 ' + m.floors + '층' : ' · 자동 ' + m.floors + '층'), grade: m.grade, cur: true
    });
    var leg = m.zoneLegal || zoneOfKey(c.zoneKey);
    if (leg) {
      var g2 = m.landPy * leg.far / 100, b2 = m.landPy * leg.bcr / 100;
      rows.push({
        k: '법정 허용 — ' + leg.n, bcr: leg.bcr, far: leg.far, buildPy: b2, gfaPy: g2, floors: Math.max(1, Math.ceil(g2 / Math.max(1, b2) - 1e-6)),
        note: leg.n + ' 법정 상한(국토계획법 시행령 §84·§85) — 실제 한도는 조례·지구단위계획으로 더 낮을 수 있음', grade: '확정(법령 상한)'
      });
      var inc = +ST.inc || 0;
      var far3 = leg.far + inc, g3 = m.landPy * far3 / 100;
      rows.push({
        k: '상한 — 인센티브 가정(+' + cD1(inc) + '%p)', bcr: leg.bcr, far: far3, buildPy: b2, gfaPy: g3, floors: Math.max(1, Math.ceil(g3 / Math.max(1, b2) - 1e-6)),
        note: '법정 상한 + ' + cD1(inc) + '%p 완화 가정 — 실제 완화는 조례·지구단위계획·심의 결과. 근거 없는 시나리오 가정', grade: '추정(가정)'
      });
    }
    if (c.gfaPermitPy > 0 && m.landPy > 0) {
      var pf = c.gfaPermitPy / m.landPy * 100;
      rows.push({
        k: '확인된 연면적 — ' + (c.permitLabel || '허가 연면적'), bcr: null, far: pf, buildPy: null, gfaPy: c.gfaPermitPy, floors: null,
        note: (c.permitLabel || '허가 연면적') + (c.permit ? ' · 허가일 ' + c.permit : '') + ' — DB·공부 확인값(산출 용적률 ' + cD1(pf) + '%)', grade: c.src === 'props' ? '확인(물류 물건 DB)' : '확인(건축HUB·후보 DB)'
      });
    }
    if (c.existingPy > 0 && !(c.gfaPermitPy > 0)) {
      rows.push({ k: '기존 연면적', bcr: null, far: null, buildPy: null, gfaPy: c.existingPy, floors: null, note: '기존 연면적(후보 DB)', grade: '확인(DB)' });
    }
    return rows;
  }

  /* ── 10. 도식 — 단면(층별 배분) · 배치(평면: 도크·접안장·램프) ───────── */
  var COL = { logi: '#7c8b99', park: '#8a95a3', dock: '#4d5c6b', site: '#eef3f9' };
  function levelsOf(m) {
    var lv = [], f;
    for (var b = m.basement; b >= 1; b--) lv.push({ label: 'B' + b, use: 'park', areaM2: m.baseM2, y0: -b * 3.6, y1: -(b - 1) * 3.6, below: true });
    if (m.floorsSpecified) {
      for (f = 1; f <= m.floors; f++) lv.push({ label: f + 'F', use: 'logi', areaM2: m.floorM2, y0: (f - 1) * m.fh, y1: f * m.fh });
    } else {
      for (f = 1; f <= m.floors - 1; f++) lv.push({ label: f + 'F', use: 'logi', areaM2: m.buildM2, y0: (f - 1) * m.fh, y1: f * m.fh });
      var top = m.aboveM2 - m.buildM2 * Math.max(0, m.floors - 1);
      if (!(top > 0.5)) top = m.buildM2;
      lv.push({ label: m.floors + 'F', use: 'logi', areaM2: top, y0: (m.floors - 1) * m.fh, y1: m.floors * m.fh });
    }
    return lv;
  }
  function secGroups(lv) {
    var groups = [];
    lv.filter(function (l) { return l.below; }).forEach(function (l, i) {
      if (i === 0) groups.push({ below: true, use: 'park', n: 1, y0: l.y0, y1: 0, areaM2: l.areaM2 });
      else groups[0].n++;
    });
    lv.filter(function (l) { return !l.below; }).forEach(function (l) {
      var last = groups[groups.length - 1];
      if (last && !last.below && last.use === l.use && Math.abs(last.areaM2 - l.areaM2) < 0.5) { last.y1 = l.y1; last.n++; }
      else groups.push({ below: false, use: l.use, n: 1, y0: l.y0, y1: l.y1, areaM2: l.areaM2 });
    });
    return groups;
  }
  function sectionSVG(m) {
    var W = 760, H = 320, padL = 62, padR = 168, padT = 18, padB = 30;
    var totalH = m.heightM + m.basement * 3.6;
    var usableH = H - padT - padB;
    var scY = usableH / Math.max(totalH, 10);
    var zeroY = padT + m.heightM * scY;
    var maxW = W - padL - padR;
    var lv = levelsOf(m), gr = secGroups(lv);
    function wOf(m2) { return Math.max(8, maxW * Math.sqrt(clamp(m2 / Math.max(1, m.siteM2), 0.02, 1))); }
    var svg = '<svg class="nm-sec" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="층별 용도 배분 단면도">';
    svg += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#fbfdff"/>';
    var bands = gr.map(function (g) {
      var yTop = padT + (m.heightM - g.y1) * scY, yBot = padT + (m.heightM - g.y0) * scY;
      return { g: g, yTop: yTop, hgt: Math.max(7, yBot - yTop), w: wOf(g.areaM2), x: padL + (maxW - wOf(g.areaM2)) / 2 };
    }).sort(function (a, b) { return a.yTop - b.yTop; });
    var lastLabY = -1e9;
    bands.forEach(function (b) {
      var g = b.g, yTop = b.yTop, hgt = b.hgt, w = b.w, x = b.x;
      svg += '<rect x="' + x.toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + hgt.toFixed(1) + '" fill="' + (COL[g.use] || '#9aa6b4') + '"' + (g.below ? ' opacity=".62"' : '') + ' stroke="rgba(255,255,255,.85)" stroke-width="1"/>';
      if (!g.below && g.n > 1) {
        var step = g.n > 12 ? Math.ceil(g.n / 8) : 1;
        for (var k = step; k < g.n; k += step) {
          var yy = padT + (m.heightM - (g.y0 + k * m.fh)) * scY;
          svg += '<line x1="' + x.toFixed(1) + '" y1="' + yy.toFixed(1) + '" x2="' + (x + w).toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="rgba(255,255,255,.55)" stroke-width=".8"/>';
        }
      }
      var lab = g.below ? ('B' + g.n + (g.n > 1 ? '~B1' : '')) : (g.n === 1 ? (Math.round(g.y1 / m.fh) + 'F') : ((Math.round(g.y1 / m.fh) - g.n + 1) + '~' + Math.round(g.y1 / m.fh) + 'F'));
      svg += '<text x="' + (padL - 8) + '" y="' + (yTop + hgt / 2 + 3.5).toFixed(1) + '" text-anchor="end" class="nm-sec-lab">' + esc(lab) + '</text>';
      var desired = yTop + hgt / 2 + 1, labY2 = Math.max(desired, lastLabY + 26);
      var lx = padL + maxW + 12;
      if (Math.abs(labY2 - desired) > 1.5) svg += '<line x1="' + (x + w).toFixed(1) + '" y1="' + desired.toFixed(1) + '" x2="' + (lx - 4) + '" y2="' + (labY2 - 3.5).toFixed(1) + '" stroke="#c7d2e0" stroke-width=".8"/>';
      svg += '<text x="' + lx + '" y="' + labY2.toFixed(1) + '" class="nm-sec-area">' + (g.below ? '주차·기계' : '창고') + ' · ' + cN(g.areaM2) + '㎡/층</text>';
      svg += '<text x="' + lx + '" y="' + (labY2 + 11).toFixed(1) + '" class="nm-sec-area2">' + g.n + '개층 · 합 ' + cN(g.areaM2 * g.n) + '㎡</text>';
      lastLabY = labY2 + 11;
    });
    svg += '<line x1="' + padL + '" y1="' + zeroY.toFixed(1) + '" x2="' + (padL + maxW + 6) + '" y2="' + zeroY.toFixed(1) + '" stroke="#5b6b7f" stroke-width="1.2"/>';
    [0.5, 1].forEach(function (f) {
      var yy = padT + (m.heightM - m.heightM * f) * scY;
      svg += '<line x1="' + (padL - 2) + '" y1="' + yy.toFixed(1) + '" x2="' + padL + '" y2="' + yy.toFixed(1) + '" stroke="#c7d2e0"/>';
      svg += '<text x="4" y="' + (yy + 3).toFixed(1) + '" class="nm-sec-tick">' + cN(m.heightM * f) + 'm</text>';
    });
    svg += '<line x1="' + (padL - 6) + '" y1="' + padT + '" x2="' + (padL + maxW + 6) + '" y2="' + padT + '" stroke="#b9c7d8" stroke-dasharray="3 3"/>';
    var lg = m.logi || {};
    var rpS = lg.rampPlan;
    if (lg.rampNeeded && rpS) {
      var bldLeft = padL + 10;
      if (bands.length) { bldLeft = bands[0].x; for (var bi2 = 1; bi2 < bands.length; bi2++) if (bands[bi2].x < bldLeft) bldLeft = bands[bi2].x; }
      var xS = padL + 2, xE = Math.max(xS + 26, bldLeft + 2);
      var y2F = zeroY - m.fh * scY;
      if (rpS.above && rpS.above.feasible) {
        svg += '<line x1="' + xS + '" y1="' + zeroY.toFixed(1) + '" x2="' + xE.toFixed(1) + '" y2="' + y2F.toFixed(1) + '" stroke="#7c8b99" stroke-width="3" stroke-linecap="round"/>';
        svg += '<line x1="' + xE.toFixed(1) + '" y1="' + y2F.toFixed(1) + '" x2="' + (bldLeft + 26).toFixed(1) + '" y2="' + y2F.toFixed(1) + '" stroke="#7c8b99" stroke-width="3" stroke-linecap="round"/>';
        svg += '<text x="' + xS + '" y="' + (y2F - 5).toFixed(1) + '" class="nm-sec-gl">차량 램프 1:' + rpS.ratio + ' · ' + cN(rpS.runLen) + 'm · ' + esc(rpS.above.typeLabel) + ' (도해 축약)</text>';
      } else if (rpS.above) {
        svg += '<line x1="' + xS + '" y1="' + zeroY.toFixed(1) + '" x2="' + xE.toFixed(1) + '" y2="' + y2F.toFixed(1) + '" stroke="#c2410c" stroke-width="2" stroke-dasharray="5 4"/>';
        svg += '<text x="' + xS + '" y="' + (y2F - 5).toFixed(1) + '" class="nm-sec-gl" fill="#b45309">램프 배치 불가 — 1:' + rpS.ratio + ' · ' + cN(rpS.runLen) + 'm 필요(대지 여유 부족)</text>';
      }
      if (rpS.basement) {
        var yb = zeroY + rpS.basement.depth * scY;
        if (rpS.basement.feasible) {
          svg += '<line x1="' + xS + '" y1="' + zeroY.toFixed(1) + '" x2="' + xE.toFixed(1) + '" y2="' + yb.toFixed(1) + '" stroke="#7c8b99" stroke-width="3" stroke-linecap="round"/>';
          svg += '<text x="' + xS + '" y="' + Math.min(H - 4, yb + 12).toFixed(1) + '" class="nm-sec-gl">지하 ' + rpS.basement.floors + '층 램프 1:' + rpS.basement.ratio + ' · ' + cN(rpS.basement.runLen) + 'm</text>';
        } else {
          svg += '<text x="' + xS + '" y="' + Math.min(H - 4, yb + 12).toFixed(1) + '" class="nm-sec-gl" fill="#b45309">지하 램프 배치 불가</text>';
        }
      }
    }
    var dkx = padL + maxW * 0.55, dkW = 26, dkH = Math.max(8, 1.2 * scY);
    svg += '<rect x="' + dkx.toFixed(1) + '" y="' + (zeroY - dkH).toFixed(1) + '" width="' + dkW + '" height="' + dkH.toFixed(1) + '" fill="#4d5c6b" fill-opacity=".85"/>';
    svg += '<text x="' + (dkx + dkW + 4) + '" y="' + (zeroY - 3).toFixed(1) + '" class="nm-sec-gl">도크 ' + lg.docks + '개 · 접안장 ' + cD1(lg.apronD) + 'm</text>';
    svg += '</svg>';
    return svg;
  }
  function planSVG(m) {
    var W = 760, H = 360, pad = 34;
    var sc = Math.min((W - 2 * pad) / Math.max(1, m.siteW), (H - 2 * pad) / Math.max(1, m.siteD));
    var cx = W / 2, cy = H / 2;
    function px(x) { return cx + x * sc; }
    function py(z) { return cy + z * sc; }        /* z+ 남쪽 = 화면 아래 (3D 스펙 모델과 같은 좌표계) */
    var lg = m.logi || {};
    var rp = lg.rampPlan;
    var S = m.siteW, B = m.bW;
    var margin = Math.max(2, S * 0.03), free = Math.max(0, S - 2 * margin - B);
    var im0 = -S / 2 + margin, im1 = S / 2 - margin;
    var bz0 = rp ? rp.bz0 : (im0 + free * 0.28), bz1 = bz0 + B;
    var bx0 = -B / 2, bx1 = B / 2;
    var apDUse = rp ? rp.apDUse : Math.max(0, Math.min(lg.apronD || 0, Math.max(0, (im1 - bz1) - 1)));
    var svg = '<svg class="nm-plan" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="대지 배치 평면도 — 도크·접안장·램프">';
    svg += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#fbfdff"/>';
    svg += '<rect x="' + px(-S / 2).toFixed(1) + '" y="' + py(-S / 2).toFixed(1) + '" width="' + (S * sc).toFixed(1) + '" height="' + (S * sc).toFixed(1) + '" fill="' + COL.site + '" stroke="#9fb3cc" stroke-width="1.2"/>';
    /* 접안장(에이프런) — 남측. 3D와 같은 계산(남측 여유에서 도로 제외) */
    if (apDUse > 0.5) {
      var ax0 = Math.max(im0, bx0 - 1.5), ax1 = Math.min(im1, bx1 + 1.5);
      svg += '<rect x="' + px(ax0).toFixed(1) + '" y="' + py(bz1).toFixed(1) + '" width="' + ((ax1 - ax0) * sc).toFixed(1) + '" height="' + (apDUse * sc).toFixed(1) + '" fill="#dde8f4" fill-opacity=".75" stroke="#9fb3cc" stroke-dasharray="3 3"/>';
    }
    /* 램프 — planRampLayout 결과 그대로(3D와 같은 위치·길이·폭). 지하 램프는 점선(지하) */
    function drawRampRects(list, below) {
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var X = px(r.x0), Y = py(r.z0), Wd = (r.x1 - r.x0) * sc, Hd = (r.z1 - r.z0) * sc;
        if (below) {
          svg += '<rect x="' + X.toFixed(1) + '" y="' + Y.toFixed(1) + '" width="' + Wd.toFixed(1) + '" height="' + Hd.toFixed(1) + '" fill="#e5eaf2" fill-opacity=".5" stroke="#7c8b99" stroke-width=".9" stroke-dasharray="4 3"/>';
        } else {
          svg += '<rect x="' + X.toFixed(1) + '" y="' + Y.toFixed(1) + '" width="' + Wd.toFixed(1) + '" height="' + Hd.toFixed(1) + '" fill="#c9d6e6" fill-opacity=".92" stroke="#6d7f95" stroke-width="1"/>';
          for (var rr = 8; rr < Hd - 1; rr += 9) svg += '<line x1="' + X.toFixed(1) + '" y1="' + (Y + rr).toFixed(1) + '" x2="' + (X + Wd).toFixed(1) + '" y2="' + (Y + rr).toFixed(1) + '" stroke="#8fa3bb" stroke-width=".5"/>';
          if (r.part === 'switch') {
            var XM = px((r.x0 + r.x1) / 2);
            svg += '<line x1="' + XM.toFixed(1) + '" y1="' + Y.toFixed(1) + '" x2="' + XM.toFixed(1) + '" y2="' + (Y + Hd).toFixed(1) + '" stroke="#6d7f95" stroke-width=".8" stroke-dasharray="5 3"/>';
          }
        }
        if (r.label) svg += '<text x="' + X.toFixed(1) + '" y="' + (below ? (Y + Hd + 12) : (Y - 3)).toFixed(1) + '" class="nm-sec-gl">' + esc(r.label) + '</text>';
      }
    }
    if (lg.rampNeeded && rp) {
      if (rp.above && rp.above.feasible) {
        var raLab = (rp.above.labels && rp.above.labels[0]) ? rp.above.labels[0].text : ('램프 ' + cN(rp.runLen) + 'm');
        var raRect = (rp.above.rects || []).map(function (r) { var c = {}; for (var k in r) c[k] = r[k]; c.label = raLab; return c; });
        drawRampRects(raRect, false);
      } else if (rp.above) {
        svg += '<text x="' + px(0).toFixed(1) + '" y="' + (py(bz0) - 6).toFixed(1) + '" text-anchor="middle" class="nm-sec-gl" fill="#b45309">램프 배치 불가 — 대지 여유 확인 필요 (' + cN(rp.runLen) + 'm·1:' + rp.ratio + ')</text>';
      }
      if (rp.basement && rp.basement.feasible) {
        var rbLab = (rp.basement.labels && rp.basement.labels[0]) ? rp.basement.labels[0].text : ('지하 램프 ' + cN(rp.basement.runLen) + 'm');
        var rbRect = (rp.basement.rects || []).map(function (r) { var c = {}; for (var k in r) c[k] = r[k]; c.label = rbLab; return c; });
        drawRampRects(rbRect, true);
      } else if (rp.basement) {
        svg += '<text x="' + px(0).toFixed(1) + '" y="' + (py(bz1) + 14).toFixed(1) + '" text-anchor="middle" class="nm-sec-gl" fill="#b45309">지하 램프 배치 불가 — 대지 여유 확인 필요</text>';
      }
    }
    /* 건물(건축면적) */
    svg += '<rect x="' + px(bx0).toFixed(1) + '" y="' + py(bz0).toFixed(1) + '" width="' + (B * sc).toFixed(1) + '" height="' + (B * sc).toFixed(1) + '" fill="' + COL.logi + '" fill-opacity=".26" stroke="' + COL.logi + '" stroke-width="1.6"/>';
    svg += '<text x="' + px(0).toFixed(1) + '" y="' + (py((bz0 + bz1) / 2) + 4).toFixed(1) + '" text-anchor="middle" class="nm-sec-gl">창고 ' + cN(m.footprintPy) + '평 · ' + m.floors + '층</text>';
    /* 도크 — 남측 외곽 피치대로 */
    var nD = Math.max(1, Math.min(lg.docks || 1, Math.floor(B / LOGI.dockPitch)));
    var stripLen = nD * LOGI.dockPitch;
    var x0d = -Math.min(B / 2, stripLen / 2);
    var pitchPx = LOGI.dockPitch * sc;
    if (nD <= 160) {
      for (var dk = 0; dk < nD; dk++) {
        var dx = x0d + dk * LOGI.dockPitch;
        svg += '<rect x="' + px(dx).toFixed(1) + '" y="' + (py(bz1) + 0.5).toFixed(1) + '" width="' + Math.max(1.5, pitchPx - 1.3).toFixed(1) + '" height="6" fill="' + COL.dock + '"/>';
      }
    } else {
      svg += '<line x1="' + px(x0d).toFixed(1) + '" y1="' + (py(bz1) + 3.5).toFixed(1) + '" x2="' + px(x0d + stripLen).toFixed(1) + '" y2="' + (py(bz1) + 3.5).toFixed(1) + '" stroke="' + COL.dock + '" stroke-width="5" stroke-dasharray="3 2"/>';
    }
    svg += '<text x="' + px(x0d).toFixed(1) + '" y="' + (py(bz1) + Math.max(16, apDUse * sc - 4)).toFixed(1) + '" class="nm-sec-gl">도크 ' + cN(lg.docks) + '개 · 피치 3.8m · 접안장 ' + cD1(apDUse) + 'm' + (apDUse <= 0.5 ? ' (대지 여유 부족 — 도해 생략)' : '') + '</text>';
    /* 대지 치수 */
    svg += '<line x1="' + px(-S / 2).toFixed(1) + '" y1="' + (py(S / 2) + 16).toFixed(1) + '" x2="' + px(S / 2).toFixed(1) + '" y2="' + (py(S / 2) + 16).toFixed(1) + '" stroke="#5b6b7f" stroke-width="1"/>';
    svg += '<text x="' + px(0).toFixed(1) + '" y="' + (py(S / 2) + 28).toFixed(1) + '" text-anchor="middle" class="nm-sec-gl">대지 ' + cD1(m.siteW) + 'm × ' + cD1(m.siteD) + 'm (정방형 가정)</text>';
    svg += '<text x="' + (W - 22) + '" y="24" class="nm-sec-gl">N ↑</text>';
    svg += '</svg>';
    return svg;
  }
  function massDiagNote(m) {
    return '막대 너비 = 그 층 바닥면적의 제곱근 비례(면적 비례 아님). 대지는 정방형 가정, 도크·접안장은 입력 치수로 앉힌 개략 배치이며 실시설계 배치도가 아닙니다. 차량 램프는 경사 1:10·폭 9m(편도 7.5m+여유 1.5m)·상단 착지대(12m) 접합을 검증한 자동 배치(3D와 같은 위치·길이)이며 지형 표고(DEM)는 3D 시뮬레이션에서 진입부 높이차로 반영됩니다.';
  }

  /* ── 11. HTML — 상단 툴바·칩·목록 ──────────────────────────────────── */
  var CHIPS = [
    { k: 'site', n: '신축부지' },
    { k: 'all', n: '전체' }, { k: 'pre', n: '인허가 착공 전' }, { k: 'build', n: '인허가 공사중' },
    { k: 'mpl', n: '후보 부지(mpl)' }, { k: 'v19', n: '3트랙 19건' }, { k: 'vnew', n: '3트랙 신규 9건' },
    { k: 'zone18', n: '용도지역 확인 18' }, { k: 'props', n: '기존 자산(물류 물건)' }, { k: 'rsq', n: '공급예정(RSQUARE)' }
  ];
  function passFilter(c, f) {
    if (!f || f === 'all') return true;
    if (f === 'site') return c.src !== 'props';
    if (f === 'pre') return c.src === 'dev' && !/공사중/.test((c.stage || '') + ' ' + (c.status || '')) && !/공급예정/.test((c.stage || '') + ' ' + (c.status || ''));
    if (f === 'build') return c.src === 'dev' && /공사중/.test((c.stage || '') + ' ' + (c.status || ''));
    if (f === 'mpl') return c.src === 'mpl';
    if (f === 'v19') return c.src === 'vestas' && !c.vestasNew;
    if (f === 'vnew') return c.src === 'vestas' && c.vestasNew;
    if (f === 'zone18') return c.src === 'props' && /토지이음/.test(c.zoneSrc || '');
    if (f === 'props') return c.src === 'props';
    if (f === 'rsq') return !!c.rsq;
    return true;
  }
  function visibleCands() {
    var all = getCands();
    var q = String(ST.q || '').trim().toLowerCase();
    var out = all.filter(function (c) {
      if (!passFilter(c, ST.filter)) return false;
      if (ST.mreg && (c.mreg || '기타') !== ST.mreg) return false;
      if (ST.only) { var mm = calcMass(c, ovOf(c.key), ST.target); if (mm.gates.length) return false; }
      if (q) {
        var hay = [c.name, c.address, c.region, c.kind, c.zoneText, c.use, c.status, c.id].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    if (ST.sort === 'name') out.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    else if (ST.sort === 'gfa') out.sort(function (a, b) { return massGfa(b) - massGfa(a); });
    else if (ST.sort === 'kind') out.sort(function (a, b) { return String(a.kind).localeCompare(String(b.kind)) || (b.landPy || 0) - (a.landPy || 0); });
    else out.sort(function (a, b) { return (b.landPy || 0) - (a.landPy || 0); });
    return out;
  }
  function massGfa(c) { var m = calcMass(c, ovOf(c.key), ST.target); return m.gates.length ? 0 : m.gfaPy; }

  function listRowsHTML(list) {
    if (!list.length) return '<p class="nm-more">조건에 맞는 후보가 없습니다. 검색어·필터를 넓혀 보세요.</p>';
    var LIMIT = 200, h = '';
    list.slice(0, LIMIT).forEach(function (c) {
      var mm = calcMass(c, ovOf(c.key), ST.target);
      var right = mm.gates.length ? '산출 불가' : ('지상 ' + cN(mm.gfaPy) + '평');
      var mtxt = c.kind + (c.subKind ? ' · ' + c.subKind : '') + ' · ' + (c.mreg || c.region || '권역 미확인') +
        ' · 대지 ' + (c.landPy ? cN(c.landPy) + '평' : '미확인') + (c.zoneText && !/미확인/.test(c.zoneText) ? ' · ' + String(c.zoneText).slice(0, 22) : '');
      h += '<button type="button" class="nm-row' + (ST.sel === c.key ? ' sel' : '') + '" data-nmrow="' + esc(c.key) + '">' +
        '<span class="nm-bdg" style="background:' + c.color + '">' + esc(c.badge) + '</span>' +
        '<b>' + esc(c.name) + '</b>' +
        '<span class="rg">' + esc(right) + '</span>' +
        '<span class="sm">' + esc(mtxt) + '</span></button>';
    });
    if (list.length > LIMIT) h += '<p class="nm-more">앞 ' + LIMIT + '건만 표시합니다 — 검색·권역·필터로 좁혀 주세요. (' + list.length.toLocaleString('ko-KR') + '건 중)</p>';
    return h;
  }

  function topHTML() {
    var all = getCands(), list = visibleCands();
    var regs = {}, anyRsq = false;
    all.forEach(function (c) { var r = c.mreg || '기타'; regs[r] = 1; if (c.rsq) anyRsq = true; });
    var regOpts = Object.keys(regs).sort().map(function (r) {
      return '<option value="' + esc(r) + '"' + (ST.mreg === r ? ' selected' : '') + '>' + esc(r) + '</option>';
    }).join('');
    var h = '<div class="nm-tools">' +
      '<input type="search" id="nmQ" autocomplete="off" placeholder="명칭 · 소재지 · 권역 · 지번 검색" value="' + esc(ST.q) + '">' +
      '<select id="nmReg" title="권역으로 거르기"><option value="">권역 전체</option>' + regOpts + '</select>' +
      '<select id="nmSort" title="정렬"><option value="land"' + (ST.sort === 'land' ? ' selected' : '') + '>대지 큰 순</option>' +
      '<option value="gfa"' + (ST.sort === 'gfa' ? ' selected' : '') + '>지상 연면적 큰 순</option>' +
      '<option value="kind"' + (ST.sort === 'kind' ? ' selected' : '') + '>구분 순</option>' +
      '<option value="name"' + (ST.sort === 'name' ? ' selected' : '') + '>명칭 순</option></select>' +
      '<span class="sp"></span>' +
      '<span class="nm-tgt">목표 연면적 <input type="number" id="nmTarget" step="1000" min="1000" value="' + ST.target + '" aria-label="목표 연면적(평)"> 평</span>' +
      '</div>';
    h += '<div class="nm-chips" role="tablist">';
    CHIPS.forEach(function (ch) {
      var cnt = all.filter(function (c) { return passFilter(c, ch.k); }).length;
      if (ch.k === 'rsq' && !anyRsq) return;
      h += '<button type="button" class="chip' + (ST.filter === ch.k ? ' on' : '') + '" data-nmchip="' + ch.k + '">' + esc(ch.n) + ' ' + cnt.toLocaleString('ko-KR') + '</button>';
    });
    h += '<button type="button" class="chip' + (ST.only ? ' on' : '') + '" data-nmact="only" title="대지·용도지역이 있어 매스가 계산되는 건만">매스 산출 가능만</button>';
    h += '<button type="button" class="chip" data-nmact="resetAll" title="모든 후보의 로컬 입력값을 지워 DB 기본값으로 되돌립니다">입력값 전체 초기화</button>';
    h += '</div>';
    h += '<div class="nm-count" id="nmCount">' + list.length.toLocaleString('ko-KR') + ' / ' + all.length.toLocaleString('ko-KR') + '건 · 목표 연면적 ' + cN(ST.target) + '평 기준 · 로컬 미리보기(이 브라우저에만 저장 · 서버 미저장)</div>';
    return h;
  }

  /* ── 12. HTML — 워크스페이스 ───────────────────────────────────────── */
  function headHTML(c) {
    var h = '<div class="nm-card nm-head">';
    h += '<div class="nm-head-top"><span class="nm-bdg lg" style="background:' + c.color + '">' + esc(c.badge) + '</span>' +
      '<h2>' + esc(c.name) + '</h2><span class="tag">' + esc(c.kind) + '</span><span class="sp"></span>' +
      (canMap(c) ? '<button type="button" class="btn sm line" data-gomap="' + esc(c.key) + '">🗺 지도에서 보기</button>' : '<span class="mini">' + (c.coord ? '지도 레이어 외 후보(확장 권역)' : '좌표 미확인') + '</span>') + '</div>';
    h += '<div class="nm-meta">' + esc(c.address || '소재지 미확인') + (c.region ? ' · ' + esc(c.region) : '') + '</div>';
    h += '<div class="nm-facts">';
    h += '<span class="nm-fact">대지 <b>' + (c.landPy ? cN(c.landPy) + '평 (' + cN(c.landPy * PY) + '㎡)' : '미확인') + '</b></span>';
    if (c.zoneText) h += '<span class="nm-fact">용도지역 <b>' + esc(String(c.zoneText).slice(0, 40)) + '</b></span>';
    if (c.stage || c.status) h += '<span class="nm-fact">단계 <b>' + esc(String(c.stage || c.status).slice(0, 36)) + '</b></span>';
    if (c.gfaPermitPy) h += '<span class="nm-fact">' + esc(c.permitLabel || '연면적') + ' <b>' + cN(c.gfaPermitPy) + '평</b></span>';
    if (c.src === 'vestas' && c.x && c.x.verdict) h += '<span class="nm-fact">3만평 판정 <b>' + esc(cleanText(c.x.verdict).slice(0, 60)) + '</b></span>';
    h += '</div></div>';
    return h;
  }

  function field(label, inner, hint) {
    return '<div class="nm-field"><label>' + label + '</label>' + inner + (hint ? '<span class="h">' + hint + '</span>' : '') + '</div>';
  }
  function numInput(f, key, val, extra) {
    return '<input type="number" inputmode="decimal" step="any" data-nm="' + f + '" data-k="' + esc(key) + '" value="' + esc(numIn(val)) + '" ' + (extra || '') + '>';
  }

  function massCard(c, ov, m) {
    var key = c.key;
    var h = '<section class="nm-card"><header><h3><span class="nm-n">①</span> 개략설계 — 매스 스터디</h3>' +
      '<span class="mini">캐마 개략 가설계(물류) 이식 — 대지 × 건폐율 = 건축면적 · 대지 × 용적률 = 지상 연면적 · 건축면적 × 0.92 × 지하층수 = 지하 연면적</span>' +
      '<button type="button" class="nm-reset" data-nmact="resetMass">매스 초기화</button></header>';

    h += '<div class="nm-in">';
    h += field('대지면적 (평)', '<div class="row">' + numInput('landPy', key, m.landPy, 'min="0" step="1"') + '<span class="u">평</span></div>', m.landPy ? cN(m.landM2) + '㎡' : '직접 입력');
    h += field('대지면적 (㎡)', '<div class="row">' + numInput('landM2', key, m.landM2, 'min="0" step="1"') + '<span class="u">㎡</span></div>', m.landPy ? cN(m.landPy) + '평' : '');
    var effZone = m.zoneKey || '';
    h += field('용도지역 프리셋', '<select data-nm="zone" data-k="' + esc(key) + '">' +
      '<option value=""' + (!effZone ? ' selected' : '') + '>미확인 — 프리셋 미적용</option>' +
      ZONES.map(function (z) { return '<option value="' + z.k + '"' + (effZone === z.k ? ' selected' : '') + '>' + esc(z.n) + ' · 건폐 ' + z.bcr + '% / 용적 ' + z.far + '%</option>'; }).join('') +
      '</select>', '법정 상한(국토계획법 시행령 §84·§85)');
    h += field('건폐율 (%)', '<div class="row">' + numInput('bcr', key, m.bcr, 'min="1" max="100" step="0.1"') + '<span class="u">%</span></div>', (m.zoneLegal ? '법정 ' + m.zoneLegal.bcr + '%' : '직접 입력'));
    h += field('용적률 (%)', '<div class="row">' + numInput('far', key, m.far, 'min="1" max="2500" step="1"') + '<span class="u">%</span></div>', (m.zoneLegal ? '법정 ' + m.zoneLegal.far + '%' : '직접 입력'));
    h += field('지상 층수', numInput('floors', key, (ov.floors !== undefined ? ov.floors : ''), 'min="1" max="30" step="1" placeholder="자동 ' + (m.floorsAuto || '—') + '"'), '비우면 용적률에서 자동 · 입력하면 층당 면적을 나눔');
    h += field('지하 층수', numInput('basement', key, m.basement, 'min="0" max="8" step="1"'), '지하 층당 건축면적 × 0.92 · 기본 1층(가정) — 지하층·지하 램프 포함');
    h += field('층고 (m)', numInput('fh', key, m.fh, 'min="4" max="16" step="0.5"'), (m.letTemp === '저온' ? '저온 기본 12m' : '상온 기본 10m') + ' · 가정');
    h += field('상온 / 저온', '<select data-nm="temp" data-k="' + esc(key) + '">' +
      ['상온', '저온', '복합'].map(function (t) { return '<option value="' + t + '"' + (m.temp === t ? ' selected' : '') + '>' + t + (t === '복합' ? ' (상온 기준)' : '') + '</option>'; }).join('') + '</select>', '임대료·공사비·층고 기준');
    h += field('전용률 (%)', '<div class="row">' + numInput('eff', key, m.eff, 'min="20" max="100" step="0.5"') + '<span class="u">%</span></div>', '물류센터 92% 기본(가정)');
    h += '</div>';

    h += '<div class="nm-basis">근거: ' + (m.basis ? esc(m.basis) + ' ' + gradeTag(m.grade) : '용도지역·건폐·용적 미확인 ' + gradeTag('미확인')) + '</div>';

    if (m.gates.length) {
      h += '<div class="case-gate">⛔ <b>매스 산출 불가</b> — ' + esc(m.gates.join(' · ')) + '</div>' +
        '<p class="case-note">대지면적과 용도지역(건폐율·용적률)이 입력되면 건축면적·지상·지하 연면적·층수·전용면적·물류 지표와 도식이 이 자리에 계산됩니다. 값이 없는 항목은 임의로 채우지 않습니다.</p></section>';
      return h;
    }

    /* KPI */
    var lg = m.logi || {};
    h += '<div class="nm-kpis">';
    function kpi(k, v, s, cls) { h += '<div class="nm-kpi' + (cls ? ' ' + cls : '') + '"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="s">' + (s || '') + '</span></div>'; }
    kpi('건축면적', cN(m.buildPy) + '<small>평</small>', cN(m.buildM2) + '㎡ · 건폐 ' + cD1(m.bcrUsed) + '%', 'strong');
    kpi('지상 연면적', cN(m.gfaPy) + '<small>평</small>', cN(m.aboveM2) + '㎡ · 용적 ' + cD1(m.farUsed) + '%', 'strong');
    kpi('지하 연면적', cN(m.basementPy) + '<small>평</small>', '지하 ' + m.basement + '층 · 층당 ' + cN(m.basePy) + '평');
    kpi('총 연면적', cN(m.totalPy) + '<small>평</small>', cN(m.totalM2) + '㎡ (지상+지하) · 사업수지 공사비 기준');
    kpi('전용(임대)면적', cN(m.effPy) + '<small>평</small>', '전용률 ' + cD1(m.eff) + '% · ' + cN(m.effM2) + '㎡');
    kpi('지상 층수', m.floors + '<small>층</small>', '높이 약 ' + cN(m.heightM) + 'm (층고 ' + cD1(m.fh) + 'm' + (m.floorsSpecified ? ' · 직접 지정' : ' · 자동') + ')');
    kpi('도크', cN(lg.docks) + '<small>개</small>', '둘레 ' + cN(lg.docksByPerim) + ' · 물동량 ' + cN(lg.docksByFlow) + (lg.perimLimited ? ' — 둘레 제약' : '') + ' · 일 ' + cN(lg.trucksPerDay) + '대');
    var rpK = lg.rampPlan;
    var kpiRampSub = '';
    if (!lg.rampNeeded) kpiRampSub = '지상 1층 단층 창고';
    else {
      kpiRampSub = esc(lg.rampType) + ' · 경사 1:' + Math.round(100 / lg.slopePct);
      if (lg.rampAreaPy > 0) kpiRampSub += ' · 램프 경사면적 ' + cN(lg.rampAreaPy) + '평';
      if (rpK && rpK.above && rpK.above.feasible) kpiRampSub += ' · 폭 ' + cD1(rpK.width) + 'm' + (rpK.above.type.indexOf('switch') >= 0 ? '×2차선(' + cD1(rpK.swW) + 'm)' : '') + ' · 착지 ' + cN(rpK.landL) + 'm' + (rpK.warnings && rpK.warnings.length ? ' · ' + esc(rpK.warnings[0]) : '');
      if (rpK && rpK.basement && rpK.basement.feasible) kpiRampSub += ' · 지하 램프 ' + cN(rpK.basement.runLen) + 'm(1:' + rpK.basement.ratio + ') · 표고 미확인·평지 가정(개략 도식, 3D에서 DEM 반영)';
      else if (rpK) kpiRampSub += ' · 표고 미확인·평지 가정(개략 도식, 3D에서 DEM 반영)';
    }
    kpi('차량 램프', !lg.rampNeeded ? '불필요' : (lg.rampFeasible ? (cN(lg.rampLen) + '<small>m</small>') : '배치 불가'), kpiRampSub);
    kpi('접안장(에이프런)', cN(lg.apronPy) + '<small>평</small>', '도크 × 3.8m × 32m');
    kpi('법정 주차(창고)', cN(m.parkSlots) + '<small>대</small>', '400㎡당 1대(주차장법 시행령 별표1)');
    if (c.existingPy > 0) kpi('기존 연면적', cN(c.existingPy) + '<small>평</small>', '증축 여지 ' + cN(m.expand) + '평');
    h += '</div>';

    /* 경고 */
    if (m.footprintOver) h += '<div class="case-warn">층수 직접 지정(' + m.floors + '층)으로 층당 바닥면적이 건축면적(건폐율 한도 ' + cN(m.buildPy) + '평)을 넘습니다 — 층수를 늘리거나 층수 입력을 비우세요.</div>';
    if (m.overFar) h += '<div class="case-warn">입력 용적률 ' + cD1(m.farUsed) + '%가 ' + m.overFar.n + ' 법정 상한(' + cD1(m.overFar.far) + '%)을 넘습니다 — 완화 근거(조례·지구단위계획·심의)를 확인해야 합니다.</div>';
    if (m.overBcr) h += '<div class="case-warn">입력 건폐율 ' + cD1(m.bcrUsed) + '%가 ' + m.overBcr.n + ' 법정 상한(' + m.overBcr.bcr + '%)을 넘습니다.</div>';
    if (lg.rampNeeded && lg.rampPlan && !lg.rampFeasible) {
      var rWarn = [];
      if (lg.rampPlan.above && !lg.rampPlan.above.feasible) rWarn.push('지상: ' + lg.rampPlan.above.reason);
      if (lg.rampPlan.basement && !lg.rampPlan.basement.feasible) rWarn.push('지하: ' + lg.rampPlan.basement.reason);
      h += '<div class="case-warn">차량 램프 배치 불가 — 램프 길이를 줄여 경사를 키우지 않았습니다. ' + esc(rWarn.join(' / ')) + '</div>';
    }

    /* 목표 대비 */
    if (!(c.x && c.x.judge)) {
      h += '<div class="nm-goal">목표 대비 <b>' + cD1(m.achv) + '%</b> · ' + (m.short >= 0 ? '<span class="ok">충족 +' + cN(m.short) + '평</span>' : '<span class="bad">미달 ' + cN(Math.abs(m.short)) + '평</span>') +
        ' · 목표 ' + cN(m.target) + '평에 필요한 대지 ' + cN(m.needLand) + '평' + (m.needLand > m.landPy ? ' (보유보다 ' + cN(m.needLand - m.landPy) + '평 부족)' : ' (보유 대지로 충족)') + '</div>';
    }

    /* 도식 */
    h += '<div class="nm-diag">';
    h += '<div class="nm-diag-box"><div class="nm-diag-h">단면 · 층별 배분 <span class="mini">지상 ' + m.floors + '층 · 지하 ' + m.basement + '층 · 높이 ' + cN(m.heightM) + 'm</span></div>' + sectionSVG(m) + '<div class="nm-diag-n">' + esc(massDiagNote(m)) + '</div></div>';
    h += '<div class="nm-diag-box"><div class="nm-diag-h">배치(평면) — 도크·접안장·램프 <span class="mini">창고 ' + cN(m.footprintPy) + '평 · ' + cD1(m.bW) + '×' + cD1(m.bD) + 'm</span></div>' + planSVG(m) + '<div class="nm-diag-n">대지 ' + cD1(m.siteW) + '×' + cD1(m.siteD) + 'm (' + cN(m.siteM2) + '㎡) · 건축면적 ' + cN(m.footprintM2) + '㎡. 도크·접안장·램프는 경사 1:10·폭·착지 접합을 검증한 개략 배치(3D와 동일 위치·길이)이며 실시설계 배치도가 아닙니다. 지형 표고(DEM)는 3D에서 진입부 높이차로 반영됩니다.</div></div>';
    h += '</div>';
    h += '<p class="case-note">물류 지표는 캐마 mass_study.js 기본 상수(유효고 ' + cD1(lg.clearH) + 'm·바닥하중 2.0t/㎡·램프 1:10·도크 3.8m·접안장 32m)를 적용한 개략치입니다. ' + DISCLAIM + '</p>';
    h += '</section>';
    return h;
  }

  function caseCard(c, ov, m, cs) {
    var key = c.key;
    var h = '<section class="nm-card"><header><h3><span class="nm-n">②</span> 사업수지</h3>' +
      '<span class="mini">캐마 devcase.js 구조 이식 — 사업비 → 안정화 NOI → YoC → Exit Cap → 개발이익·마진 → IRR → 역산 매입가 (억원)</span>' +
      '<button type="button" class="nm-reset" data-nmact="resetCase">수지 초기화</button></header>';

    if (cs.gates.length) {
      h += '<div class="case-gate">⛔ <b>사업수지 산출 불가</b><br><span>' + esc(cs.gates.join(' · ')) + '</span></div>' +
        '<p class="case-note">입력이 없는 항목은 값을 만들지 않습니다. 위 사유가 해소되면(예: 대지·용도지역·임대료) 같은 자리에서 계산됩니다.</p></section>';
      return h;
    }
    var inp = cs.inp, r = cs.r, sv = cs.sv;

    /* 입력·가정 조정줄 */
    h += '<div class="nm-in nm-in-case">';
    h += field('토지비 (억원)', numInput('land', key, inp.land, 'step="10" min="0"'), esc(inp.landLabel || '').slice(0, 44) + ' ' + gradeTag(inp.landGrade));
    h += field('공사비 단가 (만원/평)', numInput('build', key, inp.buildUnit, 'step="5" min="0"'), (inp.built ? '기보유 자산 — 신축 공사비 없음' : esc(inp.buildSrc).slice(0, 54) + ' ' + gradeTag(inp.buildGrade)));
    h += field('평당 월 임대료 (원)', numInput('rent', key, inp.rent, 'step="500" min="0"'), esc(rentBasis(inp.rentRef)).slice(0, 64) + ' ' + (ov.rent !== undefined ? gradeTag('직접입력') : gradeTag('실측(집계)')));
    h += field('공실률 (%)', numInput('vac', key, inp.vacPct, 'step="0.1" min="0" max="100"'), 'Rsquare 물류 DB 25.4Q · ' + esc(inp.vacMeta ? inp.vacMeta.label : '—') + ' ' + (ov.vac !== undefined ? gradeTag('직접입력') : gradeTag('확정(원본)')));
    h += field('Exit Cap (%)', numInput('cap', key, inp.capPct, 'step="0.01" min="0"'), 'Rsquare 물류 DB 25.4Q · ' + esc(inp.capMeta ? inp.capMeta.label : '—') + ' ' + (ov.cap !== undefined ? gradeTag('직접입력') : gradeTag('확정(원본)')));
    h += field('운영비율 (%)', numInput('opex', key, inp.opexPct, 'step="0.5" min="0" max="60"'), '출처 없음 — 사내 기본값(실사 필요) ' + (ov.opex !== undefined ? gradeTag('직접입력') : gradeTag('미확인')));
    h += field('LTV (%)', numInput('ltv', key, inp.ltv, 'step="1" min="0" max="90"'), '조달 가정 — 직접 확인 필요 ' + (ov.ltv !== undefined ? gradeTag('직접입력') : gradeTag('미확인')));
    h += field('금리 (%)', numInput('rate', key, inp.finRate, 'step="0.1" min="0"'), '개발기 이자 자본화(가정) ' + (ov.rate !== undefined ? gradeTag('직접입력') : gradeTag('미확인')));
    h += '</div>';

    /* 공사비 프리셋 · 목표 수익률 */
    h += '<div class="nm-chips nm-chips-sm"><span class="nm-lbl">공사비 단가</span>';
    COST_PRESETS.forEach(function (p) {
      h += '<button type="button" class="chip' + (Math.abs(inp.buildUnit - p.v) < 0.01 ? ' on' : '') + '" data-nmact="build" data-v="' + p.v + '" title="' + esc(p.src) + '">' + esc(p.n) + '</button>';
    });
    h += '<span class="nm-lbl" style="margin-left:8px">목표 수익률</span>';
    PROFILES.forEach(function (p) {
      h += '<button type="button" class="chip' + (Math.abs(ST.tgt - p.irr) < 1e-6 ? ' on' : '') + '" data-nmact="tgt" data-v="' + p.irr + '" title="' + esc(p.k) + '">' + esc(p.k) + ' ' + p.irr + '%</button>';
    });
    h += '</div>';

    /* KPI */
    h += '<div class="case-kpis">';
    function kp(k, v, s, cls) { h += '<div class="case-kpi ' + (cls || '') + '"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="s">' + (s || '') + '</span></div>'; }
    kp('총사업비', cN(r.cost) + '억', '토지 ' + cN(r.land) + ' + 공사비 ' + cN(r.build) + ' + 부대·PF ' + cN(r.acq + r.design + r.reserve + r.pfInt), 'strong');
    kp('안정화 NOI', cN(r.noi) + '억', '임대면적 ' + cN(r.leasable) + '평 × ' + cN(inp.rent) + '원/월 × 12', '');
    kp('YoC (개발수익률)', cD1(r.yoc) + '%', '안정화 NOI ÷ 총사업비' + (isFinite(r.spread) ? ' · Exit Cap 대비 ' + (r.spread >= 0 ? '+' : '') + cD1(r.spread) + '%p' : ''), isFinite(r.spread) ? (r.spread >= 0 ? 'good' : 'bad') : '');
    kp('Exit Cap 매각가', cN(r.exitVal) + '억', 'Exit Cap ' + cD2(inp.capPct) + '% · 매각비용 ' + cD1(inp.exitCostPct) + '%', '');
    kp('개발이익', cN(r.profit) + '억', '매각 순수령 + 운영 NOI − 총사업비(PF 금융비 포함)', r.profit > 0 ? 'good' : 'bad');
    kp('개발 마진', cD1(r.margin) + '%', '개발이익 ÷ 총사업비', r.margin > 0 ? 'good' : 'bad');
    kp('사업 IRR', isFinite(r.irr) ? cD1(r.irr) + '%' : '—', '무차입 · PF 금융비 제외 · 목표 ' + cD1(inp.target) + '%', isFinite(r.irr) ? (r.irr >= inp.target ? 'good' : 'bad') : '');
    kp('레버리지 IRR', isFinite(r.eqIrr) ? cD1(r.eqIrr) + '%' : '—', 'LTV ' + cN(inp.ltv) + '% · 금리 ' + cD1(inp.finRate) + '% · 원금만기', '');
    kp('역산 최대 매입가', isFinite(sv.v) ? cN(sv.v) + '억' : '계산 불가',
      isFinite(sv.v) ? ((inp.site > 0 ? '평당 ' + cN(sv.v * 1e4 / inp.site) + '만원 · ' : '') + '목표 ' + cD1(inp.target) + '%') : (sv.why || ''), 'strong');
    h += '</div>';

    if (!(inp.land > 0)) h += '<div class="case-warn">토지비 미확인 — 아래 총사업비·YoC·개발이익·마진은 <b>토지비 0 기준</b>입니다. 토지비를 입력하면 다시 계산됩니다.</div>';
    h += '<p class="case-note">기준 매입가 <b>' + cN(inp.land) + '억</b> — ' + esc(inp.landLabel) + ' ' + gradeTag(inp.landGrade) + (inp.landSrc ? ' · ' + esc(inp.landSrc) : '') +
      ' · 지상 ' + cN(inp.gfaPy) + '평' + (inp.basPy ? ' + 지하 ' + cN(inp.basPy) + '평' : '') + ' = 총 ' + cN(inp.totalPy) + '평' + (inp.built ? '(기보유 자산 — 기존 연면적 기준, 신축 공사비 없음)' : '(대지 × 용적률 산출)') +
      ' · ' + inp.letTemp + (inp.temp === '복합' ? '(복합 — 상온 기준)' : '') + ' · PF 금융비용 ' + cN(r.pfInt) + '억 포함(총사업비 기준) · 사업 IRR은 무차입(금융비 제외)</p>';
    if (isFinite(sv.v) && inp.landAuto > 0) {
      h += '<div class="nm-chips nm-chips-sm"><span class="nm-lbl">역산 최대 매입가</span><button type="button" class="chip" data-nmact="useland" data-v="' + Math.round(sv.v) + '">역산값 ' + cN(sv.v) + '억을 토지비로 적용</button></div>';
    }

    /* ① 사업비 구성 */
    h += '<div class="case-sub">① 사업비 구성 <span>(억원)</span></div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>항목</th><th>금액</th><th>평당</th><th>비중</th><th>출처·등급</th></tr></thead><tbody>';
    var rows = [
      [inp.built ? '자산 매입가(기존)' : '토지 매입가', r.land, inp.site > 0 ? r.land * 1e4 / inp.site : NaN, inp.landLabel + (inp.landSrc ? ' — ' + inp.landSrc : ''), inp.landGrade],
      ['취득 부대비용 ' + cD1(inp.acqPct) + '%', r.acq, inp.site > 0 ? r.acq * 1e4 / inp.site : NaN, '취득세 4.0 + 지방교육세 0.4(지방세법 §11) + 등기·법무 0.2(가정)', '확정(법령)·일부 가정'],
      [inp.built ? '공사비 — 기보유 자산(신축 없음)' : '공사비 ' + cN(inp.buildUnit) + '만원/평 × ' + cN(inp.totalPy) + '평(지하 포함)', r.build, inp.totalPy > 0 ? r.build * 1e4 / inp.totalPy : NaN, inp.buildSrc, inp.buildGrade],
      ['설계·감리·인허가 ' + cD1(inp.designPct) + '%', r.design, inp.totalPy > 0 ? r.design * 1e4 / inp.totalPy : NaN, '출처 없음 — 공사비 대비 통상 5~8% 범위', '미확인'],
      ['예비비 ' + cD1(inp.reservePct) + '%', r.reserve, inp.totalPy > 0 ? r.reserve * 1e4 / inp.totalPy : NaN, '출처 없음 — 공사비 대비 통상 3~10% 범위', '미확인'],
      ['PF 금융비용 (개발기 이자) ' + cD1(inp.finRate) + '% × ' + r.Td + '년', r.pfInt, inp.totalPy > 0 ? r.pfInt * 1e4 / inp.totalPy : NaN, 'LTV ' + cN(inp.ltv) + '% · 대출 ' + cN(r.debt) + '억 · 개발기 이자 자본화(가정)', '추정(가정)']
    ];
    rows.forEach(function (row) {
      h += '<tr><th>' + esc(row[0]) + '</th><td class="num">' + cN(row[1]) + '</td><td>' + cN(row[2]) + '</td><td>' + cD1(r.cost > 0 ? row[1] / r.cost * 100 : NaN) + '%</td><td class="src">' + esc(String(row[3]).slice(0, 90)) + ' ' + gradeTag(row[4]) + '</td></tr>';
    });
    h += '<tr class="sum"><th>총사업비 (PF 금융비 포함)</th><td class="num">' + cN(r.cost) + '</td><td>' + cN(r.costPerPy) + '</td><td>100%</td><td class="src">토지 + 취득 + 공사비 + 설계 + 예비 + PF 금융비용</td></tr>';
    h += '<tr><th>자기자본 / 대출</th><td>' + cN(r.equity) + ' / ' + cN(r.debt) + '</td><td>—</td><td>—</td><td class="src">CoC ' + cD1(r.coc) + '% · DSCR ' + cD2(r.dscr) + ' (LTV ' + cN(inp.ltv) + '%)</td></tr>';
    h += '</tbody></table></div>';

    /* ② 수입·NOI */
    h += '<div class="case-sub">② 안정화 수입 · NOI <span>(억원/년)</span></div><div class="case-scroll"><table class="case-tbl"><tbody>';
    h += '<tr><th>임대면적 ' + cN(r.leasable) + '평(지상 ' + cN(inp.gfaPy) + '평 × 전용률 ' + cD1(inp.effPct) + '%) × 평당 ' + cN(inp.rent) + '원/월 × 12</th><td class="num">' + cN(r.gross) + '</td><td class="src">' + esc(rentBasis(inp.rentRef)) + ' ' + (ov.rent !== undefined ? gradeTag('직접입력') : gradeTag('실측(집계)')) + '</td></tr>';
    h += '<tr><th>공실 ' + cD1(inp.vacPct) + '% 차감</th><td class="num">−' + cN(r.gross - r.egi) + '</td><td class="src">Rsquare 물류 DB 25.4Q · ' + esc(inp.vacMeta ? inp.vacMeta.label : '') + ' ' + (ov.vac !== undefined ? gradeTag('직접입력') : gradeTag('확정(원본)')) + '</td></tr>';
    h += '<tr><th>운영비 ' + cD1(inp.opexPct) + '% (관리·유지·보험·제세)</th><td class="num">−' + cN(r.opex) + '</td><td class="src">출처 없음 — 사내 물류 기본값(실사 필요) ' + (ov.opex !== undefined ? gradeTag('직접입력') : gradeTag('미확인')) + '</td></tr>';
    h += '<tr class="sum"><th>안정화 NOI</th><td class="num">' + cN(r.noi) + '</td><td class="src">보유 ' + r.H + '년 · NOI 상승 ' + cD1(inp.growthPct) + '%/년 · 안정화 ' + inp.stabMonths + '개월(1년차 50% 반영)</td></tr>';
    h += '<tr><th>YoC (안정화 NOI ÷ 총사업비)</th><td class="num">' + cD1(r.yoc) + '%</td><td class="src">개발수익률 · 총사업비(PF 금융비 포함) 기준 · Exit Cap 대비 ' + (isFinite(r.spread) ? (r.spread >= 0 ? '+' : '') + cD1(r.spread) + '%p' : '—') + '</td></tr>';
    h += '<tr><th>Exit Cap ' + cD2(inp.capPct) + '% 매각가</th><td class="num">' + cN(r.exitVal) + '</td><td class="src">보유 ' + r.H + '년차 NOI × (1+g) ÷ Exit Cap · 매각비용 ' + cD1(inp.exitCostPct) + '%</td></tr>';
    h += '<tr><th>매각 순수령</th><td class="num">' + cN(r.netSale) + '</td><td class="src">매각가 × (1 − ' + cD1(inp.exitCostPct) + '%)</td></tr>';
    h += '<tr class="sum"><th>개발이익</th><td class="num">' + cN(r.profit) + '</td><td class="src">매각 순수령 + 운영기간 NOI − 총사업비(PF 금융비 포함) · 개발 마진 ' + cD1(r.margin) + '%</td></tr>';
    h += '</tbody></table></div>';

    /* ③ 연도별 현금흐름 */
    h += '<div class="case-sub">③ 연도별 현금흐름 <span>(억원 · 무차입 · PF 금융비 제외 — 사업 IRR 기준)</span></div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>연차</th><th>현금흐름</th><th>누적</th><th>구분</th></tr></thead><tbody>';
    var cum = 0;
    r.cf.forEach(function (v, i) {
      cum += v;
      var stage = i === 0 ? '토지' : (i <= r.Td ? '공사' : (i === r.Td + r.H ? '준공·매각' : '운영'));
      var fv = Math.abs(v) < 0.05 ? 0 : v, fc = Math.abs(cum) < 0.05 ? 0 : cum;
      h += '<tr><th>' + i + '년차</th><td class="num ' + (fv < 0 ? 'neg' : 'pos') + '">' + (fv > 0 ? '+' : '') + cD1(fv) + '</td><td>' + (fc > 0 ? '+' : '') + cD1(fc) + '</td><td>' + stage + '</td></tr>';
    });
    h += '</tbody></table></div>';

    /* ④ 매입가 민감도 */
    h += '<div class="case-sub">④ 매입가 조정 → IRR · 개발이익 변화 <span>(기준 매입가 ±30%, 7구간)</span></div>';
    var base = inp.land || 0;
    if (!(base > 0)) {
      h += '<div class="case-gate sm">기준 매입가가 없어(토지비 미확인·0) 민감도를 표시하지 않습니다 — 토지비를 입력하면 ±30% 7구간 표가 계산됩니다.</div>';
    } else {
      h += '<div class="case-scroll"><table class="case-tbl"><thead><tr><th>매입가</th><th>평당</th><th>총사업비</th><th>사업 IRR</th><th>개발이익</th><th>개발 마진</th><th>목표 대비</th></tr></thead><tbody>';
      [-30, -20, -10, 0, 10, 20, 30].forEach(function (p) {
        var L = Math.max(0, base * (1 + p / 100));
        var mm = runCase(inp, L);
        var dlt = isFinite(mm.irr) ? mm.irr - inp.target : NaN;
        h += '<tr class="' + (p === 0 ? 'me' : '') + '"><th>' + (p > 0 ? '+' : '') + p + '% · ' + cN(L) + '억</th><td>' + cN(inp.site > 0 ? L * 1e4 / inp.site : NaN) + '</td><td>' + cN(mm.cost) + '</td><td class="num ' + (isFinite(mm.irr) ? (mm.irr >= inp.target ? 'pos' : 'neg') : '') + '">' + (isFinite(mm.irr) ? cD1(mm.irr) + '%' : '—') + '</td><td>' + cN(mm.profit) + '</td><td>' + cD1(mm.margin) + '%</td><td>' + (isFinite(dlt) ? (dlt > 0 ? '+' : '') + cD1(dlt) + '%p' : '—') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '<p class="case-note">목표 ' + cD1(inp.target) + '%를 넘는 매입가 구간이 지불 가능한 상한입니다. 역산 최대 매입가 ' + (isFinite(sv.v) ? cN(sv.v) + '억' : '계산 불가' + (sv.why ? ' — ' + esc(sv.why) : '')) + '.</p>';

    /* ⑤ 가정치 · 출처 · 등급 */
    var unk = 0, as = [];
    var mm = (inp.m && inp.m.gates) ? inp.m : m;
    as.push(['대지면적', cN(inp.site) + '평 (' + cN(inp.site * PY) + '㎡)', c.src === 'vestas' ? '후보 데이터(nbl_vestas)' : (c.src === 'props' ? '물류 물건 DB(토지이음 필지)' : 'DB 규모 표기'), (c.x && (c.x.asof || c.x.updated)) || '2026-12-31', c.src === 'vestas' ? '확인(후보 데이터)' : (c.src === 'props' ? '확인(물류 물건 DB)' : (c.src === 'dev' ? '확인(건축HUB·DB)' : '확인(DB 규모 표기)'))]);
    as.push(['용도지역 / 건폐·용적', esc(c.zoneText && !/미확인/.test(c.zoneText) ? String(c.zoneText).slice(0, 50) : '미확인') + ' / 건폐 ' + cD1(mm.bcrUsed) + '% · 용적 ' + cD1(mm.farUsed) + '%', mm.basis || (c.zoneGrade || '후보 데이터'), '2026', mm.grade || '미확인']);
    if (!mm.gates.length && !mm.builtOnly) {
      as.push(['건축면적 · 지상 층수', cN(mm.footprintPy) + '평 · ' + mm.floors + '층', '대지 × 건폐율 · 지상 연면적 ÷ 층수', '산출', '실측(산출)']);
      as.push(['지상 / 지하 / 총 연면적', cN(mm.gfaPy) + ' / ' + cN(mm.basementPy) + ' / ' + cN(mm.totalPy) + '평', '지하 ' + mm.basement + '층 × 건축면적 × 0.92 — 공사비는 총 연면적 기준', '산출', '실측(산출)']);
    }
    if (mm.builtOnly) as.push(['기존 연면적', cN(mm.gfaPy) + '평', '물류 물건 DB 기존 연면적 기준(공사비 없음 — 용도지역 미확인으로 신축 매스 미산출)', (c.x && c.x.updated) || '', '확인(물류 물건 DB)']);
    as.push(['전용률 / 전용면적', cD1(inp.effPct) + '% · ' + cN(r.leasable) + '평', '물류센터 전용률 92%(캐마 mass_study.js 기본값)', '2026', '추정(가정)']);
    as.push(['평당 월 임대료', cN(inp.rent) + '원', rentBasis(inp.rentRef) + (ov.rent !== undefined ? ' — 직접 입력' : ''), inp.rentRef && inp.rentRef.row ? (inp.rentRef.row.asof || '') : '', ov.rent !== undefined ? '직접입력' : '실측(집계)']);
    as.push(['공실률', cD1(inp.vacPct) + '%', 'Rsquare 물류 DB 25.4Q · ' + (inp.vacMeta ? inp.vacMeta.label : '') + ' 전국 대형센터' + (ov.vac !== undefined ? ' — 직접 입력' : ''), inp.vacMeta && inp.vacMeta.meta ? (inp.vacMeta.meta.asOf || '') : '', ov.vac !== undefined ? '직접입력' : '확정(원본)']);
    as.push(['Exit Cap', cD2(inp.capPct) + '%', 'Rsquare 물류 DB 25.4Q · ' + (inp.capMeta ? inp.capMeta.label : '') + (ov.cap !== undefined ? ' — 직접 입력' : ''), inp.capMeta && inp.capMeta.meta ? (inp.capMeta.meta.asOf || '') : '', ov.cap !== undefined ? '직접입력' : '확정(원본)']);
    as.push(['평당 공사비', cN(inp.buildUnit) + '만원', inp.built ? '기보유 자산 — 신축 공사비 없음' : inp.buildSrc, '2024~2026', inp.built ? '해당 없음' : (ov.build !== undefined ? '직접입력' : inp.buildGrade)]);
    as.push(['취득 부대비용', cD1(inp.acqPct) + '%', '취득세 4.0 + 지방교육세 0.4(지방세법 §11) + 등기·법무 0.2(가정) — 물류 4.6%', '2026', '확정(법령)·일부 가정']);
    as.push(['설계·감리·인허가 / 예비비', cD1(inp.designPct) + '% / ' + cD1(inp.reservePct) + '%', '출처 없음 — 공사비 대비 통상 범위(캐마 devcase.js 기본값)', '', '미확인']);
    as.push(['운영비율', cD1(inp.opexPct) + '%', '출처 없음 — 사내 물류 사업수지 기본값', '', ov.opex !== undefined ? '직접입력' : '미확인']);
    as.push(['보유·개발기간 / NOI 상승 / 안정화', r.H + '년 / ' + r.Td + '년 / ' + cD1(inp.growthPct) + '% / ' + inp.stabMonths + '개월', '출처 없음 — 사내 사업수지 기본값', '', '미확인']);
    as.push(['조달 (LTV / 금리 / 개발기)', cN(inp.ltv) + '% / ' + cD1(inp.finRate) + '% / ' + r.Td + '년', '출처 없음 — 조달 조건 입력 필요(총사업비 PF 금융비·레버리지 IRR에 반영)', '', '미확인']);
    as.push(['목표 수익률', cD1(inp.target) + '%', '사내 기준(코어 앤 코어플러스 10.0 · 밸류애드 12.0 · 오퍼튜닉 18.0) — 캐마 devcase.js PROFILES', '2026-12-28', '확정(사내 기준)']);
    h += '<div class="case-sub">⑤ 가정치 · 출처 · 등급</div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>항목</th><th>값</th><th>출처</th><th>기준시점</th><th>등급</th></tr></thead><tbody>';
    as.forEach(function (row) {
      if (/미확인/.test(String(row[4]))) unk++;
      h += '<tr><th>' + esc(row[0]) + '</th><td>' + esc(row[1]) + '</td><td class="src">' + esc(row[2]) + '</td><td>' + esc(row[3]) + '</td><td>' + gradeTag(row[4]) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="case-note">확정 = 공부·공시·법령·원본 데이터 / 실측 = 집계·산출 / 추정 = 근거 있는 가정 / 미확인 = 출처 없음(직접 확인 필요). 가정치 ' + unk + '건이 미확인입니다. 초기 사업성 검토용 계산이며 인허가·실시설계·견적 확정 전 값입니다. PF 금융비용·YoC·개발이익은 이 화면의 시뮬레이션 가정으로 산출합니다. 여기서 바꾼 값은 이 브라우저에만 임시 저장(로컬 미리보기)되며 서버·다른 팀원에게 저장되지 않습니다.</p>';
    h += '</section>';
    return h;
  }

  function farCard(c, ov, m) {
    var h = '<section class="nm-card"><header><h3><span class="nm-n">③</span> 용적률 비교 · 시뮬레이션</h3>' +
      '<span class="mini">현재 입력 vs 법정 허용 vs 상한(인센티브 가정) vs 확인된 연면적 — 가정·추정은 모두 "시뮬레이션 가정/추정"으로 표기</span>' +
      '<label class="nm-inc">완화 가정 <input type="number" step="5" min="0" max="100" data-nm="inc" data-k="_g" value="' + ST.inc + '"> %p</label></header>';
    if (m.gates && m.gates.length) {
      h += '<div class="case-gate sm">대지면적·용도지역(건폐·용적)이 입력되면 비교표가 표시됩니다 — ' + esc(m.gates.join(' · ')) + '</div></section>';
      return h;
    }
    var rows = farRows(c, ov, m);
    h += '<div class="case-scroll"><table class="case-tbl nm-fartbl"><thead><tr><th>구분</th><th>건폐율</th><th>용적률</th><th>건축면적(평)</th><th>지상 연면적(평)</th><th>층수</th><th>근거 · 등급</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr class="' + (r.cur ? 'me' : '') + '"><th>' + esc(r.k) + '</th>' +
        '<td class="num">' + (r.bcr != null ? cD1(r.bcr) + '%' : '—') + '</td>' +
        '<td class="num">' + (r.far != null ? cD1(r.far) + '%' : '—') + '</td>' +
        '<td class="num">' + (r.buildPy != null ? cN(r.buildPy) : '—') + '</td>' +
        '<td class="num">' + (r.gfaPy != null ? cN(r.gfaPy) : '—') + '</td>' +
        '<td class="num">' + (r.floors != null ? r.floors + '층' : '—') + '</td>' +
        '<td class="src">' + esc(r.note) + ' ' + gradeTag(r.grade) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    var leg = m.zoneLegal || zoneOfKey(c.zoneKey);
    if (leg) {
      var ratio = m.farUsed / leg.far * 100;
      h += '<p class="case-note">현재 입력 용적률 ' + cD1(m.farUsed) + '%는 법정 상한(' + esc(leg.n) + ' ' + leg.far + '%)의 ' + cD1(ratio) + '%입니다. ' +
        (m.farUsed > leg.far ? '<b class="nm-bad">법정 상한 초과</b> — 완화 근거 확인 필요.' : '법정 상한 이내.') +
        ' 법정 상한은 국토계획법 시행령 §84·§85이며 실제 허용 용적률은 시·군 조례·지구단위계획·건축심의로 더 낮을 수 있습니다. 상한(인센티브 가정) 줄은 시나리오용 추정으로 확정 사실이 아닙니다.</p>';
    } else {
      h += '<p class="case-note">용도지역 프리셋이 없어 법정 허용·상한 비교는 표시하지 않습니다. 용도지역을 고르면 법정 상한과 인센티브 가정 비교가 표시됩니다.</p>';
    }
    h += '</section>';
    return h;
  }

  function infoCard(c) {
    var x = c.x || {};
    var h = '<section class="nm-card"><header><h3><span class="nm-n">④</span> 확인 정보 <span class="mini">DB·공개 자료 그대로 — 미확인은 미확인으로 둡니다</span></h3></header>';
    h += '<div class="nm-kv">';
    function rw(k, v) { if (v !== undefined && v !== null && String(v).trim() !== '') h += '<div class="nm-kv-row"><span>' + k + '</span><b>' + esc(cleanText(v).slice(0, 220)) + '</b></div>'; }
    rw('구분', c.kind + (c.subKind ? ' · ' + c.subKind : ''));
    rw('소재지', c.address);
    rw('대지면적', c.landPy ? cN(c.landPy) + '평 (' + cN(c.landPy * PY) + '㎡)' : '미확인');
    if (c.gfaPermitPy) rw(c.permitLabel || '연면적', cN(c.gfaPermitPy) + '평');
    if (c.scale) rw('규모 표기', c.scale);
    rw('용도지역', (c.zoneText || '미확인') + (c.zoneGrade ? ' · ' + c.zoneGrade : ''));
    if (c.zoneSrc) rw('용도지역 출처', c.zoneSrc);
    if (c.use) rw('용도', c.use);
    if (c.stage) rw('인허가 단계', c.stage);
    if (c.permit) rw('허가일', c.permit);
    if (c.status) rw('상태', c.status);
    if (x.zone && typeof x.zone === 'object' && (x.zone.reg || []).length) rw('지구·규제', (x.zone.reg || []).join(' · '));
    if (c.src === 'props') {
      if (x.zone_jigu) rw('지구단위·계획', x.zone_jigu);
      if (x.zone_far_legal) rw('법정 용적률 표기', x.zone_far_legal);
      if (x.zone_jimok) rw('지목', x.zone_jimok);
      if (x.zone_asof) rw('용도지역 확인일', x.zone_asof);
    }
    if (c.amc) rw('시행·자산관리', c.amc);
    if (c.owner && !/미확인/.test(c.owner)) rw('소유·매도 주체', c.owner);
    if (c.src === 'vestas') {
      var d = x.deal || {};
      if (d.sale_short) rw('매각 상태', d.sale_short);
      if (d.sale) rw('매각 상세', d.sale);
      if (x.seller_stance) rw('매도 의사', x.seller_stance);
      if (x.verdict) rw('3만평 판정', x.verdict);
      if (x.mass_study && x.mass_study.note) rw('매스 메모', x.mass_study.note);
      if (x.grade) rw('등급', x.grade);
    }
    if (c.priceStr) rw('가격 표기', c.priceStr);
    rw('기준일', x.asof || x.updated || '');
    if (x.source) rw('출처', x.source);
    h += '</div>';

    /* 가격 목록 · 거래 이력 (후보 데이터에 있을 때) */
    var now = priceList(c);
    var deals = (x.deals || []);
    if (now.length) {
      h += '<div class="case-sub">가격 · 감정 · 입찰가 <span>성격이 다른 값을 합치지 않았습니다</span></div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>구분</th><th>값</th><th>평당</th><th>기준일</th><th>출처·등급</th></tr></thead><tbody>';
      now.forEach(function (p) {
        h += '<tr><th>' + esc(p.kind) + '</th><td class="num">' + esc(p.text) + '</td><td>' + esc(p.per_py || '—') + '</td><td>' + esc(p.asof || '') + '</td><td class="src">' + esc(p.src) + ' ' + gradeTag(p.grade) + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    if (deals.length) {
      h += '<div class="case-sub">거래 이력</div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>거래일</th><th>금액</th><th>평당</th><th>유형</th><th>매수</th><th>출처·등급</th></tr></thead><tbody>';
      deals.forEach(function (d) {
        h += '<tr><th>' + esc(d.date || '') + '</th><td class="num">' + esc(d.text || (d.eok ? cN(d.eok) + '억원' : '—')) + '</td><td>' + esc(d.per_py || '—') + '</td><td>' + esc(d.type || '') + '</td><td>' + esc(d.buyer || '미확인') + '</td><td class="src">' + esc(d.src || '') + ' ' + gradeTag(d.grade || '미확인') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '<p class="case-note">표시하지 않는 것: 비공개 메모, 담당자 연락처, 내부 검토 문구. 이 화면의 입력값은 로컬 미리보기이며 서버에 저장되지 않습니다.</p>';
    h += '</section>';
    return h;
  }

  function workHTML(c) {
    if (!c) return '<div class="nm-card"><div class="body empty-inline" style="padding:20px">왼쪽 목록에서 후보 부지를 고르세요.</div></div>';
    var ov = ovOf(c.key);
    var mm = calcMass(c, ov, ST.target);
    var cs = calcCase(c, mm, ov);
    return headHTML(c) + massCard(c, ov, mm) + caseCard(c, ov, mm, cs) + farCard(c, ov, mm) + infoCard(c);
  }

  /* ── 13. view / mount ─────────────────────────────────────────────── */
  function pickSel() {
    var all = getCands();
    if (ST.sel && candOfKey(ST.sel)) return ST.sel;
    var list = visibleCands();
    for (var i = 0; i < list.length; i++) { var mm = calcMass(list[i], ovOf(list[i].key), ST.target); if (!mm.gates.length) return list[i].key; }
    return list.length ? list[0].key : (all.length ? all[0].key : '');
  }
  function view() {
    var D = window.NBL_DATA || {};
    var asof = D.meta ? (D.meta.as_of || '') : '';
    var h = '<div class="nm-page">';
    h += '<div class="pagehead"><div><h1>개략 설계 <span class="nm-h1sub">신축부지 중심</span></h1></div><span class="sp"></span>' +
      '<span class="nm-localtag" title="바꾼 값은 이 브라우저에만 임시 저장되며 서버에 저장되지 않습니다">💾 로컬 미리보기 · 서버 미저장</span>' +
      '<span class="asof">기준 ' + esc(asof || '2026-12-31') + '</span></div>';
    h += '<div class="nm-top" id="nmTop">' + topHTML() + '</div>';
    h += '<div class="nm-wrap"><aside class="nm-list" id="nmList" aria-label="신축부지 후보 목록"></aside><section class="nm-work" id="nmWork"></section></div>';
    h += '</div>';
    return h;
  }
  function renderList() {
    var list = visibleCands();
    var el = document.getElementById('nmList');
    if (el) {
      el.innerHTML = listRowsHTML(list);
      var sel = el.querySelector('.nm-row.sel');
      if (sel) {
        var rt = sel.getBoundingClientRect(), ct = el.getBoundingClientRect();
        if (rt.top < ct.top + 4 || rt.bottom > ct.bottom - 8) el.scrollTop += (rt.top - ct.top - 62);
        if (el.scrollTop < 0) el.scrollTop = 0;
      } else el.scrollTop = 0;
    }
    var cnt = document.getElementById('nmCount');
    var all = getCands();
    if (cnt) cnt.textContent = list.length.toLocaleString('ko-KR') + ' / ' + all.length.toLocaleString('ko-KR') + '건 · 목표 연면적 ' + cN(ST.target) + '평 기준 · 로컬 미리보기(이 브라우저에만 저장 · 서버 미저장)';
  }
  function renderWork() {
    var el = document.getElementById('nmWork');
    if (!el) return;
    var c = candOfKey(ST.sel);
    el.innerHTML = workHTML(c);
    /* 좁은 화면 카드형 표 라벨(data-l)을 다시 붙입니다(2026-12-31 가로 스크롤 제거). */
    if (window.__NBL_LABEL_TABLES__) { try { window.__NBL_LABEL_TABLES__(el); } catch (e) { /* noop */ } }
    emitSpec();
  }

  /* ── 14. 3D 스펙 — 선택 부지의 매스 계산값을 NBL3DSim 으로 (2027-01-01) ──
     대지·용도지역·건폐율·용적률·층수·층고·도크·램프·접안장·주차대수를 그대로 넘깁니다. */
  var SPEC_SUBS = [];
  function onSpecChange(fn) { if (typeof fn === 'function') SPEC_SUBS.push(fn); }
  function emitSpec() {
    var s = null;
    try { s = specOfKey(ST.sel); } catch (e) { s = null; }
    for (var i = 0; i < SPEC_SUBS.length; i++) { try { SPEC_SUBS[i](s); } catch (e2) { /* noop */ } }
  }
  function specOfKey(key) {
    var c = candOfKey(key);
    if (!c) return null;
    var ov = ovOf(key);
    var m = calcMass(c, ov, ST.target);
    var lat = c.coord && c.x && c.x.lat != null ? +c.x.lat : null;
    var lng = c.coord && c.x && c.x.lng != null ? +c.x.lng : null;
    if (m.gates && m.gates.length) {
      return { origin: 'mass', key: c.key, name: c.name, address: c.address || '', lat: lat, lng: lng, gate: m.gates.join(' · ') };
    }
    var lg = m.logi || {};
    var zp = zoneOfKey(m.zoneKey || c.zoneKey || '');
    var bcrUsed = m.bcrUsed, farUsed = m.farUsed;
    var cmp = [{ key: 'input', label: '현재 입력값 (' + cD1(bcrUsed) + '% / ' + cD1(farUsed) + '%)', bcr: bcrUsed, far: farUsed }];
    if (zp && (Math.abs(zp.far - farUsed) > 0.5 || Math.abs(zp.bcr - bcrUsed) > 0.5)) {
      cmp.push({ key: 'legal', label: '법정 허용 (' + zp.bcr + '% / ' + zp.far + '%)', bcr: zp.bcr, far: zp.far });
    }
    var basis = [
      '대지 ' + cN(m.landPy) + '평 (' + cN(m.landM2) + '㎡)' + (ov.landPy !== undefined ? ' · 직접입력' : ' · DB'),
      '용도지역 ' + (m.zoneName || '미확인') + (m.grade ? ' · ' + m.grade : ''),
      '건폐율 ' + cD1(bcrUsed) + '% · 용적률 ' + cD1(farUsed) + '%',
      '지상 ' + m.floors + '층' + (m.basement ? ' / 지하 ' + m.basement + '층' : '') + (m.floorsSpecified ? ' · 직접입력' : ' · 자동(용적률 기준)'),
      '층고 ' + cD1(m.fh) + 'm · 유효고 ' + cD1(lg.clearH) + 'm' + (ov.fh !== undefined ? ' · 직접입력' : ' · 가정'),
      '도크 ' + cN(lg.docks) + '개 · 접안장 ' + cN(lg.apronD) + 'm · 램프 ' + (lg.rampNeeded ? cN(lg.rampLen) + 'm' : '불필요') + ' · 주차 ' + cN(m.parkSlots) + '대'
    ];
    var assumed = [];
    if (!m.basis && !m.grade) assumed.push('용도지역 근거 미확인 — 입력값 기준');
    if (!m.temp) assumed.push('상·저온 미지정 — 상온 가정');
    if (m.basementAssumed) assumed.push('지하 ' + m.basement + '층 기본 포함(가정 — 지하 창고·주차·지하 램프)');
    /* 토지 형상 — 연속지적도 필지 도형(NBL_PARCELS)이 있고 면적이 대지와 15% 안이면 3D 대지·건축면적 도형으로 넘김 */
    var pr = (window.NBL_3DSPEC && window.NBL_3DSPEC.parcelOf) ? window.NBL_3DSPEC.parcelOf(c.key) : null;
    var sb = null;
    if (pr && pr.rings && pr.rings.length && pr.areaM2 > 0 && Math.abs(pr.areaM2 - (+m.landM2 || 0)) / pr.areaM2 <= 0.15) sb = pr.rings[0];
    return {
      origin: 'mass', key: c.key, name: c.name, address: c.address || '', status: c.status || '',
      lat: lat, lng: lng,
      siteBoundary: sb, parcel: pr ? { pnu: pr.pnu, jibun: pr.jibun, areaM2: pr.areaM2 } : null, parcelFull: !!sb,
      landM2: m.landM2, landPy: m.landPy,
      gfaM2: m.aboveM2, gfaPy: m.gfaPy,
      basementM2: m.basementM2, floorsBelow: m.basement,
      footprintM2: m.footprintM2, buildM2: m.buildM2, floorsAbove: m.floors,
      fh: m.fh, clearH: lg.clearH,
      bcr: bcrUsed, far: farUsed, zoneName: m.zoneName || c.zoneText || '',
      temp: m.temp, coldRatio: m.temp === '저온' ? 1 : (m.temp === '복합' ? 0.5 : 0),
      docks: lg.docks, dockPitch: lg.dockPitch, apronD: lg.apronD,
      rampNeeded: !!lg.rampNeeded, rampLen: lg.rampLen, rampType: lg.rampType, rampWidth: lg.rampW, rampLevels: lg.rampLevels, rampSlope: lg.slopePct,
      parkSlots: m.parkSlots,
      compare: cmp, basis: basis, assumed: assumed, gate: ''
    };
  }
  function renderTop() {
    var el = document.getElementById('nmTop');
    if (el) el.innerHTML = topHTML();
    bindTop();
  }
  function ensureSelIn(list) {
    if (!list || !list.length) return;
    for (var i = 0; i < list.length; i++) if (list[i].key === ST.sel) return;
    for (var j = 0; j < list.length; j++) { var mm = calcMass(list[j], ovOf(list[j].key), ST.target); if (!mm.gates.length) { ST.sel = list[j].key; return; } }
    ST.sel = list[0].key;
  }
  function bindTop() {
    var q = document.getElementById('nmQ');
    if (q) q.addEventListener('input', function () { ST.q = q.value; renderList(); });
    var rg = document.getElementById('nmReg');
    if (rg) rg.addEventListener('change', function () { ST.mreg = rg.value; ensureSelIn(visibleCands()); saveST(); renderList(); renderWork(); });
    var so = document.getElementById('nmSort');
    if (so) so.addEventListener('change', function () { ST.sort = so.value; saveST(); renderList(); });
    var tg = document.getElementById('nmTarget');
    if (tg) tg.addEventListener('change', function () {
      var v = parseFloat(String(tg.value).replace(/,/g, ''));
      if (isFinite(v) && v >= 1000) ST.target = Math.round(v);
      saveST(); renderTop(); renderList(); renderWork();
    });
  }
  function applyFieldChange(el) {
    var f = el.getAttribute('data-nm'); if (!f) return;
    var key = el.getAttribute('data-k') || ST.sel;
    if (f === 'inc') {
      var iv = parseFloat(String(el.value).replace(/,/g, ''));
      if (isFinite(iv) && iv >= 0) ST.inc = Math.min(100, iv); else ST.inc = DEF.inc;
      saveST(); renderWork(); return;
    }
    if (!key || key === '_g') return;
    var ov = ovMut(key);
    var raw = String(el.value == null ? '' : el.value).replace(/,/g, '').trim();
    var num = parseFloat(raw);
    if (f === 'zone') {
      if (raw) ov.zone = raw; else ov.zone = '';
      delete ov.bcr; delete ov.far;
    } else if (f === 'temp') {
      if (raw) ov.temp = raw; else delete ov.temp;
      delete ov.fh; delete ov.build;
    } else if (f === 'landM2') {
      if (raw !== '' && isFinite(num) && num > 0) ov.landPy = Math.round(num / PY * 10) / 10; else delete ov.landPy;
    } else if (raw !== '' && isFinite(num)) {
      if (f === 'floors' && num <= 0) delete ov.floors; else ov[f] = num;
    } else {
      delete ov[f];
    }
    /* 빈 오브젝트 정리 */
    var any = false; for (var k in ov) { if (Object.prototype.hasOwnProperty.call(ov, k) && ov[k] !== undefined) { any = true; break; } }
    if (!any) delete ST.ov[key];
    saveST();
    renderList(); renderWork();
  }
  function resetKeys(key, keys) {
    var ov = ST.ov[key]; if (!ov) return;
    keys.forEach(function (k) { delete ov[k]; });
    var any = false; for (var k2 in ov) { if (Object.prototype.hasOwnProperty.call(ov, k2) && ov[k2] !== undefined) { any = true; break; } }
    if (!any) delete ST.ov[key];
    saveST(); renderList(); renderWork();
  }
  function onClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-nmrow],[data-nmchip],[data-nmact],[data-gomap]') : null;
    if (!t) return;
    if (t.hasAttribute('data-gomap')) return;   /* 지도 이동은 ui.js 공용 핸들러가 처리 */
    if (t.hasAttribute('data-nmrow')) { ST.sel = t.getAttribute('data-nmrow'); saveST(); renderList(); renderWork(); return; }
    if (t.hasAttribute('data-nmchip')) { ST.filter = t.getAttribute('data-nmchip'); ensureSelIn(visibleCands()); saveST(); renderTop(); renderList(); renderWork(); return; }
    if (t.hasAttribute('data-nmact')) {
      var act = t.getAttribute('data-nmact');
      if (act === 'only') { ST.only = !ST.only; ensureSelIn(visibleCands()); saveST(); renderTop(); renderList(); renderWork(); return; }
      if (act === 'resetAll') {
        if (!window.confirm('모든 후보의 로컬 입력값을 지워 DB 기본값으로 되돌립니다. 계속할까요?')) return;
        ST.ov = {}; ST.inc = DEF.inc; saveST(); renderTop(); renderList(); renderWork(); toast('입력값을 초기화했습니다.'); return;
      }
      if (act === 'resetMass') { resetKeys(ST.sel, ['landPy', 'zone', 'bcr', 'far', 'floors', 'basement', 'fh', 'eff', 'temp']); return; }
      if (act === 'resetCase') { resetKeys(ST.sel, ['land', 'build', 'rent', 'vac', 'cap', 'opex', 'ltv', 'rate', 'devY', 'holdY', 'growth', 'design', 'reserve', 'acq']); return; }
      if (act === 'build') { var bv = parseFloat(t.getAttribute('data-v')); if (isFinite(bv)) { ovMut(ST.sel).build = bv; saveST(); renderList(); renderWork(); } return; }
      if (act === 'tgt') { var tv = parseFloat(t.getAttribute('data-v')); if (isFinite(tv)) { ST.tgt = tv; saveST(); renderWork(); } return; }
      if (act === 'useland') { var lv = parseFloat(t.getAttribute('data-v')); if (isFinite(lv)) { ovMut(ST.sel).land = lv; saveST(); renderWork(); toast('역산 매입가를 토지비로 적용했습니다(로컬 미리보기).'); } return; }
    }
  }
  function mount() {
    var root = document.querySelector('.nm-page');
    if (!root || root._nmBound) return;
    root._nmBound = true;
    ST.sel = pickSel();
    renderList(); renderWork(); bindTop();
    root.addEventListener('click', onClick);
    root.addEventListener('change', function (e) {
      var el = e.target;
      if (el && el.getAttribute && el.getAttribute('data-nm')) applyFieldChange(el);
    });
  }

  /* 캐시된 데이터의 NBL_MARKET 은 열리는 시점에 바뀔 수 있어 참조를 갱신 */
  function mkRef() { return window.NBL_MARKET || MK || { latest: { rows: [] }, reference: null }; }

  window.NBL_MASS = {
    view: view, mount: mount, calcMass: calcMass, calcCase: calcCase,
    cands: getCands, state: ST, zones: ZONES, costPresets: COST_PRESETS, profiles: PROFILES,
    rentRef: function (c, t) { return rentRef(c, t); },
    spec: function () { try { return specOfKey(ST.sel); } catch (e) { return null; } },
    specOfKey: specOfKey, onChange: onSpecChange
  };
})();
