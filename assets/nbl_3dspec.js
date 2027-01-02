/* =========================================================================
   NBL — 3D 스펙 정규화 (2027-01-01)
   -------------------------------------------------------------------------
   물건 행(물류 물건·개발 인허가·후보 부지)과 개략 설계 계산 결과(calcMass)를
   NBL3DSim · map3d 가 함께 쓰는 하나의 스펙(spec)으로 정리합니다.

   · 값이 없는 항목은 null 로 둡니다. 임의의 숫자를 만들지 않습니다.
   · 층수처럼 공개값에 없는 항목은 '가정'으로 명시하고 basis 에 적습니다.
   · DEM(표고) 조회는 Open-Meteo Elevation(공개·CORS 허용)을 씁니다.
     실패하면 경사를 꾸미지 않고 평지(Δh=0)로 둡니다.
   ========================================================================= */
(function () {
  'use strict';
  var PY = 3.305785;
  var DEM_KEY = 'nbl:dem:v1:';

  /* ── 물류센터 차량 램프 설계 기준 (2027-01-02 · 램프 설계 정밀 반영) ─────────
     대형 화물차(5t·11t·트레일러)가 오르는 물류센터 차량 램프의 일반적인 설계 관행을
     정리한 NBL 자체 '추정' 기준입니다. 인허가·구조설계 기준이 아니며 화면에서는
     항상 '추정' 등급으로 표시합니다. */
  var RAMP_STD = {
    slopeRecMin: 6, slopeRecMax: 8, slopeMax: 10,      /* 권장 6~8% · 상한 10% 내외 */
    widthMin: 7.5, widthStd: 9.0, shoulder: 1.5,      /* 편도 7.5m + 여유 1.5m = 9.0m */
    twoLaneDivider: 1.0,                               /* 2차선 지그재그 중앙 분리 1.0m */
    landingMin: 12,                                    /* 상단 평탄 착지대(랜딩 존) 최소 12m */
    turningRadius: 15, trailerLen: 16.5,               /* 트레일러 외측 회전 반경(추정) · 트레일러 길이 */
    spiralMinInnerR: 6.5,                              /* 스파이럴 램프 내측 최소 반경(추정) */
    parapetH: 1.1, parapetTh: 0.35,                    /* 콘크리트 파라펫(측벽) 높이·두께 */
    laneW: 3.5, edgeLine: 0.16, centerLine: 0.14,      /* 차로 3.5m · 차선 마킹 폭 */
    vehicles: '5t·11t·트레일러',
    basis: '일반 6~8% 권장 · 10% 내외 상한 — 대형 화물차(5t·11t·트레일러) 램프 설계 관행을 정리한 NBL 자체 추정 기준(인허가·설계 기준 아님)'
  };

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = parseFloat(String(v).replace(/,/g, ''));
    return isFinite(n) ? n : null;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }
  function fmtInt(v) { return (v === null || v === undefined || !isFinite(+v)) ? '—' : Math.round(+v).toLocaleString('ko-KR'); }
  function fmt1(v) { return (v === null || v === undefined || !isFinite(+v)) ? '—' : (Math.round(+v * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 }); }
  function fmt2(v) { return (v === null || v === undefined || !isFinite(+v)) ? '—' : (Math.round(+v * 100) / 100).toLocaleString('ko-KR', { maximumFractionDigits: 2 }); }

  /* '3만3,868평' · '12만 9,390㎡' 같은 만 단위 표기를 숫자로 편 자유 문자열 */
  function manExpand(s) {
    return String(s == null ? '' : s)
      .replace(/(\d+(?:\.\d+)?)\s*만\s*(\d[\d,]*(?:\.\d+)?)/g, function (_, a, b) {
        return String(Math.round((parseFloat(a) * 10000 + parseFloat(b.replace(/,/g, ''))) * 100) / 100);
      })
      .replace(/(\d+(?:\.\d+)?)\s*만/g, function (_, a) { return String(Math.round(parseFloat(a) * 10000 * 100) / 100); });
  }
  /* 문자열에서 ㎡(m2) 값 */
  function m2FromText(s) {
    var t = manExpand(s);
    var m = t.match(/([\d,]+(?:\.\d+)?)\s*(?:㎡|m2|m²|제곱미터)/i);
    return m ? parseFloat(m[1].replace(/,/g, '')) : null;
  }
  /* 문자열에서 평 값 */
  function pyFromText(s) {
    var t = manExpand(s);
    var m = t.match(/([\d,]+(?:\.\d+)?)\s*(?:평|py)(?![a-z])/i);
    return m ? parseFloat(m[1].replace(/,/g, '')) : null;
  }
  /* '…대지 …' 구간만 뽑기 — 연면적 문구와 섞이지 않게 */
  function segAfter(text, kw) {
    var t = String(text == null ? '' : text);
    var i = t.indexOf(kw);
    if (i < 0) return '';
    var rest = t.slice(i + kw.length);
    var cut = rest.indexOf('·');
    return cut >= 0 ? rest.slice(0, cut) : rest;
  }

  /* 층수 — '지상1~4층' '지하2층/지상4층' '지하1~지상4층' 'B2~4F' '최고 3층' '1층' 등 */
  function parseFloors(text) {
    var t = String(text == null ? '' : text);
    var above = null, below = null, m;
    var SEP = '\\s*[~∼\\-–]\\s*';
    /* 지하 N ~ 지상 M */
    var r1 = new RegExp('지하\\s*(\\d+)\\s*(?:층)?' + SEP + '(?:지상\\s*)?(\\d+)\\s*층');
    if ((m = t.match(r1))) { below = +m[1]; above = +m[2]; }
    /* 지상 N ~ M (또는 지상 N ~ 지상 M) */
    if (above === null) {
      var r2 = new RegExp('지상\\s*(\\d+)\\s*(?:층)?' + SEP + '(?:지상\\s*)?(\\d+)\\s*층');
      if ((m = t.match(r2))) above = Math.max(+m[1], +m[2]);
    }
    /* 지하 N ~ M */
    if (below === null) {
      var r3 = new RegExp('지하\\s*(\\d+)\\s*(?:층)?' + SEP + '(?:지하\\s*)?(\\d+)\\s*층');
      if ((m = t.match(r3))) below = Math.max(+m[1], +m[2]);
    }
    /* B2~4F · B1~6F */
    if ((m = t.match(/B\s*(\d+)\s*[~∼\-–]\s*(\d+)\s*F/i))) {
      if (below === null) below = +m[1];
      if (above === null) above = +m[2];
    }
    /* 단일 표기 — 여러 동이 나열되면 가장 높은 층 */
    if (above === null) {
      var mas = t.match(/지상\s*(\d+)\s*층/g) || [];
      for (var ai = 0; ai < mas.length; ai++) { var av = +mas[ai].match(/\d+/)[0]; if (above === null || av > above) above = av; }
    }
    if (below === null) {
      var mbs = t.match(/지하\s*(\d+)\s*층/g) || [];
      for (var bi = 0; bi < mbs.length; bi++) { var bv = +mbs[bi].match(/\d+/)[0]; if (below === null || bv > below) below = bv; }
    }
    if (above === null) {
      var mg = t.match(/(?:^|[\s·,/(])(\d{1,2})\s*층/);
      if (mg) above = +mg[1];
    }
    if (above !== null) above = clamp(above, 1, 40);
    if (below !== null) below = clamp(below, 0, 10);
    return { above: above, below: below };
  }

  /* 온도 — 상온/저온(냉동·냉장)/복합 */
  function tempOf(text) {
    var s = String(text == null ? '' : text);
    var cold = /저온|냉동|냉장/.test(s), warm = /상온/.test(s);
    if (/복합/.test(s)) return '복합';
    if (cold && warm) return '복합';
    if (cold) return '저온';
    if (warm) return '상온';
    return '';
  }
  /* 층고·천장고 — '층고 10m' '천장 9.6m' '유효고 10m' '높이 12m' */
  function heightOf(text) {
    var t = String(text == null ? '' : text);
    var m = t.match(/(?:층고|천장고?|유효고|높이)\s*(?:약\s*)?(\d+(?:\.\d+)?)\s*m/i);
    return m ? parseFloat(m[1]) : null;
  }
  function docksOf(text) {
    var t = String(text == null ? '' : text);
    var m = t.match(/(?:접안\s*)?도크\s*(\d+)\s*(?:개소|개|베이|면)?/);
    return m ? Math.round(+m[1]) : null;
  }
  function coldRatioOf(temp) {
    if (temp === '저온') return 1;
    if (temp === '복합') return 0.5;
    return 0;
  }

  /* ── 용도지역 법정 상한(건폐율·용적률) — 국토의 계획 및 이용에 관한 법률 시행령 제84조·제85조 ──
     실제 적용 비율은 시·군·구 도시계획조례(더 낮게 정할 수 있음)·지구단위계획·개발진흥지구 특례로 달라집니다.
     그래서 이 표에서 나온 값은 언제나 '용도지역 기준 추정'으로만 표시합니다. */
  var ZONE_LIMITS = [
    [/제1종전용주거/, '제1종전용주거지역', 50, 100], [/제2종전용주거/, '제2종전용주거지역', 50, 150],
    [/제1종일반주거/, '제1종일반주거지역', 60, 200], [/제2종일반주거/, '제2종일반주거지역', 60, 250],
    [/제3종일반주거/, '제3종일반주거지역', 50, 300], [/준주거/, '준주거지역', 70, 500],
    [/중심상업/, '중심상업지역', 90, 1500], [/일반상업/, '일반상업지역', 80, 1300],
    [/근린상업/, '근린상업지역', 70, 900], [/유통상업/, '유통상업지역', 80, 1100],
    [/전용공업/, '전용공업지역', 70, 300], [/일반공업/, '일반공업지역', 70, 350], [/준공업/, '준공업지역', 70, 400],
    [/보전녹지/, '보전녹지지역', 20, 80], [/생산녹지/, '생산녹지지역', 20, 100], [/자연녹지/, '자연녹지지역', 20, 100],
    [/보전관리/, '보전관리지역', 20, 80], [/생산관리/, '생산관리지역', 20, 80], [/계획관리/, '계획관리지역', 40, 100],
    [/농림/, '농림지역', 20, 80], [/자연환경보전|자연보전/, '자연환경보전지역', 20, 80]
  ];
  function zoneLimit(zoneText) {
    var t = String(zoneText == null ? '' : zoneText).replace(/\s+/g, '');
    if (!t) return null;
    for (var i = 0; i < ZONE_LIMITS.length; i++) if (ZONE_LIMITS[i][0].test(t)) return { name: ZONE_LIMITS[i][1], bcr: ZONE_LIMITS[i][2], far: ZONE_LIMITS[i][3] };
    return null;
  }
  function pctOf(s) { var m = String(s == null ? '' : s).match(/([\d.]+)\s*%/); return m ? parseFloat(m[1]) : null; }

  /* ── 연속지적도 필지 폴리곤 — assets/nbl_parcels.js(NBL_PARCELS) ──
     NBL_PARCELS.rows['props:log-003'] = [pnu,…] → parcels[pnu] = [지번, 주소, 면적㎡, [ring…], 필지수]
     ring 좌표는 [lng, lat] 입니다. */
  function parcelOf(key) {
    try {
      var P = window.NBL_PARCELS; if (!P || !P.rows || !P.parcels) return null;
      var pnu = (P.rows[key] || [])[0]; if (!pnu) return null;
      var r = P.parcels[pnu]; if (!r || !r[3] || !r[3].length) return null;
      return { pnu: pnu, jibun: r[0] || '', addr: r[1] || '', areaM2: +r[2] || 0, rings: r[3], npar: r[4] || 1 };
    } catch (e) { return null; }
  }

  /* ── 지형 경사 분류 — 램프 유형(평지 인공 램프 / 경사지 자연 램프) 자동 분기 기준 ──
     추정 기준: 대지 평균 경사 5% 이상 그리고 고저차 5m 이상이면 경사지(자연 램프),
     그 미만은 평지(인공 램프). 물류센터 설계 관행(부지 성토·절토 여유, 램프 경사 10% 이하)을
     참고해 정한 NBL 자체 기준이며, 인허가·설계 기준이 아닙니다. */
  var SLOPE_MIN_PCT = 5, SLOPE_MIN_DH = 5;
  function slopeClass(slopePct, dh) {
    var sp = +slopePct || 0, d = +dh || 0;
    var isSlope = (sp >= SLOPE_MIN_PCT && d >= SLOPE_MIN_DH);
    return {
      kind: isSlope ? 'slope' : 'flat',
      slopePct: sp, dh: d, minPct: SLOPE_MIN_PCT, minDh: SLOPE_MIN_DH,
      ramp: isSlope ? 'natural' : 'artificial',
      rampLabel: isSlope ? '자연 램프(경사지 단차 직결 접안)' : '인공 램프(평지 — 측면 램프·교각)',
      basis: '추정 기준 — 대지 평균 경사 ' + SLOPE_MIN_PCT + '% 이상 그리고 고저차 ' + SLOPE_MIN_DH + 'm 이상이면 경사지(자연 램프), 그 미만은 평지(인공 램프)'
    };
  }

  /* ── 물건 행 → 스펙 ─────────────────────────────────────────────────────
     type: 'props' | 'dev' | 'mpl' | 'lease' | 'lm' 등 (지도 레이어 키) */
  function fromAsset(raw, type) {
    var x = raw || {};
    var ty = String(type || '');
    var spec = {
      origin: 'asset', key: ty + ':' + (x.id || ''), type: ty, id: x.id || '',
      name: x.name || x.title || x.id || '물건',
      address: x.address || '', status: x.status || x.sub || '', scale: x.scale || '',
      lat: num(x.lat), lng: num(x.lng),
      landM2: null, landPy: null, gfaM2: null, gfaPy: null, basementM2: null,
      footprintM2: null, floorsAbove: null, floorsBelow: 0, fh: null, clearH: null,
      bcr: null, far: null, zoneName: x.zone || '',
      bcrSrc: '', farSrc: '', bcrGrade: '', farGrade: '', farLegalTxt: '',
      parcel: null, siteBoundary: null, parcelFull: false, envelope: null, gfaDesignM2: null,
      temp: '', coldRatio: 0,
      docks: null, dockPitch: 3.8, apronD: 32,
      rampNeeded: false, rampLen: null, rampType: '', rampWidth: 9, rampLevels: 0, rampSlope: null,
      parkSlots: null,
      grades: {}, basis: [], assumed: [], gate: ''
    };
    var gradeText = [x.scale, x.gfa, x.land, x.zone_daeji, x.notes].join(' ');
    var measured = /실측|측량|도면\s*실측/.test(String(x.grade || '') + ' ' + String(x.zone_src || ''));

    /* 연면적 */
    var gfaSrc = '';
    var sSeg = segAfter(x.scale, '연면적');
    var g1 = m2FromText(sSeg); if (g1 === null) { var p1 = pyFromText(sSeg); if (p1 !== null) g1 = p1 * PY; }
    if (g1 !== null) { spec.gfaM2 = g1; gfaSrc = '규모(DB)'; }
    if (spec.gfaM2 === null) {
      var g2 = m2FromText(x.gfa); if (g2 === null) { var p2 = pyFromText(x.gfa); if (p2 !== null) g2 = p2 * PY; }
      if (g2 !== null) { spec.gfaM2 = g2; gfaSrc = '연면적(DB)'; }
    }
    if (spec.gfaM2 === null && ty !== 'mpl' && ty !== 'lease' && num(x.size_py) > 0) {
      spec.gfaM2 = num(x.size_py) * PY; gfaSrc = '연면적 평수(DB)';
    }
    if (spec.gfaM2 !== null) spec.gfaPy = spec.gfaM2 / PY;

    /* 대지면적 */
    var landSrc = '';
    var lCand = [x.zone_daeji, x.zone_pilji_m2, x.land, segAfter(x.scale, '대지')];
    for (var i = 0; i < lCand.length && spec.landM2 === null; i++) {
      var t = String(lCand[i] == null ? '' : lCand[i]);
      if (!t) continue;
      var lm = m2FromText(t);
      if (lm === null) { var lp = pyFromText(t); if (lp !== null) lm = lp * PY; }
      if (lm !== null && lm > 0) { spec.landM2 = lm; landSrc = i === 0 || i === 1 ? '대지(토지이음 필지)' : (i === 2 ? '대지(DB)' : '규모(DB)'); }
    }
    if (spec.landM2 === null && ty === 'mpl' && num(x.size_py) > 0) { spec.landM2 = num(x.size_py) * PY; landSrc = '대지 평수(DB)'; }
    if (spec.landM2 !== null) spec.landPy = spec.landM2 / PY;

    /* ── 토지 형상 — 연속지적도 필지 폴리곤(assets/nbl_parcels.js NBL_PARCELS) ──
       대지 경계 도형(siteBoundary, [lng,lat] 링)을 3D 모델의 실제 대지 외곽으로 씁니다.
       행의 대지면적과 필지 면적이 15% 넘게 다르면 그 도형은 대지 일부(다필지·좌표 오차)일 수 있어
       parcelFull=false 로 두고 배지에 알립니다. */
    var pKey = ty + ':' + (x.id || '');
    var pr = parcelOf(pKey);
    if (pr) {
      spec.parcel = { pnu: pr.pnu, jibun: pr.jibun, addr: pr.addr, areaM2: pr.areaM2, npar: pr.npar };
      spec.siteBoundary = pr.rings[0];
      spec.parcelFull = !(spec.landM2 && pr.areaM2 > 0 && Math.abs(spec.landM2 - pr.areaM2) / Math.max(spec.landM2, pr.areaM2) > 0.15);
      if (!spec.landM2 && pr.areaM2 > 0) { spec.landM2 = pr.areaM2; spec.landPy = pr.areaM2 / PY; landSrc = '연속지적도 필지'; }
      else if (!spec.parcelFull) spec.assumed.push('연속지적도 필지 도형(' + fmtInt(pr.areaM2) + '㎡)이 대지면적(' + fmtInt(spec.landM2) + '㎡)과 달라 — 도형은 대지 일부(다필지)일 수 있음');
    }

    /* 층수 — 규모 → 연면적 문구 순서 */
    var fl = parseFloors(x.scale || '');
    if (fl.above === null && fl.below === null) fl = parseFloors(x.gfa || '');
    spec.floorsAbove = fl.above; spec.floorsBelow = fl.below || 0;
    spec.grades.floors = spec.floorsAbove ? '확인(DB 표기)' : '미확인';

    /* ── 허용 건폐율·용적률 — ① 조사본 확인(NBL_FAR: 토지이음·조례) → ② 토지이음 적용 용적률(행 값) → ③ 용도지역 법정 상한(추정) ── */
    var fd = (window.NBL_FAR && NBL_FAR.items && NBL_FAR.items[x.id]) || null;
    var zoneTxt = String(x.zone || (fd && fd.zone) || '');
    if (!spec.zoneName && zoneTxt) spec.zoneName = zoneTxt;
    var zl = zoneLimit(zoneTxt);
    var appFar = pctOf(x.zone_far_applied);
    if (!(appFar > 0) && fd && fd.curFar > 0) appFar = +fd.curFar;
    if (fd && fd.allowFar > 0) { spec.far = +fd.allowFar; spec.farSrc = '허용 용적률 확인 — ' + (fd.allowBasis || '토지이음·조례 조사본'); spec.farGrade = '확인'; }
    else if (appFar > 0) { spec.far = appFar; spec.farSrc = '토지이음 적용 용적률' + (x.zone_far_legal ? ' (법정 ' + String(x.zone_far_legal) + ')' : ''); spec.farGrade = '확인(토지이음 적용값)'; }
    else if (zl) { spec.far = zl.far; spec.farSrc = '용도지역 법정 상한(' + zl.name + ' ' + zl.far + '%) — 시행령 제85조'; spec.farGrade = '용도지역 기준 추정'; }
    if (fd && fd.bcr > 0) { spec.bcr = +fd.bcr; spec.bcrSrc = '허용 건폐율 확인 — ' + (fd.allowBasis || '조례·성장관리방안'); spec.bcrGrade = '확인'; }
    else if (pctOf(x.zone_bcr) > 0) { spec.bcr = pctOf(x.zone_bcr); spec.bcrSrc = '건폐율(DB·토지이음 값)'; spec.bcrGrade = '확인'; }
    else if (zl) { spec.bcr = zl.bcr; spec.bcrSrc = '용도지역 법정 상한(' + zl.name + ' ' + zl.bcr + '%) — 시행령 제84조' + (x.zone_jigu ? ' · ' + String(x.zone_jigu) + ' 별도 완화 가능' : ''); spec.bcrGrade = '용도지역 기준 추정'; }
    spec.farLegalTxt = x.zone_far_legal || '';

    /* 온도 */
    var tp = tempOf([x.temp, x.use, x.scale].join(' '));
    if (!tp) tp = tempOf(x.notes || '');
    spec.temp = tp; spec.coldRatio = coldRatioOf(tp);

    /* 층고 */
    var hh = heightOf([x.scale, x.notes].join(' '));
    if (hh !== null && hh >= 4 && hh <= 20) { spec.fh = hh; spec.clearH = round(Math.max(3, hh - 1.3), 1); }

    /* 도크 */
    var dk = docksOf([x.scale, x.notes].join(' '));
    if (dk !== null && dk > 0 && dk <= 300) spec.docks = dk;

    /* 램프 경사 — 표기(예: '램프 경사 8%')가 있으면 그 값을 설계 기준으로 씁니다 */
    var slm = String([x.notes, x.scale].join(' ')).match(/경사\s*(\d+(?:\.\d+)?)\s*%/);
    if (slm) { var slv = parseFloat(slm[1]); if (slv >= 4 && slv <= 15) spec.rampSlope = slv; }

    spec.grades.area = measured ? '실측' : (spec.gfaM2 ? '확인(DB 공개값)' : '미확인');
    spec.grades.land = spec.landM2 ? '확인(DB 공개값)' : '미확인';
    spec.grades.floors = spec.floorsAbove ? '확인(DB 표기)' : '미확인';
    spec.grades.temp = tp ? '확인(DB 표기)' : '미확인';
    spec.grades.fh = spec.fh ? '확인(DB 표기)' : '가정';

    if (spec.gfaM2) spec.basis.push('연면적 ' + fmtInt(spec.gfaPy) + '평 (' + fmtInt(spec.gfaM2) + '㎡) · ' + gfaSrc);
    if (spec.landM2) spec.basis.push('대지 ' + fmtInt(spec.landPy) + '평 (' + fmtInt(spec.landM2) + '㎡) · ' + landSrc);
    if (spec.floorsAbove) spec.basis.push('지상 ' + spec.floorsAbove + '층' + (spec.floorsBelow ? ' / 지하 ' + spec.floorsBelow + '층' : '') + ' · 규모 표기');
    if (spec.fh) spec.basis.push('층고 ' + fmt1(spec.fh) + 'm · 표기값');
    if (tp) spec.basis.push(tp + ' · 표기값');

    /* ── 용적률·건폐율 적용 설계값 (2027-01-01) ──────────────────────────────
       건축면적 ≤ 대지면적 × 허용 건폐율, 지상 연면적 ≤ 대지면적 × 허용 용적률.
       층수·건축면적을 이 한도 안에서 산출하고, DB 연면적과 비교해 남깁니다. */
    var e = {
      landM2: spec.landM2, bcr: spec.bcr, bcrSrc: spec.bcrSrc, bcrGrade: spec.bcrGrade,
      far: spec.far, farSrc: spec.farSrc, farGrade: spec.farGrade, farLegalTxt: spec.farLegalTxt,
      fpMax: null, gfaMax: null, footprintM2: null, gfaDesignM2: null, floorsAbove: null, gfaDbM2: spec.gfaM2,
      bcrApplied: null, farApplied: null, floorsSrc: '', notes: []
    };
    if (spec.landM2 > 0 && spec.bcr > 0) e.fpMax = spec.landM2 * spec.bcr / 100;
    if (spec.landM2 > 0 && spec.far > 0) e.gfaMax = spec.landM2 * spec.far / 100;
    var gfaUse = spec.gfaM2;
    if (gfaUse && e.gfaMax && gfaUse > e.gfaMax * 1.005) {
      e.notes.push('DB 연면적 ' + fmtInt(gfaUse) + '㎡이(가) 허용 용적률 한도 ' + fmtInt(e.gfaMax) + '㎡를 넘어 한도로 줄임');
      gfaUse = e.gfaMax;
    }
    if (!gfaUse && e.gfaMax) { gfaUse = e.gfaMax; e.notes.push('연면적 미기재 — 허용 용적률 한도까지 채운 것으로 산출(추정)'); }
    var fa = spec.floorsAbove, fp = null;
    if (gfaUse) {
      if (fa) {
        fp = gfaUse / fa;
        if (e.fpMax && fp > e.fpMax + 0.5) {
          var nf = clamp(Math.ceil(gfaUse / e.fpMax - 1e-6), 1, 40);
          e.notes.push('건폐율 한도로 지상 층수 ' + fa + '→' + nf + '층 재산정'); fa = nf; fp = gfaUse / fa; e.floorsSrc = '산출(허용 용적률·건폐율 기준)';
        } else e.floorsSrc = spec.grades.floors === '확인(DB 표기)' ? 'DB 표기' : '';
      } else if (e.fpMax) {
        fa = clamp(Math.ceil(gfaUse / e.fpMax - 1e-6), 1, 40); fp = gfaUse / fa;
        e.notes.push('층수 미기재 — 허용 건폐율 ' + fmt1(spec.bcr) + '% 한도 건축면적 기준으로 ' + fa + '층 산출'); e.floorsSrc = '산출(허용 용적률·건폐율 기준)';
      } else if (spec.landM2) {
        fa = clamp(Math.ceil(gfaUse / Math.max(1, spec.landM2 * 0.5) - 1e-6), 1, 15); fp = gfaUse / fa;
        spec.assumed.push('층수·건폐율 미기재 — 대지의 50% 건폐 가정으로 ' + fa + '층 역산'); e.floorsSrc = '가정(건폐 50%)';
      } else {
        fa = 1; fp = gfaUse; spec.assumed.push('층수·대지 미기재 — 1층 가정'); e.floorsSrc = '가정(1층)';
      }
      if (spec.landM2 && fp > spec.landM2 * 0.95) { fp = spec.landM2 * 0.95; spec.assumed.push('건축면적이 대지의 95%를 넘어 대지 기준으로 제한'); }
      spec.floorsAbove = fa; spec.footprintM2 = fp; spec.gfaDesignM2 = gfaUse;
      if (spec.grades.floors !== '확인(DB 표기)') spec.grades.floors = e.floorsSrc || '산출';
      e.floorsAbove = fa; e.footprintM2 = fp; e.gfaDesignM2 = gfaUse;
      if (spec.landM2 > 0) { e.bcrApplied = fp / spec.landM2 * 100; e.farApplied = gfaUse / spec.landM2 * 100; }
    }
    spec.envelope = e;
    if (spec.bcr) spec.basis.push('허용 건폐율 ' + fmt1(spec.bcr) + '% · ' + spec.bcrSrc);
    if (spec.far) spec.basis.push('허용 용적률 ' + fmt1(spec.far) + '% · ' + spec.farSrc);
    if (e.footprintM2) spec.basis.push('적용 건축면적 ' + fmtInt(e.footprintM2) + '㎡(' + fmt1(e.bcrApplied) + '%' + (e.fpMax ? ' ≤ 건폐 한도 ' + fmtInt(e.fpMax) + '㎡' : '') + ') · 지상 ' + e.floorsAbove + '층 · 적용 지상연면적 ' + fmtInt(e.gfaDesignM2) + '㎡(' + fmt1(e.farApplied) + '%' + (e.gfaMax ? ' ≤ 용적 한도 ' + fmtInt(e.gfaMax) + '㎡' : '') + ')');

    /* 설비 기본값(스펙에 없으면 가정 — 배지에 표시) */
    if (!spec.fh) {
      spec.fh = (spec.temp === '저온' ? 12 : 10);
      spec.clearH = round(spec.fh - 1.3, 1);
      spec.assumed.push('층고 미기재 — ' + (spec.temp === '저온' ? '저온 12m' : '상온 10m') + ' 가정');
    }
    if (!spec.temp) { spec.temp = '상온'; spec.coldRatio = 0; spec.assumed.push('상·저온 구분 미기재 — 상온 가정'); }

    return spec;
  }

  /* ══════════════════════════════════════════════════════════════════════
     DEM · 지형 표고 — 키 없이 브라우저에서 부르는 공개 DEM (2027-01-01)
     ----------------------------------------------------------------------
     provider 구조 (window.NBL_CONFIG.terrain 또는 window.NBL_3D_TERRAIN 로 설정):
       { provider: 'auto' | 'terrarium' | 'open-meteo' | 'vworld',
         vworldKey: '', vworldDomain: '' }
     · terrarium   AWS Open Data Terrarium 고도 타일 (30m급 · 키 없음 · CORS 허용)
                   https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
                   高 = (R*256 + G + B/256) − 32768 (m)
     · open-meteo  Open-Meteo Elevation (Copernicus GLO-90 · 90m · 키 없음 · CORS 허용)
                   https://api.open-meteo.com/v1/elevation?latitude=..&longitude=..
     · vworld      브이월드 3D 지도(WebGL) 엔진의 지형(DEM) 표고 — 키 있을 때 먼저 시도
                   (브이월드 오픈API에는 표고 값만 주는 REST 엔드포인트가 없어, 키가 등록된
                    3D 지도 API 3.0 엔진 webglMapInit.js.do?version=3.0&apiKey=..&domain=.. 를
                    숨은 iframe assets/nbl_vworld_dem.html 에서 띄워 격자 표고를 받습니다. domain 은
                    키에 등록한 서비스 URL 전체여야 합니다 — 없으면 엔진이 로드되지 않습니다)
                   ※ 다른 도메인 전용 키는 넣지 않습니다.
     · 모두 실패하면 ok:false — 경사를 꾸미지 않고 평지(Δh=0)로 둡니다.
     ══════════════════════════════════════════════════════════════════════ */
  function terrConfig() {
    var c = (typeof window !== 'undefined' && (window.NBL_3D_TERRAIN || (window.NBL_CONFIG && window.NBL_CONFIG.terrain))) || {};
    return { provider: String(c.provider || 'auto'), vworldKey: String(c.vworldKey || ''), vworldDomain: String(c.vworldDomain || '') };
  }
  function lon2tile(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
  function lat2tile(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
  function gridOffsets(span, n) {
    var xs = [], zs = [], half = span / 2;
    for (var i = 0; i < n; i++) { xs.push(-half + span * i / (n - 1)); zs.push(-half + span * i / (n - 1)); }
    return { xs: xs, zs: zs };
  }
  /* 격자 표고(절대 해발 m, z행 우선 n×n) → 요약 통계. hs 는 기준면(평균) 상대 높이 */
  function summarize(elev, n, xs, zs, span) {
    var mn = Infinity, mx = -Infinity, sum = 0, i, k = elev.length;
    for (i = 0; i < k; i++) { var v = +elev[i]; if (!isFinite(v)) continue; if (v < mn) mn = v; if (v > mx) mx = v; sum += v; }
    if (!isFinite(mn)) return null;
    var mean = sum / k;
    /* 평균 경사도 — 격자 셀별 중심차분 기울기 크기의 평균 */
    var step = span / (n - 1), gsum = 0, gcount = 0, sx = 0, sz = 0;
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        var c0 = Math.max(0, c - 1), c1 = Math.min(n - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(n - 1, r + 1);
        var dz = (c1 - c0) * step, dr = (r1 - r0) * step;
        var gx = (elev[r * n + c1] - elev[r * n + c0]) / (dz || 1);
        var gz = (elev[r1 * n + c] - elev[r0 * n + c]) / (dr || 1);
        gsum += Math.sqrt(gx * gx + gz * gz); gcount++;
        sx += gx; sz += gz;
      }
    }
    var hs = [], dh = mx - mn;
    for (i = 0; i < k; i++) hs.push(Math.round((elev[i] - mean) * 100) / 100);
    var mgx = gcount ? sx / gcount : 0, mgz = gcount ? sz / gcount : 0, mgl = Math.sqrt(mgx * mgx + mgz * mgz);
    return {
      n: n, elev: elev.map(function (v) { return Math.round(v * 10) / 10; }), hs: hs,
      minElev: Math.round(mn * 10) / 10, maxElev: Math.round(mx * 10) / 10, meanElev: Math.round(mean * 10) / 10,
      dh: Math.round(dh * 10) / 10, slopePct: Math.round((gcount ? gsum / gcount : 0) * 1000) / 10,
      dirX: mgl > 1e-9 ? Math.round(mgx / mgl * 1000) / 1000 : 0, dirZ: mgl > 1e-9 ? Math.round(mgz / mgl * 1000) / 1000 : 1
    };
  }

  /* ── provider: AWS Terrarium 고도 타일 (30m급) ── */
  function provTerrarium(lat, lng, span, n, cb) {
    var half = span / 2;
    var dLat = 1 / 110574, dLng = 1 / (111320 * Math.cos(lat * Math.PI / 180));
    var latN = lat + half * dLat, latS = lat - half * dLat, lngW = lng - half * dLng, lngE = lng + half * dLng;
    var cosLat = Math.cos(lat * Math.PI / 180);
    /* 셀당 6px 이상 되도록 확대 수준 선택 */
    var mppTarget = span / (n * 6);
    var z = Math.ceil(Math.log2(40075016.686 * cosLat / (256 * Math.max(1, mppTarget))));
    z = clamp(z, 10, 14);
    var tries = 0;
    function tilesFor(zz) {
      var x0 = Math.floor(lon2tile(lngW, zz)), x1 = Math.floor(lon2tile(lngE, zz));
      var y0 = Math.floor(lat2tile(latN, zz)), y1 = Math.floor(lat2tile(latS, zz));
      return { x0: x0, x1: x1, y0: y0, y1: y1, nx: x1 - x0 + 1, ny: y1 - y0 + 1 };
    }
    var t = tilesFor(z);
    while (t.nx * t.ny > 9 && z > 8 && tries < 4) { z--; t = tilesFor(z); tries++; }
    if (t.nx * t.ny > 9) { cb({ ok: false, error: '타일 범위 초과' }); return; }
    var jobs = [];
    for (var ty = t.y0; ty <= t.y1; ty++) for (var tx = t.x0; tx <= t.x1; tx++) jobs.push([tx, ty]);
    if (typeof fetch !== 'function' || typeof document === 'undefined') { cb({ ok: false, error: '브라우저 아님' }); return; }
    /* 2027-01-02 — 타일 응답이 없으면 9초에 끊고 다음 provider(open-meteo)로 넘어갑니다 */
    var tCtl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var tTo = setTimeout(function () { try { if (tCtl) tCtl.abort(); } catch (e) { } }, 9000);
    Promise.all(jobs.map(function (xy) {
      var u = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + z + '/' + xy[0] + '/' + xy[1] + '.png';
      return fetch(u, tCtl ? { mode: 'cors', signal: tCtl.signal } : { mode: 'cors' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); });
    })).then(function (blobs) {
      clearTimeout(tTo);
      return Promise.all(blobs.map(function (b) {
        if (typeof createImageBitmap === 'function') return createImageBitmap(b);
        return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = URL.createObjectURL(b); });
      }));
    }).then(function (imgs) {
      var cv = document.createElement('canvas');
      cv.width = t.nx * 256; cv.height = t.ny * 256;
      var cx = cv.getContext('2d');
      for (var i = 0; i < jobs.length; i++) cx.drawImage(imgs[i], (jobs[i][0] - t.x0) * 256, (jobs[i][1] - t.y0) * 256, 256, 256);
      var data = cx.getImageData(0, 0, cv.width, cv.height).data;
      var g = gridOffsets(span, n), elev = [];
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
          var la = lat - g.zs[r] * dLat, lo = lng + g.xs[c] * dLng;
          var px = Math.floor(lon2tile(lo, z) * 256 - t.x0 * 256);
          var py = Math.floor(lat2tile(la, z) * 256 - t.y0 * 256);
          px = clamp(px, 0, cv.width - 1); py = clamp(py, 0, cv.height - 1);
          var o = (py * cv.width + px) * 4;
          elev.push((data[o] * 256 + data[o + 1] + data[o + 2] / 256) - 32768);
        }
      }
      var s = summarize(elev, n, g.xs, g.zs, span);
      if (!s) { cb({ ok: false, error: '표고 해석 실패' }); return; }
      s.ok = true; s.provider = 'terrarium'; s.providerLabel = 'AWS Terrarium DEM'; s.resolutionM = Math.round(40075016.686 * cosLat / (256 * Math.pow(2, z)) * 10) / 10;
      s.zoom = z; s.xs = g.xs; s.zs = g.zs; s.span = span; s.at = Date.now();
      cb(s);
    }).catch(function (e) { cb({ ok: false, error: (e && e.message) ? e.message : 'terrarium 실패' }); });
  }

  /* ── provider: Open-Meteo Elevation (Copernicus GLO-90 · 90m) ── */
  function provOpenMeteo(lat, lng, span, n, cb) {
    if (typeof fetch !== 'function') { cb({ ok: false, error: 'fetch 없음' }); return; }
    var dLat = 1 / 110574, dLng = 1 / (111320 * Math.cos(lat * Math.PI / 180));
    var g = gridOffsets(span, n), lats = [], lngs = [];
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      lats.push((lat - g.zs[r] * dLat).toFixed(6));
      lngs.push((lng + g.xs[c] * dLng).toFixed(6));
    }
    /* 2027-01-02 — Open-Meteo 는 한 요청에 좌표 100개까지만 받습니다(13×13=169 → HTTP 400). 100개씩 나눠 호출 */
    var CHUNK = 100, chunks = [];
    for (var ci = 0; ci < lats.length; ci += CHUNK) chunks.push([lats.slice(ci, ci + CHUNK), lngs.slice(ci, ci + CHUNK)]);
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var to = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) { } }, 9000);
    Promise.all(chunks.map(function (ch) {
      var url = 'https://api.open-meteo.com/v1/elevation?latitude=' + ch[0].join(',') + '&longitude=' + ch[1].join(',');
      return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (j) { return (j && j.elevation) || []; });
    })).then(function (parts) {
      clearTimeout(to);
      var el = [];
      for (var k = 0; k < parts.length; k++) el = el.concat(parts[k]);
      if (el.length < n * n) throw new Error('표고 개수 부족');
      for (var i = 0; i < n * n; i++) if (!isFinite(+el[i])) throw new Error('표고 값 오류');
      var s = summarize(el.slice(0, n * n).map(function (v) { return +v; }), n, g.xs, g.zs, span);
      if (!s) throw new Error('표고 해석 실패');
      s.ok = true; s.provider = 'open-meteo'; s.providerLabel = 'Open-Meteo Copernicus DEM'; s.resolutionM = 90;
      s.xs = g.xs; s.zs = g.zs; s.span = span; s.at = Date.now();
      cb(s);
    }).catch(function (err) {
      clearTimeout(to);
      cb({ ok: false, error: (err && err.message) ? err.message : 'open-meteo 실패' });
    });
  }

  /* ── provider: 브이월드 3D 지도(WebGL) 엔진의 지형(DEM) 표고 ──
     · 브이월드 오픈API에는 고도(DEM) 값만 돌려주는 REST 엔드포인트가 없습니다(3D 데이터 API 는 2019년 폐쇄,
       2D 데이터·WMS/WFS 는 브라우저 직접 호출(CORS) 비허용 — 2027-01-01 실측).
     · 키가 등록된 「3D 지도 API 3.0」 엔진(webglMapInit.js.do?version=3.0&apiKey=..&domain=..)을
       숨은 iframe(assets/nbl_vworld_dem.html)에서 띄워 엔진의 지형 표고 샘플러로 격자 표고를 읽습니다.
       로더에는 domain(키에 등록한 서비스 URL 전체)을 함께 보내야 합니다 — 없으면 vw 가 정의되지 않음(실측).
     · 엔진 준비·조회가 12초를 넘거나 값이 오류면 iframe 을 지우고 다음 공개 DEM(terrarium → open-meteo)으로 넘어갑니다. */
  var VWDEM_SRC = 'assets/nbl_vworld_dem.html?v=20270101x';
  function provVworld(lat, lng, span, n, cb) {
    var cfg = terrConfig();
    if (!cfg.vworldKey) { cb({ ok: false, error: '브이월드 키 미설정', skip: true }); return; }
    if (typeof document === 'undefined' || !document.body || typeof window === 'undefined') { cb({ ok: false, error: '브라우저 아님' }); return; }
    var done = false, ifr = null, to = null, onMsg = null;
    function finish(res) {
      if (done) return; done = true;
      if (to) { clearTimeout(to); to = null; }
      try { window.removeEventListener('message', onMsg); } catch (e) { }
      try { if (ifr && ifr.parentNode) ifr.parentNode.removeChild(ifr); } catch (e) { }
      cb(res);
    }
    var id = 'vw' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    onMsg = function (ev) {
      if (ev.origin !== location.origin) return;
      var d = ev.data || {};
      if (!d || d.nblVwDem !== true || d.id !== id) return;
      if (!d.ok) { finish({ ok: false, error: d.error || '브이월드 표고 조회 실패' }); return; }
      var el = d.elev || [];
      if (el.length !== n * n) { finish({ ok: false, error: '표고 개수 불일치' }); return; }
      var g = gridOffsets(span, n);
      var s = summarize(el, n, g.xs, g.zs, span);
      if (!s) { finish({ ok: false, error: '표고 해석 실패' }); return; }
      s.ok = true; s.provider = 'vworld'; s.providerLabel = '브이월드 3D 지도 DEM';
      s.xs = g.xs; s.zs = g.zs; s.span = span; s.at = Date.now();
      finish(s);
    };
    window.addEventListener('message', onMsg);
    ifr = document.createElement('iframe');
    ifr.setAttribute('aria-hidden', 'true');
    ifr.tabIndex = -1;
    ifr.title = '브이월드 3D 지형 표고 조회';
    ifr.style.cssText = 'position:fixed;left:-10000px;top:0;width:320px;height:220px;border:0;opacity:0.01;pointer-events:none;';
    ifr.onload = function () {
      try { ifr.contentWindow.postMessage({ nblVwDem: true, id: id, lat: lat, lng: lng, span: span, n: n }, location.origin); } catch (e) { }
    };
    ifr.src = VWDEM_SRC;
    document.body.appendChild(ifr);
    to = setTimeout(function () { finish({ ok: false, error: '브이월드 3D 지형 응답 시간 초과' }); }, 12000);
  }

  var TERR_PROVIDERS = { terrarium: provTerrarium, 'open-meteo': provOpenMeteo, vworld: provVworld };

  function demCacheGet(key) {
    try { var o = JSON.parse(localStorage.getItem(DEM_KEY + key) || 'null'); return (o && o.at && (Date.now() - o.at) < 30 * 86400 * 1000) ? o : null; }
    catch (e) { return null; }
  }
  function demCacheSet(key, data) {
    try { localStorage.setItem(DEM_KEY + key, JSON.stringify(data)); } catch (e) { /* 저장소 차단 시 캐시 없음 */ }
  }
  /* 부지 표고 격자 조회 — spanM: 표고를 샘플링할 정사각형 한 변(m), n: 격자 점 수(홀수 권장) */
  function fetchTerrainGrid(lat, lng, spanM, n, cb) {
    var la = num(lat), ln = num(lng);
    if (la === null || ln === null || Math.abs(la) < 0.01 || Math.abs(ln) < 0.01) { cb({ ok: false, error: '좌표 없음' }); return; }
    n = n || 7;
    var span = clamp(Math.round(num(spanM) || 240), 60, 900);
    var cfg = terrConfig();
    /* 2027-01-02 — 브이월드 3D 엔진 DEM 이 라이브에서 매번 10초 넘게 지연(또는 실패)돼 '표고 조회 중…' 이 길게 남았습니다.
       공개 DEM(terrarium 30m · 0.4초 → open-meteo 90m)을 먼저 쓰고 브이월드는 마지막 예비로 내립니다. */
    var chain = cfg.provider === 'auto' || !cfg.provider ? ['terrarium', 'open-meteo', 'vworld'] : [cfg.provider, 'terrarium', 'open-meteo'];
    var seenP = {};
    chain = chain.filter(function (p) { if (!TERR_PROVIDERS[p] || seenP[p]) return false; seenP[p] = 1; return true; });
    var key = 'g|' + la.toFixed(5) + ',' + ln.toFixed(5) + '|' + span + '|' + n + '|' + cfg.provider + '|' + (cfg.vworldKey ? 'vw2' : '');
    var hit = demCacheGet(key);
    if (hit && hit.ok) { hit.cached = true; setTimeout(function () { cb(hit); }, 0); return; }
    var idx = 0, errs = [];
    function next() {
      if (idx >= chain.length) { cb({ ok: false, error: errs.join(' / ') || 'DEM 조회 실패' }); return; }
      var p = chain[idx++];
      TERR_PROVIDERS[p](la, ln, span, n, function (res) {
        if (res && res.ok) { demCacheSet(key, res); cb(res); return; }
        if (res && res.error) errs.push(p + ': ' + res.error);
        next();
      });
    }
    next();
  }
  /* 대지 크기(㎡) 기준 표고 격자 한 변 — 대지 한 변의 약 1.4배(여유 포함), 60~900m */
  function demSpan(landM2, footprintM2) {
    var S = landM2 > 0 ? Math.sqrt(landM2) : (footprintM2 > 0 ? Math.sqrt(footprintM2) * 2.2 : 0);
    return clamp(Math.round(S * 1.4), 60, 900);
  }
  /* 수동 경사(경사 % · 방향)를 같은 격자 형식(hs)으로 합성 — DEM 없이 슬라이더로 보정할 때 */
  function syntheticGrid(span, n, slopePct, dirX, dirZ) {
    var g = gridOffsets(span, n), tan = (slopePct || 0) / 100, hs = [];
    var dX = +dirX || 0, dZ = +dirZ || 0, dl = Math.sqrt(dX * dX + dZ * dZ);
    if (dl > 1e-6) { dX /= dl; dZ /= dl; } else { dX = 0; dZ = 1; }
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) hs.push(Math.round(tan * (g.xs[c] * dX + g.zs[r] * dZ) * 100) / 100);
    return { n: n, xs: g.xs, zs: g.zs, hs: hs, span: span, slopePct: slopePct, dh: Math.round(tan * (Math.abs(dX) + Math.abs(dZ)) * span * 10) / 10, provider: 'manual' };
  }

  window.NBL_3DSPEC = {
    PY: PY, num: num, clamp: clamp,
    fmtInt: fmtInt, fmt1: fmt1, fmt2: fmt2,
    m2FromText: m2FromText, pyFromText: pyFromText, parseFloors: parseFloors, tempOf: tempOf,
    fromAsset: fromAsset,
    parcelOf: parcelOf, zoneLimit: zoneLimit, slopeClass: slopeClass, pctOf: pctOf,
    SLOPE_MIN_PCT: SLOPE_MIN_PCT, SLOPE_MIN_DH: SLOPE_MIN_DH,
    RAMP_STD: RAMP_STD, rampStandard: function () { return RAMP_STD; },
    terrainConfig: terrConfig, fetchTerrainGrid: fetchTerrainGrid, demSpan: demSpan, syntheticGrid: syntheticGrid,
    providers: { terrarium: provTerrarium, 'open-meteo': provOpenMeteo, vworld: provVworld }
  };
})();
