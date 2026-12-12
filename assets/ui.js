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
  var F = { q: '', region: '', sector: '', stage: '', temp: '', mine: false, sort: 'updated', tab: '', vmode: '', zlayer: false, varea: false,
    lm: false, lcond: false, lsort: 'no', ldir: 1, ltrack: '', lregion: '', lverdict: '', lpage: 1, mkmonth: '', mkregion: '', rv: '', rentopen: true, hmkopen: true };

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
  function ageCell(item) {
    var g = M.gapDays(item);
    var label = item.updated || M.lastTouch(item) || '';
    if (g === null) return '<span class="tag warn">기록 없음</span>';
    if (g >= (CFG.gapDays || 30)) return '<span class="stale" title="' + CFG.gapDays + '일 이상 갱신 없음">' + g + '일</span><span class="mini"> ' + esc(label) + '</span>';
    return '<span class="mini">' + esc(label || '—') + '</span>';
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
      props: M.all('props').length,
      dev: M.all('dev').length,
      mpl: M.all('mpl').length,
      req: M.requests().length,
      review: ((window.NBL_REVIEW || {}).candidates || []).length
    };
  }
  var NAV = [
    { id: 'home', label: '홈', hash: '#home' },
    { id: 'shippers', label: '물류 화주', hash: '#shippers', cnt: 'shippers' },
    { id: 'tr', label: 'TR·매입 수요', hash: '#tr', cnt: 'tr' },
    { id: 'lm', label: '물류 물건(LM)', hash: '#lm', cnt: 'props' },
    { id: 'dev', label: '개발·인허가', hash: '#dev', cnt: 'dev' },
    { id: 'mpl', label: '물류 가능 부지', hash: '#mpl', cnt: 'mpl' },
    { id: 'map', label: '지도', hash: '#map' },
    { id: 'market', label: '시장·동향', hash: '#market' },
    { id: 'review', label: '개략 설계', hash: '#review', cnt: 'review' },
    { id: 'requests', label: '요청·회신', hash: '#requests', cnt: 'req' },
    { id: 'ops', label: '운영', hash: '#ops' }
  ];
  function renderTabs(active) {
    var c = counts();
    $('#tabs').innerHTML = NAV.map(function (t) {
      return '<a href="' + t.hash + '" class="' + (t.id === active ? 'on' : '') + '">' + t.label +
        (t.cnt && c[t.cnt] != null ? ' <span class="cnt">' + n(c[t.cnt]) + '</span>' : '') + '</a>';
    }).join('');
  }

  /* ── 공통 헤더 ───────────────────────────────────── */
  function head(title, desc, right) {
    return '<div class="pagehead"><div><h1>' + title + '</h1><p class="desc">' + desc + '</p></div>' +
      '<span class="sp"></span><span class="asof">화주·TR 2026-12-11 · 물류 자산 스냅샷 2026-11-22~12-08</span>' + (right || '') + '</div>';
  }
  function kpi(k, v, d, cls) {
    return '<div class="kpi ' + (cls || '') + '"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="d">' + (d || '') + '</div></div>';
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
      h += '<p class="empty-inline">시장 지표와 물류 보도 데이터가 아직 연결되지 않았습니다. 집계가 돌면 이 자리에 표시됩니다.</p></div></div>';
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

    /* (b) 주요 권역 표 + (c) 최신 물류 보도 */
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
    h += '<div class="hmk-h">최신 물류 보도 <span class="mini">누적 ' + n(arts0.length) + '건 중 최신 ' + HMK_ARTICLES + '건 · RSS 설명문이 없는 건은 요약 없음</span></div>';
    var arts = arts0.slice().sort(function (a, b) {
      var A = (a.published_at || '') + ' ' + (a.collected_at || ''), B = (b.published_at || '') + ' ' + (b.collected_at || '');
      return A < B ? 1 : A > B ? -1 : 0;
    }).slice(0, HMK_ARTICLES);
    if (!arts.length) h += '<p class="empty-inline">수집된 물류 보도가 없습니다.</p>';
    else {
      h += '<ul class="hmk-news">';
      arts.forEach(function (a) {
        h += '<li><a class="n-t" href="' + esc(a.url || '#') + '" target="_blank" rel="noopener noreferrer">' + esc(a.title) + '</a>' +
          '<div class="n-m">' + esc(a.publisher || '') + (a.published_at ? ' · ' + esc(a.published_at) : '') + '</div>' +
          hmkSummary(a) + '</li>';
      });
      h += '</ul>';
    }
    h += '</div></div>';

    /* 기준·표본 규칙 */
    h += '<div class="mini hmk-note">임대료는 NBL 임대 리스팅 중 임대료가 적힌 건만 집계합니다(온도 미상은 전체에만 포함, 단위 불명·300평 미만 제외). ' +
      '권역×온도 표본 2건 미만은 숫자를 만들지 않고 <span class="tag warn">표본 부족</span>으로 표시합니다. ' +
      '수도권은 권역 단위 집계라 통합 평균을 만들지 않았습니다. 참고 지표(Rsquare 물류 DB 25.4Q · 기준 2025-12-31 · 확정 원본)와 캡레이트는 <a href="#market">시장·동향</a> 탭에 있습니다.</div>';
    h += '</div></div>';
    return h;
  }

  function viewHome() {
    var c = counts();
    var allItems = [].concat(M.all('shippers').filter(isCuratedShipper), M.all('tr'), M.all('lm'), M.all('props'), M.all('dev'), M.all('mpl'));
    var stale = allItems.filter(M.isStale);
    var mine = allItems.filter(isMine);
    var act = M.activity().filter(function (a) { return a.kind !== 'login'; }).slice(0, 8);
    var inbound = M.inbound().filter(function (x) { return x.status === '검토 대기'; });
    var drafts = M.requests().filter(function (r) { return r.status === '초안'; });
    var topStale = allItems.filter(function (x) { return M.gapDays(x) !== null; }).sort(function (a, b) {
      var A = M.lastTouch(a), B = M.lastTouch(b);
      return A < B ? -1 : A > B ? 1 : 0;
    }).slice(0, 6);

    var html = head('홈', '물류 TFT 운영 현황 — 화주·TR·물건·부지가 한 벌의 데이터로 이어집니다.');
    html += '<div class="kpis">' +
      kpi('물류 화주', n(M.all('shippers').filter(isCuratedShipper).length), '리멤버 명함 ' + n(c.shippers_all - c.shippers) + ' 별도', 'gold') +
      kpi('TR·매입 수요', n(c.tr), '접수 ' + n(M.all('tr').length) + ' · 매입 ' + n(M.all('buys').length), 'blue') +
      kpi('물류 물건', n(c.props), 'LM ' + n(c.lm) + ' · 임대 리스팅 ' + n(c.lease), 'green') +
      kpi('개발·인허가', n(c.dev), '착공 전 · 공사중', 'amber') +
      kpi('물류 가능 부지', n(c.mpl), '대지 3,000평 이상 후보', '') +
      kpi('내 담당', n(mine.length), '등록·관리 중인 건', '') +
      '</div>';

    html += hmkHTML();

    html += '<div class="grid2">';
    html += '<div>';
    html += '<div class="panel"><header><h2>오늘 확인할 것</h2><span class="sp"></span><span class="muted">활동 공백 ' + (CFG.gapDays) + '일 기준</span></header><div class="body">';
    var noDate = allItems.filter(function (x) { return M.gapDays(x) === null; });
    html += '<div class="stat-row">' +
      '<div class="stat"><b>' + n(stale.length) + '</b><span>활동 공백 (' + CFG.gapDays + '일+)</span></div>' +
      '<div class="stat"><b>' + n(noDate.length) + '</b><span>갱신 기록 없음</span></div>' +
      '<div class="stat"><b>' + n(drafts.length) + '</b><span>요청 초안(발송 전)</span></div>' +
      '<div class="stat"><b>' + n(inbound.length) + '</b><span>메일 검토 대기</span></div>' +
      '<div class="stat"><b>' + n(M.requests().filter(function (r) { return r.status === '회신 접수'; }).length) + '</b><span>회신 접수</span></div>' +
      '</div>';
    if (topStale.length) {
      html += '<div class="sectitle">최근 갱신이 오래된 건 — 담당·갱신일 확인</div><table><tbody>';
      topStale.forEach(function (x) {
        html += '<tr data-open="' + esc(x._type) + ':' + esc(x.id) + '"><td class="c-name">' + esc(x.company || x.name || x.title) +
          '<span class="sub">' + esc(x.region || '') + ' · ' + typeLabel(x._type) + '</span></td>' +
          '<td class="num">' + ageCell(x) + '</td><td style="width:110px">' + ownerChip(x.owner) + '</td></tr>';
      });
      html += '</tbody></table>';
    } else html += '<p class="empty-inline">갱신 이력이 있는 건이 없습니다.</p>';
    html += '</div></div>';
    html += '</div>';

    html += '<div>';
    html += '<div class="panel"><header><h2>최근 활동</h2><span class="sp"></span><a href="#ops" class="mini">전체 이력 →</a></header><div class="body">';
    if (!act.length) html += '<p class="empty-inline">아직 등록된 활동이 없습니다. 멤버가 TR·물건·부지를 등록하면 여기에 쌓입니다.</p>';
    else {
      html += '<ul class="timeline">';
      act.forEach(function (a) {
        html += '<li><b>' + esc(dt(a.ts)) + ' · ' + esc(a.by) + '</b>' + esc(a.note || a.kind) + ' — ' + esc(a.label || a.target) + '</li>';
      });
      html += '</ul>';
    }
    html += '</div></div>';
    html += '<div class="panel"><header><h2>데이터 원본</h2></header><div class="body mini" style="line-height:1.9">' +
      '원본: ' + esc(D.meta.source) + '<br>' +
      '스냅샷: 화주·TR ' + esc(D.meta.as_of) + ' / 물류 자산 ' + esc(D.meta.as_of_assets || '') + '<br>' +
      '화주 담당자 이름·연락처는 저장·표시·내보내기에서 제외됩니다.<br>' +
      '등록 기능은 지금 이 브라우저에 저장됩니다(서버 배포 후 멤버 간 공유).</div></div>';
    html += '</div>';
    html += '</div>';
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

  function isCuratedShipper(x) { return !!(x.industry || x.centers || x.expansion); }
  function viewShippers() {
    var every = M.all('shippers');
    var all = every.filter(function (x) { return F.card ? true : isCuratedShipper(x); });
    var regions = regionList(all);
    var list = all.filter(function (x) {
      if (F.region && x.region !== F.region) return false;
      if (F.role && x.role !== F.role) return false;
      if (F.mine && !isMine(x)) return false;
      return matches([x.company, x.industry, x.region, x.expansion, x.role].join(' '));
    });
    list = sortByUpdated(list);
    var html = head('물류 화주', '물류 화주(창고·물류센터를 쓰는 유통·이커머스·3PL·제조 물류)만 모았습니다. 오피스·사옥 화주는 NBL 범위가 아니어서 넣지 않습니다.',
      '<button class="btn primary" data-new="shippers">＋ 화주 등록</button>');
    html += '<div class="tools">' + searchBar('회사·업종·확장 권역 검색') +
      '<select id="region"><option value="">전체 권역</option>' + opts(regions, F.region) + '</select>' +
      '<button class="chip ' + (F.mine ? 'on' : '') + '" id="mineBtn">내 담당만</button>' +
      '<select id="role"><option value="">전체 구분</option>' + opts(regionList(every, 'role'), F.role) + '</select>' +
      '<button class="chip ' + (F.card ? 'on' : '') + '" id="cardBtn">리멤버 명함 포함</button>' +
      '<span class="sp"></span><span class="mini">' + n(list.length) + ' / ' + n(all.length) + '건</span>' +
      '<button class="btn sm line" id="csvBtn">CSV</button></div>';
    html += '<div class="panel"><div class="tbl-wrap"><table><thead><tr>' +
      '<th>화주</th><th>업종</th><th>권역</th><th class="num">센터</th><th>확장·부족 권역</th><th>최근 갱신</th><th>담당</th></tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="7" class="empty">조건에 맞는 화주가 없습니다.</td></tr>';
    list.forEach(function (x) {
      html += '<tr data-open="shippers:' + esc(x.id) + '">' +
        '<td class="c-name">' + esc(x.company) + (x._local ? ' <span class="tag local">등록</span>' : '') + '<span class="sub">' + esc(x.role || '') + '</span></td>' +
        '<td>' + esc(x.industry || '—') + '</td><td>' + esc(x.region || '—') + '</td>' +
        '<td class="num">' + esc(x.centers || '—') + '</td>' +
        '<td>' + esc(x.expansion || '—') + '</td>' +
        '<td>' + ageCell(x) + '</td><td>' + ownerChip(x.owner) + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  /* ── TR ───────────────────────────────────────────── */
  function trSectorOf(x) { return x.sector || '기타'; }
  function viewTR() {
    var trs = M.all('tr'), buys = M.all('buys');
    var tab = F.tab || 'tr';
    var base = tab === 'tr' ? trs : buys;
    var sectors = regionList(base, 'sector');
    var list = base.filter(function (x) {
      if (F.sector && trSectorOf(x) !== F.sector) return false;
      if (F.mine && !isMine(x)) return false;
      return matches([x.no, x.title, x.company, x.region, x.memo, x.sector].join(' '));
    });
    list = sortByUpdated(list);
    var html = head('TR · 매입 수요', '물류센터 임차(TR)·매입 수요만 표시합니다. 오피스·리테일·데이터센터 등 비물류 자산 수요는 NBL에서 제외했습니다.',
      '<button class="btn primary" data-new="tr">＋ TR 등록</button>');
    html += '<div class="tools">' + searchBar('접수번호·고객사·권역 검색') +
      '<button class="chip ' + (tab === 'tr' ? 'on' : '') + '" data-trtab="tr">임차 ' + n(trs.length) + '</button>' +
      '<button class="chip ' + (tab === 'buys' ? 'on' : '') + '" data-trtab="buys">매입 ' + n(buys.length) + '</button>' +
      '<select id="sector"><option value="">전체 섹터</option>' + opts(sectors, F.sector) + '</select>' +
      '<button class="chip ' + (F.mine ? 'on' : '') + '" id="mineBtn">내 담당만</button>' +
      '<span class="sp"></span><span class="mini">' + n(list.length) + '건</span>' +
      '<button class="btn sm line" id="csvBtn">CSV</button></div>';
    html += '<div class="panel"><div class="tbl-wrap"><table><thead><tr>' +
      '<th>접수</th><th>섹터</th><th>고객사</th><th>권역</th><th class="num">면적</th><th>임대료·예산</th><th>입주 시기</th><th>담당</th></tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="8" class="empty">조건에 맞는 수요가 없습니다.</td></tr>';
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
        '<td>' + esc(x.timeline || '—') + (reqs.length ? ' <span class="tag tr">요청 ' + reqs.length + '</span>' : '') + '</td>' +
        '<td>' + ownerChip(x.owner) + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  /* ── LM ───────────────────────────────────────────── */
  function viewLM() {
    var lm = M.all('lm'), props = M.all('props'), leases = M.all('lease');
    var tab = F.tab || 'props';
    var head1 = head('물류 물건(LM)', '물류센터 자산과 NAI 임대(LM) 물건, 임대 리스팅. 공실·임대 자료는 멤버가 직접 등록합니다.',
      '<button class="btn primary" data-new="lm">＋ 공실·임대 자료 등록</button>');
    var chips = '<div class="tools">' + searchBar('물건·주소 검색') +
      '<button class="chip ' + (tab === 'props' ? 'on' : '') + '" data-lmtab="props">물류 물건 ' + n(props.length) + '</button>' +
      '<button class="chip ' + (tab === 'lm' ? 'on' : '') + '" data-lmtab="lm">LM ' + n(lm.length) + '</button>' +
      '<button class="chip ' + (tab === 'lease' ? 'on' : '') + '" data-lmtab="lease">임대 리스팅 ' + n(leases.length) + '</button>';

    if (tab === 'lease') {
      var list = leases.filter(function (x) {
        if (F.temp && x.temp !== F.temp) return false;
        if (F.region && x.region !== F.region) return false;
        return matches([x.name, x.address, x.region].join(' '));
      });
      var html = head1 + chips +
        '<select id="region"><option value="">전체 권역</option>' + opts(regionList(leases), F.region) + '</select>' +
        '<select id="temp"><option value="">전체 온도</option>' + opts(regionList(leases, 'temp'), F.temp) + '</select>' +
        '<span class="sp"></span><span class="mini">' + n(list.length) + '건</span>' +
        '<button class="btn sm line" id="csvBtn">CSV</button></div>';
      html += '<div class="panel"><div class="tbl-wrap"><table><thead><tr><th>물건</th><th>권역</th><th>온도</th><th class="num">임대 가능</th><th class="num">임대료</th><th>상태</th><th>갱신</th></tr></thead><tbody>';
      if (!list.length) html += '<tr><td colspan="7" class="empty">조건에 맞는 리스팅이 없습니다.</td></tr>';
      list.slice(0, 400).forEach(function (x) {
        html += '<tr data-open="lease:' + esc(x.id) + '"><td class="c-name">' + esc(x.name) + '<span class="sub">' + esc(x.address || '') + '</span></td>' +
          '<td>' + esc(x.region || '') + '</td><td>' + esc(x.temp || '') + '</td>' +
          '<td class="num">' + py(x.avail) + '</td><td class="num">' + money(x.rent) + '</td>' +
          '<td><span class="tag lm">' + esc(x.status || '') + '</span></td><td class="mini">' + esc(dt(x.updated)) + '</td></tr>';
      });
      html += '</tbody></table></div>' + (list.length > 400 ? '<div class="body mini">앞 400건만 표시합니다. 검색으로 좁혀 주세요.</div>' : '') + '</div>';
      return html;
    }

    var base = tab === 'lm' ? lm : props;
    var list2 = base.filter(function (x) {
      if (F.region && x.region !== F.region) return false;
      if (F.mine && !isMine(x)) return false;
      return matches([x.name, x.address, x.status, x.sub, x.owner].join(' '));
    });
    list2 = sortByUpdated(list2);
    var html2 = head1 + chips +
      '<select id="region"><option value="">전체 권역</option>' + opts(regionList(props), F.region) + '</select>' +
      '<button class="chip ' + (F.mine ? 'on' : '') + '" id="mineBtn">내 담당만</button>' +
      '<span class="sp"></span><span class="mini">' + n(list2.length) + '건</span>' +
      '<button class="btn sm line" id="csvBtn">CSV</button></div>';
    html2 += '<div class="panel"><div class="tbl-wrap"><table><thead><tr><th>물건</th><th>구분</th><th>권역</th><th class="num">규모</th><th>상태</th><th>갱신</th><th>담당</th></tr></thead><tbody>';
    if (!list2.length) html2 += '<tr><td colspan="7" class="empty">등록된 물건이 없습니다.</td></tr>';
    list2.forEach(function (x) {
      var isLm = (x._type === 'lm') || /임대/.test(x.status || '');
      html2 += '<tr data-open="' + (x._type || 'props') + ':' + esc(x.id) + '"><td class="c-name">' + esc(x.name) + (x._local ? ' <span class="tag local">등록</span>' : '') + '<span class="sub">' + esc(x.address || '') + '</span></td>' +
        '<td><span class="tag ' + (isLm ? 'lm' : 'dev') + '">' + esc(isLm ? '임대(LM)' : (x.sub || '물류센터')) + '</span></td>' +
        '<td>' + esc(x.region || '') + '</td>' +
        '<td class="num">' + esc(shortScale(x) || py(x.size_py) || '') + '</td><td title="' + esc(x.status || '') + '">' + esc(shortStatus(x)) + '</td>' +
        '<td>' + ageCell(x) + '</td><td>' + ownerChip(x.owner) + '</td></tr>';
    });
    html2 += '</tbody></table></div></div>';
    return html2;
  }

  /* ── 개발·인허가 ─────────────────────────────────── */
  function viewDev() {
    var all = M.all('dev');
    var stages = regionList(all, 'stage');
    var zones = regionList(all, 'zone');
    var list = all.filter(function (x) {
      if (F.stage && x.stage !== F.stage) return false;
      if (F.region && x.zone !== F.region) return false;
      return matches([x.name, x.address, x.use, x.zone, x.status].join(' '));
    });
    list = sortByUpdated(list);
    var html = head('개발·인허가', '물류 관련 건축 인허가 진행 건. 단계와 소재지, 허가 근거만 표시합니다.',
      '<button class="btn primary" data-new="dev">＋ 인허가 건 등록</button>');
    html += '<div class="tools">' + searchBar('물건·소재지·용도 검색') +
      '<select id="stage"><option value="">전체 단계</option>' + opts(stages, F.stage) + '</select>' +
      '<select id="region"><option value="">전체 용도지역</option>' + opts(zones, F.region) + '</select>' +
      '<span class="sp"></span><span class="mini">' + n(list.length) + ' / ' + n(all.length) + '건</span>' +
      '<button class="btn sm line" id="csvBtn">CSV</button></div>';
    html += '<div class="panel"><div class="tbl-wrap"><table><thead><tr><th>물건</th><th>소재지</th><th>용도지역</th><th>주용도</th><th>단계</th><th>허가일</th><th class="num">연면적</th><th>갱신</th></tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="8" class="empty">조건에 맞는 건이 없습니다.</td></tr>';
    list.forEach(function (x) {
      html += '<tr data-open="dev:' + esc(x.id) + '"><td class="c-name">' + esc(x.name) + (x._local ? ' <span class="tag local">등록</span>' : '') + '</td>' +
        '<td class="mini">' + esc(x.address || '') + '</td><td>' + esc(x.zone || '—') + '</td><td>' + esc(x.use || '—') + '</td>' +
        '<td><span class="tag ' + (x.stage === '공사중' ? 'dev' : 'warn') + '">' + esc(x.stage || x.status) + '</span></td>' +
        '<td class="mini">' + esc(x.permit || '—') + '</td><td class="num">' + esc(x.gfa || x.scale || '') + '</td><td>' + ageCell(x) + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    html += '<div class="panel"><div class="body mini">주용도가 창고·물류로 명시된 건은 ' + n(D.meta.counts.dev_wh) + '건이고, 나머지는 물건명에 물류가 들어가지만 주용도가 업무·데이터센터·숙박 등으로 적힌 건입니다(DB 원문 그대로 표시 · 확인 필요).</div></div>';
    return html;
  }

  /* ── MPL (물류 가능 부지) ─────────────────────────── */
  function sizeBand(p) {
    if (p >= 20000) return '2만평 이상';
    if (p >= 10000) return '1만~2만평';
    if (p >= 5000) return '5천~1만평';
    return '3천~5천평';
  }
  function viewMPL() {
    var all = M.all('mpl');
    var list = all.filter(function (x) { return matches([x.name, x.address, x.zone, x.status, x.sub].join(' ')); });
    var groups = {};
    list.forEach(function (x) { var r = x.region || '기타'; (groups[r] = groups[r] || []).push(x); });
    var order = Object.keys(groups).sort(function (a, b) { return groups[b].length - groups[a].length; });
    var open = F.tab || order[0] || '';
    var html = head('물류 가능 부지', '물류센터 개발을 검토할 수 있는 대규모 부지 후보(대지 3,000평 이상)와 개발부지 매물.',
      '<button class="btn primary" data-new="mpl">＋ 후보 부지 등록</button>');
    html += '<div class="tools">' + searchBar('소재지·용도지역 검색') +
      '<span class="sp"></span><span class="mini">총 ' + n(all.length) + '건 · ' + order.length + '개 권역</span>' +
      '<button class="btn sm line" id="csvBtn">CSV</button></div>';
    order.forEach(function (r) {
      var rows = groups[r].sort(function (a, b) { return (b.size_py || 0) - (a.size_py || 0); });
      var bands = {};
      rows.forEach(function (x) { var b = sizeBand(x.size_py || 0); bands[b] = (bands[b] || 0) + 1; });
      html += '<div class="regiongroup"><button data-mplgroup="' + esc(r) + '">' + esc(r) +
        '<span class="mini">' + Object.keys(bands).map(function (b) { return b + ' ' + bands[b]; }).join(' · ') + '</span>' +
        '<span class="n">' + n(rows.length) + '건 ' + (open === r ? '▾' : '▸') + '</span></button>';
      if (open === r) {
        html += '<div class="inside"><table><thead><tr><th>부지</th><th>용도지역</th><th class="num">대지</th><th>상태</th><th>갱신</th><th>담당</th></tr></thead><tbody>';
        rows.forEach(function (x) {
          html += '<tr data-open="mpl:' + esc(x.id) + '"><td class="c-name">' + esc(x.name) + '<span class="sub">' + esc(x.address || '') + '</span></td>' +
            '<td>' + esc(x.zone || '—') + '</td><td class="num">' + py(x.size_py) + '</td>' +
            '<td><span class="tag mpl">' + esc(x.status || '') + '</span></td><td>' + ageCell(x) + '</td><td>' + ownerChip(x.owner) + '</td></tr>';
        });
        html += '</tbody></table></div>';
      }
      html += '</div>';
    });
    html += '<div class="panel"><div class="body mini">대지 면적은 DB의 규모 표기에서 읽은 값이고, 물류 가능성은 용도지역·접도·인허가 검토 전 후보 단계입니다.</div></div>';
    return html;
  }

  /* ── 지도 (카카오맵) ─────────────────────────────────
     레퍼런스 지도 화면과 같은 구성으로 맞춘 화면 (2026-12-11 재지시).
     좌: 검색·레이어·권역 + 물건 목록 / 가운데: 카카오맵(마커·클러스터) / 우: 물건 상세 패널.
     카카오 JS 키의 Web 플랫폼 도메인 제한으로 SDK가 막히면 도형(SVG) 지도로 대체하고
     화면 상단에 실패 사유를 그대로 표시합니다 — 조용히 넘어가지 않습니다. */
  var MAP_LAYERS = { vestas: true, props: true, sites: true, tr: true, dev: false, mpl: false };
  /* 솔로(이것만 보기) — 끄기 전 상태를 기억해 두었다가 되돌립니다. */
  var SOLO = { on: false, key: '', prev: null };
  function soloLayer(k) {
    if (SOLO.on && SOLO.key === k) {
      if (SOLO.prev) { for (var p in MAP_LAYERS) MAP_LAYERS[p] = !!SOLO.prev[p]; }
      SOLO.on = false; SOLO.key = ''; SOLO.prev = null;
    } else {
      SOLO.prev = {}; for (var a in MAP_LAYERS) SOLO.prev[a] = MAP_LAYERS[a];
      SOLO.on = true; SOLO.key = k;
      for (var b in MAP_LAYERS) MAP_LAYERS[b] = (b === k);
    }
    F.mregion = '';
    kmapUpdate();
    setTimeout(function () { if (KMAP.ready && MAP_LAYERS[k]) kmapFit(); }, 30);
    toast(SOLO.on ? '다른 레이어를 끄고 이것만 봅니다.' : '레이어를 이전 상태로 되돌렸습니다.');
  }
  function mrentHTML() {
    var latest = MK.latest || { rows: [] }, meta = MK.meta || {};
    var h = '<div class="mrent-h"><b>권역 평당 임대료</b><span class="mini">만원/평·월</span>' +
      '<button type="button" class="mrent-x" data-rentx="1" aria-label="접기">–</button></div><div class="mrent-b">';
    (MK.regions || []).forEach(function (r) {
      var a = mkFind(latest, r.name, '상온'), b = mkFind(latest, r.name, '저온');
      var av = (a && a.n >= 2) ? a.rent_avg.toFixed(1) : null;
      var bv = (b && b.n >= 2) ? b.rent_avg.toFixed(1) : null;
      h += '<button type="button" class="mrent-r" data-mrent="' + esc(r.name) + '">' +
        '<span class="mr-r">' + esc(r.name) + '</span>' +
        '<span class="mr-v">' + (av ? '상온 ' + av : '상온 —') + '</span>' +
        '<span class="mr-v">' + (bv ? '저온 ' + bv : '저온 —') + '</span></button>';
    });
    h += '</div><div class="mrent-n">기준 ' + esc(meta.asof || '') + ' · NBL 임대 리스팅 집계 · 표본 2건 미만은 —</div>';
    return h;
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
    { k: 'props', n: '물류 물건', c: '#2f6fed' },
    { k: 'sites', n: '화주 사용센터', c: '#f97316' },
    { k: 'tr', n: 'TR 수요', c: '#0ea5e9' },
    { k: 'dev', n: '개발·인허가', c: '#8b5cf6' },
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
  function mapPoints() {
    var pts = [];
    if (MAP_LAYERS.vestas) M.all('vestas').forEach(function (x) { if (x.lat && x.lng) pts.push({ t: 'vestas', c: vColor(x), x: x, big: vFull(x) }); });
    if (MAP_LAYERS.props) M.all('props').forEach(function (x) { if (x.lat && x.lng) pts.push({ t: 'props', c: '#2f6fed', x: x }); });
    if (MAP_LAYERS.dev) M.all('dev').forEach(function (x) { if (x.lat && x.lng) pts.push({ t: 'dev', c: '#8b5cf6', x: x }); });
    if (MAP_LAYERS.mpl) M.all('mpl').forEach(function (x) { if (x.lat && x.lng) pts.push({ t: 'mpl', c: '#65a30d', x: x }); });
    if (MAP_LAYERS.tr) M.all('tr').forEach(function (x) { if (x.lat && x.lng) pts.push({ t: 'tr', c: '#0ea5e9', x: x }); });
    if (MAP_LAYERS.sites) M.all('sites').forEach(function (x) { if (x.lat && x.lng) pts.push({ t: 'sites', c: '#f97316', x: x }); });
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
    KLAYER.forEach(function (L) {
      c[L.k] = (M.all(L.k) || []).filter(function (x) { return x.lat != null && x.lng != null && isFinite(+x.lat) && isFinite(+x.lng); }).length;
    });
    return c;
  }
  function kmapItems() {
    var out = [], q = String(F.mq || '').trim().toLowerCase();
    KLAYER.forEach(function (L) {
      if (!MAP_LAYERS[L.k]) return;
      (M.all(L.k) || []).forEach(function (x) {
        if (x.lat == null || x.lng == null) return;
        var lat = +x.lat, lng = +x.lng;
        if (!isFinite(lat) || !isFinite(lng)) return;
        if (lat < 33 || lat > 38.9 || lng < 124.2 || lng > 132.2) return;
        if (q) {
          var hay = [x.name, x.company, x.title, x.address, x.region, x.sector, x.sub, x.no, x.temp, (x.zone && x.zone.zone)].filter(Boolean).join(' ').toLowerCase();
          if (hay.indexOf(q) < 0) return;
        }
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
  function kmapName(x) { return x.name || x.title || x.company || x.id; }
  var vv = function (x) { return x && x.no != null; };
  function kmapRowHTML(it) {
    var x = it.x, name = kmapName(x);
    if (it.t === 'vestas') {
      var sel0 = KMAP.selected === it.t + ':' + x.id;
      return '<button type="button" class="mrow vrow' + (sel0 ? ' sel' : '') + '" data-mrow="' + esc(it.t + ':' + x.id) + '">' +
        '<span class="bar" style="background:' + vColor(x) + '"></span>' +
        '<span class="rm"><span class="rn">' + esc(name) + '</span><span class="rs">' + esc([x.region, x.avail ? '임대 ' + x.avail : ''].filter(Boolean).join(' · ')) + '</span></span>' +
        '<span class="rr"><span class="pill" style="background:' + (vFull(x) ? '#b45309' : '#5b6a7a') + '">' + (vFull(x) ? '3만평' : esc(x.status || '—')) + '</span>' +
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
      var counts = kmapCounts(), total = 0;
      KLAYER.forEach(function (L) { if (MAP_LAYERS[L.k]) total += counts[L.k]; });
      if (SOLO.on && KLAYER_OF[SOLO.key]) {
        sub.textContent = KLAYER_OF[SOLO.key].n + ' ' + n(counts[SOLO.key] || 0) + '건만 표시 (다른 레이어 ' + n(KLAYER.reduce(function (a, L) { return a + (L.k === SOLO.key ? 0 : counts[L.k]); }, 0)) + '건 꺼짐)';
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
        kmapSelect(target.t, target.x.id, { pan: true });
      });
      g.forEach(function (it) { KMAP.index[it.t + ':' + it.x.id] = marker; });
      markers.push(marker);
    });
    KMAP.markers = markers;
    kmapAreaDraw();
    if (KMAP.cluster && KMAP.clusterer) {
      KMAP.clusterer.clear();
      KMAP.clusterer.addMarkers(markers);
      KMAP.clusterer.setMap(KMAP.map);
    } else {
      markers.forEach(function (m) { m.setMap(KMAP.map); });
    }
    var lg = $('#mapLegend');
    if (lg) {
      var counts = kmapCounts();
      lg.innerHTML = KLAYER.map(function (L) {
        return '<span class="lg-item"><i style="background:' + L.c + '"></i>' + L.n + ' <b>' + n(counts[L.k]) + '</b></span>';
      }).join('') +
        '<span class="lg-sep"></span><span class="lg-item"><b>숫자</b> = 같은 위치 중첩</span>' +
        '<span class="lg-item"><span class="lg-ring"></span><b>검은 테두리</b> = 선택</span>';
    }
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
    add('최종 갱신', x.updated);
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
    if (M.isStale && M.isStale(x)) badges.push('<span class="mbadge warn">' + M.gapDays(x) + '일 미갱신</span>');
    var note = x.notes || x.memo || x.expansion || '';
    var url = kmapKakaoUrl(x);
    var html = '';
    html += '<div class="mp-head"><span class="mp-dot" style="background:' + L.c + '"></span>' +
      '<div class="mp-tt"><h2>' + esc(name) + '</h2><div class="mp-sub">' + esc(sub) + '</div></div>' +
      '<button type="button" class="mp-x" data-kclose aria-label="닫기">×</button></div>';
    html += '<div class="mp-scroll">';
    html += '<div class="mp-addr">' + (url
      ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.address || name) + ' ↗</a>'
      : esc(x.address || '주소 미기재')) + '</div>';
    html += '<div class="mp-badges">' + badges.join('') + '</div>';
    html += '<div class="mp-actions">' +
      '<button type="button" class="mp-btn primary" data-kopen="' + esc(t + ':' + x.id) + '">📋 상세 열기</button>' +
      (url ? '<a class="mp-btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">🗺 카카오맵에서 열기</a>' : '') +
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
    var it = null;
    KMAP.items.forEach(function (a) { if (a.t === t && a.x.id === id) it = a; });
    if (!it) return;
    if (t === 'vestas') { vOpen(id, o); return; }
    KMAP.selected = t + ':' + id;
    var panel = $('#mapDetail');
    if (panel) { panel.innerHTML = kmapDetailHTML(it); panel.classList.add('on'); }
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
    if (o.pan && KMAP.ready && KMAP.map && it.x.lat != null) {
      try {
        var pos = new kakao.maps.LatLng(+it.x.lat, +it.x.lng);
        /* 너무 멀리서 골랐으면 동네 단위(level 8)까지만 당깁니다. 이미 가까우면 그대로 둡니다. */
        var lv = Math.min(KMAP.map.getLevel(), 8);
        KMAP.map.setLevel(lv);
        KMAP.map.setCenter(pos);
      } catch (e) {}
    }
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
    if (KMAP.cluster) {
      KMAP.markers.forEach(function (m) { try { m.setMap(null); } catch (e) {} });
      if (KMAP.clusterer) { KMAP.clusterer.addMarkers(KMAP.markers); KMAP.clusterer.setMap(KMAP.map); }
    } else {
      if (KMAP.clusterer) { try { KMAP.clusterer.clear(); KMAP.clusterer.setMap(null); } catch (e) {} }
      KMAP.markers.forEach(function (m) { m.setMap(KMAP.map); });
    }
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
    /* 컨테이너 크기가 늦게 잡히는 경우(모바일·탭 전환) 한 번 더 배치합니다. */
    [600, 1200].forEach(function (ms) { setTimeout(function () { try { KMAP.map && KMAP.map.relayout(); } catch (e) {} }, ms); });
    kakao.maps.event.addListener(KMAP.map, 'click', function () {
      if (KMAP.selected) kmapCloseDetail();
    });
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
    var h = head('시장·동향', '권역별 평당 월 임대료를 NBL 임대 리스팅으로 매일 집계하고, 공개 출처가 있는 참고 지표(임대료·공실률·캡레이트)와 물류 보도를 함께 봅니다. 값마다 출처·기준 시점·등급을 붙였습니다.',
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
    h += '<div class="panel"><header><h2>권역별 평당 월 임대료</h2><span class="sp"></span><span class="muted">' + esc(latest.asof || '') + ' 집계 · 직전 스냅샷 ' + esc(meta.prev_asof || '없음') + ' · 스냅샷 ' + n(meta.history_count || 1) + '회 누적</span></header>';
    h += '<div class="tbl-wrap"><table class="mkt"><thead><tr><th>권역</th><th>상온</th><th>저온</th><th>전체(온도 미구분 포함)</th><th>직전 대비</th></tr></thead><tbody>';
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

    /* 3) 캡레이트 — 출처 있는 값만 */
    h += '<div class="panel"><header><h2>캡레이트</h2><span class="sp"></span><span class="muted">공개 출처 있는 값만 · 권역 평균은 3건 이상일 때만</span></header><div class="body">';
    h += '<div class="mini">권역 평균 캡레이트는 표본 3건 이상일 때만 내도록 했습니다. 지금은 자산별 공개 값 ' + n((MK.cap_assets || []).length) + '건과 Rsquare 수도권·전국 통계만 있습니다.</div>';
    if ((MK.cap_assets || []).length) {
      h += '<div class="tbl-wrap" style="max-height:none"><table class="mkt"><thead><tr><th>자산</th><th>캡레이트</th><th>기준 시점</th><th>등급</th><th>출처</th></tr></thead><tbody>';
      MK.cap_assets.forEach(function (a) {
        h += '<tr><td class="c-name">' + esc(a.name) + '<span class="sub">' + esc(a.region || '') + '</span></td>' +
          '<td>' + (a.cap != null ? '<b>' + a.cap.toFixed(1) + '%</b>' : esc(a.cap_text || '미확인')) + (a.cap_at_purchase ? '<span class="mini"> (매입시점 ' + a.cap_at_purchase + '%)</span>' : '') + '</td>' +
          '<td class="mini">' + esc(a.asof || '') + '</td><td class="mini">' + esc(a.grade || '') + '</td><td class="mini">' + esc(a.src || '') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '</div></div>';

    /* 4) 물류 아티클 — 최신순 + 월별 아카이브 */
    var months = (ARTS.meta && ARTS.meta.months) || [];
    var items = (ARTS.items || []).filter(function (a) { return !F.mkmonth || (a.published_at || '').slice(0, 7) === F.mkmonth; });
    h += '<div class="panel"><header><h2>물류 보도</h2><span class="sp"></span><span class="muted">누적 ' + n((ARTS.items || []).length) + '건 · ' + esc((ARTS.meta && ARTS.meta.updated_at) || '') + ' 수집</span></header><div class="body">';
    h += '<div class="tools" style="margin-bottom:10px"><button class="chip ' + (!F.mkmonth ? 'on' : '') + '" data-mkmonth="">전체</button>' +
      months.map(function (m) { return '<button class="chip ' + (F.mkmonth === m ? 'on' : '') + '" data-mkmonth="' + esc(m) + '">' + esc(m) + '</button>'; }).join('') + '</div>';
    if (!items.length) {
      h += '<p class="empty-inline">해당 월 수집분이 없습니다. 수집은 append 방식이라 과거 기사도 계속 남습니다.</p>';
    } else {
      h += '<div class="acards">';
      items.forEach(function (a) {
        h += '<article class="acard"><div class="ac-t"><a href="' + esc(a.url || '#') + '" target="_blank" rel="noopener noreferrer">' + esc(a.title) + '</a></div>' +
          '<div class="ac-m">' + esc(a.publisher || '') + ' · ' + esc(a.published_at || '') +
          ((a.tags || []).length ? ' ' + a.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join(' ') : '') + '</div>' +
          (a.summary ? '<div class="ac-s">' + esc(a.summary).replace(/\n/g, '<br>') + '</div>' : '<div class="ac-s mini">요약 없음 — 제목·출처·원문 링크만 수집</div>') +
          '<div class="ac-f"><a href="' + esc(a.url || '#') + '" target="_blank" rel="noopener noreferrer">원문 열기 →</a>' + (a.collected_at ? '<span class="mini">수집 ' + esc(a.collected_at) + '</span>' : '') + '</div></article>';
      });
      h += '</div>';
      if (items.length < 10) h += '<p class="empty-inline">수집 중 — 확인된 기사가 10건 미만입니다.</p>';
    }
    h += '</div></div>';
    return h;
  }

  /* ── 개략 설계 ────────────────────────────────────── */
  function rvCand(no) {
    var list = RV.candidates || [];
    var hit = list.filter(function (c) { return String(c.no) === String(no); })[0];
    return hit || list[0] || null;
  }
  function rvList() {
    var list = RV.candidates || [];
    var html = '<div class="rvlist">';
    if (!list.length) {
      html += '<p class="empty-inline">후보 데이터가 아직 연결되지 않았습니다. <code>work/nbl_sync/pull_review.py --from &lt;후보 JSON&gt;</code> 로 적재하면 이 목록에 붙습니다.</p>';
    }
    list.forEach(function (c) {
      var ms = c.mass_study || {};
      html += '<button type="button" class="rvrow' + (String(F.rv || (list[0] || {}).no) === String(c.no) ? ' sel' : '') + '" data-rv="' + esc(c.no) + '">' +
        '<span class="rv-no" style="background:' + trackColor(c.track) + '">' + esc(c.no) + '</span>' +
        '<span class="rv-m"><b>' + esc(c.name) + '</b><span class="mini">' + esc(c.region || '') + ' · 대지 ' + (c.land_py ? n(c.land_py) + '평' : '미확인') + ' · 연면적 ' + (c.gfa_py ? n(c.gfa_py) + '평' : '미확인') + '</span></span>' +
        '<span class="rv-g">' + esc(ms.grade || '산출불가') + '</span></button>';
    });
    return html + '</div>';
  }
  function viewReview() {
    var c = rvCand(F.rv);
    var h = head('개략 설계', '후보별 3만 평 달성 매스(필요 대지·건축면적·층수·증축분)와 용도지역·인허가 검토, 확인 이력을 봅니다. 사업성 수치는 넣지 않습니다.',
      '<span class="asof">후보 ' + n((RV.candidates || []).length) + '건 · 기준 ' + esc((RV.meta && RV.meta.updated_at) || '') + '</span>');
    h += '<div class="rvwrap"><div class="rvcol-l">' + rvList() + '</div><div class="rvcol-r">';
    if (!c) {
      h += '<div class="panel"><div class="body empty-inline">후보 JSON이 적재되면 이 자리에 개략설계 패널이 열립니다.</div></div>';
    } else {
      var ms = c.mass_study || {}, z = c.zone || {};
      h += '<div class="panel"><header><h2>' + esc(c.no) + ' · ' + esc(c.name) + '</h2><span class="sp"></span>' +
        '<span class="tag" style="background:' + trackColor(c.track) + ';color:#fff">' + esc(trackName(c.track)) + '</span></header><div class="body">';
      h += '<div class="mini" style="line-height:1.8">' + esc(c.address || '') + '<br>대지 ' + (c.land_py ? n(c.land_py) + '평' : '미확인') + ' · 연면적 ' + (c.gfa_py ? n(c.gfa_py) + '평' : '미확인') +
        (c.existing_py ? ' · 기존 ' + n(c.existing_py) + '평' : '') + ' · ' + esc(c.status || '') + '</div>';
      var rows = [];
      if (ms.existing_py) rows.push({ k: '기존', v: +ms.existing_py, c: '#94a3b8', t: n(ms.existing_py) + '평' });
      if (ms.expand_py) rows.push({ k: '증축분', v: +ms.expand_py, c: '#0f766e', t: n(ms.expand_py) + '평' });
      if (ms.cap_gfa_py) rows.push({ k: '용적 상한', v: +ms.cap_gfa_py, c: '#b08d3f', t: n(ms.cap_gfa_py) + '평' });
      if (ms.footprint_py) rows.push({ k: '건축면적', v: +ms.footprint_py, c: '#2f6fed', t: n(ms.footprint_py) + '평' });
      h += '<div class="sectitle">개략설계 매스 <span class="mini">목표 3만 평(30,000평)</span></div>';
      h += rows.length ? vBar(rows) : '<p class="empty-inline">매스 값이 없어 산출불가입니다.</p>';
      h += '<div class="vkv">';
      function row(k, v) { if (v) h += '<div class="vr2"><span>' + k + '</span><b>' + esc(v) + '</b></div>'; }
      row('목표 연면적', n(ms.target_py || 30000) + '평');
      row('필요 대지면적', ms.land_py ? n(ms.land_py) + '평' : (ms.need_land_py ? n(ms.need_land_py) + '평' : '산출불가'));
      row('건축면적', ms.footprint_py ? n(ms.footprint_py) + '평' : '산출불가');
      row('층수', ms.floors ? String(ms.floors) + '층' : '산출불가');
      row('건폐·용적', ms.bcr ? '건폐 ' + ms.bcr + '% · 용적 ' + ms.far + '%' : '');
      row('3만 평 대비', ms.short_py != null ? (+ms.short_py > 0 ? '미달 ' + n(Math.abs(+ms.short_py)) + '평' : '충족 ' + n(Math.abs(+ms.short_py)) + '평') : (c.verdict || ''));
      row('등급', ms.grade || '산출불가');
      h += '</div>';
      if (ms.note) h += '<p class="vnote">' + esc(ms.note) + '</p>';
      if (ms.src) h += '<p class="vnote">출처: ' + esc(ms.src) + '</p>';
      h += '</div></div>';

      h += '<div class="panel"><header><h2>설계·인허가 검토</h2></header><div class="body"><div class="vkv">';
      function row2(k, v) { if (v) h += '<div class="vr2"><span>' + k + '</span><b>' + esc(v) + '</b></div>'; }
      row2('용도지역', z.use_zone || z.zone || '미확인');
      row2('지구·지정 규제', (z.restrictions || []).join(' · ') || z.district || '');
      row2('인허가 단계', z.permit_stage || c.status || '');
      row2('확인 등급', z.grade || '');
      row2('확인처', z.checked_by || z.src || '');
      row2('확인일', z.checked_at || z.asof || c.asof || '');
      h += '</div>';
      if (z.permit_note) h += '<p class="vnote">' + esc(z.permit_note) + '</p>';
      if (c.note) h += '<p class="vnote">' + esc(c.note) + '</p>';
      h += '</div></div>';

      var hist = (RV.history || []).filter(function (x) { return String(x.id) === String(c.id || c.no); });
      h += '<div class="panel"><header><h2>검토 이력</h2><span class="sp"></span><span class="muted">' + n(hist.length) + '건</span></header><div class="body">';
      if (!hist.length) h += '<p class="empty-inline">아직 기록이 없습니다. 후보 JSON을 다시 적재하면 변경 사항이 여기에 쌓입니다.</p>';
      else h += '<ul class="timeline">' + hist.slice().reverse().map(function (x) {
        return '<li><b>' + esc(x.at) + ' · ' + esc(x.by || '') + '</b>' + esc(x.change) + '</li>';
      }).join('') + '</ul>';
      h += '</div></div>';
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
    var chips = KLAYER.map(function (L) { return layerChip(L.k, L.n); }).join('');
    var regions = MAP_REGIONS.map(function (r) {
      return '<option value="' + r.v + '"' + (r.v === (F.mregion || '') ? ' selected' : '') + '>' + r.n + '</option>';
    }).join('');
    var html = '<div class="mapview' + (F.vmode === 'vestas' ? ' vlist' : '') + '">';
    html += '<aside class="mside' + (F.vmode === 'vestas' ? ' vmode' : '') + '" id="mapSide" aria-label="검색·레이어·물건 목록">' +
      '<div class="mside-head"><div class="msearch"><span aria-hidden="true">⌕</span>' +
      '<input id="mapQ" type="search" autocomplete="off" placeholder="물건명 · 주소 · 권역 · 회사 검색" value="' + esc(F.mq || '') + '"></div>' +
      '<button type="button" class="mside-x" data-mside aria-label="목록 접기">×</button></div>' +
      '<div class="vmode-tabs" role="tablist">' +
      '<button type="button" data-vmode="all" class="' + (F.vmode === 'vestas' ? '' : 'on') + '">지도 목록</button>' +
      '<button type="button" data-vmode="vestas" class="' + (F.vmode === 'vestas' ? 'on' : '') + '">임차 후보' + (VITEMS.length ? ' ' + VITEMS.length : '') + '</button>' +
      '</div>' +
      '<div class="vsec-all">' +
      '<div class="mside-filter">' +
      '<div class="mftitle">레이어 <button type="button" class="mini" id="mapLayerAll" data-mlayerall="1">전체 선택</button></div>' +
      '<div class="mchips">' + chips + '</div>' +
      '<div class="mfrow"><label for="mapRegion">권역</label><select id="mapRegion" title="권역으로 이동">' + regions + '</select></div>' +
      '<div class="mfrow" style="display:flex;gap:5px;flex-wrap:wrap;grid-column:1/-1">' +
      '<button type="button" class="chip' + (SOLO.on && SOLO.key === 'vestas' ? ' on' : '') + '" data-solo="vestas">베스타스 후보만</button>' +
      '<button type="button" class="chip" data-lmode="1">목록만 보기</button>' +
      '<button type="button" class="chip' + (F.rentopen ? ' on' : '') + '" data-rentx="1">권역 임대료</button></div>' +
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
      '<button type="button" class="mbtn' + (SOLO.on && SOLO.key === 'vestas' ? ' on' : '') + '" data-solo="vestas" title="다른 레이어를 끄고 베스타스 후보만">베스타스 후보만</button>' +
      '<button type="button" class="mbtn" data-lmode="1" title="지도를 숨기고 후보 목록을 화면 전체로">목록만 보기</button>' +
      '<button type="button" class="mbtn' + (F.rentopen ? ' on' : '') + '" data-rentx="1" title="권역별 평당 임대료">권역 임대료</button>' +
      '<button type="button" class="mbtn" data-mact="cluster" aria-pressed="true" title="마커 클러스터링 켜기/끄기">◍ 클러스터</button>' +
      '<button type="button" class="mbtn" data-mact="fit" title="현재 목록이 모두 보이도록 이동">전체 보기</button>' +
      '<button type="button" class="mbtn" data-mact="seoul" title="서울시청으로 이동">서울</button>' +
      '<div class="mzoom"><button type="button" class="mbtn" data-mact="zin" aria-label="확대">＋</button>' +
      '<button type="button" class="mbtn" data-mact="zout" aria-label="축소">－</button></div>' +
      '</div>' +
      '<div class="mlegend" id="mapLegend" aria-label="범례"></div>' +
      '<div class="mrent' + (F.rentopen ? '' : ' hide') + '" id="mRent">' + mrentHTML() + '</div>' +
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
      var every = KLAYER.every(function (L) { return MAP_LAYERS[L.k]; });
      all.textContent = every ? '전체 해제' : '전체 선택';
    }
  }
  function kmapUpdate() {
    KMAP.items = kmapItems();
    KMAP.limit = 300;
    kmapRenderMarkers();
    kmapRenderList();
    kmapChipStates();
    var vs = $('#vSum'); if (vs) vs.innerHTML = vSumHTML();
    if (KMAP.selected) {
      if (KMAP.selected.indexOf('vestas:') === 0) {
        var vi = VBY[KMAP.selected.slice(7)];
        var pn = $('#mapDetail');
        if (vi && pn) pn.innerHTML = vSlideHTML(vi);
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
  var VITEMS = VX.items || [];
  var VBY = {};
  VITEMS.forEach(function (x) { VBY[String(x.no)] = x; });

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
    o.vestas = VITEMS.filter(function (x) { return vValid(x) && inDemand(x.lat, x.lng); }).length;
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
        '<button type="button" class="' + (SOLO.on && SOLO.key === 'vestas' ? 'on' : '') + '" data-solo="vestas">베스타스 후보만</button>' +
      '</div></div>';
  }

  /* 후보 목록 표 */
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
        '<td class="vnm"><b>' + esc(it.name) + '</b>' + (key ? '<span class="vok">3만 평 충족</span>' : (vNear(it) ? '<span class="vnear">3만 평 조건부</span>' : '')) + '</td>' +
        '<td class="vad">' + esc(it.address || '') + '</td>' +
        '<td class="vsz"><span>' + esc(it.land ? '대지 ' + it.land : '대지 미확인') + '</span><span class="mini">' + esc(it.gfa ? '연면적 ' + it.gfa : '') + '</span></td>' +
        '<td class="vtp"><span class="vtd" style="background:' + trackColor(it.track) + '"></span>' + esc(it.track ? trackName(it.track) : '—') + '</td>' +
        '<td class="vst">' + esc(String(it.verdict || it.status || '—').slice(0, 40)) + '</td>' +
        '<td class="vow">' + esc(it.owner || '—') + '</td>' +
        '<td class="vg"><span class="mini">' + esc(String(it.grade || massOf(it).grade || '').slice(0, 40)) + '</span></td></tr>';
    }).join('');
    return '<div class="vtw"><table class="vt"><thead><tr>' +
      '<th class="c1">번호</th><th class="c2">명칭</th><th class="c3">소재지</th><th class="c4">대지 / 연면적</th><th class="c6">트랙</th><th class="c8">3만 평 판정</th><th class="c9">소유</th><th class="c10">등급</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="vfoot mini">행을 누르면 지도로 이동하고 설명장(개략설계 매스 포함)이 열립니다. 좌표가 없는 건은 목록에만 남습니다.</div>';
  }

  /* 설명장 */
  function vBar(rows) {
    var max = 30000;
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
    var x30 = X0 + (30000 / max) * BW;
    svg += '<line x1="' + x30.toFixed(1) + '" y1="0" x2="' + x30.toFixed(1) + '" y2="' + (h - 12) + '" stroke="#b45309" stroke-width="1.2" stroke-dasharray="4 3"/>';
    svg += '<text x="' + x30.toFixed(1) + '" y="' + (h - 2) + '" font-size="9" fill="#b45309" text-anchor="middle">3만 평</text>';
    svg += '</svg>';
    return svg;
  }
  function vMassHTML(it) {
    var m = it.mass || {}, co = it.code || {}, z = it.zone || {};
    var rows = [];
    if (m.existing_py) rows.push({ k: '현 연면적', v: +m.existing_py, c: '#0f766e', t: n(m.existing_py) + '평' });
    if (m.gfa_py) rows.push({ k: '개략 연면적', v: +m.gfa_py, c: '#b08d3f', t: n(m.gfa_py) + '평' });
    else if (it.avail_py) rows.push({ k: '임대가능', v: +it.avail_py, c: '#b08d3f', t: n(it.avail_py) + '평' });
    var html = '<section class="vsec"><h4>면적 <span class="mini">3만 평 기준</span></h4>';
    if (rows.length) html += vBar(rows);
    html += '<div class="vkv">';
    function rw(k, v, cls) { if (v) html += '<div class="vr2"><span>' + k + '</span><b class="' + (cls || '') + '">' + esc(v) + '</b></div>'; }
    rw('연면적', it.gfa);
    rw('대지', it.land);
    rw('임대 가능', it.avail ? it.avail + (it.avail_grade ? ' (' + it.avail_grade + ')' : '') : '미확인');
    rw('준공', it.built);
    rw('온도', it.temp);
    if (m.gfa_py) rw('개략 연면적', n(m.gfa_py) + '평 · 약 ' + (m.floors || '?') + '층 상당', '');
    if (m.verdict) rw('3만 평 대비', m.verdict + ' (' + (m.delta > 0 ? '+' : '') + n(m.delta) + '평)', m.delta >= 0 ? 'ok' : 'bad');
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
  function vSlideHTML(it) {
    var z = it.zone || {}, co = it.code || {}, m = it.mass || {};
    var full = vFull(it);
    var html = '<div class="vs-head"><span class="vs-no">' + esc(it.no) + '</span>' +
      '<span class="vs-tag" style="background:' + (it.track ? trackColor(it.track) : vTempColor(it.temp)) + '">' + esc(it.track ? trackName(it.track) : (it.temp || '온도 미확인')) + '</span>' +
      (full ? '<span class="vs-ok">3만 평 충족</span>' : (vNear(it) ? '<span class="vs-near">3만 평 조건부</span>' : '')) +
      '<span class="sp"></span><button type="button" class="mp-x" data-kclose aria-label="닫기">×</button></div>';
    html += '<h2 class="vs-t">' + esc(it.name) + '</h2>';
    html += '<div class="vs-loc">' + esc(it.address || '') + (it.jibun ? ' · ' + esc(it.jibun) : '') + '</div>';
    html += '<div class="vs-loc mini">핀 ' + (vValid(it) ? esc(it.prec || '좌표 확인') : '위치 미확인(좌표 없음)') + ' · 기준일 ' + esc(it.asof || VX.meta && VX.meta.built || '') + '</div>';
    html += '<div class="mp-scroll">';
    html += vMassHTML(it);
    html += vMassStudyHTML(it);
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
    html += '<section class="vsec"><h4>소유·임대인</h4><div class="vkv">';
    [['소유주체', it.owner], ['임대인', it.landlord], ['취득가', it.buy_price], ['취득시점', it.bought], ['임대차 유형', it.lease_type]].forEach(function (r) {
      if (r[1]) html += '<div class="vr2"><span>' + r[0] + '</span><b>' + esc(r[1]) + '</b></div>';
    });
    html += '</div></section>';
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
      (vValid(it) ? '<a class="mp-btn" target="_blank" rel="noopener noreferrer" href="https://map.kakao.com/link/map/' + encodeURIComponent(it.name) + ',' + it.lat + ',' + it.lng + '">카카오맵</a>' : '') +
      '</div>';
    return html;
  }
  function vIdx(no) { for (var i = 0; i < VITEMS.length; i++) if (String(VITEMS[i].no) === String(no)) return i; return -1; }

  /* 선택 강조 — 다른 핀은 흐리게 */
  function vDim(no) {
    Object.keys(KMAP.index).forEach(function (k) {
      var mk = KMAP.index[k]; if (!mk || !mk.__items) return;
      var on = mk.__items.some(function (a) { return a.t === 'vestas' && String(a.x.no) === String(no); });
      try { mk.setOpacity(!no || on ? 1 : 0.26); } catch (e) {}
    });
    (VIEW.pins || []).forEach(function (c) {
      var dm = c.getAttribute('data-map') || '';
      var on = dm === 'vestas:' + no;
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
    var panel = $('#mapDetail');
    if (panel) { panel.innerHTML = vSlideHTML(it); panel.classList.add('on'); }
    var mv = $('.mapview'); if (mv && window.innerWidth > 1080) mv.classList.add('vdetail');
    $$('[data-vrow]').forEach(function (b) { b.classList.toggle('sel', b.getAttribute('data-vrow') === String(it.no)); });
    var row = $('[data-vrow].sel'); if (row && row.scrollIntoView) { try { row.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    vDim(it.no);
    if (vValid(it)) { if (KMAP.ready) vFocus(it); else vFocusSvg(it); }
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

  /* ── 운영 ───────────────────────────────────────── */
  function viewOps() {
    var admin = M.isAdmin();
    var html = head('운영', '멤버·파트너·메일 접수·활동 이력. 계정과 이름은 이 화면에서만 바꿉니다.');
    html += '<div class="grid2"><div>';
    html += '<div class="panel"><header><h2>멤버</h2><span class="sp"></span><span class="muted">관리자: ' + esc(CFG.adminEmail) + '</span></header><div class="body">';
    html += '<table><thead><tr><th>이름</th><th>직함</th><th>메일</th><th>역할</th><th>초대</th></tr></thead><tbody>';
    M.members().forEach(function (m) {
      html += '<tr><td class="c-name">' + esc(m.name) + '</td><td>' + esc(m.title || '') + '</td>' +
        '<td class="mini">' + esc(m.email || '미등록') + '</td>' +
        '<td><span class="tag ' + (m.role === 'admin' ? 'tr' : '') + '">' + (m.role === 'admin' ? '관리자' : '멤버') + '</span></td>' +
        '<td>' + (m.email ? '<button class="btn sm line" data-copy="' + esc(m.email) + '">링크 복사</button>' : '<span class="mini">—</span>') + '</td></tr>';
    });
    html += '</tbody></table>';
    if (admin) {
      html += '<div class="sectitle">멤버 추가 / 초대 링크 발급 (메일 자동 발송 안 함)</div>' +
        '<div class="formgrid"><div class="field"><label>이름</label><input id="nmName" placeholder="예) 박태현"></div>' +
        '<div class="field"><label>회사 메일</label><input id="nmEmail" placeholder="name@naikorea.com"></div>' +
        '<div class="field wide"><button class="btn primary" id="addMemberBtn">등록하고 초대 링크 만들기</button></div></div>';
    }
    html += '</div></div>';

    html += '<div class="panel"><header><h2>외부 요청 대상</h2><span class="sp"></span><span class="muted">이름만 바꿔 끼울 수 있습니다</span></header><div class="body">';
    html += '<table><thead><tr><th>이름</th><th>구분</th><th>메일</th><th></th></tr></thead><tbody>';
    M.partners().forEach(function (p) {
      html += '<tr><td><input class="p-name" data-pid="' + esc(p.id) + '" value="' + esc(p.name) + '" style="width:100%;padding:7px 9px;border:1px solid #cfd7e2;border-radius:6px"></td>' +
        '<td>' + esc(p.kind) + '</td><td class="mini">' + esc(p.email || '미등록') + '</td>' +
        '<td><button class="btn sm line" data-psave="' + esc(p.id) + '">저장</button></td></tr>';
    });
    html += '</tbody></table><p class="mini" style="margin-top:10px">' + esc(CFG.outbound.note) + '</p></div></div>';

    html += '<div class="panel"><header><h2>메일 접수 → 검토 대기</h2><span class="sp"></span><span class="muted">' + esc(CFG.inbound.note) + '</span></header><div class="body">';
    html += '<textarea id="mailPaste" rows="5" placeholder="받은 메일 내용을 그대로 붙여넣으세요. (회사 / 지역 / 면적 / 시기 / 평당 임대료가 있으면 자동으로 읽습니다)" style="width:100%;padding:11px;border:1px solid #cfd7e2;border-radius:8px;font-size:14.5px"></textarea>';
    html += '<div style="margin-top:10px"><button class="btn primary sm" id="pasteBtn">검토 대기로 등록</button></div>';
    var inb = M.inbound();
    if (inb.length) {
      html += '<div class="sectitle">검토 대기 ' + inb.length + '건</div><table><thead><tr><th>회사</th><th>구분</th><th>권역</th><th>면적</th><th>상태</th><th></th></tr></thead><tbody>';
      inb.forEach(function (d) {
        html += '<tr><td class="c-name">' + esc(d.company || '미인식') + '<span class="sub">' + esc((d.subject || d.raw || '').slice(0, 70)) + '</span></td>' +
          '<td>' + esc(d.kind) + '</td><td>' + esc(d.region || '') + '</td><td>' + esc(d.area || '') + '</td>' +
          '<td><span class="tag ' + (d.status === '검토 대기' ? 'warn' : 'done') + '">' + esc(d.status) + '</span></td>' +
          '<td>' + (d.status === '검토 대기' ? '<button class="btn sm" data-confirm="' + esc(d.id) + '" data-kind="' + (d.kind === 'LM' ? 'lm' : 'tr') + '">확정</button> <button class="btn sm line" data-drop="' + esc(d.id) + '">제외</button>' : '<span class="mini">확정됨</span>') + '</td></tr>';
      });
      html += '</tbody></table>';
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

    html += '<div class="panel"><header><h2>데이터·서버</h2></header><div class="body mini" style="line-height:1.9">' +
      '스냅샷 기준 ' + esc(D.meta.as_of) + ' · ' + esc(D.meta.built) + '<br>' +
      '원본: ' + esc(D.meta.source) + '<br>' +
      '등록·활동 저장: 지금은 이 브라우저(localStorage). 멤버 간 공유는 서버(Mbl.gs) 배포 후.<br>' +
      '내보내기: CSV, 연락처 컬럼 없음</div></div>';
    html += '<div class="panel"><header><h2>내보내기</h2></header><div class="body">' +
      '<button class="btn line sm" data-csv="shippers">화주</button> <button class="btn line sm" data-csv="tr">TR</button> ' +
      '<button class="btn line sm" data-csv="props">물류 물건</button> <button class="btn line sm" data-csv="dev">개발·인허가</button> ' +
      '<button class="btn line sm" data-csv="mpl">부지</button> <button class="btn line sm" data-csv="lease">임대 리스팅</button></div></div>';
    html += '</div></div>';
    return html;
  }

  /* ── 드로어 ───────────────────────────────────────── */
  function typeLabel(t) {
    return ({ shippers: '화주', sites: '화주 센터', tr: 'TR', buys: '매입', props: '물류 물건', dev: '개발·인허가', lm: 'LM 물건', mpl: '후보 부지', lease: '임대 리스팅', request: '요청', vestas: '베스타스 임차 후보' })[t] || t;
  }
  function findItem(type, id) {
    if (type === 'request') return M.requests().filter(function (r) { return r.id === id; })[0];
    return M.all(type).filter(function (x) { return x.id === id; })[0];
  }
  function openDrawer(type, id) {
    if (type === 'vestas') { vOpen(id, { pan: true }); return; }
    var it = findItem(type, id);
    if (!it) { toast('건을 찾지 못했습니다.'); return; }
    $('#drawerTitle').textContent = it.company || it.name || it.title || it.id;
    var html = '<div style="margin-bottom:10px"><span class="tag">' + typeLabel(type) + '</span> ' +
      (it._local ? '<span class="tag local">직접 등록</span>' : '') +
      (M.isStale(it) ? ' <span class="tag warn">' + M.gapDays(it) + '일 미갱신</span>' : '') + '</div>';
    html += '<dl class="kv">';
    function row(k, v) { if (v) html += '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>'; }
    if (type === 'shippers') { row('업종', it.industry); row('구분', it.role); row('권역', it.region); row('사용 센터', it.centers); row('온도', it.temp); row('확장·부족 권역', it.expansion); }
    else if (type === 'tr' || type === 'buys') { row('접수번호', it.no); row('구분', it.deal); row('섹터', it.sector); row('고객사', it.company); row('권역', it.region); row('면적', it.area); row('임대료', it.rent); row('예산', it.price); row('입주 시기', it.timeline); row('접수일', it.created); row('상태', it.status); }
    else if (type === 'props' || type === 'lm' || type === 'mpl') { row('구분', it.sub); row('소재지', it.address); row('권역', it.region); row('규모', it.scale || py(it.size_py)); row('금액', it.price); row('소유·운용', it.amc || it.owner); row('용도지역', it.zone); row('상태', it.status); row('메모', it.notes); }
    else if (type === 'dev') { row('소재지', it.address); row('권역', it.region); row('용도지역', it.zone); row('주용도', it.use); row('단계', it.stage || it.status); row('건축허가일', it.permit); row('연면적', it.gfa || it.scale); row('대지면적', it.land); row('메모', it.notes); }
    else if (type === 'lease') { row('소재지', it.address); row('권역', it.region); row('온도', it.temp); row('임대 가능', py(it.avail)); row('임대료', money(it.rent)); row('상태', it.status); }
    else if (type === 'sites') { row('화주', it.co); row('소재지', it.address); row('규모', it.scale); row('상태', it.status); }
    else if (type === 'request') { row('연결 TR', it.trId); row('상태', it.status); row('회신 기한', it.due); row('내용', it.body); }
    if (type === 'request') {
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
    row('갱신', it.updated || it.created);
    row('담당', it.owner || '미지정');
    html += '</dl>';

    if (type === 'shippers') html += '<div class="sectitle">담당 · 인수인계</div><p class="mini">담당자가 비어 있으면 관리자(TFT 리드)가 배정합니다. 고객 담당자 이름·연락처는 화면에 표시하지 않습니다.</p>';

    if (type === 'tr' || type === 'buys') {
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

    html += '<div class="sectitle">활동 이력</div><ul class="timeline">';
    var acts = M.activityFor(it.id).slice(0, 10);
    if (!acts.length) html += '<li><b>기록 없음</b>이 건에 남아 있는 활동이 아직 없습니다.</li>';
    acts.forEach(function (a) { html += '<li><b>' + esc(a.ts.slice(0, 16).replace('T', ' ')) + ' · ' + esc(a.by) + '</b>' + esc(a.note || a.kind) + '</li>'; });
    html += '</ul>';

    $('#drawerBody').innerHTML = html;
    var foot = '<button class="btn line sm" data-touch="' + esc(type) + ':' + esc(it.id) + '">확인 표시</button>';
    if (type === 'tr' || type === 'buys') foot += '<button class="btn primary sm" data-makereq="' + esc(it.id) + '">요청서 만들기</button>';
    if (type === 'request') foot += '<button class="btn primary sm" data-reply="' + esc(it.id) + '">회신 기록</button>';
    if (it.address) foot += '<a class="btn line sm" target="_blank" rel="noopener" href="https://map.kakao.com/?q=' + encodeURIComponent(it.address) + '">카카오맵에서 열기</a>';
    $('#drawerFoot').innerHTML = foot;
    $('#drawer').classList.add('open');
  }
  function closeDrawer() { $('#drawer').classList.remove('open'); }

  /* ── 모달 · 등록 폼 ─────────────────────────────── */
  function openModal(title, body, foot) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = body;
    $('#modalFoot').innerHTML = foot || '';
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
        ['sub', '구분(LM·공실)', 0], ['scale', '규모', 0], ['rent', '임대료', 0], ['status', '상태', 0], ['notes', '메모', 1]]
    },
    dev: {
      title: '개발·인허가 건 등록', fields: [['name', '물건명', 1], ['address', '소재지', 1], ['region', '권역', 0],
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
    if (type === 'lm') { o.sub = o.sub || 'LM · 임대'; o.status = o.status || '확인 필요'; }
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
    var body = '<div class="formgrid">' +
      '<div class="field wide"><label>요청 제목</label><input id="rqTitle" value="' + esc('[요청] ' + (tr.company || '') + ' · ' + (tr.title || tr.region || '')) + '"></div>' +
      '<div class="field wide"><label>요청 내용</label><textarea id="rqBody" rows="5">' + esc('· 조건: ' + [tr.region, tr.area, tr.rent || tr.price, tr.timeline].filter(Boolean).join(' / ') + '\n· 요청사항: 위 조건에 맞는 물건·자료 회신 요청') + '</textarea></div>' +
      '<div class="field wide"><label>대상</label>' + partners.map(function (p) {
        return '<label style="display:block;font-weight:500;margin:4px 0"><input type="checkbox" name="rqP" value="' + esc(p.id) + '"> ' + esc(p.name) + ' <span class="mini">(' + esc(p.kind) + ')</span></label>';
      }).join('') + '</div>' +
      '<div class="field"><label>회신 기한</label><input id="rqDue" type="date"></div>' +
      '</div><div class="note">발송은 꺼져 있습니다. 지금 저장하면 <b>초안</b>으로 남고, 회신은 나중에 직접 기록합니다.</div>';
    openModal('외부 요청서 만들기', body, '<button class="btn line" data-close-modal>취소</button><button class="btn primary" data-savereq="' + esc(trId) + '">초안 저장</button>');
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

  /* ── 내보내기 ───────────────────────────────────── */
  var CSV_COLS = {
    shippers: [['company', '회사명'], ['industry', '업종'], ['role', '구분'], ['region', '권역'], ['centers', '사용센터수'], ['temp', '온도'], ['expansion', '확장·부족권역'], ['owner', '담당'], ['updated', '갱신일']],
    tr: [['no', '접수번호'], ['sector', '섹터'], ['company', '고객사'], ['region', '권역'], ['area', '면적'], ['rent', '임대료'], ['price', '예산'], ['timeline', '입주시기'], ['status', '상태'], ['owner', '담당'], ['created', '접수일']],
    props: [['name', '물건명'], ['address', '소재지'], ['region', '권역'], ['sub', '구분'], ['scale', '규모'], ['status', '상태'], ['owner', '담당'], ['updated', '갱신일']],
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
  var current = 'home';
  function render(keepScroll) {
    var h = (location.hash || '#home').replace('#', '');
    current = NAV.filter(function (t) { return t.id === h; })[0] ? h : 'home';
    renderTabs(current);
    var y = window.scrollY;
    if (current === 'home') view.innerHTML = viewHome();
    else if (current === 'shippers') view.innerHTML = viewShippers();
    else if (current === 'tr') view.innerHTML = viewTR();
    else if (current === 'lm') view.innerHTML = viewLM();
    else if (current === 'dev') view.innerHTML = viewDev();
    else if (current === 'mpl') view.innerHTML = viewMPL();
    else if (current === 'map') view.innerHTML = viewMap();
    else if (current === 'market') view.innerHTML = viewMarket();
    else if (current === 'review') view.innerHTML = viewReview();
    else if (current === 'requests') view.innerHTML = viewRequests();
    else view.innerHTML = viewOps();
    wire();
    document.body.classList.toggle('mapmode', current === 'map');
    var kk = $('#nblKMap');
    if (kk) { VIEW.svg = null; VIEW.g = null; VIEW.pins = []; VIEW.labels = null; kmapInit(kk); }
    else {
      var mp = $('#nblMap');
      if (mp) initSVGMap(mp);
      else { VIEW.svg = null; VIEW.g = null; VIEW.pins = []; VIEW.labels = null; }
    }
    if (current === 'map' && F.mapbox) {
      var bx = F.mapbox; F.mapbox = null;
      setTimeout(function () { if (!bx) return; if (KMAP.ready) kmapRegion(bx); else mapFitBox(bx); }, 160);
    }
    if (current === 'map' && F.pendingCand) {
      var pc = F.pendingCand; F.pendingCand = '';
      setTimeout(function () { vOpen(pc, { pan: true }); }, 200);
    }
    window.scrollTo(0, keepScroll ? y : 0);
  }

  function wire() {
    bindSearch(render);
    var lq = $('#lq');
    if (lq) lq.addEventListener('input', function () { F.mq = lq.value; F.lpage = 1; render(true); });
    var lreg = $('#lregion'); if (lreg) lreg.onchange = function () { F.lregion = lreg.value; F.lpage = 1; render(true); };
    var lver = $('#lverdict'); if (lver) lver.onchange = function () { F.lverdict = lver.value; F.lpage = 1; render(true); };
    var region = $('#region'); if (region) region.onchange = function () { F.region = region.value; render(true); };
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
          if (KMAP.ready && KMAP.items.length) kmapFit();
        }, 550);
      });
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
    var t = e.target.closest('[data-open],[data-new],[data-trtab],[data-lmtab],[data-layer],[data-mplgroup],[data-mz],[data-close-drawer],[data-close-modal],[data-touch],[data-makereq],[data-save],[data-savereq],[data-reply],[data-savereply],[data-mtype],[data-mact],[data-mrow],[data-mmore],[data-kclose],[data-kopen],[data-kcopy],[data-mside],[data-mlayerall],[data-vrow],[data-vmode],[data-vgo],[data-vsum],[data-vprev],[data-vnext],[data-mlayer],[data-vunfold],[data-solo],[data-mlayersolo],[data-lmode],[data-lcond],[data-ltrack],[data-lsort],[data-lpage],[data-lopen],[data-rentx],[data-mrent],[data-mkrow],[data-mkmap],[data-mkmonth],[data-rv],[data-hmkt]');
    if (!t) return;
    if (t.hasAttribute('data-solo')) { soloLayer(t.getAttribute('data-solo')); return; }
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
    if (t.hasAttribute('data-lopen')) { F.pendingCand = t.getAttribute('data-lopen'); F.lmode = false; render(); return; }
    if (t.hasAttribute('data-rentx')) { F.rentopen = !F.rentopen; var re = $('#mRent'); if (re) re.classList.toggle('hide', !F.rentopen); t.classList.toggle('on', F.rentopen); return; }
    if (t.hasAttribute('data-mrent')) { F.mkregion = t.getAttribute('data-mrent'); F.lmode = false; location.hash = '#market'; return; }
    if (t.hasAttribute('data-mkrow')) { F.mkregion = (F.mkregion === t.getAttribute('data-mkrow')) ? '' : t.getAttribute('data-mkrow'); render(true); return; }
    if (t.hasAttribute('data-mkmap')) {
      var mrn = F.mkregion;
      var rr = (MK.regions || []).filter(function (x) { return x.name === mrn; })[0];
      F.mapbox = rr ? rr.box : null; F.lmode = false; location.hash = '#map'; return;
    }
    if (t.hasAttribute('data-mkmonth')) { F.mkmonth = t.getAttribute('data-mkmonth'); render(true); return; }
    if (t.hasAttribute('data-hmkt')) {
      F.hmkopen = !F.hmkopen;
      var hb = $('#hmkBody');
      if (hb) hb.classList.toggle('hide', !F.hmkopen);
      t.textContent = F.hmkopen ? '접기' : '펼치기';
      return;
    }
    if (t.hasAttribute('data-rv')) { F.rv = t.getAttribute('data-rv'); render(true); return; }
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
      F.vmode = t.getAttribute('data-vmode') === 'vestas' ? 'vestas' : '';
      var sd0 = $('#mapSide');
      if (sd0) sd0.classList.toggle('vmode', F.vmode === 'vestas');
      var mv0 = $('.mapview'); if (mv0) mv0.classList.toggle('vlist', F.vmode === 'vestas');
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
      F.vmode = 'vestas';
      var sd1 = $('#mapSide'); if (sd1) { sd1.classList.add('vmode'); sd1.classList.add('open'); }
      var mv1 = $('.mapview'); if (mv1) mv1.classList.add('vlist');
      $$('[data-vmode]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-vmode') === 'vestas'); });
      try { KMAP.map && KMAP.map.relayout(); } catch (e3) {}
      return;
    }
    if (t.hasAttribute('data-mlayer')) {
      var ml = t.getAttribute('data-mlayer');
      if (ml === 'sites') { var on = !(MAP_LAYERS.dev || MAP_LAYERS.mpl); MAP_LAYERS.dev = on; MAP_LAYERS.mpl = on; }
      else MAP_LAYERS[ml] = !MAP_LAYERS[ml];
      kmapUpdate();
      return;
    }
    if (t.hasAttribute('data-mlayerall')) {
      var every = KLAYER.every(function (L) { return MAP_LAYERS[L.k]; });
      KLAYER.forEach(function (L) { MAP_LAYERS[L.k] = !every; });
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
      return;
    }
    if (t.hasAttribute('data-mrow')) { var mr = t.getAttribute('data-mrow').split(':'); kmapSelect(mr[0], mr.slice(1).join(':'), { pan: true }); return; }
    if (t.hasAttribute('data-mmore')) { KMAP.limit = KMAP.items.length; kmapRenderList(); return; }
    if (t.hasAttribute('data-kclose')) { kmapCloseDetail(); return; }
    if (t.hasAttribute('data-kopen')) { var ko = t.getAttribute('data-kopen').split(':'); openDrawer(ko[0], ko.slice(1).join(':')); return; }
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
    if (t.hasAttribute('data-open')) { var p = t.getAttribute('data-open').split(':'); openDrawer(p[0], p.slice(1).join(':')); return; }
    if (t.hasAttribute('data-new')) {
      var ty = t.getAttribute('data-new');
      if (ty === 'request') { openMakeReq(''); return; }
      openNew(ty); return;
    }
    if (t.hasAttribute('data-trtab')) { F.tab = t.getAttribute('data-trtab'); F.sector = ''; render(true); return; }
    if (t.hasAttribute('data-lmtab')) { F.tab = t.getAttribute('data-lmtab'); F.region = ''; F.temp = ''; render(true); return; }
    if (t.hasAttribute('data-layer')) {
      var k = t.getAttribute('data-layer'); MAP_LAYERS[k] = !MAP_LAYERS[k];
      if (current === 'map') { kmapUpdate(); } else { render(true); }
      return;
    }
    if (t.hasAttribute('data-mplgroup')) { F.tab = F.tab === t.getAttribute('data-mplgroup') ? '' : t.getAttribute('data-mplgroup'); render(true); return; }
    if (t.hasAttribute('data-close-drawer')) { closeDrawer(); return; }
    if (t.hasAttribute('data-close-modal')) { closeModal(); return; }
    if (t.hasAttribute('data-touch')) {
      var q = t.getAttribute('data-touch').split(':');
      M.touch(q[0], q.slice(1).join(':'), ($('#drawerTitle').textContent || ''), '확인 표시');
      toast('확인으로 기록했습니다.'); openDrawer(q[0], q.slice(1).join(':')); return;
    }
    if (t.hasAttribute('data-makereq')) { openMakeReq(t.getAttribute('data-makereq')); return; }
    if (t.hasAttribute('data-save')) { saveNew(t.getAttribute('data-save')); return; }
    if (t.hasAttribute('data-savereq')) {
      var trId = t.getAttribute('data-savereq');
      var partners = $$('#modalBody input[name=rqP]:checked').map(function (i) { return i.value; });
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
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && KMAP.selected) kmapCloseDetail();
  });

  $('#logoutBtn').onclick = function () { M.logout(); location.href = 'index.html'; };
  window.addEventListener('hashchange', function () { render(); });
  $('#who').innerHTML = '<b>' + esc(M.me().name) + '</b> ' + esc(M.me().title || '') + ' · ' + esc(M.me().role === 'admin' ? '관리자' : '멤버');
  $('#topTag').textContent = CFG.tagline;
  render();
})();
