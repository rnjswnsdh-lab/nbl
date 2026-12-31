/* ═══════════════════════════════════════════════════════════════════════════
   NBL 임대현황 · 플라이어 모듈 (nbl_flyer.js v1 · 2026-12-31)
   ---------------------------------------------------------------------------
   · 렌트롤/임대차 현황 파일(.xlsx · .csv) 또는 JSON(내보내기본)을 업로드하면
     표준양식(01_자산기본정보 · 02_층별_임대현황_렌트롤 · 샘플_김포고촌KMTC 등)의
     키(Field ID)와 렌트롤 머리글을 읽어 즉시 내부 표준 양식 플라이어로 렌더링한다.
   · 표준 양식이 아닌 운용사 월간보고서·임대차 현황 시트도 헤더 자동 매핑 +
     수동 열 매핑(드롭다운)으로 반영할 수 있다.
   · 서버 저장 없음 — 상태는 브라우저 localStorage(nbl:flyer:v1)에만 임시 저장.
   · 사용: <link nbl_flyer.css><script nbl_flyer.js>[<script sample_kmtc_gimpo.js>]
          NBLFlyer.mount(document.getElementById('nbl-flyer'), { storageKey:'nbl:flyer:v1' });
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var STORAGE_KEY_DEFAULT = 'nbl:flyer:v1';
  var PYE = 3.305785;

  /* ── 렌트롤 논리 필드 (열 매핑 대상) ─────────────────────────────────── */
  var FIELDS = [
    ['floor', '층'], ['seg', '구획 / 호실'], ['temp', '온도 / 용도'], ['tenant', '임차인'], ['state', '상태 (임대/공실/예정/전대)'],
    ['leaseM2', '임대면적 (㎡)'], ['leasePy', '임대면적 (평)'], ['netM2', '전용면적 (㎡)'], ['netPy', '전용면적 (평)'],
    ['depPy', '보증금 (원/평)'], ['depTotal', '보증금 합계 (원)'], ['rentPy', '임대료 (원/평·월)'], ['rentMo', '월 임대료 합계 (원)'],
    ['cam', '관리비'], ['start', '계약개시'], ['expire', '만기'], ['rf', '렌트프리 (개월/년)'], ['esc', '상승률 (%/년)'], ['note', '비고']
  ];
  var FIELD_LABEL = {}; FIELDS.forEach(function (f) { FIELD_LABEL[f[0]] = f[1]; });

  var ALIASES = {
    floor: ['층', '층별', '층수', '층명', 'floor', 'fl'],
    seg: ['구획', '호실', '구역', '세부', 'unit', 'zone', '호'],
    temp: ['온도/용도', '온도용도', '온도', '용도', '온도구분', '온도/구분', '창고구분', 'type'],
    tenant: ['임차인', '임차인명', '임차사', '입주사', '입주업체', '입주업체명', '입주기업', '고객사', '임차', 'tenant'],
    state: ['상태', '임대상태', '임대현황', '현황', 'status'],
    leaseM2: ['임대면적(㎡)', '임대면적㎡', '임대면적(m2)', '임대면적(m²)', '계약면적(㎡)', '계약면적㎡', '계약면적(m2)', '계약면적(m²)', '면적(㎡)', '면적㎡'],
    leasePy: ['임대면적(평)', '임대면적평', '계약면적(평)', '계약면적평', '임대평수', '계약평수', '면적(평)', '면적평'],
    netM2: ['전용면적(㎡)', '전용면적㎡', '전용면적(m2)', '전용면적(m²)', '전용(㎡)', '실사용면적(㎡)', '전용면적'],
    netPy: ['전용면적(평)', '전용면적평', '전용(평)', '전용평수', '전용평', '실사용면적(평)'],
    depPy: ['보증금(원/평)', '보증금/평', '평당보증금', '보증금(평당)', '보증금단가', '보증금(만원/평)'],
    depTotal: ['보증금합계(원)', '보증금 합계(원)', '보증금', '보증금(원)', '보증금합계', '보증금 합계', '예치보증금', '보증금총액', '임차보증금', '보증금(만원)', '보증금액'],
    rentPy: ['임대료(원/평·월)', '임대료(원/평)', '임대료/평', '평당임대료', '임대단가', '단가(원/평)', '월세(원/평)', '임대료(평당)', '임대료(원/평/월)', '명목임대료(원/평)', '임대료(만원/평)', '평당월세'],
    rentMo: ['월임대료합계(원)', '월 임대료 합계(원)', '월임대료합계', '월임대료', '월 임대료', '월세', '임대료합계', '임대료 합계', '임대료(원)', '임대료', '월세합계', '월 임대료(원)', '임대수입', '월임대료(원)', '월세(원)', '임대료(만원)'],
    cam: ['관리비', '관리비(원/평)', '관리비(원/평·월)', '관리비(평당)', '관리비부담', 'cam', '공용관리비'],
    start: ['계약개시', '계약개시일', '계약시작일', '개시일', '임대개시', '임대개시일', '계약일', '계약일자', '시작일', '입주일', '계약시작'],
    expire: ['만기', '만기일', '계약만기', '계약만기일', '임대만기', '종료일', '임대종료일', '만료일', '계약종료일', '종료'],
    rf: ['렌트프리(개월/년)', '렌트프리', '무상임대', 'rf', '렌트프리(개월)', '임대료면제', 'rentfree'],
    esc: ['상승률(%/년)', '상승률', '인상률', '에스컬레이션', 'escalation', '연상승률', '임대료상승률', '연인상률'],
    note: ['비고', '메모', '특약', '참고', '기타', 'remarks', 'remark']
  };

  /* ── 자산기본정보 키 (01 · 04 · 샘플 시트의 A열 Field ID) ─────────────── */
  var KV_KEYS = ['ASSET_ID', 'ASSET_NAME', 'ADDRESS', 'OWNER', 'ASSET_TYPE', 'TEMP_CLASS', 'AS_OF', 'AS_OF_PROPOSAL',
    'SITE_PY', 'SITE_M2', 'GFA_PY', 'GFA_M2', 'BUILDING_AREA_PY', 'FLOORS', 'COMPLETION', 'BCR', 'FAR', 'ZONING', 'JIMOK', 'GOSI_M2',
    'STRUCTURE', 'DOCK', 'POWER', 'CLEAR_HEIGHT', 'PARKING', 'ELEVATOR', 'ROAD',
    'ACQ_PRICE', 'ACQ_DATE', 'ACQ_LAND', 'ACQ_BUILDING', 'ACQ_TAX_RATE', 'ACQ_MISC', 'CAPEX',
    'MARKET_TITLE', 'MARKET_INTRO', 'LOC_NOTE_1', 'LOC_NOTE_2', 'LOC_NOTE_3', 'SOURCE_NOTE', 'CONTACT_BRAND', 'CONTACT_NAME', 'CONTACT_INFO',
    'RF_MONTHS', 'ESC_RATE', 'OPEX_MODE', 'OPEX_ANNUAL', 'OPEX_RATIO', 'OTHER_INCOME', 'CAPEX_ANNUAL',
    'DEBT_MODE', 'LTV', 'DEBT_AMT_INPUT', 'DEBT_RATE', 'DEBT_TERM_Y', 'DEBT_TYPE'];
  var RATIO_KEYS = { ACQ_TAX_RATE: 1, OPEX_RATIO: 1, LTV: 1, DEBT_RATE: 1, ESC_RATE: 1 };

  var ASSUME_DEFS = [
    ['RF_MONTHS', '연 렌트프리(개월)', 'n', 'A — 확정(문서)'],
    ['ESC_RATE', '연 임대료 상승률', 'pct', 'A — 확정(문서)'],
    ['OPEX_MODE', 'OPEX 산정 방식', 't', '입력'],
    ['OPEX_ANNUAL', '연간 OPEX', 'won', 'B — 확인(문서·연환산)'],
    ['OPEX_RATIO', 'OPEX 기본 비율(EGI 대비)', 'pct', '가정(기본값)'],
    ['OTHER_INCOME', '연간 기타수입', 'won', 'B — 확인(문서·연환산)'],
    ['CAPEX_ANNUAL', '연간 CapEx', 'won', 'B — 확인(문서·연환산)'],
    ['ACQ_TAX_RATE', '취득세율', 'pct', '가정(기본값)'],
    ['ACQ_MISC', '취득부대비용', 'won', 'X — 미확인'],
    ['CAPEX', '취득 후 CAPEX', 'won', 'X — 미확인'],
    ['DEBT_MODE', '차입 산정 방식', 't', '입력'],
    ['LTV', 'LTV', 'pct', '가정(예시)'],
    ['DEBT_RATE', '차입 금리(All-in)', 'pct', '가정(예시)'],
    ['DEBT_TERM_Y', '상환기간', 'n', '가정(예시)'],
    ['DEBT_TYPE', '상환방식', 't', '입력']
  ];

  /* ── 유틸 ─────────────────────────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function isBlank(v) { return v == null || String(v).trim() === ''; }
  function num(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim().replace(/,/g, '').replace(/\s/g, '');
    if (/%$/.test(s)) { var p = parseFloat(s.replace(/%/g, '')); return isFinite(p) ? p / 100 : null; }
    if (/^-?\d+(\.\d+)?$/.test(s)) { var f = parseFloat(s); return isFinite(f) ? f : null; }
    return null;
  }
  function numLoose(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim().replace(/,/g, '');
    if (s === '' || s === '-' || s === '—') return null;
    var m = s.match(/-?\d+(\.\d+)?/);
    if (!m) return null;
    var f = parseFloat(m[0]);
    if (/%/.test(s) && !/[㎡평원]/.test(s.replace(/%/g, ''))) return f / 100;
    return isFinite(f) ? f : null;
  }
  function pctOf(v) {  /* 상승률 등: 1보다 크면 % 포인트로 보고 /100 */
    var n = numLoose(v); if (n == null) return null;
    return n > 1 ? n / 100 : n;
  }
  function round(x) { return Math.round(x); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function nInt(n) { return (n == null || !isFinite(n)) ? '—' : Math.round(n).toLocaleString('ko-KR'); }
  function n2(n) { return (n == null || !isFinite(n)) ? '—' : (Math.round(n * 100) / 100).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(n, d) { return (n == null || !isFinite(n)) ? '—' : (n * 100).toFixed(d == null ? 2 : d) + '%'; }
  function eok(n, d) { return (n == null || !isFinite(n)) ? '—' : (n / 1e8).toLocaleString('ko-KR', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function won(n) { return (n == null || !isFinite(n)) ? '—' : Math.round(n).toLocaleString('ko-KR'); }
  function pad2(x) { return ('0' + x).slice(-2); }
  function stamp() { var d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  function nowLabel() { var d = new Date(); return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function floorLabel(f) {
    var t = String(f == null ? '' : f).trim(); if (!t) return '—';
    if (/^\d+(\.\d+)?$/.test(t)) return t + 'F';
    if (/^b\d/i.test(t)) return t.toUpperCase();
    if (/f$/i.test(t)) return t.toUpperCase().replace(/F$/, 'F');
    return t;
  }
  function median(arr) {
    var a = arr.filter(function (x) { return typeof x === 'number' && isFinite(x); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null; var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function downloadBlob(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
  }

  /* ── CSV 파서 (구분자 자동: , 또는 탭) ─────────────────────────────────── */
  function parseCSVText(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var firstLine = text.split(/\r?\n/)[0] || '';
    var delim = (firstLine.split('\t').length > firstLine.split(',').length) ? '\t' : ',';
    var rows = [], row = [], cur = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === delim) { row.push(cur); cur = ''; }
        else if (ch === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
        else if (ch === '\r') { /* skip */ }
        else cur += ch;
      }
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  /* ── XLSX 리더 (ZIP + XML, 외부 라이브러리 없음) ──────────────────────── */
  function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('이 브라우저는 xlsx 압축 해제를 지원하지 않습니다. 엑셀에서 CSV로 저장해 업로드해 주세요.'));
    }
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function unzip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf);
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error('xlsx(ZIP) 구조를 찾지 못했습니다.'));
    var count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
    var p = cdOff, entries = [], dec = new TextDecoder('utf-8');
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), compSize = dv.getUint32(p + 20, true);
      var nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), cmtLen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
      entries.push({ name: name, method: method, compSize: compSize, lho: lho });
      p += 46 + nameLen + extraLen + cmtLen;
    }
    var out = {}, chain = Promise.resolve();
    entries.forEach(function (e) {
      chain = chain.then(function () {
        if (!/^(xl\/|\[Content_Types\])/i.test(e.name) && !/\.xml$|\.rels$/i.test(e.name)) return;
        var nl = dv.getUint16(e.lho + 26, true), el = dv.getUint16(e.lho + 28, true);
        var start = e.lho + 30 + nl + el;
        var data = u8.subarray(start, start + e.compSize);
        if (e.method === 0) { out[e.name] = data; return; }
        if (e.method !== 8) return;
        return inflateRaw(data).then(function (d) { out[e.name] = d; });
      });
    });
    return chain.then(function () { return out; });
  }
  function xmlText(s) { return new TextDecoder('utf-8').decode(s); }
  function normPath(p) {
    var parts = p.split('/'), out = [];
    parts.forEach(function (x) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); });
    return out.join('/');
  }
  function parseSheetXml(xml, shared) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    var grid = [];
    var rows = doc.getElementsByTagName('row');
    for (var i = 0; i < rows.length; i++) {
      var rn = parseInt(rows[i].getAttribute('r') || (i + 1), 10);
      var cells = rows[i].getElementsByTagName('c');
      var row = grid[rn - 1] || (grid[rn - 1] = []);
      for (var j = 0; j < cells.length; j++) {
        var c = cells[j], ref = c.getAttribute('r') || '';
        var m = ref.match(/^([A-Z]+)(\d+)$/);
        var ci = 0;
        if (m) { var s = m[1]; for (var k = 0; k < s.length; k++) ci = ci * 26 + (s.charCodeAt(k) - 64); ci -= 1; }
        var t = c.getAttribute('t') || '';
        var vEl = null, isEl = null;
        for (var q = 0; q < c.childNodes.length; q++) {
          var ch = c.childNodes[q];
          if (ch.nodeType === 1) { if (ch.localName === 'v') vEl = ch; else if (ch.localName === 'is') isEl = ch; }
        }
        var val = undefined;
        if (t === 's') { var idx = vEl ? parseInt(vEl.textContent, 10) : -1; val = (idx >= 0 && shared[idx] != null) ? shared[idx] : undefined; }
        else if (t === 'inlineStr') { val = isEl ? isEl.textContent : undefined; }
        else if (t === 'str') { val = vEl ? vEl.textContent : undefined; }
        else if (t === 'b') { val = vEl ? (vEl.textContent === '1') : undefined; }
        else if (t === 'e') { val = undefined; }
        else if (vEl && vEl.textContent !== '') { var nv = Number(vEl.textContent); val = isFinite(nv) ? nv : vEl.textContent; }
        if (val !== undefined) row[ci] = val;
      }
    }
    for (var r = 0; r < grid.length; r++) if (!grid[r]) grid[r] = [];
    return grid;
  }
  function xlsxToSheets(buf) {
    return unzip(buf).then(function (files) {
      if (!files['xl/workbook.xml']) throw new Error('xlsx 통합문서 구조가 아닙니다.');
      var wbDoc = new DOMParser().parseFromString(xmlText(files['xl/workbook.xml']), 'application/xml');
      var relDoc = new DOMParser().parseFromString(xmlText(files['xl/_rels/workbook.xml.rels']), 'application/xml');
      var relMap = {};
      Array.prototype.forEach.call(relDoc.getElementsByTagName('Relationship'), function (r) { relMap[r.getAttribute('Id')] = r.getAttribute('Target'); });
      var shared = [];
      if (files['xl/sharedStrings.xml']) {
        var ssDoc = new DOMParser().parseFromString(xmlText(files['xl/sharedStrings.xml']), 'application/xml');
        Array.prototype.forEach.call(ssDoc.getElementsByTagName('si'), function (si) {
          var texts = [];
          Array.prototype.forEach.call(si.getElementsByTagName('t'), function (t) {
            var p = t.parentNode, ph = false;
            while (p && p !== si) { if (p.localName === 'rPh') { ph = true; break; } p = p.parentNode; }
            if (!ph) texts.push(t.textContent);
          });
          shared.push(texts.join(''));
        });
      }
      var sheets = [];
      Array.prototype.forEach.call(wbDoc.getElementsByTagName('sheet'), function (sEl) {
        var name = sEl.getAttribute('name');
        var rid = sEl.getAttribute('r:id') || sEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        var target = relMap[rid]; if (!target) return;
        var path = target.charAt(0) === '/' ? target.slice(1) : normPath('xl/' + target);
        var data = files[path]; if (!data) return;
        sheets.push({ name: name, grid: parseSheetXml(xmlText(data), shared) });
      });
      return sheets;
    });
  }

  /* ── 추출: 키-값(Field ID) · 렌트롤 표 후보 · 헤더 자동 매핑 ───────────── */
  function normH(h) {
    return String(h == null ? '' : h).replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')')
      .replace(/m²/g, '㎡').replace(/M²/g, '㎡').replace(/m2/gi, '㎡').replace(/／/g, '/').toLowerCase();
  }
  function extractKv(sheets) {
    var kv = {}, meta = {};
    sheets.forEach(function (sh) {
      (sh.grid || []).forEach(function (row) {
        if (!row) return;
        var a = String(row[0] == null ? '' : row[0]).trim();
        if (KV_KEYS.indexOf(a) < 0) return;
        var v = row[2];
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          kv[a] = v;
          meta[a] = { src: row[4] != null ? String(row[4]) : '', asof: row[5] != null ? String(row[5]) : '', grade: row[6] != null ? String(row[6]) : '' };
        }
      });
    });
    return { kv: kv, meta: meta };
  }
  var HEAD_HINTS = ['층', '구획', '호실', '임차인', '상태', '임대면적', '계약면적', '전용면적', '보증금', '임대료', '월세', '만기', '렌트프리', '관리비', '상승률', '입주사'];
  function findTables(sheets, fileName) {
    var tables = [];
    (sheets || []).forEach(function (sh) {
      var g = sh.grid || [];
      for (var r = 0; r < g.length; r++) {
        var row = g[r] || [];
        var cells = [];
        for (var c = 0; c < Math.max(row.length, 0); c++) cells.push(row[c] == null ? '' : String(row[c]).trim());
        if (cells.filter(function (x) { return x !== ''; }).length < 3) continue;
        if (KV_KEYS.indexOf(cells[0]) >= 0) continue;               /* 표준양식 키-값 행은 표 머리글이 아님 */
        var norm = cells.filter(function (x) { return x !== '' && x.length <= 20; }).map(normH);
        if (norm.length < 3) continue;
        var hits = 0; HEAD_HINTS.forEach(function (k) { if (norm.some(function (c2) { return c2.indexOf(k) >= 0; })) hits++; });
        if (hits < 3) continue;
        var dataRows = [], rr = r + 1;
        while (rr < g.length) {
          var drow = g[rr] || [];
          var vals = []; for (var c2 = 0; c2 < Math.max(drow.length, cells.length); c2++) vals.push(drow[c2] === undefined ? '' : drow[c2]);
          var ne = vals.filter(function (x) { return String(x).trim() !== ''; }).length;
          if (ne === 0) break;
          var first = String(vals[0] == null ? '' : vals[0]).trim();
          if (/^(합계|소계|총계|total|계$|※|\*|－|-)/i.test(first)) break;
          if (/^(임대면적|전용면적|층)$/i.test(normH(vals[0]))) break;  /* 다른 헤더 행이면 종료 */
          var textCount = vals.filter(function (x) { return typeof x === 'string' && x.trim() !== ''; }).length;
          if (textCount >= Math.max(3, cells.filter(function (x) { return x !== ''; }).length * 0.7) && hitsCheckRow(vals)) break; /* 다음 표 헤더 감지 */
          dataRows.push(vals); rr++;
        }
        if (dataRows.length >= 1) {
          tables.push({ fileName: fileName || '', sheet: sh.name, headerRow: r, headers: cells, rows: dataRows, grid: g });
        }
      }
    });
    return tables;
  }
  function hitsCheckRow(vals) {
    var norm = vals.map(normH); var hits = 0;
    HEAD_HINTS.forEach(function (k) { if (norm.some(function (c2) { return c2.indexOf(k) >= 0; })) hits++; });
    return hits >= 3;
  }
  function colNums(table, ci) {
    var out = [];
    table.rows.forEach(function (r) { var v = numLoose(r[ci]); if (v != null) out.push(v); });
    return out;
  }
  function autoMapTable(table) {
    var map = {}, used = {}, flags = {};
    table.headers.forEach(function (h, ci) {
      var n = normH(h); if (!n) return;
      if (n.indexOf('전용률') >= 0 || n.indexOf('합계(원)') >= 0 && false) return;
      var assigned = null;
      /* 1) 단위 모호한 머리글은 값 규모로 추정 */
      if (n === '임대면적' || n === '계약면적' || n === '면적') { var m1 = median(colNums(table, ci)); assigned = (m1 != null && m1 >= 1000) ? 'leaseM2' : 'leasePy'; }
      else if (n === '전용면적') { var m2 = median(colNums(table, ci)); assigned = (m2 != null && m2 >= 300) ? 'netM2' : 'netPy'; }
      else if (n === '보증금' || n === '보증금액') { var m3 = median(colNums(table, ci)); assigned = (m3 != null && m3 >= 5000000) ? 'depTotal' : 'depPy'; }
      else if (n === '임대료' || n === '월세' || n === '월임대료') { var m4 = median(colNums(table, ci)); assigned = (m4 != null && m4 >= 100000) ? 'rentMo' : 'rentPy'; }
      if (assigned && !used[assigned]) { map[assigned] = ci; used[assigned] = 1; flags[assigned] = 'auto'; return; }
      /* 2) 별칭 정확 일치 */
      for (var fi = 0; fi < FIELDS.length; fi++) {
        var f = FIELDS[fi][0];
        if (used[f]) continue;
        var al = ALIASES[f] || [];
        for (var ai = 0; ai < al.length; ai++) {
          if (normH(al[ai]) === n) { map[f] = ci; used[f] = 1; flags[f] = 'auto'; return; }
        }
      }
      /* 3) 포함 관계 (단위·수식어가 붙은 머리글) */
      var hasM2 = n.indexOf('㎡') >= 0, hasPy = n.indexOf('평') >= 0;
      function tryAssign(f) { if (f && !used[f]) { map[f] = ci; used[f] = 1; flags[f] = 'auto'; return true; } return false; }
      if (n.indexOf('보증금') >= 0) { if (n.indexOf('/평') >= 0 || n.indexOf('평당') >= 0 || n.indexOf('단가') >= 0) { if (tryAssign('depPy')) return; } if (tryAssign('depTotal')) return; }
      if (n.indexOf('관리비') >= 0 || n === 'cam') { if (tryAssign('cam')) return; }
      if (n.indexOf('임대료') >= 0 || n.indexOf('월세') >= 0 || n.indexOf('임대수입') >= 0) {
        if (n.indexOf('/평') >= 0 || n.indexOf('평당') >= 0 || n.indexOf('단가') >= 0) { if (tryAssign('rentPy')) return; }
        if (n.indexOf('합계') >= 0 || n.indexOf('월') >= 0) { if (tryAssign('rentMo')) return; }
        if (tryAssign('rentPy')) return;
        if (tryAssign('rentMo')) return;
      }
      if (n.indexOf('임대면적') >= 0 || n.indexOf('계약면적') >= 0) { if (hasM2) { if (tryAssign('leaseM2')) return; } if (hasPy) { if (tryAssign('leasePy')) return; } if (tryAssign('leaseM2')) return; if (tryAssign('leasePy')) return; }
      if (n.indexOf('전용면적') >= 0 || n.indexOf('전용') >= 0) { if (hasM2) { if (tryAssign('netM2')) return; } if (hasPy) { if (tryAssign('netPy')) return; } if (tryAssign('netM2')) return; if (tryAssign('netPy')) return; }
      if (n.indexOf('임차인') >= 0 || n.indexOf('입주사') >= 0 || n.indexOf('입주업체') >= 0 || n.indexOf('화주') >= 0) { if (tryAssign('tenant')) return; }
      if (n.indexOf('상태') >= 0) { if (tryAssign('state')) return; }
      if (n.indexOf('렌트프리') >= 0 || n.indexOf('무상임대') >= 0 || n === 'rf') { if (tryAssign('rf')) return; }
      if (n.indexOf('상승') >= 0 || n.indexOf('인상') >= 0 || n.indexOf('에스컬') >= 0) { if (tryAssign('esc')) return; }
      if (n.indexOf('만기') >= 0 || n.indexOf('종료일') >= 0 || n.indexOf('만료') >= 0) { if (tryAssign('expire')) return; }
      if (n.indexOf('개시') >= 0 || n.indexOf('시작') >= 0 || n.indexOf('계약일') >= 0 || n.indexOf('입주일') >= 0) { if (tryAssign('start')) return; }
      if (n.indexOf('온도') >= 0 || n.indexOf('용도') >= 0) { if (tryAssign('temp')) return; }
      if (n === '층' || n.indexOf('층별') === 0 || n === '층수') { if (tryAssign('floor')) return; }
      if (n.indexOf('구획') >= 0 || n.indexOf('호실') >= 0) { if (tryAssign('seg')) return; }
      if (n.indexOf('비고') >= 0 || n.indexOf('메모') >= 0 || n.indexOf('특약') >= 0) { if (tryAssign('note')) return; }
      if (n.indexOf('전용률') >= 0) return;
    });
    return { map: map, flags: flags };
  }

  function normState(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    if (s.indexOf('전대') >= 0) return '전대';
    if (s.indexOf('공실') >= 0 || s.indexOf('미임대') >= 0 || s === '공가' || s.indexOf('빈칸') >= 0) return '공실';
    if (s.indexOf('예정') >= 0) return '예정';
    if (s.indexOf('임대') >= 0 || s.indexOf('계약') >= 0 || s.indexOf('입주') >= 0 || s.indexOf('임차') >= 0) return '임대';
    return '';
  }

  function buildRows(table, mapping, opts) {
    opts = opts || {};
    var rows = [], warnings = [], defaulted = 0, unknownState = 0;
    if (!table || !mapping) return { rows: rows, warnings: warnings };
    var stateCol = mapping.state;
    var defaultLease = opts.defaultLease !== false;
    table.rows.forEach(function (r, ri) {
      function g(f) { var ci = mapping[f]; if (ci == null) return null; var v = r[ci]; return (v === undefined || v === null || String(v).trim() === '') ? null : v; }
      var stRaw = stateCol != null ? g('state') : null;
      var st = normState(stRaw);
      if (!st) {
        if (stRaw == null && defaultLease) { st = '임대'; defaulted++; }
        else if (stRaw != null) { unknownState++; st = '임대'; }
        else st = '임대';
      }
      var row = {
        floor: g('floor') != null ? String(g('floor')).trim() : '',
        seg: g('seg') != null ? String(g('seg')).trim() : '',
        temp: g('temp') != null ? String(g('temp')).trim() : '',
        tenant: g('tenant') != null ? String(g('tenant')).trim() : '',
        state: st,
        leaseM2: numLoose(g('leaseM2')), leasePy: numLoose(g('leasePy')),
        netM2: numLoose(g('netM2')), netPy: numLoose(g('netPy')),
        depPy: numLoose(g('depPy')), depTotal: numLoose(g('depTotal')),
        rentPy: numLoose(g('rentPy')), rentMo: numLoose(g('rentMo')),
        cam: g('cam') != null ? String(g('cam')).trim() : '',
        start: g('start') != null ? String(g('start')).trim().slice(0, 10) : '',
        expire: g('expire') != null ? String(g('expire')).trim().slice(0, 10) : '',
        rf: g('rf') != null ? numLoose(g('rf')) : null,
        esc: g('esc') != null ? pctOf(g('esc')) : null,
        note: g('note') != null ? String(g('note')).trim() : ''
      };
      var empty = !row.floor && !row.seg && !row.tenant && row.leaseM2 == null && row.leasePy == null;
      if (empty) return;
      rows.push(row);
    });
    if (defaulted > 0) warnings.push('상태 열이 없어 ' + defaulted + '개 행을 전부 "임대"로 처리했습니다. 공실이 있다면 상태 열을 매핑하세요.');
    if (unknownState > 0) warnings.push('상태 값 ' + unknownState + '건을 해석하지 못해 "임대"로 처리했습니다(임대/공실/예정/전대만 인식).');
    return { rows: rows, warnings: warnings };
  }

  /* ── 계산 모델 (엑셀 03·04 시트와 같은 산식) ──────────────────────────── */
  function computeModel(kv, rows) {
    kv = kv || {}; rows = Array.isArray(rows) ? rows : [];
    function kvn(key) {
      var v = kv[key]; if (v == null || v === '') return null;
      var n = num(v); if (n == null) n = numLoose(v);
      if (n != null && RATIO_KEYS[key] && n > 1) n = n / 100;
      return n;
    }
    function kvt(key) { return kv[key] == null ? '' : String(kv[key]).trim(); }

    /* 렌트롤 정규화·파생값 */
    var R = rows.map(function (r) {
      var leaseM2 = r.leaseM2, leasePy = r.leasePy;
      if (leasePy == null && leaseM2 != null) leasePy = r2(leaseM2 / PYE);
      if (leaseM2 == null && leasePy != null) leaseM2 = r2(leasePy * PYE);
      var depTotal = r.depTotal;
      if (depTotal == null && r.depPy != null && leasePy != null) depTotal = round(r.depPy * leasePy);
      var rentMo = r.rentMo;
      if (rentMo == null && r.rentPy != null && leasePy != null) rentMo = round(r.rentPy * leasePy);
      var eff = (r.netM2 != null && leaseM2) ? r.netM2 / leaseM2 : ((r.netPy != null && leasePy) ? r.netPy / leasePy : null);
      return {
        floor: r.floor || '', seg: r.seg || '', temp: r.temp || '', tenant: r.tenant || '', state: r.state || '임대',
        leaseM2: leaseM2, leasePy: leasePy, netM2: r.netM2, netPy: r.netPy, eff: eff,
        depPy: r.depPy, depTotal: depTotal, rentPy: r.rentPy, rentMo: rentMo,
        cam: r.cam || '', start: r.start || '', expire: r.expire || '', rf: r.rf, esc: r.esc, note: r.note || ''
      };
    });
    var tot = { totalPy: 0, totalM2: 0, leasedPy: 0, leasedM2: 0, vacantPy: 0, vacantM2: 0, plannedPy: 0, plannedM2: 0, subletPy: 0, subletM2: 0, leasedN: 0, vacantN: 0, plannedN: 0, subletN: 0, netPy: 0, netM2: 0, monthly: 0, deposit: 0 };
    R.forEach(function (r) {
      if (r.state !== '전대') {
        if (r.leasePy != null) tot.totalPy += r.leasePy;
        if (r.leaseM2 != null) tot.totalM2 += r.leaseM2;
      }
      if (r.state === '임대') {
        tot.leasedN++; if (r.leasePy != null) tot.leasedPy += r.leasePy; if (r.leaseM2 != null) tot.leasedM2 += r.leaseM2;
        if (r.netPy != null) tot.netPy += r.netPy; if (r.netM2 != null) tot.netM2 += r.netM2;
        if (r.rentMo != null) tot.monthly += r.rentMo;
        if (r.depTotal != null) tot.deposit += r.depTotal;
      } else if (r.state === '공실') { tot.vacantN++; if (r.leasePy != null) tot.vacantPy += r.leasePy; if (r.leaseM2 != null) tot.vacantM2 += r.leaseM2; }
      else if (r.state === '예정') { tot.plannedN++; if (r.leasePy != null) tot.plannedPy += r.leasePy; if (r.leaseM2 != null) tot.plannedM2 += r.leaseM2; }
      else if (r.state === '전대') { tot.subletN++; if (r.leasePy != null) tot.subletPy += r.leasePy; if (r.leaseM2 != null) tot.subletM2 += r.leaseM2; }
    });
    Object.keys(tot).forEach(function (k) { if (typeof tot[k] === 'number' && k.indexOf('N') !== k.length - 1) tot[k] = r2(tot[k]); });
    tot.monthly = round(tot.monthly); tot.deposit = round(tot.deposit);
    var occ = tot.totalPy > 0 ? tot.leasedPy / tot.totalPy : null;
    var vac = tot.totalPy > 0 ? tot.vacantPy / tot.totalPy : null;
    var contract = tot.totalPy > 0 ? (tot.leasedPy + tot.plannedPy) / tot.totalPy : null;
    var netRatio = tot.leasedPy > 0 ? tot.netPy / tot.leasedPy : null;
    var wavg = tot.leasedPy > 0 ? tot.monthly / tot.leasedPy : null;
    var depPerPy = tot.leasedPy > 0 ? tot.deposit / tot.leasedPy : null;

    /* RF 개월: kv 우선, 없으면 렌트롤 값 */
    var rfMonths = kvn('RF_MONTHS');
    if (rfMonths == null) {
      var rfs = R.filter(function (r) { return r.state === '임대' && r.rf != null; }).map(function (r) { return r.rf; });
      rfMonths = rfs.length ? median(rfs) : 0;
    }
    var escRate = kvn('ESC_RATE');
    if (escRate == null) {
      var ess = R.filter(function (r) { return r.state === '임대' && r.esc != null; }).map(function (r) { return r.esc; });
      escRate = ess.length ? median(ess) : null;
    }
    var annual = tot.monthly * 12;
    var rfLoss = round(annual * rfMonths / 12);
    var annualEff = annual - rfLoss;

    /* 매입원가 */
    var price = kvn('ACQ_PRICE');
    var taxRate = kvn('ACQ_TAX_RATE');
    var misc = kvn('ACQ_MISC') || 0, capex = kvn('CAPEX') || 0;
    var tax = (price != null && taxRate != null) ? round(price * taxRate) : 0;
    var acqTotal = price != null ? (price + tax + misc + capex) : null;
    var gfaPy = kvn('GFA_PY');
    var acqPerPy = (acqTotal != null && gfaPy) ? acqTotal / gfaPy : null;

    /* 수익 */
    var opexMode = kvt('OPEX_MODE') || 'EGI 비율 적용';
    var opexAnnual = kvn('OPEX_ANNUAL');
    var opexRatio = kvn('OPEX_RATIO'); if (opexRatio == null) opexRatio = 0.10;
    var other = kvn('OTHER_INCOME') || 0;
    var capexAnn = kvn('CAPEX_ANNUAL') || 0;
    var egi = annualEff + other;
    var opexUsed = (opexMode === '연간금액 입력') ? ((opexAnnual != null && opexAnnual > 0) ? opexAnnual : round(egi * opexRatio)) : round(egi * opexRatio);
    var noiEff = egi - opexUsed;
    var noiNom = annual + other - opexUsed;
    var fcf = noiEff - capexAnn;
    var capNom = (acqTotal && acqTotal > 0) ? noiNom / acqTotal : null;
    var capEff = (acqTotal && acqTotal > 0) ? noiEff / acqTotal : null;
    var capEffPrice = (price && price > 0) ? noiEff / price : null;
    var noiPerPy = tot.leasedPy > 0 ? noiEff / tot.leasedPy : null;

    /* 차입 */
    var debtMode = kvt('DEBT_MODE') || 'LTV 적용';
    var ltv = kvn('LTV'), debtRate = kvn('DEBT_RATE'), debtTerm = kvn('DEBT_TERM_Y'), debtInput = kvn('DEBT_AMT_INPUT');
    var debtType = kvt('DEBT_TYPE') || '원리금균등';
    var loan = null;
    if (debtMode === '차입금액 직접입력') { loan = debtInput != null ? debtInput : null; }
    else if (acqTotal != null && ltv != null && ltv > 0) loan = round(acqTotal * ltv);
    var equity = (loan != null && acqTotal != null) ? acqTotal - loan : null;
    var ds = null;
    if (loan != null && loan > 0 && debtRate != null && debtTerm != null && debtTerm > 0) {
      if (debtType === '만기일시(이자만)') ds = loan * debtRate;
      else {
        var mr = debtRate / 12, mn = debtTerm * 12;
        var f = Math.pow(1 + mr, mn);
        ds = (loan * f * mr / (f - 1)) * 12;
      }
    }
    var dscr = (ds && ds > 0) ? noiEff / ds : null;
    var coc = (ds && equity && equity > 0) ? (noiEff - ds) / equity : null;

    /* 민감도 표: 임대율 70/80/90/100% × 임대료 −10/0/+10% → 실질 Cap Rate */
    var sensOcc = [0.7, 0.8, 0.9, 1.0], sensAdj = [-0.1, 0, 0.1];
    var sens = sensOcc.map(function (o) {
      return sensAdj.map(function (a) {
        if (!acqTotal || acqTotal <= 0 || wavg == null) return null;
        var noi = (tot.totalPy * o * wavg * (1 + a) * 12 * (12 - rfMonths) / 12) + other - opexUsed;
        return noi / acqTotal;
      });
    });
    var sensMin = null, sensMax = null;
    sens.forEach(function (row) { row.forEach(function (v) { if (v != null) { if (sensMin == null || v < sensMin) sensMin = v; if (sensMax == null || v > sensMax) sensMax = v; } }); });

    var expireMain = null;
    var expCount = {};
    R.forEach(function (r) { if (r.state === '임대' && r.expire) { var k = r.expire.slice(0, 7); expCount[k] = (expCount[k] || 0) + (r.leasePy || 0); } });
    Object.keys(expCount).forEach(function (k) { if (expireMain == null || expCount[k] > expCount[expireMain]) expireMain = k; });
    var tenantSet = {}; R.forEach(function (r) { if (r.state === '임대' && r.tenant) tenantSet[r.tenant] = 1; });
    var tenants = Object.keys(tenantSet);
    var camSet = {}; R.forEach(function (r) { if (r.cam) camSet[r.cam] = 1; });
    var cams = Object.keys(camSet);

    return {
      kv: kv, asset: {
        id: kvt('ASSET_ID'), name: kvt('ASSET_NAME'), address: kvt('ADDRESS'), owner: kvt('OWNER'), type: kvt('ASSET_TYPE'),
        temp: kvt('TEMP_CLASS'), asOf: kvt('AS_OF'), asOfProposal: kvt('AS_OF_PROPOSAL'), floors: kvt('FLOORS'), completion: kvt('COMPLETION'),
        zoning: kvt('ZONING'), jimok: kvt('JIMOK'), structure: kvt('STRUCTURE'), dock: kvt('DOCK'), power: kvt('POWER'),
        clearHeight: kvt('CLEAR_HEIGHT'), parking: kvt('PARKING'), elevator: kvt('ELEVATOR'), road: kvt('ROAD'),
        sitePy: kvn('SITE_PY'), siteM2: kvn('SITE_M2'), gfaPy: gfaPy, gfaM2: kvn('GFA_M2'), bcr: kvn('BCR'), far: kvn('FAR'), gosiM2: kvn('GOSI_M2'),
        marketTitle: kvt('MARKET_TITLE'), marketIntro: kvt('MARKET_INTRO'),
        locNotes: [kvt('LOC_NOTE_1'), kvt('LOC_NOTE_2'), kvt('LOC_NOTE_3')].filter(function (x) { return x; }),
        sourceNote: kvt('SOURCE_NOTE'), contactBrand: kvt('CONTACT_BRAND'), contactName: kvt('CONTACT_NAME'), contactInfo: kvt('CONTACT_INFO')
      },
      rows: R, tot: tot,
      rent: {
        occ: occ, vac: vac, contract: contract, netRatio: netRatio, wavg: wavg, depPerPy: depPerPy,
        rfMonths: rfMonths, escRate: escRate, annual: annual, rfLoss: rfLoss, annualEff: annualEff,
        expireMain: expireMain, tenants: tenants, cams: cams
      },
      acq: { price: price, acqDate: kvt('ACQ_DATE'), taxRate: taxRate, tax: tax, misc: misc, capex: capex, total: acqTotal, perPy: acqPerPy },
      noi: { mode: opexMode, opexAnnual: opexAnnual, opexRatio: opexRatio, other: other, capexAnn: capexAnn, egi: egi, opexUsed: opexUsed, noiEff: noiEff, noiNom: noiNom, fcf: fcf, capNom: capNom, capEff: capEff, capEffPrice: capEffPrice, noiPerPy: noiPerPy },
      lev: { mode: debtMode, ltv: ltv, rate: debtRate, term: debtTerm, type: debtType, loan: loan, equity: equity, ds: ds, dscr: dscr, coc: coc },
      sens: { occ: sensOcc, adj: sensAdj, grid: sens, min: sensMin, max: sensMax },
      hasAcq: acqTotal != null && acqTotal > 0
    };
  }

  /* ── 검증 배지 ─────────────────────────────────────────────────────────── */
  function validation(kv, rows, model, extra) {
    var badges = [];
    var n = rows.length;
    var leased = rows.filter(function (r) { return r.state === '임대'; }).length;
    var vac = rows.filter(function (r) { return r.state === '공실'; }).length;
    var planned = rows.filter(function (r) { return r.state === '예정'; }).length;
    var sub = rows.filter(function (r) { return r.state === '전대'; }).length;
    badges.push({ level: n ? 'ok' : 'bad', html: '<b>' + n + '개 구획 인식</b> — 임대 ' + leased + ' · 공실 ' + vac + ' · 예정 ' + planned + ' · 전대 ' + sub });
    if (n) {
      var occTxt = model.rent.occ != null ? pct(model.rent.occ, 1) : '—';
      badges.push({ level: 'ok', html: '<b>총 임대면적 ' + n2(model.tot.leasedPy) + '평</b>(' + n2(model.tot.leasedM2) + '㎡) · 임대율 ' + occTxt + ' · 공실 ' + model.tot.vacantN + '건 ' + n2(model.tot.vacantPy) + '평' });
    }
    if (model.hasAcq) {
      badges.push({ level: 'ok', html: '<b>매입원가 ✓</b> ' + eok(model.acq.price, 0) + '억원' + (model.acq.acqDate ? ' (' + esc(model.acq.acqDate) + ')' : '') + ' + 취득세 ' + eok(model.acq.tax, 2) + '억원 → 매입원가 ' + eok(model.acq.total, 2) + '억원' });
    } else {
      badges.push({ level: 'warn', html: '<b>매입원가 미확인</b> — 01 시트 ACQ_PRICE(매입가)를 입력하면 추정 수익률·민감도가 산출됩니다(현재 2페이지 보류).' });
    }
    /* 누락 필드 */
    var miss = [];
    if (n) {
      var hasNet = rows.some(function (r) { return r.netM2 != null || r.netPy != null; });
      var hasDep = rows.some(function (r) { return r.depTotal != null || r.depPy != null; });
      var hasRent = rows.some(function (r) { return r.rentMo != null || r.rentPy != null; });
      var hasPeriod = rows.some(function (r) { return r.expire; });
      var hasState = rows.some(function (r) { return r.state; });
      if (!hasNet) miss.push('전용면적(전용률 미표시)');
      if (!hasDep) miss.push('보증금');
      if (!hasRent) miss.push('임대료');
      if (!hasPeriod) miss.push('만기');
      if (!hasState) miss.push('상태');
      if (!leaseAnyRentRow(rows)) miss.push('임대 행 없음');
    }
    if (!kv.ASSET_NAME) miss.push('자산명(ASSET_NAME)');
    if (!kv.ADDRESS) miss.push('소재지(ADDRESS)');
    if (model.asset.gfaPy == null) miss.push('연면적(GFA_PY)');
    if (!kv.AS_OF) miss.push('기준일(AS_OF)');
    if (!kv.ACQ_PRICE) miss.push('매입가(ACQ_PRICE)');
    if (kv.RF_MONTHS == null && !rows.some(function (r) { return r.rf != null; })) miss.push('렌트프리(RF_MONTHS)');
    if (kv.OTHER_INCOME == null) miss.push('기타수입(OTHER_INCOME)');
    if (miss.length) badges.push({ level: n ? 'warn' : 'info', html: '<b>누락 필드 ' + miss.length + '개</b> — ' + esc(miss.join(' · ')) });
    else badges.push({ level: 'ok', html: '<b>필수 필드 입력 완료</b>' });

    /* 정합성 경고 */
    if (n) {
      var badConv = 0;
      rows.forEach(function (r) {
        if (r.leaseM2 != null && r.leasePy != null && Math.abs(r.leaseM2 - r.leasePy * PYE) > 0.6) badConv++;
      });
      if (badConv) badges.push({ level: 'warn', html: '<b>면적 단위 확인</b> — ㎡·평 환산이 맞지 않는 행 ' + badConv + '건 (㎡ ↔ 평 열이 바뀌었을 수 있음 — 열 매핑 확인)' });
      var over = rows.filter(function (r) { return r.eff != null && r.eff > 1.0001; }).length;
      if (over) badges.push({ level: 'warn', html: '<b>전용률 100% 초과 ' + over + '건</b> — 전용·임대면적 입력 확인' });
      if (!rows.some(function (r) { return r.expire; })) badges.push({ level: 'warn', html: '<b>만기일 없음</b> — 임대차 조건(만기) 미표시' });
      if (!rows.some(function (r) { return r.tenant; })) badges.push({ level: 'warn', html: '<b>임차인 미입력</b> — 렌트롤 임차인 열을 매핑하세요' });
    }
    if (extra && extra.warnings) extra.warnings.forEach(function (w) { badges.push({ level: 'warn', html: esc(w) }); });
    return badges;
  }
  function leaseAnyRentRow(rows) { return rows.some(function (r) { return r.state === '임대'; }); }

  /* ── 렌더 헬퍼 ─────────────────────────────────────────────────────────── */
  function miss(v, cls) { return isBlank(v) ? '<span class="nblf-miss">미확인</span>' : esc(v); }
  function kvRow(label, htmlVal) { return '<tr><th>' + esc(label) + '</th><td>' + htmlVal + '</td></tr>'; }

  function heatColor(v, min, max) {
    if (v == null) return '#F3F5F8';
    if (max == null || min == null || max - min < 1e-9) return '#FFF7E0';
    var t = (v - min) / (max - min);
    var lo = [248, 225, 222], mid = [255, 247, 224], hi = [216, 238, 220];
    var a, b, u;
    if (t < 0.5) { a = lo; b = mid; u = t / 0.5; } else { a = mid; b = hi; u = (t - 0.5) / 0.5; }
    var c = [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * u); });
    return 'rgb(' + c.join(',') + ')';
  }

  function tenantDisplay(t, idx, showTenants) {
    if (isBlank(t)) return showTenants ? '' : '';
    if (showTenants) return t;
    return '';
  }

  function renderPage1(model, st) {
    var a = model.asset, t = model.tot, r = model.rent, kv = model.kv;
    var showTenants = st.ui.showTenants !== false;
    var rows = model.rows;
    var asOf = a.asOf || '';
    var headline = a.marketTitle || ((a.name || '자산명 미입력') + (t.leasedPy ? ' — 임대 ' + n2(t.leasedPy) + '평 (' + n2(t.leasedM2) + '㎡)' : ' — 임대 현황'));
    var introBits = [];
    if (a.marketIntro) introBits.push(esc(a.marketIntro));
    else {
      if (a.address) introBits.push(esc(a.address));
      if (a.zoning) introBits.push(esc(a.zoning));
      if (a.dock) introBits.push(esc(a.dock));
    }
    if (r.tenants.length) introBits.push(showTenants ? ('임차인 ' + esc(r.tenants.join(', '))) : '임차인 비공개');
    if (r.expireMain) introBits.push('만기 ' + esc(r.expireMain));

    /* KPI 5 */
    var mk = [];
    mk.push('<div class="nblf-kpi"><div class="k">임대율</div><div class="v">' + (r.occ != null ? (r.occ * 100).toFixed(1) + '<small>%</small>' : '—') + '</div><div class="s">공실 ' + n2(t.vacantPy) + '평 · ' + t.vacantN + '건' + (r.contract != null && r.contract < 0.999 ? ' · 계약률 ' + pct(r.contract, 1) : '') + '</div></div>');
    mk.push('<div class="nblf-kpi"><div class="k">임대면적</div><div class="v">' + n2(t.leasedPy) + '<small>평</small></div><div class="s">' + n2(t.leasedM2) + '㎡ · 총 ' + n2(t.totalPy) + '평</div></div>');
    mk.push('<div class="nblf-kpi"><div class="k">가중평균 임대료 (명목)</div><div class="v">' + nInt(r.wavg) + '<small>원/평·월</small></div><div class="s">임대면적 가중평균</div></div>');
    mk.push('<div class="nblf-kpi"><div class="k">월 명목임대료</div><div class="v">' + (t.monthly ? eok(t.monthly, 2) + '<small>억원</small>' : '—') + '</div><div class="s">' + won(t.monthly) + '원 · 연 ' + eok(r.annual, 2) + '억</div></div>');
    mk.push('<div class="nblf-kpi"><div class="k">만기 · 임대차 조건</div><div class="v">' + (r.expireMain ? esc(r.expireMain) : '—') + '</div><div class="s">RF ' + r.rfMonths + '개월' + (r.escRate != null ? ' · 연 ' + (r.escRate * 100).toFixed(2) + '%' : '') + (r.tenants.length === 1 ? ' · 단일 임차인' : '') + '</div></div>');
    var kpiHtml = '<section class="nblf-kpis">' + mk.join('') + '</section>';

    /* Stacking Plan */
    var maxPy = 0; rows.forEach(function (x) { if (x.state !== '전대' && x.leasePy != null && x.leasePy > maxPy) maxPy = x.leasePy; });
    var stRows = rows.map(function (x) {
      if (x.state === '전대' && x.leasePy == null) return '';
      var w = (maxPy > 0 && x.leasePy != null) ? Math.max(1.5, Math.min(100, x.leasePy / maxPy * 100)) : 0;
      var cls = x.state === '임대' ? 'nblf-st-leased' : (x.state === '공실' ? 'nblf-st-vacant' : (x.state === '예정' ? 'nblf-st-planned' : 'nblf-st-sublet'));
      var lab = '';
      if (!showTenants && x.tenant) lab = '';
      else lab = x.tenant || (x.state === '공실' ? '공실' : '');
      var lab2 = [x.seg, lab].filter(Boolean).join(' · ');
      if (x.state === '전대') lab2 = '전대 · ' + x.tenant + ' (' + n2(x.leasePy) + '평)';
      return '<div class="nblf-strow"><div class="nblf-stfl">' + esc(floorLabel(x.floor)) + '</div>' +
        '<div class="nblf-sttrack"><div class="nblf-stbar ' + cls + '" style="width:' + w.toFixed(1) + '%" title="' + esc(floorLabel(x.floor) + ' ' + (x.seg || '') + ' · ' + x.state + ' · ' + n2(x.leasePy) + '평') + '">' + (w > 38 ? '<span>' + esc(showTenants ? (x.tenant || x.seg || x.state) : (x.seg || x.state)) + '</span>' : '') + '</div></div>' +
        '<div class="nblf-stlab">' + esc(showTenants ? lab2 : (x.seg || x.state)) + '</div>' +
        '<div class="nblf-starea">' + n2(x.leasePy) + '평</div></div>';
    }).join('');
    var legend = '<div class="nblf-legend"><span><i style="background:var(--nblf-blue)"></i>임대</span><span><i style="background:var(--nblf-blue2)"></i>예정(계약 후 인도 전)</span><span><i style="background:repeating-linear-gradient(135deg,#EEF1F5 0 5px,#DCE2EA 5px 7px);border:1px solid #C6CED9"></i>공실</span><span><i style="background:var(--nblf-gold)"></i>전대(집계 제외)</span><span>막대 길이 = 최대 층 면적 대비 비율</span></div>';
    var stackHtml = '<div class="nblf-sec"><h2>층별 Stacking Plan <span class="nblf-sub">층별 면적 · 임차인 · 공실 현황' + (asOf ? ' · 기준일 ' + esc(asOf) : '') + '</span></h2>' +
      (rows.length ? '<div class="nblf-stack">' + stRows + '</div>' + legend : '<div class="nblf-empty" style="width:auto"><b>렌트롤 데이터가 없습니다</b>위에서 엑셀(.xlsx)·CSV(.csv)를 업로드하거나 샘플을 불러오세요.</div>') + '</div>';

    /* 자산 개요 스펙 */
    var spec = [];
    if (a.address) spec.push(kvRow('소재지', esc(a.address)));
    if (a.floors || a.completion) spec.push(kvRow('규모 · 준공', esc([a.floors, a.completion ? a.completion + ' 준공' : ''].filter(Boolean).join(' · '))));
    if (a.sitePy != null) spec.push(kvRow('대지면적', n2(a.sitePy) + '평 (' + n2(a.siteM2) + '㎡)'));
    if (a.gfaPy != null) spec.push(kvRow('연면적', n2(a.gfaPy) + '평 (' + n2(a.gfaM2) + '㎡)' + (a.bcr != null || a.far != null ? ' · 건폐율 ' + a.bcr + '% · 용적률 ' + a.far + '%' : '')));
    if (a.zoning) spec.push(kvRow('용도지역', esc(a.zoning) + (a.jimok ? ' · ' + esc(a.jimok) : '')));
    if (a.structure) spec.push(kvRow('구조', esc(a.structure)));
    if (a.dock) spec.push(kvRow('도크 · 접안', esc(a.dock)));
    if (a.power) spec.push(kvRow('전력', esc(a.power)));
    if (a.clearHeight) spec.push(kvRow('층고', esc(a.clearHeight)));
    if (a.parking) spec.push(kvRow('주차', esc(a.parking)));
    if (a.elevator) spec.push(kvRow('승강기', esc(a.elevator)));
    if (a.road) spec.push(kvRow('접도', esc(a.road)));
    if (a.owner) spec.push(kvRow('소유 · 운용', esc(a.owner)));
    var half = Math.ceil(spec.length / 2);
    var specHtml = '<div class="nblf-card"><h2>자산 개요 <span class="nblf-sub">건물 스펙</span></h2>' +
      (spec.length ? '<div class="nblf-kv2"><table class="nblf-kv">' + spec.slice(0, half).join('') + '</table><table class="nblf-kv">' + spec.slice(half).join('') + '</table></div>' : '<p class="nblf-tblnote">건물 스펙 미입력 — 01 시트에서 입력하세요.</p>') + '</div>';

    /* Rent Roll 표 */
    var trs = rows.map(function (x) {
      var rowCls = x.state === '전대' ? 'nblf-row-sublet' : (x.state === '공실' ? 'nblf-row-vac' : '');
      var period = (x.start ? '<span style="display:block">' + esc(x.start.slice(0, 10)) + '</span>' : '') + (x.expire ? '<span style="display:block">' + (x.start ? '~ ' : '') + esc(x.expire.slice(0, 10)) + '</span>' : '');
      var rfc = (x.rf != null ? 'RF ' + (Math.round(x.rf * 10) / 10) + '개월' : '') + (x.esc != null ? (x.rf != null ? ' · ' : '') + (x.esc * 100).toFixed(2) + '%/년' : '');
      var tn = showTenants ? (x.tenant || '') : (x.tenant ? '비공개' : '');
      return '<tr class="' + rowCls + '">' +
        '<td class="c nblf-strong">' + esc(floorLabel(x.floor)) + '</td>' +
        '<td class="l">' + esc(x.seg || '') + (x.temp && x.temp !== x.seg ? '<span class="nblf-tblnote" style="display:block;margin:0">' + esc(x.temp) + '</span>' : '') + '</td>' +
        '<td class="l">' + esc(tn) + '</td>' +
        '<td class="c"><span class="nblf-tag ' + esc(x.state) + '">' + esc(x.state) + '</span></td>' +
        '<td>' + n2(x.leasePy) + '</td>' +
        '<td>' + (x.netPy != null ? n2(x.netPy) : '<span class="nblf-miss">—</span>') + '</td>' +
        '<td>' + (x.eff != null ? (x.eff * 100).toFixed(1) + '%' : '—') + '</td>' +
        '<td>' + (x.depPy != null ? nInt(x.depPy) : '—') + '</td>' +
        '<td>' + (x.depTotal != null ? nInt(x.depTotal) : '—') + '</td>' +
        '<td>' + (x.rentPy != null ? nInt(x.rentPy) : '—') + '</td>' +
        '<td class="nblf-strong">' + (x.rentMo != null ? nInt(x.rentMo) : '—') + '</td>' +
        '<td class="c">' + (period || '—') + '</td>' +
        '<td class="c">' + (rfc ? esc(rfc) : '—') + '</td>' +
        '</tr>';
    }).join('');
    var totRow = '<tr class="nblf-row-total"><td class="c">합계</td><td class="l">임대 ' + t.leasedN + ' · 공실 ' + t.vacantN + ' · 예정 ' + t.plannedN + (t.subletN ? ' · 전대 ' + t.subletN : '') + '</td><td></td><td></td>' +
      '<td>' + n2(t.leasedPy) + '</td><td>' + n2(t.netPy) + '</td><td>' + (r.netRatio != null ? (r.netRatio * 100).toFixed(1) + '%' : '—') + '</td>' +
      '<td>' + (r.depPerPy != null ? nInt(r.depPerPy) : '—') + '</td><td>' + nInt(t.deposit) + '</td>' +
      '<td>' + (r.wavg != null ? nInt(r.wavg) : '—') + '</td><td>' + nInt(t.monthly) + '</td><td class="c">—</td><td class="c">—</td></tr>';
    var rrHtml = '<div class="nblf-sec"><h2>층별 임대현황 · Rent Roll <span class="nblf-sub">' + (asOf ? '기준일 ' + esc(asOf) + ' · ' : '') + '면적 평, 금액 원 · 전대 행은 임대율 집계 제외</span></h2>' +
      '<div class="nblf-tw"><div class="nblf-swipe">← 표를 좌우로 넘겨서 보세요 →</div>' +
      (rows.length ? '<table class="nblf-tbl"><thead><tr><th class="c">층</th><th class="l">구획</th><th class="l">임차인</th><th class="c">상태</th><th>임대면적<br>(평)</th><th>전용면적<br>(평)</th><th>전용률</th><th>보증금<br>(원/평)</th><th>보증금 합계<br>(원)</th><th>임대료<br>(원/평·월)</th><th>월 임대료<br>합계(원)</th><th class="c">계약기간</th><th class="c">렌트프리·상승</th></tr></thead><tbody>' + trs + totRow + '</tbody></table>'
        : '<p class="nblf-tblnote">렌트롤 미입력 — 02 시트를 채우거나 파일을 업로드하세요.</p>') + '</div>' +
      (rows.some(function (x) { return x.state === '전대'; }) ? '<p class="nblf-tblnote">※ 전대 행은 임대율·총면적 집계에서 제외됩니다. 금액은 반올림(원/평 × 평)으로 원문과 ±0.01% 내 차이가 날 수 있습니다.</p>' : '<p class="nblf-tblnote">※ 보증금·월 임대료 합계는 원/평 × 면적(평) 반올림 기준입니다.</p>') +
      '</div>';

    /* 공실·임대율 요약 */
    var camsTxt = r.cams.length ? r.cams.join(' / ') : '';
    var sumItems = [
      ['총 임대가능면적', n2(t.totalPy) + '<small>평</small>', n2(t.totalM2) + '㎡', ''],
      ['임대면적', n2(t.leasedPy) + '<small>평</small>', n2(t.leasedM2) + '㎡ · ' + t.leasedN + '개 구획', ''],
      ['공실면적', n2(t.vacantPy) + '<small>평</small>', n2(t.vacantM2) + '㎡ · ' + t.vacantN + '건', ''],
      ['예정 (계약 후 인도 전)', n2(t.plannedPy) + '<small>평</small>', t.plannedN + '건', ''],
      ['임대율', pct(r.occ, 1), '공실률 ' + pct(r.vac, 1) + ' · 계약률 ' + pct(r.contract, 1), 'hl'],
      ['평균 전용률', r.netRatio != null ? (r.netRatio * 100).toFixed(1) + '<small>%</small>' : '—', '전용 ' + n2(t.netPy) + '평', ''],
      ['가중평균 임대료', nInt(r.wavg) + '<small>원/평·월</small>', '명목 기준', ''],
      ['월 명목임대료', nInt(t.monthly) + '<small>원</small>', '연 ' + nInt(r.annual) + '원', ''],
      ['연 실질임대료 (RF 반영)', nInt(r.annualEff) + '<small>원</small>', 'RF 연 ' + r.rfMonths + '개월 차감 ' + nInt(r.rfLoss) + '원', 'hl'],
      ['총 보증금', nInt(t.deposit) + '<small>원</small>', '평당 ' + nInt(r.depPerPy) + '원', ''],
      ['전대면적 (별도 · 집계 제외)', n2(t.subletPy) + '<small>평</small>', t.subletN + '건', ''],
      ['관리비', camsTxt || '—', camsTxt ? '임대차 조건 기준' : '관리비 미입력', '']
    ];
    var sumHtml = '<div class="nblf-sec"><h2>공실 · 임대율 요약 <span class="nblf-sub">렌트롤 자동 계산</span></h2><div class="nblf-sumgrid">' +
      sumItems.map(function (it) { return '<div class="nblf-sum ' + it[3] + '"><div class="k">' + esc(it[0]) + '</div><div class="v">' + it[1] + '</div><div class="s">' + esc(it[2]) + '</div></div>'; }).join('') +
      '</div></div>';

    /* 입지 · 임대조건 불릿 */
    var loc = a.locNotes.slice();
    if (a.address) loc.unshift(a.address + (a.owner ? ' · 소유 ' + a.owner : ''));
    if (!loc.length) loc.push('입지 메모 미입력 (01 시트 LOC_NOTE_1~3)');
    var cond = [];
    if (r.expireMain) cond.push('만기 ' + r.expireMain + (rows.some(function (x) { return x.expire; }) ? ' (렌트롤 세부 만기 참조)' : ''));
    cond.push('렌트프리 연 ' + r.rfMonths + '개월' + (r.escRate != null ? ' · 임대료 상승 연 ' + (r.escRate * 100).toFixed(2) + '%' : ''));
    if (r.wavg != null) cond.push('명목 임대료 ' + nInt(r.wavg) + '원/평·월 (가중평균) · 보증금 ' + nInt(t.deposit) + '원');
    if (camsTxt) cond.push('관리비 ' + camsTxt);
    if (r.tenants.length) cond.push(showTenants ? '임차인 ' + r.tenants.join(', ') : '임차인 비공개(외부 배포용)');
    cond.push('임대율 ' + pct(r.occ, 1) + ' · 공실 ' + n2(t.vacantPy) + '평');
    var bulletsHtml = '<div class="nblf-grid2">' +
      '<div class="nblf-card"><h2>입지 · 접근성</h2><ul class="nblf-ul">' + loc.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="nblf-card"><h2>임대 조건 요약</h2><ul class="nblf-ul">' + cond.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div></div>';

    /* 문의처 */
    var brand = st.o && st.o.brand != null ? st.o.brand : a.contactBrand;
    var cname = st.o && st.o.name != null ? st.o.name : a.contactName;
    var cinfo = st.o && st.o.info != null ? st.o.info : a.contactInfo;
    var contactHtml = '<div class="nblf-contact">' +
      (brand ? '<div class="nblf-cbrand"><small>LEASING CONTACT</small>' + esc(brand) + '</div>' : '<div class="nblf-cbrand"><small>LEASING CONTACT</small>임대 문의</div>') +
      '<div class="nblf-cslot"><div class="k">담당자</div><div class="v' + (cname ? '' : ' mut') + '">' + (cname ? esc(cname) : '문의처 슬롯 미입력 — 양식 CONTACT_NAME') + '</div></div>' +
      '<div class="nblf-cslot"><div class="k">연락처</div><div class="v' + (cinfo ? '' : ' mut') + '">' + (cinfo ? esc(cinfo) : '문의처 슬롯 미입력 — 양식 CONTACT_INFO') + '</div></div></div>';

    var src = a.sourceNote || ('기준일 ' + (asOf || '미입력') + (a.asOfProposal ? ' · 제안서 ' + a.asOfProposal : ''));
    var srcHtml = '<div class="nblf-src"><b>' + esc(src) + '</b><br>본 자료는 임대 마케팅 정보 제공 목적으로 작성되었으며 투자 권유·청약 권유가 아닙니다. 면적·임대조건·금액은 기준일 현재 확인된 자료 기준으로, 실사·계약 체결 시 달라질 수 있습니다.</div>';

    return '<article class="nblf-sheet nblf-p1" data-page="1">' +
      '<header class="nblf-head"><div class="nblf-headtop"><div class="nblf-eyebrow">LEASING FLYER · 임대 마케팅용</div><div class="nblf-asof">' + (asOf ? '기준일 ' + esc(asOf) : '기준일 미입력') + '</div></div>' +
      '<h1 class="nblf-h1">' + esc(a.name || '자산명 미입력') + (headline !== (a.name || '자산명 미입력') ? '<span class="nblf-dash">—</span>' + esc(headline.indexOf((a.name || '') + ' — ') === 0 ? headline.slice((a.name || '').length + 3) : headline) : '') + '</h1>' +
      '<p class="nblf-intro">' + introBits.join(' · ') + '</p></header>' +
      kpiHtml + stackHtml + '<div class="nblf-sec">' + specHtml + '</div>' + rrHtml + sumHtml + bulletsHtml + contactHtml + srcHtml + '</article>';
  }

  function renderPage2(model, st) {
    var a = model.asset, acq = model.acq, noi = model.noi, lev = model.lev, t = model.tot, r = model.rent, sens = model.sens;
    var head = '<header class="nblf-head"><div class="nblf-intbadge">내부 검토용 — 외부 배포 금지</div>' +
      '<div class="nblf-headtop"><div class="nblf-eyebrow">INTERNAL REVIEW · 매입원가 기준 추정 수익률</div><div class="nblf-asof">단순 추정 · 투자 권유 아님</div></div>' +
      '<h1 class="nblf-h1">' + esc(a.name || '자산명 미입력') + '<span class="nblf-dash">—</span>매입원가 기준 추정 수익률</h1>' +
      '<p class="nblf-intro">' + (model.hasAcq ? ('매입가 ' + eok(acq.price, 0) + '억원' + (acq.acqDate ? ' (' + esc(acq.acqDate) + ' 취득)' : '') + ' + 취득세 ' + eok(acq.tax, 2) + '억원 + 부대비용 ' + eok(acq.misc, 2) + '억원 + CAPEX ' + eok(acq.capex, 2) + '억원 → 매입원가 ' + eok(acq.total, 2) + '억원' + (acq.perPy ? ' (평당 ' + nInt(acq.perPy) + '원)' : '')) : '매입원가 미입력 — 01 시트 ACQ_PRICE(매입가)를 입력하면 추정 수익률이 산출됩니다.') + '</p></header>';

    if (!model.hasAcq) {
      return '<article class="nblf-sheet nblf-p2 nblf-internal" data-page="2">' + head +
        '<div class="nblf-card" style="border-left:4px solid var(--nblf-gold)"><h2>추정 수익률 산출 보류</h2>' +
        '<p class="nblf-tblnote" style="font-size:12.5px">업로드한 자료에서 <b>매입원가(매입가·취득가액)</b>를 찾지 못했습니다. 표준양식 01 시트의 <b>ACQ_PRICE</b>(매입가, 원)와 필요 시 ACQ_TAX_RATE·ACQ_MISC·CAPEX를 입력한 뒤 다시 업로드하면 Going-in Cap Rate · 실질 Cap Rate(RF 반영) · DSCR · Cash-on-Cash · 민감도 표가 자동 산출됩니다.</p>' +
        '<p class="nblf-tblnote">현재 렌트롤 기준: 임대율 ' + pct(r.occ, 1) + ' · 연 명목임대료 ' + eok(r.annual, 2) + '억원 · 연 실질임대료(RF ' + r.rfMonths + '개월) ' + eok(r.annualEff, 2) + '억원 · 실질 NOI(추정) ' + eok(noi.noiEff, 2) + '억원 — 매입원가 입력 시 Cap Rate 산출 가능.</p></div>' +
        '<div class="nblf-src">' + esc(a.sourceNote || ('기준일 ' + (a.asOf || '미입력'))) + '</div></article>';
    }

    var k = [];
    k.push(['Going-in Cap (명목)', capV(noi.capNom), 'NOI ' + eok(noi.noiNom, 2) + '억 ÷ 매입원가 ' + eok(acq.total, 2) + '억']);
    k.push(['실질 Cap (RF 반영)', capV(noi.capEff), 'NOI ' + eok(noi.noiEff, 2) + '억 ÷ 매입원가 ' + eok(acq.total, 2) + '억']);
    k.push(['실질 NOI (연간)', eok(noi.noiEff, 2) + '<small>억원</small>', 'EGI ' + eok(noi.egi, 2) + '억 − OPEX ' + eok(noi.opexUsed, 2) + '억']);
    k.push(['FCF (차입 전)', eok(noi.fcf, 2) + '<small>억원</small>', '실질 NOI − CapEx ' + eok(noi.capexAnn, 2) + '억']);
    k.push(['DSCR', lev.dscr != null ? lev.dscr.toFixed(2) + '<small>x</small>' : '—', lev.ds ? '연 부채서비스 ' + eok(lev.ds, 2) + '억원' : '차입 가정 미입력']);
    k.push(['Cash-on-Cash', lev.coc != null ? (lev.coc * 100).toFixed(2) + '<small>%</small>' : '—', lev.equity ? '에쿼티 ' + eok(lev.equity, 2) + '억원 · 배당·세전' : '차입 가정 미입력']);
    var kpi = '<section class="nblf-kpis k6">' + k.map(function (x) {
      return '<div class="nblf-kpi"><div class="k">' + esc(x[0]) + '</div><div class="v">' + x[1] + '</div><div class="s">' + esc(x[2]) + '</div></div>';
    }).join('') + '</section>';

    function step(label, val, cls) { return '<div class="nblf-linestep ' + (cls || '') + '"><span>' + esc(label) + '</span><span class="v">' + val + '</span></div>'; }
    var bridge = '<div class="nblf-card"><h2>1년차 수익 구조 <span class="nblf-sub">연 환산 · 원/억원</span></h2>' +
      step('연 명목임대료 (가중평균 ' + nInt(r.wavg) + '원/평·월 × ' + n2(t.leasedPy) + '평 × 12)', eok(r.annual, 2)) +
      step('(−) 렌트프리 손실 (연 ' + r.rfMonths + '개월)', '−' + eok(r.rfLoss, 2), 'minus') +
      step('(=) 연 실질임대료', eok(r.annualEff, 2), 'sum') +
      step('(+) 기타수입 (주차·기타)', '+' + eok(noi.other, 2)) +
      step('(=) EGI (유효총수입)', eok(noi.egi, 2), 'sum') +
      step('(−) OPEX (' + (noi.mode === '연간금액 입력' ? '연간금액 입력' : 'EGI × ' + (noi.opexRatio * 100).toFixed(1) + '%') + ')', '−' + eok(noi.opexUsed, 2), 'minus') +
      step('(=) 실질 NOI (RF 반영)', eok(noi.noiEff, 2) + '억원', 'total') +
      step('(참고) 명목 NOI (RF 미반영)', eok(noi.noiNom, 2) + '억원') +
      step('(−) 연간 CapEx', '−' + eok(noi.capexAnn, 2), 'minus') +
      step('(=) FCF (차입 전)', eok(noi.fcf, 2) + '억원', 'sum') +
      '<p class="nblf-tblnote">NOI 수익률 ' + (noi.noiPerPy != null ? nInt(noi.noiPerPy) + '원/평·년' : '—') + ' · 매입원가 평당 ' + (acq.perPy ? nInt(acq.perPy) + '원' : '—') + ' · 실질 NOI ÷ 매입가만(참고) ' + capV(noi.capEffPrice) + '</p></div>';

    var acqBlock = '<div class="nblf-card"><h2>매입원가 구조 <span class="nblf-sub">취득 원본 기준</span></h2>' +
      step('매입가 (취득가액' + (acq.acqDate ? ' · ' + esc(acq.acqDate) : '') + ')', eok(acq.price, 2) + '억원') +
      step('(+) 취득세 (' + (acq.taxRate != null ? (acq.taxRate * 100).toFixed(2) + '%' : '—') + ')', '+' + eok(acq.tax, 2) + '억원') +
      step('(+) 취득부대비용', '+' + eok(acq.misc, 2) + '억원') +
      step('(+) CAPEX', '+' + eok(acq.capex, 2) + '억원') +
      step('(=) 매입원가 합계', eok(acq.total, 2) + '억원', 'total') +
      step('매입원가 (평당)', acq.perPy ? nInt(acq.perPy) + '원/평' : '—') +
      '<h2 style="margin-top:12px">차입 가정 <span class="nblf-sub">입력값 기준 — 계산 예시 포함</span></h2>' +
      step('차입금액 (' + esc(lev.mode) + (lev.mode === 'LTV 적용' && lev.ltv != null ? ' ' + (lev.ltv * 100).toFixed(1) + '%' : '') + ')', lev.loan != null ? eok(lev.loan, 2) + '억원' : '—') +
      step('에쿼티 (자기자본)', lev.equity != null ? eok(lev.equity, 2) + '억원' : '—') +
      step('연간 부채서비스 (' + esc(lev.type) + (lev.rate != null ? ' · ' + (lev.rate * 100).toFixed(2) + '%' : '') + (lev.term != null ? ' · ' + lev.term + '년' : '') + ')', lev.ds != null ? eok(lev.ds, 2) + '억원' : '—') +
      '<p class="nblf-tblnote">※ 차입 가정(LTV·금리·기간)은 입력값 기준의 계산 예시이며 실제 차입조건이 아닙니다. 비워 두면 DSCR·Cash-on-Cash는 "—"로 표시됩니다.</p></div>';

    var sensRows = sens.occ.map(function (o, ri) {
      var tds = sens.adj.map(function (a2, ci) {
        var v = sens.grid[ri][ci];
        var isBase = (ri === 3 && ci === 1);
        if (v == null) return '<td class="na">—</td>';
        return '<td class="' + (isBase ? 'base' : '') + '" style="background:' + heatColor(v, sens.min, sens.max) + '">' + (v * 100).toFixed(2) + '%</td>';
      }).join('');
      return '<tr><td class="rh">임대율 ' + Math.round(o * 100) + '%</td>' + tds + '</tr>';
    }).join('');
    var sensHtml = '<div class="nblf-sec"><h2>민감도 표 — 추정 실질 Cap Rate <span class="nblf-sub">임대율 70/80/90/100% × 임대료 −10/0/+10% · 매입원가 기준 · RF 반영</span></h2>' +
      '<table class="nblf-sens"><thead><tr><th class="rh">임대율 ↓ / 임대료 →</th><th>−10%</th><th>기준 (0%)</th><th>+10%</th></tr></thead><tbody>' + sensRows + '</tbody></table>' +
      '<p class="nblf-tblnote">산출식: [ 총 임대가능면적(평) × 임대율 × 가중평균 임대료 × (1 + 임대료 조정) × 12 × (12 − RF 개월)/12 + 기타수입 − OPEX ] ÷ 매입원가. 임대율 변동 시 OPEX·기타수입은 기준값 고정(보수적), 1년차 기준(상승률 미반영).</p></div>';

    /* 가정·출처 표 */
    var kv = model.kv;
    var rowsA = ASSUME_DEFS.filter(function (d) { return kv[d[0]] !== undefined && String(kv[d[0]]).trim() !== ''; }).map(function (d) {
      var v = kv[d[0]], disp;
      if (d[2] === 'won') disp = eok(num(v), 2) + '억원 (' + won(num(v)) + '원)';
      else if (d[2] === 'pct') { var n = num(v); if (n != null && n > 1) n = n / 100; disp = n != null ? (n * 100).toFixed(2) + '%' : esc(v); }
      else if (d[2] === 'n') disp = esc(v);
      else disp = esc(v);
      var meta = (st.meta || {})[d[0]] || {};
      return '<tr><td>' + esc(d[1]) + ' <span class="nblf-tblnote" style="display:inline">' + esc(d[0]) + '</span></td><td class="r">' + disp + '</td><td>' + gradeChip(meta.grade || d[3]) + '</td><td>' + esc(meta.src || '') + (meta.asof ? ' · ' + esc(meta.asof) : '') + '</td></tr>';
    }).join('');
    if (kv.ACQ_PRICE !== undefined) {
      var m0 = (st.meta || {})['ACQ_PRICE'] || {};
      rowsA = '<tr><td>매입가(취득가액) <span class="nblf-tblnote" style="display:inline">ACQ_PRICE' + (m0.asof ? ' · 취득일 ' + esc(m0.asof) : '') + '</span></td><td class="r">' + eok(acq.price, 2) + '억원 (' + won(acq.price) + '원)</td><td>' + gradeChip(m0.grade || '입력값') + '</td><td>' + esc(m0.src || '') + '</td></tr>' + rowsA;
    }
    var assumeHtml = '<div class="nblf-sec"><h2>가정 · 출처 <span class="nblf-sub">업로드 양식의 입력값과 등급</span></h2>' +
      (rowsA ? '<div class="nblf-tw"><div class="nblf-swipe">← 표를 좌우로 넘겨서 보세요 →</div><table class="nblf-assume"><thead><tr><th>항목</th><th style="text-align:right">값</th><th>등급</th><th>출처</th></tr></thead><tbody>' + rowsA + '</tbody></table></div>' : '<p class="nblf-tblnote">가정 입력값 없음 — 04 시트에서 입력하세요.</p>') + '</div>';

    var disc = '<div class="nblf-src"><b>본 수익률은 업로드 양식의 입력 가정에 따른 단순 추정치</b>로, 실제 세무·차입·임대조건에 따라 달라지며 투자 권유·가격 제시가 아닙니다. 매입원가는 자산 취득 원가(취득세·부대비용·CAPEX 포함) 기준이며 현 시세 기준 수익률과 다릅니다. · ' + esc(a.sourceNote || ('기준일 ' + (a.asOf || '미입력'))) + ' · 내부 검토용 — 외부 배포 금지</div>';

    return '<article class="nblf-sheet nblf-p2 nblf-internal" data-page="2">' + head + kpi +
      '<div class="nblf-bridge">' + bridge + acqBlock + '</div>' + sensHtml + assumeHtml + disc + '</article>';
  }
  function capV(x) { return x != null ? (x * 100).toFixed(2) + '<small>%</small>' : '—'; }
  function gradeChip(g) {
    g = String(g || '');
    var cls = /^A/.test(g) ? 'gA' : (/^B/.test(g) ? 'gB' : 'gX');
    return '<span class="nblf-grade ' + cls + '">' + esc(g || '—') + '</span>';
  }

  /* ── 모듈 UI ───────────────────────────────────────────────────────────── */
  function mount(root, opts) {
    opts = opts || {};
    var storageKey = opts.storageKey || STORAGE_KEY_DEFAULT;
    var S = {
      kv: {}, meta: {}, rows: [], fileName: '', savedAt: '',
      ui: { internal: true, showTenants: true, openMap: false },
      o: { brand: null, name: null, info: null },
      source: null   /* {tables, tableIdx, mapping, flags, headers, fileName} */
    };
    root.classList.add('nblf-root');
    root.innerHTML =
      '<div class="nblf-toolbar">' +
      '  <div class="nblf-tbrow"><span class="nblf-tb-title">NBL · 임대현황 플라이어</span><span class="nblf-tb-stat" data-el="stat">렌트롤 파일을 올리면 플라이어가 바로 만들어집니다.</span><span class="nblf-sp"></span>' +
      '    <button type="button" class="nblf-btn gold" data-act="sample">김포 고촌 KMTC 샘플 불러오기</button>' +
      '    <button type="button" class="nblf-btn line" data-act="csvsample">샘플 CSV 내려받기</button>' +
      '    <button type="button" class="nblf-btn line" data-act="export">JSON 내보내기</button>' +
      '    <button type="button" class="nblf-btn line" data-act="clear">임시 저장 비우기</button>' +
      '    <button type="button" class="nblf-btn pri" data-act="print">🖨 인쇄 / PDF 저장</button>' +
      '  </div>' +
      '  <div class="nblf-drop" data-el="drop">' +
      '    <div class="nblf-dropmain"><div class="nblf-dropt">렌트롤 · 임대차 현황 파일을 여기에 끌어다 놓으세요 (드래그앤드롭)</div>' +
      '      <div class="nblf-drops">지원: 표준양식 .xlsx(01·02·샘플 시트) · 임대현황 시트 .xlsx · .csv · 내보낸 .json — 열 이름이 달라도 헤더 자동 매핑 후 수동으로 고칠 수 있습니다.</div></div>' +
      '    <div class="nblf-dropacts"><button type="button" class="nblf-btn pri" data-act="pick">📂 파일 선택</button>' +
      '      <input type="file" data-el="file" accept=".xlsx,.csv,.json,text/csv,application/json" multiple style="display:none"></div>' +
      '  </div>' +
      '  <div class="nblf-notice"><b>로컬 미리보기</b> — 서버 저장이 없는 브라우저 로컬 화면입니다. 업로드·매핑 결과는 이 브라우저의 localStorage에만 임시 저장되며 외부로 전송되지 않습니다.</div>' +
      '  <div class="nblf-msg" data-el="msg"></div>' +
      '  <div class="nblf-badges" data-el="badges"></div>' +
      '  <div class="nblf-map" data-el="map" style="display:none"></div>' +
      '  <div class="nblf-tbrow"><label class="nblf-chk on" data-el="chkInternal"><input type="checkbox" checked data-ui="internal"> 수익률 섹션 포함 <span style="font-weight:500;color:var(--nblf-cap)">(내부 검토용)</span></label>' +
      '    <label class="nblf-chk on" data-el="chkTenants"><input type="checkbox" checked data-ui="showTenants"> 임차인명 표시</label>' +
      '    <span class="nblf-sp"></span>' +
      '    <div class="nblf-slots"><label>브랜드 슬롯 <input type="text" data-slot="brand" placeholder="비우면 양식 값"></label>' +
      '      <label>담당자 <input type="text" data-slot="name" placeholder="외부 배포용"></label>' +
      '      <label>연락처 <input type="text" data-slot="info" placeholder="전화·이메일"></label></div>' +
      '  </div>' +
      '</div>' +
      '<div class="nblf-stage" data-el="stage"></div>';

    var elStage = $('[data-el="stage"]', root), elMsg = $('[data-el="msg"]', root), elBadges = $('[data-el="badges"]', root);
    var elMap = $('[data-el="map"]', root), elStat = $('[data-el="stat"]', root), elDrop = $('[data-el="drop"]', root), elFile = $('[data-el="file"]', root);

    function message(text, kind) {
      if (!text) { elMsg.className = 'nblf-msg'; elMsg.textContent = ''; return; }
      elMsg.className = 'nblf-msg on ' + (kind || 'ok'); elMsg.textContent = text;
    }
    function saveState() {
      try {
        S.savedAt = new Date().toISOString();
        var payload = {
          v: 1, savedAt: S.savedAt, fileName: S.fileName, kv: S.kv, meta: S.meta, rows: S.rows, ui: S.ui, o: S.o,
          mapping: S.source ? { headers: S.source.headers, mapping: S.source.mapping, flags: S.source.flags, tableIdx: S.source.tableIdx, tableLabel: S.source.tableLabel } : null
        };
        localStorage.setItem(storageKey, JSON.stringify(payload));
      } catch (e) { /* 저장소 차단·용량 초과 시 무시 */ }
    }
    function restoreState() {
      try {
        var raw = localStorage.getItem(storageKey); if (!raw) return false;
        var p = JSON.parse(raw); if (!p || p.v !== 1 || !Array.isArray(p.rows) || !p.rows.length) return false;
        S.kv = p.kv || {}; S.meta = p.meta || {}; S.rows = p.rows || []; S.fileName = p.fileName || '';
        S.savedAt = p.savedAt || '';
        S.ui = Object.assign({ internal: true, showTenants: true, openMap: false }, p.ui || {});
        S.o = Object.assign({ brand: null, name: null, info: null }, p.o || {});
        S.source = null;
        if (p.mapping) {
          S.source = { headers: p.mapping.headers || [], mapping: p.mapping.mapping || {}, flags: p.mapping.flags || {}, tableIdx: p.mapping.tableIdx || 0, tables: [], tableLabel: p.mapping.tableLabel || '저장된 매핑', restored: true };
        }
        return true;
      } catch (e) { return false; }
    }

    function renderFlyer() {
      var model = computeModel(S.kv, S.rows);
      root.__model = model;
      global.NBLFlyer.lastModel = model;
      var has = S.rows.length > 0;
      var html = '';
      if (!has) {
        html = '<div class="nblf-empty"><b>임대현황 플라이어</b>렌트롤·임대차 현황 파일(.xlsx · .csv)을 위에 올리거나 <b style="display:inline;font-size:13px">「김포 고촌 KMTC 샘플 불러오기」</b>를 눌러 시작하세요.<br>표준양식 01·02 시트, 또는 운용사 월간보고서의 임대현황 표(층·임차인·면적·보증금·임대료·만기)를 그대로 올려도 헤더를 자동으로 매핑합니다.</div>';
      } else {
        html = renderPage1(model, S) + renderPage2(model, S);
      }
      elStage.innerHTML = html;
      root.classList.toggle('nblf-external', !S.ui.internal);
      /* 배지 */
      var v = validation(S.kv, S.rows, model, { warnings: S.warnings || [] });
      elBadges.innerHTML = v.map(function (b) {
        var ic = b.level === 'ok' ? '✓' : (b.level === 'warn' ? '!' : (b.level === 'bad' ? '✕' : 'i'));
        return '<span class="nblf-badge ' + b.level + '"><i>' + ic + '</i><span>' + b.html + '</span></span>';
      }).join('');
      /* 상태줄 */
      var stat = has ? ('<b>' + esc(model.asset.name || '자산명 미입력') + '</b> · 구획 ' + S.rows.length + '개 · 임대율 ' + pct(model.rent.occ, 1) + ' · 총 임대면적 ' + n2(model.tot.leasedPy) + '평')
        : '렌트롤 파일을 올리면 플라이어가 바로 만들어집니다.';
      if (has && S.savedAt) stat += ' · <span title="localStorage 임시 저장">임시 저장 ' + esc(nowLabelFromIso(S.savedAt)) + '</span>';
      elStat.innerHTML = stat;
      /* 툴바 상태 */
      $('[data-ui="internal"]', root).checked = !!S.ui.internal;
      $('[data-ui="showTenants"]', root).checked = S.ui.showTenants !== false;
      $('[data-el="chkInternal"]', root).classList.toggle('on', !!S.ui.internal);
      $('[data-el="chkTenants"]', root).classList.toggle('on', S.ui.showTenants !== false);
      ['brand', 'name', 'info'].forEach(function (k) {
        var inp = $('[data-slot="' + k + '"]', root);
        if (document.activeElement !== inp) inp.value = S.o[k] != null ? S.o[k] : (k === 'brand' ? (S.kv.CONTACT_BRAND || '') : (k === 'name' ? (S.kv.CONTACT_NAME || '') : (S.kv.CONTACT_INFO || '')));
      });
      renderMapping();
    }
    function nowLabelFromIso(iso) { try { var d = new Date(iso); return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); } catch (e) { return iso; } }

    /* ── 열 매핑 패널 ─────────────────────────────────────────────────────── */
    function renderMapping() {
      if (!S.source || !S.source.tables || !S.source.tables.length) {
        if (S.source && S.source.restored) {
          elMap.style.display = S.ui.openMap ? 'block' : 'none';
          elMap.innerHTML = '<div class="nblf-map-hd"><b>열 매핑</b><span class="nblf-map-sub">' + esc(S.source.tableLabel || '저장된 매핑') + ' — 새 파일을 올리면 다시 매핑할 수 있습니다.</span><span class="nblf-sp"></span><button type="button" class="nblf-btn line" data-act="toggleMap">닫기</button></div>' +
            '<div class="nblf-map-body"><div class="nblf-map-note">현재 반영된 매핑: ' + esc(Object.keys(S.source.mapping || {}).map(function (f) { return FIELD_LABEL[f] + '←' + (S.source.mapping[f] + 1) + '열'; }).join(' · ') || '없음') + '</div></div>';
          return;
        }
        elMap.style.display = 'none'; elMap.innerHTML = ''; return;
      }
      var tb = S.source.tables[S.source.tableIdx];
      var mapping = S.source.mapping, flags = S.source.flags || {};
      var usedCols = {}; Object.keys(mapping).forEach(function (f) { usedCols[mapping[f]] = f; });
      var optHtml = function (f, ci) {
        var h = '<option value="">— 미사용 —</option>';
        FIELDS.forEach(function (F) {
          var taken = (mapping[F[0]] != null && mapping[F[0]] !== ci);
          h += '<option value="' + F[0] + '"' + (mapping[F[0]] === ci ? ' selected' : '') + (taken ? ' disabled' : '') + '>' + esc(F[1]) + (taken ? ' (사용 중)' : '') + '</option>';
        });
        return h;
      };
      var mrows = tb.headers.map(function (h, ci) {
        var f = usedCols[ci] || '';
        var sample = tb.rows.slice(0, 3).map(function (r) { return r[ci] === undefined || r[ci] === '' ? '∅' : String(r[ci]); }).join(' · ');
        var flag = f ? (flags[f] === 'manual' ? '<span class="nblf-map-flag manual">수동</span>' : '<span class="nblf-map-flag auto">자동</span>') : '<span class="nblf-map-flag">—</span>';
        return '<tr><td class="nblf-maph">' + (isBlank(h) ? '(빈 머리글 ' + (ci + 1) + '열)' : esc(h)) + '</td>' +
          '<td class="nblf-maps" title="' + esc(sample) + '">' + esc(sample) + '</td>' +
          '<td><select data-mapcol="' + ci + '" class="' + (f ? (flags[f] === 'manual' ? 'manual' : 'auto') : 'off') + '">' + optHtml(f, ci) + '</select></td>' +
          '<td>' + flag + '</td></tr>';
      }).join('');
      var prevHead = tb.headers.map(function (h) { return '<th>' + (isBlank(h) ? '(열)' : esc(h)) + '</th>'; }).join('');
      var prevRows = tb.rows.slice(0, 4).map(function (r) {
        return '<tr>' + tb.headers.map(function (_, ci) { return '<td>' + esc(r[ci] === undefined || r[ci] === '' ? '' : r[ci]) + '</td>'; }).join('') + '</tr>';
      }).join('');
      var tableOpts = S.source.tables.map(function (t, i) {
        return '<option value="' + i + '"' + (i === S.source.tableIdx ? ' selected' : '') + '>' + esc((t.fileName ? t.fileName + ' › ' : '') + (t.sheet || '시트') + ' · ' + t.rows.length + '행 · 머리글 ' + (t.headerRow + 1) + '행') + '</option>';
      }).join('');
      elMap.style.display = 'block';
      elMap.innerHTML =
        '<div class="nblf-map-hd"><b>열 매핑</b><span class="nblf-map-sub">헤더 자동 매핑 결과입니다 — 다르면 드롭다운으로 고치면 즉시 플라이어에 반영됩니다.</span><span class="nblf-sp"></span>' +
        (S.source.tables.length > 1 ? '<select data-eltable>' + tableOpts + '</select>' : '<span class="nblf-map-sub">' + esc((tb.fileName ? tb.fileName + ' › ' : '') + (tb.sheet || '') + ' · ' + tb.rows.length + '행') + '</span>') +
        '<button type="button" class="nblf-btn line" data-act="toggleMap">닫기</button></div>' +
        '<div class="nblf-map-body">' +
        '<div class="nblf-map-note"><b>상태 열</b>이 없으면 모든 행을 <b>"임대"</b>로 처리합니다 — 공실이 있는 표는 반드시 상태 열(임대/공실/예정/전대)을 지정하세요. 같은 항목을 이미 쓰는 다른 열은 목록에서 비활성(사용 중)되니, 옮길 때는 먼저 그 열을 <b>— 미사용 —</b>으로 바꾸세요. 표준양식으로 만든 파일은 <b>01·04 시트의 키(Field ID)</b>를 자동으로 읽어 매입원가·가정까지 함께 반영합니다.</div>' +
        '<div class="nblf-maptw"><table class="nblf-mapt"><thead><tr><th>원본 열 머리글</th><th>샘플 값 (상위 3행)</th><th>→ 매핑 대상</th><th>구분</th></tr></thead><tbody>' + mrows + '</tbody></table></div>' +
        '<div class="nblf-map-acts"><button type="button" class="nblf-btn pri" data-act="toggleMap">이 매핑으로 반영 완료</button>' +
        '<span class="nblf-map-note">자동 매핑 ' + Object.keys(mapping).filter(function (f) { return flags[f] !== 'manual'; }).length + '열 · 수동 ' + Object.keys(mapping).filter(function (f) { return flags[f] === 'manual'; }).length + '열 · 미사용 열은 무시됩니다.</span></div>' +
        '<div class="nblf-prevwrap"><table class="nblf-prevt"><thead><tr>' + prevHead + '</tr></thead><tbody>' + prevRows + '</tbody></table></div>' +
        '</div>';
    }

    function applySource(rebuild) {
      if (!S.source || !S.source.tables || !S.source.tables.length) return;
      var tb = S.source.tables[S.source.tableIdx];
      if (rebuild !== false) {
        S.source.flags = S.source.flags || {};
        var res = buildRows(tb, S.source.mapping, { defaultLease: true });
        S.rows = res.rows; S.warnings = res.warnings;
      }
      S.source.tableLabel = ((tb.fileName ? tb.fileName + ' › ' : '') + (tb.sheet || '') + ' · ' + tb.rows.length + '행');
      renderFlyer(); saveState();
    }

    function ingestSheets(sheets, fileName) {
      var kvRes = extractKv(sheets);
      var tables = findTables(sheets, fileName);
      if (!tables.length && !Object.keys(kvRes.kv).length) {
        message('인식된 표가 없습니다. 표준양식(01_자산기본정보 · 02_층별_임대현황_렌트롤 · 샘플_김포고촌KMTC)이거나, 머리글에 층·임차인·면적·보증금·임대료·만기가 있는 임대현황 표여야 합니다.', 'err');
        return;
      }
      var prev = S.kv;
      S.kv = Object.assign({}, kvRes.kv);
      S.meta = Object.assign({}, kvRes.meta);
      if (!Object.keys(kvRes.kv).length) { S.kv = prev; /* 키-값 표가 없으면 기존 기본정보 유지 */ }
      S.fileName = fileName; S.warnings = [];
      if (!tables.length) {
        /* 키-값만 있는 파일(예: 01 시트만 수정) — 기존 렌트롤 유지, 기본정보만 갱신 */
        S.source = null; renderFlyer(); saveState();
        message('기본정보(키)만 갱신했습니다 — 렌트롤 표가 없는 파일입니다. 렌트롤 표가 있는 파일도 함께 올려 주세요.', 'warn');
        return;
      }
      /* 가장 행이 많은 표(동률이면 먼저 나온 표)를 기본 선택 */
      var best = 0; for (var i = 1; i < tables.length; i++) if (tables[i].rows.length > tables[best].rows.length) best = i;
      S.source = { tables: tables, tableIdx: best, mapping: {}, flags: {}, headers: tables[best].headers, fileName: fileName };
      var am = autoMapTable(tables[best]);
      S.source.mapping = am.map; S.source.flags = am.flags;
      S.ui.openMap = true;
      applySource(true);
      var mapped = Object.keys(am.map).length;
      message('「' + fileName + '」 인식 완료 — 렌트롤 표 ' + tables.length + '개 중 ' + (best + 1) + '번 표 사용(' + tables[best].rows.length + '행) · ' + mapped + '개 열 자동 매핑 · 키 ' + Object.keys(kvRes.kv).length + '개. 아래 열 매핑에서 필요하면 고치세요. (localStorage 임시 저장됨)', 'ok');
    }

    function handleFiles(fileList) {
      var files = Array.prototype.slice.call(fileList || []);
      if (!files.length) return;
      message('파일을 읽는 중입니다…', 'warn');
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          var name = f.name || 'file';
          if (/\.json$/i.test(name)) {
            return f.text().then(function (txt) {
              var p = JSON.parse(txt);
              if (!p || p.schema !== 'nbl-flyer-data/v1' || !Array.isArray(p.rows)) throw new Error('내보내기 JSON 형식이 아닙니다.');
              S.kv = p.kv || {}; S.meta = p.meta || {}; S.rows = p.rows || []; S.fileName = name;
              S.ui = Object.assign({ internal: true, showTenants: true, openMap: false }, p.ui || {});
              S.o = Object.assign({ brand: null, name: null, info: null }, p.o || {});
              S.source = null; S.warnings = [];
              renderFlyer(); saveState();
              message('내보낸 JSON 「' + name + '」 불러오기 완료 — 구획 ' + S.rows.length + '개.', 'ok');
            });
          }
          if (/\.csv$/i.test(name) || /\.tsv$/i.test(name)) {
            return f.text().then(function (txt) { ingestSheets([{ name: name, grid: parseCSVText(txt) }], name); });
          }
          if (/\.xlsx$/i.test(name)) {
            return f.arrayBuffer().then(xlsxToSheets).then(function (sheets) { ingestSheets(sheets, name); });
          }
          if (/\.xls$/i.test(name)) throw new Error('구형 .xls는 지원하지 않습니다 — 엑셀에서 .xlsx 또는 .csv로 저장해 주세요.');
          throw new Error('지원하지 않는 파일 형식입니다: ' + name + ' (.xlsx · .csv · .json)');
        }).catch(function (err) {
          message('파일 처리 오류 — ' + (err && err.message ? err.message : err), 'err');
        });
      });
    }

    function loadSample() {
      var smp = global.NBL_FLYER_SAMPLE;
      if (!smp) { message('샘플 데이터(sample_kmtc_gimpo.js)가 로드되지 않았습니다.', 'err'); return; }
      S.kv = JSON.parse(JSON.stringify(smp.kv || {}));
      S.meta = JSON.parse(JSON.stringify(smp.meta || {}));
      S.rows = JSON.parse(JSON.stringify(smp.rows || []));
      S.fileName = '샘플_김포고촌KMTC'; S.source = null; S.warnings = [];
      S.ui.openMap = false;
      renderFlyer(); saveState();
      message('샘플 「김포 고촌 KMTC물류센터」 로드 — 실측(하나대체86호 2026년 9월 월간보고서 3.1·3.2 · 매각 제안서 2026-10 p.13·p.15 기준).', 'ok');
    }

    function exportJson() {
      var payload = {
        schema: 'nbl-flyer-data/v1', exportedAt: new Date().toISOString(), fileName: S.fileName,
        assetName: S.kv.ASSET_NAME || '', kv: S.kv, meta: S.meta, rows: S.rows, ui: S.ui, o: S.o,
        mapping: S.source ? { headers: S.source.headers, mapping: S.source.mapping, flags: S.source.flags, tableIdx: S.source.tableIdx, tableLabel: S.source.tableLabel } : null
      };
      var name = 'NBL_플라이어_' + (String(S.kv.ASSET_NAME || '데이터').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)) + '_' + stamp() + '.json';
      downloadBlob(name, new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' }));
      message('JSON 내보내기 완료 — ' + name, 'ok');
    }
    function downloadSampleCsv() {
      var gr = global.NBL_FLYER_SAMPLE_GRID;
      if (!gr) { message('샘플 CSV 그리드가 없습니다.', 'err'); return; }
      var csv = gr.map(function (row) {
        return row.map(function (v) { var s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',');
      }).join('\r\n');
      downloadBlob('NBL_샘플_김포고촌KMTC.csv', new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
      message('샘플 CSV 내려받기 완료 — 같은 파일을 다시 업로드해 테스트할 수 있습니다.', 'ok');
    }

    /* ── 이벤트 ───────────────────────────────────────────────────────────── */
    root.addEventListener('click', function (e) {
      var t = e.target.closest('[data-act]'); if (!t) return;
      var act = t.getAttribute('data-act');
      if (act === 'pick') elFile.click();
      else if (act === 'sample') loadSample();
      else if (act === 'export') exportJson();
      else if (act === 'print') printFlyer();
      else if (act === 'clear') {
        try { localStorage.removeItem(storageKey); } catch (er) { /* */ }
        S.kv = {}; S.meta = {}; S.rows = []; S.fileName = ''; S.source = null; S.savedAt = ''; S.warnings = []; S.ui.openMap = false;
        elFile.value = ''; message('임시 저장을 비웠습니다.', 'ok'); renderFlyer();
      }
      else if (act === 'toggleMap') { S.ui.openMap = !S.ui.openMap; renderMapping(); }
      else if (act === 'csvsample') downloadSampleCsv();
    });
    elFile.addEventListener('change', function () { handleFiles(elFile.files); elFile.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) {
      elDrop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); elDrop.classList.add('over'); });
    });
    ['dragleave', 'dragend'].forEach(function (ev) {
      elDrop.addEventListener(ev, function (e) { e.preventDefault(); elDrop.classList.remove('over'); });
    });
    elDrop.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation(); elDrop.classList.remove('over');
      var dt = e.dataTransfer; if (dt && dt.files && dt.files.length) handleFiles(dt.files);
    });
    root.addEventListener('change', function (e) {
      var t = e.target;
      if (t.matches('[data-mapcol]')) {
        var ci = +t.getAttribute('data-mapcol'), f = t.value;
        if (!S.source) return;
        /* 같은 필드가 다른 열에 있으면 해제 */
        Object.keys(S.source.mapping).forEach(function (k) { if (S.source.mapping[k] === ci) delete S.source.mapping[k]; delete S.source.flags[k]; });
        if (f) { S.source.mapping[f] = ci; S.source.flags[f] = 'manual'; }
        applySource(true);
        message('열 매핑 변경 — 즉시 반영·임시 저장했습니다.', 'ok');
      } else if (t.matches('[data-eltable]')) {
        if (!S.source) return;
        S.source.tableIdx = +t.value;
        var am = autoMapTable(S.source.tables[S.source.tableIdx]);
        S.source.mapping = am.map; S.source.flags = am.flags; S.source.headers = S.source.tables[S.source.tableIdx].headers;
        applySource(true);
      } else if (t.matches('[data-ui]')) {
        var ui = t.getAttribute('data-ui');
        if (ui === 'internal') S.ui.internal = t.checked; else if (ui === 'showTenants') S.ui.showTenants = t.checked;
        renderFlyer(); saveState();
      }
    });
    root.addEventListener('input', function (e) {
      var t = e.target;
      if (t.matches('[data-slot]')) {
        var k = t.getAttribute('data-slot');
        S.o[k] = t.value; renderFlyer(); saveState();
      }
    });

    function printFlyer() {
      var host = document.getElementById('nblf-print');
      if (host) host.parentNode.removeChild(host);
      host = document.createElement('div');
      host.id = 'nblf-print'; host.className = 'nblf-root' + (S.ui.internal ? '' : ' nblf-external');
      host.innerHTML = '<div class="nblf-stage">' + elStage.innerHTML + '</div>';
      document.body.appendChild(host);
      document.body.classList.add('nblf-printing');
      var done = function () { document.body.classList.remove('nblf-printing'); if (host.parentNode) host.parentNode.removeChild(host); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      try { window.print(); } catch (e) { /* */ }
      setTimeout(done, 2500);
    }

    /* ── 시작 ─────────────────────────────────────────────────────────────── */
    var restored = restoreState();
    renderFlyer();
    if (restored) message('이 브라우저에 임시 저장된 데이터를 불러왔습니다 (' + (S.savedAt ? nowLabelFromIso(S.savedAt) : '') + ' · ' + (S.fileName || '저장본') + '). 서버 저장이 아닌 localStorage 임시본입니다.', 'ok');
    return { state: S, render: renderFlyer, loadSample: loadSample, print: printFlyer };
  }

  /* ── 공개 API ─────────────────────────────────────────────────────────── */
  var NBLFlyer = {
    version: '1.0.0',
    mount: mount,
    computeModel: computeModel,
    validation: validation,
    parseCSVText: parseCSVText,
    xlsxToSheets: xlsxToSheets,
    findTables: findTables,
    extractKv: extractKv,
    autoMapTable: autoMapTable,
    buildRows: buildRows,
    _internal: { num: num, numLoose: numLoose, normH: normH, normState: normState, floorLabel: floorLabel }
  };
  global.NBLFlyer = NBLFlyer;
})(typeof window !== 'undefined' ? window : this);
