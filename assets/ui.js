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
  var F = { q: '', region: '', sector: '', stage: '', temp: '', mine: false, sort: 'updated', tab: '' };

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
      shippers: M.all('shippers').length,
      tr: M.all('tr').length + M.all('buys').length,
      lm: M.all('lm').length,
      lease: M.all('lease').length,
      props: M.all('props').length,
      dev: M.all('dev').length,
      mpl: M.all('mpl').length,
      req: M.requests().length
    };
  }
  var NAV = [
    { id: 'home', label: '홈', hash: '#home' },
    { id: 'shippers', label: '화주 고객', hash: '#shippers', cnt: 'shippers' },
    { id: 'tr', label: 'TR·매입 수요', hash: '#tr', cnt: 'tr' },
    { id: 'lm', label: '물류 물건(LM)', hash: '#lm', cnt: 'props' },
    { id: 'dev', label: '개발·인허가', hash: '#dev', cnt: 'dev' },
    { id: 'mpl', label: '물류 가능 부지', hash: '#mpl', cnt: 'mpl' },
    { id: 'map', label: '지도', hash: '#map' },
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
      kpi('화주 고객', n(M.all('shippers').filter(isCuratedShipper).length), '리멤버 명함 ' + n(c.shippers - M.all('shippers').filter(isCuratedShipper).length) + ' 별도', 'gold') +
      kpi('TR·매입 수요', n(c.tr), '접수 ' + n(M.all('tr').length) + ' · 매입 ' + n(M.all('buys').length), 'blue') +
      kpi('물류 물건', n(c.props), 'LM ' + n(c.lm) + ' · 임대 리스팅 ' + n(c.lease), 'green') +
      kpi('개발·인허가', n(c.dev), '착공 전 · 공사중', 'amber') +
      kpi('물류 가능 부지', n(c.mpl), '대지 3,000평 이상 후보', '') +
      kpi('내 담당', n(mine.length), '등록·관리 중인 건', '') +
      '</div>';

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
    var html = head('화주 고객', '화주별 업종·권역·사용 센터·확장 계획. 담당과 최근 활동으로 관리 상태를 봅니다.',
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
    var html = head('TR · 매입 수요', '임차 니즈(TR)와 매입 수요. 각 건에서 외부 요청서를 만들고 회신을 기록합니다.',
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

  /* ── 지도 ───────────────────────────────────────────
     확대·축소·이동(휠·핀치·드래그)·초기화가 되는 지도로 개편 (2026-12-11).
     지도는 외부 API 없이 한국 SVG 한 장 위에 점을 찍습니다. 점·해안선·라벨을 모두
     같은 변환 그룹(mapView) 안에 두므로 확대해도 좌표가 어긋나지 않습니다.
     점의 크기·라벨 글자는 줌 배율의 역수를 곱해 화면에서 항상 같은 크기로 보이게 합니다. */
  var MAP_LAYERS = { props: true, sites: true, dev: false, mpl: false, tr: true };
  var MAP_W = 1000, MAP_H = 1180, MAP_KMAX = 10;
  var VIEW = {
    k: 1, tx: 0, ty: 0, svg: null, g: null, pins: [], labels: null,
    dotsAt: 0, scaleAt: 0, moved: false, suppress: false, anim: 0,
    ptrs: {}, pd: 0, pm: null, lx: 0, ly: 0, ox: 0, oy: 0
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

  /* ── 지도 조작 ───────────────────────────────────── */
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
  /* 점·라벨은 줌 배율의 역수를 곱해 화면 크기를 일정하게 유지합니다. */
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
  /* 화면 좌표(clientX·clientY)를 기준으로 배율을 바꿉니다 — 커서 아래 지점이 고정됩니다. */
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
        /* 포인터 캡처를 잡으면 click 이 svg 로 갑니다 — 짧은 탭은 여기서 직접 엽니다. */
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
  function initMap(svg) {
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
    var circles = pts.map(function (p) {
      var xy = project(p.x.lat, p.x.lng);
      var label = p.x.name || p.x.company || p.x.title || '';
      return '<circle class="mappin" cx="' + xy[0].toFixed(1) + '" cy="' + xy[1].toFixed(1) + '" r="9" fill="' + p.c + '" fill-opacity=".85" stroke="#fff" stroke-width="1" vector-effect="non-scaling-stroke"' +
        ' data-map="' + esc(p.t) + ':' + esc(p.x.id) + '" data-name="' + esc(label) + '" data-region="' + esc(p.x.region || '') + '"></circle>';
    }).join('');
    var legend = o.mini ? '' : '<div class="maplg">' +
      '<span><i style="background:#2f6fed"></i>물류 물건 ' + n(M.all('props').filter(function (x) { return x.lat; }).length) + '</span>' +
      '<span><i style="background:#f97316"></i>화주 사용센터 ' + n(M.all('sites').filter(function (x) { return x.lat; }).length) + '</span>' +
      '<span><i style="background:#0ea5e9"></i>TR 수요 ' + n(M.all('tr').filter(function (x) { return x.lat; }).length) + '</span>' +
      '<span><i style="background:#8b5cf6"></i>개발·인허가 ' + n(M.all('dev').filter(function (x) { return x.lat; }).length) + '</span>' +
      '<span><i style="background:#65a30d"></i>부지 ' + n(M.all('mpl').filter(function (x) { return x.lat; }).length) + '</span>' +
      '</div>';
    var labels = '<g id="mapLabels" fill="#6d8299" font-size="19" font-weight="700" text-anchor="middle" opacity=".55">' +
      (window.NBL_KOREA_LABELS || []).filter(function (l) { return ['서울', '인천', '세종'].indexOf(l.n) < 0; }).map(function (l) {
        var dy = l.n === '경기' ? -26 : 0;
        return '<text x="' + l.x + '" y="' + (l.y + dy) + '">' + esc(l.n) + '</text>';
      }).join('') + '</g>';
    var ctl = o.mini ? '' : '<div class="mapctl" role="group" aria-label="지도 확대·축소·초기화">' +
      '<button type="button" class="mapbtn" data-mz="in" title="확대" aria-label="확대">＋</button>' +
      '<button type="button" class="mapbtn" data-mz="out" title="축소" aria-label="축소">−</button>' +
      '<button type="button" class="mapbtn" data-mz="reset" title="처음 위치로 (전국)" aria-label="초기화">⟲</button>' +
      '</div>' +
      '<div class="mapz" id="mapz" aria-live="off">100%</div>';
    return '<div class="mapbox">' +
      '<div class="mapstage">' +
      '<svg id="nblMap" viewBox="0 0 1000 1180" preserveAspectRatio="xMidYMid meet" tabindex="0" role="application"' +
      ' aria-label="전국 물류 물건·화주 센터·TR 수요·개발 인허가·후보 부지 지도. 휠이나 핀치로 확대·축소하고 끌어서 이동합니다.">' +
      '<rect x="-4000" y="-4000" width="9000" height="9000" fill="#dfeaf4"/>' +
      '<g id="mapView">' +
      '<g fill="#ffffff" stroke="#7791a8" stroke-width="1.7" stroke-linejoin="round">' + paths + '</g>' +
      '<g>' + circles + '</g>' +
      labels +
      '</g></svg>' + ctl +
      '</div>' + legend + '</div>';
  }
  function viewMap() {
    var html = head('지도', '물류 물건·화주 사용센터·TR 수요·개발 인허가·후보 부지를 한 장에 겹쳐 봅니다.');
    html += '<div class="tools">' +
      '<select id="mapRegion" title="권역으로 이동">' + MAP_REGIONS.map(function (r) {
        return '<option value="' + r.v + '"' + (r.v === (F.mregion || '') ? ' selected' : '') + '>' + r.n + '</option>';
      }).join('') + '</select>' +
      layerChip('props', '물류 물건') + layerChip('sites', '화주 사용센터') + layerChip('tr', 'TR 수요') +
      layerChip('dev', '개발·인허가') + layerChip('mpl', '후보 부지') +
      '<span class="sp"></span><span class="mini">점 ' + n(mapPoints().length) + '개 · 휠·핀치 확대 · 끌어서 이동 · 점을 누르면 상세</span></div>';
    html += '<div class="panel"><div class="body">' + mapSVG({}) + '</div></div>';
    return html;
  }
  function layerChip(k, label) {
    return '<button class="chip ' + (MAP_LAYERS[k] ? 'on' : '') + '" data-layer="' + k + '">' + label + '</button>';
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
    return ({ shippers: '화주', sites: '화주 센터', tr: 'TR', buys: '매입', props: '물류 물건', dev: '개발·인허가', lm: 'LM 물건', mpl: '후보 부지', lease: '임대 리스팅', request: '요청' })[t] || t;
  }
  function findItem(type, id) {
    if (type === 'request') return M.requests().filter(function (r) { return r.id === id; })[0];
    return M.all(type).filter(function (x) { return x.id === id; })[0];
  }
  function openDrawer(type, id) {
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
    else if (current === 'requests') view.innerHTML = viewRequests();
    else view.innerHTML = viewOps();
    wire();
    var mp = $('#nblMap');
    if (mp) initMap(mp);
    else { VIEW.svg = null; VIEW.g = null; VIEW.pins = []; VIEW.labels = null; }
    window.scrollTo(0, keepScroll ? y : 0);
  }

  function wire() {
    bindSearch(render);
    var region = $('#region'); if (region) region.onchange = function () { F.region = region.value; render(true); };
    var sector = $('#sector'); if (sector) sector.onchange = function () { F.sector = sector.value; render(true); };
    var stage = $('#stage'); if (stage) stage.onchange = function () { F.stage = stage.value; render(true); };
    var temp = $('#temp'); if (temp) temp.onchange = function () { F.temp = temp.value; render(true); };
    var mreg = $('#mapRegion');
    if (mreg) mreg.onchange = function () {
      F.mregion = mreg.value;
      var r = MAP_REGIONS.filter(function (x) { return x.v === mreg.value; })[0];
      if (!r || !r.box) mapReset(); else mapFitBox(r.box);
    };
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
    var t = e.target.closest('[data-open],[data-new],[data-trtab],[data-lmtab],[data-layer],[data-mplgroup],[data-mz],[data-close-drawer],[data-close-modal],[data-touch],[data-makereq],[data-save],[data-savereq],[data-reply],[data-savereply]');
    if (!t) return;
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
    if (t.hasAttribute('data-layer')) { var k = t.getAttribute('data-layer'); MAP_LAYERS[k] = !MAP_LAYERS[k]; render(true); return; }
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
    mapResizeT = setTimeout(function () { if (VIEW.g) { mapPaint(); mapPaintPins(true); } }, 120);
  });

  $('#logoutBtn').onclick = function () { M.logout(); location.href = 'index.html'; };
  window.addEventListener('hashchange', function () { render(); });
  $('#who').innerHTML = '<b>' + esc(M.me().name) + '</b> ' + esc(M.me().title || '') + ' · ' + esc(M.me().role === 'admin' ? '관리자' : '멤버');
  $('#topTag').textContent = CFG.tagline;
  render();
})();
