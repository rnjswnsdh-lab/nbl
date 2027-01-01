/* ═══════════════════════════════════════════════════════════════════════════
   NBL — 물건별 티저(TM)·플라이어·IM 생성 모듈 (assets/nbl_deck.js · 2027-01-01)
   ---------------------------------------------------------------------------
   · 캐마(JK 캐피탈마켓) cm-teaser.js v3 의 슬라이드 판형(780×540pt)·레이아웃·
     섹션 빌더(flyerSlide · imExec · imAsset · imMarket · imComps · imSpecs ·
     imStacking · imRentroll · imExpiry · imNoi · imProcess)를 NBL 물류 자산
     스펙 필드에 맞게 이식한 것입니다.
   · 데이터: NBL 물류 물건 레코드(props) + NBL_3DSPEC(연면적·대지·층수·층고·도크·
     온도) + NBL_NLIC(물류창고 등록현황 입주업체) + NBL_MARKET(권역 임대료).
     렌트롤·매입원가는 [물류 물건 → 플라이어·렌트롤]에서 올린 같은 물건의
     임시 저장본(nbl:flyer:v1, ASSET_NAME 일치)이 있으면 그것으로 계산합니다.
     없는 값은 만들지 않고 '미확인'(MISS)으로 표시합니다.
   · 외부 배포용(external=true): NAI 이름·내부 메모(notes)·담당자 연락처·참고
     원문(내부 DB 표기)을 뺍니다. 내부용: 담당 연락처와 내부 메모를 함께 봅니다.
   · 사용: NBLDeck.open(record, 'tm' | 'flyer' | 'im', { external:false, theme:'C' })
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var W = 780, H = 540, ML = 40, CW = 700, WHITE = '#FFFFFF', MISS = '미확보';
  var PY = 3.305785;
  var CUR_T = null;                 /* 빌드 중 현재 테마 (normParas 색상 코드 해석용) */
  var ND = { brand: 'NBL', external: false, contactNote: '' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function nf(n) { try { return Number(n || 0).toLocaleString('ko-KR'); } catch (e) { return String(n || 0); } }
  function n1(v) { return (v == null || !isFinite(+v)) ? '' : (Math.round(+v * 10) / 10).toLocaleString('ko-KR'); }
  function n0(v) { return (v == null || !isFinite(+v)) ? '' : Math.round(+v).toLocaleString('ko-KR'); }
  function clip(s, n) { var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; }
  function pad2(n) { return ('0' + n).slice(-2); }
  var MONTHS = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'];
  function docDateLabel() { var d = new Date(); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function asOfLabel() { var d = new Date(); return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()); }
  function dateStamp() { var d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  function isMiss(v) { var t = String(v == null ? '' : v).trim(); return t === MISS || t === '' || t === '—'; }
  function m(v) { var t = String(v == null ? '' : v).trim(); return (t && t !== MISS) ? t : MISS; }
  function orMiss(v) { return m(v); }
  function pick() { for (var i = 0; i < arguments.length; i++) { var t = m(arguments[i]); if (t !== MISS) return t; } return ''; }

  /* 담당자 — 내부용에만 표시(외부 배포용은 연락처를 싣지 않습니다) */
  var NBL_CONTACTS = [
    { id: 'kwon', name: '권준오 상무', role: 'NBL · 물류 TFT', phone: 'M. 010-7298-4316', mail: 'E. jk@naikorea.com', chip: '권준오 상무', chipW: 48 }
  ];


  function themeOf(k) {
    if (k === 'B') return {
      key: 'B', label: 'B안 · Modern Minimal White', name: 'B안 미니멀 화이트',
      primary: '#1E293B', accent: '#C6A15B', accentText: '#9A7A39', accentOnDark: '#D9B87B', slate: '#475569',
      tile: '#F8FAFC', border: '#E2E8F0', text: '#1E293B', caption: '#64748B',
      headerFill: '#F1F5F9', headerColor: '#1E293B', firstFill: null, firstColor: '#1E293B',
      hlFill: '#F1F5F9', hlFill2: '#FBF7EE', eyebrowColor: '#9A7A39',
      cover: 'light', coverBg: '#FFFFFF', coverImg: 'cover_b.jpg', logoCover: 'assets/tm/brand/logo_head.png',
      panelBg: '#1E293B', panelChip: '#152233', panelLabel: '#D9B87B', panelText: '#FFFFFF', panelMuted: '#A8B6C8', panelLine: '#33455E', cardBar: '#C6A15B',
      takeawayStyle: 'light', takeawayBg: '#F8FAFC', takeawayAccent: '#C6A15B', takeawayLabel: '#9A7A39', takeawayText: '#1E293B',
      footerStyle: 'goldline', kpiStyle: 'air', kpiTop: '#C6A15B',
      coverTitle: '#1E293B', coverSub: '#475569', coverMuted: '#64748B', coverFaint: '#94A3B8',
      coverEyebrow: '#9A7A39', coverChipFill: '#1E293B', coverChipText: '#FFFFFF', coverChipBg: '#1E293B'
    };
    if (k === 'C') return {
      key: 'C', label: 'C안 · Bold Executive Navy', name: 'C안 이그제큐티브 네이비',
      primary: '#0E1B2E', accent: '#C6A15B', accentText: '#9A7A39', accentOnDark: '#C6A15B', slate: '#1D3557',
      tile: '#F3F5F8', border: '#DFE4EC', text: '#16202C', caption: '#546070',
      headerFill: '#0E1B2E', headerColor: '#FFFFFF', firstFill: '#F3F5F8', firstColor: '#0E1B2E',
      hlFill: '#E7EDF4', hlFill2: '#FAF3E3', eyebrowColor: '#C6A15B',
      cover: 'dark', coverBg: '#0E1B2E', coverImg: 'cover_c.jpg', logoCover: 'logo_dark_C.png',
      panelBg: '#0E1B2E', panelChip: '#17273E', panelLabel: '#C6A15B', panelText: '#FFFFFF', panelMuted: '#9FB0C5', panelLine: '#2A3B55', cardBar: '#C6A15B',
      takeawayStyle: 'dark', takeawayBg: '#0E1B2E', takeawayAccent: '#C6A15B', takeawayLabel: '#C6A15B', takeawayText: '#FFFFFF',
      footerStyle: 'navybar', kpiStyle: 'tile', kpiTop: '#C6A15B',
      coverTitle: '#FFFFFF', coverSub: '#C9D2DF', coverMuted: '#AEBBCB', coverFaint: '#6F8298',
      coverEyebrow: '#C6A15B', coverChipFill: '#C6A15B', coverChipText: '#0E1B2E', coverChipBg: '#C6A15B'
    };
    return {
      key: 'A', label: 'A안 · Classic Editorial', name: 'A안 클래식',
      primary: '#0F172A', accent: '#B81D33', accentText: '#B81D33', accentOnDark: '#F08A96', slate: '#334155',
      tile: '#F1F5F9', border: '#D9DEE7', text: '#111827', caption: '#5B6573',
      headerFill: '#0F172A', headerColor: '#FFFFFF', firstFill: '#EDF1F6', firstColor: '#0F172A',
      hlFill: '#E3E9F1', hlFill2: '#FBEAEC', eyebrowColor: '#B81D33',
      cover: 'dark', coverBg: '#0F172A', coverImg: 'cover_a.png', logoCover: 'logo_dark_A.png',
      panelBg: '#0F172A', panelChip: '#1B2C44', panelLabel: '#F08A96', panelText: '#FFFFFF', panelMuted: '#9FB0C5', panelLine: '#2A3B55', cardBar: '#B81D33',
      takeawayStyle: 'dark', takeawayBg: '#0F172A', takeawayAccent: '#B81D33', takeawayLabel: '#F08A96', takeawayText: '#FFFFFF',
      footerStyle: 'redbar', kpiStyle: 'tile', kpiTop: '#B81D33',
      coverTitle: '#FFFFFF', coverSub: '#C9D2DF', coverMuted: '#AEBBCB', coverFaint: '#7F91A8',
      coverEyebrow: '#F08A96', coverChipFill: '#B81D33', coverChipText: '#FFFFFF', coverChipBg: '#B81D33'
    };
  }

  /* ── 섹션(목차) 정의 ───────────────────────────────────────────────────── */
  var SECTIONS = {
    tm: [
      { id: 'overview', no: '01', label: '자산 개요',               en: 'Asset Overview' },
      { id: 'location', no: '02', label: '입지 및 교통 여건',       en: 'Location & Accessibility' },
      { id: 'specs',    no: '03', label: '건물 스펙 및 층별 구성',  en: 'Building Specs & Floor Area' },
      { id: 'leasing',  no: '04', label: '임대 현황 요약',          en: 'Leasing Summary' },
      { id: 'process',  no: '05', label: '거래 개요 및 담당 연락처', en: 'Transaction & Contact' }
    ],
    im: [
      { id: 'exec',     no: '01', label: '투자 하이라이트',              en: 'Executive Summary' },
      { id: 'asset',    no: '02', label: '자산 개요 및 권리·소유 현황',  en: 'Asset Overview' },
      { id: 'location', no: '03', label: '입지 및 광역 교통 여건',       en: 'Location & Accessibility' },
      { id: 'market',   no: '04', label: '권역 시장 동향 (예시 지표)',   en: 'GBD Market Overview' },
      { id: 'comps',    no: '05', label: '인근 거래·임대 사례 비교',     en: 'Comparable Sales & Leases' },
      { id: 'specs',    no: '06', label: '건축·설비 상세 스펙',          en: 'Building Specs & Architecture' },
      { id: 'stacking', no: '07', label: '층별 스태킹 플랜 및 면적표',    en: 'Stacking Plan & Floor Area' },
      { id: 'rentroll', no: '08', label: '상세 렌트롤 (임차 현황)',       en: 'Detailed Rent Roll' },
      { id: 'expiry',   no: '09', label: '만기 프로파일 및 임대차 조건',  en: 'Lease Expiry & WALE' },
      { id: 'noi',      no: '10', label: '운영수지 요약 (NOI 예시)',      en: 'Operating Income Summary' },
      { id: 'process',  no: '11', label: '거래 구조·일정·담당 연락처',    en: 'Transaction Structure & Schedule' }
    ],
    flyer: [
      { id: 'flyer', no: '', label: '리징 플라이어', en: 'Leasing Flyer' }
    ]
  };
  var DOCTYPE_LABEL = { tm: 'Teaser Memorandum', im: 'Information Memorandum', flyer: 'Leasing Flyer' };
  var DOCTYPE_SHORT = { tm: 'TM', im: 'IM', flyer: 'Leasing Flyer' };


  function fixOv(ov) {
    if (!ov || !ov.c) return ov || {};
    var map = { P: CUR_T && CUR_T.primary, A: CUR_T && CUR_T.accentText, C: CUR_T && CUR_T.caption, W: '#FFFFFF' };
    var o2 = {}, k;
    for (k in ov) if (Object.prototype.hasOwnProperty.call(ov, k) && k !== 'c') o2[k] = ov[k];
    if (map[ov.c]) o2.color = map[ov.c];
    return o2;
  }
  function normParas(content) {
    if (content == null) return [[{ t: '', ov: {} }]];
    if (typeof content === 'string' || typeof content === 'number') return [[{ t: String(content), ov: {} }]];
    var out = [], i, j;
    for (i = 0; i < content.length; i++) {
      var p = content[i];
      if (typeof p === 'string' || typeof p === 'number') { out.push([{ t: String(p), ov: {} }]); continue; }
      if (Array.isArray(p)) {
        /* [텍스트, {옵션}] 튜플 한 개도 문단(런 1개)으로 인식 */
        if (p.length === 2 && (typeof p[0] === 'string' || typeof p[0] === 'number') && p[1] && typeof p[1] === 'object' && !Array.isArray(p[1]) && p[1].t === undefined) {
          out.push([{ t: String(p[0]), ov: fixOv(p[1]) }]); continue;
        }
        var runs = [];
        for (j = 0; j < p.length; j++) {
          var r = p[j];
          if (typeof r === 'string' || typeof r === 'number') runs.push({ t: String(r), ov: {} });
          else if (Array.isArray(r)) runs.push({ t: String(r[0] == null ? '' : r[0]), ov: fixOv(r[1]) });
          else if (r && typeof r === 'object') runs.push({ t: String(r.t == null ? '' : r.t), ov: fixOv(r.ov) });
        }
        out.push(runs);
      }
    }
    return out.length ? out : [[{ t: '', ov: {} }]];
  }


  function Slide(bg) { this.bg = bg || WHITE; this.ops = []; }
  Slide.prototype.rect = function (x, y, w, h, fill, line, lw, extra) {
    var op = { t: 'rect', x: x, y: y, w: w, h: h, fill: fill || null, line: line || null, lw: (lw == null ? 0.6 : lw) };
    if (extra) { if (extra.a) op.a = extra.a; if (extra.cls) op.cls = extra.cls; }
    this.ops.push(op); return this;
  };
  Slide.prototype.line = function (x1, y1, x2, y2, color, lw) {
    this.ops.push({ t: 'line', x1: x1, y1: y1, x2: x2, y2: y2, color: color || '#D9DEE7', lw: (lw == null ? 0.75 : lw) });
    return this;
  };
  Slide.prototype.img = function (name, x, y, w, h) {
    this.ops.push({ t: 'img', name: name, x: x, y: y, w: w, h: h }); return this;
  };
  Slide.prototype.text = function (x, y, w, h, content, opt) {
    opt = opt || {};
    this.ops.push({
      t: 'text', x: x, y: y, w: w, h: h, paras: normParas(content),
      size: (opt.size || 8.4), color: (opt.color || '#111827'), bold: !!opt.bold,
      align: (opt.align || 'left'), leading: (opt.leading || 1.32), valign: (opt.valign || 'top'),
      spaceAfter: (opt.spaceAfter || 0), hanging: (opt.hanging || 0), nowrap: !!opt.nowrap
    });
    return this;
  };
  Slide.prototype.table = function (x, y, w, cols, rows, o) {
    o = o || {};
    var tot = 0, i;
    for (i = 0; i < cols.length; i++) tot += cols[i];
    var colW = cols.map(function (c) { return c / tot * w; });
    var nr = rows.length;
    var hdr = o.header !== false;
    var headerH = o.headerH || 22, rowH = o.rowH || 23;
    var heights = o.rowHeights || [];
    if (!o.rowHeights) {
      if (hdr) heights.push(headerH);
      var bodyN = nr - (hdr ? 1 : 0);
      for (i = 0; i < bodyN; i++) heights.push(rowH);
    }
    this.ops.push({
      t: 'table', x: x, y: y, w: w, colW: colW, rows: rows, header: hdr,
      headerFill: o.headerFill || '#0F172A', headerColor: o.headerColor || '#FFFFFF',
      headerSize: o.headerSize || 7.7, fontSize: o.fontSize || 7.7,
      rowH: rowH, headerH: headerH, heights: heights,
      border: o.border || '#D9DEE7',
      firstColFill: (o.firstColFill === undefined ? '#EDF1F6' : o.firstColFill),
      firstColBold: o.firstColBold !== false,
      firstColColor: o.firstColColor || '#0F172A',
      pad: (o.pad == null ? 5 : o.pad),
      bodyColor: o.bodyColor || '#111827',
      cellAlign: o.cellAlign || 'left'
    });
    return this;
  };

  /* ── 공용 레이아웃 헬퍼 (nai_build_v3.py 이식) ─────────────────────────── */
  function header(S, T, eyebrow, headline, intro, hlSize) {
    hlSize = hlSize || 17.2;
    S.line(ML, 24, ML + CW, 24, T.border, 0.8);
    S.rect(ML, 30.4, 2.8, 8.4, T.accent);
    S.text(ML + 8, 29.4, 520, 12, eyebrow, { size: 8.2, bold: true, color: T.eyebrowColor, leading: 1.1 });
    S.text(ML + CW - 200, 27.6, 200, 12, ND.brand, { size: 7.8, bold: true, color: T.primary, align: 'right' });
    S.text(ML, 44, CW, 26, [[headline, { size: hlSize, bold: true, color: T.primary }]], { size: hlSize, leading: 1.15 });
    if (intro) S.text(ML, 75, CW, 30, intro, { size: 9.8, color: '#3B4757', leading: 1.45 });
  }

  function footer(S, T, C, source) {
    S.text(ML, 497, 570, 12, source, { size: 6.7, color: T.caption, leading: 1.2 });
    S.text(ML + CW - 360, 497, 360, 12, C.name + '  ' + C.doc + '  |  ' + C.page, { size: 6.9, color: T.caption, align: 'right' });
    if (T.footerStyle === 'redbar') S.rect(0, 536.5, W, 3.5, T.accent);
    else if (T.footerStyle === 'goldline') { S.rect(0, 537.0, W, 1.3, T.accent); S.rect(0, 534.2, 36, 1.3, T.primary); }
    else { S.rect(0, 536.5, W, 3.5, T.primary); S.rect(0, 536.5, 46, 3.5, T.accent); }
  }

  function takeaway(S, T, text) {
    if (T.takeawayStyle === 'light') {
      S.rect(ML, 462, CW, 27, T.takeawayBg);
      S.line(ML, 462, ML + CW, 462, T.takeawayAccent, 0.9);
      S.line(ML, 489, ML + CW, 489, T.takeawayAccent, 0.9);
      S.rect(ML, 462, 3.4, 27, T.takeawayAccent);
    } else {
      S.rect(ML, 462, CW, 27, T.takeawayBg);
      S.rect(ML, 462, 4, 27, T.takeawayAccent);
    }
    S.text(ML + 14, 462, CW - 24, 27,
      [[['KEY TAKEAWAY   ', { size: 6.9, bold: true, color: T.takeawayLabel }], [text, { size: 8.8, bold: true, color: T.takeawayText }]]],
      { size: 8.8, valign: 'middle', leading: 1.2 });
  }

  function seclabel(S, T, x, y, title, w, size) {
    w = w || 240; size = size || 9.8;
    S.rect(x, y + 1.6, 2.6, size + 1.2, T.accent);
    S.text(x + 8, y - 1.5, w, size + 5, title, { size: size, bold: true, color: T.primary, leading: 1.1 });
  }

  function kpi(S, T, x, y, w, h, label, value, unit, sub, valsize) {
    valsize = valsize || 15.5;
    var runs = [[String(value == null ? '' : value), { size: valsize, bold: true, color: T.primary }]];
    if (unit) runs.push([String(unit), { size: valsize * 0.58, bold: true, color: T.primary }]);
    if (T.kpiStyle === 'air') {
      S.line(x, y, x + w, y, T.kpiTop, 1.0);
      S.text(x, y + 6.0, w, 10, label, { size: 7.0, color: T.caption });
      var vy = y + (h >= 56 ? 17.5 : 13.5);
      S.text(x, vy, w, 24, [runs], { size: valsize, leading: 1.0 });
      S.text(x, y + h - 11.0, w, 10, sub, { size: 6.4, color: T.caption });
      return;
    }
    S.rect(x, y, w, h, T.tile);
    S.rect(x, y, w, 2.4, T.kpiTop);
    S.text(x + 10, y + 6.0, w - 16, 10, label, { size: 7.1, color: T.caption });
    var vy2 = y + (h >= 56 ? 18.5 : 13.5);
    S.text(x + 10, vy2, w - 16, 24, [runs], { size: valsize, leading: 1.0 });
    S.text(x + 10, y + h - 11.0, w - 16, 10, sub, { size: 6.4, color: T.caption });
  }

  function tbl(S, T, x, y, w, cols, rows, o) {
    o = o || {};
    var opt = {
      header: o.header !== false,
      headerFill: o.headerFill || T.headerFill,
      headerColor: o.headerColor || T.headerColor,
      border: o.border || T.border,
      firstColFill: (o.firstColFill === undefined ? T.firstFill : o.firstColFill),
      firstColBold: o.firstColBold !== false,
      firstColColor: o.firstColColor || T.firstColor,
      bodyColor: o.bodyColor || T.text,
      headerSize: o.headerSize || 7.7,
      fontSize: o.fontSize || 7.7,
      rowH: o.rowH || 23,
      headerH: o.headerH || 22,
      pad: (o.pad == null ? 5 : o.pad),
      cellAlign: o.cellAlign || 'left',
      rowHeights: o.rowHeights || null
    };
    S.table(x, y, w, cols, rows, opt);
    if (T.key === 'B') S.line(x, y, x + w, y, T.accent, 0.9);
  }

  function checkbox(S, T, x, y, size, checked, fill, text, tcolor) {
    size = size || 9.6;
    var f = fill || T.accent;
    if (checked) {
      S.rect(x, y, size, size, f, f, 0.8);
      S.text(x, y + 0.6, size, size, '✓', { size: size * 0.68, bold: true, color: WHITE, align: 'center', leading: 1.0 });
    } else {
      S.rect(x, y, size, size, WHITE, f, 0.9);
    }
    if (text) S.text(x + size + 5, y - 0.6, 200, size + 3, text, { size: size * 0.78, bold: true, color: tcolor || T.primary, leading: 1.1 });
  }

  function timeline(S, T, y0, step, steps) {
    S.line(88.5, y0 + 5.5, 88.5, y0 + step * (steps.length - 1) + 5.5, T.border, 1.2);
    for (var i = 0; i < steps.length; i++) {
      var y = y0 + i * step;
      S.rect(85, y + 2.2, 7, 7, i === 0 ? T.accent : T.primary);
      S.text(28, y - 1, 54, 11, steps[i][0], { size: 7.0, bold: true, color: T.primary, align: 'right' });
      S.text(99, y - 2.5, 320, 12, steps[i][1], { size: 8.6, bold: true, color: T.primary });
      S.text(99, y + 10, 320, 11, steps[i][2], { size: 7.0, color: T.caption });
    }
  }

  /* 이미지 또는 미확보 자리표시 박스 */
  function imgOrPh(S, T, has, name, x, y, w, h, ph) {
    if (has) { S.img(name, x, y, w, h); return; }
    S.rect(x, y, w, h, T.tile, T.border, 0.8);
    S.text(x + 10, y + h / 2 - 8, w - 20, 16, ph || '이미지 미확보', { size: 7.6, color: T.caption, align: 'center', valign: 'middle' });
  }

  /* ── 표지 (TM / IM) ────────────────────────────────────────────────────── */


  function px(n) { return (Math.round(n * 100) / 100) + 'pt'; }
  function hex(c) { return String(c || '').replace('#', ''); }
  function assetUrl(name) { return (/^assets\//.test(name) || /^https?:/.test(name)) ? name : ('assets/tm/v3/' + name); }
  /* ── 담당 연락처 패널(내부용 전용 · 외부용은 연락처 없이 안내만) ────────── */
  function contactPanel(S, T, sel, x, y, w, h) {
    x = (x == null ? 434.0 : x); y = (y == null ? 104.0 : y); w = (w == null ? 306.0 : w); h = (h == null ? 348.0 : h);
    S.rect(x, y, w, h, T.panelBg);
    S.text(x + 12, y + 8, w - 24, 10, 'CONTACT', { size: 7.4, bold: true, color: T.panelLabel });
    S.text(x + 12, y + 18.5, 200, 18, [[['담당 연락처', { size: 12.5, bold: true, color: WHITE }]]], { size: 12.5, leading: 1.1 });
    if (ND.external || !sel.length) {
      S.rect(x + 12, y + 50, w - 24, 86, T.panelChip);
      S.text(x + 24, y + 64, w - 48, 60,
        [[['담당자 연락처는 별도로 안내합니다.', { size: 9.2, bold: true, color: WHITE }]],
         [['본 자료는 물건 소개 목적의 정보 제공용이며, 거래 문의는 NBL을 통해 접수합니다.', { size: 7.0, color: T.panelMuted }]]],
        { size: 8.0, leading: 1.5, spaceAfter: 4 });
      S.line(x + 12, y + 296, x + w - 12, y + 296, T.panelLine, 0.8);
      S.text(x + 12, y + 306, w - 24, 30,
        [[['NBL', { size: 12.0, bold: true, color: T.panelText }], ['  ·  Logistics Asset Brief', { size: 7.4, color: T.panelMuted }]]],
        { size: 7.0, leading: 1.4 });
      return;
    }
    var i;
    for (i = 0; i < 2; i++) {
      var col = i % 2, row = Math.floor(i / 2);
      var cx0 = x + 12 + col * 150, cy0 = y + 60 + row * 62;
      if (i < sel.length) {
        var cc = sel[i];
        S.rect(cx0, cy0, 144, 56, WHITE);
        S.rect(cx0, cy0, 2.5, 56, T.cardBar);
        S.text(cx0 + 10, cy0 + 5.5, 126, 13, cc.name, { size: 9.2, bold: true, color: T.primary });
        S.text(cx0 + 10, cy0 + 19, 126, 9, cc.role, { size: 5.9, color: T.caption });
        S.text(cx0 + 10, cy0 + 29.5, 126, 10, cc.phone, { size: 7.4, color: T.text, bold: true });
        S.text(cx0 + 10, cy0 + 40.5, 126, 10, cc.mail, { size: 6.7, color: T.caption });
      } else {
        S.rect(cx0, cy0, 144, 56, T.panelChip);
        S.text(cx0 + 10, cy0 + 8, 124, 40, '미선택', { size: 6.6, color: T.panelMuted, valign: 'middle' });
      }
    }
    S.text(x + 12, y + 200, w - 24, 60,
      [[['내부 검토용 — 이 자료의 담당 연락처는 대외 배포용 문서에 실리지 않습니다.', { size: 6.4, color: T.panelMuted }]]],
      { size: 6.4, leading: 1.45 });
    S.line(x + 12, y + 296, x + w - 12, y + 296, T.panelLine, 0.8);
    S.text(x + 12, y + 306, w - 24, 30,
      [[['NBL', { size: 12.0, bold: true, color: T.panelText }], ['  ·  Logistics Asset Brief', { size: 7.4, color: T.panelMuted }]],
       [['NAI Korea · 내부 검토용', { size: 6.4, color: T.panelMuted }]]], { size: 7.0, leading: 1.4 });
  }

  function contactStrip(S, T, sel) {
    S.rect(40, 410, 700, 56, T.panelBg);
    S.rect(40, 410, 3.4, 56, T.accent);
    S.text(52, 416, 200, 10, 'CONTACT', { size: 6.4, bold: true, color: T.panelLabel });
    S.text(52, 428, 200, 14, ND.external ? 'NBL' : 'NBL · 내부 검토용', { size: 10.5, bold: true, color: WHITE });
    S.text(52, 444, 200, 10, ND.external ? 'Logistics Asset Brief' : 'NAI Korea · 물류 TFT', { size: 6.5, color: T.panelMuted });
    if (ND.external || !sel.length) {
      S.text(230, 430, 500, 16, '담당자 연락처는 별도로 안내합니다 — 거래 문의는 NBL을 통해 접수합니다.', { size: 8.0, color: T.panelMuted });
      return;
    }
    var n = sel.length;
    var mw = (500 - (n - 1) * 5) / n;
    for (var i = 0; i < n; i++) {
      var c = sel[i], x = 40 + 190 + i * (mw + 5);
      S.rect(x, 415, mw, 46, WHITE);
      S.rect(x, 415, mw, 2.0, T.cardBar);
      S.text(x + 5, 421, mw - 16, 10, c.name, { size: 7.4, bold: true, color: T.primary });
      S.text(x + 5, 432, mw - 8, 9, c.phone, { size: 6.4, bold: true, color: T.text });
      S.text(x + 5, 443, mw - 8, 9, c.mail, { size: 5.6, color: T.caption });
    }
  }

  /* ── 표지 (TM · IM) — 사진·로고 이미지 없이 색면과 타이포로만 (외부용 NAI 로고 없음) ── */
  function coverSlide(T, D, docType, total) {
    var S = new Slide(T.coverBg);
    var im = (docType === 'im');
    S.rect(0, 0, W, 5, T.accent);
    S.rect(0, H - 70, W, 70, T.coverChipBg === T.accent ? T.primary : T.primary);
    S.text(56, 42, 320, 14, ND.brand, { size: 10.2, bold: true, color: T.coverSub });
    var eyebrow = im ? 'INFORMATION MEMORANDUM' : 'PROPERTY INTRODUCTION  ·  TEASER MEMORANDUM';
    S.text(56, 140, 460, 12, eyebrow, { size: 8.8, bold: true, color: T.coverEyebrow });
    var chip = im ? 'CONFIDENTIAL  ·  NDA 체결자 전용' : 'TEASER MEMORANDUM  ·  NDA 전 배포용';
    var cw_ = im ? 176 : 196;
    S.rect(56, 158, cw_, 21, T.coverChipBg);
    S.text(56 + 10, 158, cw_ - 16, 21, chip, { size: 8.0, bold: true, color: T.coverChipText, valign: 'middle', leading: 1.0 });
    S.text(56, 190, 480, 44, [[[D.name, { size: 31, bold: true, color: T.coverTitle }]]], { size: 31, leading: 1.05 });
    S.text(56, 252, 480, 32, D.cover.sub, { size: 10.6, color: T.coverSub, leading: 1.5 });
    S.rect(56, 294, 54, 1.8, T.accent);
    S.text(56, 304, 460, 52, im ? D.cover.detIM : D.cover.detTM, { size: 8.8, color: T.coverMuted, leading: 1.55 });
    var docline = im ? 'INFORMATION MEMORANDUM  ·  NDA 체결자 전용' : 'TEASER MEMORANDUM  ·  NDA 전 배포용';
    S.text(56, 386, 460, 12, docline, { size: 7.6, bold: true, color: T.coverEyebrow });
    S.text(56, 400, 460, 12, 'CONFIDENTIAL · 본 자료는 비공개 검토용이며, 사전 서면 동의 없이 제3자 배포를 금합니다.', { size: 6.9, color: T.coverMuted });
    S.text(56, 413, 460, 24, im ? D.cover.noteIM : D.cover.noteTM, { size: 6.9, color: T.coverMuted, leading: 1.4 });
    S.text(56, H - 54, 460, 12, ND.external ? 'NBL  |  Logistics Asset Brief' : 'NBL  |  내부 검토용  |  NAI Korea 물류 TFT', { size: 8.4, color: '#FFFFFF' });
    S.text(H < 0 ? 0 : 456, H - 38, 240, 16, docDateLabel(), { size: 11.0, bold: true, color: '#FFFFFF' });
    S.text(56, H - 22, 480, 10, [D.cover.faint, total ? '총 ' + total + '페이지' : ''].filter(Boolean).join('  ·  '), { size: 6.4, color: T.coverMuted });
    return S;
  }

  /* ── 거래 절차 / 유의사항 (NBL 물류 자산 기준) ─────────────────────────── */
  var NBL_STEPS_TM = [
    ['01', '자료 검토', '티저·요약 자료 검토 및 관심 표명'],
    ['02', 'NDA 체결', '비밀유지계약 체결 후 상세 자료 제공'],
    ['03', 'IM · 데이터룸', 'IM·렌트롤·실사 자료 열람'],
    ['04', 'LOI 제출', '비구속 의향서(가격·조건) 제출'],
    ['05', '실사 · 협상', '실사 및 매매 조건 협상'],
    ['06', '계약 · 종결', 'SPA 체결 및 잔금·소유권 이전']
  ];
  var NBL_STEPS_IM = [
    ['01', 'NDA 체결', '비밀유지계약 체결 · 데이터룸 접근 권한 부여'],
    ['02', '1차 검토', 'IM·렌트롤 검토 및 질의(Q&A)'],
    ['03', 'LOI 제출', '가격·조건 비구속 의향서 제출'],
    ['04', '우선협상 선정', '조건 비교 후 우선협상대상자 선정'],
    ['05', '실사', '법률·기술·세무 실사 및 조건 보완'],
    ['06', 'SPA · 종결', '본계약 체결 및 잔금 납입·소유권 이전']
  ];
  function tmDisclaimer() {
    return '본 자료는 자산 소개 목적의 정보 제공을 위해 작성된 것으로, 투자 권유 또는 청약 권유를 목적으로 하지 않습니다. 기재된 자산·수치는 NBL 물건 DB 및 공개자료에 기반하며, 실사 및 권리관계 확인 결과에 따라 달라질 수 있습니다. 본 자료의 전부 또는 일부는 사전 서면 동의 없이 제3자에게 배포·복제·전달·활용될 수 없으며, 열람자는 제공된 정보를 비밀로 유지하여야 합니다. 기준일 ' + asOfLabel() + ' 현재 확인된 내용을 기준으로 작성되었습니다.';
  }
  function imDisclaimer() {
    return '본 IM은 NDA 체결자에게만 제공되는 비공개 자료로, 자산 매각 검토 목적 외 사용하거나 제3자에게 배포·복제할 수 없습니다. 본 자료는 투자 권유·청약 권유가 아니며, 기재된 자산·수치는 NBL 물건 DB 및 공개자료에 기반합니다. 실사 및 권리관계 확인 결과에 따라 내용이 달라질 수 있으며, 법적 효력이 있는 계약서·제안서를 대체하지 않습니다. 기준일 ' + asOfLabel() + ' 현재 확인 내용 기준.';
  }


  function tmOverview(T, D, C) {
    var S = new Slide(), o = D.ov, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    for (i = 0; i < 5; i++) {
      var k = o.kpis[i] || ['', '', '', ''];
      kpi(S, T, 40 + i * (133.6 + 8), 122, 133.6, 58, k[0], k[1], k[2], k[3]);
    }
    tbl(S, T, 40, 188, 348, [100, 248], o.rows, { header: false, rowH: 23.2, fontSize: 7.7, pad: 5 });
    imgOrPh(S, T, D.hasImg.building, 'building_card.jpg', 404, 188, 336, 136, '자산 전경 이미지 — 미확보');
    S.text(404, 326, 336, 10, o.photoCap, { size: 6.5, color: T.caption });
    seclabel(S, T, 404, 341, 'Key Facts', 200);
    S.text(404, 356, 336, 92, o.facts, { size: 8.0, color: T.text, leading: 1.34, spaceAfter: 3.5, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  function locationSlide(T, D, mode, C) {
    var S = new Slide(), o = D.loc;
    header(S, T, mode === 'im' ? o.eyebrowIM : o.eyebrowTM, o.headline, o.intro);
    imgOrPh(S, T, D.hasImg.map, 'map_location.jpg', 40, 124, 430, 306, '위치 모식도 — 미확보');
    S.text(40, 433, 430, 10, o.caption, { size: 6.4, color: T.caption });
    seclabel(S, T, 486, 112, '거리 · 접근성', 254);
    tbl(S, T, 486, 126, 254, [116, 138], [['구분', '소요 · 거리']].concat(o.access),
      { header: true, headerH: 20, rowH: 21.3, fontSize: 7.4, headerSize: 7.4, pad: 4 });
    seclabel(S, T, 486, 348, '입지 특징', 254);
    S.text(486, 362, 254, 92, o.features, { size: 8.0, color: T.text, leading: 1.34, spaceAfter: 4, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  function tmSpecs(T, D, C) {
    var S = new Slide(), o = D.tspec;
    header(S, T, o.eyebrow, o.headline, o.intro);
    imgOrPh(S, T, D.hasImg.stacking, 'stacking.jpg', 40, 124, 350, 322, '층별 스태킹 플랜 — 미확보');
    S.text(40, 448, 350, 10, o.caption, { size: 6.4, color: T.caption });
    seclabel(S, T, 406, 112, '건축 · 설비 스펙', 334);
    tbl(S, T, 406, 124, 334, [98, 236], [['구분', '내용']].concat(o.rows),
      { header: true, headerH: 20, rowH: 21.8, fontSize: 7.5, headerSize: 7.5, pad: 4.5 });
    seclabel(S, T, 406, 391, '층별 면적 구성', 334);
    S.text(406, 404, 334, 54, o.bullets, { size: 7.5, color: T.text, leading: 1.32, spaceAfter: 2.5, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  function tmLeasing(T, D, C) {
    var S = new Slide(), o = D.lease, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    var kw = (CW - 20) / 3.0;
    for (i = 0; i < 3; i++) {
      var k = o.kpis[i] || ['', '', '', ''];
      kpi(S, T, 40 + i * (kw + 10), 116, kw, 52, k[0], k[1], k[2], k[3], 15.5);
    }
    seclabel(S, T, 40, 175, '임차인 업종 비중', 220, 9.4);
    S.text(250, 177.5, 150, 10, o.donutCap, { size: 6.2, color: T.caption, align: 'right' });
    imgOrPh(S, T, D.hasImg.donut, 'donut.png', 40, 191, 360, 136, '임차인 업종 비중 차트 — 미확보');
    seclabel(S, T, 40, 330, '연도별 만기 도래 면적', 220, 9.4);
    S.text(250, 332.5, 150, 10, o.expiryCap, { size: 6.2, color: T.caption, align: 'right' });
    imgOrPh(S, T, D.hasImg.expiry, 'expiry.png', 40, 342, 360, 114, '연도별 만기 도래 면적 차트 — 미확보');

    seclabel(S, T, 416, 175, o.tenantsTitle || '주요 임차인 (익명 · 가상)', 220, 9.4);
    if (o.tenants && o.tenants.length) {
      var rows = [['임차인', '층', '면적 (㎡ / 평)', '만기']];
      o.tenants.forEach(function (t) {
        rows.push([
          { text: t[0], sub: t[1], bold: true, fill: null, color: T.primary, align: 'left', size: 7.4, subSize: 6.2, subColor: T.caption, pad: 5 },
          { text: t[2], align: 'center', size: 7.2 },
          { text: t[3], sub: t[4], align: 'right', size: 7.2, subSize: 6.0, fill: null, pad: 5 },
          { text: t[5], align: 'center', size: 7.6, bold: true, fill: null, pad: 3, color: T.primary }
        ]);
      });
      tbl(S, T, 416, 191, 324, [98, 50, 88, 56], rows,
        { header: true, headerH: 20, rowH: 26, fontSize: 7.2, headerSize: 7.2, firstColFill: null, pad: 4 });
    } else {
      S.rect(416, 191, 324, 150, T.tile);
      S.rect(416, 191, 2.6, 150, T.accent);
      S.text(430, 199, 296, 14, '주요 임차인 — 미확보', { size: 8.4, bold: true, color: T.primary });
      S.text(430, 218, 296, 110, o.noTenantsNote || '물건 DB에 임차인별 렌트롤(층·면적·만기) 기록이 없습니다. NDA 체결 후 IM·데이터룸에서 제공합니다.', { size: 7.4, color: '#3B4757', leading: 1.5 });
    }
    S.text(416, 380, 324, 76, o.bullets, { size: 7.6, color: T.text, leading: 1.33, spaceAfter: 3.0, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  function tmProcess(T, D, sel, C) {
    var S = new Slide(), o = D.tproc;
    header(S, T, o.eyebrow, o.headline, o.intro);
    seclabel(S, T, 40, 112, '거래 절차 (안)', 200);
    timeline(S, T, 130.0, 31.0, o.steps);
    S.rect(40, 330, 380, 122, T.tile);
    S.rect(40, 330, 2.5, 122, T.accent);
    S.text(54, 337, 360, 12, '비밀유지 및 유의사항 (Confidentiality & Disclaimer)', { size: 7.8, bold: true, color: T.primary });
    S.text(54, 351, 356, 96, o.disclaimer, { size: 6.9, color: '#3B4757', leading: 1.54 });
    contactPanel(S, T, sel);
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ①: Executive Summary ──────────────────────────────────── */
  function imExec(T, D, C) {
    var S = new Slide(), o = D.exec, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    var kw = (CW - 5 * 7) / 6.0;
    for (i = 0; i < 6; i++) {
      var k = o.kpis[i] || ['', '', '', ''];
      kpi(S, T, 40 + i * (kw + 7), 114, kw, 54, k[0], k[1], k[2], k[3], 14.8);
    }
    var cw2 = (CW - 14) / 2.0;
    for (i = 0; i < 4; i++) {
      var p = o.pillars[i] || ['', '', '', ''];
      var col = i % 2, row = Math.floor(i / 2);
      var x = 40 + col * (cw2 + 14), y = 178 + row * 136;
      S.rect(x, y, cw2, 126, T.tile);
      S.rect(x, y, cw2, 2.6, T.accent);
      S.text(x + 12, y + 10, 30, 18, p[0], { size: 12.5, bold: true, color: T.accent });
      S.text(x + 38, y + 11.5, cw2 - 46, 14, p[1], { size: 10.8, bold: true, color: T.primary });
      S.text(x + 12, y + 35, cw2 - 24, 52, p[2], { size: 8.5, color: '#3B4757', leading: 1.5 });
      S.line(x + 12, y + 88, x + cw2 - 12, y + 88, T.border, 0.8);
      S.text(x + 12, y + 94, cw2 - 24, 14, p[3], { size: 8.4, bold: true, color: T.accentText });
    }
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ②: Asset Overview ─────────────────────────────────────── */
  function imAsset(T, D, C) {
    var S = new Slide(), o = D.asset, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    seclabel(S, T, 40, 112, '자산 프로필', 200);
    tbl(S, T, 40, 126, 372, [100, 272], o.profile, { header: false, rowH: 23.0, fontSize: 7.5, pad: 5 });
    S.text(40, 412, 372, 20, o.profileNote, { size: 6.4, color: T.caption, leading: 1.4 });

    seclabel(S, T, 424, 112, o.rightsTitle, 316);
    tbl(S, T, 424, 126, 316, [86, 230], [o.rightsHdr].concat(o.rights),
      { header: true, headerH: 20, rowH: 25.5, fontSize: 7.2, headerSize: 7.2, pad: 4.5 });

    seclabel(S, T, 424, 316, '소유 · 관리 구조', 200);
    var bx = [424, 534, 644], bw = 96;
    for (i = 0; i < 3; i++) {
      var b = o.boxes[i] || ['', '', ''];
      var x = bx[i];
      S.rect(x, 332, bw, 50, T.tile);
      S.rect(x, 332, bw, 2.0, T.accent);
      S.text(x + 7, 337, bw - 10, 9, b[0], { size: 6.2, color: T.caption });
      S.text(x + 7, 347, bw - 10, 12, b[1], { size: 7.4, bold: true, color: T.primary });
      S.text(x + 7, 360, bw - 10, 12, b[2], { size: 6.6, color: T.text });
      if (i < 2) S.text(x + bw + 2.5, 350, 12, 18, '›', { size: 13, bold: true, color: T.accent, align: 'center' });
    }
    S.text(424, 392, 316, 62, o.bullets, { size: 7.4, color: T.text, leading: 1.36, spaceAfter: 3.0, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ④: Market Overview ────────────────────────────────────── */
  function imMarket(T, D, C) {
    var S = new Slide(), o = D.market;
    header(S, T, o.eyebrow, o.headline, o.intro);
    imgOrPh(S, T, D.hasImg.market, 'market_gbd.png', 40, 122, 360, 200, '권역 시장 지표 차트 — 미확보');
    S.text(40, 324, 360, 10, o.imgCap, { size: 6.4, color: T.caption });
    S.text(40, 342, 360, 112, o.bullets, { size: 7.8, color: T.text, leading: 1.36, spaceAfter: 4.5, hanging: 9 });
    seclabel(S, T, 424, 112, o.cmpTitle, 316);
    tbl(S, T, 424, 126, 316, [116, 92, 108], o.cmpRows, { header: true, headerH: 20, rowH: 26, fontSize: 7.3, headerSize: 7.3, pad: 4.5 });
    seclabel(S, T, 424, 312, o.commentTitle, 316);
    S.text(424, 326, 316, 112, o.commentary, { size: 7.8, color: T.text, leading: 1.38, spaceAfter: 4.5, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ⑤: Comparable Sales & Leases ──────────────────────────── */
  function imComps(T, D, C) {
    var S = new Slide(), o = D.comps;
    header(S, T, o.eyebrow, o.headline, o.intro);
    var AL1 = ['left', 'center', 'right', 'center', 'right', 'right', 'center', 'left'];
    var AL2 = ['left', 'center', 'right', 'center', 'right', 'right', 'right', 'center'];
    function toRows(src, aligns, avgRow) {
      var out = src.map(function (r) {
        return r.map(function (v, ci) { return { text: String(v == null ? '' : v), align: aligns[ci] || 'left' }; });
      });
      if (avgRow) out.push(avgRow.map(function (v, ci) {
        return { text: String(v == null ? '' : v), align: aligns[ci] || 'left', bold: true, fill: T.hlFill };
      }));
      return out;
    }
    seclabel(S, T, 40, 110, 'A. 비교 거래 사례 (매각 · 가상 예시)', 420, 9.0);
    var hdr = ['구분', '권역', '연면적 (㎡)', '거래시점', '거래가액 (억원)', '평당가 (만원/평)', 'Cap Rate', '비고'];
    tbl(S, T, 40, 124, 700, [50, 56, 80, 62, 88, 94, 64, 206], [hdr].concat(toRows(o.sales, AL1, o.salesAvg)),
      { header: true, headerH: 19, rowH: 21.5, fontSize: 7.2, headerSize: 7.0, pad: 4 });
    seclabel(S, T, 40, 278, 'B. 비교 임대 사례 (가상 예시)', 420, 9.0);
    var hdr2 = ['구분', '권역', '임대면적 (㎡)', '층', '명목임대료 (원/평·월)', '관리비 (원/평·월)', 'NOC (원/평·월)', '시점'];
    tbl(S, T, 40, 292, 700, [70, 56, 84, 44, 122, 112, 106, 60], [hdr2].concat(toRows(o.leaseRows, AL2, o.leaseOurs)),
      { header: true, headerH: 19, rowH: 21.5, fontSize: 7.2, headerSize: 7.0, pad: 4 });
    S.text(40, 408, 700, 44, o.notes, { size: 6.4, color: T.caption, leading: 1.45 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ⑥: Building Specs ─────────────────────────────────────── */
  function imSpecs(T, D, C) {
    var S = new Slide(), o = D.ispec;
    header(S, T, o.eyebrow, o.headline, o.intro);
    tbl(S, T, 40, 124, 372, [96, 276], [['구분', '내용']].concat(o.rows),
      { header: true, headerH: 20, rowH: 22.3, fontSize: 7.4, headerSize: 7.4, pad: 4.5 });
    seclabel(S, T, 424, 112, o.planeTitle, 316);
    if (D.hasImg.plane) {
      S.rect(424, 128, 316, 142, WHITE, T.border, 0.8);
      S.rect(432, 136, 206, 126, '#DCE6F0');
      S.rect(644, 136, 88, 126, '#E3E7EE');
      S.text(436, 178, 198, 30,
        [[[o.plane.avail, { size: 8.4, bold: true, color: T.primary }]],
         [[o.plane.sub, { size: 6.4, color: T.caption }]]],
        { size: 8.4, align: 'center', leading: 1.5 });
      S.text(646, 170, 84, 56,
        [[[o.plane.core, { size: 6.8, bold: true, color: T.text }]],
         [[o.plane.coreArea, { size: 7.0, bold: true, color: T.text }]],
         [[o.plane.corePct, { size: 6.4, color: T.caption }]]],
        { size: 6.8, align: 'center', leading: 1.45 });
    } else {
      S.rect(424, 128, 316, 142, T.tile, T.border, 0.8);
      S.text(434, 190, 296, 18, o.planeNote, { size: 7.6, color: T.caption, align: 'center', valign: 'middle' });
    }
    S.text(424, 274, 316, 10, D.hasImg.plane ? o.planeNote : '', { size: 6.3, color: T.caption });
    seclabel(S, T, 424, 294, '층별 면적 유형', 316);
    S.text(424, 310, 316, 100, o.planeBullets, { size: 7.7, color: T.text, leading: 1.36, spaceAfter: 3.5, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ⑦: Stacking Plan ──────────────────────────────────────── */
  function imStacking(T, D, C) {
    var S = new Slide(), o = D.stacking;
    header(S, T, o.eyebrow, o.headline, o.intro);
    imgOrPh(S, T, D.hasImg.stacking, 'stacking.jpg', 40, 118, 350, 322, '층별 스태킹 플랜 — 미확보');
    S.text(40, 442, 350, 10, o.caption, { size: 6.4, color: T.caption });
    var hdr = ['층', '총면적 (㎡)', '임대가능 (㎡)', '임대중 (㎡)', '공실 (㎡)', '임차인'];
    var rows = [hdr];
    (o.rows || []).forEach(function (r) {
      var isSum = /^(지상 소계|합계|소계)$/.test(String(r[0]).trim());
      rows.push(r.map(function (v, ci) {
        var c = { text: String(v == null ? '' : v), align: (ci === 0 ? (isSum ? 'left' : 'center') : 'right') };
        if (isSum) { c.bold = true; c.fill = T.hlFill; c.color = T.primary; if (ci === 5) c.align = 'center'; }
        else if (ci === 4 && String(v) !== '0.00' && String(v) !== '—' && String(v) !== MISS) { c.bold = true; c.color = T.accentText; c.fill = T.hlFill2; }
        return c;
      }));
    });
    tbl(S, T, 406, 124, 334, [50, 56, 56, 56, 46, 70], rows,
      { header: true, headerH: 20, rowH: 23.0, fontSize: 6.9, headerSize: 6.6, pad: 3.5, cellAlign: 'right' });
    S.text(406, 424, 334, 28, o.note, { size: 6.2, color: T.caption, leading: 1.4 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ⑧: Detailed Rent Roll ─────────────────────────────────── */
  function imRentroll(T, D, C) {
    var S = new Slide(), o = D.rentroll, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    var kw = (CW - 4 * 8) / 5.0;
    for (i = 0; i < 5; i++) {
      var k = o.kpis[i] || ['', '', '', ''];
      kpi(S, T, 40 + i * (kw + 8), 112, kw, 44, k[0], k[1], k[2], k[3], 13.8);
    }
    if (o.tenants && o.tenants.length) {
      var hdr = [{ text: '임차인', align: 'left' }, '층', '임대면적 (㎡ / 평)', '보증금 (원)', '월 임대료 (원)',
        '월 관리비 (원)', 'NOC (원/평·월)', '계약기간', '갱신옵션'];
      var rows = [hdr];
      o.tenants.forEach(function (t) {
        rows.push([
          { text: t[0], sub: t[1], bold: true, color: T.primary, align: 'left', size: 7.4, subSize: 6.2, subColor: T.caption, pad: 4 },
          { text: t[2], align: 'center', size: 6.9 },
          { text: t[3], sub: t[4], align: 'right', size: 7.2, subSize: 6.0, pad: 4 },
          { text: t[5], align: 'right', size: 7.2 },
          { text: t[6], align: 'right', size: 7.2, bold: true },
          { text: t[7], align: 'right', size: 7.2 },
          { text: t[8], align: 'right', size: 7.2 },
          { text: t[9], sub: t[10], align: 'center', size: 6.8, subSize: 6.0 },
          { text: t[11], align: 'center', size: 6.8 }
        ]);
      });
      if (o.vacancy) {
        var v = o.vacancy;
        rows.push([
          { text: '공실', sub: v.label, bold: true, color: T.accentText, align: 'left', size: 7.4, subSize: 6.2, subColor: T.caption, pad: 4, fill: T.hlFill2 },
          { text: v.floors, align: 'center', size: 6.9, fill: T.hlFill2 },
          { text: v.area, sub: v.py, align: 'right', size: 7.2, subSize: 6.0, pad: 4, fill: T.hlFill2 },
          { text: '—', align: 'right', size: 7.2, fill: T.hlFill2 },
          { text: '—', align: 'right', size: 7.2, fill: T.hlFill2 },
          { text: '—', align: 'right', size: 7.2, fill: T.hlFill2 },
          { text: '—', align: 'right', size: 7.2, fill: T.hlFill2 },
          { text: '—', align: 'center', size: 6.8, fill: T.hlFill2 },
          { text: '공실', align: 'center', size: 6.8, fill: T.hlFill2 }
        ]);
      }
      if (o.total) {
        var tt = o.total;
        var hc = function (t, align, bold) { return { text: t, fill: T.hlFill, bold: bold !== false, align: align || 'right', color: T.primary }; };
        rows.push([
          { text: '합계 / 평균', sub: tt.sub, bold: true, align: 'left', size: 7.3, subSize: 5.9, subColor: T.caption, pad: 4, fill: T.hlFill },
          hc('—', 'center'),
          { text: tt.area, sub: tt.py, align: 'right', bold: true, size: 7.2, subSize: 6.0, fill: T.hlFill },
          hc(tt.dep), hc(tt.rent), hc(tt.maint), hc(tt.noc), hc(tt.wale, 'center'), hc('—', 'center', false)
        ]);
      }
      tbl(S, T, 40, 164, 700, [112, 46, 68, 76, 76, 74, 60, 112, 76], rows,
        { header: true, headerH: 24, rowH: 26.5, fontSize: 7.2, headerSize: 6.6, pad: 3.5, cellAlign: 'right' });
    } else {
      S.rect(40, 164, 700, 210, T.tile);
      S.rect(40, 164, 2.6, 210, T.accent);
      S.text(54, 174, 660, 16, '상세 렌트롤 — 미확보', { size: 9.4, bold: true, color: T.primary });
      S.text(54, 196, 660, 150, o.noTenantsNote || '물건 DB에 임차인별 렌트롤(면적·보증금·임대료·관리비·NOC·계약기간) 기록이 없습니다. NDA 체결 후 IM·데이터룸에서 제공합니다.', { size: 8.0, color: '#3B4757', leading: 1.55 });
    }
    S.text(40, 406, 700, 44, o.notes, { size: 6.9, color: T.text, leading: 1.4, spaceAfter: 2.0, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ⑨: Lease Expiry & WALE ────────────────────────────────── */
  function imExpiry(T, D, C) {
    var S = new Slide(), o = D.expiry, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    imgOrPh(S, T, D.hasImg.expiryBig, 'expiry_big.png', 40, 122, 360, 150, '연도별 만기 도래 면적 차트 — 미확보');
    S.text(40, 274, 360, 10, o.imgCap, { size: 6.3, color: T.caption });
    seclabel(S, T, 40, 294, '만기 집중 리스크 점검', 316);
    S.text(40, 310, 360, 142, o.bullets, { size: 7.7, color: T.text, leading: 1.38, spaceAfter: 4.0, hanging: 9 });
    var hdr = ['만기', '임차인', '면적 (㎡)', '비중', '누적', '잔존', '비고'];
    var rows = [hdr];
    (o.rows || []).forEach(function (r) {
      rows.push([
        { text: r[0], align: 'center', bold: true, size: 7.2 },
        { text: r[1], align: 'left', size: 7.0, pad: 4 },
        { text: r[2], align: 'right', size: 7.0 },
        { text: r[3], align: 'right', size: 7.0, bold: true },
        { text: r[4], align: 'right', size: 7.0 },
        { text: r[5], align: 'right', size: 7.0 },
        { text: r[6], align: 'center', size: 6.6 }
      ]);
    });
    if (o.total) {
      rows.push(o.total.map(function (v, ci) {
        return { text: v, align: (ci === 1 ? 'left' : ci === 0 || ci === 6 ? 'center' : 'right'), fill: T.hlFill, bold: true, color: T.primary, size: (ci === 6 ? 6.6 : 7.0), pad: (ci === 1 ? 4 : undefined) };
      }));
    }
    tbl(S, T, 406, 124, 334, [38, 68, 56, 42, 42, 40, 56], rows,
      { header: true, headerH: 20, rowH: 22.5, fontSize: 7.0, headerSize: 6.8, pad: 3.5, cellAlign: 'right' });

    var kw = (334 - 16) / 3.0;
    for (i = 0; i < 3; i++) {
      var k = o.kpis[i] || ['', '', '', ''];
      kpi(S, T, 406 + i * (kw + 8), 318, kw, 52, k[0], k[1], k[2], k[3], 14.5);
    }
    S.rect(406, 378, 334, 72, T.tile);
    S.rect(406, 378, 2.6, 72, T.accent);
    S.text(416, 384, 316, 62,
      [[[o.waleBox[0], { size: 7.0, bold: true, color: T.accentText }]],
       [[o.waleBox[1], { size: 7.2, color: T.primary, bold: true }]],
       [[o.waleBox[2], { size: 6.8, color: T.text }]],
       [[o.waleBox[3], { size: 6.4, color: T.caption }]]],
      { size: 7.0, leading: 1.55 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ⑩: Operating Income (NOI) ─────────────────────────────── */
  function imNoi(T, D, C) {
    var S = new Slide(), o = D.noi, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    var HF = T.hlFill;
    var rows = [['항목', '금액 (백만원)', '비고 / 비중']];
    o.rows.forEach(function (r) {
      var lab = r[0], amt = r[1], note = r[2], style = r[3];
      if (style === 'noi') {
        rows.push([
          { text: lab, bold: true, color: WHITE, fill: T.primary, size: 8.0, pad: 4 },
          { text: amt, bold: true, color: WHITE, fill: T.primary, size: 8.4, align: 'right', pad: 4 },
          { text: note, color: '#D8E0EA', fill: T.primary, size: 7.0, align: 'left', pad: 4 }
        ]);
      } else if (style === 'sum') {
        rows.push([
          { text: lab, bold: true, color: T.primary, fill: HF, size: 7.6, pad: 4 },
          { text: amt, bold: true, color: T.primary, fill: HF, size: 7.6, align: 'right', pad: 4 },
          { text: note, color: T.caption, fill: HF, size: 6.8, align: 'left', pad: 4 }
        ]);
      } else {
        rows.push([
          { text: lab, color: T.text, size: 7.4, pad: 4 },
          { text: amt, color: T.text, size: 7.4, pad: 4, align: 'right' },
          { text: note, color: T.caption, size: 6.8, align: 'left', pad: 4 }
        ]);
      }
    });
    tbl(S, T, 40, 124, 420, [196, 92, 132], rows,
      { header: true, headerH: 20, rowH: 21.6, fontSize: 7.3, headerSize: 7.0, pad: 4, cellAlign: 'left', firstColFill: null, firstColBold: false, firstColColor: T.text });
    S.text(40, 414, 420, 42, o.notes, { size: 6.4, color: T.caption, leading: 1.45 });

    var kw = (266 - 8) / 2.0;
    var pos = [[474, 124], [474 + kw + 8, 124], [474, 186], [474 + kw + 8, 186]];
    for (i = 0; i < 4; i++) {
      var k = o.kpis[i] || ['', '', '', ''];
      kpi(S, T, pos[i][0], pos[i][1], kw, 56, k[0], k[1], k[2], k[3], 14.0);
    }
    seclabel(S, T, 474, 254, '산정 가정 · 유의사항', 266);
    S.text(474, 270, 266, 178, o.assumptions, { size: 7.5, color: T.text, leading: 1.38, spaceAfter: 4.0, hanging: 9 });
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── IM 슬라이드 ⑪: Transaction Structure & Contact ────────────────────── */
  function imProcess(T, D, sel, C) {
    var S = new Slide(), o = D.iproc, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    seclabel(S, T, 40, 108, '거래 절차 (안)', 200, 9.0);
    timeline(S, T, 124.0, 24.0, o.steps);
    seclabel(S, T, 40, 278, o.checkTitle, 260, 8.8);
    for (i = 0; i < o.checklist.length; i++) {
      var col = i % 2, row = Math.floor(i / 2);
      var x = 40 + col * 192, y = 293 + row * 16.5;
      S.rect(x, y + 0.5, 8.4, 8.4, T.accent);
      S.text(x, y + 0.9, 8.4, 9, '✓', { size: 5.8, bold: true, color: WHITE, align: 'center', leading: 1.0 });
      S.text(x + 12, y - 0.5, 178, 11, o.checklist[i], { size: 7.2, color: T.text });
    }
    S.rect(40, 349, 380, 106, T.tile);
    S.rect(40, 349, 2.5, 106, T.accent);
    S.text(54, 355, 360, 12, '비밀유지 및 유의사항 (Disclaimer)', { size: 7.6, bold: true, color: T.primary });
    S.text(54, 368, 356, 84, o.disclaimer, { size: 6.7, color: '#3B4757', leading: 1.5 });
    contactPanel(S, T, sel);
    takeaway(S, T, o.takeaway);
    footer(S, T, C, o.source);
    return S;
  }

  /* ── Leasing Flyer (1 page) ────────────────────────────────────────────── */
  function flyerSlide(T, D, sel, C) {
    var S = new Slide(), o = D.flyer, i;
    header(S, T, o.eyebrow, o.headline, o.intro);
    imgOrPh(S, T, D.hasImg.flyerPhoto, 'flyer_photo.jpg', 40, 120, 260, 168, '자산 전경 이미지 — 미확보');
    S.text(40, 290, 260, 10, o.photoCap, { size: 6.4, color: T.caption });
    var kw = (424 - 3 * 8) / 4.0;
    for (i = 0; i < 4; i++) {
      var k = o.kpis[i] || ['', '', '', ''];
      kpi(S, T, 316 + i * (kw + 8), 120, kw, 52, k[0], k[1], k[2], k[3], 14.5);
    }
    tbl(S, T, 316, 182, 424, [92, 332], o.rows, { header: false, rowH: 21.0, fontSize: 7.3, pad: 4.5 });
    seclabel(S, T, 40, 306, '입지 · 접근성', 260, 8.8);
    S.text(40, 320, 260, 62, o.locBullets, { size: 7.3, color: T.text, leading: 1.36, spaceAfter: 3.0, hanging: 8 });
    seclabel(S, T, 316, 356, '빌딩 스펙 요약', 260, 8.8);
    S.text(316, 370, 424, 42, o.specBullets, { size: 7.3, color: T.text, leading: 1.36, spaceAfter: 3.0, hanging: 8 });
    contactStrip(S, T, sel);
    footer(S, T, C, o.source);
    return S;
  }

  /* ═════════════════════════════════════════════════════════════════════════
     샘플 데이터 — 「테헤란 스퀘어 타워 (가상 샘플)」 (nai_build_v3.py 시안 데이터 그대로)
     ═════════════════════════════════════════════════════════════════════════ */

  function cellSpec(op, ri, ci, raw, T) {
    var s = (raw && typeof raw === 'object') ? raw : { text: raw };
    var isHead = op.header && ri === 0;
    var out = {};
    if (isHead) {
      out.fill = (s.fill !== undefined) ? s.fill : op.headerFill;
      out.color = (s.color !== undefined) ? s.color : op.headerColor;
      out.bold = (s.bold !== undefined) ? s.bold : true;
      out.size = (s.size !== undefined) ? s.size : op.headerSize;
      out.align = (s.align !== undefined) ? s.align : 'center';
    } else {
      out.fill = (s.fill !== undefined) ? s.fill : ((ci === 0 && op.firstColFill) ? op.firstColFill : null);
      out.bold = (s.bold !== undefined) ? s.bold : (ci === 0 ? op.firstColBold : false);
      out.color = (s.color !== undefined) ? s.color : ((ci === 0 && op.firstColFill) ? op.firstColColor : op.bodyColor);
      out.size = (s.size !== undefined) ? s.size : op.fontSize;
      out.align = (s.align !== undefined) ? s.align : ((ci === 0 && op.firstColFill) ? 'center' : op.cellAlign);
    }
    out.text = (s.text == null) ? '' : String(s.text);
    out.sub = s.sub ? String(s.sub) : '';
    out.subSize = (s.subSize !== undefined) ? s.subSize : (out.size - 1);
    out.subColor = (s.subColor !== undefined) ? s.subColor : ((T && T.caption) || '#5B6573');
    out.pad = (s.pad !== undefined) ? s.pad : op.pad;
    return out;
  }

  function tableHTML(op, T) {
    var h = '<table class="v3-op v3-tbl" style="left:' + px(op.x) + ';top:' + px(op.y) + ';width:' + px(op.w) + '">';
    h += '<colgroup>' + op.colW.map(function (cw) { return '<col style="width:' + px(cw) + '">'; }).join('') + '</colgroup><tbody>';
    for (var ri = 0; ri < op.rows.length; ri++) {
      var row = op.rows[ri], rh = op.heights[ri] || op.rowH;
      h += '<tr style="height:' + px(rh) + '">';
      for (var ci = 0; ci < op.colW.length; ci++) {
        var cs = cellSpec(op, ri, ci, row[ci], T);
        var st = 'height:' + px(rh) + ';';
        if (cs.fill) st += 'background:' + cs.fill + ';';
        st += 'color:' + cs.color + ';font-size:' + cs.size + 'pt;font-weight:' + (cs.bold ? 700 : 400) + ';text-align:' + cs.align + ';';
        st += 'padding:0 ' + px(cs.pad) + ';border:0.5pt solid ' + op.border + ';';
        h += '<td' + (cs.text === MISS ? ' class="v3-miss"' : '') + ' style="' + st + '">' + esc(cs.text) +
          (cs.sub ? '<div class="v3-sub" style="font-size:' + cs.subSize + 'pt;color:' + cs.subColor + ';font-weight:400;line-height:1.15">' + esc(cs.sub) + '</div>' : '') + '</td>';
      }
      h += '</tr>';
    }
    h += '</tbody></table>';
    return h;
  }

  function opHTML(op, editable) {
    var a = '';
    if (op.a) for (var k in op.a) if (Object.prototype.hasOwnProperty.call(op.a, k)) a += ' ' + k + '="' + esc(op.a[k]) + '"';
    var cls = (op.cls ? ' ' + op.cls : '');
    if (op.t === 'rect') {
      var st = 'left:' + px(op.x) + ';top:' + px(op.y) + ';width:' + px(op.w) + ';height:' + px(op.h) + ';';
      st += 'background:' + (op.fill ? op.fill : 'transparent') + ';';
      if (op.line) st += 'border:' + px(op.lw) + ' solid ' + op.line + ';';
      return '<div class="v3-op' + cls + '"' + a + ' style="' + st + '"></div>';
    }
    if (op.t === 'line') {
      var dx = op.x2 - op.x1, dy = op.y2 - op.y1;
      if (Math.abs(dx) >= Math.abs(dy)) {
        var lx = Math.min(op.x1, op.x2);
        return '<div class="v3-op" style="left:' + px(lx) + ';top:' + px(op.y1 - op.lw / 2) + ';width:' + px(Math.abs(dx)) + ';height:' + px(op.lw) + ';background:' + op.color + '"></div>';
      }
      var ly = Math.min(op.y1, op.y2);
      return '<div class="v3-op" style="left:' + px(op.x1 - op.lw / 2) + ';top:' + px(ly) + ';width:' + px(op.lw) + ';height:' + px(Math.abs(dy)) + ';background:' + op.color + '"></div>';
    }
    if (op.t === 'img') {
      return '<img class="v3-op" src="' + esc(assetUrl(op.name)) + '" alt="" draggable="false" style="left:' + px(op.x) + ';top:' + px(op.y) + ';width:' + px(op.w) + ';height:' + px(op.h) + '">';
    }
    if (op.t === 'text') {
      var st2 = 'left:' + px(op.x) + ';top:' + px(op.y) + ';width:' + px(op.w) + ';height:' + px(op.h) + ';';
      st2 += 'font-size:' + op.size + 'pt;line-height:' + op.leading + ';color:' + op.color + ';';
      st2 += 'font-weight:' + (op.bold ? 700 : 400) + ';text-align:' + op.align + ';';
      if (op.valign === 'middle') st2 += 'justify-content:center;';
      else if (op.valign === 'bottom') st2 += 'justify-content:flex-end;';
      if (op.hanging) st2 += 'padding-left:' + px(op.hanging) + ';text-indent:-' + px(op.hanging) + ';';
      if (op.nowrap) st2 += 'white-space:nowrap;word-break:normal;';
      var isEd = !!(editable && op.k);
      var attr = isEd ? ' contenteditable="true" spellcheck="false" data-v3-k="' + esc(op.k) + '"' : '';
      var inner = '';
      for (var pi = 0; pi < op.paras.length; pi++) {
        var p = op.paras[pi], lastP = pi === op.paras.length - 1;
        var pst = (op.spaceAfter && !lastP) ? ' style="margin:0 0 ' + px(op.spaceAfter) + ' 0"' : '';
        inner += '<p' + pst + '>' + p.map(function (r) {
          var ov = r.ov || {};
          var rs = '';
          if (ov.size) rs += 'font-size:' + ov.size + 'pt;';
          if (ov.bold !== undefined) rs += 'font-weight:' + (ov.bold ? 700 : 400) + ';';
          if (ov.color) rs += 'color:' + ov.color + ';';
          return rs ? '<span style="' + rs + '">' + esc(r.t) + '</span>' : esc(r.t);
        }).join('') + '</p>';
      }
      var missCls = (op.paras.length === 1 && op.paras[0].length === 1 && String(op.paras[0][0].t).trim() === MISS) ? ' v3-miss' : '';
      return '<div class="v3-op v3-t' + missCls + (isEd ? ' v3-ed' : '') + '"' + attr + ' style="' + st2 + '">' + inner + '</div>';
    }
    return '';
  }

  function slideHTML(s, editable, T) {
    var ops = s.slide.ops.map(function (op) { return op.t === 'table' ? tableHTML(op, T) : opHTML(op, editable); }).join('');
    return '<section class="v3-slide" data-v3-slide="' + esc(s.id) + '" style="background:' + s.slide.bg + '">' + ops + '</section>';
  }
  function docHTML(doc, editable) {
    var T = doc.theme;
    return '<div class="v3-doc' + (editable ? ' v3-edit' : '') + '" style="--v3-accent:' + T.accent + ';--v3-primary:' + T.primary + '">' +
      doc.slides.map(function (s) { return slideHTML(s, editable, T); }).join('') + '</div>';
  }

  /* ═════════════════════════════════════════════════════════════════════════


  /* ═════════════════════════════════════════════════════════════════════════
     NBL 물류 물건 레코드 → 문서 데이터(D)
     · 값이 없으면 만들지 않고 '미확보'(MISS)로 둡니다.
     · 렌트롤·매입원가: [물류 물건 → 플라이어·렌트롤] 업로드본(nbl:flyer:v1)의
       ASSET_NAME이 이 물건과 같은 경우에만 계산 결과를 씁니다.
     ═════════════════════════════════════════════════════════════════════════ */
  function flyerStateFor(name) {
    try {
      var raw = localStorage.getItem('nbl:flyer:v1'); if (!raw) return null;
      var fp = JSON.parse(raw); if (!fp || !Array.isArray(fp.rows) || !fp.rows.length) return null;
      var an = String((fp.kv || {}).ASSET_NAME || '').replace(/\s+/g, '').toLowerCase();
      var pn = String(name || '').replace(/\s+/g, '').toLowerCase();
      if (!an || !pn) return null;
      if (an.indexOf(pn) < 0 && pn.indexOf(an) < 0) return null;
      return fp;
    } catch (e) { return null; }
  }
  function yearOf(s) { var mm = String(s || '').match(/(\d{4})/); return mm ? mm[1] : ''; }
  function parseDate(s) { var t = String(s || '').replace(/[.\/]/g, '-').slice(0, 10); var d = new Date(t); return isNaN(d.getTime()) ? null : d; }

  function nblD(p, o) {
    o = o || {};
    var ext = !!o.external;
    var SP = null;
    try { SP = (window.NBL_3DSPEC && window.NBL_3DSPEC.fromAsset) ? window.NBL_3DSPEC.fromAsset(p, 'props') : null; } catch (e) { SP = null; }
    var asof = p.updated || ((window.NBL_DATA || {}).meta || {}).as_of || asOfLabel();
    var name = p.name || p.id;
    var where = p.address || '';
    var region = p.region || '';
    var useZone = p.zone || '';
    var zone = [p.zone, p.zone_jigu].filter(Boolean).join(' · ') || useZone || '';
    var sec = p.sub || '물류센터';
    var gfaPy = (SP && SP.gfaPy) ? Math.round(SP.gfaPy) : (+p.size_py || 0);
    var gfaM2 = (SP && SP.gfaM2) ? Math.round(SP.gfaM2) : 0;
    var gfa = gfaPy ? (nf(gfaPy) + '평' + (gfaM2 ? ' (' + nf(gfaM2) + '㎡)' : '')) : (p.gfa || p.scale || '');
    var site = p.zone_daeji || p.land || ((SP && SP.landPy) ? (nf(Math.round(SP.landPy)) + '평') : '');
    var floors = (SP && SP.floorsAbove) ? ('지상 ' + SP.floorsAbove + '층' + (SP.floorsBelow ? ' / 지하 ' + SP.floorsBelow + '층' : '') + ((SP.grades && SP.grades.floors === '가정') ? ' (가정)' : '')) : '';
    var fh = (SP && SP.fh) ? (n1(SP.fh) + 'm' + (((SP.assumed || []).join(' ').indexOf('층고') >= 0) ? ' (가정)' : '')) : '';
    var temp = (SP && SP.temp) ? SP.temp : '';
    var docks = (SP && SP.docks) ? (SP.docks + '개') : '';
    var footprint = (SP && SP.footprintM2 > 0) ? (n0(SP.footprintM2 / PY) + '평 (추정 · 연면적 ÷ 층수)') : '';
    var farL = p.zone_far_legal || '', farA = p.zone_far_applied || '';
    var jimok = p.zone_jimok || '', pilji = p.zone_pilji_m2 || '';
    var owner = p.amc || p.owner || '';
    var status = p.status || '';
    var price = p.price || '';
    var note = ext ? '' : String(p.notes || '');
    var complete = '';
    var cm = String(p.notes || '').match(/준공\s*(\d{4})[.\-]?\s*(\d{1,2})?/);
    if (cm) complete = cm[1] + (cm[2] ? '.' + pad2(+cm[2]) : '');
    if (!complete) { cm = String(p.notes || '').match(/(\d{4})[.\-]\s?(\d{1,2})\s?준공/); if (cm) complete = cm[1] + '.' + pad2(+cm[2]); }
    var srcP = (ext
      ? '* Source : NBL 공개 물건 자료' + (p.zone_src ? ' · ' + p.zone_src : '') + ' · 기준 ' + asof
      : '* Source : NBL 물건 DB' + (p.id ? ' (' + p.id + ')' : '') + (p.zone_src ? ' · ' + p.zone_src : '') + ' · 기준 ' + asof);

    /* ── 물류창고 등록현황 입주업체(NBL_NLIC) ── */
    var NL = (window.NBL_NLIC && (window.NBL_NLIC.items || {}))[p.id] || null;
    var nlic = (NL && NL.t && NL.t.length) ? NL.t : [];
    var regM2 = 0;
    nlic.forEach(function (t) { regM2 += (+t.gen || 0) + (+t.cold || 0) + (+t.other || 0) + (+t.store || 0); });
    var nlicPct = (gfaM2 > 0 && regM2 > 0) ? (regM2 / gfaM2 * 100) : null;

    /* ── 렌트롤·매입원가(플라이어 업로드본) ── */
    var FL = flyerStateFor(name), FM = null;
    if (FL && window.NBLFlyer && window.NBLFlyer.computeModel) {
      try { FM = window.NBLFlyer.computeModel(FL.kv || {}, FL.rows || []); } catch (e) { FM = null; }
    }
    var leaseRate = '', vacRate = '', waleTxt = '', annualTxt = '', rentAvgTxt = '';
    var tenantsCR = [], stackingRows = null, expiryRows = [], expiryTotal = null, noiv = null;
    if (FM) {
      var T0 = FM.tot, R0 = FM.rent;
      if (T0.totalPy > 0) {
        leaseRate = n1(R0.occ * 100) + '%';
        vacRate = n1(R0.vac * 100) + '%';
      }
      if (R0.wavg != null) rentAvgTxt = nf(Math.round(R0.wavg)) + '원/평·월';
      if (R0.annual) annualTxt = nf(Math.round(R0.annual / 1e8 * 10) / 10) + '억원';
      /* WALE — 만기일이 있는 임대 행의 면적가중 잔존기간(년) */
      var now = parseDate(asof) || new Date(); var sw = 0, swy = 0; var exMap = {};
      (FM.rows || []).forEach(function (r) {
        if (r.state !== '임대') return;
        var py = r.leasePy != null ? r.leasePy : (r.leaseM2 != null ? r.leaseM2 / PY : 0);
        var ed = parseDate(r.expire);
        if (ed && py > 0) { var yrs = Math.max(0, (ed - now) / (365.25 * 86400000)); sw += py; swy += py * yrs; var yk = yearOf(r.expire) || '미확인'; exMap[yk] = (exMap[yk] || 0) + py; }
        if (r.state === '임대' && py > 0) {
          tenantsCR.push([r.tenant || '임차인 미기재', (r.temp || '') + (r.seg ? ' · ' + r.seg : ''), r.floor || '—',
            n0(r.leaseM2 || 0), n0(py), n0(r.depTotal || 0), n0(r.rentMo || 0), '—', '—',
            (r.start || '—') + '~' + (r.expire || '—'), '', r.note || '—']);
        }
      });
      if (sw > 0) waleTxt = n1(swy / sw) + '년';
      var exKeys = Object.keys(exMap).sort(); var cum = 0, totE = 0;
      exKeys.forEach(function (k) { totE += exMap[k]; });
      exKeys.forEach(function (k) { cum += exMap[k]; expiryRows.push([k, '—', n0(exMap[k]), n1(exMap[k] / totE * 100) + '%', n1(cum / totE * 100) + '%', '', '']); });
      if (expiryRows.length > 6) expiryRows = expiryRows.slice(0, 6);
      if (totE > 0) expiryTotal = ['합계', '—', n0(totE), '100.0%', '—', '', ''];
      noiv = FM.noi || null;
    }

    /* ── 권역 시장(NBL_MARKET) ── */
    var mk = window.NBL_MARKET || {}; var mkRows = ((mk.latest || {}).rows) || [];
    function mkFind(rg, tp) { for (var i = 0; i < mkRows.length; i++) if (mkRows[i].region === rg && mkRows[i].temp === tp) return mkRows[i]; return null; }
    var nkS = mkFind('전국', '상온'), nkC = mkFind('전국', '저온'), nkA = mkFind('전국', '전체');
    var mkAsOf = ((mk.latest || {}).asof) || ((mk.meta || {}).asof) || '';
    function mkTxt(r) { return r ? (n1(r.rent_avg) + '만원/평·월 (n=' + r.n + ')') : MISS; }

    var L = { rate: leaseRate, vac: vacRate, wale: waleTxt, annual: annualTxt, rent: rentAvgTxt, area: (FM && FM.tot && FM.tot.leasedPy ? nf(Math.round(FM.tot.leasedPy)) + '평' : '') };
    var D = { id: p.id, sample: false, name: name, tag: '', hasImg: {}, _ctx: null };

    D.cover = {
      sub: [
        [region, sec, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · ') || name,
        [temp ? temp + ' 물류센터' : '', floors].filter(Boolean).join(' · ')
      ],
      detTM: [orMiss(where), [useZone, site ? '대지 ' + site : ''].filter(Boolean).join(' · ') || MISS,
        [floors, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · ') || MISS],
      detIM: [orMiss(where), [useZone, site ? '대지 ' + site : ''].filter(Boolean).join(' · ') || MISS,
        [gfa ? '연면적 ' + gfa : '', floors, L.rate ? '임대율 ' + L.rate : ''].filter(Boolean).join(' · ') || MISS],
      noteTM: 'NDA 체결 전 배포용 요약본입니다. 렌트롤·임대료·가격 등 상세 정보는 NDA 후 IM에서 제공합니다.',
      noteIM: '본 자료는 자산 소개 목적의 정보 제공 자료로, 투자 권유가 아닙니다. 기재된 수치는 기준일 현재 확인된 내용이며, 실사 결과에 따라 달라질 수 있습니다.',
      faint: '기준 ' + asof
    };

    D.ov = {
      eyebrow: '01   ·   자산 개요',
      headline: [name, region, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · '),
      intro: '본 자산은 ' + orMiss(where) + '에 위치한 ' + [temp, sec].filter(Boolean).join(' ') + ' 자산' + (gfa ? '으로, 연면적 ' + gfa + ' 규모입니다.' : '입니다.'),
      kpis: [
        ['대지면적', (SP && SP.landPy) ? nf(Math.round(SP.landPy)) : (site ? clip(site, 12) : MISS), (SP && SP.landPy) ? '평' : '', (SP && SP.landM2) ? nf(Math.round(SP.landM2)) + '㎡' : ''],
        ['연면적', gfaPy ? nf(gfaPy) : MISS, gfaPy ? '평' : '', gfaM2 ? nf(gfaM2) + '㎡' : ''],
        ['규모', floors ? (floors.indexOf('지상 ') === 0 ? floors.replace('지상 ', '').split(' / ')[0] : clip(floors, 10)) : MISS, '', floors || '층수 미확인'],
        ['준공', complete || MISS, '', ''],
        ['등록 입주', nlicPct != null ? n1(nlicPct) : MISS, nlicPct != null ? '%' : '', nlicPct != null ? '연면적 대비 등록면적' : '등록현황 미확인']
      ],
      rows: [
        ['소재지', orMiss(where)],
        ['용도 · 권역', [sec, region].filter(Boolean).join(' · ') || MISS],
        ['용도지역', orMiss(zone)],
        ['대지면적', orMiss(site)],
        ['건폐율 / 용적률', [farL, farA].filter(Boolean).join(' / ') || MISS],
        ['규모', orMiss(floors)],
        ['연면적', orMiss(gfa)],
        ['층고 · 도크', [fh || MISS, docks || MISS].join(' · ')],
        ['온도 · 준공', [temp || MISS, complete || MISS].join(' · ')],
        ['소유 · 운용', orMiss(owner)],
        ['거래 현황 · 가격', [status || MISS, price || ''].filter(Boolean).join(' · ')]
      ],
      photoCap: '자산 전경 — 이미지 미확보',
      facts: [
        '•  소재지 — ' + orMiss(where),
        '•  규모 — ' + [orMiss(floors), gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · '),
        '•  스펙 — ' + [fh ? '층고 ' + fh : '', docks ? '도크 ' + docks : '', temp].filter(Boolean).join(' · '),
        '•  임대·입주 — ' + [L.rate ? '임대율 ' + L.rate : (nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '%' : '미확인'), waleTxt ? 'WALE ' + waleTxt : ''].filter(Boolean).join(' · '),
        '•  소유 · 운용 — ' + orMiss(owner)
      ],
      takeaway: [name, region, gfa ? '연면적 ' + gfa : '', nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '%' : ''].filter(Boolean).join(' · '),
      source: srcP
    };

    D.loc = {
      eyebrowTM: '02   ·   입지 및 교통 여건',
      eyebrowIM: '03   ·   입지 및 광역 교통 여건',
      headline: [where, region].filter(Boolean).join(' · ') || '입지 및 교통 여건',
      intro: '소재지는 ' + orMiss(where) + '이며, 권역은 ' + orMiss(region) + '입니다.',
      caption: '위치 모식도 — 미확보 (좌표 ' + ((p.lat != null && p.lng != null) ? (+p.lat).toFixed(5) + ', ' + (+p.lng).toFixed(5) : '미확인') + ')',
      access: [['소재지', orMiss(where)], ['권역', orMiss(region)], ['지번', orMiss(p.zone_jibun)]],
      features: ['•  소재지 — ' + orMiss(where), '•  권역 — ' + orMiss(region), '•  용도지역 — ' + orMiss(useZone), '•  지목 — ' + orMiss(jimok)],
      takeaway: [region, where].filter(Boolean).join(' · ') + ' — 접근성·소요시간 데이터 미확보',
      source: srcP
    };

    D.tspec = {
      eyebrow: '03   ·   건물 스펙 및 층별 구성',
      headline: [floors, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · ') || (name + ' — 건물 스펙'),
      intro: 'NBL 물건 DB·스펙 값 기준입니다. 확인되지 않은 항목은 미확보로 표기했습니다.',
      caption: '층별 스태킹 플랜 — 미확보',
      rows: [
        ['연면적', orMiss(gfa)], ['대지면적', orMiss(site)], ['법정 용적률', orMiss(farL)], ['적용 용적률', orMiss(farA)],
        ['규모 (층수)', orMiss(floors)], ['층고', orMiss(fh)], ['도크', orMiss(docks)], ['온도', orMiss(temp)],
        ['건축면적', orMiss(footprint)], ['지목 · 필지', [jimok || MISS, pilji || ''].filter(Boolean).join(' · ')], ['준공 · 소유', [complete || MISS, owner || ''].filter(Boolean).join(' · ')]
      ],
      bullets: ['•  연면적 — ' + orMiss(gfa), '•  규모 — ' + orMiss(floors) + ' · 층고 ' + orMiss(fh), '•  도크 — ' + orMiss(docks) + ' · 온도 ' + orMiss(temp), '•  준공 — ' + orMiss(complete)],
      takeaway: [sec, region, gfa ? '연면적 ' + gfa : '', floors].filter(Boolean).join(' · ') || name,
      source: srcP
    };

    D.lease = {
      eyebrow: '04   ·   임대 현황 요약',
      headline: [L.rate ? '임대율 ' + L.rate : '', L.wale ? 'WALE ' + L.wale : ''].filter(Boolean).join(' · ') || (nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '% (물류창고 등록현황 기준)' : '임대 현황 미확보'),
      intro: FM ? '플라이어·렌트롤에 올린 임대차 현황 파일 기준입니다.' : '임대차계약 기반 렌트롤이 없어 임대율·WALE는 미확보입니다. 아래 임차인은 물류창고 등록현황(국가물류통합정보센터) 기준입니다.',
      kpis: [
        ['임대율', L.rate ? L.rate.replace('%', '') : MISS, L.rate ? '%' : '', L.rate ? '렌트롤 기준' : (nlicPct != null ? '등록 기준 ' + n1(nlicPct) + '%' : '렌트롤 미입력')],
        ['공실률', L.vac ? L.vac.replace('%', '') : MISS, L.vac ? '%' : '', L.vac ? '렌트롤 기준' : '렌트롤 미입력'],
        ['WALE (면적가중)', waleTxt ? waleTxt.replace('년', '') : MISS, waleTxt ? '년' : '', waleTxt ? '만기일 기준' : '만기 데이터 미입력']
      ],
      donutCap: '임차인 업종 비중 — 미확보',
      expiryCap: '임대면적 기준',
      tenantsTitle: '주요 임차인 (물류창고 등록현황 기준)',
      tenants: tenantsCR.length ? tenantsCR.slice(0, 6).map(function (t) { return [t[0], t[1], t[2], t[3], t[4] + '평', t[9] === '—~—' ? '—' : t[9]]; })
        : nlic.slice(0, 6).map(function (t) { var m2 = (+t.gen || 0) + (+t.cold || 0) + (+t.other || 0) + (+t.store || 0); return [t.name, (t.rel || '등록') + ' · ' + (t.law || ''), '—', nf(Math.round(m2)), n0(m2 / PY) + '평', '—']; }),
      noTenantsNote: '임차인별 렌트롤(층·면적·만기)이 없어 미확보입니다. [물류 물건 → 플라이어·렌트롤]에 렌트롤 파일을 올리면 이 자리에 반영됩니다.',
      bullets: [
        '•  주요 임차인 — ' + (nlic.length ? clip(nlic.map(function (t) { return t.name; }).join(', '), 80) : MISS),
        '•  등록 입주 — ' + (nlicPct != null ? '연면적 대비 약 ' + n1(nlicPct) + '% (물류창고 등록현황 기준 · 실제 임대계약과 다를 수 있음)' : MISS),
        '•  임대료 — ' + (rentAvgTxt || MISS),
        '•  연 임대료 — ' + (annualTxt || MISS)
      ],
      takeaway: [L.rate ? '임대율 ' + L.rate : (nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '%' : '임대율 미확보'), L.wale ? 'WALE ' + L.wale : '', nlic.length ? '등록 임차인 ' + nlic.length + '곳' : ''].filter(Boolean).join(' · '),
      source: (FM ? '* Source : 플라이어·렌트롤 업로드본 · ' : '') + (nlic.length ? '물류창고 등록현황(NBL_NLIC) · ' : '') + '기준 ' + asof
    };

    D.tproc = {
      eyebrow: '05   ·   거래 개요 및 담당 연락처',
      headline: '비공개 매각 — NDA 체결 후 IM·Data Room을 제공합니다.',
      intro: [[['본 자산은 사전 자격 심사를 통과한 투자자를 대상으로 비공개 매각 절차를 진행하며, 세부 자료는 ', {}], ['NDA 체결 후 공개', { bold: true, c: 'P' }], ['됩니다.', {}]]],
      steps: NBL_STEPS_TM,
      disclaimer: tmDisclaimer(),
      takeaway: (ext ? '거래 문의 — NBL · 본 자료는 투자 권유가 아닙니다' : '거래 문의 — NBL · NAI Korea 물류 TFT · 본 자료는 투자 권유가 아닙니다'),
      source: ext ? '* Source : NBL · 기준일 ' + asOfLabel() : '* Source : NBL · NAI Korea 물류 TFT · 기준일 ' + asOfLabel()
    };

    /* ── IM ── */
    D.exec = {
      eyebrow: '01   ·   EXECUTIVE SUMMARY   ·   투자 하이라이트',
      headline: name + ' — ' + [region, sec, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · '),
      intro: '본 자산은 ' + orMiss(where) + '에 위치한 ' + [temp, sec].filter(Boolean).join(' ') + ' 자산으로, ' + [floors, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · ') + ' 규모입니다.',
      kpis: [
        ['연면적', gfaPy ? nf(gfaPy) : MISS, gfaPy ? '평' : '', gfaM2 ? nf(gfaM2) + '㎡' : ''],
        ['대지면적', (SP && SP.landPy) ? nf(Math.round(SP.landPy)) : MISS, (SP && SP.landPy) ? '평' : '', (SP && SP.landM2) ? nf(Math.round(SP.landM2)) + '㎡' : ''],
        ['층수', floors ? (SP && SP.floorsAbove ? String(SP.floorsAbove) : MISS) : MISS, floors && SP && SP.floorsAbove ? '층' : '', floors || '층수 미확인'],
        ['층고', fh ? fh.replace('m', '').replace(' (가정)', '') : MISS, fh ? 'm' : '', fh.indexOf('가정') >= 0 ? '가정' : (fh || '')],
        ['도크', docks ? docks.replace('개', '') : MISS, docks ? '개' : '', temp || ''],
        ['등록 입주', nlicPct != null ? n1(nlicPct) : MISS, nlicPct != null ? '%' : '', nlicPct != null ? '물류창고 등록현황' : '등록현황 미확인']
      ],
      pillars: [
        ['01', '자산 개요', [orMiss(where), useZone, site ? '대지 ' + site : '', complete ? '준공 ' + complete : ''].filter(Boolean).join(' · '), '연면적 ' + orMiss(gfa) + ' · ' + orMiss(floors)],
        ['02', '입지 · 권역', '소재지 ' + orMiss(where) + ' · 권역 ' + orMiss(region) + (zone ? ' · ' + zone : ''), '권역 ' + orMiss(region)],
        ['03', '스펙', [fh ? '층고 ' + fh : '', docks ? '도크 ' + docks : '', temp ? temp + ' ' + sec : '', farA ? '적용 용적률 ' + farA : ''].filter(Boolean).join(' · ') || MISS, gfa ? '연면적 ' + gfa : MISS],
        ['04', '임대 · 소유', [L.rate ? '임대율 ' + L.rate : (nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '%' : '임대 현황 미확인'), '소유·운용 ' + orMiss(owner), orMiss(status)].join(' · '), nlic.length ? '등록 임차인 ' + nlic.length + '곳' : orMiss(owner)]
      ],
      takeaway: [name, region, gfa ? '연면적 ' + gfa : '', nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '%' : ''].filter(Boolean).join(' · '),
      source: srcP
    };

    D.asset = {
      eyebrow: '02   ·   ASSET OVERVIEW   ·   자산 개요 및 권리·소유 현황',
      headline: '자산 개요 — ' + [orMiss(where), useZone, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · '),
      intro: [['NBL 물건 DB·공개자료 요약 기준의 자산 프로필과 권리·소유 현황입니다. 확인되지 않은 항목은 미확보로 표기했습니다.']],
      profile: [
        ['자산명', name], ['소재지', orMiss(where)], ['지번', orMiss(p.zone_jibun)], ['용도지역 / 지구', orMiss(zone)],
        ['대지면적', orMiss(site)], ['연면적', orMiss(gfa)], ['건폐율 / 용적률', [farL, farA].filter(Boolean).join(' / ') || MISS],
        ['규모 / 주용도', [floors, sec].filter(Boolean).join(' / ') || MISS], ['층고 / 도크', [fh, docks].filter(Boolean).join(' / ') || MISS],
        ['온도 · 준공', [temp || MISS, complete || MISS].join(' · ')], ['소유 · 운용', orMiss(owner)], ['거래 현황', orMiss(status)]
      ],
      profileNote: ['* Source : ' + srcP.replace(/^\* Source\s*:\s*/, ''), '  공시지가·권리관계는 실사·VDR 원본 서류로 확인 필요'],
      rightsTitle: '권리·소유 현황 (실사 전 · DB 기준)',
      rightsHdr: ['구분', '내용'],
      rights: [
        ['소유권', orMiss(owner)], ['근저당권 (1순위)', MISS], ['지상권 · 전세권', MISS], ['가압류 · 가처분', MISS],
        ['임대차 현황', [nlic.length ? '등록 임차인 ' + nlic.length + '곳' : '임차인 미확보', nlicPct != null ? '등록 ' + n1(nlicPct) + '%' : '', L.rate ? '임대율 ' + L.rate : ''].filter(Boolean).join(' · ')],
        ['공시지가', MISS]
      ],
      boxes: [['매도인', clip(owner || MISS, 12), ''], ['자산', clip(name, 12), [gfa, floors].filter(Boolean).join(' · ') || ''], ['문의', ext ? 'NBL' : 'NBL · NAI Korea', '물류 TFT']],
      bullets: [
        '•  권리관계 — 등기사항전부증명서·근저당 등 원본은 실사(데이터룸) 후 확인 필요',
        '•  소유구조 — ' + orMiss(owner),
        '•  토지 — ' + [useZone || MISS, jimok ? '지목 ' + jimok : '', pilji ? '필지 ' + pilji : ''].filter(Boolean).join(' · '),
        note ? '•  참고 — ' + clip(note, 150) : '•  비고 — 특이사항 미확보'
      ],
      takeaway: [name, gfa ? '연면적 ' + gfa : '', owner].filter(Boolean).join(' · ') + ' — 권리관계는 실사 원본으로 확인',
      source: srcP
    };

    D.market = {
      eyebrow: '04   ·   MARKET OVERVIEW   ·   권역 시장 동향',
      headline: (region || '물류') + ' 권역 시장 동향 — NBL 임대 리스팅 집계 기준' + (mkAsOf ? ' (' + mkAsOf + ')' : ''),
      intro: [['아래 지표는 NBL 임대 리스팅을 권역·온도별로 집계한 값입니다(표본 2건 미만은 숫자를 만들지 않고 표본 부족으로 표시).']],
      imgCap: '권역 시장 지표 차트 — 미확보',
      bullets: [
        '•  전국 상온 평당 월 임대료 — ' + mkTxt(nkS),
        '•  전국 저온 평당 월 임대료 — ' + mkTxt(nkC),
        '•  전국 전체 — ' + mkTxt(nkA),
        '•  참고 지표(Rsquare 물류 DB 25.4Q · 기준 2025-12-31)는 NBL [시장·동향] 탭에 있습니다.'
      ],
      cmpTitle: '전국 평균 vs 본 자산',
      cmpRows: [
        ['지표', '전국 평균', '본 자산'],
        ['상온 임대료 (만원/평·월)', nkS ? n1(nkS.rent_avg) : MISS, rentAvgTxt || MISS],
        ['저온 임대료 (만원/평·월)', nkC ? n1(nkC.rent_avg) : MISS, MISS],
        ['전체 임대료 (만원/평·월)', nkA ? n1(nkA.rent_avg) : MISS, MISS],
        ['임대율', MISS, L.rate || (nlicPct != null ? '등록 ' + n1(nlicPct) + '%' : MISS)],
        ['WALE', MISS, L.wale || MISS]
      ],
      commentTitle: '시장 코멘터리',
      commentary: [
        '•  전국 상온 표본 ' + (nkS ? nkS.n : 0) + '건 · 저온 ' + (nkC ? nkC.n : 0) + '건 · 전체 ' + (nkA ? nkA.n : 0) + '건 (기준 ' + (mkAsOf || asof) + ')',
        '•  본 자산 — ' + [region || '권역 미확인', temp || '', sec].filter(Boolean).join(' · '),
        '•  권역별 세부 지표는 NBL [시장·동향] 탭에서 확인'
      ],
      takeaway: (region || '물류') + ' ' + sec + ' — 전국 상온 ' + mkTxt(nkS),
      source: '* Source : NBL 임대 리스팅 집계(NBL_MARKET' + (mkAsOf ? ' · ' + mkAsOf : '') + ')'
    };

    D.comps = {
      eyebrow: '05   ·   COMPARABLE SALES & LEASES   ·   거래·임대 사례 비교',
      headline: '인근 거래·임대 사례 — 비교 사례 기록이 없어 미확보입니다.',
      intro: [['자산별 실거래·임대 사례를 입력하는 비교 템플릿입니다. 확인되지 않은 항목은 미확보로 표기합니다.']],
      sales: [['—', '—', '—', '—', '—', '—', '—', '비교 사례 미확보 — 리서치 입력 슬롯']],
      salesAvg: null,
      leaseRows: [['—', '—', '—', '—', '—', '—', '—', '—']],
      leaseOurs: ['본 자산', region || '—', L.area || (gfa ? '연면적 ' + clip(gfa, 14) : MISS), '—', rentAvgTxt || MISS, MISS, MISS, asof],
      notes: [
        '* 평당가 = 거래가액 ÷ 연면적(평) · Cap Rate = NOI ÷ 거래가액 · NOC = (임대료 + 관리비) × 3.3058㎡/평',
        '※ 비교 사례는 실제 딜 진행 시 인근 실거래·임대 사례로 대체 입력합니다. 본 자산 행은 렌트롤 기준 평균입니다.',
        '※ 비교 사례 미확보 시 「—」로 표기합니다.'
      ],
      takeaway: '비교 거래·임대 사례 — 미확보 · 본 자산 임대 현황은 렌트롤 기준',
      source: '* Source : 비교 사례 미확보 — 실사 시 검증 자료로 대체'
    };

    D.ispec = {
      eyebrow: '06   ·   BUILDING SPECS & ARCHITECTURE   ·   건축·설비 상세 스펙',
      headline: [sec, floors, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · ') + ' — 건축·설비 상세 스펙',
      intro: [['NBL 물건 DB·스펙 값 기준 건축·설비 스펙입니다. 확인되지 않은 항목은 미확보로 표기했습니다.']],
      rows: [
        ['층수', orMiss(floors)], ['층고', orMiss(fh)], ['도크', orMiss(docks)], ['온도', orMiss(temp)],
        ['연면적', orMiss(gfa)], ['대지면적', orMiss(site)], ['건축면적', orMiss(footprint)], ['법정 용적률', orMiss(farL)],
        ['적용 용적률', orMiss(farA)], ['지목', orMiss(jimok)], ['필지면적', orMiss(pilji)], ['준공', orMiss(complete)],
        ['소유 · 운용', orMiss(owner)]
      ],
      planeTitle: '기준층 평면 구성',
      planeNote: '기준층 평면 구성 — 미확보',
      planeBullets: [
        '•  규모 — ' + orMiss(floors), '•  연면적 — ' + orMiss(gfa) + ' · 대지면적 ' + orMiss(site),
        '•  건축면적 — ' + orMiss(footprint), '•  층고 — ' + orMiss(fh) + ' · 도크 ' + orMiss(docks),
        '•  준공 — ' + orMiss(complete)
      ],
      takeaway: [name, floors, gfa ? '연면적 ' + gfa : ''].filter(Boolean).join(' · '),
      source: srcP
    };

    D.stacking = {
      eyebrow: '07   ·   STACKING PLAN & FLOOR AREA   ·   층별 스태킹 플랜 및 면적표',
      headline: floors ? ('층별 스태킹 — ' + floors + (gfa ? ' · 연면적 ' + gfa : '')) : '층별 스태킹 — 층별 면적·임차인 기록이 없어 미확보입니다.',
      intro: [['층별 임대 현황과 면적 구성입니다. 확인되지 않은 항목은 미확보로 표기합니다.']],
      caption: '층별 스태킹 플랜 — 미확보',
      rows: [['—', MISS, MISS, MISS, MISS, '층별 면적·임차인 미확보']],
      note: ['※ 층별 스태킹·면적 구성은 NBL 물건 DB에 기록이 없습니다.', '  층수·층고는 스펙 값 기준이며, 실사(건축물대장·렌트롤)에서 반영합니다.'],
      takeaway: [name, gfa ? '연면적 ' + gfa : '', floors].filter(Boolean).join(' · ') + ' — 층별 스태킹 미확보',
      source: srcP
    };

    var rrTenants = tenantsCR.length ? tenantsCR : nlic.slice(0, 8).map(function (t) {
      var m2 = (+t.gen || 0) + (+t.cold || 0) + (+t.other || 0) + (+t.store || 0);
      return [t.name, (t.rel || '등록') + (t.law ? ' · ' + t.law : '') + ' (물류창고 등록현황 기준)', '—',
        n0(m2), n0(m2 / PY), MISS, MISS, MISS, MISS, '—', '', '—'];
    });
    var rrKpi = [
      ['임대율', L.rate ? L.rate.replace('%', '') : MISS, L.rate ? '%' : '', L.rate ? '렌트롤 기준' : '렌트롤 미입력'],
      ['임대면적', L.area ? clip(L.area, 10) : MISS, '', ''],
      ['월 임대료', (FM && FM.tot && FM.tot.monthly) ? nf(Math.round(FM.tot.monthly / 1e4)) + '만원' : MISS, '', (FM && FM.tot && FM.tot.monthly) ? '' : '렌트롤 미입력'],
      ['평균 임대료', rentAvgTxt || MISS, '', ''],
      ['등록 입주', nlicPct != null ? n1(nlicPct) : MISS, nlicPct != null ? '%' : '', '물류창고 등록현황']
    ];
    D.rentroll = {
      eyebrow: '08   ·   DETAILED RENT ROLL   ·   상세 렌트롤 (임차 현황)',
      headline: '상세 렌트롤 — ' + [L.rate ? '임대율 ' + L.rate : (nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '%' : '임대율 미확보'), L.wale ? 'WALE ' + L.wale : ''].filter(Boolean).join(' · '),
      intro: [['임대차 현황입니다. 렌트롤 파일을 올리면 임차인별 면적·보증금·임대료·계약기간이 이 표에 반영됩니다.']],
      kpis: rrKpi,
      tenants: rrTenants.length ? rrTenants.slice(0, tenantsCR.length ? 7 : 8) : null,
      isReg: !tenantsCR.length && rrTenants.length > 0,
      vacancy: null,
      total: (rrTenants.length && FM) ? { sub: '렌트롤 기준', area: n0(FM.tot.leasedM2 || 0), py: n0(FM.tot.leasedPy || 0) + '평', dep: n0(FM.tot.deposit || 0), rent: n0(FM.tot.monthly || 0), maint: '—', noc: '—', wale: waleTxt || '—' } : null,
      noTenantsNote: '렌트롤 파일이 없어 임차인별 상세(면적·보증금·임대료·관리비·NOC·계약기간)는 미확보입니다. 아래 임차인은 물류창고 등록현황(등록 면적) 기준입니다.\n\n등록 입주: ' + (nlic.length ? nlic.slice(0, 8).map(function (t) { var m2 = (+t.gen || 0) + (+t.cold || 0) + (+t.other || 0) + (+t.store || 0); return t.name + ' ' + nf(Math.round(m2)) + '㎡'; }).join(' / ') : '등록현황 미확인') + (nlicPct != null ? ' — 연면적 대비 약 ' + n1(nlicPct) + '% (등록 기준 · 실제 계약과 다를 수 있음)' : ''),
      notes: ['•  임대료 — ' + orMiss(rentAvgTxt), '•  연 임대료 — ' + orMiss(annualTxt), '•  등록 입주 — ' + (nlicPct != null ? n1(nlicPct) + '% (물류창고 등록현황 기준)' : MISS)],
      takeaway: [L.rate ? '임대율 ' + L.rate : '', L.wale ? 'WALE ' + L.wale : '', nlic.length ? '등록 임차인 ' + nlic.length + '곳' : ''].filter(Boolean).join(' · ') || '상세 렌트롤 — 미확보',
      source: (FM ? '* Source : 플라이어·렌트롤 업로드본 · ' : '') + (nlic.length ? '물류창고 등록현황(NBL_NLIC) · ' : '') + '기준 ' + asof
    };

    D.expiry = {
      eyebrow: '09   ·   LEASE EXPIRY PROFILE & WALE   ·   만기 프로파일 및 임대차 조건',
      headline: '만기 프로파일 — ' + (L.wale ? '면적가중 WALE ' + L.wale : 'WALE 미확보'),
      intro: [['임대차계약서 기준 만기 도래 분포입니다. 확인되지 않은 항목은 미확보로 표기합니다.']],
      imgCap: '연도별 만기 도래 면적 차트 — 미확보',
      bullets: [
        '•  WALE — ' + orMiss(L.wale), '•  만기 도래 분포 — ' + (expiryRows.length ? expiryRows.length + '개 연도' : '미확보 (임차인별 만기 데이터 없음)'),
        '•  갱신 반영 WALE — 미확보', '•  렌트롤 업로드 시 만기·갱신 조건이 반영됩니다'
      ],
      rows: expiryRows.length ? expiryRows : [['—', '임차인 미확보', MISS, MISS, MISS, MISS, '만기 데이터 없음']],
      total: expiryTotal,
      kpis: [['WALE (면적가중)', waleTxt ? waleTxt.replace('년', '') : MISS, waleTxt ? '년' : '', '기준일 ' + asof], ['갱신 반영 WALE', MISS, '', ''], ['2년 내 만기', MISS, '', '']],
      waleBox: ['WALE 산정식', 'WALE = Σ(임대면적 × 잔존기간) ÷ 임대면적', expiryRows.length ? '렌트롤의 만기일·임대면적으로 계산했습니다.' : '렌트롤(임차인별 만기)이 없어 산정하지 않았습니다.', '기준일 ' + asof],
      takeaway: 'WALE ' + orMiss(L.wale) + ' — 만기 프로파일은 렌트롤 입력 후 산출',
      source: (expiryRows.length ? '* Source : 플라이어·렌트롤 업로드본 · ' : '') + '기준 ' + asof
    };

    var noiRows, noiKpis, noiNotes, noiAss, noiHead;
    if (FM && noiv) {
      var m6 = function (v) { return nf(Math.round((v || 0) / 1e6)); };
      noiv = FM.noi;
      noiHead = '운영수지 — 플라이어·렌트롤 업로드본 기준' + (FM.acq && FM.acq.price ? ' · 매입가 ' + nf(Math.round(FM.acq.price / 1e8)) + '억원' : '');
      noiRows = [
        ['수입 · 잠재총임대료 (GPR)', m6(FM.rent.annual), '렌트롤 월 임대료 × 12', 'plain'],
        ['수입 · 렌트프리 손실', m6(-FM.rent.rfLoss), 'RF ' + n1(FM.rent.rfMonths) + '개월 반영', 'minus'],
        ['유효총수입 (EGI)', m6(noiv.egi), 'GPR − RF + 기타수입', 'sum'],
        ['비용 · 영업비용', m6(-noiv.opexUsed), (noiv.mode || 'EGI 비율') + ' · ' + n1((noiv.opexRatio || 0) * 100) + '%', 'sum'],
        ['순영업수익 (NOI)', m6(noiv.noiEff), 'EGI − OpEx' + (FM.acq && FM.acq.total ? ' · 실질 Cap ' + n1(noiv.capEff * 100) + '%' : ''), 'noi']
      ];
      noiKpis = [['순영업수익 (NOI)', m6(noiv.noiEff), '백만원', ''], ['유효총수입 (EGI)', m6(noiv.egi), '백만원', ''], ['NOI 마진', n1(noiv.egi ? noiv.noiEff / noiv.egi * 100 : NaN), '%', ''], ['실질 Cap Rate', (noiv.capEff != null) ? n1(noiv.capEff * 100) : MISS, (noiv.capEff != null) ? '%' : '', (FM.acq && FM.acq.price) ? '매입원가 ' + nf(Math.round(FM.acq.price / 1e8)) + '억원 기준' : '']];
      noiNotes = ['* 단위 백만원 · 연간 기준 (플라이어·렌트롤 업로드본의 가정값 포함)', '※ 관리비 수입·대응 운영비는 임차인 정산(별도)으로 순액 0 처리 · CapEx·보증금 운용수익 제외'];
      noiAss = ['•  렌트롤 — 임차인 ' + (FM.tot.leasedN || 0) + '건 · 임대면적 ' + nf(Math.round(FM.tot.leasedPy || 0)) + '평',
        '•  임대료 — ' + orMiss(rentAvgTxt) + ' (렌트롤 가중평균)', '•  OPEX — ' + (noiv.mode || '') + ' · ' + n1((noiv.opexRatio || 0) * 100) + '%',
        '•  취득원가(취득세·부대비용 포함) — ' + (FM.acq && FM.acq.total ? nf(Math.round(FM.acq.total / 1e8)) + '억원' : MISS),
        '•  본 수치는 투자 권유·가격 제시가 아닙니다'];
    } else {
      noiHead = '운영수지 — 렌트롤·매입원가가 없어 미확보입니다.';
      noiRows = [
        ['수입 · 잠재총임대료 (GPR)', MISS, '렌트롤 미입력', 'plain'],
        ['수입 · 공실 손실', MISS, '', 'minus'],
        ['유효총수입 (EGI)', MISS, '', 'sum'],
        ['비용 · 영업비용 계약', MISS, '', 'sum'],
        ['순영업수익 (NOI)', MISS, '렌트롤·OpEx 입력 후 산출', 'noi']
      ];
      noiKpis = [['순영업수익 (NOI)', MISS, '', ''], ['유효총수입 (EGI)', MISS, '', ''], ['NOI 마진', MISS, '', ''], ['잠재총임대료 (GPR)', MISS, '', '']];
      noiNotes = ['* 단위 백만원 · 연간 기준 (렌트롤·운영수지 기록 없음)', '※ [물류 물건 → 플라이어·렌트롤]에 렌트롤·매입원가를 올리면 이 표가 채워집니다'];
      noiAss = ['•  임대료 — ' + orMiss(rentAvgTxt), '•  등록 입주 — ' + (nlicPct != null ? n1(nlicPct) + '% (물류창고 등록현황 기준)' : MISS),
        '•  NOI 산출에는 렌트롤·OpEx(재산세·보험·유지보수) 입력이 필요합니다', '•  본 수치는 투자 권유·가격 제시가 아닙니다'];
    }
    D.noi = { eyebrow: '10   ·   OPERATING INCOME SUMMARY   ·   운영수지 요약 (NOI)', headline: noiHead,
      intro: [['임대차계약서·렌트롤 기준 연간 정상화 수익 구조입니다. 확인된 수치만 기재하며 미확보 항목은 비워 두지 않습니다.']],
      rows: noiRows, notes: noiNotes, kpis: noiKpis, assumptions: noiAss,
      takeaway: FM ? '순영업수익(NOI) ' + noiKpis[0][1] + '백만원 · ' + (noiKpis[3][1] !== MISS ? '실질 Cap ' + noiKpis[3][1] + '%' : '') : '운영수지(NOI) — 미확보 · 렌트롤·매입원가 입력 후 산출',
      source: (FM ? '* Source : 플라이어·렌트롤 업로드본 · ' : '') + '기준 ' + asof };

    D.iproc = {
      eyebrow: '11   ·   TRANSACTION STRUCTURE & SCHEDULE   ·   거래 구조·일정 및 담당 연락처',
      headline: '비공개 매각 — NDA 후 IM·VDR 열람, LOI·실사·SPA 순으로 진행합니다.',
      intro: [[['본 자산은 사전 자격 심사를 통과한 투자자를 대상으로 비공개 매각 절차를 진행하며, 세부 자료는 ', {}], ['NDA 체결 후 VDR을 통해 제공', { bold: true, c: 'P' }], ['됩니다.', {}]]],
      steps: NBL_STEPS_IM,
      checkTitle: 'VDR · 실사 체크리스트',
      checklist: ['등기사항전부증명서 · 토지대장', '임대차계약서 전부', '임대료·관리비 정산 내역', '건축물대장 · 설계도면', '재산세·보험·유지보수 증빙', '시설·설비 점검 보고서'],
      disclaimer: imDisclaimer(),
      takeaway: (ext ? '거래 문의 — NBL · 본 IM은 투자 권유가 아닙니다' : '거래 문의 — NBL · NAI Korea 물류 TFT · 본 IM은 투자 권유가 아닙니다'),
      source: ext ? '* Source : NBL · 기준일 ' + asOfLabel() : '* Source : NBL · NAI Korea 물류 TFT · 기준일 ' + asOfLabel()
    };

    D.flyer = {
      eyebrow: 'LEASING FLYER   ·   임대 마케팅용',
      headline: name + (temp ? ' — ' + temp : '') + ' 물류센터' + (L.area ? ' · ' + clip(L.area, 20) + ' 임대' : ''),
      intro: [[[ [region, sec, where].filter(Boolean).join(' · ') + ' — ', {}], [(ext ? '임대 문의: NBL' : '임대 문의: NBL · NAI Korea 물류 TFT'), { bold: true, c: 'P' }]]],
      photoCap: '자산 전경 — 이미지 미확보',
      kpis: [
        ['연면적', gfaPy ? nf(gfaPy) : MISS, gfaPy ? '평' : '', gfaM2 ? nf(gfaM2) + '㎡' : ''],
        ['층고', fh ? fh.replace('m', '').replace(' (가정)', '') : MISS, fh ? 'm' : '', fh.indexOf('가정') >= 0 ? '가정' : ''],
        ['도크', docks ? docks.replace('개', '') : MISS, docks ? '개' : '', ''],
        ['등록 입주', nlicPct != null ? n1(nlicPct) : MISS, nlicPct != null ? '%' : '', nlicPct != null ? '물류창고 등록현황' : '']
      ],
      rows: [
        ['자산명', name], ['소재지', orMiss(where)], ['규모 · 연면적', [floors || MISS, gfa || MISS].join(' · ')],
        ['층고 · 도크 · 온도', [fh || MISS, docks || MISS, temp || MISS].join(' · ')],
        ['용도지역', orMiss(zone)], ['준공 · 소유', [complete || MISS, owner || ''].filter(Boolean).join(' · ')],
        ['임대 현황', L.rate ? '임대율 ' + L.rate + (L.wale ? ' · WALE ' + L.wale : '') : (nlicPct != null ? '등록 입주 ' + n1(nlicPct) + '% (등록현황 기준)' : '미확보')],
        ['문의', (ext ? 'NBL' : 'NBL · NAI Korea 물류 TFT') + (rentAvgTxt ? ' · 임대료 ' + rentAvgTxt : '')]
      ],
      locBullets: ['•  소재지 — ' + orMiss(where), '•  권역 — ' + orMiss(region), '•  용도지역 — ' + orMiss(zone)],
      specBullets: ['•  규모 — ' + orMiss(floors) + ' · 연면적 ' + orMiss(gfa), '•  층고 — ' + orMiss(fh) + ' · 도크 ' + orMiss(docks) + ' · ' + orMiss(temp), '•  등록 입주 — ' + (nlicPct != null ? n1(nlicPct) + '% (물류창고 등록현황 기준)' : MISS)],
      source: srcP
    };
    return D;
  }



  /* ═════════════════════════════════════════════════════════════════════════
     문서 조립 · 화면 뷰어 · 인쇄(PDF)
     ═════════════════════════════════════════════════════════════════════════ */
  function buildSection(secId, T, D, docType, sel, C) {
    switch (secId) {
      case 'overview': return tmOverview(T, D, C);
      case 'location': return locationSlide(T, D, docType, C);
      case 'specs': return docType === 'im' ? imSpecs(T, D, C) : tmSpecs(T, D, C);
      case 'leasing': return tmLeasing(T, D, C);
      case 'process': return docType === 'im' ? imProcess(T, D, sel, C) : tmProcess(T, D, sel, C);
      case 'exec': return imExec(T, D, C);
      case 'asset': return imAsset(T, D, C);
      case 'market': return imMarket(T, D, C);
      case 'comps': return imComps(T, D, C);
      case 'stacking': return imStacking(T, D, C);
      case 'rentroll': return imRentroll(T, D, C);
      case 'expiry': return imExpiry(T, D, C);
      case 'noi': return imNoi(T, D, C);
      case 'flyer': return flyerSlide(T, D, sel, C);
    }
    return new Slide();
  }

  var ORDER = {
    tm: ['overview', 'location', 'specs', 'leasing', 'process'],
    flyer: ['flyer'],
    im: ['exec', 'asset', 'location', 'market', 'comps', 'specs', 'stacking', 'rentroll', 'expiry', 'noi', 'process']
  };

  function buildDoc(rec, kind, themeKey, external) {
    if (kind !== 'tm' && kind !== 'im' && kind !== 'flyer') kind = 'tm';
    var T = themeOf(themeKey || 'C');
    CUR_T = T;
    ND.external = !!external;
    ND.brand = ND.external ? 'NBL' : 'NBL · 내부 검토용';
    var D = nblD(rec, { external: !!external });
    var sel = ND.external ? [] : NBL_CONTACTS;
    var docLabel = DOCTYPE_LABEL[kind];
    var order = (kind === 'flyer') ? ['flyer'] : ['cover'].concat(ORDER[kind]);
    var total = order.length;
    var slides = [];
    order.forEach(function (secId, i) {
      var page = i + 1;
      var C = { page: page, total: total, doc: docLabel, name: D.name };
      var slide;
      if (secId === 'cover') slide = coverSlide(T, D, kind, total);
      else slide = buildSection(secId, T, D, kind, sel, C);
      slides.push({ id: secId, page: page, slide: slide });
    });
    CUR_T = null;
    return { docType: kind, theme: T, D: D, slides: slides, total: total, docLabel: docLabel, sel: sel };
  }

  /* ── 인쇄(PDF) — 780×540pt @page, 새 창에서 바로 인쇄 대화상자 ── */
  function printDoc(doc) {
    var cssBase = location.href.replace(/[?#].*$/, '').replace(/[^\/]*$/, '');
    var nm = String((doc.D && doc.D.name) || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/[()]/g, ' ').replace(/\s+/g, '_').replace(/^_+|_+$/g, '') || '물건';
    var code = doc.docType === 'tm' ? 'TM' : doc.docType === 'im' ? 'IM' : 'Flyer';
    var title = 'NBL_' + code + '_' + nm + '_' + dateStamp();
    var html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(title) + '</title>' +
      '<link rel="stylesheet" href="' + cssBase + 'assets/nbl_deck.css?v=20270101a">' +
      '<style>@page{size:780pt 540pt;margin:0}' +
      '@media print{html,body{background:#fff!important;margin:0!important;padding:0!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      'body.ndk-pw{display:block;background:#fff;margin:0}.ndk-pw .v3-doc{display:block;width:auto;background:#fff;zoom:1}' +
      '.ndk-pw .v3-slide{margin:0;box-shadow:none;page-break-after:always;break-after:page;page-break-inside:avoid}' +
      '.ndk-pw .v3-slide:last-child{page-break-after:auto;break-after:auto}}</style></head>' +
      '<body class="ndk-pw">' + docHTML(doc, false) +
      '<script>window.onload=function(){setTimeout(function(){try{window.focus();window.print();}catch(e){}},400);};<\/script></body></html>';
    var w = window.open('', '_blank');
    if (!w) { if (global.NBL && global.NBL.toast) global.NBL.toast('팝업이 막혀 인쇄 창을 열지 못했습니다 — 팝업 허용 후 다시 시도해 주세요.'); return false; }
    w.document.open(); w.document.write(html); w.document.close();
    return true;
  }

  /* ── 화면 뷰어(오버레이) ── */
  var VW = null;
  function closeViewer() {
    if (!VW) return;
    if (VW.ov && VW.ov.parentNode) VW.ov.parentNode.removeChild(VW.ov);
    document.removeEventListener('keydown', VW.onKey, true);
    document.body.classList.remove('ndk-open');
    VW = null;
  }
  function fitViewer() {
    if (!VW || !VW.ov) return;
    var host = VW.ov.querySelector('#ndkDoc'); if (!host) return;
    var avail = Math.min(window.innerWidth - 40, 1500);
    var sc = Math.max(0.5, Math.min(1.15, avail / 1040));
    try { host.style.zoom = sc; } catch (e) { /* noop */ }
  }
  function renderViewer() {
    if (!VW) return;
    var doc = buildDoc(VW.rec, VW.kind, VW.theme, VW.external);
    VW.doc = doc;
    var host = VW.ov.querySelector('#ndkDoc');
    if (host) host.innerHTML = docHTML(doc, false);
    var sub = VW.ov.querySelector('#ndkSub');
    if (sub) sub.textContent = DOCTYPE_LABEL[doc.docType] + ' · ' + doc.theme.name + ' · ' + (VW.external ? '외부 배포용' : '내부 검토용') + ' · ' + doc.total + 'p';
    var bs = VW.ov.querySelectorAll('[data-ndk-kind]');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', bs[i].getAttribute('data-ndk-kind') === VW.kind);
    bs = VW.ov.querySelectorAll('[data-ndk-theme]');
    for (i = 0; i < bs.length; i++) bs[i].classList.toggle('on', bs[i].getAttribute('data-ndk-theme') === VW.theme);
    bs = VW.ov.querySelectorAll('[data-ndk-ext]');
    for (i = 0; i < bs.length; i++) bs[i].classList.toggle('on', (bs[i].getAttribute('data-ndk-ext') === '1') === !!VW.external);
    fitViewer();
  }
  function openViewer(rec, kind, opts) {
    opts = opts || {};
    closeViewer();
    if (!rec) return;
    var ov = document.createElement('div');
    ov.className = 'ndk-ov'; ov.id = 'nblDeck';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', '티저·플라이어·IM');
    ov.innerHTML =
      '<div class="ndk-bar">' +
      '<b class="ndk-tt">📄 ' + esc(rec.name || rec.id) + '</b><span class="ndk-sub" id="ndkSub"></span><span class="ndk-sp"></span>' +
      '<span class="ndk-seg" role="group" aria-label="문서 유형">' +
        '<button type="button" data-ndk-kind="tm" title="티저(TM) — 요약 5장">티저·TM</button>' +
        '<button type="button" data-ndk-kind="flyer" title="리징 플라이어 — 1장">플라이어</button>' +
        '<button type="button" data-ndk-kind="im" title="IM — 상세 12장">IM</button></span>' +
      '<span class="ndk-seg" role="group" aria-label="테마">' +
        '<button type="button" data-ndk-theme="A" title="A안 Classic Red">A</button>' +
        '<button type="button" data-ndk-theme="B" title="B안 Modern White">B</button>' +
        '<button type="button" data-ndk-theme="C" title="C안 Executive Navy">C</button></span>' +
      '<span class="ndk-seg" role="group" aria-label="배포 구분">' +
        '<button type="button" data-ndk-ext="0" title="내부 검토용 — 담당 연락처·내부 메모 포함">내부용</button>' +
        '<button type="button" data-ndk-ext="1" title="외부 배포용 — NAI 이름·내부 메모·담당자 연락처 제외">외부용</button></span>' +
      '<button type="button" class="ndk-btn pri" data-ndk-print="1" title="인쇄 대화상자에서 PDF로 저장">🖨 인쇄 · PDF</button>' +
      '<button type="button" class="ndk-btn" data-ndk-close="1" aria-label="닫기">닫기 ✕</button>' +
      '</div>' +
      '<div class="ndk-body"><div class="ndk-docwrap"><div id="ndkDoc"></div></div></div>';
    document.body.appendChild(ov);
    document.body.classList.add('ndk-open');
    VW = { rec: rec, kind: kind || 'tm', theme: opts.theme || 'C', external: !!opts.external, ov: ov, doc: null };
    VW.onKey = function (e) { if (e.key === 'Escape' && VW) { e.stopPropagation(); closeViewer(); } };
    document.addEventListener('keydown', VW.onKey, true);
    ov.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-ndk-kind],[data-ndk-theme],[data-ndk-ext],[data-ndk-print],[data-ndk-close]') : null;
      if (!t) return;
      if (t.hasAttribute('data-ndk-close')) { closeViewer(); return; }
      if (t.hasAttribute('data-ndk-print')) { if (VW) printDoc(VW.doc); return; }
      if (t.hasAttribute('data-ndk-kind')) { VW.kind = t.getAttribute('data-ndk-kind'); renderViewer(); return; }
      if (t.hasAttribute('data-ndk-theme')) { VW.theme = t.getAttribute('data-ndk-theme'); renderViewer(); return; }
      if (t.hasAttribute('data-ndk-ext')) { VW.external = t.getAttribute('data-ndk-ext') === '1'; renderViewer(); return; }
    });
    window.addEventListener('resize', fitViewer);
    renderViewer();
  }

  var NBLDeck = {
    version: '1.0.0',
    open: openViewer, close: closeViewer, buildDoc: buildDoc, nblD: nblD,
    print: printDoc, themes: themeOf
  };
  global.NBLDeck = NBLDeck;
})(typeof window !== 'undefined' ? window : this);

