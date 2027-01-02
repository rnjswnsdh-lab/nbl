/* =========================================================================
   NBL — 화면 (조회·검색·필터·등록·요청/회신)
   ========================================================================= */
(function () {
  'use strict';
  var CFG = window.NBL_CONFIG, D = window.NBL_DATA, esc = window.NBL.esc, M = window.NBL;
  if (!M.me()) { location.replace('index.html'); return; }

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var view = $('#view');
  /* 관리자 전용 판정 (2027-01-01) — 일반 모드(멤버 세션 · 관리자 「일반 모드 미리보기」)에서는
     운영 화면·운영성 내용(활동·컨택·배정·메모 편집·요청·회신·등록·내보내기 도구)을 DOM에도 넣지 않습니다.
     물건·화주·부지의 사실 스펙(이름·위치·면적·스펙·가격·상태·출처 메모)과 공개 자료는 그대로 보입니다. */
  function admOn() { return !!(M && M.isAdmin && M.isAdmin()); }
  function admOnly(html) { return admOn() ? (html || '') : ''; }
  /* 실제 로그인 세션이 관리자이면 일반 모드 미리보기 중에도 '플라이어·렌트롤'(임대현황)은 보입니다(2027-01-01 지시).
     비관리자 멤버에게는 절대 노출하지 않습니다(미리보기는 실제 관리자 세션에서만 켜지지만 한 번 더 확인). */
  function realAdminOn() { try { var rm = (M.realMe ? M.realMe() : null) || {}; return rm.role === 'admin' && !!(M && M.isAdmin && typeof M.isAdmin === 'function'); } catch (e) { return false; } }
  var ADMIN_ONLY_HTML = '<div class="panel"><div class="body empty-inline">🔐 관리자 전용 화면입니다.</div></div>';
  var F = { q: '', region: '', owner: '', pzone: '', dzone: '', grpView: '', sector: '', stage: '', temp: '', mine: false, sort: 'updated', tab: '', vmode: '', zlayer: false, varea: false,
    lm: false, lcond: false, lsort: 'no', ldir: 1, ltrack: '', lregion: '', lverdict: '', lpage: 1, mkmonth: '', mktheme: '', mkregion: '', rv: '', hmkopen: true,
    vstage: 0, mapOpen: null, mapReturn: null, nocoord: '', ship: null, mapfold: null,
    vtarget: false, mplg: '',
    dcTgt: {}, dcLand: {}, msOv: {}, trPick: {}, trMatch: '', aucTab: '', brfarch: false, advFocus: '' };

  function n(v) { var x = Number(v); return isFinite(x) ? x.toLocaleString('ko-KR') : (v || ''); }
  function shortScale(x) {
    var sc = String((x && (x.scale || x.gfa)) || '');
    var m = sc.match(/연면적[^·]{0,28}/);
    if (m) return m[0].trim();
    return sc.split('·')[0].trim().slice(0, 24);
  }
  function shortStatus(x) {
    var st = String((x && x.status) || '');
    return st.length > 20 ? st.slice(0, 20) + '…' : st;
  }
  function py(v) { return v ? n(Math.round(v)) + '평' : ''; }
  function won(v) { return v ? n(v) + '만원' : ''; }
  function money(v) { return v ? n(v) + '원/평' : ''; }
  function dt(s) { return (s || '').slice(0, 10); }
  function firstChar(s) { return (s || '?').slice(0, 1); }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2400); }

  function ownerChip(name) {
    if (!name) return '<span class="mini">미지정</span>';
    return '<span class="owner"><span class="dot">' + esc(firstChar(name)) + '</span>' + esc(name) + '</span>';
  }
  /* 2027-01-02 A안(준오님 확정) — 물건·부지·개발·임대 리스팅 등 정적 기준 데이터는
     경고 배지 없이 초기 적재일 기준일(as-of)만 차분히 표시합니다. */
  function asOfCell(item) {
    var d = M.asOfDate ? M.asOfDate(item) : (item.updated || item.created || '');
    if (!d) return '<span class="mini">기준일 미상</span>';
    return '<span class="mini" title="데이터 기준일">기준 ' + esc(dt(d)) + '</span>';
  }
  /* 활동 기록(TR·화주) 전용 30일 경고 — 실제 활동 기록이 30일 이상 없을 때만 표시합니다. */
  function actAgeCell(item) {
    var g = M.activityGapDays ? M.activityGapDays(item) : null;
    if (g === null) return '<span class="mini">' + esc(dt(M.asOfDate(item)) || '—') + '</span>';
    if (g >= (CFG.gapDays || 30)) return '<span class="stale" title="' + CFG.gapDays + '일 이상 활동 기록 없음">' + g + '일 미갱신</span><span class="mini"> ' + esc(M.lastActivityTouch(item)) + '</span>';
    return '<span class="mini">' + esc(M.lastActivityTouch(item)) + '</span>';
  }
  function isMine(item) { return M.me() && item.owner === M.me().name; }

  /* ── 탭 ───────────────────────────────────────────── */
  function counts() {
    return {
      shippers: M.all('shippers').filter(isCuratedShipper).length,
      shippers_all: M.all('shippers').length,
      tr: M.all('tr').length + M.all('buys').length,
      lm: M.all('lm').length,
      lease: M.all('lease').length,
      props: M.all('props').filter(function (x) { return !isExcluded(x); }).length + M.all('mpl').filter(function (x) { return !isExcluded(x); }).length,
      /* 2026-12-31 지시 — '물류 물건' 탭 상단 배지는 임대 리스팅(lease)까지 합산(props+mpl+lease).
         라스트마일(lm) 4건은 모두 props와 같은 id라 중복이어서 더하지 않습니다. */
      props_tab: M.all('props').filter(function (x) { return !isExcluded(x); }).length + M.all('mpl').filter(function (x) { return !isExcluded(x); }).length + M.all('lease').length,
      dev: M.all('dev').length,
      mpl: M.all('mpl').length,
      assets: M.all('mpl').length + M.all('lease').length,
      auction: auctionRows().length,
      target: ((window.NBL_VESTAS && window.NBL_VESTAS.items) || []).length,
      req: M.requests().length,
      review: ((window.NBL_REVIEW || {}).candidates || []).length,
      advisors: ((ADV || {}).deals || []).length
    };
  }
  var NAV = [
    { id: 'home', label: '홈', hash: '#home' },
    { id: 'market', label: '시장 동향', hash: '#market' },
    { id: 'map', label: '지도', hash: '#map' },
    { id: 'shippers', label: '물류 화주', hash: '#shippers', cnt: 'shippers' },
    { id: 'props', label: '물류 물건', hash: '#props', cnt: 'props_tab' },
    { id: 'dev', label: '개발(인허가)', hash: '#dev', cnt: 'dev' },
    { id: 'auction', label: '경공매', hash: '#auction', cnt: 'auction' },
    { id: 'tr', label: 'TR·매입', hash: '#tr', cnt: 'tr' },
    { id: 'requests', label: '요청·회신', hash: '#requests', cnt: 'req', util: true },
    { id: 'review', label: '개략 설계', hash: '#review', cnt: 'review', util: true },
    { id: 'advisors', label: '자문사 현황', hash: '#advisors', cnt: 'advisors', util: true },
    { id: 'ops', label: '운영', hash: '#ops', util: true }
  ];
  /* 예전 주소(#lm·#mpl·#assets·#vestas·#target)로 들어와도 새 탭으로 이어 줍니다.
     2026-12-15 — '물류 자산' 탭은 '물류 물건'으로 합치고(경공매는 별도 탭 유지),
     '타겟' 탭은 '개발(인허가)' 안의 '베스타스 타겟' 필터로 옮겼습니다. */
  function normHash(h) {
    h = String(h || '#home').replace('#', '');
    if (h === 'lm' || h === 'mpl' || h === 'assets') return 'props';
    if (h === 'vestas' || h === 'target') return 'dev';
    return h;
  }
  function renderTabs(active) {
    var c = counts();
    var adm = !!(M.isAdmin && M.isAdmin());
    $('#tabs').innerHTML = NAV.filter(function (t) {
      /* 🔐 개략 설계 탭은 관리자 전용 — 일반 멤버·관리자 미리보기에서는 탭 자체를 그리지 않습니다 (2026-12-23) */
      if (t.id === 'review' && !adm) return false;
      /* 2027-01-01 — '운영'(멤버·활동 이력·메일 접수·내보내기)과 '요청·회신'(자문사 요청·회신 운영 기록)은 관리자 전용 */
      if ((t.id === 'ops' || t.id === 'requests') && !adm) return false;
      return true;
    }).map(function (t) {
      return '<a href="' + t.hash + '" class="' + (t.id === active ? 'on' : '') + (t.util ? ' util' : '') + '">' + t.label +
        (t.cnt && c[t.cnt] != null ? ' <span class="cnt">' + n(c[t.cnt]) + '</span>' : '') + '</a>';
    }).join('');
  }

  /* ── 공통 헤더 ───────────────────────────────────── */
  /* 탭 이름과 데이터만 — 탭과 다른 긴 설명문은 넣지 않습니다(2026-12-15). 기준 시각은 데이터에서 읽습니다. */
  function head(title, desc, right) {
    return '<div class="pagehead"><div><h1>' + title + '</h1></div>' +
      '<span class="sp"></span><span class="asof">기준 ' + esc(syncStamp()) + '</span>' + (right || '') + '</div>';
  }
  function kpi(k, v, d, cls, go) {
    return '<div class="kpi ' + (cls || '') + (go ? ' kpi-go' : '') + '"' + (go ? ' data-go="' + esc(go) + '" role="button" tabindex="0"' : '') + '><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="d">' + (d || '') + '</div></div>';
  }
  function searchBar(placeholder) {
    return '<input type="search" id="q" placeholder="' + placeholder + '" value="' + esc(F.q) + '">';
  }
  function bindSearch(rerender) {
    var q = $('#q');
    if (!q) return;
    q.addEventListener('input', function () { F.q = q.value; rerender(true); });
  }
  function matches(text) {
    if (!F.q) return true;
    var q = F.q.toLowerCase();
    return String(text || '').toLowerCase().indexOf(q) >= 0;
  }
  function sortByUpdated(list) {
    return list.slice().sort(function (a, b) {
      var A = M.lastTouch(a), B = M.lastTouch(b);
      return A < B ? 1 : A > B ? -1 : 0;
    });
  }

  /* ── 홈 ───────────────────────────────────────────── */
  function regionBars() {
    var rows = {};
    function put(kind, list) {
      list.forEach(function (x) {
        var r = x.region || '기타';
        rows[r] = rows[r] || { s: 0, p: 0, m: 0 };
        rows[r][kind]++;
      });
    }
    put('s', M.all('shippers').filter(isCuratedShipper));
    put('p', M.all('props'));
    put('m', M.all('mpl'));
    var keys = Object.keys(rows).sort(function (a, b) { return (rows[b].s + rows[b].p + rows[b].m) - (rows[a].s + rows[a].p + rows[a].m); }).slice(0, 9);
    var max = 1;
    keys.forEach(function (k) { max = Math.max(max, rows[k].s + rows[k].p + rows[k].m); });
    var colors = { s: '#b08d3f', p: '#2f6fed', m: '#65a30d' };
    var html = '<div style="display:grid;grid-template-columns:76px 1fr 190px;gap:7px 10px;align-items:center;align-content:start;grid-auto-rows:18px">';
    keys.forEach(function (k) {
      html += '<div style="font-weight:800;font-size:14.5px">' + esc(k) + '</div>';
      html += '<div style="display:flex;gap:2px;height:16px">';
      ['s', 'p', 'm'].forEach(function (key) {
        var w = (rows[k][key] / max) * 100;
        if (w) html += '<span style="width:' + w.toFixed(1) + '%;background:' + colors[key] + ';border-radius:2px" title="' + rows[k][key] + '"></span>';
      });
      html += '</div>';
      html += '<div class="mini" style="text-align:right">화주 ' + rows[k].s + ' · 물건 ' + rows[k].p + ' · 부지 ' + rows[k].m + '</div>';
    });
    html += '</div><div class="mini" style="margin-top:10px">' +
      '<span style="margin-right:14px"><i style="display:inline-block;width:10px;height:10px;background:#b08d3f;border-radius:2px;margin-right:4px"></i>화주</span>' +
      '<span style="margin-right:14px"><i style="display:inline-block;width:10px;height:10px;background:#2f6fed;border-radius:2px;margin-right:4px"></i>물류 물건</span>' +
      '<span><i style="display:inline-block;width:10px;height:10px;background:#65a30d;border-radius:2px;margin-right:4px"></i>후보 부지</span></div>';
    return html;
  }
  /* ── 홈: 시장·동향 요약 — 시장·동향 탭이 쓰는 값(NBL_MARKET·NBL_ARTICLES)을 그대로 읽습니다 ── */
  var HMK_REGIONS = ['이천·광주', '안성·평택', '수도권 동남', '수도권 서부', '영남', '충청'];
  var HMK_ARTICLES = 4;
  function mkAsOf() {
    var lat = MK.latest || {}, meta = MK.meta || {};
    var at = lat.collected_at || meta.built || '';
    if (at) return '임대료 기준 ' + at + ' 집계';
    var d = lat.asof || meta.asof || '';
    return d ? '임대료 기준 ' + d : '임대료 기준 미확인';
  }
  function hmkCell(r) {
    if (!r) return '<span class="mini">—</span>';
    if (r.n < 2) return '<span class="tag warn">표본 부족</span>';
    var t = (r.rent_low != null && r.rent_high != null ? r.rent_low.toFixed(1) + '~' + r.rent_high.toFixed(1) + '만원 · ' : '') + 'n=' + r.n;
    return '<b title="' + esc(t) + '">' + r.rent_avg.toFixed(1) + '</b><span class="mini"> n=' + r.n + '</span>';
  }
  function hmkSummary(a) {
    var s = String(a.summary || '').trim();
    var norm = function (x) { return String(x || '').replace(/[\s.,·…"'\-–—]+/g, '').toLowerCase(); };
    /* RSS 설명문이 제목을 그대로 되풀이한 경우는 요약으로 치지 않습니다. */
    if (!s || norm(a.title).indexOf(norm(s)) === 0) return '<div class="n-s mini">요약 없음 — 제목·매체·원문 링크만 수집</div>';
    return '<div class="n-s">' + esc(s).replace(/\n/g, '<br>') + '</div>';
  }
  function hmkHTML() {
    var latest = MK.latest || {};
    var latRows = latest.rows || [];
    var arts0 = ARTS.items || [];
    var h = '<div class="panel hmk"><header><h2>시장·동향 요약</h2><span class="sp"></span>' +
      '<span class="muted hmk-stamp">' + esc(mkAsOf()) + ' · 매일 06:25 자동 갱신</span>' +
      '<a class="mini hmk-more" href="#market">시장·동향 전체 보기 →</a>' +
      '<button type="button" class="btn sm line hmk-tg" data-hmkt="1">' + (F.hmkopen ? '접기' : '펼치기') + '</button></header>';
    h += '<div class="body hmk-body' + (F.hmkopen ? '' : ' hide') + '" id="hmkBody">';
    if (!latRows.length && !arts0.length) {
      h += '<p class="empty-inline">시장 지표와 아티클 데이터가 아직 연결되지 않았습니다. 집계가 돌면 이 자리에 표시됩니다.</p></div></div>';
      return h;
    }

    /* (a) 전국 임대료 — 표본수까지 */
    h += '<div class="hmk-stats">';
    [['상온', '전국 상온'], ['저온', '전국 저온'], ['전체', '전국 전체']].forEach(function (t) {
      var r = mkFind(latest, '전국', t[0]);
      h += '<div class="hmk-s"><div class="k">' + t[1] + '</div>';
      if (!r) h += '<div class="v mini">미집계</div><div class="d">—</div>';
      else if (r.n < 2) h += '<div class="v"><span class="tag warn">표본 부족</span></div><div class="d">n=' + r.n + '</div>';
      else h += '<div class="v">' + r.rent_avg.toFixed(1) + '<small>만원/평</small></div><div class="d">' +
        (r.rent_low != null ? r.rent_low.toFixed(1) + '~' + r.rent_high.toFixed(1) + ' · ' : '') + 'n=' + r.n + '</div>';
      h += '</div>';
    });
    h += '</div>';

    /* (b) 주요 권역 표 + (c) 오늘 아티클 */
    h += '<div class="hmk-cols"><div>';
    h += '<div class="hmk-h">권역별 평당 월 임대료 <span class="mini">만원/평 · n=표본수 · 누르면 시장·동향 탭에서 자세히</span></div>';
    h += '<div class="hmk-tbl"><table class="mkt"><thead><tr><th>권역</th><th>상온</th><th>저온</th><th>전체</th></tr></thead><tbody>';
    var any = 0;
    HMK_REGIONS.forEach(function (name) {
      var a = mkFind(latest, name, '상온'), b = mkFind(latest, name, '저온'), c = mkFind(latest, name, '전체');
      if (!a && !b && !c) return;
      any++;
      h += '<tr data-mrent="' + esc(name) + '"><td class="c-name">' + esc(name) + '</td>' +
        '<td>' + hmkCell(a) + '</td><td>' + hmkCell(b) + '</td><td>' + hmkCell(c) + '</td></tr>';
    });
    if (!any) h += '<tr><td colspan="4" class="empty">권역 집계가 아직 없습니다.</td></tr>';
    h += '</tbody></table></div>';
    h += '</div><div>';
    var brfAll0 = brfSorted();
    h += '<div class="hmk-h">오늘 아티클 <span class="mini">물류 브리핑 ' + n(brfAll0.length) + '편 · 누르면 화면 안에서 열립니다</span></div>';
    var artAll0 = artSorted().map(function (a, i) { return { a: a, i: i }; });
    if (brfAll0.length) h += brfListHTML(brfAll0, { limit: 4, moreHref: '#market', moreLabel: '물류 브리핑 전체 보기 →' });
    else if (!artAll0.length) h += '<p class="empty-inline">수집된 아티클이 없습니다.</p>';
    else h += artListHTML(artAll0);
    h += '</div></div>';

    /* 기준·표본 규칙 */
    h += '<div class="mini hmk-note">임대료는 NBL 임대 리스팅 중 임대료가 적힌 건만 집계합니다(온도 미상은 전체에만 포함, 단위 불명·300평 미만 제외). ' +
      '권역×온도 표본 2건 미만은 숫자를 만들지 않고 <span class="tag warn">표본 부족</span>으로 표시합니다. ' +
      '수도권은 권역 단위 집계라 통합 평균을 만들지 않았습니다. 참고 지표(Rsquare 물류 DB 25.4Q · 기준 2025-12-31 · 확정 원본)와 캡레이트는 <a href="#market">시장·동향</a> 탭에 있습니다.' +
      (window.NBL_RTMS_DEALS && (window.NBL_RTMS_DEALS.items || []).length ? ' 국토교통부 물류 실거래(창고시설) ' + n(window.NBL_RTMS_DEALS.items.length) + '건도 같은 탭에 있습니다.' : '') +
      ' 물류 브리핑과 수집 원문 기사 ' + n(arts0.length) + '건(보도 아카이브)은 <a href="#market">시장·동향</a> 탭에서 모두 봅니다.' +
      '</div>';
    h += '</div></div>';
    return h;
  }

  function viewHome() {
    var c = counts();
    var adm = admOn();
    var allItems = [].concat(M.all('shippers').filter(isCuratedShipper), M.all('tr'), M.all('lm'), M.all('props'), M.all('dev'), M.all('mpl'));
    var stale = allItems.filter(M.isStale);
    var mine = allItems.filter(isMine);
    var inbound = M.inbound().filter(function (x) { return x.status === '검토 대기'; });
    var drafts = M.requests().filter(function (r) { return r.status === '초안'; });
    /* 2027-01-02 A안 — 활동 공백 확인 대상은 실제 활동 기록이 있는 TR·매입·화주만입니다. */
    var topStale = allItems.filter(function (x) { return M.isActivityRecord(x) && M.activityGapDays(x) !== null; }).sort(function (a, b) {
      var A = M.lastActivityTouch(a), B = M.lastActivityTouch(b);
      return A < B ? -1 : A > B ? 1 : 0;
    }).slice(0, 6);

    var html = head('홈', '물류 TFT 운영 현황 — 화주·TR·물건·부지가 한 벌의 데이터로 이어집니다.');
    html += '<div class="kpis">' +
      kpi('물류 화주', n(M.all('shippers').filter(isCuratedShipper).length), '리멤버 명함 ' + n(c.shippers_all - c.shippers) + ' 별도', 'gold', '#shippers') +
      kpi('TR·매입 수요', n(c.tr), '접수 ' + n(M.all('tr').length) + ' · 매입 ' + n(M.all('buys').length), 'blue', '#tr') +
      kpi('물류 물건', n(M.all('props').filter(function (x) { return !isExcluded(x); }).length), '후보 부지 ' + n(M.all('mpl').filter(function (x) { return !isExcluded(x); }).length) + ' · 임대 리스팅 ' + n(c.lease), 'green', '#props') +
      kpi('개발(인허가)', n(c.dev), '착공 전 · 공사중', 'amber', '#dev') +
      (adm ? kpi('베스타스 타겟', n(c.target), '개발(인허가) 안 필터', 'gold', '#vestas') : '') +
      kpi('경공매', n(c.auction), '경매·공매 진행 건', '', '#auction') +
      (adm ? kpi('내 담당', n(mine.length), '등록·관리 중인 건', '', '#shippers') : '') +
      '</div>';

    html += hmkHTML();

    /* 2027-01-01 — 홈의 '최근 활동' 패널은 뺐습니다(준오님 지시). 활동 이력은 운영 탭에 그대로 있습니다.
       '오늘 확인할 것' 과 '데이터 원본' 은 운영성 내용이라 관리자 화면에만 보입니다(일반 모드 숨김). */
    if (adm) {
      var noDate = allItems.filter(function (x) { return !M.asOfDate(x); });
      var left = '<div class="panel"><header><h2>오늘 확인할 것</h2><span class="sp"></span><span class="muted">활동 기록 ' + (CFG.gapDays) + '일 기준</span></header><div class="body">' +
        '<div class="stat-row">' +
        '<div class="stat"><b>' + n(stale.length) + '</b><span>활동 공백 (' + CFG.gapDays + '일+)</span></div>' +
        '<div class="stat"><b>' + n(noDate.length) + '</b><span>기준일 미상</span></div>' +
        '<div class="stat"><b>' + n(drafts.length) + '</b><span>요청 초안(발송 전)</span></div>' +
        '<div class="stat"><b>' + n(inbound.length) + '</b><span>메일 검토 대기</span></div>' +
        '<div class="stat"><b>' + n(M.requests().filter(function (r) { return r.status === '회신 접수'; }).length) + '</b><span>회신 접수</span></div>' +
        '</div>';
      if (topStale.length) {
        left += '<div class="sectitle">활동 기록이 오래된 TR·화주 — 담당·활동일 확인</div><table><tbody>';
        topStale.forEach(function (x) {
          left += '<tr ' + (x._type === 'shippers' ? 'data-shipdetail="' + esc(x.id) + '"' : 'data-open="' + esc(x._type) + ':' + esc(x.id) + '"') + '><td class="c-name">' + esc(x.company || x.name || x.title) +
            '<span class="sub">' + esc(x.region || '') + ' · ' + typeLabel(x._type) + '</span></td>' +
            '<td class="num">' + actAgeCell(x) + '</td><td style="width:110px">' + ownerChip(x.owner) + '</td></tr>';
        });
        left += '</tbody></table>';
      } else left += '<p class="empty-inline">활동 기록이 있는 TR·화주가 없습니다.</p>';
      left += '</div></div>';

      /* '최근 활동' 패널을 뺀 뒤 오른쪽 칸이 비어 보이지 않도록, 오늘 확인할 것·데이터 원본을 각각 전체 폭 패널로 쌓습니다. */
      html += left;

      html += '<div class="panel"><header><h2>데이터 원본</h2></header><div class="body mini" style="line-height:1.9">' +
        '원본: ' + esc(D.meta.source) + '<br>' +
        '스냅샷: 화주·TR ' + esc(D.meta.as_of) + ' / 물류 자산 ' + esc(D.meta.as_of_assets || '') + '<br>' +
        '화주 담당자 이름·연락처는 저장·표시·내보내기에서 제외됩니다.<br>' +
        '등록 기능은 지금 이 브라우저에 저장됩니다(서버 배포 후 멤버 간 공유).</div></div>';
    }
    html += '<div class="panel"><header><h2>권역 분포</h2><span class="sp"></span><span class="muted">화주 · 물류 물건 · 부지</span><a class="mini" href="#map" style="margin-left:12px">지도로 보기 →</a></header><div class="body">' + regionBars() + '</div></div>';
    return html;
  }

  /* ── 화주 ─────────────────────────────────────────── */
  function regionList(list, key) {
    var set = {};
    list.forEach(function (x) { var r = x[key || 'region']; if (r) set[r] = 1; });
    return Object.keys(set).sort();
  }
  function optAll(label) { return '<option value="">' + label + '</option>'; }
  function opts(list, sel) {
    return list.map(function (r) { return '<option value="' + esc(r) + '"' + (r === sel ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('');
  }
  /* ── 권역 · 소유자(운용사) 공통 필터 헬퍼 (2027-01-02) ─────────
     물류 물건(#props) · 개발(인허가)(#dev) · 경공매(#auction) 세 탭이 함께 씁니다.
     · regionOf(x) : x.region 정규화 권역명 — '경기 여주'→'경기', '전남광주'→'전남·광주', 빈 값→'미기재'
     · ownerOf(x)  : x.owner 우선, 없으면 x.amc, 둘 다 비면 '미기재'
     · facetData() : 선택값이 현재 목록에 없으면 해제하고, 다른 필터를 반영한 권역·소유자 건수를 셉니다. */
  var REGION_CANON = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
  function regionOf(x) {
    var r = String((x && x.region) || '').replace(/\s+/g, ' ').trim();
    if (!r) return '미기재';
    if (/^(전남\s*광주|광주\s*전남|전남·광주)$/.test(r)) return '전남·광주';
    if (REGION_CANON.indexOf(r) >= 0) return r;
    var head = r.split(' ')[0];
    if (REGION_CANON.indexOf(head) >= 0) return head;
    return r;
  }
  function ownerOf(x) {
    var o = (x && (x.owner || x.amc)) || '';
    o = String(o).trim();
    return o || '미기재';
  }
  function ownerShort(o) { o = String(o || ''); return o.length > 26 ? o.slice(0, 25) + '…' : o; }
  function facetData(base, rKey, oKey) {
    rKey = rKey || regionOf; oKey = oKey || ownerOf;
    var allR = {}, allO = {};
    base.forEach(function (x) { allR[rKey(x)] = 1; allO[oKey(x)] = 1; });
    if (F.region && !allR[F.region]) F.region = '';
    if (F.owner && !allO[F.owner]) F.owner = '';
    var rc = {}, oc = {};
    base.forEach(function (x) {
      var a = rKey(x), b = oKey(x);
      if (!F.owner || b === F.owner) rc[a] = (rc[a] || 0) + 1;
      if (!F.region || a === F.region) oc[b] = (oc[b] || 0) + 1;
    });
    return { region: rc, owner: oc };
  }
  function facetOpts(counts, sel, maxLen) {
    var keys = Object.keys(counts).filter(function (k) { return k !== '미기재'; });
    keys.sort(function (a, b) { return (counts[b] - counts[a]) || a.localeCompare(b, 'ko'); });
    if (counts['미기재']) keys.push('미기재');
    return keys.map(function (k) {
      var lab = k.length > maxLen ? k.slice(0, maxLen - 1) + '…' : k;
      return '<option value="' + esc(k) + '" title="' + esc(k + ' — ' + n(counts[k]) + '건') + '"' + (k === sel ? ' selected' : '') + '>' + esc(lab) + ' (' + n(counts[k]) + ')</option>';
    }).join('');
  }
  function grpToggle() {
    var defs = [['', '목록'], ['region', '권역별'], ['owner', '소유자·운용사별']];
    return '<span class="seg" role="group" aria-label="그룹 보기">' + defs.map(function (d) {
      var on = (F.grpView || '') === d[0];
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-grpview="' + d[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + d[1] + '</button>';
    }).join('') + '</span>';
  }
  /* 권역·소유자(운용사) 필터 바 — 세 탭(#props · #dev · #auction) 공통 */
  function facetBar(fd, o) {
    o = o || {};
    var rTot = 0, oTot = 0;
    Object.keys(fd.region).forEach(function (k) { rTot += fd.region[k]; });
    Object.keys(fd.owner).forEach(function (k) { oTot += fd.owner[k]; });
    var act = [];
    if (F.region) act.push(F.region);
    if (F.owner) act.push(ownerShort(F.owner));
    return '<div class="tools filtbar">' +
      '<span class="filt-lab">권역</span>' +
      '<select id="region" aria-label="권역 필터" title="권역으로 거르기"><option value="">전체 권역 (' + n(rTot) + ')</option>' + facetOpts(fd.region, F.region, 16) + '</select>' +
      '<span class="filt-lab">소유자·운용사</span>' +
      '<select id="owner" aria-label="소유자·운용사 필터" title="소유자·운용사로 거르기"><option value="">전체 소유자·운용사 (' + n(oTot) + ')</option>' + facetOpts(fd.owner, F.owner, 26) + '</select>' +
      (o.extra || '') +
      '<span class="sp"></span>' +
      '<span class="mini facet-sum" id="facetSum">' + (act.length ? '<b>' + esc(act.join(' · ')) + '</b> ' + n(o.count) + '건 / 전체 ' + n(o.total) + '건' : (o.count !== o.total ? '조건 ' + n(o.count) + '건 / 전체 ' + n(o.total) + '건' : '전체 ' + n(o.total) + '건')) + '</span>' +
      (act.length ? '<button type="button" class="btn sm line" data-freset="1">초기화</button>' : '') +
      grpToggle() +
      (o.right || '') +
      '</div>';
  }
  function groupByKeys(list, keyFn) {
    var g = {}, ks = [];
    list.forEach(function (x) { var k = keyFn(x); if (!g[k]) { g[k] = []; ks.push(k); } g[k].push(x); });
    ks.sort(function (a, b) {
      if (a === '미기재' && b !== '미기재') return 1;
      if (b === '미기재' && a !== '미기재') return -1;
      return (g[b].length - g[a].length) || a.localeCompare(b, 'ko');
    });
    return ks.map(function (k) { return { key: k, items: g[k] }; });
  }
  /* 목록 표 — F.grpView 가 'region'/'owner' 면 그룹 머리 행을 넣어 묶어 보여 줍니다. */
  function facetTableHTML(list, thead, rowFn, cols, emptyMsg, cls, rKey, oKey) {
    rKey = rKey || regionOf; oKey = oKey || ownerOf;
    var h = '<div class="panel"><div class="tbl-wrap"><table class="fx ' + (cls || '') + '"><thead><tr>' + thead + '</tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="' + cols + '" class="empty">' + esc(emptyMsg) + '</td></tr>';
    else if (F.grpView === 'region' || F.grpView === 'owner') {
      groupByKeys(list, F.grpView === 'region' ? rKey : oKey).forEach(function (gr) {
        h += '<tr class="grp-tr"><td colspan="' + cols + '"><b>' + esc(gr.key) + '</b><span class="grp-n">' + n(gr.items.length) + '건</span></td></tr>';
        gr.items.forEach(function (x) { h += rowFn(x); });
      });
    }
    else list.forEach(function (x) { h += rowFn(x); });
    return h + '</tbody></table></div></div>';
  }

  function isCuratedShipper(x) { return !!(x.industry || x.centers || x.expansion); }
  function miss(v) { return (v === '' || v == null) ? '<span class="miss" title="원천 데이터에 없습니다">미확보</span>' : esc(v); }
  function fillBar(stats, total) {
    var cells = M.SHIP_CELLS.map(function (c) {
      var s = stats[c.k] || { ok: 0, no: 0 };
      var pct = total ? Math.round((s.ok / total) * 100) : 0;
      return '<span class="fb-cell' + (pct >= 90 ? ' good' : (pct >= 40 ? ' half' : ' low')) + '" title="' + esc(c.label) + ' ' + s.ok + '/' + total + ' — 빈 칸 사유: ' + esc(c.why) + '">' +
        esc(c.label) + ' ' + s.ok + '<i style="width:' + pct + '%"></i></span>';
    }).join('');
    return '<div class="fillbar"><span class="fb-h">채움률</span>' + cells + '</div>';
  }
  function demandChip(pr) {
    if (!pr.demands.length) return '<span class="miss" title="연결되는 TR·매입 수요가 NBL 데이터에 없습니다">미확보</span>';
    var buy = pr.demands.filter(function (x) { return x.deal === '매입'; }).length;
    var sizes = pr.demands.map(function (x) { return String(x.area || '').trim(); }).filter(Boolean);
    return '<span class="tag tr">' + pr.demands.length + '건' + (buy ? ' · 매입 ' + buy : '') + '</span>' +
      '<span class="mini" style="display:block;margin-top:2px">' + esc(sizes.slice(0, 1).join('')) + (sizes.length > 1 ? ' 외' : '') + '</span>';
  }
  function viewShippers() {
    var adm = admOn();
    var every = M.all('shippers');
    var all = every.filter(function (x) { return F.card ? true : isCuratedShipper(x); });
    var regions = regionList(all);
    var list = all.filter(function (x) {
      if (F.region && x.region !== F.region) return false;
      if (F.role && x.role !== F.role) return false;
      if (adm && F.mine && !isMine(x)) return false;
      return matches([x.company, x.industry, x.region, x.expansion, x.role].join(' '));
    });
    var prof = {};
    list.forEach(function (x) { prof[x.id] = M.shipProfile(x); });
    /* 수요가 있는 화주를 먼저 — 수요 건수 → 최근 접촉 → 최근 갱신 순(이유를 목록 상단에 적습니다). */
    list = list.slice().sort(function (a, b) {
      var A = prof[a.id], B = prof[b.id];
      if (B.demands.length !== A.demands.length) return B.demands.length - A.demands.length;
      var LA = (A.stage.last && A.stage.last.date) || '', LB = (B.stage.last && B.stage.last.date) || '';
      if (LA !== LB) return LA < LB ? 1 : -1;
      var TA = M.lastTouch(a), TB = M.lastTouch(b);
      return TA < TB ? 1 : TA > TB ? -1 : 0;
    });
    var stats = M.fillStats(all);
    var demandAll = M.demandsOf('') ; /* 전체 수요는 아래에서 직접 셉니다 */
    var demandsAll = M.all('tr').concat(M.all('buys'));
    var linked = 0;
    M.all('shippers').forEach(function (x) { if (M.demandsOf(x.company).length) linked++; });
    var html = head('물류 화주', '물류 화주(창고·물류센터를 쓰는 유통·이커머스·3PL·제조 물류)만 모았습니다. 오피스·사옥 화주는 NBL 범위가 아니어서 넣지 않습니다.',
      adm ? '<button class="btn primary" data-new="shippers">＋ 화주 등록</button>' : '');
    html += '<div class="tools">' + searchBar('회사·업종·확장 권역 검색') +
      '<select id="region"><option value="">전체 권역</option>' + opts(regions, F.region) + '</select>' +
      (adm ? '<button class="chip ' + (F.mine ? 'on' : '') + '" id="mineBtn">내 담당만</button>' : '') +
      '<select id="role"><option value="">전체 구분</option>' + opts(regionList(every, 'role'), F.role) + '</select>' +
      '<button class="chip ' + (F.card ? 'on' : '') + '" id="cardBtn">리멤버 명함 포함</button>' +
      '<span class="sp"></span><span class="mini">' + n(list.length) + ' / ' + n(all.length) + '건</span>' +
      (adm ? '<button class="btn sm line" id="csvBtn">CSV</button>' : '') + '</div>';
    /* 채움률(컨택·이메일·활동·빈 칸 집계)은 운영 지표라 관리자 화면에만 보입니다 (2027-01-01). */
    if (adm) html += '<div class="panel"><header><h2>채움률</h2><span class="sp"></span><span class="muted">수요 ' + linked + '개사 연결 · 수요 ' + n(demandsAll.length) + '건 · 점선은 미확보</span></header><div class="body">' +
      fillBar(stats, all.length) + '<p class="mini" style="margin:8px 0 0">칸별 채움/전체. 빈 칸은 회색 사유가 붙은 자리표시(미확보)로 두고 추정으로 채우지 않습니다. 목록은 <b>수요가 있는 화주 → 최근 접촉 → 최근 갱신</b> 순입니다.</p></div></div>';
    html += '<div class="panel"><div class="tbl-wrap"><table class="fx shp"><thead><tr>' +
      '<th>화주</th><th>업종</th><th>주 권역</th><th class="num">사용센터</th><th>확장·부족 권역</th><th>수요</th>' +
      (adm ? '<th>컨택</th><th>활동</th><th class="num">채움</th><th>담당</th>' : '') + '</tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="' + (adm ? 10 : 6) + '" class="empty">조건에 맞는 화주가 없습니다.</td></tr>';
    list.forEach(function (x) {
      var p = prof[x.id];
      var ctag = p.contactStat.n ? '<span class="tag done">' + p.contactStat.n + '명</span><span class="mini" style="display:block;margin-top:2px">이메일 ' + p.contactStat.mail + '</span>' : '<span class="miss" title="비공개 컨택 미등록 — 운영 탭에서 컨택 묶음을 불러오면 채워집니다">미확보</span>';
      var st = p.stage;
      /* 2027-01-02 A안 — 활동 기록이 30일 넘게 없을 때만 경고 배지를 답니다(초기 적재일 기준 아님). */
      var stGap = (st.last && st.last.date && M.gapOfDate) ? M.gapOfDate(st.last.date) : null;
      var stWarn = (stGap !== null && stGap >= (CFG.gapDays || 30)) ? ' <span class="tag warn" title="' + CFG.gapDays + '일 이상 새 활동 기록이 없습니다">' + stGap + '일 미갱신</span>' : '';
      html += '<tr data-shipdetail="' + esc(x.id) + '" title="누르면 화주 상세가 열립니다">' +
        '<td class="c-name"><button type="button" class="linkish" data-shipdetail="' + esc(x.id) + '">' + esc(x.company) + '</button>' + (x._local ? ' <span class="tag local">등록</span>' : '') + '<span class="sub">' + esc(x.role || '') + '</span></td>' +
        '<td>' + miss(x.industry) + '</td><td>' + miss(x.region) + (p.regionFrom ? ' <span class="mini">(센터 ' + p.regionFrom.n + ')</span>' : '') + '</td>' +
        '<td class="num">' + (p.sites.length ? p.sites.length + '곳' : '<span class="miss">미확보</span>') + '</td>' +
        '<td>' + miss(x.expansion) + '</td>' +
        '<td>' + demandChip(p) + '</td>' +
        (adm ? '<td class="mini">' + ctag + '</td>' +
        '<td>' + (st.n ? '<span class="tag ' + (st.n >= 4 ? 'done' : (st.n >= 2 ? 'tr' : '')) + '">' + esc(st.label) + '</span>' + stWarn + '<span class="mini" style="display:block;margin-top:2px">' + (st.last ? esc(st.last.date) : '') + '</span>' : '<span class="miss">미확보</span>') + '</td>' +
        '<td class="num">' + p.filled + '/' + p.total + '</td>' +
        '<td>' + ownerChip(x.owner || (M.assignees('shippers', x.id)[0] || '')) + '</td>' : '') + '</tr>';
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  /* ── TR ───────────────────────────────────────────── */
  function trSectorOf(x) { return x.sector || '기타'; }
  /* 🤖 매칭 — 사내 매칭 규칙(tft·shell)의 섹터·지역 매칭을 NBL 자산 기준으로 옮긴 것.
     표에는 건수와 상위 후보명만, 누르면 팝업(openTrMatch)에서 근거와 함께 봅니다. */
  function trCand(x) { try { return trMatches(x).filter(function (r) { return r.score >= 40; }); } catch (e) { return []; } }
  function trMatchCell(x) {
    var c = trCand(x);
    if (!c.length) return '<span class="miss" title="권역·면적·온도·거래형태·가격 조건에 맞는 후보가 NBL 데이터에 없습니다">후보 없음</span>';
    var names = c.slice(0, 3).map(function (r) { return r.c.name; });
    return '<button type="button" class="btn sm line" data-trmatch="' + esc(x.id) + '" title="후보 ' + c.length + '건 — 누르면 근거와 함께 봅니다">🤖 ' + c.length + '건</button>' +
      '<span class="mini" style="display:block;margin-top:2px;max-width:230px">' + esc(names.join(' · ')) + (c.length > 3 ? ' 외 ' + (c.length - 3) : '') + '</span>';
  }
  /* ── 경공매 · 타겟 (공통 도우미) ───────────────────── */
  var AUC_TYPES = { props: '물류 물건 · 건물', lm: '라스트마일', dev: '개발(인허가)', mpl: '물류 자산 · 부지' };
  function aucInfo(x) {
    var t = [x.sub, x.status, x.grp, x.notes, x.name, x.title].join(' ');
    if (!/공매|경매|입찰|유찰|수의계약/.test(t)) return null;
    /* 낙찰·매각완료·철회는 진행 중인 경공매가 아니므로 뺍니다(유찰 이력은 남김). */
    if (/낙찰|매각완료|철회|매각 철회/.test(t) && !/유찰/.test(t)) return null;
    var org = (t.match(/온비드|캠코|한국자산관리공사|LH|한국토지주택공사|지방자치단체|(서울|부산|인천|수원|대전|대구|광주|의정부|춘천|청주|창원|전주)\S*법원/) || [])[0] || '미확인';
    var caseNo = (t.match(/\d{4}타경\d+/) || [])[0] || '미확인';
    var date = (t.match(/매각기일\s*([0-9]{4}[.\-][0-9]{1,2}[.\-][0-9]{1,2})/) || [])[1] || '미확인';
    var round = (t.match(/공매\s*(\d+)\s*(?:회|회차)/) || [])[1];
    return { org: org, caseNo: caseNo, date: date, round: round ? round + '회' : '미확인' };
  }
  /* 경공매 목록 — NBL은 물류 전용이라 지식산업센터 호실·주거형 경매는 뺍니다(2026-12-15 지시). */
  function nonLogAuction(x) {
    if (x.excl || x.noauc) return true;
    return /제\d+층|호실|아파트|오피스텔|연립|다세대|공동주택/.test(String(x.name || ''));
  }
  function auctionRows() {
    var out = [];
    Object.keys(AUC_TYPES).forEach(function (t) {
      M.all(t).forEach(function (x) {
        if (nonLogAuction(x)) return;
        var a = aucInfo(x);
        if (a) out.push({ x: x, t: t, a: a });
      });
    });
    return out;
  }
  function viewAuction() {
    var base = auctionRows();
    var rKey = function (r) { return regionOf(r.x); };
    var oKey = function (r) { return ownerOf(r.x); };
    var byT = {}, presentT = {};
    base.forEach(function (r) { presentT[r.t] = 1; });
    if (F.aucTab && !presentT[F.aucTab]) F.aucTab = '';
    var tbase = F.aucTab ? base.filter(function (r) { return r.t === F.aucTab; }) : base;
    var fd = facetData(tbase, rKey, oKey);
    var all = base.filter(function (r) {
      if (F.region && rKey(r) !== F.region) return false;
      if (F.owner && oKey(r) !== F.owner) return false;
      return matches([r.x.name, r.x.address, r.x.region, r.x.status, r.a.org, r.a.caseNo, r.x.owner, r.x.amc].join(' '));
    });
    all.forEach(function (r) { byT[r.t] = (byT[r.t] || 0) + 1; });
    var rows = F.aucTab ? all.filter(function (r) { return r.t === F.aucTab; }) : all;
    var html = head('경공매', '법원 경매·온비드 공매로 나온 물류 물건·자산·개발 부지입니다. 일반 중개 매물과 섞지 않고 매각기관·사건번호·매각기일을 함께 표시합니다.',
      '');
    html += '<div class="panel"><div class="body mini">' +
      '<b>' + esc(AUC_TYPES.props) + '</b> = 물류센터·창고 건물(매매·임대) 중 경공매로 나온 것 · ' +
      '<b>' + esc(AUC_TYPES.mpl) + '</b> = 대지 3,000평 이상 부지 후보(온비드 공매 토지 등) · ' +
      '<b>' + esc(AUC_TYPES.dev) + '</b> = 원문에 경공매 표기가 있는 인허가 단계 건만 잡힙니다' +
      (presentT.lm ? ' · <b>' + esc(AUC_TYPES.lm) + '</b> = 라스트마일 물건' : '') +
      '. 위 구분 칩을 누르면 그 유형만 골라 봅니다(다시 누르면 전체).</div></div>';
    html += '<div class="tools">' + searchBar('물건·소재지·기관·사건번호 검색') +
      '<button type="button" class="chip ' + (F.aucTab === '' ? 'on' : '') + '" data-auctab="">전체 ' + n(all.length) + '</button>' +
      Object.keys(AUC_TYPES).filter(function (t) { return presentT[t]; }).map(function (t) {
        return '<button type="button" class="chip ' + (F.aucTab === t ? 'on' : '') + '" data-auctab="' + esc(t) + '">' + esc(AUC_TYPES[t]) + ' ' + n(byT[t] || 0) + '</button>';
      }).join('') +
      '<span class="sp"></span><span class="mini">' + (F.aucTab ? esc(AUC_TYPES[F.aucTab]) + ' ' + n(rows.length) + '건 / 전체 ' + n(all.length) + '건' : '행 ' + n(rows.length) + '건') + '</span></div>';
    html += facetBar(fd, { count: rows.length, total: tbase.length });
    var aHead = '<th>구분</th><th>물건</th><th>소재지</th><th>권역</th><th class="num">규모</th><th>매각기관</th><th>사건번호</th><th>매각기일</th><th>진행</th><th>상태</th>';
    var aRow = function (r) {
      var x = r.x;
      return '<tr data-open="' + esc(r.t) + ':' + esc(x.id) + '">' +
        '<td><span class="tag warn">경공매</span><span class="sub">' + esc(AUC_TYPES[r.t]) + '</span></td>' +
        '<td class="c-name">' + esc(x.name) + '</td>' +
        '<td class="mini">' + esc(x.address || '—') + '</td>' +
        '<td>' + esc(regionOf(x)) + '</td>' +
        '<td class="num">' + (py(x.size_py) || esc(x.scale || '—')) + '</td>' +
        '<td>' + esc(r.a.org) + '</td><td class="mini">' + esc(r.a.caseNo) + '</td><td class="mini">' + esc(r.a.date) + '</td>' +
        '<td class="mini">' + esc(r.a.round) + '</td>' +
        '<td><span class="tag">' + esc(x.status || x.sub || '—') + '</span></td></tr>';
    };
    html += facetTableHTML(rows, aHead, aRow, 10, '조건에 맞는 경공매 건이 없습니다.', 'auct', rKey, oKey);
    html += '<div class="panel"><div class="body mini">경공매 판정은 원문(상태·비고)에 공매·경매·입찰·유찰·수의계약 표기가 있는 건입니다. 낙찰·매각완료·철회 건은 빼고, 매각기관·사건번호·매각기일이 원문에 없으면 <b>미확인</b>으로 둡니다. 구분(물류 물건 · 건물 / 물류 자산 · 부지 / 개발(인허가))은 각 데이터의 분류를 그대로 따릅니다.</div></div>';
    return html;
  }
  function viewTarget() {
    var b = targetBody();
    var html = head('타겟', '목표 고객(베스타스자산운용 등)의 수요에 맞춰 뽑은 후보입니다. 수요 권역·규모와 후보의 권역·면적을 함께 표시합니다.', '');
    html += '<div class="tools">' + searchBar('후보명·권역·소재지 검색') +
      '<span class="chip on">후보 ' + n(b.count) + '</span>' +
      '<span class="mini">수요: ' + esc(b.dem.buyer || '미확인') + ' · ' + esc(b.dem.scale || '') + ' · ' + esc((b.dem.regions || []).join('·')) + '</span>' +
      '<span class="sp"></span><span class="mini">' + n(b.shown) + '건</span></div>';
    return html + b.html;
  }
  /* 타겟 목록 — 개발(인허가) 탭의 '베스타스 타겟' 필터에서도 같은 표를 씁니다. */
  function targetBody() {
    var V = window.NBL_VESTAS || {}, dem = V.demand || {};
    var items = (V.items || []).slice();
    var list = items.filter(function (x) { return matches([x.no, x.name, x.address, x.region, x.track, x.grp, x.status].join(' ')); });
    var html = '<div class="panel"><div class="tbl-wrap"><table class="fx vst"><thead><tr><th>번호</th><th>구분</th><th>후보</th><th>권역</th><th>소재지</th><th class="num">대지</th><th class="num">연면적</th><th>상태</th><th>경공매</th></tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="9" class="empty">조건에 맞는 후보가 없습니다.</td></tr>';
    list.forEach(function (x) {
      var auc = /공매|경매|입찰/.test([x.name, x.status, x.source_channel, x.note].join(' '));
      html += '<tr data-gomap="vestas:' + esc(x.no) + '">' +
        '<td class="c-name">' + esc(x.no) + '</td>' +
        '<td>' + esc(x.track ? '트랙 ' + x.track : '—') + '</td>' +
        '<td class="c-name">' + esc(x.name) + '</td>' +
        '<td>' + esc(x.region || '—') + '</td><td class="mini">' + esc(x.address || '—') + '</td>' +
        '<td class="num">' + esc(x.land || '—') + '</td><td class="num">' + (x.gfa_py ? n(x.gfa_py) + '평' : '—') + '</td>' +
        '<td><span class="tag">' + esc(x.status || x.grp || '—') + '</span></td>' +
        '<td>' + (auc ? '<span class="tag warn">경공매</span>' : '<span class="mini">일반</span>') + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    html += '<div class="panel"><div class="body mini">타겟 후보는 수요 권역(용인·오산·화성·수원) 기준으로 화면에 올립니다. 권역 외 후보는 데이터에 남아 있고, 매칭 팝업에서 참고로만 봅니다.</div></div>';
    return { count: items.length, shown: list.length, html: html, dem: dem };
  }

  function viewTR() {
    var adm = admOn();
    var trs = M.all('tr'), buys = M.all('buys');
    var tab = F.tab || 'tr';
    var base = tab === 'tr' ? trs : buys;
    var sectors = regionList(base, 'sector');
    var list = base.filter(function (x) {
      if (F.sector && trSectorOf(x) !== F.sector) return false;
      if (adm && F.mine && !isMine(x)) return false;
      return matches([x.no, x.title, x.company, x.region, x.memo, x.sector].join(' '));
    });
    list = sortByUpdated(list);
    var html = head('TR·매입 수요', '물류센터 임차(TR)·매입 수요만 표시합니다. 오피스·리테일·데이터센터 등 비물류 자산 수요는 NBL에서 제외했습니다.',
      adm ? '<button class="btn primary" data-new="tr">＋ TR 등록</button>' : '');
    html += '<div class="tools">' + searchBar('접수번호·고객사·권역 검색') +
      '<button class="chip ' + (tab === 'tr' ? 'on' : '') + '" data-trtab="tr">임차 ' + n(trs.length) + '</button>' +
      '<button class="chip ' + (tab === 'buys' ? 'on' : '') + '" data-trtab="buys">매입 ' + n(buys.length) + '</button>' +
      '<select id="sector"><option value="">전체 섹터</option>' + opts(sectors, F.sector) + '</select>' +
      (adm ? '<button class="chip ' + (F.mine ? 'on' : '') + '" id="mineBtn">내 담당만</button>' : '') +
      '<span class="sp"></span><span class="mini">' + n(list.length) + '건</span>' +
      (adm ? '<button class="btn sm line" id="csvBtn">CSV</button>' : '') + '</div>';
    html += '<div class="panel"><div class="tbl-wrap"><table class="trt fx"><thead><tr>' +
      '<th>접수</th><th>섹터</th><th>고객사</th><th>권역</th><th class="num">면적</th><th>임대료·예산</th><th>입주 시기</th>' +
      (adm ? '<th>🤖 매칭</th><th>담당</th>' : '') + '</tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="' + (adm ? 9 : 7) + '" class="empty">조건에 맞는 수요가 없습니다.</td></tr>';
    list.forEach(function (x) {
      var reqs = M.requests().filter(function (r) { return r.trId === x.id; });
      var rep = reqs.reduce(function (a, r) { return a + (r.replies || []).length; }, 0);
      html += '<tr data-open="' + (tab === 'tr' ? 'tr' : 'buys') + ':' + esc(x.id) + '">' +
        '<td class="c-name">' + esc(x.no || x.id) + '<span class="sub">' + esc(x.created || '') + '</span></td>' +
        '<td>' + esc(trSectorOf(x)) + '</td>' +
        '<td>' + esc(x.company || '비공개') + (x._local ? ' <span class="tag local">등록</span>' : '') + '</td>' +
        '<td>' + esc(x.region || '—') + '</td>' +
        '<td class="num">' + esc(x.area || '—') + '</td>' +
        '<td>' + esc(x.rent || x.price || '—') + '</td>' +
        '<td>' + esc(x.timeline || '—') + (adm && reqs.length ? ' <span class="tag tr">요청 ' + reqs.length + '</span>' : '') + '</td>' +
        (adm ? '<td>' + trMatchCell(x) + '</td>' +
        '<td>' + ownerChip(x.owner) + '</td>' : '') + '</tr>';
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  /* ── 물류 물건 — 물류 자산(후보 부지) 통합, 경공매는 별도 탭 ──────── */
  /* NBL에서 뺀 비물류 건(지식산업센터 호실·주거형 경매 등)은 excl 로 걸러 냅니다. */
  function isExcluded(x) { return !!x.excl; }
  function viewLM() {
    var lm = M.all('lm'), leases = M.all('lease');
    var props = M.all('props').filter(function (x) { return !isExcluded(x); });
    var mplAll = M.all('mpl').filter(function (x) { return !isExcluded(x); });
    var tab = F.tab || 'props';
    var admLM = admOn();              /* 운영 도구(등록·CSV·담당 열·내 담당만) — 미리보기에서는 숨김 */
    var admFlyer = realAdminOn();     /* 플라이어·렌트롤 칩·화면 — 실제 관리자 세션이면 미리보기 중에도 보임 */
    if (['props', 'mpl', 'lm', 'lease', 'flyer'].indexOf(tab) < 0) tab = 'props';
    var head1 = head('물류 물건', '물류센터 자산과 후보 부지, 라스트마일 물건, 임대 리스팅을 한 탭에서 봅니다. 경매·공매로 나온 건은 [경공매] 탭에 따로 모읍니다.',
      admLM ? '<button class="btn primary" data-new="lm">＋ 공실·임대 자료 등록</button>' : '');
    var subchips = (tab === 'flyer' ? '' : searchBar('물건·주소·소유자 검색')) +
      '<button class="chip ' + (tab === 'props' ? 'on' : '') + '" data-lmtab="props">물류 물건 ' + n(props.length) + '</button>' +
      '<button class="chip ' + (tab === 'mpl' ? 'on' : '') + '" data-lmtab="mpl">후보 부지 ' + n(mplAll.length) + '</button>' +
      '<button class="chip ' + (tab === 'lm' ? 'on' : '') + '" data-lmtab="lm">라스트마일 ' + n(lm.length) + '</button>' +
      '<button class="chip ' + (tab === 'lease' ? 'on' : '') + '" data-lmtab="lease">임대 리스팅 ' + n(leases.length) + '</button>' +
      /* 2026-12-31 — 임대현황 업로더·플라이어(매입원가·수익률 포함)는 관리자 전용.
         2027-01-01 — 실제 관리자 세션(미리보기 중 포함)이면 보입니다. 비관리자 멤버에게는 칩 자체를 그리지 않습니다. */
      (admFlyer ? '<button class="chip ' + (tab === 'flyer' ? 'on' : '') + '" data-lmtab="flyer">플라이어·렌트롤</button>' : '');
    var chips = '<div class="tools">' + subchips + '</div>';

    if (tab === 'flyer') {
      var hf = head1 + '<div class="tools">' + subchips + (admFlyer ? '<span class="sp"></span><span class="mini">렌트롤·임대현황 파일(.xlsx · .csv) 업로드 → 헤더 매핑 → 플라이어·수익률</span>' : '') + '</div>';
      if (!admFlyer) return hf + '<div class="panel"><div class="body empty-inline">🔐 관리자 전용 화면입니다.</div></div>';
      return hf + '<div id="nblFlyerHost" class="nblf-host"></div>';
    }

    if (tab === 'lease') {
      var fdL = facetData(leases);
      var llist = leases.filter(function (x) {
        if (F.temp && x.temp !== F.temp) return false;
        if (F.region && regionOf(x) !== F.region) return false;
        if (F.owner && ownerOf(x) !== F.owner) return false;
        return matches([x.name, x.address, x.region, x.temp].join(' '));
      });
      var html = head1 + chips + facetBar(fdL, {
        count: llist.length, total: leases.length,
        extra: '<select id="temp" title="온도"><option value="">전체 온도</option>' + opts(regionList(leases, 'temp'), F.temp) + '</select>',
        right: (admLM ? '<button class="btn sm line" id="csvBtn">CSV</button>' : '')
      });
      var lrow = function (x) {
        return '<tr data-open="lease:' + esc(x.id) + '"><td class="c-name">' + esc(x.name) + '<span class="sub">' + esc(x.address || '') + '</span></td>' +
          '<td>' + esc(regionOf(x)) + '</td><td>' + esc(x.temp || '') + '</td>' +
          '<td class="num">' + py(x.avail) + '</td><td class="num">' + money(x.rent) + '</td>' +
          '<td><span class="tag lm">' + esc(x.status || '') + '</span></td><td>' + asOfCell(x) + '</td></tr>';
      };
      html += facetTableHTML(llist.slice(0, 400), '<th>물건</th><th>권역</th><th>온도</th><th class="num">임대 가능</th><th class="num">임대료</th><th>상태</th><th>기준일</th>', lrow, 7, '조건에 맞는 리스팅이 없습니다.', 'lse');
      if (llist.length > 400) html += '<div class="panel"><div class="body mini">앞 400건만 표시합니다. 검색으로 좁혀 주세요.</div></div>';
      return html;
    }

    if (tab === 'mpl') {
      /* 후보 부지 — 대지 3,000평 이상 공매·매각 부지를 권역별·소유자별로 묶어 봅니다(옛 '물류 자산' 탭). */
      var fdM = facetData(mplAll);
      var ml = mplAll.filter(function (x) {
        if (F.region && regionOf(x) !== F.region) return false;
        if (F.owner && ownerOf(x) !== F.owner) return false;
        return matches([x.name, x.address, x.zone, x.status, x.sub, x.amc].join(' '));
      });
      var h3 = head1 + chips + facetBar(fdM, {
        count: ml.length, total: mplAll.length,
        right: (admLM ? '<button class="btn sm line" id="csvBtn">CSV</button>' : '')
      });
      var mrow = function (x, withRegion) {
        return '<tr data-open="mpl:' + esc(x.id) + '"><td class="c-name">' + esc(x.name) + '<span class="sub">' + esc(x.address || '') + '</span></td>' +
          (withRegion ? '<td>' + esc(regionOf(x)) + '</td>' : '') +
          '<td>' + esc(x.zone || '—') + '</td><td class="num">' + py(x.size_py) + '</td>' +
          '<td><span class="tag mpl">' + esc(x.status || '') + '</span></td><td>' + asOfCell(x) + '</td>' + (admLM ? '<td>' + ownerChip(x.owner) + '</td>' : '') + '</tr>';
      };
      if (F.grpView === 'region' || F.grpView === 'owner') {
        var gs = groupByKeys(ml, F.grpView === 'region' ? regionOf : ownerOf);
        var open = F.mplg || (gs[0] ? gs[0].key : '');
        h3 += '<div class="mini" style="margin:-2px 0 10px">' + n(gs.length) + '개 ' + (F.grpView === 'region' ? '권역' : '소유자·운용사') + ' 묶음 · 묶음 머리를 누르면 펼쳐집니다</div>';
        if (!gs.length) h3 += '<div class="panel"><div class="body empty-inline">조건에 맞는 부지가 없습니다.</div></div>';
        gs.forEach(function (gr) {
          var r = gr.key;
          var rows = gr.items.sort(function (a, b) { return (b.size_py || 0) - (a.size_py || 0); });
          var bands = {};
          rows.forEach(function (x) { var b = sizeBand(x.size_py || 0); bands[b] = (bands[b] || 0) + 1; });
          h3 += '<div class="regiongroup"><button data-mplgroup="' + esc(r) + '">' + esc(r) +
            '<span class="mini">' + Object.keys(bands).map(function (b) { return b + ' ' + bands[b]; }).join(' · ') + '</span>' +
            '<span class="n">' + n(rows.length) + '건 ' + (open === r ? '▾' : '▸') + '</span></button>';
          if (open === r) {
            h3 += '<div class="inside"><table class="fx mpl"><thead><tr><th>부지</th><th>용도지역</th><th class="num">대지</th><th>상태</th><th>기준일</th>' + (admLM ? '<th>담당</th>' : '') + '</tr></thead><tbody>';
            rows.forEach(function (x) { h3 += mrow(x, false); });
            h3 += '</tbody></table></div>';
          }
          h3 += '</div>';
        });
      } else {
        var msorted = ml.slice().sort(function (a, b) { return (b.size_py || 0) - (a.size_py || 0); });
        h3 += facetTableHTML(msorted, '<th>부지</th><th>권역</th><th>용도지역</th><th class="num">대지</th><th>상태</th><th>기준일</th>' + (admLM ? '<th>담당</th>' : ''), function (x) { return mrow(x, true); }, admLM ? 7 : 6, '조건에 맞는 부지가 없습니다.', 'mpl');
      }
      h3 += '<div class="panel"><div class="body mini">대지 면적은 DB의 규모 표기에서 읽은 값이고, 물류 가능성은 용도지역·접도·인허가 검토 전 후보 단계입니다. 공매·경매 진행 건은 [경공매] 탭에서 매각기관·사건번호와 함께 봅니다.</div></div>';
      return h3;
    }

    var base = tab === 'lm' ? lm : props;
    var fd = facetData(base);
    var list2 = base.filter(function (x) {
      if (F.region && regionOf(x) !== F.region) return false;
      if (F.owner && ownerOf(x) !== F.owner) return false;
      if (F.pzone && (x.zone_cls || '') !== F.pzone) return false;
      if (admLM && F.mine && !isMine(x)) return false;
      return matches([x.name, x.address, x.status, x.sub, x.owner, x.amc, x.zone, x.zone_jigu].join(' '));
    });
    list2 = sortByUpdated(list2);
    var html2 = head1 + chips + facetBar(fd, {
      count: list2.length, total: base.length,
      extra: '<select id="pzone" title="용도지역"><option value="">전체 용도지역</option>' + opts(['관리지역', '도시지역'], F.pzone) + '</select>' +
        (admLM ? '<button class="chip ' + (F.mine ? 'on' : '') + '" id="mineBtn">내 담당만</button>' : ''),
      right: (admLM ? '<button class="btn sm line" id="csvBtn">CSV</button>' : '')
    });
    var prow = function (x) {
      var isLm = (x._type === 'lm') || /임대/.test(x.status || '');
      return '<tr data-open="' + (x._type === 'lm' ? 'lm' : 'props') + ':' + esc(x.id) + '" title="누르면 오른쪽 상세 패널이 열립니다"><td class="c-name">' + esc(x.name) + (x._local ? ' <span class="tag local">등록</span>' : '') + '<span class="sub">' + esc(x.address || '') + (x.zone ? ' · ' + esc(x.zone) : '') + '</span></td>' +
        '<td><span class="tag ' + (isLm ? 'lm' : 'dev') + '">' + esc(isLm ? '임대' : (x.sub || '물류센터')) + '</span></td>' +
        '<td>' + esc(regionOf(x)) + '</td>' +
        '<td class="num">' + esc(shortScale(x) || py(x.size_py) || '') + '</td><td title="' + esc(x.status || '') + '">' + esc(x.status || '') + '</td>' +
        '<td>' + asOfCell(x) + '</td>' + (admLM ? '<td>' + ownerChip(x.owner) + '</td>' : '') + '</tr>';
    };
    html2 += facetTableHTML(list2, '<th>물건</th><th>구분</th><th>권역</th><th class="num">규모</th><th>상태</th><th>기준일</th>' + (admLM ? '<th>담당</th>' : ''), prow, admLM ? 7 : 6, '등록된 물건이 없습니다.', 'prp');
    var zc = {}, zCount = 0;
    props.forEach(function (x) {
      if (!x.zone_src) return;
      zCount += 1;
      if (x.zone_cls) zc[x.zone_cls] = (zc[x.zone_cls] || 0) + 1;
    });
    if (zCount) html2 += '<div class="panel"><div class="body mini">용도지역·지구·구역·법정/적용 용적률·지목·필지면적을 토지이음(eum.go.kr) 전수 확인(2026-12-13) 값으로 ' + n(zCount) + '건에 반영했습니다' +
      (Object.keys(zc).length ? ' — ' + Object.keys(zc).map(function (k) { return k + ' ' + n(zc[k]) + '건'; }).join(' · ') : '') +
      '. 건별 출처와 기준시점은 항목 상세에 함께 표시됩니다.</div></div>';
    return html2;
  }
  /* ── 개발·인허가 ─────────────────────────────────── */
  function viewDev() {
    var all = M.all('dev');
    var vcount = ((window.NBL_VESTAS && window.NBL_VESTAS.items) || []).length;
    if (!vestasAllowed()) F.vtarget = false;
    var vchip = '<button class="chip ' + (!F.vtarget ? 'on' : '') + '" data-vtf="0">인허가 ' + n(all.length) + '</button>' +
      (vestasAllowed() ? '<button class="chip ' + (F.vtarget ? 'on' : '') + '" data-vtf="1">베스타스 타겟 ' + n(vcount) + '</button>' : '');
    if (F.vtarget) {
      var vb = targetBody();
      var vh = head('개발(인허가)', '물류 인허가 진행 건과 목표 고객(베스타스자산운용) 수요에 맞춘 후보를 한 탭에서 봅니다. 위 칩으로 인허가 건과 베스타스 타겟을 전환합니다.',
        admOnly('<button class="btn primary" data-new="dev">＋ 인허가 건 등록</button>'));
      vh += '<div class="tools">' + searchBar('후보명·권역·소재지 검색') + vchip +
        '<span class="sp"></span><span class="mini">' + n(vb.shown) + ' / ' + n(vb.count) + '건</span></div>';
      return vh + vb.html;
    }
    var stages = regionList(all, 'stage');
    var zones = regionList(all, 'zone');
    if (F.stage && stages.indexOf(F.stage) < 0) F.stage = '';
    if (F.dzone && zones.indexOf(F.dzone) < 0) F.dzone = '';
    var fd = facetData(all);
    var list = all.filter(function (x) {
      if (F.stage && x.stage !== F.stage) return false;
      if (F.dzone && x.zone !== F.dzone) return false;
      if (F.region && regionOf(x) !== F.region) return false;
      if (F.owner && ownerOf(x) !== F.owner) return false;
      return matches([x.name, x.address, x.use, x.zone, x.status, x.amc, x.owner].join(' '));
    });
    list = sortByUpdated(list);
    var html = head('개발(인허가)', '물류 인허가 진행 건과 목표 고객(베스타스자산운용) 수요에 맞춘 후보를 한 탭에서 봅니다. 위 칩으로 인허가 건과 베스타스 타겟을 전환합니다.',
      admOnly('<button class="btn primary" data-new="dev">＋ 인허가 건 등록</button>'));
    html += '<div class="tools">' + searchBar('물건·소재지·용도·소유자 검색') + vchip + '</div>';
    html += facetBar(fd, {
      count: list.length, total: all.length,
      extra: '<select id="stage" title="단계"><option value="">전체 단계</option>' + opts(stages, F.stage) + '</select>' +
        '<select id="dzone" title="용도지역"><option value="">전체 용도지역</option>' + opts(zones, F.dzone) + '</select>',
      right: admOnly('<button class="btn sm line" id="csvBtn">CSV</button>')
    });
    var drow = function (x) {
      return '<tr data-open="dev:' + esc(x.id) + '" title="누르면 오른쪽 상세 패널이 열립니다"><td class="c-name">' + esc(x.name) + (x._local ? ' <span class="tag local">등록</span>' : '') + '</td>' +
        '<td class="mini">' + esc(x.address || '') + '</td><td>' + esc(x.zone || '—') + '</td><td>' + esc(x.use || '—') + '</td>' +
        '<td><span class="tag ' + (x.stage === '공사중' ? 'dev' : 'warn') + '">' + esc(x.stage || x.status) + '</span></td>' +
        '<td class="mini">' + esc(x.permit || '—') + '</td><td class="num">' + esc(x.gfa || x.scale || '') + '</td><td>' + asOfCell(x) + '</td></tr>';
    };
    /* nbl_fixes_ui.js 가 맨 끝에 '사업주체' 열을 붙이므로 그룹 머리 행은 9열(colspan=9)로 둡니다. */
    html += facetTableHTML(list, '<th>물건</th><th>소재지</th><th>용도지역</th><th>주용도</th><th>단계</th><th>허가일</th><th class="num">연면적</th><th>기준일</th>', drow, 9, '조건에 맞는 건이 없습니다.', 'devt');
    /* 2027-01-01 — 주용도가 데이터센터인 건은 화면에서 제외했으므로(store.js isNonLogiDC) 안내문도 실제 건수로 다시 셉니다. */
    var nRawDev = ((D && D.dev) || []).length, nDc = Math.max(0, nRawDev - all.length);
    var nWhDev = all.filter(function (x) { return /창고|물류/.test(String(x.use || '')); }).length;
    html += '<div class="panel"><div class="body mini">주용도가 창고·물류로 명시된 건은 ' + n(nWhDev) + '건이고, 나머지 ' + n(all.length - nWhDev) + '건은 물건명에 물류가 들어가지만 주용도가 업무·숙박·판매 등으로 적힌 건입니다(DB 원문 그대로 표시 · 확인 필요).' +
      (nDc ? ' 주용도가 데이터센터(방송통신·데이터센터)인 ' + n(nDc) + '건은 NBL은 물류만 보여 준다는 원칙에 따라 목록·집계·지도에서 제외했습니다.' : '') + '</div></div>';
    return html;
  }
  /* ── MPL (물류 가능 부지) ─────────────────────────── */
  function sizeBand(p) {
    if (p >= 20000) return '2만평 이상';
    if (p >= 10000) return '1만~2만평';
    if (p >= 5000) return '5천~1만평';
    return '3천~5천평';
  }
  function viewMPL() { return viewLM(); }

  /* ── 지도 (카카오맵) ─────────────────────────────────
     레퍼런스 지도 화면과 같은 구성으로 맞춘 화면 (2026-12-11 재지시).
     좌: 검색·레이어·권역 + 물건 목록 / 가운데: 카카오맵(마커·클러스터) / 우: 물건 상세 패널.
     카카오 JS 키의 Web 플랫폼 도메인 제한으로 SDK가 막히면 도형(SVG) 지도로 대체하고
     화면 상단에 실패 사유를 그대로 표시합니다 — 조용히 넘어가지 않습니다. */
  /* 베스타스 3트랙 후보는 지도 기본값 off(2026-12-16) — 탭에서 한 건을 누르면 그 건과 매칭된 소개 물건만 표시합니다. */
  var MAP_LAYERS = { vestas: false, kb: true, props: true, sites: true, tr: true, dev: false, mpl: false };
  var VSEL = '';      /* 지도에 표시 중인 베스타스 후보 번호 */
  var VEX = null;     /* 레이어가 꺼져 있어도 함께 표시할 후보 키 ('vestas:no'·'props:id' …) */
  function mapExtraKey(t, x) { return t + ':' + (t === 'vestas' ? x.no : x.id); }
  function mapExtraOn(t, x) { return !!(VEX && VEX[mapExtraKey(t, x)]); }
  /* 일반 모드(M.isAdmin() === false — 멤버 세션·관리자 미리보기)에서는 베스타스 후보를 지도 화면에서
     아예 내보내지 않습니다 — 레이어·탭·전용 칩·범례·목록·검색·3D 전체 목록 모두(2026-12-23).
     관리자 모드에서는 지금과 같습니다. */
  function vestasAllowed() { return !!(M && M.isAdmin && M.isAdmin()); }
  /* 2026-12-25 지시 — KB자산운용 소개 물건(KB 물건)도 일반 모드(M.isAdmin() === false — 멤버 세션·관리자 미리보기)에서는
     지도 레이어·범례·목록·검색·상세까지 전부 숨깁니다(베스타스와 같은 방식). 관리자 모드에서는 그대로입니다. */
  function kbAllowed() { return !!(M && M.isAdmin && M.isAdmin()); }
  function kLayers() { return KLAYER.filter(function (L) { return (vestasAllowed() || L.k !== 'vestas') && (kbAllowed() || L.k !== 'kb'); }); }
  function vestasGeneralOff() {
    if (vestasAllowed()) return;
    if (MAP_LAYERS.vestas) MAP_LAYERS.vestas = false;
    if (F.vmode === 'vestas') F.vmode = '';
    if (VSEL) VSEL = '';
    if (VEX) VEX = null;
    if (F.vtarget) F.vtarget = false;
    if (SOLO.on && SOLO.key === 'vestas') { SOLO.on = false; SOLO.key = ''; SOLO.prev = null; }
  }
  function vestasUiOn() { return vestasAllowed() && (F.vmode === 'vestas' || !!MAP_LAYERS.vestas || !!VSEL); }
  function vestasMapReset() {
    var had = VSEL || VEX || MAP_LAYERS.vestas || F.vmode === 'vestas' || F.varea || (SOLO.on && SOLO.key === 'vestas');
    if (!had) return;
    VSEL = ''; VEX = null;
    if (SOLO.on && SOLO.key === 'vestas') {
      if (SOLO.prev) { for (var p in MAP_LAYERS) MAP_LAYERS[p] = !!SOLO.prev[p]; }
      SOLO.on = false; SOLO.key = ''; SOLO.prev = null;
    }
    MAP_LAYERS.vestas = false;
    F.vmode = ''; F.varea = false; F.vstage = 0; vApplyFilter();
    if (String(KMAP.selected || '').indexOf('vestas:') === 0) KMAP.selected = '';
  }
  /* KB 물건 일반 모드 끄기 — 레이어·솔로·선택을 비웁니다(2026-12-25). */
  function kbGeneralOff() {
    if (kbAllowed()) return;
    if (SOLO.on && SOLO.key === 'kb') { SOLO.on = false; SOLO.key = ''; SOLO.prev = null; }
    if (MAP_LAYERS.kb) MAP_LAYERS.kb = false;
    if (String(KMAP.selected || '').indexOf('kb:') === 0) KMAP.selected = '';
  }
  /* 솔로(이것만 보기) — 끄기 전 상태를 기억해 두었다가 되돌립니다. */
  var SOLO = { on: false, key: '', prev: null };
  function soloLayer(k) {
    if (k === 'vestas' && !vestasAllowed()) return;
    if (k === 'kb' && !kbAllowed()) return;
    if (SOLO.on && SOLO.key === k) {
      if (SOLO.prev) { for (var p in MAP_LAYERS) MAP_LAYERS[p] = !!SOLO.prev[p]; }
      SOLO.on = false; SOLO.key = ''; SOLO.prev = null;
    } else {
      SOLO.prev = {}; for (var a in MAP_LAYERS) SOLO.prev[a] = MAP_LAYERS[a];
      SOLO.on = true; SOLO.key = k;
      for (var b in MAP_LAYERS) MAP_LAYERS[b] = (b === k);
    }
    if (!MAP_LAYERS.vestas) { VSEL = ''; VEX = null; }
    F.mregion = '';
    kmapUpdate();
    setTimeout(function () { if (KMAP.ready && MAP_LAYERS[k]) kmapFit(); }, 30);
    toast(SOLO.on ? '다른 레이어를 끄고 이것만 봅니다.' : '레이어를 이전 상태로 되돌렸습니다.');
  }
  var MAP_W = 1000, MAP_H = 1180, MAP_KMAX = 10;
  var VIEW = {
    k: 1, tx: 0, ty: 0, svg: null, g: null, pins: [], labels: null,
    dotsAt: 0, scaleAt: 0, moved: false, suppress: false, anim: 0,
    ptrs: {}, pd: 0, pm: null, lx: 0, ly: 0, ox: 0, oy: 0
  };
  /* 레이어 정의 — 색은 기존 SVG 지도 범례와 같게 유지합니다. */
  var KLAYER = [
    { k: 'vestas', n: '베스타스 3트랙 후보', c: '#b08d3f' },
    { k: 'kb', n: 'KB 물건', c: '#10b981' },
    { k: 'props', n: '물류 물건', c: '#2f6fed' },
    { k: 'sites', n: '화주 사용센터', c: '#f97316' },
    { k: 'tr', n: 'TR 수요', c: '#0ea5e9' },
    { k: 'dev', n: '개발(인허가)', c: '#8b5cf6' },
    { k: 'mpl', n: '후보 부지', c: '#65a30d' }
  ];
  var KLAYER_OF = {};
  KLAYER.forEach(function (l) { KLAYER_OF[l.k] = l; });
  var KSEOUL = { lat: 37.5665, lng: 126.9780 };
  var KMAP = {
    map: null, clusterer: null, markers: [], index: {}, ready: false, loading: false,
    fail: '', el: null, selected: '', type: 'ROADMAP', cluster: true, items: [], limit: 300, state: 'idle'
  };
  /* 권역 이동 대상 — [서경도, 남위도, 동경도, 북위도] */
  var MAP_REGIONS = [
    { v: '', n: '전국' },
    { v: 'sud', n: '수도권', box: [126.30, 36.85, 127.95, 38.30] },
    { v: 'chung', n: '충청', box: [126.05, 35.95, 128.25, 37.25] },
    { v: 'honam', n: '호남', box: [125.85, 34.15, 127.85, 36.15] },
    { v: 'young', n: '영남', box: [127.40, 34.40, 129.65, 36.65] },
    { v: 'gang', n: '강원', box: [127.35, 36.95, 129.45, 38.65] },
    { v: 'jeju', n: '제주', box: [126.05, 33.05, 127.05, 33.75] }
  ];
  function project(lat, lng) {
    var LNG0 = 124.6, LNG1 = 131.9, LAT0 = 33.0, LAT1 = 38.7, W = 1000, H = 1180;
    var merc = function (la) { return Math.log(Math.tan(Math.PI / 4 + (la * Math.PI / 180) / 2)); };
    var y0 = merc(LAT1), y1 = merc(LAT0);
    return [((lng - LNG0) / (LNG1 - LNG0)) * W, ((merc(lat) - y0) / (y1 - y0)) * H];
  }

  /* ── 도형(SVG) 지도 — SDK 실패 시 폴백 ─────────────── */
  function clampT(k, tx, ty) {
    return [Math.min(0, Math.max(MAP_W - MAP_W * k, tx)), Math.min(0, Math.max(MAP_H - MAP_H * k, ty))];
  }
  function mapUserScale() {
    if (!VIEW.svg) return 0;
    var m = VIEW.svg.getScreenCTM();
    return m ? Math.abs(m.a) : 0;
  }
  function mapPaint() {
    var v = VIEW; if (!v.g) return;
    v.g.setAttribute('transform', 'translate(' + v.tx.toFixed(2) + ' ' + v.ty.toFixed(2) + ') scale(' + v.k.toFixed(4) + ')');
    var z = document.getElementById('mapz');
    if (z) z.textContent = Math.round(v.k * 100) + '%';
    var bi = document.querySelector('.mapbtn[data-mz="in"]');
    var bo = document.querySelector('.mapbtn[data-mz="out"]');
    var br = document.querySelector('.mapbtn[data-mz="reset"]');
    if (bi) bi.disabled = v.k >= MAP_KMAX - 0.001;
    if (bo) bo.disabled = v.k <= 1.001;
    if (br) br.disabled = v.k <= 1.001 && Math.abs(v.tx) < 0.5 && Math.abs(v.ty) < 0.5;
  }
  function mapPaintPins(force) {
    var v = VIEW; if (!v.svg || !v.pins.length) return;
    var a = mapUserScale(); if (!a) return;
    if (!force && Math.abs(v.k - v.dotsAt) < 0.004 && Math.abs(a - v.scaleAt) < 0.0015) return;
    v.dotsAt = v.k; v.scaleAt = a;
    var r = (5.4 / (v.k * a)).toFixed(3);
    for (var i = 0; i < v.pins.length; i++) v.pins[i].setAttribute('r', r);
    if (v.labels) v.labels.setAttribute('font-size', (12.5 / (v.k * a)).toFixed(2));
  }
  var mapRaf = 0;
  function mapPaintSoon() {
    if (mapRaf) return;
    var f = function () { mapRaf = 0; mapPaint(); mapPaintPins(false); };
    mapRaf = window.requestAnimationFrame ? window.requestAnimationFrame(f) : setTimeout(f, 16);
  }
  function mapStopAnim() {
    if (VIEW.anim) { try { cancelAnimationFrame(VIEW.anim); } catch (e) {} VIEW.anim = 0; }
  }
  function mapAnimateTo(k, tx, ty) {
    var v = VIEW; if (!v.svg) return;
    mapStopAnim();
    if (!window.requestAnimationFrame) { v.k = k; v.tx = tx; v.ty = ty; mapPaint(); mapPaintPins(true); return; }
    var k0 = v.k, x0 = v.tx, y0 = v.ty, t0 = Date.now(), dur = 230;
    var step = function () {
      var p = Math.min(1, (Date.now() - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      v.k = k0 + (k - k0) * e; v.tx = x0 + (tx - x0) * e; v.ty = y0 + (ty - y0) * e;
      mapPaint(); mapPaintPins(false);
      v.anim = p < 1 ? requestAnimationFrame(step) : 0;
    };
    v.anim = requestAnimationFrame(step);
  }
  function mapZoomAt(f, cx, cy) {
    var v = VIEW; if (!v.svg) return;
    var m = v.svg.getScreenCTM(); if (!m) return;
    var pt = v.svg.createSVGPoint(); pt.x = cx; pt.y = cy;
    var u = pt.matrixTransform(m.inverse());
    var k2 = Math.max(1, Math.min(MAP_KMAX, v.k * f));
    if (Math.abs(k2 - v.k) < 0.0005) return;
    var px = (u.x - v.tx) / v.k, py = (u.y - v.ty) / v.k;
    var t = clampT(k2, u.x - px * k2, u.y - py * k2);
    v.k = k2; v.tx = t[0]; v.ty = t[1];
    mapPaintSoon();
  }
  function mapZoomCenter(f) {
    var v = VIEW; if (!v.svg) return;
    var r = v.svg.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var m = v.svg.getScreenCTM(); if (!m) return;
    var pt = v.svg.createSVGPoint(); pt.x = cx; pt.y = cy;
    var u = pt.matrixTransform(m.inverse());
    var k2 = Math.max(1, Math.min(MAP_KMAX, v.k * f));
    if (Math.abs(k2 - v.k) < 0.0001) return;
    var px = (u.x - v.tx) / v.k, py = (u.y - v.ty) / v.k;
    var t = clampT(k2, u.x - px * k2, u.y - py * k2);
    mapAnimateTo(k2, t[0], t[1]);
  }
  function mapPanPx(dx, dy) {
    var v = VIEW, a = mapUserScale(); if (!a) return;
    v.tx += dx / (v.k * a); v.ty += dy / (v.k * a);
    var t = clampT(v.k, v.tx, v.ty); v.tx = t[0]; v.ty = t[1];
    mapPaintSoon();
  }
  function mapReset() {
    mapAnimateTo(1, 0, 0);
    var sel = $('#mapRegion'); if (sel) { sel.value = ''; F.mregion = ''; }
  }
  function mapFitBox(box) {
    var a = project(box[1], box[0]), b = project(box[3], box[2]);
    var x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
    var y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    var bw = Math.max(8, x1 - x0), bh = Math.max(8, y1 - y0);
    var k = Math.min(MAP_W / bw, MAP_H / bh) * 0.84;
    k = Math.max(1, Math.min(MAP_KMAX, k));
    var t = clampT(k, MAP_W / 2 - ((x0 + x1) / 2) * k, MAP_H / 2 - ((y0 + y1) / 2) * k);
    mapAnimateTo(k, t[0], t[1]);
  }
  function onMapWheel(e) {
    e.preventDefault();
    mapStopAnim();
    var d = e.deltaY;
    if (e.deltaMode === 1) d *= 16; else if (e.deltaMode === 2) d *= 400;
    var f = Math.exp(-d * 0.0016);
    f = Math.max(0.5, Math.min(2, f));
    mapZoomAt(f, e.clientX, e.clientY);
  }
  function onMapDown(e) {
    var v = VIEW, svg = v.svg;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    mapStopAnim();
    try { svg.setPointerCapture(e.pointerId); } catch (e0) { /* noop */ }
    v.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(v.ptrs);
    if (ids.length === 1) {
      v.moved = false; v.ox = e.clientX; v.oy = e.clientY; v.lx = e.clientX; v.ly = e.clientY;
      v.pd = 0; v.pm = null;
    } else if (ids.length === 2) {
      var p1 = v.ptrs[ids[0]], p2 = v.ptrs[ids[1]];
      v.pd = Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
      v.pm = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      v.moved = true;
    }
    var tip = $('#mtip'); if (tip) tip.classList.add('hide');
  }
  function onMapMove(e) {
    var v = VIEW; if (!v.ptrs[e.pointerId]) return;
    v.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(v.ptrs);
    if (ids.length >= 2) {
      var p1 = v.ptrs[ids[0]], p2 = v.ptrs[ids[1]];
      var d = Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
      var mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      if (v.pd > 0 && d > 0) mapZoomAt(d / v.pd, mid.x, mid.y);
      if (v.pm) mapPanPx(mid.x - v.pm.x, mid.y - v.pm.y);
      v.pd = d; v.pm = mid; v.moved = true;
    } else if (ids.length === 1) {
      if (!v.moved) {
        var jx = e.clientX - v.ox, jy = e.clientY - v.oy;
        if (Math.sqrt(jx * jx + jy * jy) < 5) return;
        v.moved = true;
        v.svg.classList.add('dragging');
        var tip = $('#mtip'); if (tip) tip.classList.add('hide');
      }
      var dx = e.clientX - v.lx, dy = e.clientY - v.ly;
      v.lx = e.clientX; v.ly = e.clientY;
      mapPanPx(dx, dy);
    }
  }
  function onMapUp(e) {
    var v = VIEW;
    if (!v.ptrs[e.pointerId]) return;
    delete v.ptrs[e.pointerId];
    var ids = Object.keys(v.ptrs);
    if (ids.length < 2) { v.pd = 0; v.pm = null; }
    if (ids.length === 1) { v.lx = v.ptrs[ids[0]].x; v.ly = v.ptrs[ids[0]].y; v.moved = true; }
    if (!ids.length) {
      if (v.svg) v.svg.classList.remove('dragging');
      if (v.moved) {
        v.suppress = true;
        setTimeout(function () { v.suppress = false; }, 420);
      } else {
        openPinAt(e.clientX, e.clientY);
      }
    }
  }
  function openPinAt(x, y) {
    var el = document.elementFromPoint(x, y);
    var c = el && el.closest ? el.closest('circle[data-map]') : null;
    if (!c) return false;
    if (VIEW.suppress) { VIEW.suppress = false; return true; }
    var q = c.getAttribute('data-map').split(':');
    openDrawer(q[0], q.slice(1).join(':'));
    VIEW.suppress = true;
    setTimeout(function () { VIEW.suppress = false; }, 420);
    return true;
  }
  function onMapKey(e) {
    var step = 70, used = true;
    if (e.key === 'ArrowLeft') mapPanPx(step, 0);
    else if (e.key === 'ArrowRight') mapPanPx(-step, 0);
    else if (e.key === 'ArrowUp') mapPanPx(0, step);
    else if (e.key === 'ArrowDown') mapPanPx(0, -step);
    else if (e.key === '+' || e.key === '=') mapZoomCenter(1.5);
    else if (e.key === '-' || e.key === '_') mapZoomCenter(1 / 1.5);
    else if (e.key === '0') mapReset();
    else used = false;
    if (used) e.preventDefault();
  }
  function initSVGMap(svg) {
    var v = VIEW;
    v.svg = svg;
    v.g = svg.querySelector('#mapView');
    v.labels = svg.querySelector('#mapLabels');
    v.pins = $$('circle.mappin', svg);
    v.ptrs = {}; v.pd = 0; v.pm = null; v.anim = 0;
    v.moved = false; v.suppress = false; v.dotsAt = 0; v.scaleAt = 0;
    var t = clampT(v.k, v.tx, v.ty); v.tx = t[0]; v.ty = t[1];
    mapPaint(); mapPaintPins(true);
    svg.addEventListener('wheel', onMapWheel, { passive: false });
    svg.addEventListener('pointerdown', onMapDown);
    svg.addEventListener('pointermove', onMapMove);
    svg.addEventListener('pointerup', onMapUp);
    svg.addEventListener('pointercancel', onMapUp);
    svg.addEventListener('keydown', onMapKey);
  }
  /* KB 물건은 '물류 물건'에서 빼서 따로 그립니다(같은 자리에 점이 두 개 찍히지 않게). */
  function isKBItem(x) { return !!(M.kbOwnerOf && M.kbOwnerOf(x)); }
  function mapPoints() {
    var pts = [];
    function on(k, x) { return !!MAP_LAYERS[k] || mapExtraOn(k, x); }
    M.all('vestas').forEach(function (x) { if (on('vestas', x) && x.lat && x.lng) pts.push({ t: 'vestas', c: vColor(x), x: x, big: vFull(x) }); });
    if (kbAllowed()) M.all('kb').forEach(function (x) { if ((on('kb', x) || mapExtraOn('props', x)) && x.lat && x.lng) pts.push({ t: 'kb', c: '#10b981', x: x }); });
    M.all('props').forEach(function (x) { if (on('props', x) && x.lat && x.lng && !isKBItem(x)) pts.push({ t: 'props', c: '#2f6fed', x: x }); });
    M.all('dev').forEach(function (x) { if (on('dev', x) && x.lat && x.lng) pts.push({ t: 'dev', c: '#8b5cf6', x: x }); });
    M.all('mpl').forEach(function (x) { if (on('mpl', x) && x.lat && x.lng) pts.push({ t: 'mpl', c: '#65a30d', x: x }); });
    M.all('tr').forEach(function (x) { if (on('tr', x) && x.lat && x.lng) pts.push({ t: 'tr', c: '#0ea5e9', x: x }); });
    M.all('sites').forEach(function (x) { if (on('sites', x) && x.lat && x.lng) pts.push({ t: 'sites', c: '#f97316', x: x }); });
    return pts;
  }
  function mapSVG(o) {
    o = o || {};
    var paths = (window.NBL_KOREA || []).map(function (d) { return '<path d="' + d + '" vector-effect="non-scaling-stroke"/>'; }).join('');
    var pts = mapPoints();
    var areaG = '<g id="vareaG" opacity="' + (F.varea ? 1 : 0) + '">' + ((VX.area && VX.area.cities) || []).map(function (cc) {
      var d = cc.ring.map(function (p, i) {
        var xy = project(p[0], p[1]);
        return (i ? 'L' : 'M') + xy[0].toFixed(1) + ' ' + xy[1].toFixed(1);
      }).join('');
      return '<path d="' + d + 'Z" fill="#b08d3f" fill-opacity=".12" stroke="#a16207" stroke-width="2" stroke-dasharray="7 5" vector-effect="non-scaling-stroke"/>';
    }).join('') + '</g>';
    var circles = pts.map(function (p) {
      var xy = project(p.x.lat, p.x.lng);
      var label = p.x.name || p.x.company || p.x.title || '';
      var r = p.big ? 11 : 9;
      return '<circle class="mappin" cx="' + xy[0].toFixed(1) + '" cy="' + xy[1].toFixed(1) + '" r="' + r + '" fill="' + p.c + '" fill-opacity=".85" stroke="' + (p.big ? '#b45309' : '#fff') + '" stroke-width="' + (p.big ? '2.4' : '1') + '" vector-effect="non-scaling-stroke"' +
        ' data-map="' + esc(p.t) + ':' + esc(p.x.id) + '" data-name="' + esc(label) + '" data-region="' + esc(p.x.region || '') + '"></circle>';
    }).join('');
    var labels = '<g id="mapLabels" fill="#6d8299" font-size="19" font-weight="700" text-anchor="middle" opacity=".55">' +
      (window.NBL_KOREA_LABELS || []).filter(function (l) { return ['서울', '인천', '세종'].indexOf(l.n) < 0; }).map(function (l) {
        var dy = l.n === '경기' ? -26 : 0;
        return '<text x="' + l.x + '" y="' + (l.y + dy) + '">' + esc(l.n) + '</text>';
      }).join('') + '</g>';
    var ctl = '<div class="mapctl" role="group" aria-label="지도 확대·축소·초기화">' +
      '<button type="button" class="mapbtn" data-mz="in" title="확대" aria-label="확대">＋</button>' +
      '<button type="button" class="mapbtn" data-mz="out" title="축소" aria-label="축소">−</button>' +
      '<button type="button" class="mapbtn" data-mz="reset" title="처음 위치로 (전국)" aria-label="초기화">⟲</button>' +
      '</div>' +
      '<div class="mapz" id="mapz" aria-live="off">100%</div>';
    return '<div class="mapbox kfall-svg">' +
      '<div class="mapstage">' +
      '<svg id="nblMap" viewBox="0 0 1000 1180" preserveAspectRatio="xMidYMid meet" tabindex="0" role="application"' +
      ' aria-label="전국 물류 물건·화주 센터·TR 수요·개발 인허가·후보 부지 지도(대체 지도). 휠이나 핀치로 확대·축소하고 끌어서 이동합니다.">' +
      '<rect x="-4000" y="-4000" width="9000" height="9000" fill="#dfeaf4"/>' +
      '<g id="mapView">' +
      '<g fill="#ffffff" stroke="#7791a8" stroke-width="1.7" stroke-linejoin="round">' + paths + '</g>' +
      areaG +
      '<g>' + circles + '</g>' +
      labels +
      '</g></svg>' + ctl +
      '</div></div>';
  }

  /* ── 카카오맵 ─────────────────────────────────────── */
  var KAKAO_SDK_ID = 'kakaoMapSdk';
  function kakaoKey() { return String((CFG && CFG.KAKAO_JS_KEY) || '').trim(); }

  function loadKakaoSDK(key) {
    return new Promise(function (resolve, reject) {
      if (window.kakao && window.kakao.maps && window.kakao.maps.Map) return resolve();
      var onReady = function () {
        try { window.kakao.maps.load(function () { resolve(); }); }
        catch (e) { reject(e); }
      };
      var ex = document.getElementById(KAKAO_SDK_ID);
      if (ex) { ex.addEventListener('load', onReady); return; }
      var s = document.createElement('script');
      s.id = KAKAO_SDK_ID;
      s.async = true;
      s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(key) + '&libraries=services,clusterer&autoload=false';
      s.onload = onReady;
      s.onerror = function () { reject(new Error('SDK_LOAD_FAIL')); };
      document.head.appendChild(s);
      setTimeout(function () {
        if (!(window.kakao && window.kakao.maps)) reject(new Error('SDK_TIMEOUT'));
      }, 9000);
    });
  }
  /* SDK가 막힌 이유를 그대로 읽습니다 — 카카오는 도메인 미등록이면 401 JSON을 돌려줍니다. */
  function kakaoFailureDetail(key) {
    return fetch('https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(key) + '&libraries=services,clusterer&autoload=false', { cache: 'no-store' })
      .then(function (r) { return r.text().then(function (t) { return { status: r.status, body: t }; }); })
      .then(function (o) {
        var msg = '';
        try { msg = (JSON.parse(o.body).message || ''); } catch (e) { msg = String(o.body || '').slice(0, 160); }
        return 'HTTP ' + o.status + (msg ? ' — ' + msg : '');
      })
      .catch(function (e) { return ''; });
  }

  function kmapCounts() {
    var c = {};
    kLayers().forEach(function (L) {
      var arr = (M.all(L.k) || []);
      if (L.k === 'sites' && F.ship) arr = arr.filter(function (x) { return compOf(x.co) === F.ship.company; });
      if (L.k === 'props') arr = arr.filter(function (x) { return !isExcluded(x) && !isKBItem(x); });
      if (L.k === 'kb') arr = arr.filter(function (x) { return !isExcluded(x); });
      if (L.k === 'mpl') arr = arr.filter(function (x) { return !isExcluded(x); });
      if (L.k === 'vestas') { c.vestas = VITEMS.length; return; }   /* 후보 수 = 목록과 같은 기준 */
      c[L.k] = arr.filter(function (x) { return x.lat != null && x.lng != null && isFinite(+x.lat) && isFinite(+x.lng); }).length;
    });
    return c;
  }
  /* 검색어·검색 대상 정규화 — 띄어쓰기·하이픈·괄호·가운뎃점 차이를 무시하고, 여러 단어는 모두 들어 있으면 맞춥니다.
     주소(address)·지번(jibun·zone_jibun)·도로명(road)은 DB의 기존 필드만 그대로 읽습니다. */
  function kmapNorm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[\s\u00a0·・,，.()\[\]{}_\/\\\-]+/g, '');
  }
  function kmapHay(x) {
    var z = (x.zone && typeof x.zone === 'object') ? (x.zone.zone || x.zone.name || '') : x.zone;
    /* 2026-12-20 — 내부 DB 전체 색인: 운용사·소유주·상태·메모·가격·허가 등 엔티티의 모든 필드 포함 */
    return kmapNorm([
      x.id, x.name, x.company, x.title, x.address, x.jibun, x.zone_jibun, x.road,
      x.region, x.sector, x.sub, x.no, x.temp, x.co, x.use, z, x.zone_jigu, x.zone_jimok,
      x.owner, x.amc, x.status, x.stage, x.notes, x.memo, x.price, x.rent, x.permit, x.grp,
      x.area, x.gfa, x.land, x.scale, x.size_py
    ].filter(Boolean).join(' '));
  }
  function kmapQMatch(hay, q, toks) {
    if (!q) return true;
    if (hay.indexOf(q) >= 0) return true;
    for (var i = 0; i < toks.length; i++) if (hay.indexOf(toks[i]) < 0) return false;
    return true;
  }
  function kmapItems() {
    var out = [];
    var qRaw = String(F.mq || '').trim();
    var q = kmapNorm(qRaw);
    var toks = qRaw.toLowerCase().split(/\s+/).map(kmapNorm).filter(Boolean);
    kLayers().forEach(function (L) {
      var layerOn = !!MAP_LAYERS[L.k];
      /* 베스타스는 현재 단계(핵심/1차/2차)의 후보(VITEMS)를 씁니다 — 기본 핵심 권역 14건. */
      var arr = (L.k === 'vestas' ? VITEMS : (M.all(L.k) || []));
      if (L.k === 'sites' && F.ship) arr = arr.filter(function (x) { return compOf(x.co) === F.ship.company; });
      if (L.k === 'props') arr = arr.filter(function (x) { return !isExcluded(x) && !isKBItem(x); });
      if (L.k === 'kb') arr = arr.filter(function (x) { return !isExcluded(x); });
      if (L.k === 'mpl') arr = arr.filter(function (x) { return !isExcluded(x); });
      arr.forEach(function (x) {
        if (L.k === 'vestas' && !VBY[String(x.id)]) return;
        /* 레이어가 꺼져 있어도 선택한 베스타스 건과 매칭된 소개 물건(VEX)은 지도에 표시합니다. */
        var extra = mapExtraOn(L.k, x) || (L.k === 'kb' && mapExtraOn('props', x));
        if (q) {
          /* 검색 중에는 꺼 둔 레이어(베스타스·개발·후보 부지 포함)에서도 검색어에 맞는 건만 지도에 올립니다. */
          if (!kmapQMatch(kmapHay(x), q, toks)) return;
        } else if (!layerOn && !extra) return;
        var xy = (x.lat != null && x.lng != null && isFinite(+x.lat) && isFinite(+x.lng));
        if (!xy && L.k !== 'vestas') return;
        var lat = +x.lat, lng = +x.lng;
        if (!isFinite(lat) || !isFinite(lng)) return;
        if (lat < 33 || lat > 38.9 || lng < 124.2 || lng > 132.2) return;
        out.push({ t: L.k, c: L.c, x: x });
      });
    });
    return out;
  }
  function kmapStatusColor(st) {
    var s = String(st || '');
    if (/완료|철회|종결/.test(s)) return '#6b7785';
    if (/매각/.test(s)) return '#dc2626';
    if (/임대/.test(s)) return '#0f766e';
    if (/공사|착공|개발|허가/.test(s)) return '#2f6fed';
    if (/입찰|공매|경매|마감/.test(s)) return '#b45309';
    if (/사용|운영|운용/.test(s)) return '#12a06b';
    return '#5b6a7a';
  }
  function kmapName(x) { var nm = x.name || x.title || x.company || x.id; return x.co != null ? siteDispName(nm) : nm; }
  var vv = function (x) { return x && x.no != null; };
  function kmapRowHTML(it) {
    var x = it.x, name = kmapName(x);
    if (it.t === 'vestas') {
      var sel0 = KMAP.selected === it.t + ':' + x.id;
      return '<button type="button" class="mrow vrow' + (sel0 ? ' sel' : '') + '" data-mrow="' + esc(it.t + ':' + x.id) + '">' +
        '<span class="bar" style="background:' + vColor(x) + '"></span>' +
        '<span class="rm"><span class="rn">' + esc(name) + '</span><span class="rs">' + esc([x.region, x.avail ? '임대 ' + x.avail : ''].filter(Boolean).join(' · ')) + '</span></span>' +
        '<span class="rr"><span class="pill" style="background:' + (vFull(x) ? '#b45309' : '#5b6a7a') + '">' + (vFull(x) ? '3만평' : esc(shortStatus(x) || '—')) + '</span>' +
        '<span class="rmeta">' + esc([x.temp, x.gfa || x.land].filter(Boolean).join(' · ')) + '</span></span></button>';
    }
    var sub = [x.region, x.address || x.scale || x.area].filter(Boolean).join(' · ');
    var status = x.status || x.sub || '';
    var meta = it.t === 'tr'
      ? [x.area, x.timeline].filter(Boolean).join(' · ')
      : [x.price || x.rent, x.updated].filter(Boolean).join(' · ');
    var sel = KMAP.selected === it.t + ':' + x.id;
    return '<button type="button" class="mrow' + (sel ? ' sel' : '') + '" data-mrow="' + esc(it.t + ':' + x.id) + '">' +
      '<span class="bar" style="background:' + it.c + '"></span>' +
      '<span class="rm"><span class="rn">' + esc(name) + '</span><span class="rs">' + esc(sub) + '</span></span>' +
      '<span class="rr"><span class="pill" style="background:' + kmapStatusColor(status) + '">' + esc(status || '—') + '</span>' +
      '<span class="rmeta">' + esc(meta || '') + '</span></span></button>';
  }
  function kmapRenderList() {
    var host = $('#mapList'); if (!host) return;
    var items = KMAP.items;
    var lim = Math.min(items.length, KMAP.limit);
    var html = items.slice(0, lim).map(kmapRowHTML).join('');
    if (!items.length) html = '<div class="mempty">조건에 맞는 물건이 없습니다.<br>검색어나 레이어를 조정해 보세요.</div>';
    if (items.length > lim) {
      html += '<div class="mmore">전체 <b>' + n(items.length) + '</b>건 중 ' + n(lim) + '건 표시 — ' +
        '<button type="button" class="mini" data-mmore="300">더 보기 +300건</button></div>';
    }
    host.innerHTML = html;
    var cnt = $('#mapCount'); if (cnt) cnt.textContent = n(items.length) + '건';
    var sub = $('#mapCountSub');
    if (sub) {
      var counts = kmapCounts(), total = 0, KL = kLayers();
      KL.forEach(function (L) { if (MAP_LAYERS[L.k]) total += counts[L.k]; });
      if (SOLO.on && KLAYER_OF[SOLO.key] && (vestasAllowed() || SOLO.key !== 'vestas') && (kbAllowed() || SOLO.key !== 'kb')) {
        sub.textContent = KLAYER_OF[SOLO.key].n + ' ' + n(counts[SOLO.key] || 0) + '건만 표시 (다른 레이어 ' + n(KL.reduce(function (a, L) { return a + (L.k === SOLO.key ? 0 : counts[L.k]); }, 0)) + '건 꺼짐)';
      } else {
        sub.textContent = items.length < total ? '전체 ' + n(total) + '건 중 ' + n(items.length) + '건' : '지도 표시 · 중첩은 숫자';
      }
    }
  }
  function kmapMarkerImage(color, count, sel) {
    var size = count > 1 ? 32 : 26, r = size / 2 - 2;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="' + color + '" stroke="' + (sel ? '#111827' : '#ffffff') + '" stroke-width="' + (sel ? 3.4 : 2.4) + '"/>' +
      (count > 1
        ? '<text x="' + (size / 2) + '" y="' + (size / 2 + 3.6) + '" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#ffffff">' + count + '</text>'
        : '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + (r * 0.36) + '" fill="#ffffff" opacity="0.95"/>') +
      '</svg>';
    return new kakao.maps.MarkerImage(
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
      new kakao.maps.Size(size, size),
      { offset: new kakao.maps.Point(size / 2, size / 2) }
    );
  }
  function kmapCoordKey(x) { return (+x.lat).toFixed(5) + ',' + (+x.lng).toFixed(5); }
  function kmapClearMarkers() {
    KMAP.markers.forEach(function (m) { try { m.setMap(null); } catch (e) {} });
    KMAP.markers = []; KMAP.index = {};
    if (KMAP.clusterer) { try { KMAP.clusterer.clear(); } catch (e) {} }
  }
  function vImage(list, sel) {
    var a = list[0], key = list.some(vFull);
    var col = vColor(a);
    var size = key ? 34 : 28, r = size / 2 - 2, h = size / 2;
    var cnt = list.length;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      (key ? '<circle cx="' + h + '" cy="' + h + '" r="' + (r + 2.6) + '" fill="none" stroke="#b45309" stroke-width="1.7" stroke-dasharray="3 2.6"/>' : '') +
      '<circle cx="' + h + '" cy="' + h + '" r="' + r + '" fill="' + col + '" stroke="' + (sel ? '#111827' : '#ffffff') + '" stroke-width="' + (sel ? 3.2 : 2.2) + '"/>' +
      (cnt > 1
        ? '<text x="' + h + '" y="' + (h + 3.4) + '" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#ffffff">' + cnt + '</text>'
        : '<circle cx="' + h + '" cy="' + h + '" r="' + (r * 0.34) + '" fill="#ffffff" opacity="0.95"/>') +
      '</svg>';
    return new kakao.maps.MarkerImage(
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
      new kakao.maps.Size(size, size),
      { offset: new kakao.maps.Point(size / 2, size / 2) }
    );
  }
  function kmapImageFor(g, sel) {
    var vg = g.filter(function (it) { return it.t === 'vestas'; });
    if (vg.length && window.kakao && kakao.maps.MarkerImage) return vImage(vg.map(function (it) { return it.x; }), sel);
    return kmapMarkerImage(g[0].c, g.length, sel);
  }
  function kmapRenderMarkers() {
    if (!KMAP.ready || !KMAP.map) return;
    kmapClearMarkers();
    var groups = {};
    KMAP.items.forEach(function (it) {
      var k = kmapCoordKey(it.x);
      (groups[k] = groups[k] || []).push(it);
    });
    var selId = KMAP.selected;
    var markers = [];
    Object.keys(groups).forEach(function (k) {
      var g = groups[k], a = g[0].x;
      var sel = g.some(function (it) { return it.t + ':' + it.x.id === selId; });
      var marker = new kakao.maps.Marker({
        position: new kakao.maps.LatLng(+a.lat, +a.lng),
        image: kmapImageFor(g, sel),
        title: kmapName(a) + (g.length > 1 ? ' 외 ' + (g.length - 1) + '건' : ''),
        zIndex: sel ? 10 : 1
      });
      marker.__items = g;
      kakao.maps.event.addListener(marker, 'click', function () {
        var target = g.filter(function (it) { return it.t + ':' + it.x.id === selId; })[0] || g[0];
        F.mapReturn = null;   /* 지도에서 직접 고른 뒤 닫으면 이전 탭으로 돌아가지 않습니다 */
        kmapSelect(target.t, target.x.id, { pan: true });
      });
      /* 등록 자산을 우클릭해도 같은 주소·지번·로드뷰 팝업 (2026-12-31) — 좌클릭 상세 열기는 그대로 */
      kakao.maps.event.addListener(marker, 'rightclick', function () {
        KMAP._rclickAt = Date.now();
        showMapPoint(+a.lat, +a.lng, { title: marker.getTitle ? marker.getTitle() : kmapName(a) });
      });
      g.forEach(function (it) { KMAP.index[it.t + ':' + it.x.id] = marker; });
      markers.push(marker);
    });
    KMAP.markers = markers;
    kmapAreaDraw();
    if (KMAP.cluster && KMAP.clusterer) {
      KMAP.clusterer.clear();
      /* KB 물건은 묶음(클러스터)에 섞이지 않게 따로 올립니다 — 전국 배율에서도 초록 점으로 보여야
         '물류 물건' 파란 점과 구분됩니다(따로 빼 달라는 요청). */
      var clustered = [], direct = [];
      markers.forEach(function (m) {
        var isKb = (m.__items || []).some(function (it) { return it.t === 'kb'; });
        /* 선택한 베스타스 건과 매칭 물건(VEX)도 묶음에 섞지 않고 따로 — 눌렀을 때 어느 배율에서도 핀이 보이게. */
        var isSelV = (m.__items || []).some(function (it) { return it.t === 'vestas' && VEX && VEX['vestas:' + it.x.no]; });
        (isKb || isSelV ? direct : clustered).push(m);
      });
      KMAP.clusterer.addMarkers(clustered);
      KMAP.clusterer.setMap(KMAP.map);
      direct.forEach(function (m) { try { m.setZIndex(6); m.setMap(KMAP.map); } catch (e) {} });
    } else {
      markers.forEach(function (m) { m.setMap(KMAP.map); });
    }
    var lg = $('#mapLegend');
    if (lg) lg.innerHTML = mapLegendHTML();
  }
  /* 범례 — SDK가 막혀 도형 지도로 떨어져도 레이어 색·건수는 항상 보이게 화면 렌더 단계에서도 채웁니다. */
  function mapLegendHTML() {
    var counts = kmapCounts();
    return kLayers().map(function (L) {
      return '<span class="lg-item"><i style="background:' + L.c + '"></i>' + L.n + ' <b>' + n(counts[L.k]) + '</b></span>';
    }).join('') +
      '<span class="lg-sep"></span><span class="lg-item"><b>숫자</b> = 같은 위치 중첩</span>' +
      '<span class="lg-item"><span class="lg-ring"></span><b>검은 테두리</b> = 선택</span>' +
      '<span class="lg-item lg-hint"><b>좌클릭</b> 자산 상세 · <b>우클릭</b> 주소·로드뷰</span>';
  }
  function kmapFieldRows(t, x) {
    var rows = [];
    function add(k, v) { if (v !== undefined && v !== null && String(v).trim() !== '') rows.push([k, String(v).trim()]); }
    if (t === 'tr') {
      add('접수번호', x.no); add('구분', x.deal); add('섹터', x.sector); add('고객사', x.company);
      add('희망 권역', x.region); add('면적', x.area); add('임대료·예산', [x.rent, x.price].filter(Boolean).join(' / '));
      add('입주 시기', x.timeline); add('상태', x.status); add('접수일', x.created);
    } else if (t === 'sites') {
      add('구분', x.sub); add('권역', x.region); add('규모', x.scale); add('상태', x.status); add('회사·업종', x.co);
    } else {
      add('구분', x.sub); add('권역', x.region); add('규모', x.scale);
      if (t === 'mpl') add('대지', x.size_py ? n(x.size_py) + '평' : '');
      /* 규모(scale)에 이미 '연면적'이 들어 있으면 같은 이름을 두 번 쓰지 않습니다. */
      if (t === 'dev' || !/연면적/.test(String(x.scale || ''))) add('연면적', x.gfa);
      if (t === 'dev') add('대지', x.land);
      add('가격', x.price);
      add('용도지역', x.zone); add('주용도', x.use); add('단계', x.stage); add('허가일', x.permit);
      add('운용사', x.amc);
    }
    add('주소', x.address);
    add('좌표', (x.lat != null && x.lng != null) ? (+x.lat).toFixed(5) + ', ' + (+x.lng).toFixed(5) : '좌표 미확정');
    if (M.isActivityType && M.isActivityType(t)) add('최근 갱신', x.updated);
    else add('기준일', x.updated || '기준일 미상');
    return rows;
  }
  function kmapKakaoUrl(x) {
    var nm = kmapName(x);
    if (x.lat != null && x.lng != null) return 'https://map.kakao.com/link/map/' + encodeURIComponent(nm) + ',' + x.lat + ',' + x.lng;
    if (x.address) return 'https://map.kakao.com/?q=' + encodeURIComponent(x.address);
    return '';
  }
  function kmapDetailHTML(it) {
    var x = it.x, t = it.t, L = KLAYER_OF[t] || { n: typeLabel(t), c: '#5b6a7a' };
    var name = kmapName(x);
    var sub = [L.n, x.region].filter(Boolean).join(' · ');
    var rows = kmapFieldRows(t, x);
    var badges = [];
    if (x.status) badges.push('<span class="mbadge" style="background:' + kmapStatusColor(x.status) + '">' + esc(x.status) + '</span>');
    if (x.sub && x.sub !== x.status) badges.push('<span class="mbadge type">' + esc(x.sub) + '</span>');
    if (t === 'tr' && x.deal) badges.push('<span class="mbadge type">' + esc(x.deal) + '</span>');
    if (admOn() && M.isStale && M.isStale(x)) badges.push('<span class="mbadge warn">' + M.activityGapDays(x) + '일 미갱신</span>');
    var note = x.notes || x.memo || x.expansion || '';
    var url = kmapKakaoUrl(x);
    var html = '';
    html += '<div class="mp-head"><span class="mp-dot" style="background:' + L.c + '"></span>' +
      '<div class="mp-tt"><h2>' + esc(name) + '</h2><div class="mp-sub">' + esc(sub) + '</div></div>' +
      '<button type="button" class="mp-x mp-exp" data-mexp="1" title="전체 화면으로 넓히기" aria-label="전체 화면으로 넓히기" aria-pressed="false"><span class="mp-exp-i">⤢</span></button>' +
      '<button type="button" class="mp-x" data-kclose aria-label="닫기">×</button></div>';
    html += '<div class="mp-scroll">';
    html += '<div class="mp-addr">' + esc(x.address || '주소 미기재') + '</div>';
    html += '<div class="mp-badges">' + badges.join('') + '</div>';
    html += '<div class="mp-actions">' +
      '<button type="button" class="mp-btn primary" data-kopen="' + esc(t + ':' + x.id) + '">📋 상세 열기</button>' +
      (hasCoord(x) ? '<button type="button" class="mp-btn" data-mroadview="' + esc(t + ':' + x.id) + '" title="이 위치의 카카오 로드뷰를 엽니다">📷 로드뷰</button>' : '') +
      (hasCoord(x) && ['props', 'dev', 'mpl', 'lease'].indexOf(t) >= 0 ? '<button type="button" class="mp-btn" data-3dopen="' + esc(t + ':' + x.id) + '" title="이 물건을 3D 입체 건물로 봅니다">🧊 3D로 보기</button>' : '') +
      (x.address ? '<button type="button" class="mp-btn" data-kcopy="' + esc(x.address) + '">📋 주소 복사</button>' : '') +
      '</div>';
    html += '<section class="mp-sec"><h4>기본 정보</h4><div class="mp-kv">';
    rows.forEach(function (r) {
      html += '<div class="mp-row"><span class="k">' + esc(r[0]) + '</span><span class="v">' + esc(r[1]) + '</span></div>';
    });
    html += '</div></section>';
    if (note) html += '<section class="mp-sec"><h4>비고 · 메모</h4><div class="mp-note">' + esc(note) + '</div></section>';
    html += '<section class="mp-sec"><div class="mp-id">ID ' + esc(x.id) + '</div></section>';
    html += '</div>';
    return html;
  }
  function kmapSelect(t, id, o) {
    o = o || {};
    clearMapGeoPin();   /* 등록 자산을 열면 우클릭 위치 팝업은 닫습니다 (2026-12-31) */
    var it = null;
    KMAP.items.forEach(function (a) { if (a.t === t && a.x.id === id) it = a; });
    if (!it) return;
    if (t === 'vestas') { vOpen(id, o); return; }
    if (t === 'sites') { siteOpenShipper(id, o); return; }
    if (VSEL || VEX) vClearSel();
    KMAP.selected = t + ':' + id;
    var panel = $('#mapDetail');
    if (panel) { panel.innerHTML = '<div class="mpcard">' + kmapDetailHTML(it) + '</div>'; panel.classList.add('on'); }
    var mvv = $('.mapview'); if (mvv && window.innerWidth > 1080) mvv.classList.add('vdetail');
    /* 모바일: 목록 사이드가 상세 패널을 가리지 않게 접습니다. */
    try {
      if (window.matchMedia && window.matchMedia('(max-width:1080px)').matches) {
        var sd = $('#mapSide'); if (sd) sd.classList.remove('open');
        var bd = $('#mapBackdrop'); if (bd) bd.classList.remove('on');
      }
    } catch (e) {}
    $$('#mapList .mrow').forEach(function (b) { b.classList.toggle('sel', b.getAttribute('data-mrow') === KMAP.selected); });
    var row = $('#mapList .mrow.sel'); if (row && row.scrollIntoView) { try { row.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    /* 선택 마커 테두리 갱신 */
    Object.keys(KMAP.index).forEach(function (k) {
      var m = KMAP.index[k]; if (!m || !m.__items) return;
      try {
        var g = m.__items, a = g[0].x;
        var sel = g.some(function (x) { return x.t + ':' + x.x.id === KMAP.selected; });
        m.setImage(kmapImageFor(g, sel));
        m.setZIndex(sel ? 10 : 1);
      } catch (e) {}
    });
    if (o.pan && it.x.lat != null) mapFocusSet(it.x, o.level || 7);
  }
  /* 검색 결과 한 건을 지도에서 선택·강조합니다 — 상세 카드는 열지 않습니다(목록 행·핀을 누르면 열립니다). */
  function kmapPick(t, id, level) {
    var it = null;
    KMAP.items.forEach(function (a) { if (a.t === t && String(a.x.id) === String(id)) it = a; });
    if (!it) return;
    var panel = $('#mapDetail');
    if (t === 'vestas') {
      var vi = VBY[String(id)];
      if (!vi) return;
      /* 검색으로 찾은 베스타스 건만 선택·강조합니다(레이어는 끈 상태 유지, 매칭 소개 물건은 행을 누를 때 펼쳐짐). */
      if (VSEL || VEX) { VSEL = ''; VEX = null; }
      KMAP.selected = 'vestas:' + vi.no;
      kmapRenderMarkers();
      kmapRenderList();
      kmapChipStates();
      if (panel) { panel.classList.remove('on'); panel.innerHTML = ''; }
      var mv0 = $('.mapview'); if (mv0) mv0.classList.remove('vdetail');
      if (vValid(vi)) mapFocusSet(vi, 7);
      return;
    }
    if (VSEL || VEX) vClearSel();
    KMAP.selected = t + ':' + id;
    Object.keys(KMAP.index).forEach(function (k) {
      var m = KMAP.index[k]; if (!m || !m.__items) return;
      try {
        var g = m.__items;
        var sel = g.some(function (x) { return x.t + ':' + x.x.id === KMAP.selected; });
        m.setImage(kmapImageFor(g, sel));
        m.setZIndex(sel ? 10 : 1);
      } catch (e) {}
    });
    $$('#mapList .mrow').forEach(function (b) { b.classList.toggle('sel', b.getAttribute('data-mrow') === KMAP.selected); });
    var row = $('#mapList .mrow.sel'); if (row && row.scrollIntoView) { try { row.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    if (panel) { panel.classList.remove('on'); panel.innerHTML = ''; }
    var mv = $('.mapview'); if (mv) mv.classList.remove('vdetail');
    mapFocusSet(it.x, level || 5);
  }
  /* ── 공용: 목록 → 지도 열기 ───────────────────────────────────────────
     개략 설계 · 개발·인허가 · 물류 물건 · 목록 전용 보기 · 물류 화주가 모두 이 함수를 씁니다.
     · 앱 안의 지도 탭(#map)으로 전환하고 그 건의 좌표로 중심·배율을 옮깁니다(외부 지도로 나가지 않음).
     · 좌표가 없으면 이동하지 않고 '좌표 미확인'만 표시하며 현재 화면에 머뭅니다.
     · 설명장을 닫으면 직전 화면(해시·목록 전용 보기·화주 필터)으로 돌아갑니다. */
  function hasCoord(x) {
    return !!(x && x.lat != null && x.lng != null && isFinite(+x.lat) && isFinite(+x.lng) && +x.lat > 33 && +x.lng > 124);
  }
  function mapOpen(t, id, o) {
    o = o || {};
    var x = findItem(t, id);
    if (!x) { toast('건을 찾지 못했습니다.'); return false; }
    if (!hasCoord(x)) {
      F.nocoord = t + ':' + id;
      toast('좌표 미확인 — 이 건은 지도로 이동하지 않습니다.');
      render(true);
      return false;
    }
    if (F.ship) { /* 다른 탭에서 특정 건을 열면 화주 필터는 풉니다 */
      if (SHPREV.on) { for (var pk in MAP_LAYERS) MAP_LAYERS[pk] = !!SHPREV.prev[pk]; SHPREV.on = false; SHPREV.prev = null; }
      F.ship = null;
    }
    F.mapReturn = { hash: (location.hash || '#home'), lmode: !!F.lmode };
    F.nocoord = '';
    F.mapOpen = { t: t, id: String(id), level: o.level || 7 };
    F.lmode = false; F.mq = '';
    /* 베스타스는 레이어 전체를 켜지 않습니다 — 누른 그 건만(vOpen) 지도에 올립니다. */
    if (t !== 'vestas' && (t !== 'sites' || !F.ship)) MAP_LAYERS[t] = true;
    if ((location.hash || '') === '#map') render(); else location.hash = '#map';
    return true;
  }
  var KFOCUS = null;
  function kmapLive() {
    return !!(KMAP.ready && KMAP.map && KMAP.el && KMAP.el.isConnected && document.body.contains(KMAP.el));
  }
  function mapFocusSet(x, level) {
    if (!hasCoord(x)) return;
    var lv = level || 7;
    /* 초기 전국 맞춤(kmapFit)이 나중에 덮어쓰므로, 값을 남겨 두고 준비 시점마다 다시 겁니다. */
    KFOCUS = { lat: +x.lat, lng: +x.lng, level: lv };
    if (kmapLive()) {
      try { KMAP.map.setLevel(lv); KMAP.map.setCenter(new kakao.maps.LatLng(+x.lat, +x.lng)); } catch (e) {}
    }
  }
  function mapFocusApply() {
    if (!KFOCUS || !kmapLive()) return;
    var f = KFOCUS;
    try { KMAP.map.setLevel(f.level); KMAP.map.setCenter(new kakao.maps.LatLng(f.lat, f.lng)); } catch (e) {}
  }
  function mapSelect(t, id, o) {
    o = o || {};
    if (t === 'vestas') { vOpen(id, o); return; }
    if (t === 'sites') { siteOpenShipper(id, o); return; }
    if (t === 'shipper') {
      var sh = M.all('shippers').filter(function (x) { return String(x.id) === String(id); })[0];
      if (!sh) return;
      KMAP.selected = '';
      var pn = $('#mapDetail');
      if (pn) { pn.innerHTML = shipperHTML(sh, ''); pn.classList.add('on'); }
      var mv2 = $('.mapview'); if (mv2 && window.innerWidth > 1080) mv2.classList.add('vdetail');
      shipperFit(sh);
      return;
    }
    kmapSelect(t, id, o);
  }
  function mapClose() {
    kmapCloseDetail();
    var r = F.mapReturn; F.mapReturn = null;
    if (!r) return;
    if (r.hash && r.hash !== '#map') { location.hash = r.hash; return; }
    if (r.lmode) { F.lmode = true; render(); }
  }

  /* ── 화주 → 그 화주가 쓰는 센터만 지도에 ────────────────────────────
     매칭은 sites.co 의 회사명 부분과 화주 company 를 그대로 비교합니다(추상·유사명 연결 금지). */
  function compOf(co) { return String(co || '').split(' / ')[0].trim(); }
  /* 사용센터 이름이 "회사 - 회사 …" 로 겹쳐 들어온 경우(예: 한국로지스풀 - 한국로지스풀 인천물류센터),
     화면에 보이는 이름만 회사명을 한 번만 남깁니다. 원본 데이터(s.name)는 그대로 둡니다. */
  function siteDispName(nm) {
    var s = String(nm || ''), m = s.match(/^(.+?)\s+-\s+(.+)$/);
    if (!m) return s;
    var a = m[1].trim(), b = m[2].trim();
    return b.indexOf(a) === 0 ? b : s;
  }
  function shipperOfSite(s) {
    if (!s) return null;
    var nm = compOf(s.co);
    if (!nm) return null;
    var list = M.all('shippers');
    for (var i = 0; i < list.length; i++) if (String(list[i].company || '').trim() === nm) return list[i];
    return null;
  }
  function shipperSites(sh) {
    if (!sh) return [];
    if (M.sitesOfShipper) return M.sitesOfShipper(sh);
    return M.all('sites').filter(function (s) { return compOf(s.co) === String(sh.company || '').trim(); });
  }
  var SHPREV = { on: false, prev: null };
  function shipOpen(shId) {
    var sh = M.all('shippers').filter(function (x) { return String(x.id) === String(shId); })[0];
    if (!sh) { toast('화주를 찾지 못했습니다.'); return false; }
    var centers = shipperSites(sh), withC = centers.filter(hasCoord);
    F.mapReturn = { hash: (location.hash || '#home'), lmode: !!F.lmode };
    if (VSEL || VEX) { VSEL = ''; VEX = null; }
    F.ship = { id: sh.id, company: sh.company, n: centers.length, nc: withC.length };
    if (!SHPREV.on) { SHPREV.prev = {}; for (var k in MAP_LAYERS) SHPREV.prev[k] = MAP_LAYERS[k]; SHPREV.on = true; }
    for (var k2 in MAP_LAYERS) MAP_LAYERS[k2] = (k2 === 'sites');
    SOLO.on = false; SOLO.key = ''; SOLO.prev = null;
    F.lmode = false; F.mq = '';
    F.mapOpen = withC.length ? { t: 'shipper', id: sh.id, level: 0 } : null;
    if ((location.hash || '') === '#map') render(); else location.hash = '#map';
    if (!centers.length) toast('표시할 센터 없음 — 이 화주와 연결된 사용센터가 데이터에 없습니다.');
    return true;
  }
  function shipClear(silent) {
    if (!F.ship) return;
    F.ship = null; F.mapReturn = null;
    if (SHPREV.on) { for (var p in MAP_LAYERS) MAP_LAYERS[p] = !!SHPREV.prev[p]; SHPREV.on = false; SHPREV.prev = null; }
    kmapCloseDetail();
    render(true);
    if (!silent) toast('화주 센터 필터를 해제하고 이전 레이어로 돌렸습니다.');
  }
  function shipperHTML(sh, focusId) {
    var centers = shipperSites(sh), withC = centers.filter(hasCoord);
    /* .mpanel 은 가운데 팝업(딤 배경 + .mpcard 흰 카드)이라 다른 상세(kmapDetailHTML·vSlideHTML)처럼
       .mpcard 로 감쌉니다 — 감싸지 않으면 조각들이 투명한 배경 위에 가로로 흩어집니다. */
    var h = '<div class="mpcard"><div class="vs-head"><span class="vs-no">화주</span>' +
      '<span class="vs-tag" style="background:#f97316">사용 센터 ' + n(centers.length) + '곳</span>' +
      '<span class="sp"></span><button type="button" class="mp-x" data-kclose aria-label="닫기">×</button></div>';
    h += '<h2 class="vs-t">' + esc(sh.company) + '</h2>';
    h += '<div class="vs-loc">' + esc(sh.industry || '업종 미확인') + (sh.role ? ' · ' + esc(sh.role) : '') + '</div>';
    h += '<div class="vs-loc mini">권역 ' + esc(sh.region || '미확인') + ' · 센터 ' + esc(sh.centers || '—') + '곳 · 기준 ' + esc(sh.updated || '미상') + '</div>';
    h += '<div class="mp-scroll">';
    h += '<section class="vsec"><h4>화주 정보</h4><div class="vkv">';
    function rw(k, v) { if (v) h += '<div class="vr2"><span>' + k + '</span><b>' + esc(v) + '</b></div>'; }
    rw('업종', sh.industry); rw('역할', sh.role); rw('권역', sh.region);
    rw('사용 센터', (sh.centers ? sh.centers + '곳' : '미확인')); rw('온도', sh.temp);
    rw('확장·부족 권역', sh.expansion);
    if (admOn()) rw('담당', sh.owner || '미지정');
    h += '</div></section>';
    /* 컨택 포인트(담당 부서·연락처·최근 접촉)는 운영 정보라 관리자 화면에만 보입니다 (2027-01-01). */
    if (admOn()) {
      h += '<section class="vsec"><h4>컨택 포인트 <span class="mini">공개된 회사 단위 정보만</span></h4><div class="vkv">';
      rw('담당 부서·직책', sh.contact_dept || '컨택 미확인');
      rw('업무 법위', sh.contact_scope || '');
      rw('회사 대표번호', sh.contact_phone || '컨택 미확인');
      rw('홈페이지', sh.contact_site || '');
      rw('최근 접촉', sh.contact_last || '컨택 미확인');
      if (sh.contact_note) h += '</div><p class="vnote">' + esc(sh.contact_note) + '</p></section>';
      else h += '</div><p class="vnote">개인 휴대폰·개인 메일은 수집하지 않습니다. 담당자가 확인되지 않은 화주는 <b>컨택 미확인</b>으로 둡니다.</p></section>';
    }
    h += '<section class="vsec"><h4>사용 센터 <span class="mini">' + n(centers.length) + '곳 · 좌표 확인 ' + n(withC.length) + '곳</span></h4>';
    if (!centers.length) {
      h += '<p class="vnote">표시할 센터 없음 — 이 화주와 연결된 사용센터가 데이터에 없습니다(회사명 불일치 포함). 추정으로 연결하지 않았습니다.</p>';
    } else {
      h += '<div class="shclist">';
      centers.forEach(function (s) {
        var ok = hasCoord(s);
        h += '<button type="button" class="shcrow' + (String(focusId) === String(s.id) ? ' on' : '') + '" data-scgo="' + esc(s.id) + '">' +
          '<span class="shcn">' + esc(siteDispName(s.name)) + '</span>' +
          '<span class="mini">' + esc([s.address, s.scale, s.status].filter(Boolean).join(' · ')) + (ok ? '' : ' · 좌표 미확인') + '</span></button>';
      });
      h += '</div>';
    }
    h += '</section></div>';
    h += '<div class="vs-foot"><span class="mini">' + esc(compOf((centers[0] || {}).co) || sh.company) + ' 센터만 표시 중</span><span class="sp"></span>' +
      '<button type="button" class="mp-btn" data-goshipclear="1">필터 해제</button></div></div>';
    return h;
  }
  function siteOpenShipper(siteId, o) {
    o = o || {};
    var s = findItem('sites', siteId);
    if (!s) return;
    var sh = shipperOfSite(s);
    if (!sh) {
      /* 화주 미매칭 센터는 기본 상세로 두고 사유를 봅니다. */
      KMAP.selected = 'sites:' + siteId;
      var p0 = $('#mapDetail');
      if (p0) { p0.innerHTML = '<div class="mpcard">' + kmapDetailHTML({ t: 'sites', x: s }) + '</div>'; p0.classList.add('on'); }
      return;
    }
    KMAP.selected = 'sites:' + siteId;
    var panel = $('#mapDetail');
    if (panel) { panel.innerHTML = shipperHTML(sh, siteId); panel.classList.add('on'); }
    var mv = $('.mapview'); if (mv && window.innerWidth > 1080) mv.classList.add('vdetail');
    if (o.pan && KMAP.ready && KMAP.map && hasCoord(s)) {
      try {
        KMAP.map.setLevel(o.level || 7);
        KMAP.map.setCenter(new kakao.maps.LatLng(+s.lat, +s.lng));
      } catch (e) {}
    }
  }
  function shipperFit(sh) {
    var pts = shipperSites(sh).filter(hasCoord);
    if (!pts.length || !KMAP.ready || !KMAP.map) return;
    try {
      var lats = pts.map(function (x) { return +x.lat; }), lngs = pts.map(function (x) { return +x.lng; });
      var mnla = Math.min.apply(null, lats), mxla = Math.max.apply(null, lats);
      var mnln = Math.min.apply(null, lngs), mxln = Math.max.apply(null, lngs);
      var box = [mnln, mnla, mxln, mxla];
      if (pts.length === 1 || (mxla - mnla < 0.01 && mxln - mnln < 0.01)) {
        KMAP.map.setLevel(7); KMAP.map.setCenter(new kakao.maps.LatLng((mnla + mxla) / 2, (mnln + mxln) / 2));
      } else kmapRegion(box, 0.12);
    } catch (e) {}
  }

  /* 화면을 다시 그리지 않고 사업수지/설명장만 갱신 — 매입가·목표 IRR 입력용 */
  function refreshCaseArea() {
    if (current === 'review') { render(true); return; }
    if (current !== 'map') return;
    var pn = $('#mapDetail'); if (!pn) return;
    if (F.ship) {
      var sh = M.all('shippers').filter(function (x) { return String(x.id) === String(F.ship.id); })[0];
      if (sh) pn.innerHTML = shipperHTML(sh, '');
      return;
    }
    var sel = KMAP.selected || '', p = sel.split(':'), id = p.slice(1).join(':');
    if (!sel) return;
    if (p[0] === 'vestas') { var vi = VBY[id]; if (vi) pn.innerHTML = vSlideHTML(vi); return; }
    var it = null; KMAP.items.forEach(function (a) { if (a.t + ':' + a.x.id === sel) it = a; });
    if (it) pn.innerHTML = '<div class="mpcard">' + kmapDetailHTML(it) + '</div>';
  }

  /* ── 지도 좌측 검색·필터 패널 접기 ────────────────────────────────
     상태는 localStorage 에 남겨 탭 이동·새로고침 뒤에도 유지하고, 모바일(390px)에서는 기본 접힘. */
  var MAPFOLD_KEY = 'nbl-map-fold';
  function mapFolded() {
    if (F.mapfold === null) {
      try {
        var v = localStorage.getItem(MAPFOLD_KEY);
        F.mapfold = (v === '1' || v === '0') ? (v === '1') : (window.innerWidth <= 640);
      } catch (e) { F.mapfold = (window.innerWidth <= 640); }
    }
    return !!F.mapfold;
  }
  function applyMapFold(keepScroll) {
    var mv = $('.mapview'), sd = $('#mapSide');
    if (!mv || !sd) return;
    var on = mapFolded();
    /* 접힌 상태 요약 — 지금 어떤 레이어·필터인지 한 줄로 남깁니다 */
    var bar = $('#mapFoldBar');
    if (on && !bar) {
      bar = document.createElement('div');
      bar.className = 'mfoldbar'; bar.id = 'mapFoldBar';
      var st = $('.mstage'); if (st) st.appendChild(bar);
    }
    if (bar) {
      if (!on) { bar.parentNode && bar.parentNode.removeChild(bar); }
      else {
        var nLayer = kLayers().filter(function (L) { return MAP_LAYERS[L.k]; }).length;
        bar.innerHTML = '<button type="button" class="mbtn" data-mapfold="1">☰ 검색·필터</button>' +
          '<span class="mini">레이어 ' + nLayer + '개 · 후보 ' + n((KMAP.items || []).length) + '건' +
          (SOLO.on && KLAYER_OF[SOLO.key] ? ' · ' + esc(KLAYER_OF[SOLO.key].n) + '만' : '') +
          (F.ship ? ' · ' + esc(F.ship.company) + ' 센터' : '') + '</span>';
      }
    }
    if (on) {
      var ml = $('#mapList'); if (ml) window.__mapListScroll = ml.scrollTop;
      mv.classList.add('mfold');
    } else {
      mv.classList.remove('mfold');
    }
    if (KMAP.ready && KMAP.map) { setTimeout(function () { try { KMAP.map.relayout(); } catch (e) {} }, 60); }
    if (!on && keepScroll !== false && window.__mapListScroll != null) {
      setTimeout(function () { var m2 = $('#mapList'); if (m2) m2.scrollTop = window.__mapListScroll; }, 60);
    }
  }
  function setMapFold(on) {
    F.mapfold = !!on;
    try { localStorage.setItem(MAPFOLD_KEY, on ? '1' : '0'); } catch (e) {}
    if (current === 'map') { applyMapFold(); return; }
    render(true);
  }

  function kmapCloseDetail() {
    KMAP.selected = '';
    var panel = $('#mapDetail'); if (panel) { panel.classList.remove('on'); panel.innerHTML = ''; }
    var mv = $('.mapview'); if (mv) mv.classList.remove('vdetail');
    $$('[data-vrow]').forEach(function (b) { b.classList.remove('sel'); });
    if (KMAP.index) vDim('');
    Object.keys(KMAP.index).forEach(function (k) {
      var m = KMAP.index[k]; if (!m || !m.__items) return;
      try { m.setImage(kmapImageFor(m.__items, false)); m.setZIndex(1); m.setOpacity(1); } catch (e) {}
    });
  }
  /* 선택한 베스타스 건·매칭 물건 표시를 거둡니다(다른 탭으로 나가거나 지도를 새로 열 때·다른 건을 고를 때). */
  function vClearSel() {
    if (!VSEL && !VEX) return;
    VSEL = ''; VEX = null;
    if (String(KMAP.selected || '').indexOf('vestas:') === 0) KMAP.selected = '';
    KMAP.items = kmapItems();
    kmapRenderMarkers();
    kmapRenderList();
    kmapChipStates();
    if (!KMAP.ready) {
      var fb = $('.kfall-body');
      if (fb) { fb.innerHTML = mapSVG({ mini: true }); var sv = $('#nblMap'); if (sv) initSVGMap(sv); }
    }
    var vs = $('#vSum'); if (vs) vs.innerHTML = vSumHTML();
  }
  /* 배율 계산 — setBounds는 결과 배율이 한 단계 더 멀게 잡히고 타일이 갱신되지 않는 경우가 있어,
     범위의 중심과 배율을 직접 계산해 setCenter/setLevel로 이동합니다.
     기준: level 12에서 뷰포트 폭 1256px ≈ 1,100km (실측). level 1단계 = 2배. */
  function kmapLevelFor(latSpan, lngSpan) {
    var el = KMAP.el || $('#nblKMap');
    /* 지도 컨테이너가 아직 배치되기 전(0px)이면 창 크기로 대신 계산해 첫 화면이 엉뚱하게 당겨지지 않게 합니다. */
    var w = el ? el.clientWidth : 0, h = el ? el.clientHeight : 0;
    var W = w > 200 ? w - 70 : Math.max(600, window.innerWidth - 430);
    var H = h > 200 ? h - 150 : Math.max(480, window.innerHeight - 280);
    var need = Math.max(latSpan / H, lngSpan / W);
    var lv = Math.ceil(12 + Math.log(need / 0.876) / Math.LN2);
    return Math.max(3, Math.min(13, lv));
  }
  function kmapMoveTo(lat, lng, level) {
    if (!KMAP.ready || !KMAP.map) return;
    try {
      KMAP.map.setCenter(new kakao.maps.LatLng(lat, lng));
      KMAP.map.setLevel(level);
    } catch (e) {}
  }
  function kmapFitTarget() {
    var pts = KMAP.items.filter(function (it) { return it.x.lat != null; });
    if (!pts.length) return { lat: KSEOUL.lat, lng: KSEOUL.lng, level: 8 };
    var mnla = 99, mxla = -99, mnln = 999, mxl = -999;
    pts.forEach(function (it) {
      var la = +it.x.lat, ln = +it.x.lng;
      if (la < mnla) mnla = la; if (la > mxla) mxla = la;
      if (ln < mnln) mnln = ln; if (ln > mxl) mxl = ln;
    });
    if (pts.length === 1) return { lat: mnla, lng: mnln, level: 5 };
    return {
      lat: (mnla + mxla) / 2, lng: (mnln + mxl) / 2,
      level: kmapLevelFor((mxla - mnla) * 111, (mxl - mnln) * 88)
    };
  }
  function kmapFit() {
    if (!KMAP.ready || !KMAP.map) return;
    var t = kmapFitTarget();
    kmapMoveTo(t.lat, t.lng, t.level);
  }
  function kmapRegion(box, pad) {
    if (!KMAP.ready || !KMAP.map) return;
    if (!box) { kmapFit(); return; }
    var p = pad || 0, dl = (box[2] - box[0]) * p, dt = (box[3] - box[1]) * p;
    var b0 = [box[0] - dl, box[1] - dt, box[2] + dl, box[3] + dt];
    var lat = (b0[1] + b0[3]) / 2, lng = (b0[0] + b0[2]) / 2;
    var lv = kmapLevelFor((b0[3] - b0[1]) * 111, (b0[2] - b0[0]) * 88);
    kmapMoveTo(lat, lng, lv);
    /* 배율 계산값과 실제 표시 범위가 어긋나는 경우(실측 오차)가 있어, 경계가 다 들어올 때까지
       한 단계씩 멀어집니다. 최대 3단계. */
    (function ensure(n) {
      setTimeout(function () {
        try {
          var b = KMAP.map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
          if (sw.getLat() <= b0[1] && sw.getLng() <= b0[0] && ne.getLat() >= b0[3] && ne.getLng() >= b0[2]) return;
          if (n <= 0) return;
          kmapMoveTo(lat, lng, lv + 1); lv += 1;
          ensure(n - 1);
        } catch (e) {}
      }, 260);
    })(3);
  }
  function kmapSetType(t, remember) {
    if (t !== 'HYBRID') t = 'ROADMAP';
    KMAP.type = t;
    $$('#mapTypeSeg button').forEach(function (b) {
      var on = b.getAttribute('data-mtype') === t;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    if (KMAP.ready && KMAP.map) {
      try { KMAP.map.setMapTypeId(t === 'HYBRID' ? kakao.maps.MapTypeId.HYBRID : kakao.maps.MapTypeId.ROADMAP); }
      catch (e) { KMAP.type = 'ROADMAP'; }
    }
    if (remember) { try { localStorage.setItem('nbl-map-type', KMAP.type); } catch (e) {} }
  }
  function kmapSetCluster(on) {
    KMAP.cluster = !!on;
    var b = $('[data-mact="cluster"]');
    if (b) { b.classList.toggle('on', KMAP.cluster); b.setAttribute('aria-pressed', String(KMAP.cluster)); }
    if (!KMAP.ready) return;
    /* 켜고 끌 때도 KB 물건은 따로 올리는 규칙을 그대로 따르도록 렌더를 다시 돌립니다. */
    kmapRenderMarkers();
  }
  function kmapFail(reason, detail) {
    KMAP.fail = String(reason || 'SDK_LOAD_FAIL');
    KMAP.state = 'fail';
    var ld = $('#mapLoading'); if (ld) ld.classList.add('hide');
    var kb = $('#nblKMap'); if (kb) kb.classList.add('hide');
    var tl = document.querySelector('.mtools'); if (tl) tl.classList.add('hide');
    var fb = $('#kmapFall'); if (fb) fb.classList.remove('hide');
    var bar = $('#kfallBar');
    if (bar) {
      bar.innerHTML = '<b>카카오맵을 불러오지 못했습니다 — 도형 지도로 표시합니다.</b>' +
        '<span>사유: ' + esc(KMAP.fail) + (detail ? ' · 카카오 응답 ' + esc(detail) : '') + '</span>' +
        '<span class="kfall-fix">카카오 개발자 콘솔 → 내 애플리케이션 → [플랫폼] → Web 플랫폼에 <code>' + esc(location.origin) + '</code> 등록 후 새로고침하면 바로 동작합니다. (미등록 도메인은 카카오가 401 domain mismatched로 막습니다)</span>';
    }
    var svg = $('#nblMap'); if (svg) initSVGMap(svg);
  }
  function kmapInit(el) {
    if (!el) return;
    if (KMAP.state === 'fail') { var s0 = $('#nblMap'); if (s0) initSVGMap(s0); return; }
    if (KMAP.ready && KMAP.el === el) { kmapSize(); return; }
    /* 탭을 오가면 지도 DOM이 새로 만들어집니다 — 이전 요소에 붙은 지도 객체를 쓰지 않도록 비웁니다. */
    if (KMAP.el && KMAP.el !== el) { KMAP.ready = false; KMAP.map = null; KMAP.markers = []; KMAP.index = {}; KMAP.state = 'idle'; KMAP.loading = false; }
    KMAP.el = el;
    kmapSize();
    if (!KMAP.items.length) { KMAP.items = kmapItems(); kmapRenderList(); kmapChipStates(); }
    var key = kakaoKey();
    if (!key) { kmapFail('KAKAO_JS_KEY 없음'); return; }
    if (KMAP.loading) return;
    KMAP.loading = true;
    KMAP.state = 'loading';
    var ld = $('#mapLoading'); if (ld) ld.classList.remove('hide');
    loadKakaoSDK(key).then(function () {
      KMAP.loading = false;
      try { kmapStart(el); }
      catch (e) { kmapFail('지도 초기화 실패: ' + ((e && e.message) || e)); }
    }).catch(function (e) {
      KMAP.loading = false;
      var base = (e && e.message) || String(e || 'SDK_LOAD_FAIL');
      kakaoFailureDetail(key).then(function (detail) {
        var why = base === 'SDK_LOAD_FAIL' ? '카카오 SDK 로드 거부(도메인 미등록 가능성)' : (base === 'SDK_TIMEOUT' ? '카카오 SDK 응답 시간 초과' : base);
        kmapFail(why, detail);
      });
    });
  }
  function kmapStart(el) {
    var ld = $('#mapLoading'); if (ld) ld.classList.add('hide');
    var fb = $('#kmapFall'); if (fb) fb.classList.add('hide');
    var wasRv = !!KMAP.rvOn;
    KMAP.rvOn = false;
    KMAP.ready = true; KMAP.state = 'ready'; KMAP.fail = '';
    KMAP.items = kmapItems();
    KMAP.map = new kakao.maps.Map(el, {
      center: new kakao.maps.LatLng(KSEOUL.lat, KSEOUL.lng),
      level: 8,
      zoomControl: false,
      mapTypeControl: false
    });
    KMAP.clusterer = new kakao.maps.MarkerClusterer({
      map: KMAP.cluster ? KMAP.map : null,
      markers: [],
      averageCenter: true,
      minLevel: 6,
      gridSize: 60,
      disableClickZoom: false
    });
    /* 지도 종류 — 기본(일반)은 생성 시 이미 ROADMAP이므로 setMapTypeId를 부르지 않습니다.
       생성 직후 setMapTypeId를 호출하면 타일 레이어가 재설정되며 지도가 빈 배경으로 남는 현상이 있어(실측),
       위성만 살짝 뒤에 적용합니다. */
    var savedType = 'ROADMAP';
    try { savedType = localStorage.getItem('nbl-map-type') === 'HYBRID' ? 'HYBRID' : 'ROADMAP'; } catch (e) {}
    KMAP.type = savedType;
    $$('#mapTypeSeg button').forEach(function (b) {
      var on = b.getAttribute('data-mtype') === savedType;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    if (savedType === 'HYBRID') setTimeout(function () { kmapSetType('HYBRID', false); }, 500);
    kmapRenderMarkers();
    kmapRenderList();
    /* 만들 때 이미 전국이 보이는 위치·배율로 생성합니다. 생성 뒤에 setBounds/setLevel로 옮기면
       타일 레이어 좌표가 어긋나 지도가 빈 배경으로 남는 현상이 있어(실측) 초기 이동을 하지 않습니다. */
    setTimeout(function () { try { KMAP.map && KMAP.map.relayout(); } catch (e) {} }, 300);
    /* 생성 후 타일 레이어가 자리 잡은 뒤에 전국으로 이동합니다(너무 이르면 타일 좌표가 어긋남). */
    setTimeout(function () { if (KMAP.ready) kmapFit(); }, 600);
    /* 목록에서 지도로 넘어온 경우 — 초기 전국 맞춤 뒤에 그 건으로 이동합니다. */
    /* 전국 맞춤(600ms)이 끝난 뒤 다시 걸어 줍니다 — 마지막에 한 번 더 적용하고 대기값을 비웁니다. */
    [400, 900, 1600].forEach(function (ms) {
      setTimeout(function () {
        if (!kmapLive()) return;
        mapFocusApply();
        if (F.ship) { var sh0 = M.all('shippers').filter(function (x) { return String(x.id) === String(F.ship.id); })[0]; if (sh0) shipperFit(sh0); }
        if (ms === 1600) KFOCUS = null;
      }, ms);
    });
    /* 컨테이너 크기가 늦게 잡히는 경우(모바일·탭 전환) 한 번 더 배치합니다. */
    [600, 1200].forEach(function (ms) { setTimeout(function () { try { KMAP.map && KMAP.map.relayout(); } catch (e) {} }, ms); });
    /* ── 좌클릭 / 우클릭 분리 (2026-12-31) ──────────────────────────────
       · 좌클릭: 등록된 자산(마커)만 상세가 열립니다 — 마커 클릭 리스너가 처리합니다.
         빈 지도를 좌클릭하면 아무것도 열지 않습니다(열려 있던 상세·위치 팝업만 닫음).
       · 우클릭(contextmenu): 등록 여부와 관계없이 그 지점의 주소·지번 팝업 + 카카오맵·로드뷰 링크. */
    el.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    /* 위치 팝업(.mpin-card) 안의 버튼을 누를 때는 지도 클릭으로 취급하지 않습니다. */
    el.addEventListener('pointerdown', function (ev) {
      KMAP._inPopup = !!(ev.target && ev.target.closest && ev.target.closest('.mpin-card'));
    }, true);
    kakao.maps.event.addListener(KMAP.map, 'click', function () {
      if (KMAP._inPopup) { KMAP._inPopup = false; return; }
      if (KMAP.selected) mapClose(); else if (VSEL || VEX) vClearSel(); else if (F.ship) { /* 화주 필터 유지 */ }
      clearMapGeoPin();
    });
    kakao.maps.event.addListener(KMAP.map, 'rightclick', function (e) {
      if (!e || !e.latLng) return;
      /* 마커 우클릭이 먼저 처리되면 그 좌표로 이미 띄웠으므로 건너뜁니다. */
      if (Date.now() - (KMAP._rclickAt || 0) < 400) return;
      showMapPoint(e.latLng.getLat(), e.latLng.getLng());
    });
    /* 지도가 다시 만들어져도 로드뷰 도로(파란 선) 오버레이를 이어 켭니다 (2026-12-20) */
    if (wasRv) setTimeout(function () { applyRoadviewOverlay(true); }, 80);
  }
  /* ────────────────────────── 🌐 지도 우클릭 위치 안내 · 전체 지번/건물명 검색 · 로드뷰 (2026-12-20, 2026-12-31 우클릭으로 이동) ──────────────────────────
     · 지도 우클릭 → 그 좌표의 지번·도로명·건물명(카카오 역지오코딩) + 파란 핀 + 정보 팝업([📷 로드뷰], [카카오맵 ↗])
     · 좌클릭은 등록된 자산(마커)만 상세를 엽니다 — 빈 지도 좌클릭은 아무것도 열지 않습니다.
     · 검색창(#mapQ): 내부 DB 검색(kmapItems)과 함께 카카오 주소(지번·도로명)·장소/건물·사업지 키워드 검색을 병행
       → "지도에서 찾은 위치" 후보 → 누르면 지도 이동 + 핀 + 정보 팝업
     · 로드뷰: 지도 내 [📷 로드뷰] 버튼(로드뷰 도로 ROADVIEW 오버레이 + 카카오 로드뷰 패널) · 팝업 [📷 로드뷰] ·
       물건 상세 카드 [📷 로드뷰] 모두 window.NBL_ROADVIEW 하나로 엽니다. */
  var MGEO = { results: [], q: '', seq: 0, timer: 0, geocoder: null, places: null, pin: null, popup: null, pinData: null };
  var NBRV = { open: false, rv: null, client: null, token: 0, timer: 0, onClose: null };
  function mgeoNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); }
  function hasKakaoGeo() {
    try { return !!(window.kakao && kakao.maps && kakao.maps.services && typeof kakao.maps.services.Geocoder === 'function'); } catch (e) { return false; }
  }
  function mgeoFields(r) {
    var a = (r && r.address) || null;
    var ra = (r && (r.road_address || r.roadAddress)) || null;
    return {
      jibun: (a && a.address_name) || (r && r.address_name) || '',
      road: (ra && ra.address_name) || '',
      building: (ra && ra.building_name) || (r && r.place_name) || ''
    };
  }
  function mgeoMerge(places, addrs) {
    var seen = {}, out = [];
    function add(x) {
      var k = mgeoNorm(x.title) + '|' + x.lat.toFixed(4) + ',' + x.lng.toFixed(4);
      if (seen[k]) return;
      if (x.kind === 'addr' && x.building && seen['b|' + mgeoNorm(x.building)]) return;
      seen[k] = 1;
      if (x.kind === 'place' && x.building) seen['b|' + mgeoNorm(x.building)] = 1;
      out.push(x);
    }
    addrs.forEach(add);
    places.forEach(add);
    return out;
  }
  function mgeoSearchAll(q, cb) {
    q = String(q == null ? '' : q).trim();
    if (!q || !hasKakaoGeo()) { cb([]); return; }
    if (!MGEO.geocoder) { try { MGEO.geocoder = new kakao.maps.services.Geocoder(); } catch (e0) { /* noop */ } }
    if (!MGEO.places) { try { MGEO.places = new kakao.maps.services.Places(); } catch (e1) { /* noop */ } }
    var outAddr = [], outPlace = [], done = 0, fired = false;
    function finish() { if (fired) return; fired = true; cb(mgeoMerge(outPlace, outAddr).slice(0, 8)); }
    function tick() { done++; if (done >= 2) finish(); }
    try {
      if (MGEO.geocoder) {
        MGEO.geocoder.addressSearch(q, function (res, st) {
          if (st === kakao.maps.services.Status.OK && res && res.length) {
            outAddr = res.slice(0, 5).map(function (r) {
              var f = mgeoFields(r);
              return { kind: 'addr', title: r.address_name || f.jibun, sub: [f.road, f.building].filter(Boolean).join(' · '), lat: Number(r.y), lng: Number(r.x), addr: f.jibun || r.address_name || '', road: f.road, building: f.building };
            }).filter(function (x) { return isFinite(x.lat) && isFinite(x.lng); });
          }
          tick();
        });
      } else tick();
      if (MGEO.places) {
        MGEO.places.keywordSearch(q, function (res, st) {
          if (st === kakao.maps.services.Status.OK && res && res.length) {
            outPlace = res.slice(0, 8).map(function (r) {
              var cat = String(r.category_name || '').split(' > ').pop();
              return { kind: 'place', title: r.place_name || r.address_name, sub: [cat, r.road_address_name || r.address_name].filter(Boolean).join(' · '), lat: Number(r.y), lng: Number(r.x), addr: r.address_name || '', road: r.road_address_name || '', building: r.place_name || '' };
            }).filter(function (x) { return isFinite(x.lat) && isFinite(x.lng); });
          }
          tick();
        });
      } else tick();
      setTimeout(function () { if (!fired) finish(); }, 8000);
    } catch (e) { finish(); }
  }
  function renderMapGeoResults() {
    var box = $('#mapGeoResults');
    if (!box) return;
    var q = MGEO.q, list = MGEO.results || [];
    if (!q || !list.length) { box.innerHTML = ''; box.classList.add('hide'); return; }
    box.innerHTML = '<div class="mgeo-h"><b>🌐 지도에서 찾은 위치</b><span>' + n(list.length) + '곳<button type="button" class="mgeo-x" data-mgeox aria-label="닫기">×</button></span></div>' +
      list.map(function (x, i) {
        return '<button type="button" class="mgeo-item" data-mgeo="' + i + '" role="option">' +
          '<span class="mgeo-kind ' + x.kind + '">' + (x.kind === 'addr' ? '지번·도로명' : '건물·장소') + '</span>' +
          '<span class="mgeo-txt"><b>' + esc(x.title) + '</b><em>' + esc(x.sub || '') + '</em></span>' +
          '<span class="mgeo-arrow" aria-hidden="true">→</span></button>';
      }).join('') +
      '<div class="mgeo-foot">카카오맵 주소·장소 검색 · 선택하면 지도로 이동합니다</div>';
    box.classList.remove('hide');
  }
  function clearMapGeoResults() {
    MGEO.seq++;
    MGEO.results = []; MGEO.q = '';
    var box = $('#mapGeoResults');
    if (box) { box.innerHTML = ''; box.classList.add('hide'); }
  }
  function runMapGeoSearch(q, onDone) {
    q = String(q == null ? '' : q).trim();
    if (q.length < 2 || !hasKakaoGeo()) { clearMapGeoResults(); if (onDone) onDone([]); return; }
    var my = ++MGEO.seq;
    MGEO.q = q;
    mgeoSearchAll(q, function (list) {
      if (my !== MGEO.seq) return;
      MGEO.results = list;
      renderMapGeoResults();
      if (onDone) onDone(list);
    });
  }
  function mgeoPinImage() {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="40" viewBox="0 0 30 40">' +
      '<path d="M15 1C7.3 1 1 7.3 1 15c0 10.2 14 24 14 24s14-13.8 14-24C29 7.3 22.7 1 15 1z" fill="#2563eb" stroke="#ffffff" stroke-width="2"/>' +
      '<circle cx="15" cy="15" r="5.2" fill="#ffffff"/></svg>';
    return new kakao.maps.MarkerImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), new kakao.maps.Size(30, 40), { offset: new kakao.maps.Point(15, 40) });
  }
  function mgeoPopupHtml(p) {
    var rows = [];
    if (p.addr) rows.push('<div class="mpin-row"><span>지번</span><b>' + esc(p.addr) + '</b></div>');
    if (p.road) rows.push('<div class="mpin-row"><span>도로명</span><b>' + esc(p.road) + '</b></div>');
    if (p.building) rows.push('<div class="mpin-row"><span>건물명</span><b>' + esc(p.building) + '</b></div>');
    if (!rows.length) rows.push('<div class="mpin-row"><span>주소</span><b>' + esc(p.loading ? '주소를 확인하는 중…' : '주소를 확인할 수 없습니다') + '</b></div>');
    rows.push('<div class="mpin-row"><span>좌표</span><b>' + Number(p.lat).toFixed(5) + ', ' + Number(p.lng).toFixed(5) + '</b></div>');
    return '<div class="mpin-card" role="dialog" aria-label="지도 위치 정보">' +
      '<div class="mpin-head"><b>📍 ' + esc(p.title || p.building || p.addr || '지도 위치') + '</b><button type="button" class="mpin-x" data-mpin-close aria-label="위치 정보 닫기">×</button></div>' +
      '<div class="mpin-rows">' + rows.join('') + '</div>' +
      '<div class="mpin-acts">' +
      '<button type="button" class="mpin-btn rv" data-mpin-rv' + (p.loading ? ' disabled' : '') + '>📷 로드뷰</button>' +
      '<a class="mpin-btn" href="https://map.kakao.com/link/map/' + encodeURIComponent(p.title || p.addr || '위치') + ',' + p.lat + ',' + p.lng + '" target="_blank" rel="noopener noreferrer">카카오맵 ↗</a>' +
      '</div></div>';
  }
  function clearMapGeoPin() {
    try { if (MGEO.pin) MGEO.pin.setMap(null); } catch (e0) { /* noop */ }
    try { if (MGEO.popup) MGEO.popup.setMap(null); } catch (e1) { /* noop */ }
    MGEO.pin = null; MGEO.popup = null; MGEO.pinData = null;
  }
  function paintMapGeoPin(p) {
    if (!kmapLive()) return;
    clearMapGeoPin();
    var pos = new kakao.maps.LatLng(p.lat, p.lng);
    try {
      /* 파란 핀은 clickable:false + pointer-events:none — 그 아래 등록 자산 마커를 좌클릭으로 열 수 있게 통과시킵니다. */
      MGEO.pin = new kakao.maps.Marker({ position: pos, image: mgeoPinImage(), title: p.title || p.addr || '지도 위치', zIndex: 30, clickable: false });
      MGEO.pin.setMap(KMAP.map);
      var pim = KMAP.el ? KMAP.el.querySelectorAll('img') : [];
      for (var pi = 0; pi < pim.length; pi++) {
        if (pim[pi].src && pim[pi].src.indexOf('%232563eb') >= 0) pim[pi].style.pointerEvents = 'none';
      }
    } catch (e0) { /* noop */ }
    try {
      MGEO.popup = new kakao.maps.CustomOverlay({ position: pos, content: mgeoPopupHtml(p), xAnchor: 0.5, yAnchor: 1.55, zIndex: 31, clickable: true });
      MGEO.popup.setMap(KMAP.map);
      /* 지도 위쪽에 너무 가까운 지점이면 팝업이 헤더 밑으로 잘리므로 핀 아래쪽에 다시 띄웁니다. */
      var card = document.querySelector('.mpin-card');
      var er = KMAP.el ? KMAP.el.getBoundingClientRect() : null;
      if (card && er && card.getBoundingClientRect().top < er.top + 6) {
        try { MGEO.popup.setMap(null); } catch (e2) { /* noop */ }
        MGEO.popup = new kakao.maps.CustomOverlay({ position: pos, content: mgeoPopupHtml(p), xAnchor: 0.5, yAnchor: -0.28, zIndex: 31, clickable: true });
        MGEO.popup.setMap(KMAP.map);
      }
    } catch (e1) { /* noop */ }
    MGEO.pinData = { lat: p.lat, lng: p.lng, title: p.title || '', addr: p.addr || '', road: p.road || '', building: p.building || '' };
    if (NBRV.open) {
      try { nblRoadviewOpen({ lat: p.lat, lng: p.lng, name: p.title || p.addr || '' }); } catch (e2) { /* noop */ }
    }
  }
  function showMapPoint(lat, lng, opts) {
    opts = opts || {};
    var p = { lat: Number(lat), lng: Number(lng), title: opts.title || opts.building || opts.addr || '', addr: opts.addr || '', road: opts.road || '', building: opts.building || '', loading: !opts.addr && !opts.road };
    if (!isFinite(p.lat) || !isFinite(p.lng)) return;
    paintMapGeoPin(p);
    if (p.loading && hasKakaoGeo()) {
      try {
        if (!MGEO.geocoder) MGEO.geocoder = new kakao.maps.services.Geocoder();
        MGEO.geocoder.coord2Address(p.lng, p.lat, function (result, status) {
          if (!MGEO.pinData || Math.abs(MGEO.pinData.lat - p.lat) > 1e-7 || Math.abs(MGEO.pinData.lng - p.lng) > 1e-7) return;
          var f = (status === kakao.maps.services.Status.OK && result && result[0]) ? mgeoFields(result[0]) : { jibun: '', road: '', building: '' };
          paintMapGeoPin({ lat: p.lat, lng: p.lng, title: p.title || f.building || f.jibun || '', addr: f.jibun, road: f.road, building: f.building, loading: false });
        });
      } catch (e0) { /* noop */ }
    }
  }
  function applyMapGeoPoint(p) {
    if (!p || !isFinite(p.lat) || !isFinite(p.lng)) return;
    if (KMAP.selected) kmapCloseDetail();
    if (kmapLive()) {
      try {
        KFOCUS = { lat: p.lat, lng: p.lng, level: 5 };
        KMAP.map.setLevel(5);
        KMAP.map.setCenter(new kakao.maps.LatLng(p.lat, p.lng));
      } catch (e0) { /* noop */ }
    } else {
      KFOCUS = { lat: p.lat, lng: p.lng, level: 5 };
    }
    try {
      if (window.matchMedia && window.matchMedia('(max-width:1080px)').matches) {
        var sd = $('#mapSide'); if (sd) sd.classList.remove('open');
        var bd = $('#mapBackdrop'); if (bd) bd.classList.remove('on');
      }
    } catch (e1) { /* noop */ }
    showMapPoint(p.lat, p.lng, { title: p.title, addr: p.addr, road: p.road, building: p.building });
    clearMapGeoResults();
  }
  /* ── 로드뷰 패널 + 로드뷰 도로(파란 선) 오버레이 ── */
  function applyRoadviewOverlay(on) {
    if (!kmapLive()) { KMAP.rvOn = false; return false; }
    try {
      var id = (window.kakao && kakao.maps.MapTypeId) ? kakao.maps.MapTypeId.ROADVIEW : null;
      if (!id) return false;
      if (on) { if (!KMAP.rvOn) { KMAP.map.addOverlayMapTypeId(id); } KMAP.rvOn = true; }
      else { if (KMAP.rvOn) { try { KMAP.map.removeOverlayMapTypeId(id); } catch (e0) { /* noop */ } } KMAP.rvOn = false; }
      $$('.mbtn.rv-btn').forEach(function (b) { b.classList.toggle('on', !!KMAP.rvOn); b.setAttribute('aria-pressed', String(!!KMAP.rvOn)); });
      return true;
    } catch (e) { return false; }
  }
  function rvEnsureModal() {
    var el = document.getElementById('nrvModal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'nrvModal';
    el.className = 'nrv-overlay hide';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '카카오 로드뷰');
    el.innerHTML = '<div class="nrv-shell">' +
      '<div class="nrv-head"><div class="nrv-title"><span>📷</span><b>로드뷰</b><span class="nrv-sub" id="nrvSub"></span></div>' +
      '<button type="button" class="nrv-x" id="nrvClose" aria-label="로드뷰 닫기" title="닫기">×</button></div>' +
      '<div class="nrv-body"><div id="nrvView" class="nrv-view"></div><div id="nrvMsg" class="nrv-msg hide" role="alert"></div></div>' +
      '<div class="nrv-foot"><span>카카오 로드뷰 · 파노라마는 촬영 시점의 모습입니다.</span><span id="nrvCoord" class="nrv-coord"></span></div>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el) nblRoadviewClose(); });
    $('#nrvClose', el).addEventListener('click', nblRoadviewClose);
    window.addEventListener('keydown', function (e) {
      if (!NBRV.open || e.key !== 'Escape') return;
      try { e.stopPropagation(); e.preventDefault(); } catch (e2) { /* noop */ }
      nblRoadviewClose();
    }, true);
    return el;
  }
  function nrvMsgShow(text) { var m = $('#nrvMsg'); if (!m) return; m.textContent = text; m.classList.remove('hide'); }
  function nrvMsgHide() { var m = $('#nrvMsg'); if (m) { m.classList.add('hide'); m.textContent = ''; } }
  function nrvRelayout() {
    if (!NBRV.rv) return;
    var run = function () { try { NBRV.rv.relayout(); } catch (e) { /* noop */ } };
    run(); if (window.requestAnimationFrame) window.requestAnimationFrame(run);
    setTimeout(run, 150); setTimeout(run, 450);
  }
  function nrvApplyPano(panoId, pos) {
    try {
      NBRV.rv.setPanoId(panoId, pos);
      try { NBRV.rv.setViewpoint({ pan: 0, tilt: 0, zoom: 0 }); } catch (e0) { /* noop */ }
      nrvMsgHide(); nrvRelayout();
    } catch (e) { nrvMsgShow('로드뷰를 표시하지 못했습니다.'); toast('로드뷰를 표시하지 못했습니다.'); }
  }
  function nblRoadviewOpen(opts) {
    opts = opts || {};
    var lat = Number(opts.lat), lng = Number(opts.lng);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) < 0.01 || Math.abs(lng) < 0.01) { toast('좌표가 없어 로드뷰를 열 수 없습니다.'); return false; }
    try {
      if (!(window.kakao && kakao.maps && typeof kakao.maps.Roadview === 'function' && typeof kakao.maps.RoadviewClient === 'function')) {
        toast('카카오 로드뷰를 불러오지 못했습니다 — 잠시 후 다시 시도해 주세요.'); return false;
      }
    } catch (e0) { toast('카카오 로드뷰를 불러오지 못했습니다.'); return false; }
    var el = rvEnsureModal();
    var view = $('#nrvView', el);
    $('#nrvSub', el).textContent = opts.name ? String(opts.name) : '';
    $('#nrvCoord', el).textContent = lat.toFixed(5) + ', ' + lng.toFixed(5);
    el.classList.remove('hide');
    document.body.classList.add('nrv-open');
    NBRV.open = true; nrvMsgHide();
    try {
      if (!NBRV.rv) NBRV.rv = new kakao.maps.Roadview(view);
      if (!NBRV.client) NBRV.client = new kakao.maps.RoadviewClient();
    } catch (e1) {
      NBRV.open = false; el.classList.add('hide'); document.body.classList.remove('nrv-open');
      toast('로드뷰를 초기화하지 못했습니다 — 잠시 후 다시 시도해 주세요.'); return false;
    }
    nrvRelayout();
    var pos = new kakao.maps.LatLng(lat, lng);
    var my = ++NBRV.token;
    nrvMsgShow('로드뷰를 찾는 중…');
    clearTimeout(NBRV.timer);
    NBRV.timer = setTimeout(function () { if (my === NBRV.token && NBRV.open) nrvMsgShow('로드뷰 응답이 없습니다 — 잠시 후 다시 시도해 주세요.'); }, 9000);
    try {
      NBRV.client.getNearestPanoId(pos, 60, function (pid) {
        if (my !== NBRV.token || !NBRV.open) return;
        if (pid !== null && pid !== undefined) { clearTimeout(NBRV.timer); nrvApplyPano(pid, pos); return; }
        NBRV.client.getNearestPanoId(pos, 300, function (pid2) {
          if (my !== NBRV.token || !NBRV.open) return;
          if (pid2 !== null && pid2 !== undefined) { clearTimeout(NBRV.timer); nrvApplyPano(pid2, pos); return; }
          NBRV.client.getNearestPanoId(pos, 1000, function (pid3) {
            if (my !== NBRV.token || !NBRV.open) return;
            clearTimeout(NBRV.timer);
            if (pid3 !== null && pid3 !== undefined) { nrvApplyPano(pid3, pos); return; }
            nrvMsgShow('주변에 카카오 로드뷰 촬영 지점이 없습니다');
            toast('주변에 카카오 로드뷰 촬영 지점이 없습니다');
          });
        });
      });
    } catch (e2) { clearTimeout(NBRV.timer); nrvMsgShow('로드뷰를 불러오지 못했습니다.'); toast('로드뷰를 불러오지 못했습니다.'); }
    return true;
  }
  function nblRoadviewClose() {
    if (!NBRV.open) return;
    NBRV.open = false; NBRV.token++;
    clearTimeout(NBRV.timer);
    var el = document.getElementById('nrvModal');
    if (el) el.classList.add('hide');
    document.body.classList.remove('nrv-open');
    if (typeof NBRV.onClose === 'function') { try { NBRV.onClose(); } catch (e) { /* noop */ } }
  }
  window.NBL_ROADVIEW = {
    open: nblRoadviewOpen, close: nblRoadviewClose, isOpen: function () { return !!NBRV.open; },
    setOnClose: function (fn) { NBRV.onClose = (typeof fn === 'function') ? fn : null; }
  };
  NBRV.onClose = function () { applyRoadviewOverlay(false); };
  function currentRoadviewPoint() {
    if (MGEO.pinData) return { lat: MGEO.pinData.lat, lng: MGEO.pinData.lng, name: MGEO.pinData.title || MGEO.pinData.addr || '' };
    if (KMAP.selected) {
      var sel = null;
      KMAP.items.forEach(function (a) { if (a.t + ':' + a.x.id === KMAP.selected) sel = a; });
      if (sel && hasCoord(sel.x)) return { lat: +sel.x.lat, lng: +sel.x.lng, name: kmapName(sel.x) };
    }
    try { var c = KMAP.map.getCenter(); return { lat: c.getLat(), lng: c.getLng(), name: '지도 중심' }; } catch (e) { return null; }
  }
  function toggleMapRoadview() {
    if (!kmapLive()) { toast('카카오 지도를 불러온 뒤에 쓸 수 있습니다.'); return; }
    if (NBRV.open) { nblRoadviewClose(); return; }
    var p = currentRoadviewPoint();
    if (!p) { toast('로드뷰를 열 위치를 확인하지 못했습니다.'); return; }
    applyRoadviewOverlay(true);
    nblRoadviewOpen(p);
  }
  function kmapSize() {
    var w = $('.mapview'); if (!w) return;
    var top = w.getBoundingClientRect().top + (window.scrollY || 0);
    var h = Math.max(460, window.innerHeight - top);
    w.style.height = h + 'px';
    var kb = $('#nblKMap');
    if (kb) { kb.style.height = (h - 0) + 'px'; }
    if (KMAP.ready && KMAP.map) { try { KMAP.map.relayout(); } catch (e) {} }
  }
  function kmapTypeChips() {
    return '<div class="mseg" id="mapTypeSeg" role="group" aria-label="지도 종류 전환">' +
      '<button type="button" data-mtype="ROADMAP" class="' + (KMAP.type === 'ROADMAP' ? 'on' : '') + '" aria-pressed="' + (KMAP.type === 'ROADMAP') + '">일반</button>' +
      '<button type="button" data-mtype="HYBRID" class="' + (KMAP.type === 'HYBRID' ? 'on' : '') + '" aria-pressed="' + (KMAP.type === 'HYBRID') + '">🛰️ 위성</button>' +
      '</div>';
  }
  function layerChip(k, label) {
    var L = KLAYER_OF[k] || { n: label, c: '#2f6fed' };
    var on = MAP_LAYERS[k];
    var c = kmapCounts()[k] || 0;
    return '<span class="mchipwrap">' +
      '<button type="button" class="mchip' + (on ? ' on' : '') + (SOLO.on && SOLO.key === k ? ' solo' : '') + '" data-layer="' + k + '" aria-pressed="' + on + '">' +
      '<span class="dot" style="background:' + (on ? L.c : '#b9c3cf') + '"></span>' +
      '<span class="nm">' + (label || L.n) + '</span><span class="cnt"' + (SOLO.on && SOLO.key !== k ? ' style="opacity:.45"' : '') + '>' + n(c) + '</span></button>' +
      '<button type="button" class="msolo' + (SOLO.on && SOLO.key === k ? ' on' : '') + '" data-mlayersolo="' + k + '" title="' + (label || L.n) + '만 보기(다른 레이어 끔)" aria-label="' + (label || L.n) + '만 보기">⊙</button></span>';
  }
  /* ── 시장·동향 · 개략 설계 데이터 ─────────────────── */
  var MK = window.NBL_MARKET || { meta: {}, regions: [], latest: { rows: [] }, prev: null, reference: null, cap_assets: [] };
  var ARTS = window.NBL_ARTICLES || { meta: {}, items: [] };
  var BRF = window.NBL_BRIEFINGS || { meta: {}, items: [] };
  var ADV = window.NBL_ADVISORS || { meta: {}, deals: [] };
  var ART_INIT = 20, ART_STEP = 30;   /* 오늘 아티클 — 첫 20건, 더 보기 +30건 (사내 표준과 같은 규칙) */
  /* ── 아티클 테마 묶음 (2026-12-25 개편) — 태그 분포 기준 5개 핵심 테마.
     모든 물류 기사는 주 테마 1곳에만 귀속합니다(합계 = 전체 아티클 수). 위에 있는 테마가 우선입니다. ── */
  var ART_THEMES = [
    { k: 'deal', n: '매각·매입', sub: '투자·거래', tags: ['매각·매입', '매각', '매입', '공시'] },
    { k: 'dev', n: '개발·인허가', sub: '공급·전환', tags: ['개발·인허가', '개발·착공', '인허가', '물류센터 전환'] },
    { k: 'lease', n: '임대차·공실', sub: '임대료·공실률', tags: ['임대차', '임대료', '공실률', '책임임차'] },
    { k: 'invest', n: '운용·투자', sub: '리츠·펀드·자금', tags: ['운용·투자', '리츠', 'PF', '출자', '엑시트', '포트폴리오'] },
    { k: 'market', n: '시장동향·정책', sub: '전망·브리핑·규제', tags: ['시장동향', '전망', '동향', '정책·규제'] }
  ];
  function artThemeDef(k) { for (var i = 0; i < ART_THEMES.length; i++) if (ART_THEMES[i].k === k) return ART_THEMES[i]; return null; }
  function artTags(a) {
    var t = a && a.tags;
    if (Array.isArray(t)) return t.map(function (x) { return String(x).trim(); }).filter(Boolean);
    return String(t || a.tags_text || '').replace(/[\[\]'\"]/g, ' ').split(/[,\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function artThemeOf(a) {
    var tags = artTags(a);
    for (var i = 0; i < ART_THEMES.length; i++) {
      for (var j = 0; j < tags.length; j++) if (ART_THEMES[i].tags.indexOf(tags[j]) >= 0) return ART_THEMES[i].k;
    }
    /* 태그가 모르는 값만 있으면 제목 키워드로 (지어내지 않고 기본 테마로 모읍니다) */
    var ti = String((a && a.title) || '');
    if (/매각|매입|인수|엑시트|우협|입찰|클로징|처분/.test(ti)) return 'deal';
    if (/개발|인허가|착공|준공|허가|부지|전환/.test(ti)) return 'dev';
    if (/임대|공실|임차/.test(ti)) return 'lease';
    if (/리츠|펀드|투자|운용|자금|대출|PF/.test(ti)) return 'invest';
    return 'market';
  }
  function artSorted() {
    /* 최신 발행일 먼저 — 같은 날짜면 수집시각 늦은 것, 그다음은 원래 순서(새 기사가 앞).
       본문 확보 여부(body_state)는 정렬에 쓰지 않습니다. 목록·홈 아티클 모두 이 순서입니다. */
    return (ARTS.items || []).map(function (a, i) { return { a: a, i: i }; }).sort(function (x, y) {
      var a = x.a, b = y.a;
      var A = String(a.published_at || a.date || ''), B = String(b.published_at || b.date || '');
      if (A !== B) return A < B ? 1 : -1;
      var C = String(a.collected_at || ''), D = String(b.collected_at || '');
      if (C !== D) return C < D ? 1 : -1;
      return x.i - y.i;
    }).map(function (r) { return r.a; });
  }
  function artShownCount(total) { return Math.min(Math.max(+F.artShown || ART_INIT, ART_INIT), total); }
  function artBodyParas(a) {
    var b = String(a.body || '').trim();
    if (!b) return [];
    return b.split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  /* 아티클 목록 관련 링크 (2027-01-02) — 목록 행에서도 연결된 물건·주체를 바로 보이고 누를 수 있게 합니다.
     .art-item 은 <button> 이라 그 안에 버튼(칩)을 넣을 수 없어, 행을 .art-row 로 감싸고 칩은 버튼 아래 줄에 둡니다.
     칩을 누르면 data-relgo 위임이 먼저 받아 모달 없이 해당 물건·화주·자문사 행·주체 검색으로 이동합니다. */
  function artRelBadgeHTML(R) {
    var np = R.props.length, nc = R.parties.length, h = '🔗';
    if (np) h += ' 물건 ' + n(np);
    if (nc) h += (np ? ' · ' : ' ') + '주체 ' + n(nc);
    return '<span class="ai-rel-b" title="연결된 물건·관련 주체 — 누르면 NBL 안에서 열립니다">' + h + '</span>';
  }
  function artListRelHTML(R) {
    if (!R) return '';
    var picks = [];
    R.props.slice(0, 2).forEach(function (e) { picks.push({ e: e, g: '물건' }); });
    /* 대표 주체 칩은 화주(고객)를 먼저 — 나머지는 '+N' 없이 배지의 주체 수로 안내 */
    var ord = R.parties.slice().sort(function (x, y) { return (x.t === 'ship' ? 0 : 1) - (y.t === 'ship' ? 0 : 1); });
    ord.slice(0, 2).forEach(function (e) { picks.push({ e: e, g: '주체' }); });
    return '<div class="ai-rel">' + artRelBadgeHTML(R) + '<span class="relchips">' +
      picks.map(function (p) { return relChipHTML(p.e, p.g, { max: 22, noMap: true }); }).join('') +
      '</span></div>';
  }
  function artItemHTML(a, idx) {
    var ps = artBodyParas(a), pub = String(a.source || a.publisher || '').trim();
    var th = artThemeDef(artThemeOf(a));
    var R = artRelated(a);
    return '<div class="art-row">' +
      '<button type="button" class="art-item" data-art="' + idx + '" title="' + esc(a.title || '') + '">' +
      '<span class="ai-meta"><span class="ai-date">' + esc(a.date || a.published_at || '') + '</span>' +
      (pub ? '<span class="ai-pub">' + esc(pub) + '</span>' : '') +
      (th ? '<span class="ai-theme">' + esc(th.n) + '</span>' : '') + '</span>' +
      '<span class="ai-title">' + esc(a.title || '(제목 없음)') +
      (ps.length ? '<span class="ai-body" title="발췌 ' + ps.length + '문단">본문 ' + ps.length + '문단</span>' : '') + '</span>' +
      ((a.updates || []).length ? '<span class="ai-body" title="갱신 주석 ' + (a.updates || []).length + '건">갱신 ' + (a.updates || []).length + '</span>' : '') +
      (String(a.summary || '').trim() ? '<span class="ai-sum">' + esc(String(a.summary).slice(0, 120)) + '</span>' : '') +
      '</button>' + artListRelHTML(R) + '</div>';
  }
  function artListHTML(list) {
    var total = list.length, shown = artShownCount(total), rest = total - shown;
    var h = '<div class="artlist" id="artList">' + list.slice(0, shown).map(function (r) { return artItemHTML(r.a, r.i); }).join('') + '</div>';
    h += '<div class="artfoot"><span class="mini">' + n(total) + '건 · 최신순' + (rest > 0 ? ' · ' + n(shown) + '건 표시' : '') + '</span>';
    if (rest > 0) h += '<button type="button" class="mini-btn" data-artmore="1">더 보기 (+' + n(Math.min(ART_STEP, rest)) + '건)</button>';
    return h + '</div>';
  }
  /* ── 물류 브리핑 — 구조화된 리서치 브리핑 양식(제목·날짜·요약·태그 배지·읽기)
     · 데이터: data/nbl_briefings.js (window.NBL_BRIEFINGS.items[])
       { id, date, kind('daily'|'theme'), theme, title, summary, body(HTML), tags[], author,
         source, source_links[{label,url}], source_urls[] }
     · 목록은 날짜 내림차순, 같은 날짜면 daily → theme 순.
     · 본문은 허용 태그만 남기는 안전 정제(brfSafeHTML) 뒤 .read-body 안에 렌더합니다. */
  function brfSorted() {
    return (BRF.items || []).map(function (b, i) { return { b: b, i: i }; }).sort(function (x, y) {
      var A = String(x.b.date || ''), B = String(y.b.date || '');
      if (A !== B) return A < B ? 1 : -1;
      var kd = (x.b.kind === 'daily' ? 0 : 1) - (y.b.kind === 'daily' ? 0 : 1);
      if (kd) return kd;
      return x.i - y.i;
    }).map(function (r) { return r.b; });
  }
  function brfTags(b) {
    var t = b && b.tags;
    if (Array.isArray(t)) return t.map(function (x) { return String(x).trim(); }).filter(Boolean);
    return String(t || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function brfThemeLabel(b) { var T = artThemeDef(b && b.theme); return T ? T.n : ''; }
  function brfItemHTML(b, idx) {
    var th = brfThemeLabel(b), isDaily = b.kind === 'daily';
    var tags = brfTags(b).filter(function (t) { return t !== '데일리브리핑' && t !== '테마브리핑'; }).slice(0, 4);
    return '<button type="button" class="art-item brf-item" data-brf="' + idx + '" title="' + esc(b.title || '') + '">' +
      '<span class="ai-meta"><span class="ai-date">' + esc(b.date || '') + '</span>' +
      '<span class="brf-kind ' + (isDaily ? 'daily' : 'theme') + '">' + (isDaily ? '데일리' : '테마') + '</span>' +
      (th ? '<span class="ai-theme">' + esc(th) + '</span>' : '') +
      '<span class="ai-pub">' + esc(b.author || '물류 리서치') + '</span></span>' +
      '<span class="ai-title">' + esc(b.title || '(제목 없음)') + '</span>' +
      (String(b.summary || '').trim() ? '<span class="ai-sum">' + esc(String(b.summary)) + '</span>' : '') +
      (tags.length ? '<span class="brf-tags">' + tags.map(function (t) { return '<span class="brf-tag">#' + esc(t) + '</span>'; }).join('') + '</span>' : '') +
      '<span class="brf-open">브리핑 읽기 →</span>' +
      '</button>';
  }
  function brfListHTML(list, opt) {
    opt = opt || {};
    var total = list.length, shown = opt.limit ? Math.min(opt.limit, total) : total, rest = total - shown;
    var h = '<div class="artlist brf-list">' + list.slice(0, shown).map(function (b, i) { return brfItemHTML(b, i); }).join('') + '</div>';
    h += '<div class="artfoot"><span class="mini">물류 브리핑 ' + n(total) + '편 · 최신순' + (rest > 0 ? ' · ' + n(shown) + '편 표시' : '') + '</span>';
    if (opt.moreHref) h += '<a class="mini-btn" href="' + esc(opt.moreHref) + '">' + esc(opt.moreLabel || '더 보기 →') + '</a>';
    return h + '</div>';
  }
  /* 브리핑 HTML — 허용 태그(h2·h3·h4·p·ul·ol·li·strong·em·a·br·hr·blockquote)만 남기고
     속성·스크립트는 모두 걷어냅니다(외부 링크는 https/http만). */
  function brfSafeHTML(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    var OK = { H2: 1, H3: 1, H4: 1, P: 1, UL: 1, OL: 1, LI: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, BR: 1, A: 1, HR: 1, BLOCKQUOTE: 1 };
    var DROP = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1, IMG: 1, SVG: 1, FORM: 1, INPUT: 1, BUTTON: 1, TEXTAREA: 1, SELECT: 1 };
    function walk(node) {
      var kids = Array.prototype.slice.call(node.childNodes);
      kids.forEach(function (ch) {
        if (ch.nodeType === 1) {
          var tg = ch.tagName;
          if (DROP[tg]) { node.removeChild(ch); return; }
          if (!OK[tg]) {
            while (ch.firstChild) node.insertBefore(ch.firstChild, ch);
            node.removeChild(ch); return;
          }
          var href = null;
          if (tg === 'A') { href = ch.getAttribute('href') || ''; if (!/^https?:\/\//i.test(href)) href = null; }
          Array.prototype.slice.call(ch.attributes).forEach(function (a) { ch.removeAttribute(a.name); });
          if (tg === 'A' && href) { ch.setAttribute('href', href); ch.setAttribute('target', '_blank'); ch.setAttribute('rel', 'noopener noreferrer'); }
          walk(ch);
        } else if (ch.nodeType !== 3) {
          node.removeChild(ch);
        }
      });
    }
    walk(tpl.content);
    return tpl.innerHTML;
  }
  /* ── 관련 물건 · 매도자 · 매수자 링크 (2026-12-29) ─────────────────────────
     · 브리핑: 각 편에 수동 지정한 related{props, sellers, buyers, parties} (data/nbl_briefings.js)
     · 아티클: 제목·요약에서 NBL 실제 데이터와 정확히 일치하는 이름만 자동 매칭(보수적 · 매칭 없으면 영역 생략)
     · 모든 링크는 NBL 안에서 엽니다 — 물건 상세(openDrawer)·지도(mapOpen)·화주 상세(openShipperDetail)·
       자문사 현황 해당 행(#advisors)·주체 검색(#entity=검색어). 외부 링크로 나가지 않습니다. */
  function relNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[\s,.·…'\"‘’“”()\[\]（）\-–—_:;\/]/g, ''); }
  function relNameBase(name) { return String(name == null ? '' : name).replace(/\s*[\(\[（].*?[\)\]）]\s*$/, '').trim(); }

  /* 주체 검색 — #entity=<검색어>: amc·owner·notes·seller 등에 검색어가 들어 있는 레코드를 모읍니다. */
  var ENT_FIELDS = {
    props: ['name', 'address', 'region', 'sub', 'status', 'grp', 'scale', 'price', 'owner', 'amc', 'notes', 'zone', 'use', 'stage'],
    dev: ['name', 'address', 'region', 'sub', 'status', 'grp', 'scale', 'price', 'owner', 'amc', 'notes', 'zone', 'use', 'stage'],
    lm: ['name', 'address', 'region', 'sub', 'status', 'grp', 'scale', 'price', 'owner', 'amc', 'notes', 'zone', 'use', 'stage'],
    mpl: ['name', 'address', 'region', 'sub', 'status', 'grp', 'scale', 'price', 'owner', 'amc', 'notes', 'zone', 'use', 'stage'],
    lease: ['name', 'address', 'region', 'temp', 'status', 'amc'],
    shippers: ['company', 'industry', 'role', 'region', 'expansion', 'temp'],
    tr: ['no', 'title', 'company', 'region', 'area', 'rent', 'price', 'timeline', 'memo', 'sector'],
    buys: ['no', 'title', 'company', 'region', 'area', 'rent', 'price', 'timeline', 'memo', 'sector']
  };
  var ENT_ADV_FIELDS = ['name', 'location', 'size', 'value', 'type', 'advisor', 'stage', 'seller', 'note'];
  /* 브리핑 직접 언급 — related 로 연결할 레코드는 없지만 브리핑 본문에 등장하는 주체(시장 논평 등)를
     브리핑 항목의 mentions[{q,label,note}] 에 적어 두고, 주체 검색에서 '브리핑 언급'으로 보여 줍니다. (2026-12-29) */
  function entMentionRows(q) {
    var nq = relNorm(q); if (!nq) return [];
    var rows = [];
    (BRF.items || []).forEach(function (b) {
      (b.mentions || []).forEach(function (m) {
        var mq = relNorm(m && (m.q || m.label)); if (!mq) return;
        if (mq.indexOf(nq) >= 0 || nq.indexOf(mq) >= 0) rows.push({ b: b, m: m });
      });
    });
    return rows;
  }
  function entMentionTable(list) {
    if (!list.length) return '';
    var arr = brfSorted();
    var h = '<div class="panel"><header><h2>브리핑 언급 <span class="mini">' + n(list.length) + '건</span></h2></header>' +
      '<div class="tbl-wrap"><table class="pf-mat"><thead><tr><th>브리핑</th><th>주체</th><th>언급 맥락</th></tr></thead><tbody>';
    list.forEach(function (r) {
      var idx = arr.indexOf(r.b);
      h += '<tr class="ent-row" data-brf="' + idx + '" title="누르면 이 브리핑을 엽니다">' +
        '<td class="c-name">' + esc(r.b.title || '') + '<span class="sub">' + esc(r.b.date || '') + '</span></td>' +
        '<td>' + esc(r.m.label || r.m.q || '') + '</td>' +
        '<td class="mini">' + esc(r.m.note || '') + '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function entHitList(q) {
    var nq = relNorm(q);
    if (!nq) return null;
    var out = { q: String(q), props: [], dev: [], lm: [], mpl: [], lease: [], shippers: [], tr: [], buys: [], adv: [], mentions: [], total: 0 };
    ['props', 'dev', 'lm', 'mpl', 'lease', 'shippers', 'tr', 'buys'].forEach(function (t) {
      var fs = ENT_FIELDS[t];
      M.all(t).forEach(function (x) {
        for (var i = 0; i < fs.length; i++) {
          if (relNorm(x[fs[i]]).indexOf(nq) >= 0) { out[t].push(x); return; }
        }
      });
    });
    (ADV.deals || []).forEach(function (d) {
      for (var i = 0; i < ENT_ADV_FIELDS.length; i++) {
        if (relNorm(d[ENT_ADV_FIELDS[i]]).indexOf(nq) >= 0) { out.adv.push(d); return; }
      }
    });
    out.mentions = entMentionRows(q);
    out.total = out.props.length + out.dev.length + out.lm.length + out.mpl.length + out.lease.length +
      out.shippers.length + out.tr.length + out.buys.length + out.adv.length + out.mentions.length;
    return out;
  }
  function entMore(list, cap) {
    return (list.length > cap) ? ' <span class="mini">상위 ' + n(cap) + '건 표시 · 전체 ' + n(list.length) + '건</span>' : '';
  }
  function entAdvTable(list, cap) {
    if (!list.length) return '';
    cap = cap || 30;
    var h = '<div class="panel"><header><h2>자문사 딜 <span class="mini">' + n(list.length) + '건</span></h2>' + entMore(list, cap) +
      '<span class="sp"></span><a class="mini" href="#advisors">자문사 현황 전체 →</a></header><div class="tbl-wrap"><table class="pf-mat"><thead><tr>' +
      '<th>물건</th><th>매도·주체</th><th>자문사</th><th>단계</th><th>금액·규모</th></tr></thead><tbody>';
    list.slice(0, cap).forEach(function (d) {
      h += '<tr class="ent-row" data-advgo="' + esc(d.id) + '" title="누르면 자문사 현황의 이 딜 행으로 이동합니다">' +
        '<td class="c-name">' + esc(d.name || '') + (d.asof ? '<span class="sub">기준 ' + esc(d.asof) + '</span>' : '') + '</td>' +
        '<td class="mini">' + esc(d.seller || '—') + '</td><td class="mini">' + esc(d.advisor || '—') + '</td>' +
        '<td><span class="tag">' + esc(d.stage || '—') + '</span></td>' +
        '<td class="mini">' + esc([d.value, d.size].filter(Boolean).join(' · ') || '—') + '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function entPropTable(title, list, t, cap) {
    if (!list.length) return '';
    cap = cap || 40;
    var h = '<div class="panel"><header><h2>' + esc(title) + ' <span class="mini">' + n(list.length) + '건</span></h2>' + entMore(list, cap) +
      '</header><div class="tbl-wrap"><table class="pf-mat"><thead><tr>' +
      '<th>물건</th><th>권역</th><th>운용·소유</th><th>상태</th><th>금액·규모</th></tr></thead><tbody>';
    list.slice(0, cap).forEach(function (x) {
      h += '<tr class="ent-row" data-open="' + esc(t) + ':' + esc(x.id) + '" title="누르면 상세가 열립니다">' +
        '<td class="c-name">' + esc(x.name || '') + '<span class="sub">' + esc(x.address || '') + '</span></td>' +
        '<td>' + esc(x.region || '—') + '</td>' +
        '<td class="mini">' + esc(x.amc || x.owner || '—') + '</td>' +
        '<td>' + esc(x.status || x.stage || x.sub || '—') + '</td>' +
        '<td class="mini">' + esc(x.price || x.gfa || x.scale || '—') + '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function entLeaseTable(list, cap) {
    if (!list.length) return '';
    cap = cap || 30;
    var h = '<div class="panel"><header><h2>임대 리스팅 <span class="mini">' + n(list.length) + '건</span></h2>' + entMore(list, cap) +
      '</header><div class="tbl-wrap"><table class="pf-mat"><thead><tr>' +
      '<th>물건</th><th>권역</th><th>온도</th><th class="num">임대 가능</th><th class="num">임대료</th><th>상태</th></tr></thead><tbody>';
    list.slice(0, cap).forEach(function (x) {
      h += '<tr class="ent-row" data-open="lease:' + esc(x.id) + '" title="누르면 상세가 열립니다">' +
        '<td class="c-name">' + esc(x.name || '') + '<span class="sub">' + esc(x.address || '') + '</span></td>' +
        '<td>' + esc(x.region || '—') + '</td><td>' + esc(x.temp || '—') + '</td>' +
        '<td class="num">' + esc(x.avail ? py(x.avail) : '—') + '</td>' +
        '<td class="num">' + esc(x.rent ? money(x.rent) : '—') + '</td>' +
        '<td>' + esc(x.status || '—') + '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function entShipperTable(list) {
    if (!list.length) return '';
    var h = '<div class="panel"><header><h2>물류 화주 <span class="mini">' + n(list.length) + '건</span></h2></header><div class="tbl-wrap"><table class="pf-mat"><thead><tr>' +
      '<th>화주</th><th>업종</th><th>구분</th><th>권역</th><th>확장·부족 권역</th></tr></thead><tbody>';
    list.forEach(function (x) {
      h += '<tr class="ent-row" data-shipdetail="' + esc(x.id) + '" title="누르면 화주 상세가 열립니다">' +
        '<td class="c-name">' + esc(x.company || '') + '</td><td class="mini">' + esc(x.industry || '—') + '</td>' +
        '<td class="mini">' + esc(x.role || '—') + '</td><td>' + esc(x.region || '—') + '</td>' +
        '<td class="mini">' + esc(x.expansion || '—') + '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function entTrTable(list, t) {
    if (!list.length) return '';
    var h = '<div class="panel"><header><h2>' + (t === 'tr' ? 'TR(임차 수요)' : '매입 수요') + ' <span class="mini">' + n(list.length) + '건</span></h2></header>' +
      '<div class="tbl-wrap"><table class="pf-mat"><thead><tr><th>접수</th><th>고객사</th><th>권역</th><th>면적</th><th>임대료·예산</th><th>메모</th></tr></thead><tbody>';
    list.forEach(function (x) {
      h += '<tr class="ent-row" data-open="' + esc(t) + ':' + esc(x.id) + '" title="누르면 상세가 열립니다">' +
        '<td class="c-name">' + esc(x.no || '') + '<span class="sub">' + esc(x.title || '') + '</span></td>' +
        '<td>' + esc(x.company || '비공개') + '</td><td>' + esc(x.region || '—') + '</td>' +
        '<td class="mini">' + esc(x.area || '—') + '</td><td class="mini">' + esc(x.rent || x.price || '—') + '</td>' +
        '<td class="mini">' + esc(String(x.memo || '').slice(0, 80)) + '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function viewEntity(q) {
    var H = entHitList(q);
    var total = H ? H.total : 0;
    var qq = esc(H ? H.q : q);
    var html = head('주체 검색', '', '');
    html += '<div class="panel"><div class="body"><div class="ent-head"><div><div class="mini">검색어</div><div class="ent-q">' + qq + '</div></div>' +
      '<span class="tag">' + n(total) + '건</span><span class="sp"></span>' +
      '<button type="button" class="mini-btn" data-entback="1">← 이전 화면</button></div>' +
      '<p class="mini" style="margin:8px 0 0">NBL 데이터에서 이 검색어가 <b>amc·owner·notes·이름·주소</b>(물건·개발·부지·임대), <b>회사명·업종·확장 권역</b>(화주), <b>고객사·메모</b>(TR·매입), <b>매도·주체·자문사·비고</b>(자문사 딜)에 들어 있는 레코드와 <b>브리핑 본문 직접 언급</b>만 모았습니다(대소문자·공백 무시). 행을 누르면 상세가 열립니다.</p></div></div>';
    if (!H || !total) {
      html += '<div class="panel"><div class="body empty-inline">NBL 데이터에서 “' + qq + '”가 들어 있는 레코드를 찾지 못했습니다.</div></div>';
      return html;
    }
    html += entAdvTable(H.adv);
    html += entPropTable('물류 물건', H.props, 'props');
    html += entPropTable('라스트마일', H.lm, 'lm');
    html += entPropTable('개발(인허가)', H.dev, 'dev');
    html += entPropTable('후보 부지', H.mpl, 'mpl');
    html += entLeaseTable(H.lease);
    html += entShipperTable(H.shippers);
    html += entTrTable(H.tr, 'tr');
    html += entTrTable(H.buys, 'buys');
    html += entMentionTable(H.mentions);
    return html;
  }
  function goEntity(q) {
    closeModal();
    var h = '#entity=' + encodeURIComponent(String(q || ''));
    if ((location.hash || '') === h) render(true); else location.hash = h;
  }

  /* 관련 링크 칩 — data-relgo: p:<type>:<id>(물건 상세) · a:<adv id>(자문사 행) · s:<shipper id>(화주 상세) · e:<검색어>(주체 검색) */
  function relResolveAdv(id) {
    var a = ADV.deals || [];
    for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
    return null;
  }
  function relLabelOf(e) {
    if (e.label) return e.label;
    if (e.t === 'adv') { var d = relResolveAdv(e.id); return d ? (d.name || e.id) : e.id; }
    if (e.t === 'ship') { var s = findItem('shippers', e.id); return s ? (s.company || e.id) : e.id; }
    if (e.t === 'ent') return e.q || '';
    var it = findItem(e.t, e.id);
    return it ? (it.name || it.company || it.title || e.id) : e.id;
  }
  function relChipHTML(e, groupK, opt) {
    opt = opt || {};
    var full = relLabelOf(e), lb = full;
    if (opt.max && lb.length > opt.max) lb = lb.slice(0, opt.max - 1) + '…';
    var k = e.k || (e.t === 'adv' ? '딜' : (groupK || '주체'));
    var head = (k !== groupK ? '<span class="rel-k">' + esc(k) + '</span>' : '') + esc(lb);
    var cls = 'relchip' + (opt.max ? ' sm' : '');
    if (e.t === 'adv') return '<button type="button" class="' + cls + '" data-relgo="a:' + esc(e.id) + '" title="자문사 현황에서 이 딜 보기 — ' + esc(full) + '">' + head + '</button>';
    if (e.t === 'ship') return '<button type="button" class="' + cls + '" data-relgo="s:' + esc(e.id) + '" title="화주 상세 열기 — ' + esc(full) + '">' + head + '</button>';
    if (e.t === 'ent') return '<button type="button" class="' + cls + '" data-relgo="e:' + esc(e.q) + '" title="NBL에서 이 주체가 들어 있는 물건·자문사 딜 찾기 — ' + esc(full) + '">' + head + '</button>';
    var it = findItem(e.t, e.id);
    var h = '<button type="button" class="' + cls + '" data-relgo="p:' + esc(e.t) + ':' + esc(e.id) + '" title="물건 상세 열기 — ' + esc(full) + '">' + head + '</button>';
    if (!opt.noMap && it && hasCoord(it)) h += '<button type="button" class="relmap" data-relmap="' + esc(e.t) + ':' + esc(e.id) + '" title="지도에서 이 물건 보기" aria-label="지도에서 보기">🗺</button>';
    return h;
  }
  function relBoxHTML(rows) {
    var any = false;
    (rows || []).forEach(function (r) { if (r.entries && r.entries.length) any = true; });
    if (!any) return '';
    var h = '<div class="relbox"><div class="relbox-h">🔗 관련 물건 · 매도자 · 매수자 <span class="mini">누르면 NBL 안에서 열립니다</span></div>';
    rows.forEach(function (r) {
      if (!r.entries || !r.entries.length) return;
      h += '<div class="relrow"><span class="rel-g">' + esc(r.label) + ' <span class="rel-n">' + n(r.entries.length) + '</span></span><span class="relchips">' +
        r.entries.map(function (e) { return relChipHTML(e, r.k); }).join('') + '</span></div>';
    });
    return h + '</div>';
  }
  function brfRelatedHTML(b) {
    var R = b && b.related;
    if (!R) return '';
    return relBoxHTML([
      { label: '물건', k: '물건', entries: R.props || [] },
      { label: '매도자', k: '매도자', entries: R.sellers || [] },
      { label: '매수자', k: '매수자', entries: R.buyers || [] },
      { label: '관련 주체', k: '주체', entries: R.parties || [] }
    ]);
  }

  /* 아티클 자동 매칭 — 실제 물건명과 정확히 부분일치하는 것만(중복 이름·너무 짧은 이름·일반명사 제외) */
  var REL_STOP_NAMES = { '국내물류센터': 1, '산하로지스틱스파크': 1 };
  var REL_OK_NAMES = { '안양물류센터': 1, '분당야탑물류센터': 1 };
  var REL_GEN_NAME = /^(?:저온|상온|라스트마일|복합)?물류센터\d*$|^물류창고\d*$/;
  var REL_REGION_NAME = /^[가-힣]{2,3}물류센터\d*$/;
  /* 원천 데이터의 임시 이름(숫자만·'선매입' 등)은 기사에서 우연히 부분일치하므로 후보에서 뺍니다(2027-01-02). */
  function relNameJunk(nb) {
    if (/^\d+(?:물류센터|물류창고)$/.test(nb)) return true;
    if (nb.indexOf('선매입') >= 0) return true;
    if (/^외/.test(nb)) return true;
    return false;
  }
  var REL_ADV_OK_NAMES = { '서오산물류센터': 1 };  /* 지역명+물류센터 형태지만 실제 딜 이름 */
  function relNameCands() {
    var all = [];
    ['props', 'dev', 'lm', 'mpl'].forEach(function (t) { M.all(t).forEach(function (x) { all.push([t, x.id, x.name || '']); }); });
    var cnt = {};
    all.forEach(function (r) { var nb = relNorm(relNameBase(r[2])); if (nb) cnt[nb] = (cnt[nb] || 0) + 1; });
    var list = [];
    all.forEach(function (r) {
      var nb = relNorm(relNameBase(r[2]));
      if (nb.length < 5) return;
      if (cnt[nb] > 1) return;                       /* 같은 이름의 레코드가 여럿이면 어느 것인지 특정 불가 → 제외 */
      if (REL_STOP_NAMES[nb]) return;
      if (REL_GEN_NAME.test(nb)) return;
      if (REL_REGION_NAME.test(nb) && !REL_OK_NAMES[nb]) return;
      if (relNameJunk(nb)) return;
      list.push({ t: r[0], id: r[1], nb: nb, name: r[2] });
    });
    return list;
  }
  function relAdvCands() {
    var out = [], seen = {};
    (ADV.deals || []).forEach(function (d) {
      var nb = relNorm(relNameBase(d.name || ''));
      if (nb.length < 5 || seen[nb]) return;
      seen[nb] = 1;
      if (REL_GEN_NAME.test(nb)) return;
      if (REL_REGION_NAME.test(nb) && !REL_ADV_OK_NAMES[nb]) return;
      out.push({ t: 'adv', id: d.id, nb: nb, name: d.name || '' });
    });
    return out;
  }
  var REL_PARTY_STOP = ['미확인', '미공개', '비공개', '사업시행자', '신탁재산', '공동개발', '공동 개발', '우선협상', '시행사', '수익자', '자문', '매각 주관', '매각주관', '매각 추진', '매각추진', '관련 매각'];
  var REL_PARTY_GENERIC = { '매도인': 1, '매수인': 1, '매수': 1, '매도': 1, '임대인': 1, '개인': 1, '투자': 1, '개발': 1, '공동': 1, '계열': 1, '대표': 1, '부지': 1, '물류센터': 1, '물류': 1, '센터': 1, '우협': 1, '사모펀드': 1, '블라인드펀드': 1, '신탁사': 1 };
  var REL_PARTY_SHORT_OK = { '쿠팡': 1, '네이버': 1, '로젠': 1, '파스토': 1, '11번가': 1, '휠라': 1, '한진': 1 };
  /* 주체로 연결하지 않는 일반 표현·우리 쪽 이름(2027-01-02) — 특수목적법인(SPC)·PFV 같은 약어는 기사에서 회사가 아니라 제도명으로 쓰입니다. */
  var REL_PARTY_STOP_NORM = { 'spc': 1, 'pfv': 1, 'pfvamc': 1, 'naikorea': 1, '기존투자자': 1, '글로벌기관투자자': 1, '롯데계열pfv': 1 };
  function relSplitTokens(s) {
    s = String(s == null ? '' : s).replace(/\(([^()]*)\)/g, ' · $1 · ').replace(/（([^（）]*)）/g, ' · $1 · ');
    return s.split(/[·\/→,;:]|\s-\s| 및 | 그리고 /).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function relCleanParty(raw) {
    var t = String(raw == null ? '' : raw).replace(/\(주\)|㈜|주식회사/g, '').replace(/\s+/g, ' ').trim();
    t = t.replace(/^[\-·\/, ]+|[\-·\/, ]+$/g, '');
    t = t.replace(/\s*(계열|우선협상대상자|매각 주관|매각주관|사모펀드|신탁재산|대표)$/, '').trim();
    t = t.replace(/\s+(우협|매도|매수|비상장|임대인|매도인)$/, '').trim();
    return t;
  }
  function relPartyIndex() {
    var map = {}, order = [];
    function add(raw, target, role) {
      var t = relCleanParty(raw); if (!t) return;
      var nt = relNorm(t); if (nt.length < 2) return;
      if (REL_PARTY_STOP_NORM[nt]) return;
      for (var i = 0; i < REL_PARTY_STOP.length; i++) if (t.indexOf(REL_PARTY_STOP[i]) >= 0) return;
      if (REL_PARTY_GENERIC[t]) return;
      if (/^[0-9]+$/.test(nt)) return;
      if (nt.length < 3 && !REL_PARTY_SHORT_OK[nt]) return;
      var cur = map[nt];
      if (!cur) { cur = map[nt] = { nb: nt, label: t, target: target, role: role }; order.push(cur); return; }
      if (target.t === 'ship' && cur.target.t !== 'ship') cur.target = target;
      if (role === '매도자') cur.role = '매도자';
      else if (role === '화주' && cur.role !== '매도자') cur.role = '화주';
    }
    M.all('shippers').forEach(function (sh) {
      var role0 = String(sh.role || '');
      var co = String(sh.company || '').replace(/\s*\(.*?\)\s*$/, '').trim();
      if (role0 === '리멤버 명함첩' && /^[A-Za-z]+$/.test(co)) return;
      add(co, { t: 'ship', id: sh.id }, '화주');
    });
    (ADV.deals || []).forEach(function (d) {
      relSplitTokens(d.seller || '').forEach(function (tok) {
        tok = tok.replace(/\s*(계열|우선협상대상자|매각 주관|매각주관|사모펀드|신탁재산|대표)$/, '').trim();
        add(tok, { t: 'ent' }, '매도자');
      });
    });
    ['props', 'dev', 'lm', 'mpl'].forEach(function (tp) {
      M.all(tp).forEach(function (x) {
        ['amc', 'owner'].forEach(function (f) {
          relSplitTokens(x[f] || '').forEach(function (tok) {
            if (/^(매도인|임대인)/.test(tok)) return;
            tok = tok.replace(/\s*(우협|매도|매수|비상장)$/, '').trim();
            add(tok, { t: 'ent' }, '운용');
          });
        });
      });
    });
    order.forEach(function (p) { if (p.target.t === 'ent') p.target.q = p.label; });
    return order;
  }
  function relPartiesForText(text, parties) {
    var idx = parties || relPartyIndex(), hits = [];
    for (var i = 0; i < idx.length; i++) if (text.indexOf(idx[i].nb) >= 0) hits.push(idx[i]);
    hits.sort(function (a, b) { return b.nb.length - a.nb.length; });
    var keep = [];
    hits.forEach(function (p) {
      for (var j = 0; j < keep.length; j++) if (keep[j].nb.indexOf(p.nb) >= 0) return;
      keep.push(p);
    });
    var rank = { '매도자': 0, '화주': 1, '운용': 2 };
    keep.sort(function (a, b) { return (rank[a.role] == null ? 9 : rank[a.role]) - (rank[b.role] == null ? 9 : rank[b.role]) || b.nb.length - a.nb.length; });
    return keep;
  }
  /* 2027-01-02 — 아티클 관련 링크 매칭 개선.
     ① 스캔 범위: 제목·요약만 → 제목·요약·본문요약·본문·본문발췌·태그·원문근거(source_text)·갱신주석 전체(원문 근거 텍스트만).
     ② 별칭(REL_ALIAS): 레코드 이름과 기사 표현이 달라 이름만으로는 안 붙는 실제 물건·딜만 수동 매핑(추정 금지).
     ③ 후보 인덱스는 render() 마다 한 번만 만들어 목록 렌더에서 기사마다 다시 계산하지 않습니다. */
  var REL_ALIAS = [
    { t: 'dev', id: 'dev-0224', k: ['덕절리'] },                                    /* 화성 정남면 덕절리 493 = 화성덕절로지스 물류센터 */
    { t: 'props', id: 'log-20261221-welcron-ihwangri', k: ['웰크론', '장호원읍이황리'] }, /* 웰크론한텍=웰크론로지스틱스 모회사, 이황리 375 */
    { t: 'props', id: 'log-20261208-wonchang', k: ['원창동', '인천원창', '그레이트원창'] },
    { t: 'props', id: 'log-fnd-115', k: ['롯데덕평', '덕평물류센터', '덕평센터'] },      /* 마장면 덕평로 831-59 = 롯데 덕평(코람코 인수) */
    { t: 'props', id: 'log-023', k: ['아레나스양지'] },
    { t: 'props', id: 'log-041', k: ['마스턴양주'] },                                  /* 양주복합물류센터(마스턴제171호) 공매 */
    { t: 'props', id: 'rs-cum-086', k: ['케이원김포로지스'] },
    { t: 'dev', id: 'rs-pipe-067', k: ['로지스큐브남양주'] },
    { t: 'props', id: 'log-091', k: ['로지스포인트호법'] },                             /* 로지스포인트 호법A = 이천 로지스포인트 */
    { t: 'props', id: 'log-092', k: ['cbreim'], also: ['5개', '5곳', '포트폴리오'] },    /* CBRE IM 5개 포트폴리오(하인즈·와이드크릭 인수) */
    { t: 'mpl', id: 'auc-onbid-1946854', k: ['중부농축산물류센터'] },
    { t: 'props', id: 'log-022', k: ['lf물류센터'] }                                   /* LF 관계사 코크렙안양이 보유한 안양물류센터 */
  ];
  var REL_IDX = null;
  function relIdx() {
    if (REL_IDX) return REL_IDX;
    REL_IDX = {
      names: relNameCands(), advs: relAdvCands(), parties: relPartyIndex(),
      alias: REL_ALIAS.map(function (x) {
        return { t: x.t, id: x.id, k: (x.k || []).map(relNorm), also: (x.also || []).map(relNorm) };
      })
    };
    return REL_IDX;
  }
  function artRelText(a) {
    var p = [a.title, a.summary, a.body_summary, a.body, a.source_text];
    var ex = a.body_excerpts;
    if (Array.isArray(ex)) p = p.concat(ex); else if (ex) p.push(ex);
    var tg = a.tags;
    if (Array.isArray(tg)) p = p.concat(tg); else if (tg || a.tags_text) p.push(tg || a.tags_text);
    (a.updates || []).forEach(function (u) {
      if (u && typeof u === 'object') { p.push(u.text || '', u.src || ''); } else if (u) p.push(u);
    });
    return relNorm(p.join(' '));
  }
  function artRelated(a) {
    if (!a) return null;
    var text = artRelText(a);
    if (!text) return null;
    var I = relIdx(), props = [], usedNb = [], usedId = {};
    /* 같은 자산이 물건 레코드와 자문사 딜에 다른 이름으로 있을 때 한 번만(예: 그레이트 원창 ↔ 인천 그레이트 원창). */
    function nbTaken(nb) {
      for (var i = 0; i < usedNb.length; i++) {
        var u = usedNb[i];
        if (u === nb) return true;
        if (Math.min(u.length, nb.length) >= 5 && (u.indexOf(nb) >= 0 || nb.indexOf(u) >= 0)) return true;
      }
      return false;
    }
    I.names.forEach(function (r) {
      if (text.indexOf(r.nb) < 0 || nbTaken(r.nb)) return;
      props.push({ t: r.t, id: r.id, k: '물건' }); usedNb.push(r.nb); usedId[r.t + ':' + r.id] = 1;
    });
    I.advs.forEach(function (r) {
      if (text.indexOf(r.nb) < 0 || nbTaken(r.nb)) return;
      props.push({ t: 'adv', id: r.id, k: '딜' }); usedNb.push(r.nb); usedId['adv:' + r.id] = 1;
    });
    I.alias.forEach(function (al) {
      var key = al.t + ':' + al.id;
      if (usedId[key]) return;
      var hit = false;
      for (var i = 0; i < al.k.length; i++) if (text.indexOf(al.k[i]) >= 0) { hit = true; break; }
      if (!hit) return;
      if (al.also.length) {
        var ok2 = false;
        for (var j = 0; j < al.also.length; j++) if (text.indexOf(al.also[j]) >= 0) { ok2 = true; break; }
        if (!ok2) return;
      }
      var it = findItem(al.t, al.id);
      if (!it) return;
      var nb = relNorm(relNameBase(it.name || ''));
      if (nbTaken(nb)) { usedId[key] = 1; return; }
      props.push({ t: al.t, id: al.id, k: '물건' }); usedNb.push(nb); usedId[key] = 1;
    });
    if (props.length > 6) props = props.slice(0, 6);
    var parties = relPartiesForText(text, I.parties).slice(0, 8).map(function (p) {
      if (p.target.t === 'ship') return { t: 'ship', id: p.target.id, k: p.role === '매도자' ? '매도자' : '화주' };
      return { t: 'ent', q: p.target.q || p.label, k: p.role };
    });
    if (!props.length && !parties.length) return null;
    return { props: props, parties: parties };
  }
  function artRelatedHTML(a) {
    var R = artRelated(a);
    if (!R) return '';
    return relBoxHTML([
      { label: '물건', k: '물건', entries: R.props },
      { label: '관련 주체', k: '주체', entries: R.parties }
    ]);
  }
  function openBriefing(idx) {
    var b = brfSorted()[idx];
    if (!b) return;
    var tags = brfTags(b), th = brfThemeLabel(b);
    var links = Array.isArray(b.source_links) ? b.source_links.slice() : [];
    if (!links.length) {
      var su = b.source_urls || b.source_url || [];
      (Array.isArray(su) ? su : String(su).split(/[\s,]+/)).forEach(function (u) { if (u) links.push({ label: u, url: u }); });
    }
    links = links.filter(function (l) { return l && /^https?:\/\//i.test(String(l.url || '')); });
    var srcHTML = links.length ? '<div class="brf-srcs"><div class="brf-src-h">출처 · 원문 링크</div><ul>' +
      links.map(function (l) { return '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label || l.url) + ' ↗</a></li>'; }).join('') + '</ul></div>' : '';
    var body = '<div class="read-meta">' + esc(b.date || '') + ' · ' + esc(b.author || '물류 리서치') +
      (b.kind === 'daily' ? ' · 데일리 브리핑' : ' · 테마 브리핑') + (th ? ' · ' + esc(th) : '') + '</div>' +
      '<h2 class="read-title">' + esc(b.title || '(제목 없음)') + '</h2>' +
      (String(b.summary || '').trim() ? '<p class="read-sum">' + esc(String(b.summary)) + '</p>' : '') +
      brfRelatedHTML(b) +
      '<div class="read-body brf-body">' + brfSafeHTML(b.body || '') + '</div>' +
      (tags.length ? '<div class="rd-tags">' + tags.map(function (t) { return '<span class="rd-tag">#' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      srcHTML;
    openModal('📰 물류 브리핑', body, '<button class="btn line" data-close-modal>닫기</button>', true);
  }
  /* 테마별 요약 — 건수·최신 날짜·최근 헤드라인 2줄. rows 는 최신순(artSorted 순서)으로 들어옵니다. */
  function artThemeStats(rows) {
    var st = {};
    ART_THEMES.forEach(function (T) { st[T.k] = { k: T.k, n: T.n, sub: T.sub, cnt: 0, latest: '', tops: [] }; });
    rows.forEach(function (r) {
      var s = st[r.th];
      if (!s) return;
      s.cnt++;
      var d = String(r.a.published_at || r.a.date || '');
      if (d > s.latest) s.latest = d;
      if (s.tops.length < 2) s.tops.push(r.a);
    });
    return st;
  }
  function artThemeCardsHTML(st) {
    var h = '<div class="artthemes" id="artThemes">';
    ART_THEMES.forEach(function (T) {
      var s = st[T.k], on = F.mktheme === T.k;
      h += '<button type="button" class="arttheme' + (on ? ' on' : '') + '" data-mktheme="' + T.k + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="at-top"><span class="at-nm">' + esc(T.n) + '</span><span class="at-ct">' + n(s.cnt) + '건</span></span>' +
        '<span class="at-sub">' + esc(T.sub) + (s.latest ? ' · 최신 ' + esc(s.latest) : '') + '</span>' +
        '<span class="at-news">' + (s.tops.length ? s.tops.map(function (a) {
          return '<span class="at-li"><b>' + esc(String(a.published_at || a.date || '').slice(5)) + '</b>' + esc(String(a.title || '').slice(0, 60)) + '</span>';
        }).join('') : '<span class="at-li">해당 기사 없음</span>') + '</span>' +
        '</button>';
    });
    return h + '</div>';
  }
  function artSummaryOK(a) {
    var sm = String(a.summary || '').trim();
    var norm = function (x) { return String(x || '').replace(/[\s.,·…"'\-–—]+/g, '').toLowerCase(); };
    if (!sm || norm(a.title).indexOf(norm(sm)) === 0) return '';
    return sm;
  }
  function openArticle(idx) {
    var list = artSorted(), a = list[idx];
    if (!a) return;
    var sm = artSummaryOK(a), tags = (Array.isArray(a.tags) ? a.tags : String(a.tags_text || a.tags || '').split(',')).filter(Boolean);
    /* 본문 — 요약·발췌(문단 3~5개). 값이 없으면 '미확보'로 두고 지어내지 않습니다. */
    var bsm = String(a.summary || a.body_summary || '').trim();
    var ex = artBodyParas(a);
    if (!ex.length) ex = (a.body_excerpts || []).filter(function (x) { return String(x || '').trim(); });
    var exHTML = ex.length
      ? '<p class="read-note">요약·발췌 — 전문은 원문 링크에서 보십시오' + (a.body_at ? ' · 수집 ' + esc(a.body_at) : '') + '</p>' +
        ex.map(function (p) { return '<p class="read-ex">' + esc(p) + '</p>'; }).join('')
      : '<p class="empty-inline">본문 발췌 미확보 — 원문 링크에서 확인하십시오(자동 수집이 막힌 매체).</p>';
    var body = '<div class="read-top"><button type="button" class="mini-btn" data-artlist="1">← 아티클 목록</button></div>' +
      '<div class="read-meta">' + esc(a.date || a.published_at || '') + ((a.source || a.publisher) ? ' · ' + esc(a.source || a.publisher) : '') +
      (ex.length ? ' · <span class="read-ok">본문 발췌 ' + n(ex.length) + '문단</span>' : '') + '</div>' +
      '<h2 class="read-title">' + esc(a.title || '(제목 없음)') + '</h2>' +
      (bsm || sm ? '<p class="read-sum">' + esc(bsm || sm).replace(/\n/g, '<br>') + '</p>' : '') +
      ((a.updates || []).length ? '<div class="read-upd" style="margin:0 0 14px;padding:10px 12px;border:1px solid #d9e1eb;border-radius:8px;background:#fbfcfe">' +
        '<div class="mini" style="font-weight:700;color:#1f3b5c;margin-bottom:4px">갱신 주석 <span style="font-weight:400">— 뒤에 확인된 딜 진행 변경</span></div>' +
        (a.updates || []).map(function (u) {
          return '<p class="mini" style="margin:0 0 5px;line-height:1.65"><b>' + esc(u.at || '') + '</b> · ' + esc(u.text || '') +
            ((u.src || u.url) ? ' <span style="color:#5b6b7d">— ' + (u.url ? '<a href="' + esc(u.url) + '" target="_blank" rel="noopener noreferrer">' + esc(u.src || u.url) + ' ↗</a>' : esc(u.src || '')) + '</span>' : '') + '</p>';
        }).join('') + '</div>' : '') +
      artRelatedHTML(a) +
      '<div class="read-body">' + exHTML + '</div>' +
      (tags.length ? '<div class="rd-tags">' + tags.map(function (t) { return '<span class="rd-tag">#' + esc(t) + '</span>'; }).join('') + '</div>' : '');
    var link = a.final_url || a.url_final || a.url;
    var foot = (link
      ? '<a class="btn primary big" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">원문에서 보기 ↗</a>'
      : '<span class="mini">원문 링크 미수집</span>') + '<button class="btn line" data-close-modal>닫기</button>';
    openModal('아티클', body, foot, true);
  }
  var RV = window.NBL_REVIEW || { candidates: [], history: [] };
  function mkRows(snap) { return (snap && snap.rows) || []; }
  function mkFind(snap, region, temp) {
    var rows = mkRows(snap);
    for (var i = 0; i < rows.length; i++) if (rows[i].region === region && rows[i].temp === temp) return rows[i];
    return null;
  }
  function mkVal(r) { return r ? (r.rent_avg != null ? r.rent_avg : null) : null; }
  function mkDelta(region, temp) {
    var a = mkVal(mkFind(MK.latest, region, temp)), b = mkVal(mkFind(MK.prev, region, temp));
    if (a == null || b == null) return '';
    var d = a - b;
    if (Math.abs(d) < 0.05) return '<span class="mini">보합</span>';
    return '<span class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '▲' : '▼') + Math.abs(d).toFixed(1) + '</span>';
  }
  function mkRange(r) {
    if (!r) return '—';
    if (r.n < 2) return '<span class="tag warn">표본 부족</span>';
    return '<b>' + r.rent_avg.toFixed(1) + '</b><span class="mini"> (' + r.rent_low.toFixed(1) + '~' + r.rent_high.toFixed(1) + ' · n=' + r.n + ')</span>';
  }
  function refLast(key, k) {
    var ref = (MK.reference && MK.reference.series) || {};
    var s = ref[key]; if (!s) return null;
    var idx = (s.keys || []).indexOf(k);
    if (idx < 0) return null;
    var vals = s.values[idx] || [];
    for (var i = vals.length - 1; i >= 0; i--) if (vals[i] != null) return { v: vals[i], label: s.labels[i], meta: s };
    return null;
  }
  function srcLine(meta) {
    if (!meta) return '';
    return '<div class="mk-src">' + esc(meta.src || '') + ' · 기준 ' + esc(meta.asOf || '') + ' · ' + esc(meta.grade || '') + '</div>';
  }
  function viewMarket() {
    var meta = MK.meta || {};
    var latest = MK.latest || { rows: [] };
    var nat = mkFind(latest, '전국', '전체');
    var h = head('시장·동향', '권역별 평당 월 임대료는 <b>NBL 임대 리스팅에 적힌 호가를 매일 집계한 참고값</b>이며 확정 시세가 아닙니다(표본 2건 미만은 표본 부족). 공개 출처가 있는 참고 지표(임대료·공실률·캡레이트)와 물류 보도를 함께 보며, 값마다 출처·기준 시점·등급을 붙였습니다.',
      '<span class="asof">' + esc(mkAsOf()) + ' · 매일 06:25 자동 갱신</span>');

    /* 1) 참고 지표(Rsquare 물류 DB) */
    var rRent = (MK.reference && MK.reference.series && MK.reference.series.rent) || null;
    var cards = '';
    [['상온', '평당 임대료'], ['저온', '평당 임대료']].forEach(function (t) {
      var x = refLast('rent', t[0]);
      cards += kpi(t[0] + ' ' + t[1], x ? x.v.toFixed(2) + '<small>만원/평</small>' : '미확인', x ? 'Rsquare ' + esc(x.label) : '출처 확인 중', t[0] === '상온' ? 'gold' : 'blue');
    });
    [['상온', '공실률'], ['저온', '공실률']].forEach(function (t) {
      var x = refLast('vac', t[0]);
      cards += kpi(t[0] + ' ' + t[1], x ? x.v.toFixed(1) + '<small>%</small>' : '미확인', x ? 'Rsquare ' + esc(x.label) : '출처 확인 중', 'green');
    });
    ['수도권', '전국'].forEach(function (r) {
      var x = refLast('cap', r);
      cards += kpi('캡레이트 ' + r, x ? x.v.toFixed(2) + '<small>%</small>' : '미확인', x ? 'Rsquare ' + esc(x.label) : '출처 확인 중', 'amber');
    });
    h += '<div class="kpis">' + cards + '</div>';
    h += '<div class="panel"><header><h2>참고 지표 — 물류센터 시장</h2><span class="sp"></span><span class="muted">공개 출처 값만 · 추정치를 넣지 않았습니다</span></header><div class="body">' +
      '<div class="mini" style="line-height:1.8">출처: ' + esc((MK.reference && MK.reference.meta && MK.reference.meta.source) || 'Rsquare 물류 DB') +
      (rRent ? ' · 기준 ' + esc(rRent.asOf) + ' · ' + esc(rRent.grade) : '') +
      '<br>임대료는 상온·저온 평균, 공실률은 수도권 대형 센터 기준 원본 값입니다. 기준 시점 이후 변동은 반영되지 않았습니다.</div></div></div>';

    /* 2) 권역별 임대료 (NBL 리스팅 집계, 스냅샷 이력) */
    h += '<div class="panel"><header><h2>권역별 평당 월 임대료 <span class="mini">리스팅 호가 집계 · 확정 시세 아님</span></h2><span class="sp"></span><span class="muted">' + esc(latest.asof || '') + ' 집계 · 직전 스냅샷 ' + esc(meta.prev_asof || '없음') + ' · 스냅샷 ' + n(meta.history_count || 1) + '회 누적</span></header>';
    h += '<div class="tbl-wrap"><table class="mkt fx mkt5"><thead><tr><th>권역</th><th>상온</th><th>저온</th><th>전체(온도 미구분 포함)</th><th>직전 대비</th></tr></thead><tbody>';
    (MK.regions || []).forEach(function (r) {
      var a = mkFind(latest, r.name, '상온'), b = mkFind(latest, r.name, '저온'), c = mkFind(latest, r.name, '전체');
      h += '<tr data-mkrow="' + esc(r.name) + '" class="' + (F.mkregion === r.name ? 'sel' : '') + '"><td class="c-name">' + esc(r.name) + '</td>' +
        '<td>' + mkRange(a) + '</td><td>' + mkRange(b) + '</td><td>' + mkRange(c) + '</td>' +
        '<td>' + (mkDelta(r.name, '상온') || '<span class="mini">—</span>') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="body mini" style="line-height:1.8;border-top:1px solid var(--line)">전국 전체 ' + (nat ? '<b>' + nat.rent_avg.toFixed(1) + '만원/평</b> (n=' + nat.n + ')' : '—') +
      ' · ' + esc((meta.method || '')) + '<br>' + esc((meta.excluded && meta.excluded.rule) || '') + ' (' + n((meta.excluded && meta.excluded.count) || 0) + '건 제외)' +
      '<br>' + esc(meta.refresh_note || '') + '</div>';
    h += '</div>';

    /* 3) 캡레이트 — 공개 리서치 거래사례 · 권역/유형 통계
       2026-12-29: 이 리서치 데이터는 tools/nbl_sync/reference_cap_rates.json 에서
       pull_market.py 가 매 실행마다 cap_reference 로 병합한다(재실행해도 사라지지 않음). */
    var CR = (MK && MK.cap_reference) || null;
    var cdeals = (CR && CR.cap_deals) || [];
    var cold = (MK.cap_assets || []);
    var ctotal = cdeals.length + cold.length;
    var tagPub = '<span class="tag tr">공개 리서치</span>';
    h += '<div class="panel"><header><h2>캡레이트</h2><span class="sp"></span><span class="muted">출처 표기 · 권역 평균은 3건 이상일 때만</span></header><div class="body">';
    h += '<div class="mini" style="line-height:1.8">개별 거래사례 <b>' + n(ctotal) + '건</b> = 공개 리서치 ' + n(cdeals.length) + '건(Savills Korea Research &amp; Consultancy, 안양물류센터 매입 시장조사 2026.08.10 p38·p39) + 리츠 공시·보도 ' + n(cold.length) + '건. 권역 평균은 표본 3건 이상일 때만 계산합니다.</div>';

    /* 3-a) 권역 평균 캡레이트 — 표본 3건 이상만 */
    if (CR && (CR.zone_avg || []).length) {
      var zsh = (CR.zone_avg || []).filter(function (z) { return z.display; });
      var zlow = (CR.zone_avg || []).filter(function (z) { return !z.display; });
      h += '<h3 style="margin:14px 0 6px">권역 평균 캡레이트 <span class="mini">공개 리서치 개별 거래사례 ' + n(((CR.all_avg || {}).n) || 0) + '건 단순평균 · 표본 3건 이상만 표시</span></h3>';
      h += '<div class="tbl-wrap" style="max-height:none"><table class="mkt fx mkt4"><thead><tr><th>권역</th><th>표본</th><th>평균 Cap</th><th>범위</th></tr></thead><tbody>';
      zsh.forEach(function (z) {
        h += '<tr><td class="c-name">' + esc(z.zone) + '</td><td>' + n(z.n) + '건</td><td><b>' + Number(z.avg).toFixed(2) + '%</b></td><td class="mini">' + Number(z.min).toFixed(2) + ' ~ ' + Number(z.max).toFixed(2) + '%</td></tr>';
      });
      h += '</tbody></table></div>';
      if (zlow.length) {
        h += '<div class="mini" style="margin-top:4px">표본 3건 미만이라 평균을 내지 않은 권역: ' + zlow.map(function (z) { return '<span class="tag warn">표본 부족</span> ' + esc(z.zone) + ' ' + n(z.n) + '건(' + Number(z.min).toFixed(2) + '%)'; }).join(' · ') + '</div>';
      }
      /* 유형별 */
      if ((CR.type_avg || []).length) {
        h += '<h3 style="margin:14px 0 6px">유형별 캡레이트 <span class="mini">같은 20건 단순평균</span></h3>';
        h += '<div class="tbl-wrap" style="max-height:none"><table class="mkt fx mkt4"><thead><tr><th>유형</th><th>표본</th><th>평균 Cap</th><th>최저~최고</th></tr></thead><tbody>';
        (CR.type_avg || []).forEach(function (t) {
          h += '<tr><td class="c-name">' + esc(t.type) + '</td><td>' + n(t.n) + '건</td><td><b>' + Number(t.avg).toFixed(2) + '%</b></td><td class="mini">' + Number(t.min).toFixed(2) + ' ~ ' + Number(t.max).toFixed(2) + '%</td></tr>';
        });
        if (CR.all_avg) h += '<tr><td class="c-name">전체</td><td>' + n(CR.all_avg.n) + '건</td><td><b>' + Number(CR.all_avg.avg).toFixed(2) + '%</b></td><td class="mini">' + Number(CR.all_avg.min).toFixed(2) + ' ~ ' + Number(CR.all_avg.max).toFixed(2) + '%</td></tr>';
        h += '</tbody></table></div>';
      }
    }

    /* 3-b) 권역별·전국 시장 통계 (문서 원문 값) */
    if (CR && (CR.regional_stats || []).length) {
      var rsMain = (CR.regional_stats || []);
      h += '<h3 style="margin:14px 0 6px">권역별·전국 시장 통계 <span class="mini">문서 원문 값 그대로 · 중앙권은 원문에 수치 없음</span></h3>';
      h += '<div class="tbl-wrap" style="max-height:none"><table class="mkt fx mkt7"><thead><tr><th>구분</th><th>Cap</th><th>평당 매매가</th><th>E.Rent</th><th>거래금액</th><th>기준시점</th><th>출처</th></tr></thead><tbody>';
      rsMain.forEach(function (r) {
        h += '<tr><td class="c-name">' + esc(r.zone || '') + (r.type ? ' <span class="mini">' + esc(r.type) + '</span>' : '') +
            ((r.cap_label || r.note) ? '<span class="sub">' + esc(r.cap_label || '') + (r.cap_label && r.note ? ' · ' : '') + esc(r.note || '') + '</span>' : '') + '</td>' +
          '<td>' + (r.cap_pct != null ? '<b>' + Number(r.cap_pct) + '%</b>' : '<span class="tag warn">수치 없음</span>') + '</td>' +
          '<td class="mini">' + esc(r.price_per_py || '—') + '</td>' +
          '<td class="mini">' + esc(r.e_rent || '—') + '</td>' +
          '<td class="mini">' + (r.volume_eok != null ? n(r.volume_eok) + '억원' + (r.area_man_py != null ? '<span class="sub"> ' + esc(r.area_man_py) + '만평</span>' : '') : '—') + '</td>' +
          '<td class="mini">' + esc(r.asof || '') + '</td>' +
          '<td class="mini">' + esc(r.src || '') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }

    /* 3-d) 개별 거래사례 — 공개 리서치 20건 + 기존 리츠 공시·보도 2건 = 22건 */
    if (ctotal) {
      h += '<h3 style="margin:14px 0 6px">개별 거래사례 <span class="mini">' + n(ctotal) + '건 — 자산별 Cap rate(공개 리서치 20 + 리츠 공시·보도 2)</span></h3>';
      h += '<div class="tbl-wrap" style="max-height:none"><table class="mkt fx mkt10"><thead><tr><th>자산</th><th>권역</th><th>유형</th><th>거래시점</th><th>매매가(억)</th><th>평당(만원)</th><th>연면적(평)</th><th>캡레이트</th><th>구분·등급</th><th>출처</th></tr></thead><tbody>';
      cdeals.forEach(function (d) {
        h += '<tr><td class="c-name">' + esc(d.name || '') + (d.city ? '<span class="sub">' + esc(d.city) + '</span>' : '') + '</td>' +
          '<td class="mini">' + esc(d.zone || '') + '</td><td class="mini">' + esc(d.type || '') + '</td>' +
          '<td class="mini">' + esc(d.deal_date || '') + '</td>' +
          '<td>' + (d.price_eok != null ? n(d.price_eok) : '—') + '</td>' +
          '<td>' + (d.ppp_man != null ? n(d.ppp_man) : '—') + '</td>' +
          '<td>' + (d.area_py != null ? n(d.area_py) : '—') + '</td>' +
          '<td>' + (d.cap_pct != null ? '<b>' + Number(d.cap_pct).toFixed(2) + '%</b>' : '미확인') + (d.note ? '<span class="sub">괴리 주석 ↓</span>' : '') + '</td>' +
          '<td>' + tagPub + '<span class="sub">' + esc(d.grade || '') + '</span></td>' +
          '<td class="mini">' + esc(d.src || '') + '</td></tr>';
      });
      cold.forEach(function (a) {
        h += '<tr><td class="c-name">' + esc(a.name) + '<span class="sub">' + esc(a.region || '') + '</span></td>' +
          '<td class="mini">' + esc(a.region || '') + '</td><td class="mini">—</td>' +
          '<td class="mini">' + esc(a.asof || '') + '</td><td>—</td><td>—</td><td>—</td>' +
          '<td>' + (a.cap != null ? '<b>' + Number(a.cap).toFixed(2) + '%</b>' : esc(a.cap_text || '미확인')) + (a.cap_at_purchase ? '<span class="mini"> (매입시점 ' + a.cap_at_purchase + '%)</span>' : '') + '</td>' +
          '<td><span class="tag">공개 공시·보도</span><span class="sub">' + esc(a.grade || '') + '</span></td>' +
          '<td class="mini">' + esc(a.src || '') + (a.note ? ' · ' + esc(a.note) : '') + '</td></tr>';
      });
      h += '</tbody></table></div>';
      var dn = cdeals.filter(function (d) { return d.note; });
      if (dn.length) h += '<div class="mini" style="line-height:1.7;margin-top:4px">괴리 주석 — ' + dn.map(function (d) { return '<b>' + esc(d.name) + '</b>: ' + esc(d.note); }).join(' / ') + '</div>';
      h += '<div class="mini" style="line-height:1.7;margin-top:4px">개별 거래사례 20건 출처: Savills Korea Research &amp; Consultancy, 안양물류센터 매입 시장조사(2026.08.10) p38(상온 10건)·p39(복합 10건) — 공개 리서치 표 인용값. 기준시점은 각 거래시점(분기).</div>';
    }
    h += '</div></div>';


    /* 3-1) 물류 실거래 — 국토교통부 공장·창고 매매 신고 중 용도 '창고시설'만 (매일 자동 반영) */
    var RTD = window.NBL_RTMS_DEALS || { meta: {}, items: [] };
    var rtItems = (RTD.items || []).slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || ((b.amount_eok || 0) - (a.amount_eok || 0));
    });
    h += '<div class="panel" id="rtmsPanel"><header><h2>물류 실거래 <span class="mini">국토교통부 공장·창고 매매 신고 · 용도 창고시설</span></h2><span class="sp"></span><span class="muted">기준 ' + esc((RTD.meta && RTD.meta.asOf) || '') + ' · 매일 06:10 자동 갱신</span></header><div class="body">';
    if (!rtItems.length) {
      h += '<p class="empty-inline">표시할 물류 실거래가 아직 없습니다.</p>';
    } else {
      h += '<div class="tbl-wrap" style="max-height:none"><table class="mkt fx mkt9"><thead><tr><th>신고일</th><th>소재지</th><th>건물명</th><th>건물면적</th><th>대지면적</th><th>거래금액</th><th>평당</th><th>거래유형</th><th>등급</th></tr></thead><tbody>';
      rtItems.forEach(function (r) {
        h += '<tr><td class="mini">' + esc(r.date || '') + '</td>' +
          '<td class="c-name">' + esc(r.sgg || '') + (r.zone ? '<span class="sub">' + esc(r.zone) + '</span>' : '') + '</td>' +
          '<td>' + (r.name ? esc(r.name) : '<span class="mini">물건명 미확인 (지번 ' + esc(r.jibun || '') + ')</span>') + '</td>' +
          '<td>' + n(Math.round(r.area_sqm || 0)) + '㎡<span class="mini"> ' + n(Math.round(r.area_py || 0)) + '평</span></td>' +
          '<td>' + (r.land_sqm ? n(Math.round(r.land_sqm)) + '㎡' : '<span class="mini">—</span>') + '</td>' +
          '<td><b>' + (r.amount_eok != null ? cD1(r.amount_eok) : '—') + '억원</b></td>' +
          '<td>' + (r.ppp_man != null ? n(Math.round(r.ppp_man)) + '<span class="mini">만원/평</span>' : '—') + '</td>' +
          '<td class="mini">' + esc(r.deal_type || '') + '</td>' +
          '<td class="mini">' + esc(r.grade || '') + (r.name ? ' · ' + esc(r.matchGrade || '') : ' · 지번 마스킹') + '</td></tr>';
      });
      h += '</tbody></table></div>';
      h += '<div class="mini" style="line-height:1.8;border-top:1px solid var(--line)">' + esc((RTD.meta && RTD.meta.rule) || '') +
        '<br>출처: ' + esc((RTD.meta && RTD.meta.source) || '') +
        ((RTD.meta && RTD.meta.sourceUrl) ? ' (<a href="' + esc(RTD.meta.sourceUrl) + '" target="_blank" rel="noopener noreferrer">실거래가 공개시스템 ↗</a>)' : '') +
        ' · 기준 ' + esc((RTD.meta && RTD.meta.asOf) || '') + '</div>';
    }
    h += '</div></div>';

    /* 4-0) 물류 브리핑 — 구조화된 리서치 브리핑 목록(기본 화면).
       누르면 화면 안 모달에서 제목·요약·HTML 본문·출처 목록이 열립니다. */
    var brfs = brfSorted();
    h += '<div class="panel" id="brfPanel"><header><h2>물류 브리핑 <span class="mini">데일리 · 테마별 종합</span></h2><span class="sp"></span><span class="muted">' +
      esc((BRF.meta && BRF.meta.author) || '물류 리서치') + ' · ' + n(brfs.length) + '편 · ' + esc((BRF.meta && BRF.meta.updated_at) || '') + ' 기준</span></header><div class="body">';
    if (!brfs.length) h += '<p class="empty-inline">등록된 물류 브리핑이 아직 없습니다.</p>';
    else h += brfListHTML(brfs);
    h += '<div class="mini" style="margin-top:8px">물류센터·물류 보도만 담습니다. 브리핑을 누르면 화면 안에서 본문이 열립니다.</div></div></div>';

    /* 4) 아티클 — 물류만, 테마별 묶음 + 월별 아카이브(2026-12-25 개편).
       · 기본은 접힘 — 「수집 원문 기사 N건 · 보도 아카이브」를 펼치면 기존 테마·월별 필터가 그대로 동작합니다.
       · 상단: 테마별 요약 카드/칩(건수·최신 날짜·최근 헤드라인 1~2줄) + 테마·월별 필터
       · 테마를 누르면 그 안의 물류 기사 목록이 펼쳐지고, 기사는 화면 안 팝업(원문 링크·갱신 주석)으로 엽니다. */
    var months = (ARTS.meta && ARTS.meta.months) || [];
    var artAll1 = artSorted().map(function (a, i) { return { a: a, i: i, th: artThemeOf(a) }; });
    var monthRows = artAll1.filter(function (r) { return !F.mkmonth || (r.a.published_at || '').slice(0, 7) === F.mkmonth; });
    var tstat = artThemeStats(monthRows);
    var items = monthRows.filter(function (r) { return !F.mktheme || r.th === F.mktheme; });
    var tdef = artThemeDef(F.mktheme);
    h += '<div class="panel" id="artPanel"><header><h2>수집 원문 기사 <span class="mini">물류 보도 · 테마별 묶음 · 월별</span></h2><span class="sp"></span><span class="muted">누적 ' + n((ARTS.items || []).length) + '건 · ' + esc((ARTS.meta && ARTS.meta.updated_at) || '') + ' 수집</span></header><div class="body">';
    h += '<button type="button" class="art-arch-tg' + (F.brfarch ? ' on' : '') + '" data-brfarch="1" aria-expanded="' + (F.brfarch ? 'true' : 'false') + '">' +
      (F.brfarch ? '▾ ' : '▸ ') + '수집 원문 기사 ' + n((ARTS.items || []).length) + '건 · 보도 아카이브' + (F.brfarch ? ' (접기)' : ' (펼치기)') + '</button>';
    h += '<div class="art-arch' + (F.brfarch ? '' : ' hide') + '">';
    h += artThemeCardsHTML(tstat);
    h += '<div class="tools art-filters" style="margin-bottom:8px"><span class="art-flabel">테마</span>' +
      '<button class="chip ' + (!F.mktheme ? 'on' : '') + '" data-mktheme="">전체 ' + n(monthRows.length) + '</button>' +
      ART_THEMES.map(function (T) { return '<button class="chip ' + (F.mktheme === T.k ? 'on' : '') + '" data-mktheme="' + T.k + '">' + esc(T.n) + ' ' + n(tstat[T.k].cnt) + '</button>'; }).join('') + '</div>';
    h += '<div class="tools art-filters" style="margin-bottom:10px"><span class="art-flabel">월별</span><button class="chip ' + (!F.mkmonth ? 'on' : '') + '" data-mkmonth="">전체</button>' +
      months.map(function (m) { return '<button class="chip ' + (F.mkmonth === m ? 'on' : '') + '" data-mkmonth="' + esc(m) + '">' + esc(m) + '</button>'; }).join('') + '</div>';
    h += '<div class="art-scope mini">' + (tdef ? '<b>' + esc(tdef.n) + '</b> · ' + esc(tdef.sub) : '전체 테마') + ' — ' + n(items.length) + '건' + (F.mkmonth ? ' · ' + esc(F.mkmonth) : '') + '</div>';
    if (!items.length) {
      h += '<p class="empty-inline">해당 조건의 수집분이 없습니다. 수집은 append 방식이라 과거 기사도 계속 남습니다.</p>';
    } else {
      h += artListHTML(items);
    }
    h += '</div></div></div>';
    return h;
  }

  /* ── 개략 설계 · 사업수지 ────────────────────────────────────────────────
     사내 개발 사업수지 엔진(개략 가설계 → 사업수지) 구조를 NBL 물류 후보에
     그대로 옮긴 화면입니다. 기준 소스: devcase.js · mass_study.js (2026-12-10
     b48fdcc '개략설계 → 사업수지(공사비·IRR·역산 매입가) 연결 고리').
       · 매스     대지면적 × 건폐율·용적률 → 건축면적·지상 연면적·층수, 목표 연면적 기준 필요 대지
       · 사업수지 사업비 구성 → 수입·NOI → 연도별 현금흐름 → 매입가 조정 → IRR → 가정치 등급
       · 값이 없는 항목은 만들지 않고 '산출 불가'와 사유를 표시합니다(근거 없는 숫자 금지).
       · 등급: 확정(공부·공시·원본) / 실측(도면·산출) / 추정(근거 있는 가정) / 미확인 */
  var PY = 3.305785;
  var RVT = { target: 30000, kind: '', q: '', sort: 'gfa', only: false };
  /* ── 개략 가설계 · 사업수지 — 사내 표준(개략 가설계·사업수지) 기준으로 통일 (2026-12-15) ──────────
     기준 소스 ① 개략 가설계 mass_study.js ② 개발 사업수지 devcase.js ③ 수익형 밸류에이션 valuation.js
     [매스]   건축면적 = 대지 × 건폐율 · 지상 연면적 = 대지 × 용적률
              지하 연면적 = 건축면적 × 0.92 × 지하층수 · 총 연면적 = 지상 + 지하
              지상 층수 = ceil(지상 연면적 ÷ 건축면적) · 전용면적 = 지상 연면적 × 전용률(물류 92%)
              물류 지표 = 유효고 10m · 바닥하중 2.0t/㎡ · 램프(2층 이상) · 도크 수 · 접안장 (mass_study.js 상수)
     [수지]   총사업비 = 토지 + 취득 4.6% + 공사비(총 연면적 × 단가) + 설계 6% + 예비 5%
              수입 = 지상 연면적 × 전용률 × 평당 임대료 × 12 × (1−공실) − 운영비 8% → NOI
              Exit = 1년차 NOI × (1+g) ÷ Exit Cap (매각비용 0.5%)
              IRR 사업(무차입) · 레버리지 IRR(LTV 60%·금리 5.2%·개발기 이자 자본화) · 마진 · NPV
              역산 최대 매입가 = 목표 IRR 이 되는 토지가 (이분법)
     · 값이 없으면 만들지 않고 사유를 표시합니다(근거 없는 숫자 금지).
     · 등급: 확정(공부·공시·원본) / 실측(도면·산출) / 추정(근거 있는 가정) / 미확인 */
  /* 용도지역 프리셋 — 법정 상한(국토계획법 시행령 §84·§85). 실제 한도는 조례·지구단위계획이 더 낮게 정합니다. */
  var ZONE_PRESET = [
    { k: 'gyehoek', n: '계획관리지역(창고)', bcr: 40, far: 120 },
    { k: 'saengsan', n: '생산관리지역', bcr: 40, far: 100 },
    { k: 'bojeon', n: '보전관리지역', bcr: 20, far: 80 },
    { k: 'jayeon', n: '자연녹지지역', bcr: 20, far: 100 },
    { k: 'jayeonboj', n: '자연보전지역', bcr: 20, far: 80 },
    { k: 'ilban', n: '일반공업지역', bcr: 70, far: 350 },
    { k: 'jungong', n: '준공업지역', bcr: 70, far: 400 },
    { k: 'junju', n: '준주거지역', bcr: 70, far: 500 },
    { k: 'ilbancom', n: '일반상업지역', bcr: 80, far: 1300 },
    { k: 'gongup', n: '전용공업지역', bcr: 70, far: 300 }
  ];
  function zonePresetOf(k) { for (var i = 0; i < ZONE_PRESET.length; i++) if (ZONE_PRESET[i].k === k) return ZONE_PRESET[i]; return null; }
  function zoneKeyText(s) {
    s = String(s || '');
    if (/계획관리/.test(s)) return 'gyehoek';
    if (/생산관리/.test(s)) return 'saengsan';
    if (/보전관리/.test(s)) return 'bojeon';
    if (/자연녹지/.test(s)) return 'jayeon';
    if (/자연보전/.test(s)) return 'jayeonboj';
    if (/일반공업/.test(s)) return 'ilban';
    if (/준공업/.test(s)) return 'jungong';
    if (/준주거/.test(s)) return 'junju';
    if (/일반상업/.test(s)) return 'ilbancom';
    if (/전용공업/.test(s)) return 'gongup';
    return '';
  }
  /* 물류센터 실무 지표 — mass_study.js LOGI 와 같은 값(램프 1:10·유효폭 7.5m+1.5m·도크피치 3.8m·접안장 32m·유효고 10m·바닥하중 2.0t/㎡) */
  var LOGI = { clearH: 10, floorLoad: 2.0, slope: 10, rampW: 7.5, rampShoulder: 1.5, dockPitch: 3.8, apronD: 32, dockPerDay: 15, m2PerTruck: 150, usablePerim: 0.45 };
  var PARK_SLOT_M2 = 400;   /* 주차장법 시행령 별표1 — 창고 400㎡당 1대(서울 조례 267㎡) */
  var CASE = {
    build: {
      '상온': { v: 525, src: '물류센터 상온 450~600만원/평 중앙값 — Newmark 1H26(valuation.js 단가 주석)', grade: '추정(근거)' },
      '저온': { v: 850, src: '물류센터 저온 700~1,000만원/평 중앙값 — Newmark 1H26(valuation.js 단가 주석)', grade: '추정(근거)' }
    },
    profiles: [{ k: '코어 앤 코어플러스', irr: 10.0 }, { k: '밸류애드', irr: 12.0 }, { k: '오퍼튜닉', irr: 18.0 }],
    acqPct: 4.6, designPct: 6, reservePct: 5, opexPct: 8, effPct: 92,
    devYears: 2, holdYears: 5, growthPct: 2, stabMonths: 12,
    ltv: 60, finRate: 5.2, exitCostPct: 0.5, basement: 0, fh: 10
  };
  function cN(v) { return isFinite(v) ? n(Math.round(v)) : '—'; }
  function cD1(v) { return isFinite(v) ? (Math.round(v * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) : '—'; }
  function cD2(v) { return isFinite(v) ? (Math.round(v * 100) / 100).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : '—'; }
  /* 등급 표기 — 미확인·확인(공부·시트)·확정(법령·원본)·실측·산출·추정을 화면 배지로 줄입니다. */
  function gradeTag(g) {
    var s = String(g || '미확인');
    var u = s.replace(/미확인/g, '');
    var tag = function (cls, tx) { return '<span class="gr ' + cls + '" title="' + esc(s) + '">' + tx + '</span>'; };
    if (/확정/.test(u)) return tag('ok', '확정');
    if (/^확인|확인\(|확인(공부|DB|시트)/.test(s)) return tag('ok', '확인');
    if (/실측/.test(u)) return tag('mes', '실측');
    if (/산출/.test(u)) return tag('mes', '산출');
    if (/추정|가정/.test(u)) return tag('est', '추정');
    if (/직접입력/.test(u)) return tag('est', '직접');
    return tag('unk', '미확인');
  }

  /* ── 모집단: 베스타스 19건 + 물류 물건 + 개발·인허가(물류) + 후보 부지 ──
     대지·연면적 중 하나라도 있는 건만 올립니다. 값이 없으면 매스 '산출 불가'. */
  var RVIDX = null, RVIDN = 0;
  function numFromM2(s) {
    var m = String(s || '').match(/([\d,]+(?:\.\d+)?)\s*㎡/);
    return m ? (parseFloat(m[1].replace(/,/g, '')) / PY) : null;
  }
  /* 대지면적 — land 필드(대지 …평) → scale 안의 '대지 …' 순서로 읽습니다. */
  function landOfRec(x) {
    var t = String((x && (x.land || '')) || '') || String((x && x.zone_daeji) || '');
    var m = t.match(/([\d,]+(?:\.\d+)?)\s*평/);
    if (m) return parseFloat(m[1].replace(/,/g, ''));
    var l2 = numFromM2(t);
    if (l2 > 0) return l2;
    var sc = String((x && x.scale) || '');
    if (!/대지/.test(sc)) return null;
    var seg = sc.split('대지')[1] || '';
    var m2 = seg.match(/([\d,]+(?:\.\d+)?)\s*평/);
    if (m2) return parseFloat(m2[1].replace(/,/g, ''));
    var l3 = numFromM2(seg);
    return l3 > 0 ? l3 : null;
  }
  /* 적용 용적률 — zone_far_applied('218%(적용)') 처럼 확인된 값만 숫자로 뽑습니다. */
  function pctOf(s) { var m = String(s || '').match(/([\d.]+)\s*%/); return m ? +m[1] : null; }
  function rvPop() {
    var cnt = (M.all('props').length + M.all('dev').length + M.all('mpl').length + VITEMS.length);
    if (RVIDX && RVIDN === cnt) return RVIDX;
    var out = [];
    VITEMS.forEach(function (x) {
      var ms = massOf(x) || {};
      out.push({
        key: 'vestas:' + x.no, t: 'vestas', id: String(x.no), x: x,
        name: x.name, region: x.region, address: x.address, kind: '3트랙 후보',
        land: (+x.land_py || +ms.land_py || 0) || null,
        gfa: (+x.gfa_py || +ms.cap_gfa_py || +x.existing_py || 0) || null,
        existing: +ms.existing_py || 0, bcr: ms.bcr != null ? +ms.bcr : null, far: ms.far != null ? +ms.far : null,
        msBasis: '후보 데이터 적용 값' + (ms.src ? ' — ' + ms.src : ''), msGrade: ms.grade || '',
        zone: (x.zone && (x.zone.zone || x.zone.use_zone)) || '', zoneCls: (x.zone && x.zone.cls) || '',
        zoneGrade: (x.zone && x.zone.grade) || '미확인', temp: x.temp || '', ms: ms,
        grade: ms.grade || x.grade || '미확인', verdict: x.verdict || ''
      });
    });
    M.all('props').forEach(function (x) {
      if (!(+x.size_py > 0)) return;
      out.push({ key: 'props:' + x.id, t: 'props', id: x.id, x: x, name: x.name, region: x.region, address: x.address, kind: '물류 물건',
        land: landOfRec(x),
        gfa: +x.size_py, existing: +x.size_py,
        bcr: pctOf(x.zone_bcr) || pctOf(x.bcr), far: pctOf(x.zone_far_applied),
        msBasis: x.zone_far_applied ? '적용 용적률 ' + x.zone_far_applied + (x.zone_src ? ' — ' + x.zone_src : '') : '',
        msGrade: x.zone_far_applied ? '확인(공부)' : '',
        zone: x.zone || '', zoneCls: x.zone_cls || '',
        zoneGrade: x.zone_src ? '확인(' + String(x.zone_src).slice(0, 24) + ')' : '미확인',
        temp: (/저온/.test(String(x.scale)) ? '저온' : (/상온/.test(String(x.scale)) ? '상온' : '')),
        ms: null, grade: '확인(DB 규모 표기)', verdict: x.status || '' });
    });
    M.all('dev').forEach(function (x) {
      if (!/창고|물류/.test(String(x.name || '') + ' ' + String(x.use || '') + ' ' + String(x.grp || ''))) return;
      var l = numFromM2(x.land);
      out.push({ key: 'dev:' + x.id, t: 'dev', id: x.id, x: x, name: x.name, region: x.region, address: x.address, kind: '개발(인허가)',
        land: l || landOfRec(x), gfa: +x.size_py || null, existing: +x.size_py || 0,
        bcr: pctOf(x.zone_bcr) || pctOf(x.bcr), far: pctOf(x.zone_far_applied),
        zone: x.zone || '', zoneCls: /계획관리/.test(String(x.zone || '')) ? '계획관리' : '', zoneGrade: '확인(건축HUB)',
        temp: '', ms: null, grade: '확인(건축HUB)', verdict: x.stage || x.status || '' });
    });
    M.all('mpl').forEach(function (x) {
      if (!(+x.size_py > 0)) return;
      out.push({ key: 'mpl:' + x.id, t: 'mpl', id: x.id, x: x, name: x.name, region: x.region, address: x.address, kind: '후보 부지',
        land: +x.size_py, gfa: null, existing: 0,
        bcr: pctOf(x.zone_bcr) || pctOf(x.bcr), far: pctOf(x.zone_far_applied),
        zone: x.zone || '', zoneCls: /계획관리/.test(String(x.zone || '')) ? '계획관리' : '', zoneGrade: '미확인',
        temp: '', ms: null, grade: '확인(DB 규모 표기)', verdict: x.status || '' });
    });
    RVIDX = out; RVIDN = cnt;
    return out;
  }
  function candOf(t, id) {
    var list = rvPop();
    for (var i = 0; i < list.length; i++) if (list[i].t === t && String(list[i].id) === String(id)) return list[i];
    return null;
  }

  /* ── 매스 계산 — 대지 · 건폐/용적 · 목표 연면적 ──────────────────────
     건폐·용적이 데이터에 없으면 계획관리지역(40%/120%)만 가정합니다.
     이 값은 후보 데이터(mass_study)가 이미 쓰던 가정과 같은 기준입니다. 근거 없는 다른 용도지역은 산출하지 않습니다. */
  /* 후보별 매스 입력값(건폐·용적·지하·전용률·층고·용도지역) — 화면에서 고친 값만 기억합니다. */
  function msOv(c) { return (F.msOv && c && F.msOv[c.key]) || {}; }
  function rvMass(c, target) {
    target = +target || 30000;
    var ov = msOv(c);
    var zoneKey = ov.zone || c.zoneKey || zoneKeyText(String(c.zone || '') + ' ' + String(c.zoneCls || ''));
    var pre = zonePresetOf(zoneKey);
    var zChosen = !!ov.zone;           /* 화면에서 용도지역을 고른 경우 — 그 지역 법정 상한을 우선 */
    var bcr = ov.bcr != null ? +ov.bcr : ((zChosen && pre) ? pre.bcr : (c.bcr != null ? +c.bcr : (pre ? pre.bcr : null)));
    var far = ov.far != null ? +ov.far : ((zChosen && pre) ? pre.far : (c.far != null ? +c.far : (pre ? pre.far : null)));
    var o = {
      target: target, land: +(c.land || 0), bcr: bcr, far: far, basis: '', grade: c.grade || '미확인', gates: [],
      zoneKey: zoneKey, zoneName: pre ? pre.n : '', direct: !!(ov.bcr != null || ov.far != null)
    };
    if (o.direct) { o.basis = '직접 입력(화면)'; o.grade = '직접입력'; }
    else if (zChosen && pre) { o.basis = pre.n + ' 법정 상한(국토계획법 시행령 §84·§85)'; o.grade = '추정(가정)'; }
    else if (c.bcr != null && c.far != null) { o.basis = c.msBasis || '후보 데이터 적용 값(건축HUB·토지이음)'; o.grade = c.msGrade || c.grade || '확인'; }
    else if (c.far != null && pre) { o.basis = '용적률 ' + cD1(c.far) + '%(공부·DB 적용값) · 건폐 ' + cD1(pre.bcr) + '%(' + pre.n + ' 가정)'; o.grade = '확인(적용 용적률)·추정(건폐)'; }
    else if (pre) { o.basis = pre.n + ' 법정 상한(국토계획법 시행령 §84·§85)'; o.grade = '추정(가정)'; }
    if ((bcr == null || far == null) && /계획관리/.test(String(c.zone || '') + ' ' + String(c.zoneCls || ''))) {
      o.bcr = 40; o.far = 120; bcr = 40; far = 120;
      o.basis = '계획관리지역 40% / 창고 120% (후보 데이터와 같은 가정)'; o.grade = '추정(가정)';
    }
    if (!(o.land > 0)) o.gates.push('대지면적 미확인');
    if (!(far > 0)) o.gates.push('용도지역·용적률 미확인 — 법정 상한을 적용하지 않았습니다');
    if (!(bcr > 0)) o.gates.push('건폐율 미확인 — 건축면적·층수를 낼 수 없습니다');
    if (o.gates.length) return o;

    /* 매스 — mass_study.js 와 같은 순서 */
    o.buildPy = o.land * bcr / 100;                       /* 건축면적 */
    o.gfaPy = o.land * far / 100;                          /* 지상 연면적 */
    o.basePy = o.buildPy * 0.92;                           /* 지하층당 바닥면적(외곽·램프 제외) */
    o.basement = ov.basement != null ? Math.max(0, Math.min(8, Math.round(+ov.basement)))
      : ((c.ms && c.ms.basement != null) ? Math.max(0, Math.min(8, Math.round(+c.ms.basement))) : +CASE.basement);
    o.basementPy = o.basePy * o.basement;
    o.totalGfaPy = o.gfaPy + o.basementPy;
    o.floors = Math.ceil(o.gfaPy / Math.max(1, o.buildPy));
    o.fh = ov.fh != null ? +ov.fh : CASE.fh;
    o.heightM = o.floors * o.fh + o.basement * 4;
    o.effPct = ov.eff != null ? +ov.eff : CASE.effPct;
    o.effPy = o.gfaPy * o.effPct / 100;
    o.parkSlots = Math.floor(o.gfaPy * PY / PARK_SLOT_M2);
    o.needLand = target / (far / 100);
    o.achv = o.gfaPy / target * 100;
    o.short = o.gfaPy - target;
    o.existing = +(c.existing || 0);
    o.expand = o.existing > 0 ? Math.max(0, o.gfaPy - o.existing) : 0;

    /* 물류센터 지표 — 2층 이상이면 램프·도크를 함께 계산(mass_study.js LOGI) */
    var side = Math.sqrt(o.buildPy * PY);
    var rampNeeded = o.floors >= 2;
    var rampLen = Math.ceil(o.fh * 100 / LOGI.slope);
    var rampW = LOGI.rampW + LOGI.rampShoulder;
    var perim = 4 * side, usable = perim * LOGI.usablePerim;
    var docksPerim = Math.floor(usable / LOGI.dockPitch);
    var trucks = Math.round(o.buildPy * PY * o.floors / LOGI.m2PerTruck);
    var docksFlow = Math.ceil(trucks / LOGI.dockPerDay);
    var docks = Math.max(1, Math.min(docksFlow, Math.max(1, docksPerim)));
    o.logi = {
      clearH: LOGI.clearH, floorLoad: LOGI.floorLoad, rampNeeded: rampNeeded,
      rampType: !rampNeeded ? '불필요(1층)' : (o.floors >= 4 ? '나선형 램프' : (o.floors === 2 ? '외부 직선 경사로' : '외부 경사로 + 내부 램프')),
      rampLen: rampLen, rampW: rampW, rampPy: rampNeeded ? rampLen * rampW * Math.max(1, o.floors - 1) / PY : 0,
      docks: docks, docksPerim: docksPerim, docksFlow: docksFlow, trucks: trucks,
      apronPy: docks * LOGI.dockPitch * LOGI.apronD / PY, perimLimited: docksFlow > docksPerim
    };
    o.cap = o.gfaPy;                 /* 호환: 용적 상한 = 지상 연면적 */
    o.footprint = o.buildPy;
    return o;
  }
  /* 지도 설명장·개략 패널 공용 — 매스 요약 + 막대(목표선 반응)
     사내 표준 개략 가설계와 같은 순서: 용도지역·건폐/용적 입력 → 건축면적·지상/지하 연면적 → 층수·전용면적·물류 지표 */
  function rvMassBlock(c, target) {
    var m = rvMass(c, target || RVT.target);
    var ov = msOv(c);
    var curZone = ov.zone || m.zoneKey || '';
    var h = '<section class="vsec"><h4>개략설계 매스 <span class="mini">표준 개략 가설계 · 목표 연면적 ' + cN(m.target) + '평</span></h4>';
    h += '<div class="case-ctl mszone"><label>용도지역</label>' +
      '<select data-mszone="' + esc(c.key) + '">' +
      '<option value=""' + (!curZone ? ' selected' : '') + '>미확인 — 확인된 값만 적용</option>' +
      ZONE_PRESET.map(function (z) { return '<option value="' + z.k + '"' + (curZone === z.k ? ' selected' : '') + '>' + esc(z.n) + ' · 건폐 ' + z.bcr + '%/용적 ' + cD1(z.far) + '%</option>'; }).join('') +
      '</select>' +
      '<input type="number" step="1" min="1" max="100" data-msbcr="' + esc(c.key) + '" value="' + (m.bcr != null ? m.bcr : '') + '" placeholder="건폐%">' +
      '<input type="number" step="5" min="1" max="2500" data-msfar="' + esc(c.key) + '" value="' + (m.far != null ? m.far : '') + '" placeholder="용적%">' +
      '<label class="mini">지하</label><input type="number" step="1" min="0" max="8" data-msbase="' + esc(c.key) + '" value="' + (m.basement != null ? m.basement : CASE.basement) + '" title="지하층수">' +
      '<span class="mini">층</span><span class="sp"></span>' +
      '<span class="mini">' + (m.basis ? esc(m.basis) + ' ' + gradeTag(m.grade) : '용도지역 미확인') + '</span></div>';
    if (m.gates.length) {
      h += '<div class="case-gate">⛔ <b>매스 산출 불가</b> — ' + esc(m.gates.join(' · ')) + '</div>';
      return h + '<p class="case-note">대지면적과 용도지역(건폐·용적)이 입력되면 이 자리에 건축면적·지상·지하 연면적·층수·전용면적이 계산됩니다.</p></section>';
    }
    var rows = [];
    if (m.existing) rows.push({ k: '기존 연면적', v: m.existing, c: '#94a3b8', t: cN(m.existing) + '평' });
    if (m.buildPy) rows.push({ k: '건축면적', v: m.buildPy, c: '#2f6fed', t: cN(m.buildPy) + '평' });
    rows.push({ k: '지상 연면적', v: m.gfaPy, c: '#0f766e', t: cN(m.gfaPy) + '평' });
    if (m.basementPy) rows.push({ k: '지하 연면적', v: m.basementPy, c: '#8b5cf6', t: cN(m.basementPy) + '평' });
    rows.push({ k: '목표 연면적', v: m.target, c: '#b08d3f', t: cN(m.target) + '평' });
    h += vBar(rows, m.target);
    h += '<div class="vkv">';
    function rw(k, v, cls) { if (v) h += '<div class="vr2"><span>' + k + '</span><b class="' + (cls || '') + '">' + esc(v) + '</b></div>'; }
    rw('대지면적', cN(m.land) + '평 (' + cN(m.land * PY) + '㎡)');
    rw('건폐·용적', '건폐 ' + cD1(m.bcr) + '% · 용적 ' + cD1(m.far) + '%');
    rw('건축면적(1층)', cN(m.buildPy) + '평 (' + cN(m.buildPy * PY) + '㎡)');
    rw('지상 연면적', cN(m.gfaPy) + '평 · 지상 ' + cN(m.floors) + '층', 'ok');
    rw('지하 연면적', m.basement ? cN(m.basementPy) + '평 · 지하 ' + m.basement + '층' : '없음(지하 0층)');
    rw('총 연면적(지하 포함)', cN(m.totalGfaPy) + '평 — 사업수지 공사비 기준');
    rw('건물 높이(개략)', cN(m.heightM) + 'm (층고 ' + cD1(m.fh) + 'm)');
    rw('전용면적(임대 기준)', cN(m.effPy) + '평 (전용률 ' + cD1(m.effPct) + '%)');
    /* 3만 평 판정 줄이 따로 있는 후보는 판정을 위 블록에 한 번만 씁니다(판정 기준이 달라 숫자가 갈리지 않게). */
    if (!(c.x && c.x.judge)) {
      rw('목표 대비', cD1(m.achv) + '% · ' + (m.short >= 0 ? '충족 +' + cN(m.short) + '평' : '미달 ' + cN(Math.abs(m.short)) + '평'), m.short >= 0 ? 'ok' : 'bad');
      rw('목표에 필요한 대지', cN(m.needLand) + '평' + (m.needLand > m.land ? ' (보유보다 ' + cN(m.needLand - m.land) + '평 부족)' : ' (보유 대지로 충족)'), m.needLand > m.land ? 'bad' : 'ok');
    }
    if (m.existing) rw('증축 여지', cN(m.expand) + '평');
    h += '</div>';
    /* 물류센터 지표 — mass_study.js 와 같은 상수로 계산 */
    var lg = m.logi || {};
    h += '<div class="case-sub">물류센터 지표 <span>(개략)</span></div><div class="vkv">';
    rw('유효고 · 바닥하중', cD1(lg.clearH) + 'm · ' + cD1(lg.floorLoad) + 't/㎡');
    rw('차량 램프', lg.rampNeeded ? esc(lg.rampType) + ' · 경사 ' + LOGI.slope + '% · 길이 ' + cN(lg.rampLen) + 'm · 램프 면적 ' + cN(lg.rampPy) + '평' : '불필요(1층)');
    rw('도크 수', cN(lg.docks) + '대 (둘레 기준 ' + cN(lg.docksPerim) + ' · 물동량 기준 ' + cN(lg.docksFlow) + (lg.perimLimited ? ' — 둘레 제약' : '') + ')');
    rw('접안장(에이프런)', cN(lg.apronPy) + '평 (도크 × 3.8m × 32m)');
    rw('법정 주차(창고)', cN(m.parkSlots) + '대 (400㎡당 1대)');
    h += '</div>';
    h += '<p class="case-note">건폐·용적 근거: ' + esc(m.basis || '미확인') + ' ' + gradeTag(m.grade) + ' · 물류 지표는 mass_study.js 기본 상수(유효고 10m·바닥하중 2.0t/㎡·램프 1:10·도크 3.8m·접안장 32m)를 적용한 개략치입니다. 초기 사업성검토용이며 인허가·실시설계 도면이 아닙니다.</p>';
    return h + '</section>';
  }

  /* ── 사업수지 입력 ───────────────────────────────────────────────────
     임대료는 nbl_market.js 권역값(표본 2건 이상)만 씁니다. 표본이 부족하면 숫자를 만들지 않습니다. */
  function mktRegionOf(c) {
    var s = String((c.region || '') + ' ' + (c.address || ''));
    if (/이천|광주/.test(s)) return '이천·광주';
    if (/안성|평택|오산/.test(s)) return '안성·평택';
    if (/용인|화성|성남|수원|하남|남양주|구리|안양|군포|의왕|과천|광명/.test(s)) return '수도권 동남';
    if (/안산|시흥|인천|김포|부천|고양|파주/.test(s)) return '수도권 서부';
    if (/진천|음성|천안|아산|청주|충주/.test(s)) return '충청';
    if (/김해|양산|부산|창원|대구|칠곡|구미/.test(s)) return '영남';
    if (/익산|전주|광주|군산|여수/.test(s)) return '호남';
    if (/춘천|원주|강릉/.test(s)) return '중부·춘천';
    return '';
  }
  function refLast(key, k) {
    var ref = (MK.reference && MK.reference.series) || {}, s = ref[key];
    if (!s) return null;
    var idx = (s.keys || []).indexOf(k);
    if (idx < 0) return null;
    var vals = s.values[idx] || [];
    for (var i = vals.length - 1; i >= 0; i--) if (vals[i] != null) return { v: vals[i], label: (s.labels || [])[i], meta: s };
    return null;
  }
  function caseInp(c) {
    var temp = (/저온/.test(String(c.temp || '')) && !/상온/.test(String(c.temp || ''))) ? '저온' : '상온';
    var mixed = /상온/.test(String(c.temp || '')) && /저온/.test(String(c.temp || ''));
    var m = rvMass(c, RVT.target);
    var site = +(c.land || 0);
    var msOk = !m.gates.length;
    /* 표준 규칙 — 규모는 목표치가 아니라 대지×용적률에서 나옵니다.
       다만 이미 지어진 자산(기존 연면적이 용적 상한의 50% 이상)은 신축이 아니라
       기보유 자산으로 보고 공사비를 넣지 않습니다(수익형 밸류에이션). */
    var gfaPy = msOk ? m.gfaPy : (+(c.gfa || 0));
    var totalPy = msOk ? m.totalGfaPy : gfaPy;
    /* 물류 물건(보유 자산)은 지어진 건물 기준 수익형으로, 개발 후보(3트랙·인허가·부지)는
       대지×용적률 신축으로 봅니다. 기존 연면적이 용적 상한에 근접한 경우도 신축으로 보지 않습니다. */
    var built = (c.t === 'props' && m.existing > 0) || (msOk && m.existing > 0 && m.existing >= m.gfaPy * 0.5);
    var mode = built ? '기존' : (msOk ? '신축' : '기존');
    if (built) { gfaPy = m.existing; totalPy = m.existing; }
    var rg = mktRegionOf(c);
    var mk = rg ? mkFind(MK.latest, rg, temp) : null;
    var rent = (mk && mk.n >= 2) ? Math.round(mk.rent_avg * 10000) : 0;
    var vac = refLast('vac', temp), capr = refLast('cap', '수도권');
    var build = CASE.build[temp];
    var o = {
      c: c, m: m, temp: temp, mixed: mixed, mode: mode, site: site,
      gfaPy: gfaPy, totalPy: totalPy, basementPy: msOk ? m.basementPy : 0, floors: msOk ? m.floors : null,
      effPct: msOk ? m.effPct : CASE.effPct,
      region: rg, rentRow: mk, rent: rent, vacPct: vac ? vac.v : null, vacMeta: vac,
      capPct: capr ? capr.v : null, capMeta: capr,
      buildCost: (mode === '기존' ? 0 : build.v), buildMeta: build,
      acqPct: CASE.acqPct, designPct: CASE.designPct, reservePct: CASE.reservePct,
      opexPct: CASE.opexPct, devYears: CASE.devYears, holdYears: CASE.holdYears, growthPct: CASE.growthPct, stabMonths: CASE.stabMonths,
      ltv: CASE.ltv, finRate: CASE.finRate, exitCostPct: CASE.exitCostPct,
      gates: []
    };
    if (!(o.gfaPy > 0)) o.gates.push('연면적 미확인(대지·용적률 또는 기존 연면적이 없음)');
    if (mode === '신축' && !(o.buildCost > 0)) o.gates.push('공사비 단가(만원/평) 미입력 — 수지 산출 불가');
    if (!o.rent) o.gates.push((rg ? rg + ' ' + temp : '권역 미확인') + ' 임대료 ' + (mk ? '표본 ' + mk.n + '건 — 표본 부족(2건 미만)' : '집계 없음') + ' — 임의값을 넣지 않아 산출하지 않습니다');
    if (!(o.capPct > 0)) o.gates.push('Exit Cap 미확인');
    return o;
  }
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
  function caseModel(o, land) {
    land = +land || 0;
    var leasable = o.gfaPy * o.effPct / 100;                 /* 임대면적 = 지상 연면적 × 전용률 */
    var gross = leasable * o.rent * 12 / 1e8;
    var egi = gross * (1 - (o.vacPct || 0) / 100);
    var opex = egi * o.opexPct / 100;
    var noi = egi - opex;
    var acq = land * o.acqPct / 100;
    var build = o.totalPy * o.buildCost / 1e4;                /* 공사비 = 총 연면적(지하 포함) × 단가 */
    var design = build * o.designPct / 100, reserve = build * o.reservePct / 100;
    var cost = land + acq + build + design + reserve;
    var Td = Math.max(1, Math.round(o.devYears)), H = Math.max(1, Math.round(o.holdYears));
    var g = o.growthPct / 100, cf = [], opYears = [], exitVal = NaN, netSale = 0;
    cf[0] = -(land + acq);
    for (var y = 1; y <= Td; y++) cf[y] = -(build + design + reserve) / Td;
    var stab = Math.max(0, Math.min(36, o.stabMonths)) / 12;
    for (var hh = 1; hh <= H; hh++) {
      var noiY = noi * Math.pow(1 + g, hh - 1);
      if (hh === 1 && stab > 0) noiY *= Math.max(0, 1 - stab * 0.5);
      opYears.push(noiY); cf[Td + hh] = noiY;
    }
    exitVal = opYears[H - 1] * (1 + g) / (o.capPct / 100);
    netSale = exitVal * (1 - o.exitCostPct / 100);
    cf[Td + H] += netSale;
    var sum = 0; for (var q = 0; q < cf.length; q++) sum += cf[q];
    /* 레버리지 — devcase.js 단순 원금만기 모델(개발기 이자 자본화) */
    var debt = cost * o.ltv / 100, equity = cost - debt, eqIrr = NaN, eqCf = [], devInterest = 0;
    var intY = debt * (o.finRate / 100);
    if (equity > 0) {
      devInterest = intY * Td;
      eqCf[0] = -equity;
      for (var k2 = 1; k2 <= Td; k2++) eqCf[k2] = 0;
      for (var h2 = 1; h2 <= H; h2++) eqCf[Td + h2] = (opYears[h2 - 1] || 0) - intY;
      eqCf[Td + H] = (eqCf[Td + H] || 0) + netSale - debt - devInterest;
      eqIrr = irrOf(eqCf);
    }
    return {
      land: land, acq: acq, build: build, design: design, reserve: reserve, cost: cost,
      gross: gross, egi: egi, opex: opex, noi: noi, leasable: leasable,
      cf: cf, irr: irrOf(cf), profit: sum, npv: npvOf(cf, 12), exitVal: exitVal, netSale: netSale,
      landPerPy: o.site > 0 ? land * 1e4 / o.site : NaN,
      costPerPy: o.totalPy > 0 ? cost * 1e4 / o.totalPy : NaN,
      buildPerPy: o.totalPy > 0 ? build * 1e4 / o.totalPy : NaN,
      goiCap: cost > 0 ? noi / cost * 100 : NaN,
      margin: cost > 0 ? sum / cost * 100 : NaN,
      debt: debt, equity: equity, devInterest: devInterest, eqIrr: eqIrr,
      coc: (equity > 0 && opYears.length) ? (opYears[0] - intY) / equity * 100 : NaN,
      dscr: intY > 0 ? (opYears[0] || 0) / intY : NaN,
      Td: Td, H: H
    };
  }
  function npvOf(cf, ratePct) {
    var s = 0, r = ratePct / 100;
    for (var t = 0; t < cf.length; t++) s += cf[t] / Math.pow(1 + r, t);
    return s;
  }
  function caseSolve(o, target) {
    if (o.gates.length) return { v: NaN, why: o.gates[0] };
    /* 상한을 임대수입이 아니라 토지가(평당 2,000만원)로 잡습니다 —
       임대수입 기준 상한은 3만평급에서 금방 목표를 넘겨 역산이 상한에 붙습니다. */
    var lo = 1, hi = Math.max(500, o.totalPy * 2000 / 1e4);   /* lo=1억: 공사비가 없는 기존 자산도 IRR이 정의되게 */
    var f = function (L) { return caseModel(o, L).irr; };
    var fHi = f(hi);
    if (!isFinite(fHi)) return { v: NaN, why: '수입 가정으로 IRR 계산 불가' };
    if (fHi > target) return { v: hi, why: '상한까지 목표를 넘음' };
    var fLo = f(lo);
    if (!isFinite(fLo)) return { v: NaN, why: '공사비·수입 가정 미입력' };
    if (fLo < target) return { v: NaN, why: '공사비 대비 수입이 목표 수익률에 못 미침 — 이 조건에서는 지불 가능 매입가가 없습니다' };
    for (var i = 0; i < 120; i++) {
      var mid = (lo + hi) / 2;
      if (f(mid) >= target) lo = mid; else hi = mid;
    }
    return { v: (lo + hi) / 2, why: '' };
  }
  /* 후보에 공개 가격이 있으면 그 값을 매입가 기본값으로, 없으면 역산값 */
  function candPrice(c) {
    var x = c.x || {}, now = x.price_now || [];
    var pref = [/호가/, /최저/, /검토가/, /감정/];
    for (var pi = 0; pi < pref.length; pi++) {
      for (var i = 0; i < now.length; i++) {
        if (now[i].eok && pref[pi].test(now[i].kind)) return { v: +now[i].eok, label: now[i].kind + ' ' + now[i].text, src: now[i].src, grade: now[i].grade };
      }
    }
    var deals = x.deals || [];
    for (var j = deals.length - 1; j >= 0; j--) if (deals[j].eok && /매매/.test(deals[j].type)) return { v: +deals[j].eok, label: '최근 거래가 ' + deals[j].text + ' (' + deals[j].date + ')', src: deals[j].src, grade: deals[j].grade };
    /* 물류 물건 DB의 가격란 — 성격(매입가·호가·감정가)을 함께 보여 주고, 성격이 다르면 합치지 않습니다. */
    var ps = String(x.price || '');
    var pm = ps.match(/([\d,]+(?:\.\d+)?)\s*억/);
    if (pm) return { v: +String(pm[1]).replace(/,/g, ''), label: 'DB 가격란 — ' + ps.slice(0, 42), src: '물류 물건 DB 가격 표기', grade: '확인(DB 표기)' };
    return null;
  }
  function caseLandFor(c, o, target) {
    if (F.dcLand[c.key] != null) return { v: +F.dcLand[c.key], label: '직접 입력', src: '사용자 입력', grade: '직접입력' };
    var pr = candPrice(c);
    if (pr) return pr;
    var sv = caseSolve(o, target);
    return isFinite(sv.v) ? { v: Math.round(sv.v), label: '역산값(목표 ' + cD1(target) + '%)', src: '목표 IRR 역산', grade: '추정(역산)' } : { v: 0, label: '미확인', src: '', grade: '미확인' };
  }

  /* ── 사업수지 화면 ─────────────────────────────────────────────────
     o.compact = 지도 설명장 요약 / 미지정 = 개략 설계 전체 */
  function caseHTML(c, opt) {
    opt = opt || {};
    var target = +(F.dcTgt[c.key] || 12);
    var inp = caseInp(c);
    var landInfo = caseLandFor(c, inp, target);
    var m = inp.gates.length ? null : caseModel(inp, landInfo.v);
    var sv = inp.gates.length ? { v: NaN, why: inp.gates[0] } : caseSolve(inp, target);
    var h = '<section class="' + (opt.compact ? 'vsec' : 'case-block') + '">';
    if (!opt.compact) h += '<h3>사업수지 <span class="mini">사내 표준 사업수지 — 사업비 · NOI · Exit Cap · IRR · 역산 매입가</span></h3>';

    if (inp.gates.length) {
      h += '<div class="case-gate">⛔ <b>사업수지 산출 불가</b><br><span>' + esc(inp.gates.join(' · ')) + '</span></div>';
      h += '<p class="case-note">입력이 없는 항목은 값을 만들지 않습니다. 위 사유가 해소되면(예: 대지면적·용도지역 확인, 권역 임대료 표본 확보) 같은 자리에서 계산됩니다.</p>';
      return h + '</section>';
    }
    var unk = 0;
    /* KPI — 사내 표준 사업수지와 같은 6개 */
    h += '<div class="case-kpis">';
    function kp(k, v, s, cls) { h += '<div class="case-kpi ' + (cls || '') + '"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="s">' + esc(s) + '</span></div>'; }
    kp('총사업비', cN(m.cost) + '억', '토지 ' + cN(m.land) + ' + 공사비 ' + cN(m.build) + ' + 부대');
    kp('사업 IRR', isFinite(m.irr) ? cD1(m.irr) + '%' : '—', '무차입 · 공사비 포함(기준 매입가)', isFinite(m.irr) ? (m.irr >= target ? 'good' : 'bad') : '');
    kp('레버리지 IRR', isFinite(m.eqIrr) ? cD1(m.eqIrr) + '%' : '—', 'LTV ' + cN(inp.ltv) + '% · 금리 ' + cD1(inp.finRate) + '% · 원금만기');
    kp('역산 최대 매입가', isFinite(sv.v) ? cN(sv.v) + '억' : '계산 불가',
      isFinite(sv.v) ? ((inp.site > 0 ? '평당 ' + cN(sv.v * 1e4 / inp.site) + '만원 · ' : '대지 미확인 · ') + '목표 ' + cD1(target) + '%')
        : (/못 미침/.test(sv.why || '') ? '목표 수익률을 만족하는 매입가 없음' : (sv.why || '')), 'strong');
    kp('순이익(누적)', cN(m.profit) + '억', isFinite(m.margin) ? '총사업비 대비 ' + cD1(m.margin) + '%' : ('Exit Cap ' + cD2(inp.capPct) + '%'), m.profit > 0 ? 'good' : 'bad');
    kp('NPV @' + cD1(target) + '%', cN(m.npv) + '억', '목표 수익률 할인', m.npv > 0 ? 'good' : 'bad');
    h += '</div>';
    if (!(landInfo.v > 0)) h += '<div class="case-warn">지불 가능한 매입가가 없습니다(공사비 대비 수입 부족). 아래 IRR·순이익은 <b>토지비를 넣지 않은 상태</b>의 값입니다 — 매입가를 직접 넣어 다시 계산해 보세요.</div>';
    h += '<p class="case-note">기준 매입가 <b>' + cN(landInfo.v) + '억</b> — ' + esc(landInfo.label) + ' ' + gradeTag(landInfo.grade) +
      (landInfo.src ? ' · ' + esc(landInfo.src) : '') + ' · 지상 연면적 ' + cN(inp.gfaPy) + '평 + 지하 ' + cN(inp.basementPy) +
      '평 = 총 ' + cN(inp.totalPy) + '평(' + (inp.mode === '기존' ? '기보유 자산 — 기존 연면적 기준' : '대지 × 용적률 산출') + ') · ' + inp.temp + (inp.mixed ? '(복합 — 상온 기준)' : '') + '</p>';
    h += '<div class="case-ctl"><label>매입가(억원)</label>' +
      '<input type="number" step="10" data-dcland="' + esc(c.key) + '" value="' + Math.round(landInfo.v) + '">' +
      '<button type="button" class="chip" data-dcreset="' + esc(c.key) + '">역산값 적용</button>' +
      '<span class="sp"></span><span class="mini">목표</span>' +
      CASE.profiles.map(function (p) {
        return '<button type="button" class="chip ' + (Math.abs(target - p.irr) < 1e-6 ? 'on' : '') + '" data-dctgt="' + p.irr + '" data-dckey="' + esc(c.key) + '" title="' + esc(p.k) + '">' + esc(p.k) + ' ' + p.irr + '%</button>';
      }).join('') + '</div>';

    if (opt.compact) {
      h += '<p class="case-note">값마다 출처·기준시점·등급을 붙인 가정치 표와 매입가 민감도는 <a href="#review">개략 설계</a>에서 봅니다.</p>';
      return h + '</section>';
    }

    /* ① 사업비 구성 */
    h += '<div class="case-sub">① 사업비 구성 <span>(억원)</span></div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>항목</th><th>금액</th><th>평당</th><th>비중</th><th>출처·등급</th></tr></thead><tbody>';
    var rows = [
      ['토지 매입가', m.land, '대지 ' + cN(inp.site) + '평', landInfo.label + ' — ' + (landInfo.src || '역산'), landInfo.grade],
      ['취득 부대비용 ' + cD1(inp.acqPct) + '%', m.acq, '취득세·등기', '취득세 4.0 + 지방교육세 0.4(지방세법 §11) + 등기·법무 0.2(가정)', '확정(법령)·일부 가정'],
      [inp.mode === '기존' ? '공사비 — 기보유 자산(신축 없음)' : '공사비 ' + cN(inp.buildCost) + '만원/평 × ' + cN(inp.totalPy) + '평(지하 포함)', m.build, inp.mode === '기존' ? '—' : inp.buildMeta.src.slice(0, 30), inp.buildMeta.grade],
      ['설계·감리·인허가 ' + cD1(inp.designPct) + '%', m.design, '공사비 대비', '출처 없음 — 통상 5~8% 범위', '미확인'],
      ['예비비 ' + cD1(inp.reservePct) + '%', m.reserve, '공사비 대비', '출처 없음 — 통상 3~10% 범위', '미확인']
    ];
    rows.forEach(function (r, ri) {
      var per = (ri < 2) ? (inp.site > 0 ? r[1] * 1e4 / inp.site : NaN) : (inp.totalPy > 0 ? r[1] * 1e4 / inp.totalPy : NaN);
      h += '<tr><th>' + esc(r[0]) + '</th><td class="num">' + cN(r[1]) + '</td><td>' + cN(per) + '</td><td>' + cD1(m.cost > 0 ? r[1] / m.cost * 100 : NaN) + '%</td><td class="src">' + esc(r[2]) + ' ' + gradeTag(r[3]) + '</td></tr>';
    });
    h += '<tr class="sum"><th>총사업비</th><td class="num">' + cN(m.cost) + '</td><td>' + cN(m.costPerPy) + '</td><td>100%</td><td class="src">공사비 포함 · 금융비 제외(레버리지 IRR에만 반영)</td></tr>';
    h += '<tr><th>레버리지 금융비(참고)</th><td>' + cD1(m.devInterest) + '</td><td>—</td><td>—</td><td class="src">개발기 ' + m.Td + '년 이자 · 금리 ' + cD1(inp.finRate) + '% ' + gradeTag('미확인') + '</td></tr>';
    h += '<tr><th>자기자본 / 대출</th><td>' + cN(m.equity) + ' / ' + cN(m.debt) + '</td><td>—</td><td>—</td><td class="src">LTV ' + cN(inp.ltv) + ' · CoC ' + cD1(m.coc) + '% · DSCR ' + cD2(m.dscr) + '</td></tr>';
    h += '</tbody></table></div>';

    /* ② 수입·NOI */
    h += '<div class="case-sub">② 수입 · NOI <span>(억원/년)</span></div><div class="case-scroll"><table class="case-tbl"><tbody>';
    h += '<tr><th>임대면적 ' + cN(m.leasable) + '평(지상 ' + cN(inp.gfaPy) + '평 × 전용률 ' + cD1(inp.effPct) + '%) × 평당 ' + cN(inp.rent) + '원/월 × 12</th><td class="num">' + cN(m.gross) + '</td><td class="src">' + esc(inp.region + ' ' + inp.temp) + ' 임대료 — NBL 리스팅 집계 n=' + (inp.rentRow ? inp.rentRow.n : '—') + ' · ' + esc(inp.rentRow ? inp.rentRow.asof : '') + ' ' + gradeTag('실측(집계)') + '</td></tr>';
    h += '<tr><th>공실 ' + cD1(inp.vacPct) + '% 차감</th><td class="num">−' + cN(m.gross - m.egi) + '</td><td class="src">Rsquare 물류 DB 25.4Q · ' + esc(inp.vacMeta ? inp.vacMeta.label : '') + ' (전국 대형센터)</td></tr>';
    h += '<tr><th>운영비 ' + cD1(inp.opexPct) + '% (관리·유지·보험·제세)</th><td class="num">−' + cN(m.opex) + '</td><td class="src">출처 없음 — 사내 물류 기본값(실사 필요) ' + gradeTag('미확인') + '</td></tr>';
    h += '<tr class="sum"><th>NOI</th><td class="num">' + cN(m.noi) + '</td><td class="src">보유 ' + m.H + '년 · NOI 상승 ' + cD1(inp.growthPct) + '%/년 · 안정화 ' + inp.stabMonths + '개월</td></tr>';
    h += '<tr><th>GOI Cap (NOI ÷ 총사업비)</th><td class="num">' + cD2(m.goiCap) + '%</td><td class="src">취득가 기준이 아닌 총사업비 기준(개발 수지)</td></tr>';
    h += '<tr><th>Exit Cap ' + cD2(inp.capPct) + '% 매각가</th><td class="num">' + cN(m.exitVal) + '</td><td class="src">Rsquare 물류 DB 25.4Q · ' + esc(inp.capMeta ? inp.capMeta.label : '') + ' · 매각비용 ' + cD1(inp.exitCostPct) + '%</td></tr>';
    h += '<tr><th>매각 순수령</th><td class="num">' + cN(m.netSale) + '</td><td class="src">보유 ' + m.H + '년차 NOI × (1+g) ÷ Cap</td></tr>';
    h += '</tbody></table></div>';

    /* ③ 연도별 현금흐름 — 사내 표준 사업수지와 같은 표 */
    h += '<div class="case-sub">③ 연도별 현금흐름 <span>(억원 · 무차입)</span></div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>연차</th><th>현금흐름</th><th>누적</th><th>구분</th></tr></thead><tbody>';
    var cum = 0;
    m.cf.forEach(function (v, i) {
      cum += v;
      var stage = i === 0 ? '토지' : (i <= m.Td ? '공사' : (i === m.Td + m.H ? '준공·매각' : '운영'));
      var fv = Math.abs(v) < 0.05 ? 0 : v, fc = Math.abs(cum) < 0.05 ? 0 : cum;
      h += '<tr><th>' + i + '년차</th><td class="num ' + (fv < 0 ? 'neg' : 'pos') + '">' + (fv > 0 ? '+' : '') + cD1(fv) + '</td><td>' + (fc > 0 ? '+' : '') + cD1(fc) + '</td><td>' + stage + '</td></tr>';
    });
    h += '</tbody></table></div>';

    /* ④ 매입가 조정 → IRR (±30%, 7구간) */
    h += '<div class="case-sub">④ 매입가 조정 → IRR 변화 <span>(±30%, 7구간)</span></div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>매입가</th><th>평당</th><th>총사업비</th><th>사업 IRR</th><th>레버리지 IRR</th><th>순이익</th><th>목표 대비</th></tr></thead><tbody>';
    var base = landInfo.v || 0;
    [-30, -20, -10, 0, 10, 20, 30].forEach(function (p) {
      var L = Math.max(0, base * (1 + p / 100));
      var mm = caseModel(inp, L);
      var dlt = isFinite(mm.irr) ? mm.irr - target : NaN;
      h += '<tr class="' + (p === 0 ? 'me' : '') + '"><th>' + (p > 0 ? '+' : '') + p + '% · ' + cN(L) + '억</th><td>' + cN(inp.site > 0 ? L * 1e4 / inp.site : NaN) + '</td><td>' + cN(mm.cost) + '</td><td class="num ' + (isFinite(mm.irr) ? (mm.irr >= target ? 'pos' : 'neg') : '') + '">' + (isFinite(mm.irr) ? cD1(mm.irr) + '%' : '—') + '</td><td>' + (isFinite(mm.eqIrr) ? cD1(mm.eqIrr) + '%' : '—') + '</td><td>' + cN(mm.profit) + '</td><td>' + (isFinite(dlt) ? (dlt > 0 ? '+' : '') + cD1(dlt) + '%p' : '—') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="case-note">목표 ' + cD1(target) + '%를 넘는 매입가 구간이 지불 가능한 상한입니다. 역산 최대 매입가 ' + (isFinite(sv.v) ? cN(sv.v) + '억' : '계산 불가') + '.</p>';

    /* ⑤ 가정치 · 출처 · 등급 (항목/값/출처/기준시점/등급) */
    var mForRows = rvMass(c, RVT.target);
    var as = [];
    as.push(['대지면적', cN(inp.site) + '평 (' + cN(inp.site * PY) + '㎡)', '후보 데이터' + (c.zoneGrade ? ' (' + c.zoneGrade + ')' : ''), (c.x && c.x.asof) || '2026-12-12', c.grade || '확인']);
    as.push(['용도지역 / 건폐·용적', esc((c.zone && !/미확인/.test(String(c.zone))) ? c.zone : '미확인') + ' / 건폐 ' + cD1(mForRows.bcr) + '% · 용적 ' + cD1(mForRows.far) + '%',
      mForRows.basis || (c.zoneGrade || '후보 데이터'), '2026', mForRows.grade]);
    as.push(['건축면적 · 지상 층수', cN(mForRows.buildPy) + '평 · ' + cN(mForRows.floors) + '층', '대지 × 건폐율 · 지상 연면적 ÷ 건축면적', '산출', '실측(산출)']);
    as.push(['지상 / 지하 / 총 연면적', cN(inp.gfaPy) + ' / ' + cN(inp.basementPy) + ' / ' + cN(inp.totalPy) + '평', '지하 ' + (mForRows.basement || 0) + '층 × 건축면적 × 0.92 — 공사비는 총 연면적 기준', '산출', '실측(산출)']);
    as.push(['임대면적 전용률', cD1(inp.effPct) + '%', '물류센터 전용률 92% (mass_study.js)', '2026', '추정(근거)']);
    as.push(['전용면적(임대면적)', cN(m.leasable) + '평', '지상 연면적 ' + cN(inp.gfaPy) + '평 × ' + cD1(inp.effPct) + '%', '산출', '실측(산출)']);
    as.push(['평당 월 임대료', cN(inp.rent) + '원', 'NBL 임대 리스팅 집계 · ' + inp.region + ' ' + inp.temp + ' (n=' + (inp.rentRow ? inp.rentRow.n : 0) + ')', inp.rentRow ? inp.rentRow.asof : '', '실측(집계)']);
    as.push(['공실률', cD1(inp.vacPct) + '%', 'Rsquare 물류 DB 25.4Q · ' + (inp.vacMeta ? inp.vacMeta.label : '') + ' 전국 대형센터', inp.vacMeta ? inp.vacMeta.meta.asOf : '', '확정(원본)']);
    as.push(['Exit Cap', cD2(inp.capPct) + '%', 'Rsquare 물류 DB 25.4Q · ' + (inp.capMeta ? inp.capMeta.label : ''), inp.capMeta ? inp.capMeta.meta.asOf : '', '확정(원본)']);
    as.push(['평당 공사비', cN(inp.buildCost) + '만원', inp.mode === '기존' ? '기보유 자산 — 신축 공사비 없음' : inp.buildMeta.src, '2024~2026', inp.mode === '기존' ? '해당 없음' : inp.buildMeta.grade]);
    as.push(['취득 부대비용', cD1(inp.acqPct) + '%', '취득세 4.0 + 지방교육세 0.4(지방세법 §11) + 등기·법무 0.2(가정) — 물류 4.6%', '2026', '확정(법령)·일부 가정']);
    as.push(['설계·감리·인허가 / 예비비', cD1(inp.designPct) + '% / ' + cD1(inp.reservePct) + '%', '출처 없음 — 공사비 대비 통상 범위(devcase.js 기본값)', '', '미확인']);
    as.push(['운영비율', cD1(inp.opexPct) + '%', '출처 없음 — 사내 물류 사업수지 기본값', '', '미확인']);
    as.push(['보유·개발기간 / NOI 상승 / 안정화', m.H + '년 / ' + m.Td + '년 / ' + cD1(inp.growthPct) + '% / ' + inp.stabMonths + '개월', '출처 없음 — 사내 사업수지 기본값', '', '미확인']);
    as.push(['조달 (LTV / 금리 / 개발기)', cN(inp.ltv) + '% / ' + cD1(inp.finRate) + '% / ' + m.Td + '년', '출처 없음 — 조달 조건 입력 필요(레버리지 IRR·CoC·DSCR에만 반영)', '', '미확인']);
    as.push(['목표 수익률', cD1(target) + '%', '사내 기준 VA_PROFILE(코어 앤 코어플러스 10.0 · 밸류애드 12.0 · 오퍼튜닉 18.0)', '2026-12-28', '확정(사내 기준)']);
    h += '<div class="case-sub">⑤ 가정치 · 출처 · 등급</div><div class="case-scroll"><table class="case-tbl"><thead><tr><th>항목</th><th>값</th><th>출처</th><th>기준시점</th><th>등급</th></tr></thead><tbody>';
    as.forEach(function (r) {
      if (/미확인/.test(String(r[4]))) unk++;
      h += '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td><td class="src">' + esc(r[2]) + '</td><td>' + esc(r[3]) + '</td><td>' + gradeTag(r[4]) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="case-note">확정 = 공부·공시·법령·원본 데이터 / 실측 = 도면·집계·산출 / 추정 = 근거 있는 가정 / 미확인 = 출처 없음(직접 확인 필요). 가정치 ' + unk + '건이 미확인입니다. 초기 사업성 검토용 계산이며 인허가·실시설계·견적 확정 전 값입니다. 등기·소유자·지분은 계산 입력이 아닙니다(참고).</p>';
    return h + '</section>';
  }

  /* ── 소유·매도인·가격 블록 (지도 설명장·개략 패널·목록 공용) ───────── */
  function priceRowsText(x) {
    var now = (x && x.price_now) || [], deals = (x && x.deals) || [];
    if (!now.length && !deals.length) return '가격 미확인';
    var t = [];
    now.forEach(function (p) { t.push(p.kind + ' ' + p.text); });
    if (deals.length) t.push('거래 ' + deals[deals.length - 1].date + ' ' + deals[deals.length - 1].text);
    return t.join(' · ');
  }
  function ownerHTML(c, opt) {
    opt = opt || {};
    var x = c.x || {};
    var owner = x.owner || x.landlord || '미확인';
    var h = '<section class="' + (opt.compact ? 'vsec' : 'case-block') + '">';
    h += '<h4 class="' + (opt.compact ? '' : 'case-h4') + '">소유·매도 주체 <span class="mini">누구와 협상하는 건인지</span></h4>';
    h += '<div class="vkv">';
    function rw(k, v) { if (v) h += '<div class="vr2"><span>' + k + '</span><b>' + esc(v) + '</b></div>'; }
    rw('소유·매도 주체', owner);
    rw('성격', x.owner_type || '미확인');
    rw('취득 경로·시점', x.owner_note || '미확인');
    rw('매도 의사', (x.seller_stance || '미확인') + (/미확인/.test(String(x.seller_stance || '미확인')) ? '' : ''));
    if (x.seller_src) rw('매도 근거', x.seller_src + ' (' + (x.seller_asof || '') + ')');
    rw('담당 접점', x.contact || '미확인 (공개 확인된 담당·대표번호 없음)');
    h += '</div>';
    h += '<p class="case-note">출처·등급: 소유 ' + gradeTag(x.owner_grade || '미확인') + ' · 매도 ' + gradeTag(x.seller_grade || '미확인') + ' · 기준일 ' + esc(x.owner_asof || x.asof || '') + '. 개인 연락처는 수집·표시하지 않습니다.</p>';

    /* 가격 — 성격이 다른 값을 나열하고 대표값으로 합치지 않습니다 */
    var now = x.price_now || [], deals = x.deals || [];
    h += '<div class="case-sub">가격 · 거래 이력</div>';
    if (!now.length && !deals.length) {
      h += '<div class="case-gate sm">가격 미확인 — 공개된 호가·감정가·거래가가 없습니다. 추정값을 만들지 않습니다.</div>';
    } else {
      h += '<div class="case-scroll"><table class="case-tbl"><thead><tr><th>구분</th><th>값</th><th>평당</th><th>기준</th><th>출처·등급</th></tr></thead><tbody>';
      now.forEach(function (p) {
        h += '<tr><th>' + esc(p.kind) + '</th><td class="num">' + esc(p.text) + '</td><td>' + esc(p.per_py || '—') + '</td><td class="src">' + esc(p.basis || '') + '</td><td class="src">' + esc(p.src) + ' ' + gradeTag(p.grade) + '</td></tr>';
      });
      h += '</tbody></table></div>';
      if (deals.length) {
        h += '<div class="case-scroll" style="margin-top:6px"><table class="case-tbl"><thead><tr><th>거래일</th><th>금액</th><th>평당</th><th>유형</th><th>매수</th><th>출처·등급</th></tr></thead><tbody>';
        deals.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).forEach(function (d) {
          h += '<tr><th>' + esc(d.date) + '</th><td class="num">' + esc(d.text) + '</td><td>' + esc(d.per_py || '—') + '</td><td>' + esc(d.type) + '</td><td>' + esc(d.buyer || '미확인') + '</td><td class="src">' + esc(d.src) + ' ' + gradeTag(d.grade) + '</td></tr>';
        });
        h += '</tbody></table></div>';
      }
      /* 현 호가 vs 최근 거래가 */
      var latestDeal = deals.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })[0];
      var offer = null;
      now.forEach(function (p) { if (/호가|검토가/.test(p.kind) && p.eok) offer = p; });
      if (offer && latestDeal && latestDeal.eok && offer.eok) {
        var dd = (offer.eok - latestDeal.eok) / latestDeal.eok * 100;
        h += '<p class="case-note">현 호가(또는 검토가) ' + esc(offer.text) + ' vs 최근 거래 ' + esc(latestDeal.date) + ' ' + esc(latestDeal.text) + ' — ' + (dd > 0 ? '+' : '') + cD1(dd) + '% (기준·면적이 달라 단순 비교입니다).</p>';
      }
      h += '<p class="case-note">호가·감정가·최저입찰가는 성격이 달라 대표값으로 합치지 않았습니다. 평당 단가는 값 ÷ 면적 산출분이면 그 기준을 함께 적었습니다. 기준일 ' + esc(x.price_asof || '') + '.</p>';
    }
    return h + '</section>';
  }

  /* ── 개략 설계 화면 ─────────────────────────────────────────────── */
  function rvRows() {
    var all = rvPop();
    var list = all.filter(function (c) {
      if (RVT.kind && c.kind !== RVT.kind) return false;
      if (RVT.only) { var m = rvMass(c, RVT.target); if (m.gates.length) return false; }
      if (RVT.q) {
        var hay = [c.name, c.region, c.address, c.kind, c.zone, c.verdict].join(' ').toLowerCase();
        if (hay.indexOf(String(RVT.q).toLowerCase()) < 0) return false;
      }
      return true;
    });
    list.sort(function (a, b) {
      if (RVT.sort === 'name') return String(a.name).localeCompare(String(b.name));
      if (RVT.sort === 'land') return (b.land || 0) - (a.land || 0);
      return (b.gfa || 0) - (a.gfa || 0);
    });
    return list;
  }
  function rvListHTML() {
    var list = rvRows();
    var kinds = [{ k: '', n: '전체' }, { k: '3트랙 후보', n: '3트랙' }, { k: '물류 물건', n: '물류 물건' }, { k: '개발(인허가)', n: '개발(인허가)' }, { k: '물류 자산', n: '물류 자산' }];
    var all = rvPop();
    var h = '<div class="rvtools">' +
      '<input type="search" id="rvq" placeholder="명칭·소재지·권역 검색" value="' + esc(RVT.q) + '">' +
      '<select id="rvsort"><option value="gfa"' + (RVT.sort === 'gfa' ? ' selected' : '') + '>연면적 큰 순</option><option value="land"' + (RVT.sort === 'land' ? ' selected' : '') + '>대지 큰 순</option><option value="name"' + (RVT.sort === 'name' ? ' selected' : '') + '>명칭 순</option></select></div>';
    h += '<div class="rvkinds">';
    kinds.forEach(function (k) {
      var cnt = k.k ? all.filter(function (c) { return c.kind === k.k; }).length : all.length;
      h += '<button type="button" class="chip ' + (RVT.kind === k.k ? 'on' : '') + '" data-rvkind="' + esc(k.k) + '">' + esc(k.n) + ' ' + n(cnt) + '</button>';
    });
    h += '<button type="button" class="chip ' + (RVT.only ? 'on' : '') + '" data-rvonly="1" title="대지·용도지역이 있어 매스가 계산되는 건만">매스 산출 가능만</button>';
    h += '</div>';
    h += '<div class="rvcount mini">' + n(list.length) + ' / ' + n(all.length) + '건 · 목표 연면적 ' + cN(RVT.target) + '평 기준</div>';
    h += '<div class="rvlist2">';
    if (!list.length) h += '<p class="empty-inline">조건에 맞는 후보가 없습니다.</p>';
    list.slice(0, 300).forEach(function (c) {
      var mm = rvMass(c, RVT.target);
      var sel = F.rv === c.key;
      var noCoord = !hasCoord(c.x);
      h += '<button type="button" class="rvrow' + (sel ? ' sel' : '') + '" data-rv="' + esc(c.key) + '">' +
        '<span class="rv-no" style="background:' + (c.t === 'vestas' ? trackColor(c.x && c.x.track) : (c.t === 'props' ? '#2f6fed' : (c.t === 'dev' ? '#8b5cf6' : '#65a30d'))) + '">' + esc(c.t === 'vestas' ? c.id : (c.t === 'props' ? '물건' : (c.t === 'dev' ? '개발' : '부지'))) + '</span>' +
        '<span class="rv-m"><b>' + esc(c.name) + '</b>' + ((c.x && c.x.new_of) ? '<span class="vnew">신규</span>' : '') +
        '<span class="mini">' + esc(c.kind) + ' · ' + esc(c.region || '') + ' · 대지 ' + (c.land ? cN(c.land) + '평' : '미확인') + ' · 연면적 ' + (c.gfa ? cN(c.gfa) + '평' : '미확인') + (noCoord ? ' · 좌표 미확인' : '') + '</span></span>' +
        '<span class="rv-g">' + (mm.gates.length ? '산출 불가' : '지상 ' + cN(mm.gfaPy) + '평') + '</span></button>';
    });
    if (list.length > 300) h += '<p class="mini" style="padding:8px 10px">앞 300건만 표시합니다. 검색·구분으로 좁혀 주세요.</p>';
    return h + '</div>';
  }
  function viewReview() {
    var list = rvPop();
    var key = F.rv || (list[0] && list[0].key) || '';
    var c = candOf(String(key).split(':')[0], String(key).split(':').slice(1).join(':'));
    var h = head('개략 설계', '사내 표준 개략 가설계·사업수지 기준으로 계산합니다 — 대지 × 건폐율 = 건축면적, 대지 × 용적률 = 지상 연면적, 건축면적 × 0.92 × 지하층수 = 지하 연면적(총 연면적)을 사업수지 공사비의 기준으로 씁니다. 사업비(토지·취득·공사비·설계·예비) → NOI → Exit Cap → 사업·레버리지 IRR → 역산 매입가 순서로 한 화면에 놓았고, 값마다 출처·기준시점·등급을 붙였습니다. 입력이 없는 항목은 산출하지 않습니다.',
      '<span class="asof">후보 ' + n(list.length) + '건 · 기준 ' + esc((RV.meta && RV.meta.updated_at) || (RV.meta && RV.meta.as_of) || '2026-12-12') + '</span>');
    /* 목표 연면적 — 화면에서 바꾸면 매스·사업수지가 함께 재계산됩니다 */
    h += '<div class="rvgoal"><label for="rvtarget">목표 연면적</label>' +
      '<input id="rvtarget" type="number" min="1000" step="1000" value="' + RVT.target + '"><span class="unit">평</span>' +
      [10000, 20000, 30000, 50000].map(function (v) { return '<button type="button" class="chip ' + (RVT.target === v ? 'on' : '') + '" data-rvtarget="' + v + '">' + n(v) + '평</button>'; }).join('') +
      '<span class="sp"></span><span class="mini">기본 30,000평 — 규모는 대지·용적률에서 나오고, 이 값은 <b>목표 대비 충족·미달</b>을 보는 기준입니다</span></div>';
    h += '<div class="rvwrap"><div class="rvcol-l">' + rvListHTML() + '</div><div class="rvcol-r">';
    if (!c) {
      h += '<div class="panel"><div class="body empty-inline">후보가 없습니다. 후보 데이터가 적재되면 이 자리에 개략설계 패널이 열립니다.</div></div>';
    } else {
      var mm = rvMass(c, RVT.target);
      h += '<div class="panel"><header><h2>' + esc(c.name) + '</h2><span class="sp"></span>' +
        '<span class="tag">' + esc(c.kind) + '</span></header><div class="body">';
      h += '<div class="mini" style="line-height:1.8">' + esc(c.address || '') + '<br>대지 ' + (c.land ? cN(c.land) + '평' : '미확인') + ' · 연면적 ' + (c.gfa ? cN(c.gfa) + '평' : '미확인') +
        (c.region ? ' · ' + esc(c.region) : '') + ' · 좌표 ' + (hasCoord(c.x) ? '확인' : '미확인') + (c.x && c.x.asof ? ' · 기준일 ' + esc(c.x.asof) : '') + '</div>';
      if (F.nocoord === c.key) h += '<div class="case-warn">좌표 미확인 — 이 후보는 지도로 이동하지 않습니다. 매스·사업수지는 이 화면에서 그대로 봅니다.</div>';
      h += '<div class="rvacts"><button type="button" class="btn sm line" data-gomap="' + esc(c.key) + '">🗺 지도에서 보기</button>' +
        (hasCoord(c.x) ? '' : '<span class="mini">좌표 미확인</span>') + '</div>';
      h += '</div></div>';
      h += '<div class="panel"><div class="body">' + rvMassBlock(c, RVT.target) + '</div></div>';
      /* 용도지역·인허가 검토 */
      var z = (c.x && c.x.zone) || {};
      var zt = (typeof z === 'string') ? { zone: z } : z;
      h += '<div class="panel"><header><h2>용도지역 · 인허가 검토</h2></header><div class="body"><div class="vkv">';
      function row2(k, v) { if (v) h += '<div class="vr2"><span>' + k + '</span><b>' + esc(v) + '</b></div>'; }
      row2('용도지역', zt.zone || zt.use_zone || c.zone || '미확인');
      row2('지구·지정 규제', (zt.reg || []).join(' · ') || zt.district || '');
      row2('인허가 단계', zt.permit_stage || (c.x && c.x.status) || c.verdict || '');
      row2('확인 등급', zt.grade || c.zoneGrade || '');
      row2('확인처', zt.checked_by || zt.src || (c.x && c.x.source) || '');
      row2('확인일', zt.checked_at || zt.asof || (c.x && c.x.asof) || '');
      h += '</div>';
      if (zt.permit_note) h += '<p class="vnote">' + esc(zt.permit_note) + '</p>';
      if (c.x && c.x.note) h += '<p class="vnote">' + esc(c.x.note) + '</p>';
      h += '</div></div>';
      h += '<div class="panel"><div class="body">' + ownerHTML(c, { compact: false }) + '</div></div>';
      h += '<div class="panel"><div class="body">' + caseHTML(c) + '</div></div>';
      /* 검토 이력 — 베스타스 후보에만 있는 이력 */
      if (c.t === 'vestas') {
        var cid = (c.x && (c.x.id || c.x.no)) || c.id;
        var hist = (RV.history || []).filter(function (x) { return String(x.id) === String(cid); });
        h += '<div class="panel"><header><h2>검토 이력</h2><span class="sp"></span><span class="muted">' + n(hist.length) + '건</span></header><div class="body">';
        if (!hist.length) h += '<p class="empty-inline">아직 기록이 없습니다. 후보 JSON을 다시 적재하면 변경 사항이 여기에 쌓입니다.</p>';
        else h += '<ul class="timeline">' + hist.slice().reverse().map(function (x) {
          return '<li><b>' + esc(x.at) + ' · ' + esc(x.by || '') + '</b>' + esc(x.change) + '</li>';
        }).join('') + '</ul>';
        h += '</div></div>';
      }
    }
    h += '</div></div>';
    return h;
  }

  /* ── 후보 목록 전용 보기(표 모드) ──────────────────── */
  function candSortVal(x, k) {
    if (k === 'land_py' || k === 'gfa_py' || k === 'existing_py') return +(x[k] || 0);
    return String(x[k] == null ? '' : x[k]);
  }
  function candRows() {
    var out = (VITEMS || []).slice();
    var q = String(F.mq || '').trim().toLowerCase();
    out = out.filter(function (x) {
      if (F.ltrack && String(x.track || '') !== F.ltrack) return false;
      if (F.lregion && String(x.region || '') !== F.lregion) return false;
      if (F.lverdict) {
        var v = String(x.verdict || '');
        if (F.lverdict === '충족' && !/^충족/.test(v)) return false;
        if (F.lverdict === '조건부' && !/^조건부/.test(v)) return false;
        if (F.lverdict === '미달' && !/^미달/.test(v)) return false;
        if (F.lverdict === '산출불가' && !/산출불가/.test(v)) return false;
      }
      if (q) { var hay = [x.no, x.name, x.address, x.region, x.owner, x.verdict, x.track].join(' ').toLowerCase(); if (hay.indexOf(q) < 0) return false; }
      return true;
    });
    var key = F.lsort, dir = F.ldir || 1;
    out.sort(function (a, b) {
      var A = candSortVal(a, key), B = candSortVal(b, key);
      if (A === B) return 0;
      return (A > B ? 1 : -1) * dir;
    });
    return out;
  }
  function candListHTML() {
    var all = candRows();
    var per = 100, pages = Math.max(1, Math.ceil(all.length / per));
    if (F.lpage > pages) F.lpage = 1;
    var page = Math.min(Math.max(1, F.lpage || 1), pages);
    var rows = all.slice((page - 1) * per, page * per);
    var regions = {}; (VITEMS || []).forEach(function (x) { if (x.region) regions[x.region] = 1; });
    var h = '<div class="listview">';
    h += '<div class="lv-head"><div><h1>후보 목록 <span class="mini">' + n(all.length) + ' / ' + n((VITEMS || []).length) + '건</span></h1>' +
      '<p class="desc">3트랙(A 신축부지 · B 리모델링·증축 · D 운용사 보유) 후보를 표로만 봅니다. 행을 누르면 지도 설명장이 열립니다.</p></div>' +
      '<span class="sp"></span>' +
      '<button class="chip ' + (F.lcond ? 'on' : '') + '" data-lcond="1">조건 보기</button>' +
      '<button class="btn primary" data-lmode="1">지도 보기</button></div>';
    h += '<div class="tools">' +
      '<input type="search" id="lq" placeholder="번호·명칭·소재지 검색" value="' + esc(F.mq || '') + '">' +
      '<button class="chip ' + (!F.ltrack ? 'on' : '') + '" data-ltrack="">전체</button>' +
      TRACKS.map(function (t) { return '<button class="chip ' + (F.ltrack === t.k ? 'on' : '') + '" data-ltrack="' + t.k + '">' + esc(t.n) + '</button>'; }).join('') +
      '<select id="lregion"><option value="">전체 권역</option>' + Object.keys(regions).sort().map(function (r) {
        return '<option value="' + esc(r) + '"' + (F.lregion === r ? ' selected' : '') + '>' + esc(r) + '</option>';
      }).join('') + '</select>' +
      '<select id="lverdict"><option value="">판정 전체</option>' + ['충족', '조건부', '미달', '산출불가'].map(function (v) {
        return '<option value="' + v + '"' + (F.lverdict === v ? ' selected' : '') + '>' + v + '</option>';
      }).join('') + '</select>' +
      '<span class="sp"></span><span class="mini">' + n(page) + ' / ' + n(pages) + '쪽 · ' + n(per) + '행씩</span></div>';
    var cols = [['no', '번호', 'cl-no'], ['name', '명칭', 'cl-name'], ['region', '권역', 'cl-reg'], ['address', '소재지', 'cl-addr'],
      ['land_py', '대지(평)', 'cl-num'], ['gfa_py', '연면적(평)', 'cl-num'], ['verdict', '3만 평 달성 방식', 'cl-vd']];
    var opt = [['zone_use', '용도지역'], ['bcr_far', '건폐/용적'], ['rent', '임대료(평당 월)'], ['mgmt', '관리비'], ['deposit', '보증금'], ['term', '임대기간'],
      ['owner', '소유/임대인'], ['grade', '등급'], ['asof', '기준일'], ['source', '출처'], ['memo', '비고']];
    h += '<div class="lvtbl"><table><thead><tr>';
    cols.forEach(function (c) { h += '<th class="' + c[2] + '" data-lsort="' + c[0] + '">' + c[1] + (F.lsort === c[0] ? (F.ldir > 0 ? ' ▲' : ' ▼') : '') + '</th>'; });
    if (F.lcond) opt.forEach(function (c) { h += '<th class="cl-opt">' + c[1] + '</th>'; });
    h += '</tr></thead><tbody>';
    if (!rows.length) h += '<tr><td colspan="' + (cols.length + (F.lcond ? opt.length : 0)) + '" class="empty">조건에 맞는 후보가 없습니다.</td></tr>';
    rows.forEach(function (x) {
      var ms = massOf(x), z = x.zone || {};
      h += '<tr data-lopen="' + esc(x.no) + '">' +
        '<td class="cl-no"><b>' + esc(x.no) + '</b></td>' +
        '<td class="cl-name">' + esc(x.name) + ' <span class="tk" style="background:' + trackColor(x.track) + '"></span></td>' +
        '<td class="cl-reg">' + esc(x.region || '') + '</td>' +
        '<td class="cl-addr mini">' + esc(x.address || '') + '</td>' +
        '<td class="cl-num">' + (x.land_py ? n(x.land_py) : '—') + '</td>' +
        '<td class="cl-num">' + (x.gfa_py ? n(x.gfa_py) : '—') + '</td>' +
        '<td class="cl-vd mini">' + esc(x.verdict || '—') + '</td>';
      if (F.lcond) {
        h += '<td class="cl-opt mini">' + esc(z.use_zone || z.zone || '—') + '</td>' +
          '<td class="cl-opt mini">' + (ms.bcr ? '건폐 ' + ms.bcr + ' / 용적 ' + ms.far : '—') + '</td>' +
          '<td class="cl-opt mini">' + esc(x.rent || '—') + '</td>' +
          '<td class="cl-opt mini">' + esc(x.mgmt || '—') + '</td>' +
          '<td class="cl-opt mini">' + esc(x.deposit || '—') + '</td>' +
          '<td class="cl-opt mini">' + esc(x.term || '—') + '</td>' +
          '<td class="cl-opt mini">' + esc(x.owner || x.landlord || '—') + '</td>' +
          '<td class="cl-opt mini">' + esc(x.grade || ms.grade || '—') + '</td>' +
          '<td class="cl-opt mini">' + esc(x.asof || '') + '</td>' +
          '<td class="cl-opt mini">' + esc(String(x.source || ms.src || '').slice(0, 70)) + '</td>' +
          '<td class="cl-opt mini">' + esc(String(x.note || '').slice(0, 90)) + '</td>';
      }
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    if (pages > 1) {
      h += '<div class="tools"><button class="chip" data-lpage="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>‹ 이전</button>' +
        '<span class="mini">' + n(page) + ' / ' + n(pages) + '</span>' +
        '<button class="chip" data-lpage="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>다음 ›</button></div>';
    }
    h += '<div class="mini" style="margin-top:8px">조건 열(용도지역·건폐/용적·임대료·소유/임대인·등급·기준일·출처)은 기본으로 숨겨 두고, <b>조건 보기</b>를 켜면 함께 보입니다. 사업성 지표는 넣지 않습니다.</div>';
    h += '</div>';
    return h;
  }

  function viewMap() {
    if (F.lmode) return candListHTML();
    var my = M.all('sites').length;
    var chips = kLayers().map(function (L) { return layerChip(L.k, L.n); }).join('');
    var regions = MAP_REGIONS.map(function (r) {
      return '<option value="' + r.v + '"' + (r.v === (F.mregion || '') ? ' selected' : '') + '>' + r.n + '</option>';
    }).join('');
    var html = '<div class="mapview' + (F.vmode === 'vestas' ? ' vlist' : '') + (mapFolded() ? ' mfold' : '') + (vestasUiOn() ? ' vctx' : '') + '">';
    html += '<aside class="mside' + (F.vmode === 'vestas' ? ' vmode' : '') + '" id="mapSide" aria-label="검색·레이어·물건 목록">' +
      '<div class="mside-head"><div class="msearch"><span aria-hidden="true">⌕</span>' +
      '<input id="mapQ" type="search" autocomplete="off" placeholder="물건명 · 주소 · 지번 · 건물명 · 권역 · 회사 검색" value="' + esc(F.mq || '') + '"></div>' +
      '<button type="button" class="mside-fold" data-mapfold="1" title="검색·필터 접기" aria-label="검색·필터 접기">⟨</button>' +
      '<button type="button" class="mside-x" data-mside aria-label="목록 접기">×</button></div>' +
      '<div id="mapGeoResults" class="mgeo-results hide" role="listbox" aria-label="지도에서 찾은 위치(카카오 주소·장소 검색)"></div>' +
      '<div class="vmode-tabs" role="tablist">' +
      '<button type="button" data-vmode="all" class="' + (F.vmode === 'vestas' ? '' : 'on') + '">지도 목록</button>' +
      (vestasAllowed() ? '<button type="button" data-vmode="vestas" class="' + (F.vmode === 'vestas' ? 'on' : '') + '">임차 후보' + (VITEMS.length ? ' ' + VITEMS.length : '') + '</button>' : '') +
      '</div>' +
      '<div class="vsec-all">' +
      '<div class="mside-filter">' +
      '<div class="mftitle">레이어 <button type="button" class="mini" id="mapLayerAll" data-mlayerall="1">전체 선택</button></div>' +
      '<div class="mchips">' + chips + '</div>' +
      '<div class="mfrow"><label for="mapRegion">권역</label><select id="mapRegion" title="권역으로 이동">' + regions + '</select></div>' +
      '<div class="mfrow" style="display:flex;gap:5px;flex-wrap:wrap;grid-column:1/-1">' +
      /* 베스타스 전용 칩은 베스타스 탭/레이어를 열었을 때만 보입니다(.vestas-only). */
      (vestasAllowed() ? '<span class="vestas-only" style="display:flex;gap:5px;flex-wrap:wrap">' +
      '<button type="button" class="chip' + (+F.vstage === 0 ? ' on' : '') + '" data-vstage="0" title="베스타스가 원한 수요 권역 후보만 봅니다(기본값).">핵심 권역만 보기 <span class="vscope">용인·오산·화성·수원</span></button>' +
      '<button type="button" class="chip' + (+F.vstage === 1 ? ' on' : '') + '" data-vstage="1" title="1차 확장(안성·이천)까지 봅니다.">확장 권역 보기</button>' +
      '<button type="button" class="chip' + (+F.vstage === 2 ? ' on' : '') + '" data-vstage="2" title="2차 확장(평택·안산·광주)까지 — 가장 바깥 단계">2차 확장 보기</button>' +
      '<button type="button" class="chip' + (SOLO.on && SOLO.key === 'vestas' ? ' on' : '') + '" data-solo="vestas">베스타스 후보만</button>' +
      '</span>' : '') +
      '<button type="button" class="chip" data-lmode="1">목록만 보기</button></div>' +
      '</div>' +
      '<div class="mlist-head"><b id="mapCount">—</b><span id="mapCountSub" class="mini"></span></div>' +
      '<div class="mlist" id="mapList"></div>' +
      '</div>' +
      '<div class="vsec-vestas">' + vTableHTML() + '</div>' +
      '</aside>';
    html += '<section class="mstage" aria-label="지도">' +
      '<button type="button" class="mside-open" data-mside>☰ 필터·목록</button>' +
      '<button type="button" class="vlistbtn" data-vunfold="1">☰ 후보 목록</button>' +
      '<div class="kmap" id="nblKMap"></div>' +
      '<div class="kmapfall hide" id="kmapFall"><div class="kfall-bar" id="kfallBar"></div><div class="kfall-body">' + mapSVG({ mini: true }) + '</div></div>' +
      '<div class="mloading hide" id="mapLoading">카카오맵 불러오는 중…</div>' +
      '<div class="vsum" id="vSum" aria-label="베스타스 수요 요약">' + vSumHTML() + '</div>' +
      '<div class="mtools" role="group" aria-label="지도 조작">' +
      kmapTypeChips() +
      (vestasAllowed() ? '<button type="button" class="mbtn vestas-only' + (+F.vstage === 0 ? ' on' : '') + '" data-vstage="0" title="핵심 권역(용인·오산·화성·수원)만">핵심 권역만</button>' +
      '<button type="button" class="mbtn vestas-only' + (+F.vstage === 1 ? ' on' : '') + '" data-vstage="1" title="1차 확장(안성·이천)까지">1차 확장</button>' +
      '<button type="button" class="mbtn vestas-only' + (+F.vstage === 2 ? ' on' : '') + '" data-vstage="2" title="2차 확장(평택·안산·광주)까지">2차 확장</button>' +
      '<button type="button" class="mbtn vestas-only' + (SOLO.on && SOLO.key === 'vestas' ? ' on' : '') + '" data-solo="vestas" title="다른 레이어를 끄고 베스타스 후보만">베스타스 후보만</button>' : '') +
      '<button type="button" class="mbtn" data-lmode="1" title="지도를 숨기고 후보 목록을 화면 전체로">목록만 보기</button>' +
      '<button type="button" class="mbtn" data-mact="cluster" aria-pressed="true" title="마커 클러스터링 켜기/끄기">◍ 클러스터</button>' +
      '<button type="button" class="mbtn" data-mact="fit" title="현재 목록이 모두 보이도록 이동">전체 보기</button>' +
      '<button type="button" class="mbtn" data-mact="seoul" title="서울시청으로 이동">서울</button>' +
      '<button type="button" class="mbtn" data-mact="3d" title="딜브릿지와 같은 3D 지도(입체 건물·레이어 색 핀)로 봅니다">🧊 3D</button>' +
      '<button type="button" class="mbtn rv-btn" data-mact="roadview" aria-pressed="false" title="지도 우클릭 위치 · 선택한 물건 · 지도 중심의 카카오 로드뷰를 열고 로드뷰 도로(파란 선)를 표시합니다">📷 로드뷰</button>' +
      '<div class="mzoom"><button type="button" class="mbtn" data-mact="zin" aria-label="확대">＋</button>' +
      '<button type="button" class="mbtn" data-mact="zout" aria-label="축소">－</button></div>' +
      '</div>' +
      '<div class="mlegend" id="mapLegend" aria-label="범례">' + mapLegendHTML() + '</div>' +
      (F.ship ? '<div class="mshipbar" id="mshipBar"><b>' + esc(F.ship.company) + '</b> 센터 ' + n(F.ship.n) + '곳만 표시 중' + (F.ship.nc < F.ship.n ? ' (좌표 확인 ' + n(F.ship.nc) + '곳)' : '') +
        '<span class="sp"></span><button type="button" class="mp-btn" data-goshipclear="1">필터 해제</button></div>' : '') +
      '</section>';
    html += '<aside class="mpanel" id="mapDetail" aria-label="물건 상세"></aside>';
    html += '<div class="mside-bd" id="mapBackdrop" data-mside></div>';
    html += '</div>';
    return html;
  }
  /* 필터·레이어가 바뀔 때 지도·목록·침 상태를 함께 갱신합니다(전체 재렌더 없이). */
  function kmapChipStates() {
    var counts = kmapCounts();
    $$('.mchips .mchip').forEach(function (b) {
      var k = b.getAttribute('data-layer'), L = KLAYER_OF[k] || {};
      var on = !!MAP_LAYERS[k];
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      var dot = b.querySelector('.dot'); if (dot) dot.style.background = on ? (L.c || '#2f6fed') : '#b9c3cf';
      var cnt = b.querySelector('.cnt'); if (cnt) cnt.textContent = n(counts[k] || 0);
    });
    var all = $('#mapLayerAll');
    if (all) {
      var every = kLayers().every(function (L) { return MAP_LAYERS[L.k]; });
      all.textContent = every ? '전체 해제' : '전체 선택';
    }
    var lg0 = $('#mapLegend'); if (lg0) lg0.innerHTML = mapLegendHTML();
    var mv0 = $('.mapview'); if (mv0) mv0.classList.toggle('vctx', vestasUiOn());
  }
  function kmapUpdate() {
    KMAP.items = kmapItems();
    KMAP.limit = 300;
    kmapRenderMarkers();
    kmapRenderList();
    kmapChipStates();
    /* 카카오 SDK가 막혀 도형 지도로 떨어진 경우 — 레이어를 켜고 끄면 그 지도도 다시 그려야
       KB 물건·다른 레이어가 실제로 보입니다. */
    if (!KMAP.ready) {
      var fb = $('.kfall-body');
      if (fb) {
        fb.innerHTML = mapSVG({ mini: true });
        var sv = $('#nblMap'); if (sv) initSVGMap(sv);
      }
    }
    var vs = $('#vSum'); if (vs) vs.innerHTML = vSumHTML();
    if (KMAP.selected) {
      if (KMAP.selected.indexOf('vestas:') === 0) {
        var selNo = KMAP.selected.slice(7);
        var inItems = KMAP.items.some(function (a) { return a.t === 'vestas' && String(a.x.no) === selNo; });
        var pn = $('#mapDetail');
        if (!inItems) {
          /* 검색 결과가 바뀌어 선택한 베스타스 건이 목록에서 빠지면 선택을 거둡니다. */
          VSEL = ''; VEX = null; KMAP.selected = '';
          if (pn) { pn.classList.remove('on'); pn.innerHTML = ''; }
          var mv2 = $('.mapview'); if (mv2) mv2.classList.remove('vdetail');
        } else if (pn && pn.classList.contains('on')) {
          var vi = VBY[selNo];
          if (vi) pn.innerHTML = vSlideHTML(vi);
        }
      } else {
        var it = null; KMAP.items.forEach(function (a) { if (a.t + ':' + a.x.id === KMAP.selected) it = a; });
        if (it) kmapSelect(it.t, it.x.id, {}); else kmapCloseDetail();
      }
    }
  }

  /* ── 베스타스 수요 레이어 ─────────────────────────────────
     · 후보 마커(트랙·온도 색 / 용도지역 색 레이어), 3만 평 충족 강조
     · 수요 지역(용인·오산·화성·수원) 경계 음영 + 지역 내 건수 집계
     · 목록 행 ↔ 지도 핀 양방향 연동, 클릭 시 설명장(개략 매스 포함)
     데이터는 data/nbl_vestas.js (window.NBL_VESTAS) — 스키마는 그 파일 머리 주석 참조. */
  var VX = window.NBL_VESTAS || {};
  /* 수요 권역 — 베스타스자산운용 3만 평 수요지. 화면 기본값은 '핵심 권역만 보기'입니다.
     확장은 1차(안성·이천) / 2차(평택·안산·광주) 두 단계로만 나눠 보여 줍니다(2026-12-15). */
  var VDEMAND = (VX.demand && VX.demand.regions) || ['용인', '오산', '화성', '수원'];
  var V_EXT1 = ['안성', '이천'];
  var V_EXT2 = ['평택', '안산', '광주'];
  var VALL = (VX.items || []).slice();
  function vInDemand(x) { return VDEMAND.indexOf(String((x || {}).region || '')) >= 0; }
  function vTier(x) {
    var r = String((x || {}).region || '');
    if (vInDemand(x)) return 0;
    return V_EXT1.indexOf(r) >= 0 ? 1 : 2;
  }
  function vBadge(x) {
    var t = vTier(x);
    if (t === 0) return '<span class="vzone core">핵심 권역</span>';
    if (t === 1) return '<span class="vzone ext1">1차 확장</span>';
    return '<span class="vzone ext2">2차 확장</span>';
  }
  var VITEMS = VALL.filter(function (x) { return vTier(x) === 0; });
  var VBY = {};
  VITEMS.forEach(function (x) { VBY[String(x.no)] = x; });
  function vApplyFilter() {
    var want = VALL.filter(function (x) { return vTier(x) <= (+F.vstage || 0); });
    if (want.length === VITEMS.length && want.every(function (x, i) { return x === VITEMS[i]; })) return;
    VITEMS = want;
    VBY = {};
    VITEMS.forEach(function (x) { VBY[String(x.no)] = x; vEnrich(x); });
    VCOUNT = null;
    VMHITS = {};      /* 후보 범위가 바뀌면 자동 매칭 결과 캐시도 비웁니다 */
  }

  /* ── 3트랙(A 신축부지 / B 리모델링·증축 / D 운용사 보유) 후보 ─────────
     데이터 파일(nbl_vestas.js)은 그대로 두고, 화면이 쓰는 필드만 여기서 맞춥니다. */
  var TRACKS = [
    { k: 'A', n: 'A 신축부지', c: '#b08d3f' },
    { k: 'B', n: 'B 리모델링·증축', c: '#0f766e' },
    { k: 'D', n: 'D 운용사 보유', c: '#7c3aed' }
  ];
  var TRACK_OF = {}; TRACKS.forEach(function (t) { TRACK_OF[t.k] = t; });
  function trackName(k) { return (TRACK_OF[k] || {}).n || (k ? k + ' 트랙' : '트랙 미구분'); }
  function trackColor(k) { return (TRACK_OF[k] || {}).c || '#94a3b8'; }
  function massOf(x) { return (x && (x.mass_study || x.mass)) || {}; }
  /* 화면이 쓰는 필드만 맞춥니다(데이터 파일은 그대로). 새로 고침·단계 전환 뒤 다시 적용합니다. */
  function vEnrich(x) {
    if (x.id == null) x.id = x.no;   /* 지도 목록·선택 키는 id를 씁니다(베스타스 원본은 no만 있음) */
    var ms = massOf(x);
    if (!x.mass) {
      x.mass = {
        gfa_py: ms.cap_gfa_py || ms.need_gfa_py, floors: ms.floors,
        existing_py: ms.existing_py, expand_py: ms.expand_py, note: ms.note,
        verdict: x.verdict || '', delta: (ms.cap_gfa_py ? +ms.cap_gfa_py - 30000 : 0)
      };
    }
    if (!x.code) x.code = { bcr: ms.bcr, far: ms.far, basis: ms.grade };
    if (x.avail_py == null && ms.cap_gfa_py != null) x.avail_py = ms.cap_gfa_py;
    if (x.track && !x.status) x.status = x.verdict || '';
  }
  VITEMS.forEach(vEnrich);
  VITEMS.forEach(function (x) {
    var ms = massOf(x);
    if (!x.mass) {
      x.mass = {
        gfa_py: ms.cap_gfa_py || ms.need_gfa_py, floors: ms.floors,
        existing_py: ms.existing_py, expand_py: ms.expand_py, note: ms.note,
        verdict: x.verdict || '', delta: (ms.cap_gfa_py ? +ms.cap_gfa_py - 30000 : 0)
      };
    }
    if (!x.code) x.code = { bcr: ms.bcr, far: ms.far, basis: ms.grade };
    if (x.avail_py == null && ms.cap_gfa_py != null) x.avail_py = ms.cap_gfa_py;
    if (x.track && !x.status) x.status = x.verdict || '';
  });
  function vTempColor(t) {
    var s = String(t || '');
    if (/복합/.test(s)) return '#0f766e';
    if (/저온|냉동|냉장/.test(s)) return '#0e7490';
    if (/상온/.test(s)) return '#b08d3f';
    return '#94a3b8';
  }
  function vColor(it) {
    if (F.zlayer && it.zone && it.zone.color) return it.zone.color;
    if (it.track) return trackColor(it.track);
    return vTempColor(it.temp);
  }
  function vValid(it) { return it.lat != null && it.lng != null && isFinite(+it.lat) && isFinite(+it.lng) && +it.lat > 33 && +it.lng > 124; }
  function vFull(it) { return /^충족/.test(String(it.verdict || '')) || (it.avail_py != null && +it.avail_py >= 30000); }
  function vNear(it) { return /^조건부/.test(String(it.verdict || '')) || (it.avail_py != null && +it.avail_py >= 27000); }
  function inRing(lat, lng, ring) {
    var c = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var yi = ring[i][0], xi = ring[i][1], yj = ring[j][0], xj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
  }
  function inDemand(lat, lng) {
    if (lat == null || lng == null) return false;
    var cs = (VX.area && VX.area.cities) || [];
    for (var i = 0; i < cs.length; i++) if (inRing(+lat, +lng, cs[i].ring)) return true;
    return false;
  }
  function vBox() {
    var cs = (VX.area && VX.area.cities) || [], a = [999, 99, -999, -99];
    cs.forEach(function (c) {
      c.ring.forEach(function (p) {
        if (p[1] < a[0]) a[0] = p[1]; if (p[0] < a[1]) a[1] = p[0];
        if (p[1] > a[2]) a[2] = p[1]; if (p[0] > a[3]) a[3] = p[0];
      });
    });
    return a[0] > 900 ? null : a;   /* [서경, 남위, 동경, 북위] */
  }
  var VCOUNT = null;
  function vAreaCounts() {
    if (VCOUNT) return VCOUNT;
    var o = { props: 0, dev: 0, mpl: 0, vestas: 0 };
    ['props', 'dev', 'mpl'].forEach(function (t) {
      (M.all(t) || []).forEach(function (x) {
        if (x.lat == null || x.lng == null) return;
        if (inDemand(x.lat, x.lng)) o[t]++;
      });
    });
    o.vestas = VITEMS.length;
    VCOUNT = o; return o;
  }

  /* 요약 패널 — 우측 상단 */
  function vSumHTML() {
    var D = VX.demand || {}, c = vAreaCounts();
    var areaOk = !!(VX.area && VX.area.cities && VX.area.cities.length);
    if (!areaOk) {
      c = { vestas: (M.all('vestas') || []).length, props: (M.all('props') || []).length,
        dev: (M.all('dev') || []).length, mpl: (M.all('mpl') || []).length };
    }
    var sites = c.dev + c.mpl;
    return '<div class="vsum-h"><span class="vdot"></span><b>베스타스 수요</b>' +
      '<span class="mini vsum-g">' + esc((D.scale || '약 3만 평')) + '</span>' +
      '<button type="button" class="vsum-x" data-vsum="1" aria-label="요약 접기">–</button></div>' +
      '<div class="vsum-b">' +
      '<div class="vsr"><span>지역</span><b>' + esc((D.regions || []).join('·')) + '</b></div>' +
      '<div class="vsr"><span>방식</span><b>' + esc((D.modes || []).join(' / ')) + '</b></div>' +
      '<div class="vsr"><span>미팅</span><b>' + esc(D.meeting || '') + '</b></div>' +
      '<div class="vsum-cnt">' +
        '<button type="button" data-mlayer="vestas" class="' + (MAP_LAYERS.vestas ? 'on' : '') + '"><i style="background:#b08d3f"></i>3트랙 후보<b>' + n(c.vestas) + '</b></button>' +
        '<button type="button" data-mlayer="props" class="' + (MAP_LAYERS.props ? 'on' : '') + '"><i style="background:#2f6fed"></i>물류센터<b>' + n(c.props) + '</b></button>' +
        '<button type="button" data-mlayer="sites" class="' + ((MAP_LAYERS.dev || MAP_LAYERS.mpl) ? 'on' : '') + '"><i style="background:#65a30d"></i>사업지<b>' + n(sites) + '</b></button>' +
      '</div>' +
      '<div class="vsum-n">' + (areaOk ? '지역 내 건수(NBL 데이터 좌표 기준)' : '전체 건수(좌표 기준)') + ' · 사업지 = 부지 ' + n(c.mpl) + ' + 개발 ' + n(c.dev) + '</div>' +
      '<div class="vsum-act">' +
        (areaOk ? '<button type="button" class="primary" data-vgo="area">수요지역 보기</button>' : '') +
        '<button type="button" data-vgo="list">후보 목록</button>' +
        '<button type="button" class="' + (F.zlayer ? 'on' : '') + '" data-vgo="zone">용도지역</button>' +
        '<button type="button" class="' + (+F.vstage === 0 ? 'on' : '') + '" data-vstage="0" title="핵심 권역(용인·오산·화성·수원)만">핵심 권역만</button>' +
        '<button type="button" class="' + (SOLO.on && SOLO.key === 'vestas' ? 'on' : '') + '" data-solo="vestas">베스타스 후보만</button>' +
      '</div></div>';
  }

  /* 후보 목록 표 */
  /* ── 매각·소유·자문 — 조사 결과(2026-12-16)를 후보 데이터의 deal 객체로 받아 한 곳에서 읽습니다.
     sale 문자열의 앞머리로 단계를 나누고, 목록에는 배지+짧은 설명만, 설명장에는 전체를 씁니다. */
  function dealOf(x) { return (x && x.deal) || null; }
  function dealState(s) {
    var t = String(s || '');
    if (/^수의계약/.test(t)) return { k: 'nego', t: '수의계약 가능', c: 'dl-nego' };
    if (/^공매·경매|^공매|^경매/.test(t)) return { k: 'auction', t: '공매·경매', c: 'dl-auction' };
    if (/^공개 매각/.test(t)) return { k: 'bid', t: '공개 매각·자문사 선임', c: 'dl-bid' };
    if (/^매도의사/.test(t)) return { k: 'willing', t: '매도의사 확인·비공개', c: 'dl-willing' };
    if (/^매각 의사 없음|^매각의사 없음/.test(t)) return { k: 'no', t: '매각 의사 없음·미확인', c: 'dl-unknown' };
    if (/^운용 중/.test(t)) return { k: 'op', t: '운용 중·미확인', c: 'dl-unknown' };
    return { k: 'unknown', t: '미확인', c: 'dl-unknown' };
  }
  function dealBadge(x, short) {    var d = dealOf(x); if (!d) return '';
    var st = dealState(d.sale);
    return '<span class="dl ' + st.c + '">' + esc(st.t) + '</span>' +
      (short && d.sale_short ? '<span class="dl-s">' + esc(d.sale_short) + '</span>' : '');
  }
  /* 목록의 3만 평 판정 칸 — 상태와 차이만 짧게(전문은 설명장). */
  function vStateHTML(it) {
    var s = String(it.verdict || it.status || '—');
    var m = s.match(/^(충족|미달|조건부|산출 불가|판정 보류)/);
    var lbl = m ? m[1] : s.slice(0, 10);
    var cls = /^충족/.test(lbl) ? 'ok' : (/^미달/.test(lbl) ? 'bad' : (/^조건부/.test(lbl) ? 'mid' : 'na'));
    var d = '';
    if (it.judge && it.judge.delta_py != null) {
      var v = +it.judge.delta_py;
      d = ' ' + (v >= 0 ? '+' : '−') + n(Math.abs(v)) + '평';
    }
    return '<b class="vstt ' + cls + '">' + esc(lbl + d) + '</b>';
  }
  function vTableHTML() {
    if (!VITEMS.length) {
      return '<div class="vempty"><b>후보 데이터가 아직 연결되지 않았습니다.</b><br>' +
        '<span class="mini">3트랙(A 신축부지 / B 리모델링·증축 / D 운용사 보유) 후보가 나오면 <code>data/nbl_vestas.js</code> 의 <code>items</code> 에 넣으면 이 목록·지도·설명장이 그대로 붙습니다.</span></div>';
    }
    var rows = VITEMS.map(function (it) {
      var key = vFull(it);
      var sel = KMAP.selected === 'vestas:' + it.no;
      return '<tr data-vrow="' + esc(it.no) + '" class="' + (sel ? 'sel' : '') + '">' +
        '<td class="vn"><b>' + esc(it.no) + '</b></td>' +
        '<td class="vnm"><b>' + esc(it.name) + '</b> ' + (+F.vstage === 0 && vTier(it) === 0 ? '' : vBadge(it)) + (it.new_of ? '<span class="vnew">신규</span>' : '') + (key ? '<span class="vok">3만 평 충족</span>' : (vNear(it) ? '<span class="vnear">3만 평 조건부</span>' : '')) + '</td>' +
        '<td class="vad">' + esc(it.address || '') + '</td>' +
        '<td class="vsz"><span>' + esc(it.land ? '대지 ' + it.land : '대지 미확인') + '</span><span class="mini">' + esc(it.gfa ? '연면적 ' + it.gfa : '') + '</span></td>' +
        '<td class="vtp"><span class="vtd" style="background:' + trackColor(it.track) + '"></span>' + esc(it.track ? trackName(it.track) : '—') + '</td>' +
        '<td class="vst">' + vStateHTML(it) + '</td>' +
        '<td class="vdl">' + (dealOf(it) ? dealBadge(it, true) : '<span class="dl dl-unknown">미확인</span>') + '</td>' +
        '<td class="vow">' + esc((dealOf(it) && dealOf(it).owner) || it.owner || '미확인') + '</td>' +
        '<td class="vg"><span class="mini">' + esc(String(it.grade || massOf(it).grade || '').slice(0, 40)) + '</span></td></tr>';
    }).join('');
    return '<div class="vtw"><table class="vt fx"><thead><tr>' +
      '<th class="c1">번호</th><th class="c2">명칭</th><th class="c3">소재지</th><th class="c4">대지 / 연면적</th><th class="c6">트랙</th><th class="c8">3만 평 판정</th><th class="c11">매각 단계</th><th class="c9">소유</th><th class="c10">등급</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="vfoot mini">행을 누르면 지도로 이동하고 설명장(개략설계 매스 포함)이 열립니다. 좌표가 없는 건은 목록에만 남습니다.<br>' +
      '핵심 권역: ' + esc(VDEMAND.join('·')) + ' ' + n(VALL.filter(function (x) { return vTier(x) === 0; }).length) + '건' +
      (F.vstage >= 1 ? ' · 1차 확장(안성·이천) ' + n(VALL.filter(function (x) { return vTier(x) === 1; }).length) + '건' : '') +
      (F.vstage >= 2 ? ' · 2차 확장(평택·안산·광주) ' + n(VALL.filter(function (x) { return vTier(x) === 2; }).length) + '건' : '') +
      ' — 지금 ' + n(VITEMS.length) + '건 표시</div>';
  }

  /* 설명장 */
  function vBar(rows, target) {
    var tgt = +target || 30000;
    var max = tgt;
    rows.forEach(function (r) { if (r.v > max) max = r.v; });
    max = max * 1.12;
    var H = 16, G = 8, W = 330, X0 = 70, BW = W - X0 - 8;
    var h = rows.length * (H + G) + 12;
    var svg = '<svg class="vsvg" viewBox="0 0 ' + W + ' ' + h + '" aria-hidden="true">';
    rows.forEach(function (r, i) {
      var y = i * (H + G) + 6;
      var w = Math.max(2, (r.v / max) * BW);
      svg += '<text x="0" y="' + (y + 11) + '" font-size="10" fill="#5b6a7a">' + esc(r.k) + '</text>';
      svg += '<rect x="' + X0 + '" y="' + y + '" width="' + BW + '" height="' + H + '" rx="3" fill="#eef1f5"/>';
      svg += '<rect x="' + X0 + '" y="' + y + '" width="' + w.toFixed(1) + '" height="' + H + '" rx="3" fill="' + r.c + '"/>';
      svg += '<text x="' + (X0 + 6) + '" y="' + (y + 11.5) + '" font-size="10" font-weight="700" fill="#ffffff">' + esc(r.t) + '</text>';
    });
    var x30 = X0 + (tgt / max) * BW;
    svg += '<line x1="' + x30.toFixed(1) + '" y1="0" x2="' + x30.toFixed(1) + '" y2="' + (h - 12) + '" stroke="#b45309" stroke-width="1.2" stroke-dasharray="4 3"/>';
    svg += '<text x="' + x30.toFixed(1) + '" y="' + (h - 2) + '" font-size="9" fill="#b45309" text-anchor="middle">' + (tgt % 10000 === 0 ? (tgt / 10000) + '만 평' : n(tgt) + '평') + '</text>';
    svg += '</svg>';
    return svg;
  }
  function vDealHTML(it) {
    var d = it.deal; if (!d) return '';
    var h = '<section class="vsec"><h4>매각·소유·자문 <span class="mini">매각 단계 · 소유주 · 자문사 · 가격</span></h4>';
    h += '<div class="dlrow">' + dealBadge(it, false) + '</div>';
    if (d.sale) h += '<p class="vnote">' + esc(String(d.sale).replace(/^(수의계약 가능|공매·경매|공개 매각\(자문사 선임\)|매도의사 확인·비공개|매각 의사 없음·미확인|매각의사 없음·미확인|운용 중)\s*—\s*/, '')) + '</p>';
    h += '<div class="vkv">';
    function rw(k, v) { h += '<div class="vr2"><span>' + k + '</span><b>' + esc(v || '미확인') + '</b></div>'; }
    rw('소유주', d.owner);
    rw('매도 자문사', d.advisor);
    var pl = String(d.price_label || '');
    var pv = String(d.price || '미확인');
    rw('가격', (pl && pl !== '미확인' && pv !== '미확인' ? pl + ' · ' : '') + pv);
    rw('담당(공개)', d.contact);
    rw('기준일', d.asof);
    rw('확인 등급', d.grade);
    h += '</div>';
    var src = [];
    if (d.sale_basis) src.push('단계 근거: ' + d.sale_basis);
    if (d.source) src.push('출처: ' + d.source);
    if (src.length) h += '<p class="vnote">' + esc(src.join(' · ')) + '</p>';
    if (d.note) h += '<p class="vnote">' + esc(d.note) + '</p>';
    return h + '</section>';
  }
  /* 3만 평 판정 — 발표 덱(2026-12-16)과 같은 판정 줄.
     후보 데이터에 judge{basis, calc, cap_py, delta_py, state, note, src, grade} 가 있는 건만 그립니다.
     허가 연면적과 용적 상한이 어긋나는 건은 note 에 그 사실을 적어 두고, 판정 보류는 delta 를 '상한 기준'으로 병기합니다. */
  function vJudgeHTML(it) {
    var j = it.judge; if (!j) return '';
    var st = String(j.state || '');
    var cls = (st === '충족') ? 'ok' : (st === '판정 보류' ? '' : 'bad');
    var vt = st;
    if (j.delta_py != null) {
      var d = +j.delta_py;
      var sign = d >= 0 ? '+' : '−';
      vt = (st === '판정 보류') ? '판정 보류 (상한 기준 ' + sign + n(Math.abs(d)) + '평)' : st + ' ' + sign + n(Math.abs(d)) + '평';
    }
    var h = '<section class="vsec"><h4>3만 평 판정 <span class="mini">' + esc(j.basis || '') + '</span></h4><div class="vkv">';
    function rw(k, v, c) { if (v) h += '<div class="vr2"><span>' + k + '</span><b class="' + (c || '') + '">' + esc(v) + '</b></div>'; }
    rw('연면적', it.gfa);
    rw('계산', j.calc ? (j.calc + (j.cap_py ? ' = ' + n(j.cap_py) + '평' : '')) : '');
    rw('판정', vt, cls);
    rw('근거', j.src);
    rw('확인 등급', j.grade);
    h += '</div>';
    if (j.note) h += '<p class="vnote">' + esc(j.note) + '</p>';
    return h + '</section>';
  }
  function vMassHTML(it) {
    var m = it.mass || {}, co = it.code || {}, z = it.zone || {};
    var ms = massOf(it);
    /* 개략 연면적 = 대지 × 용적 상한(cap_gfa_py). 목표 연면적(need_gfa_py)을 연면적으로 보여 주지 않습니다. */
    var capPy = (+ms.cap_gfa_py || 0);
    var showCap = capPy > 0 && capPy !== +m.existing_py;
    var rows = [];
    if (m.existing_py) rows.push({ k: '현 연면적', v: +m.existing_py, c: '#0f766e', t: n(m.existing_py) + '평' });
    if (showCap) rows.push({ k: '개략 연면적', v: capPy, c: '#b08d3f', t: n(capPy) + '평' });
    else if (!m.existing_py && it.avail_py) rows.push({ k: '임대가능', v: +it.avail_py, c: '#b08d3f', t: n(it.avail_py) + '평' });
    var html = '<section class="vsec"><h4>면적 <span class="mini">3만 평 기준</span></h4>';
    if (rows.length) html += vBar(rows);
    html += '<div class="vkv">';
    function rw(k, v, cls) { if (v) html += '<div class="vr2"><span>' + k + '</span><b class="' + (cls || '') + '">' + esc(v) + '</b></div>'; }
    rw('연면적', it.gfa);
    rw('대지', it.land);
    rw('임대 가능', it.avail ? it.avail + (it.avail_grade ? ' (' + it.avail_grade + ')' : '') : '미확인');
    rw('준공', it.built);
    rw('온도', it.temp);
    if (showCap) rw('개략 연면적', n(capPy) + '평 · 약 ' + (m.floors || '?') + '층 상당', '');
    /* 판정 줄이 따로 있는 건은 여기서 같은 판정을 두 번 쓰지 않습니다. */
    if (m.verdict && !it.judge) rw('3만 평 대비', m.verdict + ' (' + (m.delta > 0 ? '+' : '') + n(m.delta) + '평)', m.delta >= 0 ? 'ok' : 'bad');
    html += '</div>';
    if (m.note) html += '<p class="vnote">' + esc(m.note) + '</p>';
    return html + '</section>';
  }
  function vMassStudyHTML(it) {
    var ms = massOf(it); if (!ms || !Object.keys(ms).length) return '';
    var co = it.code || {};
    function rw(k, v, cls) { return v ? '<div class="vr2"><span>' + k + '</span><b class="' + (cls || '') + '">' + esc(v) + '</b></div>' : ''; }
    var shortTxt = '';
    if (ms.short_py != null) shortTxt = (+ms.short_py > 0) ? '미달 ' + n(Math.abs(+ms.short_py)) + '평' : '충족 ' + n(Math.abs(+ms.short_py)) + '평';
    var html = '<section class="vsec"><h4>개략설계 매스 <span class="mini">목표 3만 평(30,000평)</span></h4><div class="vkv">';
    html += rw('목표 연면적', n(ms.target_py || 30000) + '평');
    html += rw('필요 대지', ms.land_py ? n(ms.land_py) + '평' : (ms.need_land_py ? n(ms.need_land_py) + '평' : '산출불가'));
    html += rw('건축면적', ms.footprint_py ? n(ms.footprint_py) + '평' : '산출불가');
    html += rw('층수', ms.floors ? esc(String(ms.floors)) + '층' : '산출불가');
    html += rw('용적 상한', ms.cap_gfa_py ? n(ms.cap_gfa_py) + '평' : '산출불가');
    html += rw('기존 연면적', ms.existing_py ? n(ms.existing_py) + '평' : '');
    html += rw('증축분', ms.expand_py ? n(ms.expand_py) + '평' : '');
    html += rw('3만 평 대비', shortTxt, shortTxt.indexOf('미달') === 0 ? 'bad' : 'ok');
    html += rw('건폐·용적', co.bcr ? '건폐 ' + ms.bcr + '% · 용적 ' + ms.far + '%' : '');
    html += rw('등급', ms.grade || '산출불가', /확인/.test(String(ms.grade || '')) ? 'ok' : '');
    html += '</div>';
    if (it.verdict) html += '<p class="vnote">판정: ' + esc(it.verdict) + '</p>';
    if (ms.note) html += '<p class="vnote">' + esc(ms.note) + '</p>';
    if (ms.src) html += '<p class="vnote">출처: ' + esc(ms.src) + '</p>';
    return html + '</section>';
  }
  /* ── 베스타스 후보 → 매칭된 소개 물건(TR 자동 매칭 결과) ────────────────
     새 매칭 규칙을 만들지 않고 기존 trMatches() 결과(점수 40점 이상, 상위 12건)를 그대로 씁니다.
     이 후보를 직접 매칭한 TR·매입 수요가 있으면 그 수요의 결과를, 없으면 베스타스자산운용
     매입 수요의 결과를 보여 줍니다. */
  var VMHITS = {};
  var TR_AXN = null;
  function trAxN(k) {
    if (!TR_AXN) { TR_AXN = {}; TR_AXES.forEach(function (a) { TR_AXN[a.k] = a; }); }
    return TR_AXN[k] || { n: k, w: 0 };
  }
  function vMatchHits(it) {
    var key = String(it.no || '');
    if (VMHITS[key]) return VMHITS[key];
    var demands = M.all('tr').concat(M.all('buys'));
    var hits = [];
    function rowsOf(d) {
      try { return trMatches(d).filter(function (r) { return r.score >= 40; }); } catch (e) { return []; }
    }
    demands.forEach(function (d) {
      var rows = rowsOf(d);
      var mine = rows.filter(function (r) { return r.c.t === 'vestas' && String(r.c.id) === String(it.no); })[0];
      if (mine) hits.push({ d: d, mine: mine, rows: rows.slice(0, 12) });
    });
    if (!hits.length) {
      var vb = demands.filter(function (d) { return /베스타스자산운용/.test(String(d.company || '')); })[0];
      if (vb) {
        var rr = rowsOf(vb);
        if (rr.length) hits.push({ d: vb, mine: null, rows: rr.slice(0, 12) });
      }
    }
    VMHITS[key] = hits;
    return hits;
  }
  function vMatchRowsHTML(rows, selfNo) {
    return '<div class="dmd">' + rows.map(function (r) {
      var sz = r.c.gfa ? n(Math.round(r.c.gfa)) + '평' : (r.c.land ? '대지 ' + n(Math.round(r.c.land)) + '평' : '면적 미확인');
      var self = (r.c.t === 'vestas' && String(r.c.id) === String(selfNo));
      return '<div class="dmd-row"><span class="tag ' + (r.c.kind === '후보 부지' ? '' : 'tr') + '">' + esc(r.c.kind) + '</span>' +
        '<button type="button" class="linkish" data-gomap="' + esc(r.c.key) + '">' + esc(r.c.name) + '</button>' + (self ? ' <span class="tag warn">이 건</span>' : '') +
        '<div class="dmd-main"><div class="mini">' + esc(r.c.region || '권역 미확인') + ' · ' + sz + '</div>' +
        '<div class="dmd-why">' + r.axes.map(function (a) {
          var ax = trAxN(a.k);
          return '<span class="ax ' + (ax.w && a.got >= ax.w ? 'ok' : (a.got > 0 ? 'part' : 'no')) + '">' + esc(ax.n) + ' ' + a.got + '/' + ax.w + '</span>' + esc(a.note);
        }).join(' · ') + '</div></div>' +
        '<span class="dmd-score">' + r.score + '점 ' + esc(r.verdict || '') + '</span></div>';
    }).join('') + '</div>';
  }
  function vMatchedHTML(it) {
    var hits = vMatchHits(it);
    if (!hits.length) return '';
    var h = '<section class="vsec vs-match"><h4>소개 물건 · TR 자동 매칭</h4>';
    hits.forEach(function (hit) {
      var d = hit.d;
      h += '<p class="vnote" style="margin:0 0 6px"><b>' + esc((d.no || '') + ' · ' + (d.company || '')) + '</b>' +
        (hit.mine ? ' — 이 후보 ' + hit.mine.score + '점 · ' + esc(hit.mine.verdict || '') : ' — 베스타스자산운용 매입 수요 자동 매칭') +
        ' <span class="mini">후보 ' + n(hit.rows.length) + '건</span></p>';
      h += vMatchRowsHTML(hit.rows, it.no);
      h += '<p style="margin:6px 0 0"><button type="button" class="btn sm line" data-trmatch="' + esc(d.id) + '">🤖 자동 매칭 전체 보기</button></p>';
    });
    h += '<p class="vnote">TR·매입 수요 조건(권역·면적·온도·거래형태·가격)으로 계산한 기존 자동 매칭 결과(40점 이상)입니다. 후보 추천이며 계약 가능성 판단이 아닙니다.</p>';
    return h + '</section>';
  }
  function vSetSel(it) {
    VSEL = String(it.no);
    var ex = {}; ex['vestas:' + it.no] = 1;
    vMatchHits(it).forEach(function (h) { h.rows.forEach(function (r) { ex[r.c.key] = 1; }); });
    VEX = ex;
  }
  function vSlideHTML(it) {
    var z = it.zone || {}, co = it.code || {}, m = it.mass || {};
    var full = vFull(it);
    var html = '<div class="mpcard"><div class="vs-head"><span class="vs-no">' + esc(it.no) + '</span>' + vBadge(it) +
      '<span class="vs-tag" style="background:' + (it.track ? trackColor(it.track) : vTempColor(it.temp)) + '">' + esc(it.track ? trackName(it.track) : (it.temp || '온도 미확인')) + '</span>' +
      (full ? '<span class="vs-ok">3만 평 충족</span>' : (vNear(it) ? '<span class="vs-near">3만 평 조건부</span>' : '')) +
      '<span class="sp"></span><button type="button" class="mp-x" data-kclose aria-label="닫기">×</button></div>';
    html += '<h2 class="vs-t">' + esc(it.name) + '</h2>';
    html += '<div class="vs-loc">' + esc(it.address || '') + (it.jibun ? ' · ' + esc(it.jibun) : '') + '</div>';
    html += '<div class="vs-loc mini">핀 ' + (vValid(it) ? esc(it.prec || '좌표 확인') : '위치 미확인(좌표 없음)') + ' · 기준일 ' + esc(it.asof || VX.meta && VX.meta.built || '') + '</div>';
    html += '<div class="mp-scroll">';
    html += vMatchedHTML(it);
    html += vMassHTML(it);
    html += vJudgeHTML(it);
    var cand = candOf('vestas', it.no);
    if (cand) {
      html += rvMassBlock(cand, RVT.target);
      if (it.deal) html += vDealHTML(it); else html += ownerHTML(cand, { compact: true });
      html += caseHTML(cand, { compact: true });
    } else {
      html += vMassStudyHTML(it);
    }
    var hasRent = !!(it.avail || it.rent || it.mgmt || it.deposit || it.term);
    if (hasRent) {
    html += '<section class="vsec"><h4>임대 조건</h4><div class="vkv">';
    [['임대 가능', it.avail], ['임대료', it.rent], ['관리비', it.mgmt], ['보증금', it.deposit], ['임대 기간', it.term], ['상태', it.status]].forEach(function (r) {
      if (r[1]) html += '<div class="vr2"><span>' + r[0] + '</span><b>' + esc(r[1]) + '</b></div>';
    });
    html += '</div>' + (it.rent_grade ? '<p class="vnote">임대료 등급: ' + esc(it.rent_grade) + '</p>' : '') + '</section>';
    }
    html += '<section class="vsec"><h4>필지 조건</h4><div class="vkv">';
    html += '<div class="vr2"><span>용도지역</span><b>' + esc(z.zone || '미확인') + '</b></div>';
    if (z.grade) html += '<div class="vr2"><span>확인 등급</span><b>' + esc(z.grade) + (z.asof ? ' · ' + esc(z.asof) : '') + '</b></div>';
    if (co.bcr) html += '<div class="vr2"><span>건폐·용적</span><b>건폐 ' + esc(String(co.bcr)) + '% · 용적 ' + esc(String(co.far)) + '%</b></div>';
    if (co.basis) html += '<div class="vr2"><span>근거</span><b>' + esc(co.basis) + '</b></div>';
    if (z.reg && z.reg.length) html += '<div class="vr2"><span>지정 규제</span><b>' + esc(z.reg.join(' · ')) + '</b></div>';
    html += '</div>' + (z.src ? '<p class="vnote">용도지역 출처: ' + esc(z.src) + '</p>' : '') + '</section>';
    if (it.note) html += '<section class="vsec"><h4>비고</h4><div class="mp-note">' + esc(it.note) + '</div></section>';
    html += '<section class="vsec"><h4>출처 · 확인 등급</h4><div class="vkv">';
    if (it.grade) html += '<div class="vr2"><span>등급</span><b>' + esc(it.grade) + '</b></div>';
    if (it.source) html += '<div class="vr2"><span>출처</span><b class="mini">' + esc(it.source) + '</b></div>';
    html += '</div></section>';
    html += '</div>';
    html += '<div class="vs-foot">' +
      '<button type="button" class="mp-btn" data-vprev="1" aria-label="이전 후보">‹</button>' +
      '<span class="mini">' + (vIdx(it.no) + 1) + ' / ' + VITEMS.length + '</span>' +
      '<button type="button" class="mp-btn" data-vnext="1" aria-label="다음 후보">›</button>' +
      '<span class="sp"></span>' +
      '</div></div>';
    return html;
  }
  function vIdx(no) { for (var i = 0; i < VITEMS.length; i++) if (String(VITEMS[i].no) === String(no)) return i; return -1; }

  /* 선택 강조 — 다른 핀은 흐리게 */
  function vDim(no) {
    Object.keys(KMAP.index).forEach(function (k) {
      var mk = KMAP.index[k]; if (!mk || !mk.__items) return;
      var on = mk.__items.some(function (a) { return (a.t === 'vestas' && String(a.x.no) === String(no)) || mapExtraOn(a.t, a.x); });
      try { mk.setOpacity(!no || on ? 1 : 0.26); } catch (e) {}
    });
    (VIEW.pins || []).forEach(function (c) {
      var dm = c.getAttribute('data-map') || '';
      var on = dm === 'vestas:' + no || !!(VEX && VEX[dm]);
      c.setAttribute('fill-opacity', !no ? '0.85' : (on ? '1' : '0.2'));
    });
  }
  function vFocus(it) {
    if (!(KMAP.ready && KMAP.map) || !vValid(it)) return;
    try {
      var pos = new kakao.maps.LatLng(+it.lat, +it.lng);
      KMAP.map.setLevel(7);
      var proj = KMAP.map.getProjection();
      var dx = 0;
      var pn = $('#mapDetail');
      if (pn && pn.classList.contains('on') && window.innerWidth > 1080) dx = 195;
      var c = pos;
      if (dx) {
        var pt = proj.pointFromCoords(pos);
        c = proj.coordsFromPoint(new kakao.maps.Point(pt.x + dx, pt.y));
      }
      KMAP.map.setCenter(c);
    } catch (e) { try { KMAP.map.setCenter(new kakao.maps.LatLng(+it.lat, +it.lng)); } catch (e2) {} }
  }
  function vFocusSvg(it) {
    if (!VIEW.svg) return;
    var xy = project(+it.lat, +it.lng);
    var kk = 6;
    var t = clampT(kk, MAP_W / 2 - xy[0] * kk, MAP_H / 2 - xy[1] * kk);
    mapAnimateTo(kk, t[0], t[1]);
  }
  function vOpen(no, o) {
    o = o || {};
    var it = VBY[String(no)];
    if (!it) return;
    KMAP.selected = 'vestas:' + it.no;
    vSetSel(it);            /* 이 건 + 매칭된 소개 물건만 지도에 표시(레이어는 기본 off 그대로) */
    var panel = $('#mapDetail');
    if (panel) panel.classList.add('on');
    var mv = $('.mapview'); if (mv && window.innerWidth > 1080) mv.classList.add('vdetail');
    if (panel) {
      kmapUpdate();         /* 마커·목록·범례·대체 지도와 패널(vSlideHTML)을 다시 그립니다 */
      if (!panel.innerHTML) panel.innerHTML = vSlideHTML(it);
    }
    $$('[data-vrow]').forEach(function (b) { b.classList.toggle('sel', b.getAttribute('data-vrow') === String(it.no)); });
    var row = $('[data-vrow].sel'); if (row && row.scrollIntoView) { try { row.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    vDim(it.no);
    if (vValid(it)) { mapFocusSet(it, 7); }
    else toast('위치 미확인 — 좌표가 없어 지도로 이동하지 않습니다.');
  }
  function vStep(d) {
    if (!VITEMS.length) return;
    var cur = KMAP.selected.indexOf('vestas:') === 0 ? vIdx(KMAP.selected.slice(7)) : -1;
    var i = (cur + d + VITEMS.length) % VITEMS.length;
    vOpen(VITEMS[i].no);
  }

  /* 수요 지역 경계 — 카카오 폴리곤 */
  var KAREA = [];
  function kmapAreaDraw() {
    if (!KMAP.ready || !KMAP.map) return;
    KAREA.forEach(function (p) { try { p.setMap(null); } catch (e) {} });
    KAREA = [];
    if (!F.varea) return;
    ((VX.area && VX.area.cities) || []).forEach(function (cc) {
      try {
        var path = cc.ring.map(function (p) { return new kakao.maps.LatLng(p[0], p[1]); });
        KAREA.push(new kakao.maps.Polygon({
          map: KMAP.map, path: path, strokeWeight: 2, strokeColor: '#a16207',
          strokeOpacity: .95, strokeStyle: 'dashed', fillColor: '#b08d3f', fillOpacity: .12
        }));
      } catch (e) {}
    });
  }
  function vAreaSync() {
    var ag = document.getElementById('vareaG');
    if (ag) ag.setAttribute('opacity', F.varea ? 1 : 0);
  }
  function vGoArea() {
    F.varea = true; F.vmode = '';
    MAP_LAYERS.vestas = true;
    /* 수요지역은 후보 한 건의 설명장(오른쪽 400px)·목록 펼침(왼쪽 941px)과 겹치지 않게
       지도를 넓게 쓴 뒤 경계를 담습니다. 페널은 닫고 왼쪽은 기본 폭으로 돌립니다. */
    try { kmapCloseDetail(); } catch (e) {}
    var sd = $('#mapSide'); if (sd) { sd.classList.remove('vmode'); sd.classList.remove('open'); }
    var mv0 = $('.mapview'); if (mv0) { mv0.classList.remove('vlist'); mv0.classList.remove('vdetail'); }
    $$('[data-vmode]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-vmode') !== 'vestas'); });
    kmapUpdate();
    vAreaSync();
    var bx = vBox();
    if (!bx) return;
    /* 폭이 바뀐 뒤(다음 프레임) 배율을 계산하고, 실제 표시 범위가 경계를 담는지 확인합니다. */
    var fitArea = function () { if (KMAP.ready) { kmapSize(); kmapRegion(bx, 0.07); } else { mapFitBox(bx); } };
    if (KMAP.ready) setTimeout(fitArea, 120); else fitArea();
  }

  /* ── 요청·회신 ───────────────────────────────────── */
  function viewRequests() {
    if (!admOn()) return ADMIN_ONLY_HTML;
    var reqs = M.requests();
    var html = head('요청·회신', 'TR 니즈로 외부 파트너에게 요청서를 만들고, 받은 회신을 건별로 남깁니다.',
      '<button class="btn primary" data-new="request">＋ 요청서 작성</button>');
    html += '<div class="note" style="margin-bottom:14px">' + esc(CFG.outbound.note) + '</div>';
    if (!reqs.length) {
      html += '<div class="panel"><div class="empty">아직 요청서가 없습니다. TR 건에서 <b>요청서 만들기</b>를 누르면 여기에 쌓입니다.</div></div>';
      return html;
    }
    html += '<div class="panel"><div class="tbl-wrap"><table><thead><tr><th>요청</th><th>연결 TR</th><th>대상</th><th>상태</th><th class="num">회신</th><th>작성</th><th>담당</th></tr></thead><tbody>';
    reqs.forEach(function (r) {
      var pn = (r.partners || []).map(function (id) { var p = M.partners().filter(function (x) { return x.id === id; })[0]; return p ? p.name : id; }).join(', ');
      html += '<tr data-open="request:' + esc(r.id) + '"><td class="c-name">' + esc(r.title) + '<span class="sub">' + esc((r.body || '').slice(0, 60)) + '</span></td>' +
        '<td class="mini">' + esc(r.trId || '—') + '</td><td>' + esc(pn || '—') + '</td>' +
        '<td><span class="tag ' + (r.status === '회신 접수' ? 'done' : 'tr') + '">' + esc(r.status) + '</span></td>' +
        '<td class="num">' + n((r.replies || []).length) + '</td><td class="mini">' + esc(r.created) + '</td><td>' + ownerChip(r.owner) + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  /* ── TR·매입 수요 → NBL 내부 자동 매칭 ────────────────────────────────
     데이터는 앱 안에 있는 것만 씁니다(외부 호출 없음). 축·배점은 사내 파트너 매칭과
     같은 방식(축별 배점 합계 100점)으로 두고, 값이 비어 있는 축은 점수를 만들지 않고
     '확인 필요'로 표시합니다. 결과는 후보 추천이며 계약 가능성 판단이 아닙니다. */
  var TR_AXES = [
    { k: 'region', n: '권역', w: 30, d: '희망 권역·소재지 안에 있는가' },
    { k: 'area', n: '면적', w: 25, d: '희망 면적 범위에 들어오는가' },
    { k: 'temp', n: '온도', w: 15, d: '상온·저온 조건이 맞는가' },
    { k: 'deal', n: '거래 형태', w: 15, d: '임차/매입 성격에 맞는 후보인가' },
    { k: 'price', n: '가격·예산', w: 15, d: '예산·평당 단가 범위에 들어오는가' }
  ];
  function trAreaRange(tr) {
    var s = String((tr && tr.area) || '');
    var m = s.match(/([\d,]+(?:\.\d+)?)\s*~\s*([\d,]+(?:\.\d+)?)\s*평/);
    if (m) return [parseFloat(m[1].replace(/,/g, '')), parseFloat(m[2].replace(/,/g, ''))];
    m = s.match(/([\d,]+(?:\.\d+)?)\s*평/);
    if (m) { var v = parseFloat(m[1].replace(/,/g, '')); return [v, v]; }
    return null;
  }
  function trTemp(tr) {
    var s = String((tr && (tr.area || '')) + ' ' + ((tr && tr.memo) || ''));
    if (/저온|냉장|냉동/.test(s) && !/상온/.test(s)) return '저온';
    if (/상온/.test(s)) return '상온';
    return '';
  }
  var NBL_CITIES = ['용인','오산','화성','수원','안성','이천','광주','평택','안산','김포','시흥','부천','인천','서울','군포','의왕','하남','남양주','양주','포천','파주','고양','음성','진천','청주','천안','아산','세종','대전','부산','김해','양산','대구','전주','익산','논산','당진','김천','구미','칠곡','울산','여주','양평','안양','광명','의정부','동두천','홍성','예산','원주','춘천','강릉','목포','여수','순천','사천','진주','창원','포항','경주','안동','구리','성남','과천','오창'];
  function citySet(text) {
    if (M.citySet) return M.citySet(text);
    var t = String(text || ''), out = [];
    NBL_CITIES.forEach(function (c) { if (t.indexOf(c) >= 0 && out.indexOf(c) < 0) out.push(c); });
    return out;
  }
  function perPyOf(priceText) {
    var s = String(priceText || '');
    var m = s.match(/평당\s*([\d,.]+)\s*(만\s*원|억\s*원|억)/);
    if (!m) return null;
    var v = parseFloat(m[1].replace(/,/g, ''));
    return /억/.test(m[2]) ? v * 10000 : v;   /* 만원/평 */
  }
  function trBudget(tr) {
    var raw = [tr.rent, tr.price].filter(Boolean).join(' / ');
    return { perPy: perPyOf(raw), text: raw };
  }
  function candSize(c) { return +(c.gfa || c.land || 0); }
  function candPerPy(c) {
    var pr = candPrice(c);
    if (pr && pr.v && c.land) return pr.v * 1e4 / c.land;
    var x = c.x || {};
    var now = x.price_now || [];
    for (var i = 0; i < now.length; i++) {
      var m = String(now[i].per_py || '').match(/([\d,.]+)\s*만원/);
      if (m) return parseFloat(m[1].replace(/,/g, ''));
    }
    return null;
  }
  function trMatches(tr) {
    if (!tr) return [];
    var range = trAreaRange(tr), temp = trTemp(tr), deal = String(tr.deal || '임차'), budget = trBudget(tr);
    var trText = String((tr.region || '') + ' ' + (tr.title || ''));
    var tokens = trText.split(/[·,/()\[\]\s]+/).filter(function (x) { return String(x).replace(/[^\w가-힣]/g, '').length >= 2; });
    var wide = /수도권|경기|인천|서울/.test(trText);
    var trCities = citySet(String(tr.region || '') + ' ' + String(tr.title || ''));
    var out = [];
    rvPop().forEach(function (c) {
      var axes = [], score = 0;
      /* 1) 권역 */
      var ct = String((c.region || '') + ' ' + (c.address || '') + ' ' + (c.name || ''));
      var hit = false;
      tokens.forEach(function (tk) { if (/시$|군$|구$|동$|읍$|면$|리$/.test(tk) || tk.length >= 2) { if (ct.indexOf(tk) >= 0) hit = true; } });
      var regionGot, regionNote;
      /* 희망 권역에 시·군이 2개 이상 적혀 있으면 그 목록을 기준으로 삼습니다 — 수도권이라는 이유로 다른 시를 후보로 올리지 않습니다. */
      if (trCities.length) {
        var propCities = (ct.match(/[가-힣]+(?:시|군|구)/g) || []);
        hit = propCities.some(function (pc) { return trCities.indexOf(pc) >= 0; });
        regionGot = hit ? 30 : 0;
        regionNote = hit ? '희망 권역 일치(' + trCities.join('·') + ')' : '희망 권역 밖(' + trCities.join('·') + ')';
      } else {
        regionGot = hit ? 30 : (wide && /경기|인천|서울|수도권/.test(ct) ? 18 : 0);
        regionNote = hit ? '희망 권역 일치' : (regionGot ? '수도권 범위(부분 일치)' : (c.region ? '희망 권역 밖' : '권역 미확인'));
      }
      axes.push({ k: 'region', got: regionGot, note: regionNote });
      /* 2) 면적 */
      var size = candSize(c), areaGot = 0, areaNote = '후보 면적 미확인';
      if (!range) areaNote = 'TR 희망 면적 미확인';
      else if (!size) areaNote = '후보 면적 미확인';
      else if (size >= range[0] && size <= range[1]) { areaGot = 25; areaNote = '희망 범위 안'; }
      else if (size >= range[0] * 0.8 && size <= range[1] * 1.3) { areaGot = 15; areaNote = '범위에 근접(±20~30%)'; }
      else if (size >= range[0] * 0.5 && size <= range[1] * 2) { areaGot = 5; areaNote = '범위와 차이 큼'; }
      else areaNote = '희망 면적과 불일치';
      axes.push({ k: 'area', got: areaGot, note: areaNote + (size ? ' (' + n(Math.round(size)) + '평)' : '') });
      /* 3) 온도 */
      var ctemp = String(c.temp || '');
      var tempGot = 0, tempNote = '후보 온도 미확인';
      if (!temp) tempNote = 'TR 온도 조건 없음';
      else if (!ctemp) tempNote = '후보 온도 미확인';
      else if (ctemp.indexOf(temp) >= 0) { tempGot = 15; tempNote = temp + ' 일치'; }
      else tempNote = temp + ' 불일치(' + ctemp + ')';
      axes.push({ k: 'temp', got: tempGot, note: tempNote });
      /* 4) 거래 형태 */
      var st = String((c.x && (c.x.status || c.x.sub)) || '') + ' ' + String(c.verdict || '');
      var dealGot = 0, dealNote = '';
      if (/임차/.test(deal)) {
        if (/임대|공실|사용 중|운영/.test(st)) { dealGot = 15; dealNote = '임대·사용 중 물건'; }
        else if (c.t === 'props') { dealGot = 10; dealNote = '물류 물건(임대 검토 가능)'; }
        else { dealGot = 3; dealNote = '임차 후보로 약함'; }
      } else {
        if (/매각|공매|경매|입찰/.test(st)) { dealGot = 15; dealNote = '매각·공매 진행'; }
        else if (/취득|매입/.test(String(c.x && c.x.price))) { dealGot = 10; dealNote = '거래 이력 있음'; }
        else if (c.t === 'mpl') { dealGot = 12; dealNote = '후보 부지(매입 검토)'; }
        else { dealGot = 3; dealNote = '매입 후보로 약함'; }
      }
      axes.push({ k: 'deal', got: dealGot, note: dealNote });
      /* 5) 가격·예산 */
      var cpp = candPerPy(c), priceGot = 0, priceNote = '후보 가격 미확인';
      if (!budget.perPy) priceNote = 'TR 예산 평당 단가 미확인';
      else if (!cpp) priceNote = '후보 가격 미확인';
      else if (cpp <= budget.perPy) { priceGot = 15; priceNote = '예산 이내(' + n(Math.round(cpp)) + '만원/평)'; }
      else if (cpp <= budget.perPy * 1.15) { priceGot = 8; priceNote = '예산 근접(' + n(Math.round(cpp)) + '만원/평)'; }
      else priceNote = '예산 초과(' + n(Math.round(cpp)) + '만원/평)';
      axes.push({ k: 'price', got: priceGot, note: priceNote });
      axes.forEach(function (a) { score += a.got; });
      out.push({ c: c, score: score, axes: axes, verdict: score >= 70 ? '적합' : (score >= 40 ? '조건부' : '부적합') });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }
  function openTrMatch(trId) {
    var tr = findItem('tr', trId) || findItem('buys', trId);
    if (!tr) { toast('TR을 찾지 못했습니다.'); return; }
    var allMatched = trMatches(tr);
    var rows = allMatched.filter(function (r) { return r.score >= 40; }).slice(0, 12);
    var picks = F.trPick[trId] || [];
    var body = '<div class="note" style="margin-bottom:10px">' +
      '<b>' + esc(tr.no || '') + ' · ' + esc(tr.company || '') + '</b><br>' +
      '희망 ' + esc(tr.region || '미확인') + ' · ' + esc(tr.area || '면적 미확인') + ' · ' + esc(tr.deal || '') +
      ' · 예산 ' + esc([tr.rent, tr.price].filter(Boolean).join(' / ') || '미확인') + '</div>';
    body += '<div class="case-sub">축·배점 (합계 100점)</div><table class="case-tbl"><thead><tr><th>축</th><th>배점</th><th>기준</th></tr></thead><tbody>' +
      TR_AXES.map(function (a) { return '<tr><th>' + a.n + '</th><td class="num">' + a.w + '</td><td class="src">' + esc(a.d) + '</td></tr>'; }).join('') +
      '</tbody></table>';
    body += '<div class="case-sub">후보 ' + n(rows.length) + '건 <span>평가 ' + n(allMatched.length) + '건 중 40점 이상 · 상위 12건</span></div>';
    if (!rows.length) body += '<div class="case-gate sm">후보 0건 — 조건에 맞는 후보가 NBL 데이터에 없습니다.</div>';
    else {
      body += '<div class="case-scroll"><table class="case-tbl trm"><thead><tr><th>점수</th><th>판정</th><th>후보</th><th>구분·권역</th><th>면적</th><th>축별 근거</th><th>담기</th></tr></thead><tbody>';
      rows.forEach(function (r) {
        body += '<tr><th class="num">' + r.score + '</th><td><span class="tag ' + (r.verdict === '적합' ? 'done' : (r.verdict === '조건부' ? 'warn' : '')) + '">' + r.verdict + '</span></td>' +
          '<td><button type="button" class="linkish" data-gomap="' + esc(r.c.key) + '">' + esc(r.c.name) + '</button><span class="mini">' + esc(r.c.kind) + '</span></td>' +
          '<td class="mini">' + esc(r.c.region || '미확인') + '</td><td class="mini">' + (r.c.gfa ? n(Math.round(r.c.gfa)) + '평' : (r.c.land ? '대지 ' + n(Math.round(r.c.land)) + '평' : '미확인')) + '</td>' +
          '<td class="src">' + r.axes.map(function (a) { var ax = TR_AXES.filter(function (z) { return z.k === a.k; })[0]; return '<span class="axq ' + (a.got >= ax.w ? 'ok' : (a.got > 0 ? 'part' : 'no')) + '">' + ax.n + ' ' + a.got + '/' + ax.w + '</span> ' + esc(a.note); }).join('<br>') + '</td>' +
          '<td><button type="button" class="chip ' + (picks.indexOf(r.c.key) >= 0 ? 'on' : '') + '" data-trpick="' + esc(r.c.key) + '" data-trkey="' + esc(trId) + '">담기</button></td></tr>';
      });
      body += '</tbody></table></div>';
    }
    if (!rows.length) body += '<p class="case-note">30점 이상 후보가 없습니다 — 희망 조건에 맞는 후보가 NBL 데이터에 없다는 뜻입니다(추정으로 채우지 않았습니다).</p>';
    body += '<p class="case-note">점수는 NBL 데이터(권역·면적·온도·거래형태·가격)만으로 계산한 <b>후보 추천</b>이며 계약 가능성 판단이 아닙니다. 값이 비어 있는 축은 점수를 만들지 않고 사유를 적었습니다. 기준일 ' + esc(D.meta.as_of || '') + '.</p>';
    openModal('NBL 자동 매칭 — ' + esc(tr.no || tr.company || ''), body,
      '<button class="btn line" data-close-modal>닫기</button>' + (rows.length ? '<button class="btn primary" data-trpickall="' + esc(trId) + '">상위 5건 요청서에 담기</button>' : ''));
  }

  /* ── 자문사 진행 현황 — 물류 딜별 매각 자문사·단계 (data/nbl_advisors.js) ── */
  function advisorPanelHTML() {
    var A = ADV || { meta: {}, deals: [] };
    var ds = A.deals || [], meta = A.meta || {}, cf = meta.counts || {};
    var h = '<div class="panel" id="advPanel"><header><h2>자문사 진행 현황 <span class="mini">딜별 매각 자문</span></h2><span class="sp"></span>' +
      '<span class="muted">공개 보도·공시 기준 · ' + n(ds.length) + '건 · 확인 ' + n(cf['확인'] || 0) + ' · 미확인 ' + n(cf['미확인'] || 0) + (meta.asof ? ' · 기준 ' + esc(meta.asof) : '') + '</span></header><div class="body">';
    h += '<p class="mini" style="margin:0 0 8px">' + esc(meta.rule || '공개 보도·공시로 확인된 물류 딜의 자문사·진행 단계만 수록합니다.') + '</p>';
    if (!ds.length) { return h + '<p class="empty-inline">자문사 진행 현황 데이터가 없습니다.</p></div></div>'; }
    h += '<div class="case-scroll"><table class="pf-mat"><thead><tr><th>물건</th><th>소재지 · 규모</th><th>거래유형</th><th>자문사</th><th>단계</th><th>근거 (매체·일자·링크)</th><th>신뢰도</th></tr></thead><tbody>';
    ds.forEach(function (d) {
      var srcs = (d.sources || []).slice(0, 2);
      var ev = srcs.length ? srcs.map(function (s) {
        var lab = esc(s.label || '');
        return s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + lab + ' ↗</a>' : lab;
      }).join('<br>') : '<span class="mini">—</span>';
      var stTxt = d.stage || '미확인';
      var stCls = /종결/.test(stTxt) ? 'done' : (/계약|우선협상/.test(stTxt) ? 'tr' : '');
      var cfTxt = d.confidence || '미확인';
      var cfCls = cfTxt === '확인' ? 'done' : 'warn';
      h += '<tr id="adv-' + esc(d.id) + '"' + (F.advFocus === d.id ? ' class="adv-focus"' : '') + '>' +
        '<td class="c-name"><b>' + esc(d.name || '') + '</b>' + (d.seller ? '<span class="sub">매도·주체: ' + esc(d.seller) + '</span>' : '') + (d.note ? '<span class="sub" style="white-space:normal;line-height:1.55">' + esc(d.note) + '</span>' : '') + '</td>' +
        '<td class="mini" style="white-space:normal;line-height:1.55">' + esc(d.location || '미확인') + (d.size ? '<br>' + esc(d.size) : '') + (d.value ? '<br><b>' + esc(d.value) + '</b>' : '') + '</td>' +
        '<td>' + esc(d.type || '—') + '</td>' +
        '<td style="white-space:normal;line-height:1.55">' + esc(d.advisor || '미확인') + '</td>' +
        '<td><span class="tag ' + stCls + '">' + esc(stTxt) + '</span></td>' +
        '<td class="mini" style="white-space:normal;line-height:1.55">' + ev + '</td>' +
        '<td><span class="tag ' + cfCls + '">' + esc(cfTxt) + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="mini" style="margin-top:8px">단계: ' + esc((meta.stages || []).join(' → ')) + '. 신뢰도: 확인 = 자문사·단계가 공개 보도·공시·공식자료에 명시 / 미확인 = 공개 근거 없음. 같은 딜의 최신 보도·공시가 나오면 갱신합니다.</p>';
    return h + '</div></div>';
  }

  /* ── 자문사 현황 (별도 탭, 2026-12-23 운영에서 분리) ── */
  function viewAdvisors() {
    var html = head('자문사 현황', '물류 딜별 매각 자문사·진행 단계 — 공개 보도·공시 기준입니다.');
    html += advisorPanelHTML();
    return html;
  }

  /* ── 운영 ───────────────────────────────────────── */
  function viewOps() {
    if (!admOn()) return ADMIN_ONLY_HTML;
    var admin = M.isAdmin();
    var html = head('운영', '멤버·파트너·메일 접수·활동 이력. 계정과 이름은 이 화면에서만 바꿉니다.');
    html += '<div class="grid2"><div>';
    html += '<div class="panel"><header><h2>멤버</h2><span class="sp"></span><span class="muted">관리자: ' + esc(CFG.adminEmail) + '</span></header><div class="body">';
    html += '<div class="case-scroll"><table><thead><tr><th>이름</th><th>직함</th><th>메일</th><th>역할</th><th>초대</th></tr></thead><tbody>';
    M.members().forEach(function (m) {
      html += '<tr><td class="c-name">' + esc(m.name) + '</td><td>' + esc(m.title || '') + '</td>' +
        '<td class="mini">' + esc(m.email || '미등록') + '</td>' +
        '<td><span class="tag ' + (m.role === 'admin' ? 'tr' : '') + '">' + (m.role === 'admin' ? '관리자' : '멤버') + '</span></td>' +
        '<td>' + (m.email ? '<button class="btn sm line" data-copy="' + esc(m.email) + '">링크 복사</button>' : '<span class="mini">—</span>') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    if (admin) {
      html += '<div class="sectitle">멤버 추가 / 초대 링크 발급 (메일 자동 발송 안 함)</div>' +
        '<div class="formgrid"><div class="field"><label>이름</label><input id="nmName" placeholder="예) 박태현"></div>' +
        '<div class="field"><label>회사 메일</label><input id="nmEmail" placeholder="name@naikorea.com"></div>' +
        '<div class="field wide"><button class="btn primary" id="addMemberBtn">등록하고 초대 링크 만들기</button></div></div>';
    }
    html += '</div></div>';

    /* ── 자문사·NAI LM 담당자 (주소록 연동) ── */
    var advs = M.advisorList(), am = M.advisorMeta();
    var ag = M.advisorGroups();
    html += '<div class="panel"><header><h2>자문사 LM 담당자</h2><span class="sp"></span><span class="muted">주소록 · ' + n(advs.length) + '명' + (am.at ? ' · 기준 ' + esc(String(am.at).slice(0, 16).replace('T', ' ')) : '') + '</span></header><div class="body">';
    html += '<p class="mini" style="margin:0 0 8px">요청·회신 발송 대상은 이 목록을 그대로 씁니다. 여기서 고치면 요청·회신에 바로 반영되고, 요청·회신에서 고른 담당자는 이 목록의 값으로 남습니다. 개인 메일·전화는 비공개 계층에만 저장합니다.</p>';
    if (!advs.length) html += '<p class="empty-inline">주소록이 비어 있습니다 — 아래에서 비공개 주소록 파일을 불러오면 그룹별로 채워집니다.</p>';
    else {
      M.ADVISOR_GROUPS.forEach(function (g) {
        var rows = ag[g] || [];
        html += '<div class="sectitle">' + esc(g) + ' <span class="mini">' + rows.length + '명</span></div>';
        if (!rows.length) { html += '<p class="mini">이 그룹에 담당자가 없습니다' + (g === '에스원' ? ' — 원천 주소록에 메일이 없어 <b>메일 미등록</b>으로 둡니다.' : '') + '.</p>'; return; }
        html += '<div class="case-scroll"><table class="pf-mat"><thead><tr><th>이름</th><th>회사</th><th>부서·직책</th><th>메일</th><th>전화</th><th>출처·기준일</th><th></th></tr></thead><tbody>';
        rows.forEach(function (a) {
          html += '<tr data-adv="' + esc(a.id) + '">' +
            '<td><input class="adv-f" data-f="name" value="' + esc(a.name) + '"' + (admin ? '' : ' disabled') + '></td>' +
            '<td><input class="adv-f" data-f="org" value="' + esc(a.org || '') + '"' + (admin ? '' : ' disabled') + '></td>' +
            '<td><input class="adv-f" data-f="title" value="' + esc([a.dept, a.title].filter(Boolean).join(' / ')) + '"' + (admin ? '' : ' disabled') + '></td>' +
            '<td><input class="adv-f" data-f="email" value="' + esc(a.email || '') + '" placeholder="메일 미등록"' + (admin ? '' : ' disabled') + '></td>' +
            '<td><input class="adv-f" data-f="phone" value="' + esc(a.phone || '') + '"' + (admin ? '' : ' disabled') + '></td>' +
            '<td class="mini">' + esc(a.source || '') + (a.asOf ? ' · ' + esc(a.asOf) : '') + '</td>' +
            '<td>' + (admin ? '<button class="btn sm line" data-advsave="' + esc(a.id) + '">저장</button>' : '') + '</td></tr>';
        });
        html += '</tbody></table></div>';
      });
    }
    if (admin) {
      html += '<div class="sectitle">담당자 추가</div><div class="formgrid">' +
        '<div class="field"><label>그룹</label><select id="advGroup">' + M.ADVISOR_GROUPS.map(function (g) { return '<option>' + esc(g) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label>이름</label><input id="advName"></div>' +
        '<div class="field"><label>회사</label><input id="advOrg"></div>' +
        '<div class="field"><label>부서·직책</label><input id="advTitle"></div>' +
        '<div class="field"><label>메일</label><input id="advEmail" type="email" placeholder="없으면 비워 둡니다(메일 미등록)"></div>' +
        '<div class="field"><label>전화</label><input id="advPhone"></div>' +
        '<div class="field wide"><button class="btn primary sm" id="advAdd">추가</button></div></div>' +
        '<div class="sectitle">주소록 동기화</div><div class="formgrid"><div class="field wide"><label>비공개 주소록 파일</label><input type="file" id="advFile" accept=".json,application/json"></div></div>' +
        (am.at ? '<p class="mini">마지막 동기화 ' + esc(String(am.at).slice(0, 16).replace('T', ' ')) + ' · 신규 ' + (am.added || 0) + ' · 갱신 ' + (am.updated || 0) + ' · 출처 ' + esc(am.source || '') + '</p>' : '<p class="mini">아직 동기화하지 않았습니다.</p>');
    }
    html += '</div></div>';

    html += '<div class="panel"><header><h2>메일 접수 → 검토 대기</h2><span class="sp"></span><span class="muted">' + esc(CFG.inbound.note) + '</span></header><div class="body">';
    html += '<textarea id="mailPaste" rows="5" placeholder="받은 메일 내용을 그대로 붙여넣으세요. (회사 / 지역 / 면적 / 시기 / 평당 임대료가 있으면 자동으로 읽습니다)" style="width:100%;padding:11px;border:1px solid #cfd7e2;border-radius:8px;font-size:14.5px"></textarea>';
    html += '<div style="margin-top:10px"><button class="btn primary sm" id="pasteBtn">검토 대기로 등록</button></div>';
    var inb = M.inbound();
    if (inb.length) {
      html += '<div class="sectitle">검토 대기 ' + inb.length + '건</div><div class="case-scroll"><table><thead><tr><th>회사</th><th>구분</th><th>권역</th><th>면적</th><th>상태</th><th></th></tr></thead><tbody>';
      inb.forEach(function (d) {
        html += '<tr><td class="c-name">' + esc(d.company || '미인식') + '<span class="sub">' + esc((d.subject || d.raw || '').slice(0, 70)) + '</span></td>' +
          '<td>' + esc(d.kind) + '</td><td>' + esc(d.region || '') + '</td><td>' + esc(d.area || '') + '</td>' +
          '<td><span class="tag ' + (d.status === '검토 대기' ? 'warn' : 'done') + '">' + esc(d.status) + '</span></td>' +
          '<td>' + (d.status === '검토 대기' ? '<button class="btn sm" data-confirm="' + esc(d.id) + '" data-kind="' + (d.kind === 'LM' ? 'lm' : 'tr') + '">확정</button> <button class="btn sm line" data-drop="' + esc(d.id) + '">제외</button>' : '<span class="mini">확정됨</span>') + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div></div>';
    html += '</div><div>';

    html += '<div class="panel"><header><h2>활동 이력</h2><span class="sp"></span><span class="muted">' + n(M.activity().length) + '건</span></header><div class="body"><ul class="timeline">';
    var acts = M.activity().slice(0, 60);
    if (!acts.length) html += '<li>기록 없음</li>';
    acts.forEach(function (a) {
      html += '<li><b>' + esc(a.ts.slice(0, 16).replace('T', ' ')) + ' · ' + esc(a.by) + '</b>' + esc(a.note || a.kind) + ' — ' + esc(a.label || a.target) + '</li>';
    });
    html += '</ul></div></div>';

    /* ── 컨택 불러오기 (비공개) ── */
    var cAll = (M.contacts() || []).filter(function (c) { return !c.deleted; });
    html += '<div class="panel"><header><h2>컨택 불러오기</h2><span class="sp"></span><span class="muted">비공개 — 브라우저에만 저장</span></header><div class="body">' +
      '<p class="mini" style="margin:0 0 8px">통합 DB·리멤버 명함첩에서 매칭한 컨택 묶음(JSON)을 불러옵니다. 공개 저장소에는 올리지 않고 이 브라우저에만 남습니다. 현재 <b>' + n(cAll.length) + '건</b>.</p>';
    /* 서버(게이트) 자동 로드 상태 — 이메일 인증으로 들어오면 위 목록을 서버가 채웁니다. */
    var sm = M.serverMeta ? M.serverMeta() : {};
    html += '<p class="mini" style="margin:0 0 8px">서버 자동 로드: ' + (sm.ok
      ? '컨택 ' + n(sm.contacts || 0) + '건 · 주소록 ' + n(sm.advisors || 0) + '명' +
        (sm.built ? ' (원본 기준 ' + esc(String(sm.built)) + ')' : '') + (sm.at ? ' · 받은 때 ' + esc(String(new Date(Number(sm.at)).toISOString()).slice(0, 16).replace('T', ' ')) : '')
      : sm.error === 'no_session' ? '접속코드로 들어와 세션이 없습니다 — 이메일 인증으로 들어오면 자동으로 채워집니다.'
        : sm.error === 'unauthorized' ? '세션이 만료되었습니다 — 나갔다가 다시 인증해 주세요.'
          : sm.error === 'no_data' ? '서버에 아직 등록되지 않았습니다 — 관리자 등록(gateRegisterData) 뒤에 자동으로 채워집니다.'
            : sm.error === 'not_whitelisted' ? '이 메일이 접속 명단(gate_people)에 없습니다 — 관리자에게 명단 등록을 요청해 주세요.'
              : sm.error === 'data_read_failed' ? '서버가 Drive 파일을 읽지 못했습니다 — 등록한 파일 소유자와 웹앱 실행 계정을 확인해 주세요.'
                : sm.error ? '연결하지 못했습니다 (' + esc(sm.error) + ') — 새로 고침으로 다시 시도합니다.'
                  : '아직 시도하지 않았습니다.') + '</p>';
    if (admin) {
      html += '<div class="formgrid"><div class="field wide"><label>비공개 파일</label><input type="file" id="ctFile" accept=".json,application/json"></div>' +
        '<div class="field wide"><label>또는 붙여넣기</label><textarea id="ctPaste" rows="3" placeholder="컨택 묶음 JSON"></textarea></div></div>' +
        '<div style="margin-top:8px"><button class="btn primary sm" id="impBtn">불러오기</button> <button class="btn line sm" id="impExport">내보내기(백업)</button></div>';
    } else html += '<p class="mini">불러오기는 관리자만 합니다.</p>';
    html += '</div></div>';

    /* ── 빈 칸 집계 (화주 전수) ── */
    var allSh = M.all('shippers');
    var st2 = M.fillStats(allSh);
    html += '<div class="panel"><header><h2>화주 빈 칸 집계</h2><span class="sp"></span><span class="muted">화주 ' + n(allSh.length) + '건 전수</span></header><div class="body"><div class="case-scroll"><table class="pf-mat"><thead><tr><th>칸</th><th class="num">채움</th><th class="num">빈 칸</th><th>빈 칸 사유</th></tr></thead><tbody>';
    M.SHIP_CELLS.forEach(function (c) {
      var s = st2[c.k];
      html += '<tr><td>' + esc(c.label) + '</td><td class="num">' + s.ok + '</td><td class="num' + (s.no ? '' : ' no') + '">' + s.no + '</td><td class="mini">' + esc(c.why) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    var blanks = allSh.map(function (x) { var p = M.shipProfile(x); return { x: x, miss: p.cells.filter(function (c) { return !c.ok; }).map(function (c) { return c.label; }) }; })
      .filter(function (r) { return r.miss.length; }).slice(0, 20);
    if (blanks.length) {
      html += '<div class="sectitle">빈 칸이 남은 화주 <span class="mini">상위 ' + blanks.length + '건</span></div><div class="case-scroll"><table class="pf-mat"><thead><tr><th>화주</th><th>빈 칸</th></tr></thead><tbody>' +
        blanks.map(function (b) { return '<tr><td><button class="linkish" data-open="shippers:' + esc(b.x.id) + '">' + esc(b.x.company) + '</button></td><td class="mini">' + esc(b.miss.join(' · ')) + '</td></tr>'; }).join('') +
        '</tbody></table></div>';
    }
    html += '</div></div>';

    /* ── 담당 배정 현황 ── */
    var asgRows = allSh.map(function (x) { return { x: x, a: M.assignees('shippers', x.id) }; }).filter(function (r) { return r.a.length; });
    html += '<div class="panel"><header><h2>담당 배정 현황</h2><span class="sp"></span><span class="muted">배정 ' + asgRows.length + ' · 미배정 ' + (allSh.length - asgRows.length) + '</span></header><div class="body">';
    if (!asgRows.length) html += '<p class="empty-inline">배정된 화주가 없습니다. 화주 상세에서 담당을 배정하면 여기에 쌓입니다.</p>';
    else html += '<div class="case-scroll"><table class="pf-mat"><thead><tr><th>화주</th><th>담당</th><th>컨택</th><th>활동</th></tr></thead><tbody>' +
      asgRows.map(function (r) { var p = M.shipProfile(r.x); return '<tr><td><button class="linkish" data-open="shippers:' + esc(r.x.id) + '">' + esc(r.x.company) + '</button></td><td>' + esc(r.a.join(', ')) + '</td><td>' + p.contactStat.n + '명</td><td>' + (p.stage.acts || 0) + '건</td></tr>'; }).join('') +
      '</tbody></table></div>';
    html += '</div></div>';

    html += '<div class="panel"><header><h2>데이터·서버</h2></header><div class="body mini" style="line-height:1.9">' +
      '스냅샷 기준 ' + esc(D.meta.as_of) + ' · ' + esc(D.meta.built) + '<br>' +
      '원본: ' + esc(D.meta.source) + '<br>' +
      '등록·활동 저장: 지금은 이 브라우저(localStorage). 멤버 간 공유는 서버 배포 후.<br>' +
      '내보내기: CSV, 연락처 컬럼 없음</div></div>';
    html += '<div class="panel"><header><h2>내보내기</h2></header><div class="body">' +
      '<button class="btn line sm" data-csv="shippers">화주</button> <button class="btn line sm" data-csv="tr">TR</button> ' +
      '<button class="btn line sm" data-csv="props">물류 물건</button> <button class="btn line sm" data-csv="dev">개발(인허가)</button> ' +
      '<button class="btn line sm" data-csv="mpl">부지</button> <button class="btn line sm" data-csv="lease">임대 리스팅</button></div></div>';
    html += '</div></div>';
    return html;
  }

  /* ── 드로어 ───────────────────────────────────────── */
  function typeLabel(t) {
    return ({ shippers: '물류 화주', sites: '화주 사용센터', tr: 'TR', buys: '매입', props: '물류 물건', kb: 'KB 물건', dev: '개발(인허가)', lm: '라스트마일', mpl: '물류 자산', lease: '임대 리스팅', request: '요청·회신', vestas: '타겟 후보' })[t] || t;
  }
  function findItem(type, id) {
    if (type === 'request') return M.requests().filter(function (r) { return r.id === id; })[0];
    return M.all(type).filter(function (x) { return x.id === id; })[0];
  }

  /* ── 컨택 · 활동 · 배정 · 수요 (상세 공통) ─────────
     상세 안에서 바로 입력·저장합니다(별도 편집 페이지 없음).        */
  function ctBits(c) { return [c.dept, c.title].filter(Boolean).join(' · '); }
  function ctForm(ent, it, c) {
    var v = function (k) { return c ? esc(c[k] || '') : ''; };
    return '<div class="ctf" data-ctform="' + esc(ent + ':' + it.id) + '" data-cid="' + esc(c ? c.id : '') + '">' +
      '<div class="ctf-row">' +
      '<input class="ctf-f" data-f="name" placeholder="담당자 이름" value="' + v('name') + '">' +
      '<input class="ctf-f" data-f="dept" placeholder="부서(AM·투자·물류)" value="' + v('dept') + '">' +
      '<input class="ctf-f" data-f="title" placeholder="직책" value="' + v('title') + '">' +
      '<input class="ctf-f" data-f="email" type="email" placeholder="이메일" value="' + v('email') + '">' +
      '<input class="ctf-f" data-f="phone" placeholder="전화" value="' + v('phone') + '">' +
      '</div><div class="ctf-row">' +
      '<input class="ctf-f" data-f="source" placeholder="출처(통합 DB·리멤버 명함첩·메일)" value="' + v('source') + '">' +
      '<input class="ctf-f" data-f="asOf" type="date" value="' + (c ? esc(c.asOf || '') : M.today()) + '">' +
      '<input class="ctf-f wide" data-f="note" placeholder="비고" value="' + v('note') + '">' +
      '<button class="btn sm primary" data-ctsave="' + esc(ent + ':' + it.id) + '">저장</button>' +
      (c ? '<button class="btn sm line" data-ctcancel="1">취소</button>' : '') +
      '</div></div>';
  }
  function contactsHTML(ent, it) {
    var list = M.contactsOf(ent, it.id);
    var can = M.canEditEntity(ent, it.id);
    var h = '<div class="sectitle">컨택 포인트' + (list.length ? ' <span class="mini">' + list.length + '명</span>' : '') + '</div>';
    if (!list.length) h += '<p class="empty-inline">등록된 컨택이 없습니다' + (can ? ' — 아래에서 바로 입력해 저장하세요.' : ' — 이 업체는 배정된 담당자만 볼 수 있습니다.') + '</p>';
    list.forEach(function (c) {
      h += '<div class="ctrow"><div class="ct-main">' +
        '<b>' + esc(c.name || '이름 미확보') + '</b>' + (ctBits(c) ? ' <span class="mini">' + esc(ctBits(c)) + '</span>' : '') +
        (c.org && c.org !== (it.company || it.name) ? ' <span class="mini">· ' + esc(c.org) + '</span>' : '') +
        '<div class="ct-line">' +
          (c.email ? '<a class="ct-mail" href="mailto:' + esc(String(c.email).split(',')[0].trim()) + '">✉ ' + esc(c.email) + '</a>' : '<span class="miss">이메일 미확보</span>') +
          (c.phone ? ' <a class="ct-tel" href="tel:' + esc(String(c.phone).replace(/[^0-9+]/g, '')) + '">☎ ' + esc(c.phone) + '</a>' : ' <span class="miss">전화 미확보</span>') +
        '</div>' +
        (c.note ? '<div class="mini">' + esc(c.note) + '</div>' : '') +
        '<div class="ct-src">' + esc(c.source || '출처 미상') + (c.asOf ? ' · 기준일 ' + esc(c.asOf) : '') + (c.owner ? ' · 등록 ' + esc(c.owner) : '') + '</div>' +
        '</div><div class="ct-acts">' +
        (can ? '<button class="btn sm line" data-ctedit="' + esc(c.id) + '">수정</button><button class="btn sm line" data-ctdel="' + esc(c.id) + '">삭제</button>' : '') +
        '</div></div>';
      if (F.editCt === c.id) h += ctForm(ent, it, c);
    });
    if (can) h += '<details class="ctf-wrap"><summary>＋ 컨택 포인트 추가</summary>' + ctForm(ent, it, null) + '</details>';
    return htmlAssign(h, ent, it);
  }
  function htmlAssign(h, ent, it) {
    var asg = M.assignees(ent, it.id);
    h += '<div class="sectitle">담당 배정</div>';
    if (M.isAdmin()) {
      h += '<div class="asg">' + M.members().filter(function (m) { return m.role !== 'admin'; }).map(function (m) {
        return '<label class="asg-i"><input type="checkbox" data-asg="' + esc(m.name) + '"' + (asg.indexOf(m.name) >= 0 ? ' checked' : '') + '> ' + esc(m.name) + ' <span class="mini">' + esc(m.title || '') + '</span></label>';
      }).join('') + '<button class="btn sm primary" data-asgsave="' + esc(ent) + ':' + esc(it.id) + '">배정 저장</button></div>';
    } else {
      h += '<p class="mini">' + (asg.length ? '배정: ' + esc(asg.join(', ')) : '배정 없음 — 관리자가 배정합니다.') + '</p>';
    }
    return h;
  }
  function demandsHTML(list, opts) {
    opts = opts || {};
    if (!list.length) return '<p class="empty-inline">' + (opts.empty || '연결되는 수요가 없습니다.') + '</p>';
    var h = '<div class="dmd">';
    list.forEach(function (r) {
      var d = r.d || r;
      h += '<div class="dmd-row">' +
        '<span class="tag ' + (d.deal === '매입' ? 'done' : 'tr') + '">' + esc(d.deal || '수요') + '</span>' +
        '<button class="linkish" data-open="' + esc((d.type === '매입' ? 'buys' : 'tr')) + ':' + esc(d.id) + '">' + esc(d.no || d.company || '') + '</button>' +
        '<div class="dmd-main"><b>' + esc(d.company || '') + '</b>' +
        '<div class="mini">' + esc(d.region || '권역 미확인') + ' · ' + esc(d.area || '규모 미확인') +
        (d.rent || d.price ? ' · ' + esc(d.rent || d.price) : '') + (d.timeline ? ' · ' + esc(d.timeline) : '') + '</div>' +
        (r.axes ? '<div class="dmd-why">' + r.axes.map(function (a) { return '<span class="ax ' + (a.s >= 30 ? 'ok' : (a.s > 0 ? 'part' : 'no')) + '">' + esc(a.k) + ' ' + a.s + '</span>' + esc(a.note); }).join(' · ') + '</div>' : '') +
        (d._link ? '<div class="mini">연결 근거: ' + esc(d._link) + '</div>' : '') +
        '</div>' +
        (r.score ? '<span class="dmd-score">' + r.score + '점 <span class="mini">' + esc(r.verdict) + '</span></span>' : '') +
        '</div>';
    });
    return h + '</div>';
  }
  function centersHTML(sites) {
    if (!sites.length) return '<p class="empty-inline">사용센터 행이 NBL 데이터에 없습니다(미확보).</p>';
    var h = '<div class="cns">';
    sites.slice(0, 12).forEach(function (s) {
      h += '<div class="cns-r"><span class="cns-reg">' + esc(s.region || '권역 미확인') + '</span>' +
        '<span class="cns-nm">' + esc(siteDispName(s.name) || '') + ' <span class="mini">' + esc(s.address || '소재지 미확보') + (s.scale ? ' · ' + esc(s.scale) : '') + '</span></span></div>';
    });
    if (sites.length > 12) h += '<div class="mini">외 ' + (sites.length - 12) + '곳</div>';
    return h + '</div>';
  }
  function activityForm(ent, it) {
    return '<div class="acf" data-acform="' + esc(ent + ':' + it.id) + '"><div class="ctf-row">' +
      '<select class="acf-f" data-f="kind">' + M.ACT_KINDS.map(function (k) { return '<option>' + k + '</option>'; }).join('') + '</select>' +
      '<input class="acf-f" data-f="date" type="date" value="' + M.today() + '">' +
      '<input class="acf-f" data-f="who" placeholder="누구와(참석·담당자)">' +
      '</div><div class="ctf-row">' +
      '<input class="acf-f wide" data-f="result" placeholder="논의·결과">' +
      '<input class="acf-f" data-f="nextAction" placeholder="다음 액션">' +
      '<input class="acf-f" data-f="nextDate" type="date">' +
      '<button class="btn sm primary" data-actinline="' + esc(ent + ':' + it.id) + '">기록 저장</button>' +
      '</div></div>';
  }
  function activityHTML(ent, it) {
    var list = M.activitiesOf(ent, it.id), st = M.stageOf(ent, it.id), can = M.canEditEntity(ent, it.id);
    /* 2027-01-02 A안 — 실제 활동 기록(미팅·통화·메일 등)이 30일 넘게 없을 때만 경고 배지를 붙입니다. */
    var lastGap = (list.length && list[0].date && M.gapOfDate) ? M.gapOfDate(list[0].date) : null;
    var actWarn = (M.isActivityType && M.isActivityType(ent) && lastGap !== null && lastGap >= (CFG.gapDays || 30)) ? ' <span class="tag warn" title="' + CFG.gapDays + '일 이상 새 활동 기록이 없습니다">' + lastGap + '일 미갱신</span>' : '';
    var h = '<div class="sectitle">활동 기록 (날짜·참석·논의·다음 액션)' + (list.length ? ' <span class="mini">' + list.length + '건</span>' : '') + actWarn + '</div>';
    h += '<div class="stg"><span class="stg-l">진행 단계</span><b>' + esc(st.label) + '</b>' +
      '<span class="stg-bar">' + M.STAGES.map(function (s, i) { return '<i class="' + (i <= st.n ? 'on' : '') + '" title="' + esc(s) + '"></i>'; }).join('') + '</span></div>';
    if (can) h += activityForm(ent, it);
    if (!list.length) h += '<p class="empty-inline">아직 활동 기록이 없습니다.' + (can ? ' 위에서 바로 남기면 단계가 올라갑니다.' : '') + '</p>';
    else h += '<ul class="timeline">' + list.slice(0, 15).map(function (a) {
      return '<li><b>' + esc(a.date) + ' · ' + esc(a.kind) + (a.who ? ' · ' + esc(a.who) : '') + '</b>' +
        esc(a.result || '') +
        (a.nextAction ? '<span class="mini" style="display:block">다음: ' + esc(a.nextAction) + (a.nextDate ? ' (' + esc(a.nextDate) + ')' : '') + '</span>' : '') +
        '<span class="mini"> · ' + esc(a.by || '') + '</span></li>';
    }).join('') + '</ul>';
    return h;
  }
  function inlineField(ent, it, cls, label, val) {
    return '<div class="inl"><label>' + esc(label) + '</label><input class="' + cls + '" value="' + esc(val || '') + '"></div>';
  }
  function matchedPropHTML(prof) {
    var seen = {}, picks = [];
    prof.demands.forEach(function (d) {
      var cands = [];
      try { cands = trMatches(d); } catch (e) { cands = []; }
      cands.filter(function (r) { return r.score >= 40; }).slice(0, 4).forEach(function (r) {
        if (seen[r.c.key]) return;
        seen[r.c.key] = 1; picks.push(r);
      });
    });
    picks = picks.sort(function (a, b) { return b.score - a.score; }).slice(0, 6);
    var h = '<div class="sectitle">매칭되는 물류 물건·후보 부지' + (picks.length ? ' <span class="mini">' + picks.length + '건</span>' : '') + '</div>';
    if (!picks.length) return h + '<p class="empty-inline">이 화주의 수요(권역·면적)에 맞는 물건이 NBL 데이터에 없습니다.</p>';
    return h + '<div class="dmd">' + picks.map(function (r) {
      return '<div class="dmd-row"><span class="tag ' + (r.c.kind === '후보 부지' ? '' : 'tr') + '">' + esc(r.c.kind) + '</span>' +
        '<button class="linkish" data-gomap="' + esc(r.c.key) + '">' + esc(r.c.name) + '</button>' +
        '<div class="dmd-main"><div class="mini">' + esc(r.c.region || '권역 미확인') + ' · ' + (r.c.gfa ? n(Math.round(r.c.gfa)) + '평' : (r.c.land ? '대지 ' + n(Math.round(r.c.land)) + '평' : '면적 미확인')) + '</div>' +
        '<div class="dmd-why">' + r.axes.map(function (a) { return '<span class="ax ' + (a.got >= 20 ? 'ok' : (a.got > 0 ? 'part' : 'no')) + '">' + esc(a.k) + '</span>' + esc(a.note); }).join(' · ') + '</div></div>' +
        '<span class="dmd-score">' + r.score + '점</span></div>';
    }).join('') + '</div>';
  }
  function entitySections(type, it) {
    var h = '';
    var adm = admOn();
    var can = adm && M.canEditEntity(type, it.id);   /* 2027-01-01 — 편집 도구는 관리자 전용 */
    if (type === 'shippers') {
      var p = M.shipProfile(it);
      h += '<div class="sectitle">사용 센터 · 주 이용 권역</div>';
      h += '<p class="mini" style="margin:0 0 6px">주 이용 권역 <b>' + esc(p.region || '미확보') + '</b>' +
        (p.regionFrom ? ' <span class="mini">(사용센터 ' + p.regionFrom.n + '곳 기준)</span>' : '') + '</p>';
      h += centersHTML(p.sites);
      h += '<div class="sectitle">확장·부족 수요</div>';
      h += can ? '<div class="inl-row">' + inlineField(type, it, 'exp-in', '확장·부족 권역', it.expansion) + '<button class="btn sm primary" data-expsave="' + esc(type + ':' + it.id) + '">저장</button></div>'
        : '<p class="mini" style="margin:0 0 6px">' + (it.expansion ? esc(it.expansion) : '<span class="miss">미확보</span>') + '</p>';
      h += '<div class="sectitle">수요 (TR·매입) ' + (p.demands.length ? '<span class="mini">' + p.demands.length + '건</span>' : '') + '</div>';
      h += demandsHTML(p.demands, { empty: '이 화주에 연결되는 TR·매입 수요가 NBL 데이터에 없습니다(미확보).' });
      h += matchedPropHTML(p);
      if (adm) {
        h += '<div class="sectitle">채움률 <span class="mini">' + p.filled + '/' + p.total + '</span></div>';
        h += '<div class="fills">' + p.cells.map(function (c) {
          return '<span class="fc ' + (c.ok ? 'ok' : 'no') + '" title="' + esc(c.why) + '">' + esc(c.label) + '</span>';
        }).join('') + '</div>';
      }
      h += '<div class="sectitle">메모</div>';
      h += can ? '<div class="inl-row">' + inlineField(type, it, 'memo-in', '이 화주 메모', it.memo) + '<button class="btn sm primary" data-memosave="' + esc(type + ':' + it.id) + '">저장</button></div>'
        : '<p class="mini">' + (it.memo ? esc(it.memo) : '<span class="miss">미확보</span>') + '</p>';
      if (adm) { h += contactsHTML('shippers', it); h += activityHTML('shippers', it); }
      return h;
    }
    if (type === 'props' || type === 'lm' || type === 'dev' || type === 'mpl') {
      var dm = M.demandsForProp(it);
      h += '<div class="sectitle">이 물건에 맞는 수요 <span class="mini">' + (dm.length ? dm.length + '건' : '') + '</span></div>';
      h += demandsHTML(dm, { empty: '권역·규모가 맞는 수요가 없습니다.' });
      h += '<p class="mini" style="margin:6px 0 0">권역 일치 45 · 규모 부합 40 · 거래형태 15점. 45점 이상만 표시하고 근거를 함께 적었습니다.</p>';
      h += '<div class="sectitle">메모</div>';
      h += can ? '<div class="inl-row">' + inlineField(type, it, 'memo-in', '메모', it.notes || it.memo) + '<button class="btn sm primary" data-memosave="' + esc(type + ':' + it.id) + '">저장</button></div>'
        : '<p class="mini">' + (it.notes ? esc(it.notes) : '<span class="miss">미확보</span>') + '</p>';
      if (adm) { h += contactsHTML(type, it); h += activityHTML(type, it); }
      return h;
    }
    if (type === 'tr' || type === 'buys') {
      /* TR 자동 매칭·고객사 컨택·활동 기록은 운영·분석 도구라 관리자 화면에만 보입니다 (2027-01-01). */
      if (!adm) return h;
      /* 소개 물건 — 기존 TR 자동 매칭 결과(40점 이상, 상위 12건)를 상세에서도 그대로 보여 줍니다. */
      var trRows = [];
      try { trRows = trMatches(it).filter(function (r) { return r.score >= 40; }); } catch (e) { trRows = []; }
      h += '<div class="sectitle">소개 물건 · TR 자동 매칭 ' + (trRows.length ? '<span class="mini">후보 ' + trRows.length + '건</span>' : '') + '</div>';
      if (!trRows.length) h += '<p class="empty-inline">조건에 맞는 후보가 NBL 데이터에 없습니다.</p>';
      else {
        h += vMatchRowsHTML(trRows.slice(0, 12), '');
        h += '<p style="margin:6px 0 0"><button type="button" class="btn sm line" data-trmatch="' + esc(it.id) + '">🤖 자동 매칭 전체 보기</button></p>';
        h += '<p class="mini" style="margin:6px 0 0">점수는 NBL 데이터(권역·면적·온도·거래형태·가격)만으로 계산한 후보 추천이며 계약 가능성 판단이 아닙니다.</p>';
      }
      var co = String(it.company || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
      var cs = M.contactsByCompany(co);
      if (!cs.length) {
        var _shp = M.all('shippers').filter(function (x) {
          return M.demandsOf(x.company).some(function (d) { return String(d.id) === String(it.id); });
        })[0];
        if (_shp) cs = M.contactsOf('shippers', _shp.id);
      }
      h += '<div class="sectitle">고객사 컨택 <span class="mini">' + esc(co) + '</span></div>';
      if (!cs.length) h += '<p class="empty-inline">이 고객사 담당자가 컨택에 없습니다(미확보). 화주 목록에서 회사를 찾아 담당자를 등록합니다.</p>';
      else h += '<div class="ct-mini">' + cs.slice(0, 6).map(function (c) {
        return '<div>' + esc(c.name) + (c.title ? ' <span class="mini">' + esc(c.title) + '</span>' : '') +
          (c.email ? ' · <a class="ct-mail" href="mailto:' + esc(String(c.email).split(',')[0].trim()) + '">' + esc(c.email) + '</a>' : '') +
          (c.phone ? ' · ' + esc(c.phone) : '') + '<span class="mini"> (' + esc(c.source || '') + ')</span></div>';
      }).join('') + '</div>';
      h += activityHTML(type, it);
      return h;
    }
    return h;
  }
  function openShipperDetail(id) {
    var sh = findItem('shippers', id);
    if (!sh) { toast('화주를 찾지 못했습니다.'); return; }
    var p = M.shipProfile(sh);
    var adm = admOn();
    var srows = [['업종', sh.industry], ['역할', sh.role], ['권역', sh.region], ['사용 센터', (p.sites.length ? p.sites.length + '곳' : (sh.centers ? sh.centers + '곳' : ''))],
      ['온도', sh.temp], ['기준일', sh.updated || '기준일 미상']];
    if (adm) srows.push(['담당', M.assignees('shippers', sh.id).join(', ') || sh.owner]);
    var sbody = (adm && M.isStale && M.isStale(sh)) ? '<div style="margin-bottom:8px"><span class="tag warn" title="' + CFG.gapDays + '일 이상 새 활동 기록이 없습니다">' + M.activityGapDays(sh) + '일 미갱신</span></div>' : '';
    var body = sbody + '<div class="sd-kv">' +
      srows.map(function (r) { return '<div class="sd-k"><span>' + r[0] + '</span><b>' + (r[1] ? esc(r[1]) : '<span class="miss">미확보</span>') + '</b></div>'; }).join('') +
      '</div>' + entitySections('shippers', sh) ;
    F.detail = { type: 'shippers', id: sh.id };
    F.drawer = { type: 'shippers', id: sh.id };
    openPanel('화주 — ' + sh.company, body,
      '<button class="btn line sm" data-goship="' + esc(sh.id) + '">지도로 보기</button><button class="btn primary sm" data-close-drawer>닫기</button>',
      { sub: '물류 화주', key: 'shippers:' + sh.id });
  }

  /* ═════════════════════════════════════════════════════════════════════
     🔐 개략설계·용적률 + 밸류에이션 — 물류 물건 상세(관리자 전용) — 2026-12-23
     -------------------------------------------------------------------------
     대표 지시: CM·딜브릿지의 개략설계·밸류에이션 장치를 NBL 물건 상세에 붙이고,
     NBL에서는 그 두 부분(개략설계·밸류에이션)을 관리자만 보게 한다.
     (M.isAdmin() 은 일반 모드 미리보기에서도 false — 미리보기에서도 보이지 않습니다.)
       · 용적률 4행 카드 — window.NBL_FAR (2026-12-23 24건 → 2027-01-02 딜브릿지 far_data·캐마 고시 검증 병합 40건)
       · 매스·사업수지 — 이 화면의 개략 설계(rvMass·caseInp·caseModel·caseSolve) 엔진을 그대로 씀
       · 밸류에이션 — 요구수익률 코어 앤 코어플러스 10 · 밸류애드 12 · 오퍼튜닉 18% 3프로필,
         entry cap · 레버리지 IRR · 역산 매수가
       · 값이 없으면 추정하지 않고 사유(미조회·표본 부족 등)를 그대로 보입니다.
     ═════════════════════════════════════════════════════════════════════ */
  function nblFarItem(it) { var F = window.NBL_FAR || { items: {} }; return (F.items || {})[it && it.id] || null; }
  function nblFarCardHTML(it) {
    var fd = nblFarItem(it);
    var h = '<div class="va-sub">📐 용적률 — 전환·증축 검토 <span class="mini">물류(창고) 기준 · 토지이음·조례</span></div>';
    if (!fd) {
      return h + '<p class="mini va-na">용적률 미조회 — NBL 용도지역 조사본에 이 물건이 없습니다(조사본 수록 ' + Object.keys((window.NBL_FAR && window.NBL_FAR.items) || {}).length + '건 — 추정하지 않음).</p>';
    }
    var cur = fd.curFar, ord = fd.ordFar, allow = fd.allowFar;
    h += '<div class="va-scroll"><table class="va-tbl"><thead><tr><th>구분</th><th class="num">용적률</th><th>근거</th><th>등급</th></tr></thead><tbody>';
    h += '<tr><th>현재(현황)</th><td class="num">' + (cur > 0 ? cD1(cur) + '%' : '—') + '</td><td class="src">' + esc(cur > 0 ? ((fd.curSrc || '적용 용적률') + ' · ' + (fd.curTxt || '')) : '적용 용적률 미확인') + '</td><td>' + gradeTag(cur > 0 ? '확인(공부)' : '미확인') + '</td></tr>';
    h += '<tr><th>기준(법정 상한)</th><td class="num">' + (ord > 0 ? cD1(ord) + '%' : '—') + '</td><td class="src">' + esc((fd.zone || '') + (fd.ordTxt ? ' · ' + fd.ordTxt : '')) + '</td><td>' + gradeTag(ord > 0 ? '확정' : '미확인') + '</td></tr>';
    h += '<tr><th>물류(창고) 기준 허용(조례·지구단위)</th><td class="num">' + (allow > 0 ? cD1(allow) + '%' : '미조회') + '</td><td class="src">' + esc(allow > 0 ? (fd.allowBasis || '') : '지자체 조례·지구단위계획 허용 용적률 확인 전') + '</td><td>' + gradeTag(allow > 0 ? (fd.allowGrade || '확정') : '미확인') + '</td></tr>';
    h += '<tr><th>호텔 전환 시 (관광숙박)</th><td class="num">—</td><td class="src">' + esc(fd.hotelNote || '물류(창고) 물건 — 호텔 전환 대상 아님') + '</td><td>' + gradeTag('확정') + '</td></tr>';
    h += '</tbody></table></div>';
    var bits = [];
    if (cur > 0 && ord > 0) bits.push('법정 상한 대비 ' + cD1(ord - cur) + '%p');
    if (cur > 0 && allow > 0) bits.push('허용(조례·지구단위) 대비 ' + cD1(allow - cur) + '%p');
    if (bits.length) h += '<p class="mini va-note">' + bits.join(' · ') + '.</p>';
    if (fd.districts && fd.districts.length) h += '<p class="mini va-note"><b>용도지역·지구</b> ' + esc(fd.districts.join(' · ')) + (fd.note ? ' — ' + esc(fd.note) : '') + '</p>';
    h += '<p class="mini va-note">출처: ' + esc(fd.src || '') + ' · 기준 2026-12-23</p>';
    return h;
  }
  function nblPropCand(it) {
    var c = candOf('props', it.id);
    var fd = nblFarItem(it);
    if (!c) {
      var gfaM2 = 0, m = String(it.gfa || it.scale || '').match(/([\d,]+(?:\.\d+)?)\s*㎡/);
      if (m) gfaM2 = parseFloat(m[1].replace(/,/g, ''));
      if (!gfaM2 && fd && fd.gfaM2) gfaM2 = +fd.gfaM2;
      var landPy = landOfRec(it);
      if (!(landPy > 0) && fd && fd.siteM2) landPy = +fd.siteM2 / PY;
      c = { key: 'props:' + it.id, t: 'props', id: it.id, x: it, name: it.name, region: it.region, address: it.address, kind: '물류 물건',
        land: landPy, gfa: gfaM2 > 0 ? Math.round(gfaM2 / PY * 10) / 10 : 0, existing: gfaM2 > 0 ? Math.round(gfaM2 / PY * 10) / 10 : 0,
        bcr: pctOf(it.zone_bcr) || pctOf(it.bcr), far: pctOf(it.zone_far_applied),
        msBasis: it.zone_far_applied ? '적용 용적률 ' + it.zone_far_applied : '', msGrade: it.zone_far_applied ? '확인(공부)' : '',
        zone: it.zone || '', zoneCls: it.zone_cls || '', zoneGrade: '확인', temp: (/저온/.test(String(it.scale)) ? '저온' : ''), ms: null, grade: '확인', verdict: it.status || '' };
    } else {
      c = Object.assign({}, c);
    }
    /* NBL_FAR(토지이음·조례 조사본)에 있는 값으로 빈 칸을 슈쌉니다 — 추정이 아니라 조사값입니다. */
    if (fd) {
      if (!(c.far > 0)) {
        var farUse = (fd.allowFar > 0) ? fd.allowFar : (fd.ordFar > 0 ? fd.ordFar : null);
        if (farUse) { c.far = farUse; c.msBasis = '물류(창고) 기준 허용 ' + farUse + '% — ' + (fd.allowBasis || fd.src || '토지이음'); c.msGrade = fd.allowGrade || '확인(조사본)'; }
      }
      if (!(c.bcr > 0)) {
        var pre = zonePresetOf(zoneKeyText(fd.zone || ''));
        var bcrUse = fd.bcr || (pre ? pre.bcr : null);
        if (bcrUse) c.bcr = bcrUse;
      }
      if (!c.zone) c.zone = fd.zone || '';
      if (!(c.land > 0) && fd.siteM2) c.land = Math.round(fd.siteM2 / PY * 10) / 10;
      if (!(c.existing > 0) && fd.gfaM2) { c.existing = Math.round(fd.gfaM2 / PY * 10) / 10; c.gfa = c.gfa || c.existing; }
    }
    return c;
  }
  function propMassAndCaseHTML(it) {
    var c = nblPropCand(it);
    var m = rvMass(c, 30000);
    var h = '<div class="va-sub">🏗️ 개략설계 — 매스 <span class="mini">대지 × 건폐율·용적률 (표준 개략 가설계와 같은 규칙)</span></div>';
    if (m.gates && m.gates.length) {
      h += '<p class="mini va-na">매스 산출 불가 — ' + esc(m.gates.join(' · ')) + '</p>';
    } else {
      h += '<div class="va-kv">' +
        '<div><span>대지면적</span><b>' + cN(m.land) + '평</b><i>' + cN(m.land * PY) + '㎡</i></div>' +
        '<div><span>건폐·용적</span><b>' + cD1(m.bcr) + '% / ' + cD1(m.far) + '%</b><i>' + esc(m.zoneName || (m.zoneKey ? '법정 상한' : '적용값')) + '</i></div>' +
        '<div><span>건축면적(1층)</span><b>' + cN(m.buildPy) + '평</b><i>' + cN(m.buildPy * PY) + '㎡</i></div>' +
        '<div><span>지상 연면적</span><b>' + cN(m.gfaPy) + '평</b><i>지상 ' + cN(m.floors) + '층 · 층고 ' + cD1(m.fh) + 'm</i></div>' +
        '<div><span>전용(임대)면적</span><b>' + cN(m.effPy) + '평</b><i>전용률 ' + cD1(m.effPct) + '%</i></div>' +
        '<div><span>물류 지표</span><b>도크 ' + cN(m.logi.docks) + '대</b><i>' + esc(m.logi.rampNeeded ? m.logi.rampType : '램프 불필요(1층)') + ' · 접안장 ' + cN(m.logi.apronPy) + '평</i></div>' +
        '</div>';
      h += '<p class="mini va-note">건폐·용적 근거: ' + esc(m.basis || '미확인') + ' ' + gradeTag(m.grade) + '. 기존 연면적 ' + cN(m.existing) + '평.</p>';
    }
    var inp = caseInp(c);
    var pr = candPrice(c);
    var landInfo = (pr && pr.v > 0) ? pr : { v: 0, label: '매입가 미확인 — DB 가격 표기 없음', grade: '미확인' };
    var h2 = '<div class="va-sub">📊 밸류에이션 — 요구수익률 10 / 12 / 18% <span class="mini">수익환원·레버리지 IRR·역산 매수가</span></div>';
    if (inp.gates && inp.gates.length) {
      h2 += '<p class="mini va-na">산출 불가 — ' + esc(inp.gates.join(' · ')) + '</p>';
      return h + h2;
    }
    var land = landInfo.v;
    var mod = isFinite(land) && land > 0 ? caseModel(inp, land) : null;
    var svs = [10, 12, 18].map(function (t) { return { t: t, s: caseSolve(inp, t) }; });
    h2 += '<div class="va-kv">' +
      '<div><span>기준가</span><b>' + (land > 0 ? cN(land) + '억' : '미확인') + '</b><i>' + esc(landInfo.label || '') + '</i></div>' +
      '<div><span>Entry Cap</span><b>' + (mod ? cD2(mod.goiCap) + '%' : '—') + '</b><i>Y1 NOI ÷ 취득원가</i></div>' +
      '<div><span>사업 IRR</span><b>' + (mod && isFinite(mod.irr) ? cD1(mod.irr) + '%' : '—') + '</b><i>무차입</i></div>' +
      '<div><span>레버리지 IRR</span><b class="' + (mod && mod.eqIrr >= 12 ? 'good' : (mod && mod.eqIrr >= 10 ? 'ok' : 'bad')) + '">' + (mod && isFinite(mod.eqIrr) ? cD1(mod.eqIrr) + '%' : '—') + '</b><i>LTV ' + cN(inp.ltv) + '% · 금리 ' + cD1(inp.finRate) + '%</i></div>' +
      '<div><span>요구수익률 판정</span><b>' + (mod ? (mod.eqIrr >= 18 ? '오퍼튜닉 충족' : (mod.eqIrr >= 12 ? '밸류애드 충족' : (mod.eqIrr >= 10 ? '코어 앤 코어플러스 충족' : '코어 미달'))) : '—') + '</b><i>10 / 12 / 18% (사내 기준)</i></div>' +
      '<div><span>Y1 NOI</span><b>' + (mod ? cD1(mod.noi) + '억' : '—') + '</b><i>임대수입 ' + (mod ? cD1(mod.gross) + '억' : '—') + ' · 공실 ' + cD1(inp.vacPct) + '% · 운영비 ' + cD1(inp.opexPct) + '%</i></div>' +
      '</div>';
    h2 += '<div class="va-scroll"><table class="va-tbl"><thead><tr><th>요구수익률 프로필</th><th class="num">목표 IRR</th><th class="num">역산 매수가</th><th>성립 여부</th></tr></thead><tbody>';
    svs.forEach(function (x) {
      var ok = x.s && isFinite(x.s.v);
      var hit = ok && land > 0 && x.s.v >= land;
      h2 += '<tr><th>' + (x.t === 10 ? '코어 앤 코어플러스' : (x.t === 12 ? '밸류애드' : '오퍼튜닉')) + '</th><td class="num">' + x.t + '%</td>' +
        '<td class="num"><b>' + (ok ? cN(x.s.v) + '억' : '없음') + '</b></td>' +
        '<td>' + (ok ? (hit ? '<span class="gr ok">기준가 이하 — 성립</span>' : '기준가 상회 — 미달') : esc((x.s && x.s.why) || '계산 불가')) + '</td></tr>';
    });
    h2 += '</tbody></table></div>';
    h2 += '<p class="mini va-note">임대료 = NBL 시장지표 ' + esc(inp.region || '권역 미확인') + ' ' + esc(inp.temp) + (inp.rentRow ? ' ' + cD1(inp.rentRow.rent_avg) + '만원/평·월 (표본 ' + inp.rentRow.n + '건)' : '') +
      ' · 공실 ' + (inp.vacPct != null ? cD1(inp.vacPct) + '%' : '—') + ' · Exit Cap ' + (inp.capPct != null ? cD2(inp.capPct) + '%' : '—') + ' (Rsquare 물류 DB 25.4Q)' +
      ' · 운영비 ' + cD1(inp.opexPct) + '% · 보유 ' + inp.holdYears + '년 · 임대료 상승 ' + cD1(inp.growthPct) + '%/년 · 취득 부대 ' + cD1(inp.acqPct) + '% · 매각 부대 ' + cD1(inp.exitCostPct) + '%' +
      ' · 연면적 ' + cN(inp.gfaPy) + '평(' + (inp.mode === '기존' ? '기보유 자산 — 기존 연면적' : '대지 × 용적률') + ') · 전용률 ' + cD1(inp.effPct) + '%</p>';
    h2 += '<p class="mini va-note">가정에 기반한 참고치입니다. 매입가·임대료·OPEX 실사로 보정하십시오.</p>';
    return h + h2;
  }
  function propAdminValHTML(it) {
    var h = '<div class="va-admin">' +
      '<div class="va-head">🔐 관리자 전용 — 개략설계 · 밸류에이션 <span class="mini">일반 모드(미리보기)에는 보이지 않습니다</span></div>';
    h += nblFarCardHTML(it);
    h += propMassAndCaseHTML(it);
    h += '</div>';
    return h;
  }

  /* 🏭 입주업체 현황 — 물류창고 등록현황 주소 매칭 (기준일 2026-12-25, 출처 표기 제거·사용면적 비중 추가) */
  function nlicTenantsHTML(it) {
    var T = window.NBL_NLIC || {};
    var rec = (T.items || {})[it.id];
    if (!rec || !rec.t || !rec.t.length) return '';
    function mf(v) { var n = Number(v) || 0; return n > 0 ? n.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) : ''; }
    function km(v) { return Math.round(Number(v) || 0).toLocaleString('ko-KR'); }
    function gfaOf(text) {
      var m = String(text || '').match(/([0-9][0-9,.]*(?:\s*만\s*[0-9,.]*)?)\s*(㎡|m²|평)/);
      if (!m) return 0;
      var ns = m[1].replace(/\s+/g, ''), v = 0;
      if (ns.indexOf('만') >= 0) { var pp = ns.split('만'); v = (parseFloat((pp[0] || '0').replace(/,/g, '')) || 0) * 10000 + (parseFloat((pp[1] || '0').replace(/,/g, '')) || 0); }
      else v = parseFloat(ns.replace(/,/g, '')) || 0;
      return m[2] === '평' ? v * 3.305785 : v;
    }
    var self = false;
    rec.t.forEach(function (t) { if (t.rel === '소유·자가운영') self = true; });
    var h = '<div class="sectitle">🏭 입주업체 현황 <span class="mini">기준일 ' + esc(T.meta.as_of) + '</span></div>';

    /* 사용면적 비중 — 연면적 대비 등록면적 합계 · 업체별 누적 막대 (2026-12-25) */
    var regM2 = 0, byCo = {};
    rec.t.forEach(function (t) {
      var m2 = (Number(t.gen) || 0) + (Number(t.cold) || 0) + (Number(t.other) || 0) + (Number(t.store) || 0);
      regM2 += m2;
      if (m2 > 0) { var co = String(t.name || '업체 미상'); byCo[co] = (byCo[co] || 0) + m2; }
    });
    var gfaM2 = gfaOf(it.gfa) || ((Number(it.size_py) || 0) > 0 ? (Number(it.size_py) || 0) * 3.305785 : 0);
    if (regM2 > 0) {
      var PAL = ['#0ea5e9', '#6366f1', '#10b981', '#f59e0b', '#ef4444', '#94a3b8'];
      var pairs = Object.keys(byCo).map(function (k) { return [k, byCo[k]]; }).sort(function (x, y) { return y[1] - x[1]; });
      var segs = pairs.slice(0, 5);
      if (pairs.length > 5) {
        var restM2 = 0; pairs.slice(5).forEach(function (pr) { restM2 += pr[1]; });
        if (restM2 > 0) segs.push(['기타 ' + (pairs.length - 5) + '곳', restM2]);
      }
      if (gfaM2 > 0) {
        var pct = regM2 / gfaM2 * 100, fill = Math.max(0, Math.min(100, pct));
        h += '<div style="margin:4px 0 8px">' +
          '<div style="font-size:11.5px;color:#334155;margin-bottom:3px"><b style="color:#0f172a">연면적 대비 약 ' + pct.toFixed(1) + '%</b> — 등록 합계 ' + km(regM2) + '㎡ (' + km(regM2 / 3.305785) + '평) / 연면적 ' + km(gfaM2) + '㎡ (' + km(gfaM2 / 3.305785) + '평)</div>' +
          '<div style="display:flex;height:11px;border-radius:6px;background:#e2e8f0;overflow:hidden"><div style="display:flex;height:100%;width:' + fill.toFixed(1) + '%">' +
          segs.map(function (sg, i) { return '<div title="' + esc(sg[0] + ' ' + km(sg[1]) + '㎡') + '" style="width:' + (sg[1] / regM2 * 100).toFixed(1) + '%;background:' + PAL[Math.min(i, PAL.length - 1)] + '"></div>'; }).join('') +
          '</div></div>' +
          '<div style="font-size:10.5px;color:#64748b;margin-top:4px;line-height:1.6">' +
          segs.map(function (sg, i) { return '<span style="display:inline-block;margin-right:9px"><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:' + PAL[Math.min(i, PAL.length - 1)] + ';margin-right:3px"></i>' + esc(sg[0]) + ' ' + km(sg[1]) + '㎡ (' + (sg[1] / regM2 * 100).toFixed(1) + '%)</span>'; }).join('') +
          '</div>' +
          '<div style="font-size:10.5px;color:#94a3b8;margin-top:3px">' + (pct > 100 ? '복수 인허가 중복 등록 가능 · 실제 임대율과 다를 수 있음' : '등록 면적 기준 · 실제 임대율과 다를 수 있음') + '</div></div>';
      } else {
        h += '<div style="margin:4px 0 8px;font-size:11.5px;color:#475569"><b style="color:#0f172a">등록 합계 ' + km(regM2) + '㎡ (' + km(regM2 / 3.305785) + '평)</b> · 연면적 미확인</div>';
      }
    }

    h += '<p class="mini" style="margin:0 0 6px">주소 ' + esc(rec.basis) + ' · 등록 ' + rec.t.length + '건 · ' +
      (self ? '소유·자가운영 / ' : '') + '입주·임차(등록 기준, 실제 계약과 차이 가능)</p>';
    h += '<div class="tbl-wrap" style="max-height:none"><table class="mkt fx mkt4"><thead><tr><th>업체명</th><th>상온·저온·기타 면적(㎡)</th><th>법률</th><th>등록일</th></tr></thead><tbody>';
    rec.t.forEach(function (t) {
      var area = [];
      if (+t.gen > 0) area.push('상온 ' + mf(t.gen) + '㎡');
      if (+t.cold > 0) area.push('저온 ' + mf(t.cold) + '㎡');
      if (+t.other > 0) area.push((/관세/.test(t.law) ? '보세 ' : '타법률 ') + mf(t.other) + '㎡');
      if (+t.store > 0) area.push('보관장소 ' + mf(t.store) + '㎡');
      h += '<tr><td><b>' + esc(t.name) + '</b>' + (t.rel === '소유·자가운영' ? ' <span class="tag done">소유·자가운영</span>' : '') + '</td>' +
        '<td>' + esc(area.join(' · ') || '면적 미기재') + '</td><td>' + esc(t.law || '-') + '</td><td>' + esc(t.reg || '-') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  function openDrawer(type, id) {
    if (type === 'vestas') { vOpen(id, { pan: true }); return; }
    if (type === 'kb' && !kbAllowed()) { toast('건을 찾지 못했습니다.'); return; }
    var kbOpen = (type === 'kb');          /* KB 물건은 레코드가 props 그대로 — 상세·수정도 props로 */
    if (kbOpen) type = 'props';
    var it = findItem(type, id);
    if (!it) { toast('건을 찾지 못했습니다.'); return; }
    var title = it.company || it.name || it.title || it.id;
    F.detailLabel = title;
    F.drawer = { type: type, id: it.id };
    F.detail = { type: type, id: it.id };
    openPanel(title, detailBodyHTML(type, it, kbOpen), detailFootHTML(type, it), { sub: typeLabel(type) + (kbOpen ? ' · KB 물건' : ''), key: type + ':' + it.id });
  }
  function detailBodyHTML(type, it, kbOpen) {
    var adm = admOn();
    var html = '<div style="margin-bottom:10px">' + (kbOpen ? '<span class="tag kb">KB 물건</span> ' : '') + '<span class="tag">' + typeLabel(type) + '</span> ' +
      (adm && it._local ? '<span class="tag local">직접 등록</span>' : '') +
      (adm && M.isStale(it) ? ' <span class="tag warn">' + M.activityGapDays(it) + '일 미갱신</span>' : '') + '</div>';
    html += detailLinksHTML(type, it);
    html += '<dl class="kv">';
    function row(k, v) { if (v) html += '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>'; }
    if (type === 'shippers') { row('업종', it.industry); row('구분', it.role); row('권역', it.region); row('사용 센터', it.centers); row('온도', it.temp); row('확장·부족 권역', it.expansion); }
    else if (type === 'tr' || type === 'buys') { row('접수번호', it.no); row('구분', it.deal); row('섹터', it.sector); row('고객사', it.company); row('권역', it.region); row('면적', it.area); row('임대료', it.rent); row('예산', it.price); row('입주 시기', it.timeline); row('접수일', it.created); row('상태', it.status); }
    else if (type === 'props' || type === 'lm' || type === 'mpl') { row('구분', it.sub); row('소재지', it.address); row('지번', it.zone_jibun); row('권역', it.region); row('규모', it.scale || py(it.size_py)); row('금액', it.price); row('소유·운용', it.amc || it.owner); row('용도지역', it.zone); row('지구·구역', it.zone_jigu); row('법정 용적률', it.zone_far_legal); row('적용 용적률', it.zone_far_applied || (it.zone_src ? '미확인' : '')); row('지목', it.zone_jimok); row('필지면적', it.zone_pilji_m2); row('대지면적', it.zone_daeji); row('상태', it.status); row('메모', it.notes); }
    else if (type === 'dev') { row('소재지', it.address); row('권역', it.region); row('용도지역', it.zone); row('주용도', it.use); row('단계', it.stage || it.status); row('건축허가일', it.permit); row('연면적', it.gfa || it.scale); row('대지면적', it.land); row('메모', it.notes); }
    else if (type === 'lease') { row('소재지', it.address); row('권역', it.region); row('온도', it.temp); row('임대 가능', py(it.avail)); row('임대료', money(it.rent)); row('상태', it.status); }
    else if (type === 'sites') { row('화주', it.co); row('소재지', it.address); row('규모', it.scale); row('상태', it.status); }
    else if (type === 'request') { row('연결 TR', it.trId); row('상태', it.status); row('회신 기한', it.due); row('내용', it.body); }
    if (type === 'request' && adm) {
      var pr = (it.partners || []).map(function (id) { var q = M.partners().filter(function (x) { return x.id === id; })[0]; return q ? q.name : id; }).join(', ');
      html += '<div class="sectitle">요청 대상</div><p class="mini">' + esc(pr || '미지정') + '</p>';
      html += '<div class="sectitle">회신 ' + (it.replies || []).length + '건</div>';
      if (!(it.replies || []).length) html += '<p class="empty-inline">아직 회신이 없습니다. 아래 <b>회신 기록</b>으로 받은 내용을 남깁니다.</p>';
      else {
        html += '<ul class="timeline">' + it.replies.map(function (rp) {
          return '<li><b>' + esc(rp.date || dt(rp.at)) + ' · ' + esc(rp.partner || '') + '</b>' + esc(rp.summary) + (rp.terms ? '<br><span class="mini">조건: ' + esc(rp.terms) + '</span>' : '') + '</li>';
        }).join('') + '</ul>';
      }
    }
    /* 2027-01-02 A안 — 활동 기록(TR·화주)은 활동 경고를, 물건·부지·개발·임대는 기준일(as-of)을 씁니다. */
    if (M.isActivityRecord && M.isActivityRecord(it)) row('최근 갱신', it.updated || it.created);
    else row('기준일', it.updated || it.created || '기준일 미상');
    if (adm) row('담당', it.owner || '미지정');
    html += '</dl>';
    if (window.NBL_NLIC) { try { html += nlicTenantsHTML(it); } catch (eNlic) { /* noop */ } }
    if ((type === 'props' || type === 'lm') && it.zone_src) {
      html += '<p class="mini" style="margin:6px 0 0">용도지역 출처: ' + esc(it.zone_src) + (it.zone_note ? ' · ' + esc(it.zone_note) : '') + '</p>';
    }

    html += entitySections(type, it);

    /* 🔐 개략설계(용적률 4행 카드·매스·사업수지) + 📊 밸류에이션 — 관리자 전용 (일반 모드 미리보기에서도 숨김) */
    if ((type === 'props' || type === 'lm' || type === 'mpl') && adm) {
      try { html += propAdminValHTML(it); } catch (eVA) { /* noop */ }
    }

    if ((type === 'tr' || type === 'buys') && adm) {
      var reqs = M.requests().filter(function (r) { return r.trId === it.id; });
      html += '<div class="sectitle">요청 · 회신 ' + reqs.length + '건</div>';
      if (!reqs.length) html += '<p class="empty-inline">아직 외부 요청이 없습니다. 아래 <b>요청서 만들기</b>로 초안을 만듭니다.</p>';
      reqs.forEach(function (r) {
        html += '<div class="panel" style="margin:10px 0"><header><h2 style="font-size:14.5px">' + esc(r.title) + '</h2><span class="sp"></span><span class="tag ' + (r.status === '회신 접수' ? 'done' : 'tr') + '">' + esc(r.status) + '</span></header><div class="body">' +
          '<div class="mini">대상: ' + esc((r.partners || []).map(function (id) { var p = M.partners().filter(function (x) { return x.id === id; })[0]; return p ? p.name : id; }).join(', ')) + '</div>' +
          '<ul class="timeline" style="margin-top:10px">' + (r.replies || []).map(function (rp) {
            return '<li><b>' + esc(rp.date || dt(rp.at)) + ' · ' + esc(rp.partner || '') + '</b>' + esc(rp.summary) + (rp.terms ? '<br><span class="mini">조건: ' + esc(rp.terms) + '</span>' : '') + '</li>';
          }).join('') + '</ul>' +
          '<button class="btn sm line" data-reply="' + esc(r.id) + '">회신 기록</button></div></div>';
      });
    }
    return html;
  }
  function detailFootHTML(type, it) {
    var adm = admOn();
    var foot = '';
    if (adm) foot += '<button class="btn line sm" data-touch="' + esc(type) + ':' + esc(it.id) + '">확인 표시</button>';
    if (adm && (type === 'tr' || type === 'buys')) foot += '<button class="btn primary sm" data-makereq="' + esc(it.id) + '">요청서 만들기</button>';
    if (adm && type === 'request') foot += '<button class="btn primary sm" data-reply="' + esc(it.id) + '">회신 기록</button>';
    if (it.address) foot += '<button class="btn line sm" data-gomap="' + esc(type + ':' + it.id) + '">지도에서 보기</button>';
    if (hasCoord(it) && ['props', 'dev', 'mpl', 'lm'].indexOf(type) >= 0) foot += '<button class="btn line sm" data-3dopen="' + esc(type + ':' + it.id) + '">🧊 3D로 보기</button>';
    foot += '<button class="btn primary sm" data-close-drawer>닫기</button>';
    return foot;
  }

  /* ── 우측 상세 패널(2027-01-01 개편) ────────────────────────────────────
     · 상세는 중앙 모달이 아니라 #drawer 우측 패널로 엽니다(딜브릿지 우측 상세 패널과 같은 방식).
     · 머리의 ⤢(data-drexp)로 전체 화면 ↔ 우측 패널.
     · 패널 안에서 바로 다음 화면으로:
         신축·개발 검토 물건 → 📐 개략 설계(#review, 그 물건을 선택한 상태로)
         기존 물류센터      → 🏗 층별 현황 · 도면 3D 시뮬레이션 / 📄 임대 현황(렌트롤·플라이어) — 이 패널 안 하위 화면
         (둘 다 관리자 전용 기능이라 일반 모드에서는 버튼을 그리지 않습니다) */
  var PANEL = { sub: '', key: '', mod3d: null, modFlyer: null };
  function destroyPanelMods() {
    if (PANEL.mod3d) { try { PANEL.mod3d.destroy(); } catch (e) { /* noop */ } PANEL.mod3d = null; }
    PANEL.modFlyer = null;
  }
  function syncDrawerExpand() {
    var d = $('#drawer'), b = $('#drawerExp');
    if (!d || !b) return;
    var on = d.classList.contains('expanded');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.title = on ? '우측 패널로 되돌리기' : '전체 화면으로 넓히기';
    b.setAttribute('aria-label', b.title);
    var ic = b.querySelector('.dr-exp-i'); if (ic) ic.textContent = on ? '⤡' : '⤢';
    var lb = b.querySelector('.dr-exp-l'); if (lb) lb.textContent = on ? '패널로' : '넓게 보기';
    document.body.classList.toggle('dr-expanded', on && d.classList.contains('open'));
  }
  function toggleDrawerExpand() {
    var d = $('#drawer'); if (!d || !d.classList.contains('open')) return;
    d.classList.toggle('expanded');
    syncDrawerExpand();
    setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) { /* noop */ } }, 280);
  }
  function openPanel(title, body, foot, o) {
    o = o || {};
    var d = $('#drawer');
    if (!d) { openModal(title, body, foot, true); return; }
    destroyPanelMods();
    closeModal();
    var tt = $('#drawerTitle'); if (tt) tt.textContent = title || '';
    var sb = $('#drawerSub'); if (sb) sb.textContent = o.sub || '';
    var bd = $('#drawerBody'); if (bd) bd.innerHTML = body || '';
    var ft = $('#drawerFoot'); if (ft) ft.innerHTML = foot || '';
    d.classList.add('open'); d.classList.remove('expanded');
    PANEL = { sub: '', key: o.key || '', mod3d: null, modFlyer: null };
    document.body.classList.add('dr-open');
    syncDrawerExpand();
    if (bd) bd.scrollTop = 0;
  }
  function closeDrawer() {
    var d = $('#drawer'); if (!d) return;
    d.classList.remove('open'); d.classList.remove('expanded');
    document.body.classList.remove('dr-open');
    document.body.classList.remove('dr-expanded');
    destroyPanelMods();
    PANEL.sub = '';
    syncDrawerExpand();
  }
  function massCandOf(key) {
    try { return (window.NBL_MASS && window.NBL_MASS.cands) ? ((window.NBL_MASS.cands() || []).filter(function (c) { return c.key === key; })[0] || null) : null; }
    catch (e) { return null; }
  }
  function detailLinksHTML(type, it) {
    if (['props', 'lm', 'dev', 'mpl'].indexOf(type) < 0) return '';
    var adm = admOn();
    var real = realAdminOn();
    var key = (type === 'lm' ? 'props' : type) + ':' + it.id;
    var h = '';
    if (adm && massCandOf(key)) h += '<button type="button" class="dlink primary" data-massgo="' + esc(key) + '" title="개략 설계 화면에서 이 물건을 선택한 상태로 엽니다">📐 개략 설계로</button>';
    if (type === 'props' || type === 'lm') {
      /* 2027-01-01 지시 — 물건별 티저(TM)·플라이어·IM 생성 (관리자 전용 · 캐마 cm-teaser 양식 이식) */
      if (real) {
        h += '<button type="button" class="dlink" data-deck="tm" title="이 물건 데이터로 티저(TM)를 만들고 인쇄·PDF로 저장합니다">🧾 티저·플라이어</button>';
        h += '<button type="button" class="dlink" data-deck="im" title="이 물건 데이터로 IM(투자설명서)을 만들고 인쇄·PDF로 저장합니다">📋 IM</button>';
      }
      h += '<button type="button" class="dlink" data-drview="floors" title="층별 현황과 도면 3D 시뮬레이션을 이 패널에서 엽니다">🏗 층별 현황 · 3D</button>';
      if (real) h += '<button type="button" class="dlink" data-drview="rent" title="임대 현황(렌트롤·플라이어)을 이 패널에서 엽니다">📄 임대 현황 (렌트롤·플라이어)</button>';
    }
    return h ? '<div class="dlinks" role="group" aria-label="바로 가기">' + h + '</div>' : '';
  }
  function openDeck(kind) {
    if (!realAdminOn()) { toast('티저·플라이어·IM은 관리자 전용입니다.'); return; }
    var d = F.detail; if (!d) return;
    var it = findItem(d.type === 'lm' ? 'props' : d.type, d.id) || findItem(d.type, d.id);
    if (!it) { toast('물건을 찾지 못했습니다.'); return; }
    if (!window.NBLDeck) { toast('문서 모듈을 불러오지 못했습니다 — 새로 고침해 주세요.'); return; }
    window.NBLDeck.open(it, kind, { external: false, theme: 'C' });
  }
  /* 개략 설계(#review)로 이동 — 그 물건을 후보로 선택한 상태로 엽니다. */
  function goMass(key) {
    if (!admOn()) { toast('개략 설계는 관리자 전용입니다.'); return; }
    var c = massCandOf(key);
    if (!c) { toast('개략 설계 후보 목록에 없는 건입니다.'); return; }
    if (!(window.NBL_MASS && window.NBL_MASS.state)) { toast('개략 설계를 불러오지 못했습니다.'); return; }
    var st = window.NBL_MASS.state;
    st.sel = key; st.q = ''; st.mreg = ''; st.only = false; st.filter = 'all';
    closeDrawer();
    if (String(location.hash || '') === '#review') render(true);
    else location.hash = '#review';
    toast('개략 설계 — ' + (c.name || key) + ' 선택');
  }
  function fmtN(v) { return (v == null || !isFinite(+v)) ? '—' : Math.round(+v).toLocaleString('ko-KR'); }
  function openDetailView(view) {
    var d = F.detail; if (!d) return;
    var it = findItem(d.type, d.id); if (!it) return;
    if (view === 'rent' && !realAdminOn()) { toast('임대 현황·플라이어는 관리자 전용입니다.'); return; }
    if (view === 'floors') renderFloorsView(d.type, it);
    else if (view === 'rent') renderRentView(d.type, it);
  }
  function subHeadHTML(title) {
    return '<div class="dr-sub-head"><button type="button" class="dr-back" data-drback="1">← 상세로</button><h4>' + title + '</h4></div>';
  }
  /* 층별 현황 — 물건 스펙(연면적·층수·층고·온도)에서 층을 나눠 보여 주고, 도면 3D 시뮬레이션을 이 패널에 붙입니다. */
  function renderFloorsView(type, it) {
    destroyPanelMods();
    var spec = null;
    try { spec = window.NBL_3DSPEC ? window.NBL_3DSPEC.fromAsset(it, type === 'lm' ? 'lm' : 'props') : null; } catch (e) { spec = null; }
    var h = subHeadHTML('🏗 층별 현황 · 도면 3D');
    h += '<div class="dr-links" style="margin-bottom:10px"><span class="mini">' + esc(it.name || it.id) + (it.address ? ' · ' + esc(it.address) : '') + '</span></div>';
    if (!spec) { h += '<p class="dr-note">이 물건의 스펙을 읽지 못해 3D 모델을 만들 수 없습니다.</p>'; $('#drawerBody').innerHTML = h; PANEL.sub = 'floors'; return; }
    var fa = spec.floorsAbove || 0, fb = spec.floorsBelow || 0, fh = spec.fh, gfaPy = spec.gfaPy, temp = spec.temp || '';
    h += '<table class="fx" style="margin-bottom:6px"><thead><tr><th>층</th><th class="num">면적(추정)</th><th>층고</th><th>용도</th></tr></thead><tbody>';
    var perFloor = (gfaPy && fa) ? (gfaPy / fa) : null;
    for (var i = fb; i >= 1; i--) h += '<tr><td class="c-name">지하 ' + i + '층</td><td class="num">미확인</td><td>' + (fh ? fh.toFixed(1) + 'm' : '—') + '</td><td>주차·기계</td></tr>';
    for (var k = fa; k >= 1; k--) h += '<tr><td class="c-name">' + k + '층</td><td class="num">' + (perFloor ? fmtN(perFloor) + '평' : '미확인') + '</td><td>' + (fh ? fh.toFixed(1) + 'm' : '—') + '</td><td>' + esc(temp || '—') + '</td></tr>';
    if (!fa && !fb) h += '<tr><td colspan="4" class="empty">층수 정보가 없습니다 — 임의 수치를 만들지 않습니다.</td></tr>';
    h += '</tbody></table>';
    h += '<p class="dr-note">층별 면적은 <b>연면적 ÷ 지상 층수</b>로 나눈 추정값입니다(실제 층별 면적은 도면·렌트롤 확인). 층수·층고·면적 등급과 근거는 아래 3D 모델 배지에 그대로 표시됩니다. <b>층별 임대현황(렌트롤)</b>은 이 패널의 「임대 현황 (렌트롤·플라이어)」에서 확인합니다.</p>';
    if (spec.basis && spec.basis.length) h += '<p class="mini" style="margin:0 0 4px">근거: ' + esc(spec.basis.join(' · ')) + '</p>';
    if (spec.assumed && spec.assumed.length) h += '<p class="mini" style="margin:0 0 4px">가정: ' + esc(spec.assumed.join(' · ')) + '</p>';
    h += '<div class="dr3d-host" id="dr3dHost"></div>';
    var bd = $('#drawerBody');
    bd.innerHTML = h; bd.scrollTop = 0;
    PANEL.sub = 'floors';
    if (spec.footprintM2 > 0 && window.NBL3DSim) {
      try { PANEL.mod3d = window.NBL3DSim.mount('#dr3dHost', { spec: spec }); }
      catch (e3) { var h3 = document.getElementById('dr3dHost'); if (h3) h3.innerHTML = '<div class="mini" style="padding:16px">3D 모듈을 불러오지 못했습니다.</div>'; }
    } else {
      var h4 = document.getElementById('dr3dHost'); if (h4) h4.innerHTML = '<div class="mini" style="padding:16px">면적·층수 미확인 — 이 물건은 3D 모델을 만들 수 없습니다(임의 수치를 만들지 않음).</div>';
    }
  }
  /* 임대 현황 — 렌트롤·임대현황 파일을 올려 플라이어·수익률을 이 패널 안에서 봅니다(관리자 전용). */
  function renderRentView(type, it) {
    destroyPanelMods();
    var h = subHeadHTML('📄 임대 현황 · 렌트롤·플라이어');
    h += '<div class="dr-links" style="margin-bottom:10px"><span class="mini">' + esc(it.name || it.id) + (it.address ? ' · ' + esc(it.address) : '') + '</span></div>';
    h += '<p class="dr-note">렌트롤·임대차 현황 파일(.xlsx · .csv)을 올리면 이 자리에서 임대현황 플라이어와 수익률이 만들어집니다. 업로드·매핑 결과는 이 브라우저에만 임시 저장됩니다(서버 저장 없음). 같은 자료는 [물류 물건 → 플라이어·렌트롤] 탭에서도 이어서 봅니다.<br><b>여기서 올린 렌트롤·매입원가는 같은 물건명의 티저·플라이어·IM(임대율·WALE·렌트롤·만기·NOI 섹션)에 자동 반영됩니다.</b></p>';
    h += '<div class="drflyer-host" id="drFlyerHost"></div>';
    var bd = $('#drawerBody');
    bd.innerHTML = h; bd.scrollTop = 0;
    PANEL.sub = 'rent';
    var host = document.getElementById('drFlyerHost');
    if (host && window.NBLFlyer) {
      try {
        PANEL.modFlyer = window.NBLFlyer.mount(host, { storageKey: 'nbl:flyer:v1' });
        labelFlyerTables(host);
      } catch (eF) { host.innerHTML = '<div class="mini" style="padding:16px">플라이어 모듈을 불러오지 못했습니다.</div>'; }
    } else if (host) host.innerHTML = '<div class="mini" style="padding:16px">플라이어 모듈을 불러오지 못했습니다.</div>';
  }

  /* ── 모달 · 등록 폼 ─────────────────────────────── */
  function openModal(title, body, foot, wide) {
    /* 2027-01-01 — 지도 상세(#mapDetail)는 우측 패널, 상세는 #drawer 패널로 분리되어
       모달(z 92)이 두 패널 위에 뜹니다. 지도 패널을 일부러 닫지 않습니다(닫으면 보던 상세가 사라짐). */
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = body;
    $('#modalFoot').innerHTML = foot || '';
    $('#modal').classList.toggle('wide', !!wide);
    $('#modal').classList.add('open');
  }
  function closeModal() { $('#modal').classList.remove('open'); }

  var NEW_FORMS = {
    shippers: {
      title: '화주 등록', fields: [['company', '회사명', 1], ['industry', '업종', 1], ['region', '권역', 1],
        ['centers', '사용 센터 수', 0], ['expansion', '확장·부족 권역', 1], ['temp', '온도(상온/저온)', 0]]
    },
    tr: {
      title: 'TR 등록', fields: [['company', '고객사(화주)', 1], ['sector', '섹터', 0], ['region', '희망 권역', 1],
        ['area', '희망 면적', 0], ['rent', '임대료·예산', 0], ['timeline', '입주 희망 시기', 0], ['memo', '조건 메모', 1]]
    },
    lm: {
      title: '공실·임대 자료 등록', fields: [['name', '물건명', 1], ['address', '소재지', 1], ['region', '권역', 0],
        ['sub', '구분(라스트마일·공실)', 0], ['scale', '규모', 0], ['rent', '임대료', 0], ['status', '상태', 0], ['notes', '메모', 1]]
    },
    dev: {
      title: '개발(인허가) 건 등록', fields: [['name', '물건명', 1], ['address', '소재지', 1], ['region', '권역', 0],
        ['zone', '용도지역', 0], ['use', '주용도', 0], ['stage', '단계(착공 전/공사중)', 0], ['permit', '허가일', 0], ['notes', '메모', 1]]
    },
    mpl: {
      title: '후보 부지 등록', fields: [['name', '부지명', 1], ['address', '소재지', 1], ['region', '권역', 0],
        ['size_py', '대지 면적(평)', 0], ['zone', '용도지역', 0], ['status', '상태', 0], ['notes', '검토 메모', 1]]
    }
  };
  function openNew(type) {
    var f = NEW_FORMS[type] || NEW_FORMS.tr;
    var body = '<div class="formgrid">' + f.fields.map(function (x) {
      return '<div class="field ' + (x[2] ? 'wide' : '') + '"><label>' + x[1] + '</label><input name="' + x[0] + '"></div>';
    }).join('') + '</div><p class="mini">등록자와 시각이 함께 남습니다. 고객 담당자 이름·연락처는 입력하지 않습니다.</p>';
    openModal(f.title, body, '<button class="btn line" data-close-modal>취소</button><button class="btn primary" data-save="' + type + '">등록</button>');
  }
  function saveNew(type) {
    var o = {};
    $$('#modalBody input').forEach(function (i) { o[i.name] = i.value.trim(); });
    if (!o.company && !o.name) { toast('이름을 입력해 주세요.'); return; }
    if (type === 'tr') { o.no = 'TR-' + M.today().slice(2).replace(/-/g, '') + '-' + Math.floor(Math.random() * 90 + 10); o.deal = '임차'; o.status = '접수'; o.created = M.today(); }
    if (type === 'mpl') { o.size_py = Number(String(o.size_py || '').replace(/[^\d]/g, '')) || 0; o.sub = '후보 부지'; }
    if (type === 'lm') { o.sub = o.sub || '라스트마일 · 임대'; o.status = o.status || '확인 필요'; }
    if (type === 'dev') { o.sub = '개발 인허가'; o.status = o.stage || '착공 전'; }
    var r = M.add(type, o);
    closeModal();
    if (!r.ok) { toast(r.error); return; }
    toast('등록했습니다. 목록 맨 위에 표시됩니다.');
    render();
  }

  /* 요청서 만들기 */
  function openMakeReq(trId) {
    var tr = M.all('tr').concat(M.all('buys')).filter(function (x) { return x.id === trId; })[0] || {};
    var partners = M.partners() || [];
    var picks = F.trPick[trId] || [];
    var pickRows = trMatches(tr).filter(function (r) { return picks.indexOf(r.c.key) >= 0; });
    var pickText = pickRows.length
      ? ('\n· 참고 후보(NBL 자동 매칭): ' + pickRows.map(function (r) { return r.c.name + ' — ' + r.score + '점 ' + r.verdict; }).join(' / '))
      : '';
    var body = '<div class="formgrid">' +
      '<div class="field wide"><label>요청 제목</label><input id="rqTitle" value="' + esc('[요청] ' + (tr.company || '') + ' · ' + (tr.title || tr.region || '')) + '"></div>' +
      '<div class="field wide"><label>요청 내용</label><textarea id="rqBody" rows="6">' + esc('· 조건: ' + [tr.region, tr.area, tr.rent || tr.price, tr.timeline].filter(Boolean).join(' / ') + '\n· 요청사항: 위 조건에 맞는 물건·자료 회신 요청' + pickText) + '</textarea></div>' +
      '<div class="field wide"><label>대상 — 자문사·NAI LM 담당자 (운영 탭 주소록)</label>' + partners.map(function (p) {
        return '<label style="display:block;font-weight:500;margin:4px 0"><input type="checkbox" name="rqP" value="' + esc(p.id) + '" data-name="' + esc(p.name) + '" data-mail="' + esc(p.email || '') + '"> ' + esc(p.name) +
          (p.org && p.org !== p.name ? ' <span class="mini">' + esc(p.org) + (p.title ? ' · ' + esc(p.title) : '') + '</span>' : '') +
          (p.email ? ' <span class="mini">' + esc(p.email) + '</span>' : ' <span class="miss">메일 미등록</span>') + '</label>';
      }).join('') + '</div>' +
      '<div class="field"><label>회신 기한</label><input id="rqDue" type="date"></div>' +
      '</div><div class="note">발송은 꺼져 있습니다. 지금 저장하면 <b>초안</b>으로 남고, 회신은 나중에 직접 기록합니다.</div>';
    openModal('외부 요청서 만들기', body, '<button class="btn line" data-close-modal>취소</button><button class="btn primary" data-rqreview="' + esc(trId) + '">검토</button>');
  }
  function openRequestReview(trId) {
    var picks = $$('#modalBody input[name=rqP]:checked').map(function (i) {
      return { id: i.value, name: i.getAttribute('data-name') || i.value, email: i.getAttribute('data-mail') || '' };
    });
    var title = ($('#rqTitle') || {}).value || '', bodyText = ($('#rqBody') || {}).value || '', due = ($('#rqDue') || {}).value || '';
    if (!picks.length) { toast('받을 담당자를 한 명 이상 골라 주세요.'); return; }
    var missing = picks.filter(function (p) { return !p.email; });
    var h = '<div class="note" style="margin-bottom:10px"><b>보내기 전 확인</b> — 누구에게 무엇을 보내는지 확인합니다. 지금은 발송이 꺼져 있어 <b>초안</b>으로만 저장됩니다.</div>' +
      '<div class="sectitle">받는 사람 ' + picks.length + '명</div><div class="ct-mini">' + picks.map(function (p) {
        return '<div>' + esc(p.name) + ' · ' + (p.email ? esc(p.email) : '<span class="miss">메일 미등록 — 운영 탭에서 등록</span>') + '</div>';
      }).join('') + '</div>' +
      '<div class="sectitle">제목</div><p class="mini">' + esc(title) + '</p>' +
      '<div class="sectitle">본문</div><pre class="rqpre">' + esc(bodyText) + '</pre>' +
      '<p class="mini">회신 기한 ' + esc(due || '미지정') + ' · 발송 상태: 꺼짐(초안 저장)</p>' +
      (missing.length ? '<p class="mini">메일 미등록 ' + missing.length + '명은 이번 초안에서 제외하지 않고 이름만 남깁니다.</p>' : '');
    openModal('요청서 검토 — ' + esc((findItem('tr', trId) || findItem('buys', trId) || {}).no || ''), h,
      '<button class="btn line" data-close-modal>취소</button><button class="btn primary" data-savereq="' + esc(trId) + '" data-picks="' + esc(picks.map(function (p) { return p.id; }).join(',')) + '">초안으로 저장</button>');
  }
  function openReply(reqId) {
    var partners = M.partners() || [];
    var body = '<div class="formgrid">' +
      '<div class="field"><label>회신일</label><input id="rpDate" type="date" value="' + M.today() + '"></div>' +
      '<div class="field"><label>회신처</label><select id="rpPartner"><option value="">선택</option>' + partners.map(function (p) { return '<option>' + esc(p.name) + '</option>'; }).join('') + '<option>기타</option></select></div>' +
      '<div class="field wide"><label>회신 요약</label><textarea id="rpSummary" rows="3"></textarea></div>' +
      '<div class="field wide"><label>조건(면적·임대료·시기)</label><input id="rpTerms"></div>' +
      '</div>';
    openModal('회신 기록', body, '<button class="btn line" data-close-modal>취소</button><button class="btn primary" data-savereply="' + esc(reqId) + '">기록</button>');
  }

  /* ── 컨택·활동 입력 폼 ─────────────────────────── */
  function splitEnt(s) { var p = String(s || '').split(':'); return { ent: p[0], id: p.slice(1).join(':') }; }
  function reopenDrawer() { if (F.drawer) openDrawer(F.drawer.type, F.drawer.id); }
  function reopenDetail() {
    var d = F.detail || F.drawer;
    if (!d) return;
    if (d.type === 'shippers') openShipperDetail(d.id); else openDrawer(d.type, d.id);
  }
  function inlineContact(btn) {
    var form = btn.closest('.ctf');
    if (!form) return;
    var entId = form.getAttribute('data-ctform'), cid = form.getAttribute('data-cid');
    var p = splitEnt(entId), it = findItem(p.ent, p.id) || {};
    var o = { ent: p.ent, entId: p.id, company: it.company || it.name || '' };
    $$('.ctf-f', form).forEach(function (i) { o[i.getAttribute('data-f')] = String(i.value || '').trim(); });
    var r = cid ? M.updateContact(cid, o) : M.addContact(o);
    if (!r.ok) { toast(r.error); return; }
    F.editCt = '';
    toast(cid ? '컨택을 수정했습니다.' : '컨택을 저장했습니다.');
    reopenDetail();
  }
  function inlineActivity(btn) {
    var form = btn.closest('.acf');
    if (!form) return;
    var p = splitEnt(form.getAttribute('data-acform'));
    var o = { ent: p.ent, entId: p.id };
    $$('.acf-f', form).forEach(function (i) { o[i.getAttribute('data-f')] = String(i.value || '').trim(); });
    var r = M.addActivity(o);
    if (!r.ok) { toast(r.error); return; }
    toast('활동을 기록했습니다.');
    reopenDetail();
  }
  function inlinePatch(btn, cls, field) {
    var box = btn.parentNode;
    var inp = box.querySelector('.' + cls);
    if (!inp) return;
    var p = splitEnt(btn.getAttribute(field === 'expansion' ? 'data-expsave' : 'data-memosave'));
    var patch = {}; patch[field] = String(inp.value || '').trim();
    var r = M.patchEntity(p.ent, p.id, patch);
    if (!r.ok) { toast(r.error); return; }
    toast('저장했습니다.');
    reopenDetail();
  }
  function importBundle(text) {
    var b;
    try { b = JSON.parse(String(text || '')); } catch (e) { toast('JSON 형식이 아닙니다.'); return; }
    var r = M.importContacts(b);
    if (!r.ok) { toast(r.error); return; }
    toast('컨택 ' + n(r.total) + '건 — 신규 ' + r.added + ' · 갱신 ' + r.updated);
    render(true);
  }
  function ctById(cid) { return (M.contacts() || []).filter(function (c) { return c.id === cid; })[0]; }
  function openContactForm(entId, cid) {
    var p = splitEnt(entId), it = findItem(p.ent, p.id) || {};
    var c = cid ? ctById(cid) : null;
    if (cid && !c) { toast('컨택을 찾지 못했습니다.'); return; }
    var body = '<div class="formgrid">' +
      '<div class="field"><label>담당자 이름</label><input id="ctName" value="' + esc(c ? c.name : '') + '"></div>' +
      '<div class="field"><label>소속</label><input id="ctOrg" value="' + esc(c ? (c.org || it.company || it.name || '') : (it.company || it.name || '')) + '"></div>' +
      '<div class="field"><label>부서</label><input id="ctDept" placeholder="AM · 투자 · 물류" value="' + esc(c ? c.dept : '') + '"></div>' +
      '<div class="field"><label>직책</label><input id="ctTitle" value="' + esc(c ? c.title : '') + '"></div>' +
      '<div class="field"><label>이메일</label><input id="ctEmail" type="email" value="' + esc(c ? c.email : '') + '"></div>' +
      '<div class="field"><label>전화</label><input id="ctPhone" value="' + esc(c ? c.phone : '') + '"></div>' +
      '<div class="field"><label>출처</label><input id="ctSource" placeholder="통합 DB · 리멤버 명함첩 · 메일 · 직접 확인" value="' + esc(c ? c.source : '') + '"></div>' +
      '<div class="field"><label>기준일</label><input id="ctAsOf" type="date" value="' + esc(c ? c.asOf : M.today()) + '"></div>' +
      '<div class="field wide"><label>비고</label><input id="ctNote" value="' + esc(c ? c.note : '') + '"></div>' +
      '</div><p class="mini">값이 없는 칸은 비워 두세요 — 화면에는 <b>미확보</b>로 나갑니다. 이 컨택은 비공개 계층에만 저장되고 공개 저장소에는 올라가지 않습니다.</p>';
    openModal(c ? '컨택 수정 — ' + esc(it.company || it.name || '') : '담당자 등록 — ' + esc(it.company || it.name || ''), body,
      '<button class="btn line" data-close-modal>취소</button><button class="btn primary" data-ctorsave="' + esc(entId) + '" data-cid="' + esc(cid || '') + '">저장</button>');
  }
  function saveContactForm(entId, cid) {
    var p = splitEnt(entId), it = findItem(p.ent, p.id) || {};
    var o = {
      ent: p.ent, entId: p.id, company: it.company || it.name || '',
      name: ($('#ctName') || {}).value ? $('#ctName').value.trim() : '',
      org: $('#ctOrg').value.trim(), dept: $('#ctDept').value.trim(), title: $('#ctTitle').value.trim(),
      email: $('#ctEmail').value.trim(), phone: $('#ctPhone').value.trim(),
      note: $('#ctNote').value.trim(), source: $('#ctSource').value.trim(), asOf: $('#ctAsOf').value
    };
    var r = cid ? M.updateContact(cid, o) : M.addContact(o);
    if (!r.ok) { toast(r.error); return; }
    closeModal(); toast('저장했습니다.'); reopenDetail(); render(true);
  }
  function openActForm(entId) {
    var p = splitEnt(entId), it = findItem(p.ent, p.id) || {};
    var body = '<div class="formgrid">' +
      '<div class="field"><label>종류</label><select id="acKind">' + M.ACT_KINDS.map(function (k) { return '<option>' + k + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>날짜</label><input id="acDate" type="date" value="' + M.today() + '"></div>' +
      '<div class="field wide"><label>누구와 (담당자·회사)</label><input id="acWho" placeholder="예) 김재석 부문대표 · 베스타스자산운용"></div>' +
      '<div class="field wide"><label>결과</label><input id="acResult" placeholder="예) 미팅 — 이천·안성 매입 조건 전달, 내부 검토 요청"></div>' +
      '<div class="field"><label>다음 액션</label><input id="acNext" placeholder="예) IM·임대차 현황 송부"></div>' +
      '<div class="field"><label>다음 날짜</label><input id="acNextDate" type="date"></div>' +
      '</div><p class="mini">' + esc(it.company || it.name || '') + ' — 기록이 쌓이면 진행 단계가 <b>미접촉 → 접촉 → 미팅 → 제안·검토 → 협상 → 계약·종결</b> 순으로 올라갑니다(결과 문구에서 계산).</p>';
    openModal('활동 기록 — ' + esc(it.company || it.name || ''), body,
      '<button class="btn line" data-close-modal>취소</button><button class="btn primary" data-actsave="' + esc(entId) + '">기록</button>');
  }
  function saveActForm(entId) {
    var p = splitEnt(entId);
    var r = M.addActivity({
      ent: p.ent, entId: p.id, kind: $('#acKind').value, date: $('#acDate').value,
      who: $('#acWho').value.trim(), result: $('#acResult').value.trim(),
      nextAction: $('#acNext').value.trim(), nextDate: $('#acNextDate').value
    });
    if (!r.ok) { toast(r.error); return; }
    closeModal(); toast('활동을 기록했습니다.'); reopenDetail(); render(true);
  }
  function saveAssign(entId) {
    var p = splitEnt(entId);
    var names = $$('[data-asg]').filter(function (i) { return i.checked; }).map(function (i) { return i.getAttribute('data-asg'); });
    var r = M.setAssignees(p.ent, p.id, names);
    if (!r.ok) { toast(r.error); return; }
    toast('담당 배정을 저장했습니다.'); reopenDetail(); render(true);
  }

  /* ── 내보내기 ───────────────────────────────────── */
  var CSV_COLS = {
    shippers: [['company', '회사명'], ['industry', '업종'], ['role', '구분'], ['region', '권역'], ['centers', '사용센터수'], ['temp', '온도'], ['expansion', '확장·부족권역'], ['owner', '담당'], ['updated', '갱신일']],
    tr: [['no', '접수번호'], ['sector', '섹터'], ['company', '고객사'], ['region', '권역'], ['area', '면적'], ['rent', '임대료'], ['price', '예산'], ['timeline', '입주시기'], ['status', '상태'], ['owner', '담당'], ['created', '접수일']],
    props: [['name', '물건명'], ['address', '소재지'], ['region', '권역'], ['sub', '구분'], ['scale', '규모'], ['zone', '용도지역'], ['zone_jigu', '지구·구역'], ['zone_far_legal', '법정용적률'], ['zone_far_applied', '적용용적률'], ['zone_jimok', '지목'], ['zone_pilji_m2', '필지면적'], ['status', '상태'], ['owner', '담당'], ['updated', '갱신일']],
    dev: [['name', '물건명'], ['address', '소재지'], ['zone', '용도지역'], ['use', '주용도'], ['stage', '단계'], ['permit', '허가일'], ['gfa', '연면적'], ['owner', '담당'], ['updated', '갱신일']],
    mpl: [['name', '부지'], ['address', '소재지'], ['region', '권역'], ['size_py', '대지평'], ['zone', '용도지역'], ['status', '상태'], ['owner', '담당'], ['updated', '갱신일']],
    lease: [['name', '물건명'], ['address', '소재지'], ['region', '권역'], ['temp', '온도'], ['avail', '임대가능평'], ['rent', '임대료'], ['status', '상태'], ['updated', '갱신일']]
  };
  function exportCSV(type) {
    var cols = CSV_COLS[type]; if (!cols) return;
    var rows = M.all(type);
    M.download('NBL_' + type + '_' + M.today() + '.csv', M.toCSV(rows, cols));
    toast('CSV로 내보냈습니다(연락처 제외).');
  }

  /* ── 렌더러 ───────────────────────────────────── */
  /* ── 2026-12-31 통합 모듈 마운트 ───────────────────────────────────────
     ① 개략 설계(#review, 관리자 전용) 하단 — 도면 3D 시뮬레이션 (NBL3DSim)
     ② 물류 물건 > 플라이어·렌트롤 (관리자 전용) — 임대현황 플라이어·수익률 (NBLFlyer)
     둘 다 관리자(M.isAdmin()) 전용이며, 화면을 다시 그리거나 탭을 나가면 destroy/해제합니다. */
  var EXT = { rv3d: null, rv3dSig: '', flyerOb: null, flyerInst: null };
  function destroyRv3d() {
    if (EXT.rv3d) { try { EXT.rv3d.destroy(); } catch (e) { /* noop */ } EXT.rv3d = null; }
    EXT.rv3dSig = '';
  }
  /* 개략 설계 선택 부지 · 입력값 변경 → 하단 NBL3DSim 자동 갱신 (2027-01-01) */
  function specSig(s) {
    if (!s) return '';
    if (s.gate) return 'gate|' + s.key + '|' + s.gate;
    return [s.key, s.origin, s.landM2, s.gfaM2, s.floorsAbove, s.floorsBelow, s.fh, s.bcr, s.far, s.temp, s.docks, s.apronD, s.rampLen, s.parkSlots, s.footprintM2,
      (s.compare || []).map(function (c) { return c.key + ':' + c.bcr + '/' + c.far; }).join(',')].join('|');
  }
  function bindMass3d() {
    if (bindMass3d._bound || !window.NBL_MASS || !window.NBL_MASS.onChange) return;
    bindMass3d._bound = true;
    window.NBL_MASS.onChange(function (spec) {
      if (!EXT.rv3d || !EXT.rv3d.setModelFromSpecs) return;
      var sig = specSig(spec);
      if (sig === EXT.rv3dSig) return;
      EXT.rv3dSig = sig;
      try { EXT.rv3d.setModelFromSpecs(spec); } catch (e) { /* noop */ }
    });
  }
  function destroyFlyer() {
    if (EXT.flyerOb) { try { EXT.flyerOb.disconnect(); } catch (e) { /* noop */ } EXT.flyerOb = null; }
    EXT.flyerInst = null;
  }
  /* 플라이어 표(렌트롤·가정·매핑)에 열 이름(data-l)을 붙여 좁은 화면 카드형으로 표시 — 기존 공용 라벨링 재사용.
     스펙 표(.nblf-kv)·민감도표(.nblf-sens)는 폭이 좁아 일반 표 그대로 둡니다. */
  function labelFlyerTables(host) {
    if (!host || !window.__NBL_LABEL_TABLES__) return;
    try {
      window.__NBL_LABEL_TABLES__(host);
      Array.prototype.forEach.call(host.querySelectorAll('table.nblf-kv, table.nblf-sens'), function (t) { t.classList.remove('tbl-lab'); });
    } catch (e) { /* noop */ }
  }
  function mountExtras(cur) {
    var adm = !!(M.isAdmin && M.isAdmin());
    var admFlyer = realAdminOn();   /* 플라이어·렌트롤은 실제 관리자 세션이면 미리보기 중에도 마운트 */
    /* ① 도면 3D 시뮬레이션 — 개략 설계 하단 */
    destroyRv3d();
    if (cur === 'review' && adm) {
      var page = view.querySelector('.nm-page') || view;
      if (page && window.NBL3DSim) {
        var sec = document.createElement('section');
        sec.className = 'nm-card rv3d-sec';
        sec.id = 'rv3dSec';
        sec.innerHTML = '<header><h3><span class="nm-n">◈</span>도면 3D 시뮬레이션 <span class="mini">선택한 부지 스펙(대지·용도지역·건폐율·용적률·층수·층고·도크·램프·주차·지형)으로 추정 3D 자동 생성 · DXF·평면도 이미지를 올리면 도면 모드로 전환(브라우저에서만 처리)</span></h3></header>' +
          '<div id="rv3dSim" class="rv3d-host"></div>';
        page.appendChild(sec);
        bindMass3d();
        var spec0 = (window.NBL_MASS && window.NBL_MASS.spec) ? window.NBL_MASS.spec() : null;
        try {
          EXT.rv3d = window.NBL3DSim.mount('#rv3dSim', spec0 ? { spec: spec0 } : { sample: 'standard' });
          EXT.rv3dSig = specSig(spec0);
        }
        catch (e3) { var h3d = document.getElementById('rv3dSim'); if (h3d) h3d.innerHTML = '<div class="mini" style="padding:16px">3D 모듈을 불러오지 못했습니다.</div>'; }
      }
    }
    /* ② 물류 물건 > 플라이어·렌트롤 — 관리자만 마운트(일반 모드 미리보기·직접 진입은 viewLM 에서 🔐) */
    destroyFlyer();
    var fh = (cur === 'props' && F.tab === 'flyer' && admFlyer) ? document.getElementById('nblFlyerHost') : null;
    if (fh && window.NBLFlyer) {
      try {
        EXT.flyerInst = window.NBLFlyer.mount(fh, { storageKey: 'nbl:flyer:v1' });
        labelFlyerTables(fh);
        if (window.MutationObserver) {
          var ob = new MutationObserver(function () { labelFlyerTables(fh); });
          ob.observe(fh, { childList: true, subtree: true });
          EXT.flyerOb = ob;
        }
      } catch (eF) { fh.innerHTML = '<div class="mini" style="padding:16px">플라이어 모듈을 불러오지 못했습니다.</div>'; }
    }
  }

  var current = 'home';
  function render(keepScroll) {
    REL_IDX = null;   /* 데이터가 바뀐 뒤 다시 그릴 때 관련 링크 후보 인덱스도 새로 만듭니다(2027-01-02) */
    vApplyFilter();
    var h = normHash(location.hash);
    /* 칩으로 바꾼 상태는 해시가 그대로면 유지하고, 탭을 직접 눌러 들어오면 기본값으로 돌립니다. */
    var raw = String(location.hash || '').replace('#', '');
    var hchanged = raw !== render._h;
    if (hchanged) {
      render._h = raw;
      F.vtarget = (raw === 'vestas' || raw === 'target');
      if (raw === 'props') F.tab = 'props';
      else if (raw === 'lm') F.tab = 'lm';
      else if (raw === 'mpl' || raw === 'assets') F.tab = 'mpl';
      if (raw === 'auction') F.aucTab = '';
    }
    /* 주체 검색 — #entity=<검색어> (브리핑·아티클 관련 주체 링크가 여기로 옵니다. 2026-12-29) */
    var entq = '';
    if (raw.indexOf('entity=') === 0) { try { entq = decodeURIComponent(raw.slice(7)); } catch (eEnt) { entq = raw.slice(7); } }
    current = entq ? 'entity' : (NAV.filter(function (t) { return t.id === h; })[0] ? h : 'home');
    vestasGeneralOff();
    kbGeneralOff();
    /* 베스타스 레이어는 지도 기본값 off — 다른 탭으로 나가거나 지도를 새로 열면 다시 끕니다(2026-12-16). */
    if (current !== 'map' || (hchanged && !F.mapOpen)) vestasMapReset();
    renderTabs(current);
    var stp = $('#syncStamp'); if (stp) stp.textContent = '기준 ' + syncStamp();
    var y = window.scrollY;
    if (current === 'home') view.innerHTML = viewHome();
    else if (current === 'market') view.innerHTML = viewMarket();
    else if (current === 'map') view.innerHTML = viewMap();
    else if (current === 'shippers') view.innerHTML = viewShippers();
    else if (current === 'props') { if (['lm', 'lease', 'mpl', 'flyer'].indexOf(F.tab) < 0) F.tab = 'props'; view.innerHTML = viewLM(); }
    else if (current === 'dev') view.innerHTML = viewDev();
    else if (current === 'auction') view.innerHTML = viewAuction();
    else if (current === 'tr') view.innerHTML = viewTR();
    else if (current === 'review') view.innerHTML = admOn() ? ((window.NBL_MASS && window.NBL_MASS.view) ? window.NBL_MASS.view() : viewReview()) : ADMIN_ONLY_HTML;
    else if (current === 'requests') view.innerHTML = admOn() ? viewRequests() : ADMIN_ONLY_HTML;
    else if (current === 'advisors') view.innerHTML = viewAdvisors();
    else if (current === 'entity') view.innerHTML = viewEntity(entq);
    else view.innerHTML = admOn() ? viewOps() : ADMIN_ONLY_HTML;
    wire();
    if (current === 'review' && window.NBL_MASS && window.NBL_MASS.mount) window.NBL_MASS.mount();
    /* 2026-12-31 통합 모듈 — 개략 설계 도면 3D · 물류 물건 플라이어·렌트롤 */
    mountExtras(current);
    /* 자문사 현황으로 이동한 경우(#advisors) 그 딜 행을 화면 가운데로 — 다른 탭으로 가면 표시 해제 */
    if (current !== 'advisors') F.advFocus = '';
    else if (F.advFocus) {
      var afRow = document.getElementById('adv-' + F.advFocus);
      if (afRow) setTimeout(function () { try { afRow.scrollIntoView({ block: 'center' }); } catch (eAf) { } }, 120);
    }
    document.body.classList.toggle('mapmode', current === 'map');
    var kk = $('#nblKMap');
    if (kk) {
      VIEW.svg = null; VIEW.g = null; VIEW.pins = []; VIEW.labels = null;
      KMAP.items = kmapItems(); kmapRenderList(); kmapChipStates();
      kmapInit(kk);
    }
    else {
      var mp = $('#nblMap');
      if (mp) initSVGMap(mp);
      else { VIEW.svg = null; VIEW.g = null; VIEW.pins = []; VIEW.labels = null; }
    }
    if (current === 'map') applyMapFold(false);
    if (current === 'map' && F.mapbox) {
      var bx = F.mapbox; F.mapbox = null;
      setTimeout(function () { if (!bx) return; if (KMAP.ready) kmapRegion(bx); else mapFitBox(bx); }, 160);
    }
    if (current === 'map' && F.pendingCand) {
      var pc = F.pendingCand; F.pendingCand = '';
      setTimeout(function () { mapSelect('vestas', pc, { pan: true }); }, 200);
    }
    if (current === 'map' && F.mapOpen) {
      var mo = F.mapOpen; F.mapOpen = null;
      setTimeout(function () { mapSelect(mo.t, mo.id, { pan: true, level: mo.level || 7 }); }, KMAP.ready ? 260 : 160);
    }
    window.scrollTo(0, keepScroll ? y : 0);
  }

  function wire() {
    bindSearch(render);
    /* 🌐 지도 위치 검색 후보 · 클릭 위치 팝업 · 상세 카드 로드뷰 버튼 (2026-12-20) */
    if (!window.__nblMaps3Click) {
      window.__nblMaps3Click = true;
      document.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-mgeo],[data-mgeox],[data-mpin-rv],[data-mpin-close],[data-mroadview]') : null;
        if (!t) return;
        if (t.hasAttribute('data-mgeo')) { var gi = +t.getAttribute('data-mgeo'); var gp = (MGEO.results || [])[gi]; if (gp) applyMapGeoPoint(gp); return; }
        if (t.hasAttribute('data-mgeox')) { clearMapGeoResults(); return; }
        if (t.hasAttribute('data-mpin-rv')) { if (MGEO.pinData) nblRoadviewOpen({ lat: MGEO.pinData.lat, lng: MGEO.pinData.lng, name: MGEO.pinData.title || MGEO.pinData.addr || '' }); return; }
        if (t.hasAttribute('data-mpin-close')) { clearMapGeoPin(); return; }
        if (t.hasAttribute('data-mroadview')) {
          var pr = String(t.getAttribute('data-mroadview')).split(':');
          var id = pr.slice(1).join(':');
          var it = null; KMAP.items.forEach(function (a) { if (a.t === pr[0] && String(a.x.id) === id) it = a; });
          if (!it) { var itx = findItem(pr[0], id); if (itx) it = { t: pr[0], x: itx }; }
          if (it && hasCoord(it.x)) nblRoadviewOpen({ lat: +it.x.lat, lng: +it.x.lng, name: kmapName(it.x) });
          else toast('좌표가 없어 로드뷰를 열 수 없습니다.');
          return;
        }
      });
    }
    var rq = $('#rvq'); if (rq) rq.addEventListener('input', function () { RVT.q = rq.value; render(true); });
    var rs = $('#rvsort'); if (rs) rs.onchange = function () { RVT.sort = rs.value; render(true); };
    var rt = $('#rvtarget'); if (rt) rt.addEventListener('change', function () { var v = +rt.value || 30000; RVT.target = Math.max(1000, v); render(true); });
    var lq = $('#lq');
    if (lq) lq.addEventListener('input', function () { F.mq = lq.value; F.lpage = 1; render(true); });
    var lreg = $('#lregion'); if (lreg) lreg.onchange = function () { F.lregion = lreg.value; F.lpage = 1; render(true); };
    var lver = $('#lverdict'); if (lver) lver.onchange = function () { F.lverdict = lver.value; F.lpage = 1; render(true); };
    var region = $('#region'); if (region) region.onchange = function () { F.region = region.value; render(true); };
    var ownerSel = $('#owner'); if (ownerSel) ownerSel.onchange = function () { F.owner = ownerSel.value; render(true); };
    var dzoneSel = $('#dzone'); if (dzoneSel) dzoneSel.onchange = function () { F.dzone = dzoneSel.value; render(true); };
    var pzone = $('#pzone'); if (pzone) pzone.onchange = function () { F.pzone = pzone.value; render(true); };
    var sector = $('#sector'); if (sector) sector.onchange = function () { F.sector = sector.value; render(true); };
    var stage = $('#stage'); if (stage) stage.onchange = function () { F.stage = stage.value; render(true); };
    var temp = $('#temp'); if (temp) temp.onchange = function () { F.temp = temp.value; render(true); };
    var mreg = $('#mapRegion');
    if (mreg) mreg.onchange = function () {
      F.mregion = mreg.value;
      var r = MAP_REGIONS.filter(function (x) { return x.v === mreg.value; })[0];
      if (KMAP.ready) { if (!r || !r.box) kmapFit(); else kmapRegion(r.box); return; }
      if (!r || !r.box) mapReset(); else mapFitBox(r.box);
    };
    var mq = $('#mapQ');
    if (mq) {
      mq.value = F.mq || '';
      mq.addEventListener('input', function () {
        F.mq = mq.value; kmapUpdate();
        /* 검색어가 있으면 결과가 모두 보이도록 지도를 맞춥니다(타이핑 중 점프를 줄이려 잠시 기다립니다). */
        clearTimeout(mq._t);
        mq._t = setTimeout(function () {
          if (!F.mq || F.mq.trim().length < 2) return;
          if (KMAP.ready && KMAP.items.length) {
            kmapFit();
            /* 결과가 한 건이면 그 핀을 바로 선택·강조하고 지도를 옮깁니다(주소 검색 1순위 흐름). */
            if (KMAP.items.length === 1) {
              var one = KMAP.items[0];
              kmapPick(one.t, one.x.id, 5);
            }
          }
        }, 550);
        /* 🌐 입력 중에도 카카오 주소·장소(모든 지번·건물명·사업지) 검색 후보를 함께 보여 줍니다 (2026-12-20) */
        clearTimeout(MGEO.timer);
        if (String(mq.value || '').trim().length >= 2) MGEO.timer = setTimeout(function () { runMapGeoSearch(mq.value); }, 280);
        else clearMapGeoResults();
      });
      mq.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        clearTimeout(MGEO.timer); clearTimeout(mq._t);
        if (String(mq.value || '').trim().length >= 2) runMapGeoSearch(mq.value, function (list) {
          if (!KMAP.items.length && (!list || !list.length)) toast('검색 결과가 없습니다. 다른 키워드로 찾아보세요.');
        });
      });
      /* 화면을 다시 그려도 직전 지도 위치 검색 결과를 이어 보여 줍니다 */
      if (MGEO.results && MGEO.results.length && F.mq === MGEO.q) renderMapGeoResults();
    }
    var mine = $('#mineBtn'); if (mine) mine.onclick = function () { F.mine = !F.mine; render(true); };
    var card = $('#cardBtn'); if (card) card.onclick = function () { F.card = !F.card; render(true); };
    var role = $('#role'); if (role) role.onchange = function () { F.role = role.value; render(true); };
    var csv = $('#csvBtn'); if (csv) csv.onclick = function () {
      var t = current === 'shippers' ? 'shippers' : current === 'tr' ? 'tr' : current === 'lm' ? (F.tab === 'lease' ? 'lease' : 'lm') : current === 'dev' ? 'dev' : current === 'mpl' ? 'mpl' : 'props';
      exportCSV(t === 'lm' ? 'props' : t);
    };
    var inp = $('#mailPaste');
    if (inp) {
      $('#pasteBtn').onclick = function () {
        if (!inp.value.trim()) { toast('메일 내용을 붙여넣어 주세요.'); return; }
        M.addInbound(inp.value); toast('검토 대기로 등록했습니다. 확정 전에는 리스트에 들어가지 않습니다.'); render(true);
      };
      $$('[data-confirm]').forEach(function (b) {
        b.onclick = function () { M.confirmInbound(b.getAttribute('data-confirm'), b.getAttribute('data-kind')); toast('확정했습니다.'); render(true); };
      });
      $$('[data-drop]').forEach(function (b) { b.onclick = function () { M.dropInbound(b.getAttribute('data-drop')); render(true); }; });
    }
    var cf = $('#ctFile');
    if (cf) cf.onchange = function () {
      var f = cf.files && cf.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () { importBundle(rd.result); };
      rd.readAsText(f);
    };
    var ib = $('#impBtn');
    if (ib) ib.onclick = function () { importBundle(($('#ctPaste') || {}).value || ''); };
    var ie = $('#impExport');
    if (ie) ie.onclick = function () {
      var b = M.exportContacts();
      if (!b) { toast('내보내기는 관리자만 할 수 있습니다.'); return; }
      M.download('NBL_컨택_비공개_' + M.today() + '.json', JSON.stringify(b, null, 1));
      toast('비공개 묶음으로 내보냈습니다 — 공개 저장소에 올리지 마세요.');
    };
    var advAdd = $('#advAdd');
    if (advAdd) advAdd.onclick = function () {
      var r = M.addAdvisor({
        group: $('#advGroup').value, name: $('#advName').value.trim(), org: $('#advOrg').value.trim(),
        title: $('#advTitle').value.trim(), email: $('#advEmail').value.trim(), phone: $('#advPhone').value.trim(), source: '직접 등록'
      });
      if (!r.ok) { toast(r.error); return; }
      toast('담당자를 추가했습니다.'); render(true);
    };
    var advFile = $('#advFile');
    if (advFile) advFile.onchange = function () {
      var f = advFile.files && advFile.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var b; try { b = JSON.parse(rd.result); } catch (e) { toast('JSON 형식이 아닙니다.'); return; }
        var r = M.importAdvisors(b);
        if (!r.ok) { toast(r.error); return; }
        toast('주소록 ' + n(r.total) + '명 — 신규 ' + r.added + ' · 갱신 ' + r.updated); render(true);
      };
      rd.readAsText(f);
    };
    var addM = $('#addMemberBtn');
    if (addM) addM.onclick = function () {
      var r = M.addMember($('#nmEmail').value, $('#nmName').value, '이사');
      if (!r.ok) { toast(r.error); return; }
      navigator.clipboard && navigator.clipboard.writeText(M.inviteLink($('#nmEmail').value)).catch(function () {});
      toast('등록했습니다. 초대 링크를 클립보드에 복사했습니다(메일 발송 안 함).');
      render(true);
    };
    $$('[data-copy]').forEach(function (b) {
      b.onclick = function () {
        var link = M.inviteLink(b.getAttribute('data-copy'));
        if (navigator.clipboard) navigator.clipboard.writeText(link).catch(function () {});
        toast('초대 링크: ' + link);
      };
    });
    $$('[data-psave]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-psave');
        var inp2 = document.querySelector('.p-name[data-pid="' + id + '"]');
        var ps = M.partners().map(function (p) { return p.id === id ? { id: p.id, name: inp2.value.trim() || p.name, kind: p.kind, email: p.email, memo: p.memo } : p; });
        M.setPartners(ps); M.log('partner', id, inp2.value, '요청 대상 이름 변경'); toast('저장했습니다.'); render(true);
      };
    });
    $$('[data-csv]').forEach(function (b) { b.onclick = function () { exportCSV(b.getAttribute('data-csv')); }; });
  }

  /* 전역 클릭 위임 */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-open],[data-new],[data-trtab],[data-lmtab],[data-auctab],[data-vtf],[data-grpview],[data-freset],[data-layer],[data-mplgroup],[data-mz],[data-close-drawer],[data-close-modal],[data-touch],[data-makereq],[data-save],[data-savereq],[data-reply],[data-savereply],[data-mtype],[data-mact],[data-mrow],[data-mmore],[data-kclose],[data-kopen],[data-kcopy],[data-3dopen],[data-mside],[data-mlayerall],[data-vrow],[data-vmode],[data-vgo],[data-vsum],[data-vprev],[data-vnext],[data-mlayer],[data-vunfold],[data-solo],[data-mlayersolo],[data-lmode],[data-lcond],[data-ltrack],[data-lsort],[data-lpage],[data-lopen],[data-rentx],[data-mrent],[data-mkrow],[data-mkmap],[data-mkmonth],[data-mktheme],[data-rv],[data-hmkt],[data-gomap],[data-goship],[data-goshipclear],[data-scgo],[data-rvkind],[data-rvonly],[data-rvtarget],[data-dctgt],[data-dcreset],[data-trmatch],[data-trpick],[data-trpickall],[data-mapfold],[data-ctadd],[data-ctedit],[data-ctdel],[data-ctorsave],[data-actadd],[data-actsave],[data-asgsave],[data-ctsave],[data-ctcancel],[data-actinline],[data-expsave],[data-memosave],[data-shipdetail],[data-ctinline],[data-go],[data-rqreview],[data-advsave],[data-vstage],[data-art],[data-artmore],[data-artlist],[data-brf],[data-brfarch],[data-relgo],[data-relmap],[data-advgo],[data-entback],[data-drexp],[data-mexp],[data-drview],[data-drback],[data-massgo],[data-deck]')
    if (!t) return;
    /* 2027-01-01 — 운영·관리 도구는 일반 모드 화면에 아예 그리지 않지만, 남은 경로로 눌려도 동작하지 않게 한 번 더 막습니다. */
    if (!admOn() && (t.hasAttribute('data-new') || t.hasAttribute('data-touch') || t.hasAttribute('data-makereq') || t.hasAttribute('data-reply') || t.hasAttribute('data-savereq') || t.hasAttribute('data-savereply') || t.hasAttribute('data-rqreview') || t.hasAttribute('data-trmatch') || t.hasAttribute('data-trpick') || t.hasAttribute('data-trpickall') || t.hasAttribute('data-ctadd') || t.hasAttribute('data-ctedit') || t.hasAttribute('data-ctdel') || t.hasAttribute('data-ctorsave') || t.hasAttribute('data-ctsave') || t.hasAttribute('data-ctcancel') || t.hasAttribute('data-actadd') || t.hasAttribute('data-actsave') || t.hasAttribute('data-actinline') || t.hasAttribute('data-asgsave') || t.hasAttribute('data-memosave') || t.hasAttribute('data-expsave') || t.hasAttribute('data-csv') || t.hasAttribute('data-copy') || t.hasAttribute('data-advsave'))) { toast('관리자 전용 기능입니다.'); return; }
    /* 관련 물건 · 매도자 · 매수자 칩 (2026-12-29) — 현재 모달을 닫고 NBL 안에서 이동합니다. */
    if (t.hasAttribute('data-relgo')) {
      var rv = String(t.getAttribute('data-relgo') || '');
      var rk = rv.slice(0, rv.indexOf(':'));
      var rest = rv.slice(rk.length + 1);
      if (rk === 'p') { var p2 = rest.split(':'); closeModal(); openDrawer(p2[0], p2.slice(1).join(':')); return; }
      if (rk === 'a') { closeModal(); F.advFocus = rest; if ((location.hash || '') === '#advisors') render(true); else location.hash = '#advisors'; return; }
      if (rk === 's') { closeModal(); F.editCt = ''; openShipperDetail(rest); return; }
      if (rk === 'e') { goEntity(rest); return; }
      return;
    }
    if (t.hasAttribute('data-relmap')) {
      var rm = String(t.getAttribute('data-relmap') || '');
      var rm2 = rm.split(':');
      closeModal(); mapOpen(rm2[0], rm2.slice(1).join(':')); return;
    }
    if (t.hasAttribute('data-advgo')) {
      closeModal(); F.advFocus = t.getAttribute('data-advgo');
      if ((location.hash || '') === '#advisors') render(true); else location.hash = '#advisors'; return;
    }
    if (t.hasAttribute('data-entback')) {
      if (window.history && window.history.length > 1) window.history.back(); else location.hash = '#home'; return;
    }
    if (t.hasAttribute('data-go')) { location.hash = t.getAttribute('data-go'); return; }
    if (t.hasAttribute('data-shipdetail')) { F.editCt = ''; openShipperDetail(t.getAttribute('data-shipdetail')); return; }
    if (t.hasAttribute('data-ctsave')) { inlineContact(t); return; }
    if (t.hasAttribute('data-ctcancel')) { F.editCt = ''; reopenDetail(); return; }
    if (t.hasAttribute('data-actinline')) { inlineActivity(t); return; }
    if (t.hasAttribute('data-expsave')) { inlinePatch(t, 'exp-in', 'expansion'); return; }
    if (t.hasAttribute('data-memosave')) { inlinePatch(t, 'memo-in', (F.detail && F.detail.type === 'shippers') ? 'memo' : 'notes'); return; }
    if (t.hasAttribute('data-ctadd')) { openContactForm(t.getAttribute('data-ctadd'), ''); return; }
    if (t.hasAttribute('data-ctedit')) { F.editCt = t.getAttribute('data-ctedit'); reopenDetail(); return; }
    if (t.hasAttribute('data-ctdel')) {
      var _dc = ctById(t.getAttribute('data-ctdel'));
      if (!_dc) return;
      if (!confirm('이 컨택(' + (_dc.name || '') + ')을 삭제할까요? 목록·집계에서는 빠지고 이력은 남습니다.')) return;
      var _r = M.deleteContact(_dc.id);
      toast(_r.ok ? '삭제했습니다. 이력은 남습니다.' : _r.error); reopenDetail(); render(true); return;
    }
    if (t.hasAttribute('data-ctorsave')) { saveContactForm(t.getAttribute('data-ctorsave'), t.getAttribute('data-cid')); return; }
    if (t.hasAttribute('data-actadd')) { openActForm(t.getAttribute('data-actadd')); return; }
    if (t.hasAttribute('data-actsave')) { saveActForm(t.getAttribute('data-actsave')); return; }
    if (t.hasAttribute('data-asgsave')) { saveAssign(t.getAttribute('data-asgsave')); return; }
    if (t.hasAttribute('data-mapfold')) { setMapFold(!mapFolded()); return; }
    if (t.hasAttribute('data-goship')) { shipOpen(t.getAttribute('data-goship')); return; }
    if (t.hasAttribute('data-goshipclear')) { shipClear(); return; }
    if (t.hasAttribute('data-scgo')) {
      var sid = t.getAttribute('data-scgo');
      var sSite = findItem('sites', sid);
      if (!sSite) return;
      if (!hasCoord(sSite)) { F.nocoord = 'sites:' + sid; toast('좌표 미확인 — 이 센터는 지도로 이동하지 않습니다.'); return; }
      if (F.ship) { var shr0 = M.all('shippers').filter(function (x) { return String(x.id) === String(F.ship.id); })[0]; var pn0 = $('#mapDetail'); if (shr0 && pn0) pn0.innerHTML = shipperHTML(shr0, sid); }
      if (KMAP.ready && KMAP.map) { try { KMAP.map.setLevel(7); KMAP.map.setCenter(new kakao.maps.LatLng(+sSite.lat, +sSite.lng)); } catch (e3) {} }
      return;
    }
    if (t.hasAttribute('data-rvkind')) { RVT.kind = t.getAttribute('data-rvkind'); render(true); return; }
    if (t.hasAttribute('data-rvonly')) { RVT.only = !RVT.only; render(true); return; }
    if (t.hasAttribute('data-rvtarget')) { RVT.target = +t.getAttribute('data-rvtarget') || 30000; render(true); return; }
    if (t.hasAttribute('data-dctgt')) { F.dcTgt[t.getAttribute('data-dckey')] = +t.getAttribute('data-dctgt'); refreshCaseArea(); return; }
    if (t.hasAttribute('data-dcreset')) { delete F.dcLand[t.getAttribute('data-dcreset')]; refreshCaseArea(); return; }
    if (t.hasAttribute('data-gomap')) { var gp = String(t.getAttribute('data-gomap')).split(':'); mapOpen(gp[0], gp.slice(1).join(':')); return; }
    if (t.hasAttribute('data-trmatch')) { openTrMatch(t.getAttribute('data-trmatch')); return; }
    if (t.hasAttribute('data-trpick')) {
      var pk = t.getAttribute('data-trpick'), tk = t.getAttribute('data-trkey') || '';
      var arr = F.trPick[tk] = F.trPick[tk] || [];
      var ix = arr.indexOf(pk);
      if (ix >= 0) arr.splice(ix, 1); else arr.push(pk);
      t.classList.toggle('on', ix < 0);
      return;
    }
    if (t.hasAttribute('data-trpickall')) {
      var kk2 = t.getAttribute('data-trpickall');
      F.trPick[kk2] = trMatches(findItem('tr', kk2) || findItem('buys', kk2)).slice(0, 5).map(function (r) { return r.c.key; });
      render(true);
      return;
    }
    if (t.hasAttribute('data-vstage')) {
      F.vstage = Math.max(0, Math.min(2, +t.getAttribute('data-vstage') || 0));
      vApplyFilter();
      if (VSEL && VBY[VSEL]) vSetSel(VBY[VSEL]); else { VSEL = ''; VEX = null; }
      $$('[data-vstage]').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-vstage') === F.vstage); });
      var vt0 = $('.vsec-vestas'); if (vt0) vt0.innerHTML = vTableHTML();
      var lb0 = $('[data-vmode="vestas"]'); if (lb0) lb0.innerHTML = '임차 후보' + (VITEMS.length ? ' ' + VITEMS.length : '');
      kmapUpdate();
      toast(F.vstage === 0 ? '핵심 권역(' + VDEMAND.join('·') + ') ' + n(VITEMS.length) + '건만 봅니다.'
        : (F.vstage === 1 ? '1차 확장(안성·이천)까지 — 후보 ' + n(VITEMS.length) + '건'
          : '2차 확장(평택·안산·광주)까지 — 후보 ' + n(VITEMS.length) + '건'));
      return;
    }
    if (t.hasAttribute('data-art')) { openArticle(+t.getAttribute('data-art')); return; }
    if (t.hasAttribute('data-artmore')) { F.artShown = artShownCount(artSorted().length) + ART_STEP; render(true); return; }
    if (t.hasAttribute('data-brf')) { openBriefing(+t.getAttribute('data-brf')); return; }
    if (t.hasAttribute('data-brfarch')) { F.brfarch = !F.brfarch; render(true); return; }
    if (t.hasAttribute('data-artlist')) {
      closeModal();
      if (!F.brfarch) { F.brfarch = true; render(true); }
      var al1 = document.getElementById('artPanel') || document.getElementById('artList');
      if (al1 && al1.scrollIntoView) { try { al1.scrollIntoView({ block: 'start' }); } catch (e1) {} }
      return;
    }
    if (t.hasAttribute('data-mktheme')) {
      var thk = t.getAttribute('data-mktheme');
      F.mktheme = (thk && F.mktheme === thk) ? '' : thk;
      F.artShown = ART_INIT;
      render(true); return;
    }
    if (t.hasAttribute('data-solo')) { var sok = t.getAttribute('data-solo'); if (sok === 'vestas' && !vestasAllowed()) return; soloLayer(sok); return; }
    if (t.hasAttribute('data-mlayersolo')) { soloLayer(t.getAttribute('data-mlayersolo')); return; }
    if (t.hasAttribute('data-lmode')) { F.lmode = !F.lmode; F.lpage = 1; render(); return; }
    if (t.hasAttribute('data-lcond')) { F.lcond = !F.lcond; render(true); return; }
    if (t.hasAttribute('data-ltrack')) { F.ltrack = t.getAttribute('data-ltrack'); F.lpage = 1; render(true); return; }
    if (t.hasAttribute('data-lsort')) {
      var lk = t.getAttribute('data-lsort');
      if (F.lsort === lk) F.ldir = -F.ldir; else { F.lsort = lk; F.ldir = 1; }
      render(true); return;
    }
    if (t.hasAttribute('data-lpage')) { F.lpage = Math.max(1, +t.getAttribute('data-lpage')); render(true); return; }
    if (t.hasAttribute('data-lopen')) { mapOpen('vestas', t.getAttribute('data-lopen')); return; }
    if (t.hasAttribute('data-mrent')) { F.mkregion = t.getAttribute('data-mrent'); F.lmode = false; location.hash = '#market'; return; }
    if (t.hasAttribute('data-mkrow')) { F.mkregion = (F.mkregion === t.getAttribute('data-mkrow')) ? '' : t.getAttribute('data-mkrow'); render(true); return; }
    if (t.hasAttribute('data-mkmap')) {
      var mrn = F.mkregion;
      var rr = (MK.regions || []).filter(function (x) { return x.name === mrn; })[0];
      F.mapbox = rr ? rr.box : null; F.lmode = false; location.hash = '#map'; return;
    }
    if (t.hasAttribute('data-mkmonth')) { F.mkmonth = t.getAttribute('data-mkmonth'); F.artShown = ART_INIT; render(true); return; }
    if (t.hasAttribute('data-hmkt')) {
      F.hmkopen = !F.hmkopen;
      var hb = $('#hmkBody');
      if (hb) hb.classList.toggle('hide', !F.hmkopen);
      t.textContent = F.hmkopen ? '접기' : '펼치기';
      return;
    }
    if (t.hasAttribute('data-rv')) {
      var rk = String(t.getAttribute('data-rv')).split(':');
      F.rv = rk.join(':');
      mapOpen(rk[0], rk.slice(1).join(':'));
      return;
    }
    if (t.hasAttribute('data-vrow')) {
      vOpen(t.getAttribute('data-vrow'), {});
      var sd2 = $('#mapSide'); if (sd2 && window.innerWidth > 1080) sd2.classList.add('vfold');
      try { KMAP.map && KMAP.map.relayout(); } catch (e4) {}
      return;
    }
    if (t.hasAttribute('data-vunfold')) {
      var sd3 = $('#mapSide'); if (sd3) { sd3.classList.remove('vfold'); sd3.classList.add('vmode'); }
      try { KMAP.map && KMAP.map.relayout(); } catch (e5) {}
      return;
    }
    if (t.hasAttribute('data-vmode')) {
      var vmk = t.getAttribute('data-vmode');
      F.vmode = (vmk === 'vestas' && vestasAllowed()) ? 'vestas' : '';
      var sd0 = $('#mapSide');
      if (sd0) sd0.classList.toggle('vmode', F.vmode === 'vestas');
      var mv0 = $('.mapview'); if (mv0) { mv0.classList.toggle('vlist', F.vmode === 'vestas'); mv0.classList.toggle('vctx', vestasUiOn()); }
      var vs0 = $('#vSum'); if (vs0) vs0.innerHTML = vSumHTML();
      $$('[data-vmode]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-vmode') === (F.vmode === 'vestas' ? 'vestas' : 'all')); });
      try { KMAP.map && KMAP.map.relayout(); } catch (e2) {}
      return;
    }
    if (t.hasAttribute('data-vprev')) { vStep(-1); return; }
    if (t.hasAttribute('data-vnext')) { vStep(1); return; }
    if (t.hasAttribute('data-vsum')) {
      var su = $('#vSum'); if (su) su.classList.toggle('fold');
      var bx = su && su.querySelector('[data-vsum]'); if (bx) bx.textContent = su.classList.contains('fold') ? '+' : '–';
      return;
    }
    if (t.hasAttribute('data-vgo')) {
      var go = t.getAttribute('data-vgo');
      if (go === 'area') { vGoArea(); return; }
      if (go === 'zone') {
        F.zlayer = !F.zlayer;
        t.classList.toggle('on', F.zlayer);
        kmapRenderMarkers();
        if (VIEW.svg) mapPaintPins(true);
        return;
      }
      if (!vestasAllowed()) return;
      F.vmode = 'vestas';
      var sd1 = $('#mapSide'); if (sd1) { sd1.classList.add('vmode'); sd1.classList.add('open'); }
      var mv1 = $('.mapview'); if (mv1) mv1.classList.add('vlist');
      $$('[data-vmode]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-vmode') === 'vestas'); });
      try { KMAP.map && KMAP.map.relayout(); } catch (e3) {}
      return;
    }
    if (t.hasAttribute('data-mlayer')) {
      var ml = t.getAttribute('data-mlayer');
      if (ml === 'vestas' && !vestasAllowed()) return;
      if (ml === 'kb' && !kbAllowed()) return;
      if (ml === 'sites') { var on = !(MAP_LAYERS.dev || MAP_LAYERS.mpl); MAP_LAYERS.dev = on; MAP_LAYERS.mpl = on; }
      else MAP_LAYERS[ml] = !MAP_LAYERS[ml];
      if (!MAP_LAYERS.vestas) { VSEL = ''; VEX = null; }
      kmapUpdate();
      return;
    }
    if (t.hasAttribute('data-mlayerall')) {
      var KLall = kLayers();
      var every = KLall.every(function (L) { return MAP_LAYERS[L.k]; });
      KLall.forEach(function (L) { MAP_LAYERS[L.k] = !every; });
      if (!MAP_LAYERS.vestas) { VSEL = ''; VEX = null; }
      kmapUpdate(); return;
    }
    if (t.hasAttribute('data-mtype')) { kmapSetType(t.getAttribute('data-mtype'), true); return; }
    if (t.hasAttribute('data-mact')) {
      var ma = t.getAttribute('data-mact');
      if (ma === 'fit') { kmapFit(); var rs = $('#mapRegion'); if (rs) { rs.value = ''; F.mregion = ''; } }
      else if (ma === 'seoul') { if (KMAP.ready && KMAP.map) { KMAP.map.setCenter(new kakao.maps.LatLng(KSEOUL.lat, KSEOUL.lng)); KMAP.map.setLevel(8); } }
      else if (ma === 'zin') { if (KMAP.ready) KMAP.map.setLevel(Math.max(1, KMAP.map.getLevel() - 1)); }
      else if (ma === 'zout') { if (KMAP.ready) KMAP.map.setLevel(Math.min(14, KMAP.map.getLevel() + 1)); }
      else if (ma === 'cluster') kmapSetCluster(!KMAP.cluster);
      else if (ma === 'roadview') toggleMapRoadview();
      else if (ma === '3d') {
        if (!window.NBL_3D) { toast('3D 지도 모듈을 불러오지 못했습니다 — 새로 고침해 주세요.'); return; }
        var items3 = (KMAP.items || []).map(function (it) {
          return {
            id: it.t + ':' + it.x.id, name: kmapName(it.x), lat: it.x.lat, lng: it.x.lng, color: it.c || kmapStatusColor(it.x.status || it.x.sub || ''),
            sub: [it.x.region, it.x.address || it.x.scale || it.x.area].filter(Boolean).join(' · '),
            spec: window.NBL_3DSPEC ? window.NBL_3DSPEC.fromAsset(it.x, it.t) : null
          };
        });
        window.NBL_3D.open(items3, function (key) { var pr = String(key).split(':'); kmapSelect(pr[0], pr.slice(1).join(':'), { pan: true }); });
      }
      return;
    }
    if (t.hasAttribute('data-mrow')) { var mr = t.getAttribute('data-mrow').split(':'); kmapSelect(mr[0], mr.slice(1).join(':'), { pan: true }); return; }
    if (t.hasAttribute('data-mmore')) { KMAP.limit = KMAP.items.length; kmapRenderList(); return; }
    if (t.hasAttribute('data-kclose')) { mapClose(); return; }
    if (t.hasAttribute('data-kopen')) { var ko = t.getAttribute('data-kopen').split(':'); openDrawer(ko[0], ko.slice(1).join(':')); return; }
    if (t.hasAttribute('data-3dopen')) {
      if (!window.NBL_3D) { toast('3D 모듈을 불러오지 못했습니다 — 새로 고침해 주세요.'); return; }
      var k3 = t.getAttribute('data-3dopen'); var p3 = k3.split(':'); var t3 = p3[0], id3 = p3.slice(1).join(':');
      var one3 = findItem(t3, id3);
      if (!one3 || !hasCoord(one3)) { toast('좌표 미확인 — 3D로 열지 않습니다.'); return; }
      var fromMap = !!t.closest('#mapDetail');
      var it3 = { id: k3, name: kmapName(one3), lat: one3.lat, lng: one3.lng, color: kmapStatusColor(one3.status || one3.sub || ''), sub: [one3.region, one3.address || one3.scale || one3.area].filter(Boolean).join(' · '),
        spec: window.NBL_3DSPEC ? window.NBL_3DSPEC.fromAsset(one3, t3) : null };
      window.NBL_3D.open([it3], function (key) {
        var q = String(key).split(':');
        if (fromMap) kmapSelect(q[0], q.slice(1).join(':'), { pan: true });
        else openDrawer(q[0], q.slice(1).join(':'));
      }, { focus: k3 });
      return;
    }
    if (t.hasAttribute('data-kcopy')) {
      var ad = t.getAttribute('data-kcopy');
      if (navigator.clipboard) navigator.clipboard.writeText(ad).catch(function () {});
      toast('주소를 복사했습니다.'); return;
    }
    if (t.hasAttribute('data-mside')) {
      var sd = $('#mapSide'); if (sd) sd.classList.toggle('open');
      var bd = $('#mapBackdrop'); if (bd) bd.classList.toggle('on', sd && sd.classList.contains('open'));
      return;
    }
    if (t.hasAttribute('data-mz')) {
      var mz = t.getAttribute('data-mz');
      if (mz === 'in') mapZoomCenter(1.6);
      else if (mz === 'out') mapZoomCenter(1 / 1.6);
      else mapReset();
      return;
    }
    if (t.hasAttribute('data-open') && String(t.getAttribute('data-open')).indexOf('shippers:') === 0) { F.editCt = ''; openShipperDetail(String(t.getAttribute('data-open')).split(':')[1]); return; }
    if (t.hasAttribute('data-open')) { var p = t.getAttribute('data-open').split(':'); openDrawer(p[0], p.slice(1).join(':')); return; }
    if (t.hasAttribute('data-new')) {
      var ty = t.getAttribute('data-new');
      if (ty === 'request') { openMakeReq(''); return; }
      openNew(ty); return;
    }
    if (t.hasAttribute('data-trtab')) { F.tab = t.getAttribute('data-trtab'); F.sector = ''; render(true); return; }
    if (t.hasAttribute('data-lmtab')) { F.tab = t.getAttribute('data-lmtab'); F.region = ''; F.owner = ''; F.temp = ''; F.mplg = ''; render(true); return; }
    if (t.hasAttribute('data-auctab')) { var at = t.getAttribute('data-auctab'); F.aucTab = (at && F.aucTab !== at) ? at : ''; render(true); return; }
    if (t.hasAttribute('data-vtf')) { F.vtarget = vestasAllowed() && t.getAttribute('data-vtf') === '1'; F.stage = ''; F.region = ''; render(true); return; }
    if (t.hasAttribute('data-grpview')) { F.grpView = t.getAttribute('data-grpview') || ''; render(true); return; }
    if (t.hasAttribute('data-freset')) { F.region = ''; F.owner = ''; render(true); return; }
    if (t.hasAttribute('data-layer')) {
      var k = t.getAttribute('data-layer'); if ((k === 'kb' && !kbAllowed()) || (k === 'vestas' && !vestasAllowed())) return; MAP_LAYERS[k] = !MAP_LAYERS[k];
      if (k === 'vestas' && !MAP_LAYERS.vestas) { VSEL = ''; VEX = null; }
      if (current === 'map') { kmapUpdate(); } else { render(true); }
      return;
    }
    if (t.hasAttribute('data-mplgroup')) { F.mplg = F.mplg === t.getAttribute('data-mplgroup') ? '' : t.getAttribute('data-mplgroup'); render(true); return; }
    if (t.hasAttribute('data-close-drawer')) { closeDrawer(); return; }
    if (t.hasAttribute('data-close-modal')) { closeModal(); return; }
    if (t.hasAttribute('data-drexp')) { toggleDrawerExpand(); return; }
    if (t.hasAttribute('data-mexp')) { var mpx = $('#mapDetail'); if (mpx) { mpx.classList.toggle('expanded'); var mbx = t.querySelector('.mp-exp-i'); if (mbx) mbx.textContent = mpx.classList.contains('expanded') ? '⤡' : '⤢'; t.title = mpx.classList.contains('expanded') ? '우측 패널로 되돌리기' : '전체 화면으로 넓히기'; t.setAttribute('aria-label', t.title); } return; }
    if (t.hasAttribute('data-drview')) { openDetailView(t.getAttribute('data-drview')); return; }
    if (t.hasAttribute('data-drback')) { reopenDetail(); return; }
    if (t.hasAttribute('data-massgo')) { goMass(t.getAttribute('data-massgo')); return; }
    if (t.hasAttribute('data-deck')) { openDeck(t.getAttribute('data-deck')); return; }
    if (t.hasAttribute('data-touch')) {
      var q = t.getAttribute('data-touch').split(':');
      M.touch(q[0], q.slice(1).join(':'), (F.detailLabel || ''), '확인 표시');
      toast('확인으로 기록했습니다.'); openDrawer(q[0], q.slice(1).join(':')); return;
    }
    if (t.hasAttribute('data-makereq')) { openMakeReq(t.getAttribute('data-makereq')); return; }
    if (t.hasAttribute('data-rqreview')) { openRequestReview(t.getAttribute('data-rqreview')); return; }
    if (t.hasAttribute('data-advsave')) {
      var row = t.closest('tr'); var patch = {};
      $$('.adv-f', row).forEach(function (i) {
        var f = i.getAttribute('data-f');
        if (f === 'title') { var v = i.value.split('/').map(function (x) { return x.trim(); }).filter(Boolean); patch.dept = v[0] || ''; patch.title = v.slice(1).join(' / ') || v[0] || ''; }
        else patch[f] = i.value.trim();
      });
      var ar = M.updateAdvisor(t.getAttribute('data-advsave'), patch);
      toast(ar.ok ? '저장했습니다. 요청·회신 목록에 바로 반영됩니다.' : ar.error); render(true); return;
    }
    if (t.hasAttribute('data-save')) { saveNew(t.getAttribute('data-save')); return; }
    if (t.hasAttribute('data-savereq')) {
      var trId = t.getAttribute('data-savereq');
      var pk = t.getAttribute('data-picks');
      var partners = pk ? pk.split(',').filter(Boolean) : $$('#modalBody input[name=rqP]:checked').map(function (i) { return i.value; });
      var r = M.createRequest({ trId: trId, title: $('#rqTitle').value, body: $('#rqBody').value, partners: partners, due: $('#rqDue').value });
      closeModal();
      if (!r.ok) { toast(r.error); return; }
      toast('요청서 초안을 저장했습니다(발송 안 함).'); render(); return;
    }
    if (t.hasAttribute('data-reply')) { openReply(t.getAttribute('data-reply')); return; }
    if (t.hasAttribute('data-savereply')) {
      var rid = t.getAttribute('data-savereply');
      M.addReply(rid, { date: $('#rpDate').value, partner: $('#rpPartner').value, summary: $('#rpSummary').value, terms: $('#rpTerms').value });
      closeModal(); closeDrawer(); toast('회신을 기록했습니다.'); render(); return;
    }
  });

  document.addEventListener('mousemove', function (e) {
    var c = e.target.closest('circle[data-open],circle[data-map]');
    var tip = $('#mtip');
    if (VIEW.ptrs && Object.keys(VIEW.ptrs).length) { tip.classList.add('hide'); return; }
    if (!c) { tip.classList.add('hide'); return; }
    tip.classList.remove('hide');
    tip.style.left = (e.clientX + 14) + 'px';
    tip.style.top = (e.clientY + 14) + 'px';
    var type = c.getAttribute('data-map');
    var name = c.getAttribute('data-name') || '';
    var region = c.getAttribute('data-region') || '';
    tip.innerHTML = '<b>' + esc(name) + '</b><br><span style="opacity:.8">' + esc(region) + ' · ' + typeLabel(type.split(':')[0]) + '</span>';
  });
  document.addEventListener('click', function (e) {
    var c = e.target.closest ? e.target.closest('circle[data-map]') : null;
    if (!c) return;
    /* 지도를 끌어서 이동한 직후의 클릭은 상세 열기로 보지 않습니다. */
    if (VIEW.suppress) { VIEW.suppress = false; return; }
    var v2 = c.getAttribute('data-map').split(':');
    openDrawer(v2[0], v2.slice(1).join(':'));
  });

  var mapResizeT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(mapResizeT);
    mapResizeT = setTimeout(function () {
      if (VIEW.g) { mapPaint(); mapPaintPins(true); }
      if ($('#nblKMap')) kmapSize();
    }, 120);
  });
  document.addEventListener('click', function (e) {
    var m = document.getElementById('modal');
    if (m && m.classList.contains('open') && e.target === m) closeModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var mo0 = $('#modal'); if (mo0 && mo0.classList.contains('open')) { closeModal(); return; }
    var dr0 = $('#drawer');
    if (dr0 && dr0.classList.contains('open')) {
      if (dr0.classList.contains('expanded')) { toggleDrawerExpand(); return; }
      closeDrawer(); return;
    }
    var mpx0 = $('#mapDetail');
    if (mpx0 && mpx0.classList.contains('on') && mpx0.classList.contains('expanded')) { mpx0.classList.remove('expanded'); var ei0 = mpx0.querySelector('.mp-exp-i'); if (ei0) ei0.textContent = '⤢'; return; }
    var sn0 = $('#syncNot'); if (sn0) sn0.classList.add('hide');
    if (KMAP.selected) kmapCloseDetail();
  });

  $('#logoutBtn').onclick = function () { M.logout(); location.replace('index.html'); };
  var reloadBtn0 = $('#reloadBtn'); if (reloadBtn0) reloadBtn0.onclick = doReload;
  document.addEventListener('change', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-dcland]') : null;
    if (!el) return;
    var k = el.getAttribute('data-dcland');
    var v = parseFloat(String(el.value).replace(/,/g, ''));
    if (isFinite(v)) F.dcLand[k] = v; else delete F.dcLand[k];
    refreshCaseArea();
  });
  /* 개략설계 매스 입력 — 용도지역·건폐·용적·지하층수. 사내 표준 개략 가설계와 같은 방식으로
     후보별로 값을 기억하고, 바꾸면 매스·사업수지가 같은 기준으로 다시 계산됩니다. */
  document.addEventListener('change', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-msbcr],[data-msfar],[data-msbase],[data-mszone]') : null;
    if (!el) return;
    var key = el.getAttribute('data-msbcr') || el.getAttribute('data-msfar') || el.getAttribute('data-msbase') || el.getAttribute('data-mszone');
    if (!key) return;
    F.msOv[key] = F.msOv[key] || {};
    var o = F.msOv[key];
    if (el.hasAttribute('data-mszone')) {
      var zk = String(el.value || '');
      if (zk) o.zone = zk; else delete o.zone;
      delete o.bcr; delete o.far;          /* 프리셋을 고르면 그 지역 법정 상한을 씁니다 */
    }
    if (el.hasAttribute('data-msbcr')) { var b = parseFloat(String(el.value).replace(/,/g, '')); if (isFinite(b) && b > 0) o.bcr = b; else delete o.bcr; }
    if (el.hasAttribute('data-msfar')) { var f0 = parseFloat(String(el.value).replace(/,/g, '')); if (isFinite(f0) && f0 > 0) o.far = f0; else delete o.far; }
    if (el.hasAttribute('data-msbase')) { var d0 = parseFloat(String(el.value)); if (isFinite(d0) && d0 >= 0) o.basement = Math.round(d0); else delete o.basement; }
    if (!Object.keys(o).length) delete F.msOv[key];
    refreshCaseArea();
  });

  /* ── 새로 고침 — 데이터 파일을 캐시 무시하고 다시 받아 화면만 다시 그립니다 ── */
  var DATA_FILES = ['data/nbl_data.js', 'data/nbl_vestas.js', 'data/nbl_articles.js', 'data/nbl_briefings.js', 'data/nbl_market.js', 'data/nbl_rtms_deals.js', 'data/nbl_review.js', 'data/nbl_advisors.js'];
  var RELOAD = { busy: false };
  function syncStamp() {
    var a = (ARTS && ARTS.meta && ARTS.meta.updated_at) || '';
    var d = (D && D.meta && D.meta.as_of) || '';
    return [d ? '데이터 ' + d : '', a ? '아티클 ' + a : ''].filter(Boolean).join(' · ') || '미확인';
  }
  function loadScript(url, timeoutMs) {
    /* 한 파일이 응답 없이 멈춰도 새로 고침 버튼이 영원히 잠기지 않도록 시간 제한을 둡니다(2026-12-17). */
    return new Promise(function (resolve, reject) {
      var done = false, sc = document.createElement('script');
      var tm = setTimeout(function () { if (!done) { done = true; reject(new Error('시간 초과 — ' + url)); } }, timeoutMs || 30000);
      sc.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + '_=' + Date.now();
      sc.async = false;
      sc.onload = function () { if (done) return; done = true; clearTimeout(tm); resolve(); };
      sc.onerror = function () { if (done) return; done = true; clearTimeout(tm); reject(new Error(url)); };
      document.head.appendChild(sc);
    });
  }
  function dataCounts() {
    return { vestas: VITEMS.length, articles: (ARTS.items || []).length, props: M.all('props').length,
      dev: M.all('dev').length, mpl: M.all('mpl').length, shippers: M.all('shippers').length,
      tr: M.all('tr').length + M.all('buys').length, advisors: ((ADV || {}).deals || []).length };
  }
  function refreshSources() {
    if (window.NBL_DATA) D = window.NBL_DATA;
    if (M.refresh) M.refresh();
    if (window.NBL_ARTICLES) ARTS = window.NBL_ARTICLES;
    if (window.NBL_BRIEFINGS) BRF = window.NBL_BRIEFINGS;
    if (window.NBL_MARKET) MK = window.NBL_MARKET;
    if (window.NBL_REVIEW) RV = window.NBL_REVIEW;
    if (window.NBL_ADVISORS) ADV = window.NBL_ADVISORS;
    if (window.NBL_VESTAS) VX = window.NBL_VESTAS;
    VDEMAND = (VX.demand && VX.demand.regions) || VDEMAND;
    VALL = (VX.items || []).slice();
    VITEMS = VALL.filter(function (x) { return vTier(x) <= (+F.vstage || 0); });
    VBY = {}; VITEMS.forEach(function (x) { VBY[String(x.no)] = x; vEnrich(x); });
    VCOUNT = null; RVIDX = null; RVIDN = 0; VMHITS = {};
  }
  function syncNotice(msg, autoHide) {
    var el = $('#syncNot'); if (!el) { if (msg) toast(msg); return; }
    if (!msg) { el.classList.add('hide'); el.textContent = ''; return; }
    el.textContent = msg; el.classList.remove('hide');
    clearTimeout(syncNotice._t);
    if (autoHide) syncNotice._t = setTimeout(function () { el.classList.add('hide'); }, 8000);
  }
  function doReload() {
    if (RELOAD.busy) return;
    RELOAD.busy = true;
    var btn = $('#reloadBtn');
    if (btn) { btn.disabled = true; btn.textContent = '새로 고침 중…'; }
    var before = dataCounts();
    syncNotice('업데이트된 물건·아티클을 다시 받아옵니다 (보던 화면·필터는 그대로)');
    Promise.all(DATA_FILES.map(function (u) { return loadScript(u); })).then(function () {
      refreshSources();
      render(true);
      if (M.serverSync) M.serverSync({ force: true });
      var after = dataCounts(), names = { vestas: '베스타스 후보', articles: '아티클', props: '물류 물건', dev: '개발·인허가', mpl: '물류 자산', shippers: '화주', tr: 'TR', advisors: '자문사 현황' }, diffs = [];
      Object.keys(after).forEach(function (k) { var dd = after[k] - (before[k] || 0); if (dd) diffs.push(names[k] + ' ' + (dd > 0 ? '+' : '') + n(dd) + '건'); });
      syncNotice((diffs.length ? '새 항목 ' + diffs.join(' · ') : '변경 없음') + ' · 기준 ' + syncStamp(), true);
    }).catch(function (e) {
      syncNotice('데이터를 다시 받지 못했습니다 — ' + String(e && e.message || e), true);
    }).then(function () {
      RELOAD.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = '새로 고침'; }
    });
  }

  /* QA 확인용(화면에는 영향 없음) — 지도 중심·배율과 매칭 결과 수를 읽습니다. */
  window.NBL_QA = {
    mapCenter: function () {
      try { var c = KMAP.map.getCenter(); return { lat: c.getLat(), lng: c.getLng(), level: KMAP.map.getLevel(), ready: KMAP.ready }; }
      catch (e) { return { ready: false }; }
    },
    trMatchCounts: function () {
      var out = [];
      M.all('tr').concat(M.all('buys')).forEach(function (x) {
        var r = trMatches(x);
        out.push({ no: x.no, deal: x.deal, candidates: r.length, top: r[0] ? r[0].score : 0, topName: r[0] ? r[0].c.name : '' });
      });
      return out;
    },
    reviewCount: function () { return rvPop().length; }
  };
  window.addEventListener('hashchange', function () { closeModal(); closeDrawer(); render(); });

  /* ── 서버(게이트) 자동 로드 ─────────────────────────────────
     이메일 인증 세션이 있으면 Gate.gs 가 Drive 비공개 파일(컨택·주소록)을 내려줍니다.
     받은 값은 store 가 기존 항목과 합치고, 여기서는 화면만 다시 그립니다. */
  document.addEventListener('nbl:serverdata', function (e) {
    var d = (e && e.detail) || {};
    if (!d.ok || (!d.added && !d.updated)) return;
    toast('서버에서 컨택 ' + n(d.contacts) + '건 · 주소록 ' + n(d.advisors) + '명을 불러왔습니다.');
    var mo = document.getElementById('modal');
    if (!mo || !mo.classList.contains('open')) render(true);
  });
  if (M.serverSync) M.serverSync();
  /* ── 상단 계정 표시 · 관리자 「일반 모드 미리보기」 토글 (2026-12-22) ─────────
     · 실제 로그인 계정이 관리자일 때만 토글 버튼을 보여 줍니다(멤버 계정에는 숨김).
     · 미리보기 중에는 상단 배지와 버튼 색으로 구분하고, 실제 세션·토큰은 그대로 둡니다. */
  function renderChrome() {
    var real = (M.realMe ? M.realMe() : M.me()) || {};
    var prev = !!(M.isPreview && M.isPreview());
    var isAdm = real.role === 'admin';
    var pv = $('#previewBtn');
    if (pv) {
      pv.style.display = isAdm ? '' : 'none';
      pv.innerHTML = prev ? '<span class="pv-t-lg">← 관리자 복귀</span><span class="pv-t-sm">← 관리자</span>'
        : '<span class="pv-t-lg">👁 일반 모드 미리보기</span><span class="pv-t-sm">👁 미리보기</span>';
      pv.className = 'btn sm ' + (prev ? 'gold pv-on' : 'line');
      pv.title = prev ? '눌러서 관리자 화면으로 돌아갑니다' : '관리자 세션은 그대로 두고 일반 멤버 화면을 미리 봅니다';
    }
    var bd = $('#pvBadge'); if (bd) bd.classList.toggle('hide', !prev);
    document.documentElement.classList.toggle('pv-mode', prev);
    var who = $('#who');
    if (who) {
      if (prev) {
        var e = M.me() || {};
        who.innerHTML = '<b>' + esc(e.name || '') + '</b> ' + esc(e.title || '') + ' · 멤버 <span class="pv-opt">미리보기</span>';
      } else {
        who.innerHTML = '<b>' + esc(real.name || '') + '</b> ' + esc(real.title || '') + ' · ' + esc(real.role === 'admin' ? '관리자' : '멤버');
      }
    }
    var tag = $('#topTag');
    if (tag) tag.textContent = prev ? '일반 모드 미리보기 — 실제 로그인: ' + (real.name || '관리자') + ' (관리자)' : CFG.tagline;
  }
  var pvBtn = $('#previewBtn');
  if (pvBtn) pvBtn.onclick = function () {
    if (!M.setPreview) return;
    var toOn = !M.isPreview();
    M.setPreview(toOn);
    closeModal(); closeDrawer();
    renderChrome();
    render(true);
    toast(toOn ? '일반 모드 미리보기 — 멤버 권한 화면입니다. 실제 세션은 관리자 그대로입니다.' : '관리자 화면으로 복귀했습니다.');
  };
  renderChrome();
  render();

  /* ── 지연 데이터 (2026-12-17) — 첫 화면을 먼저 그린 뒤, 무거운 데이터 파일은 이어서 받아 채웁니다.
     · data/nbl_articles.js(아티클) · data/nbl_review.js(개략설계) · data/korea_paths.js(지도 SVG 경계)
     · 받는 대로 refreshSources() 로 다시 읽고, 모달을 열고 있지 않으면 현재 화면만 다시 그립니다. */
  (function loadExtraData() {
    var VER = '20270102c';
    var EXTRA = ['data/nbl_articles.js', 'data/nbl_review.js', 'data/korea_paths.js'];
    var waiting = EXTRA.length, got = false;
    function apply() {
      refreshSources();
      var mo = document.getElementById('modal');
      if (!mo || !mo.classList.contains('open')) render(true);
    }
    function loadExtra(u, onSettled) {
      var sc = document.createElement('script'), fired = false;
      var tm = setTimeout(function () { if (!fired) { fired = true; onSettled(false); } }, 25000);
      sc.src = u + '?v=' + VER;
      sc.onload = function () {
        clearTimeout(tm);
        if (fired) { apply(); return; }      /* 시간 초과 뒤 늦게 도착해도 화면에 반영 */
        fired = true; onSettled(true);
      };
      sc.onerror = function () { clearTimeout(tm); if (!fired) { fired = true; onSettled(false); } };
      document.head.appendChild(sc);
    }
    setTimeout(function () {
      EXTRA.forEach(function (u) {
        loadExtra(u, function (ok) {
          if (ok) got = true;
          waiting--;
          if (waiting === 0 ? got : ok) apply();
        });
      });
    }, 30);
  })();
})();
