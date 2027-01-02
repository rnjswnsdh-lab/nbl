/* =========================================================================
   NBL — 데이터 계층
   -------------------------------------------------------------------------
   · 스냅샷(data/nbl_data.js) 은 읽기 전용. 등록·활동은 브라우저 저장소에 쌓입니다.
   · 서버(Mbl.gs) 연결 시 같은 구조를 그대로 주고받도록 필드를 맞춰 두었습니다.
   · 필드 규격은 사내 통합 물건 DB(assets / investors / lois)와 호환됩니다.
   ========================================================================= */
(function () {
  'use strict';
  var CFG = window.NBL_CONFIG || {};
  var KEY = 'mbl:v1';
  var SNAP = window.NBL_DATA || { meta: {}, shippers: [], sites: [], tr: [], buys: [], props: [], dev: [], lm: [], mpl: [], lease: [] };
  /* 통합 DB 회의록에서 가져온 항목(별도 파일) — 스냅샷은 그대로 두고 읽기 전용으로 합쳐 봅니다. */
  var IMP = window.NBL_IMPORT || { meta: {}, meetings: [], items: [], pending: [] };

  var S = {
    session: null,
    members: (CFG.members || []).slice(),
    partners: (CFG.partners || []).slice(),
    records: { tr: [], buys: [], shippers: [], lm: [], mpl: [], dev: [], requests: [], inbound: [] },
    activity: [],
    /* ── 비공개 계층 (공개 저장소에 올리지 않습니다) ─────────────
       contacts : 개인 컨택 포인트. 1행 = 담당자 1명.
       assign   : 업체별 담당 배정. { 'shippers:<id>': ['박태현', ...] }
       acts     : 미팅·통화·메일 활동 기록(결과·다음 액션·다음 날짜).        */
    contacts: [],
    assign: {},
    acts: [],
    /* 자문사·NAI LM 담당자 (비공개) — 리멤버 명함첩·통합 DB에서 주소록으로 끌어온 목록 */
    advisors: [],
    advisorMeta: {},
    /* 서버(게이트) 자동 로드 기록 — 언제·몇 건을 서버에서 받았는지. 값 자체는 위 contacts·advisors 에 합쳐 둡니다. */
    serverMeta: {},
    /* 스냅샷 건의 수정값(확장·부족 권역·메모 등) — 원본 파일은 그대로 두고 여기서 덮어씁니다. */
    override: {}
  };

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function nowIso() { return new Date().toISOString(); }
  function uid(p) { return (p || 'loc') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o.session) S.session = o.session;
        if (o.members) S.members = o.members;
        if (o.partners) S.partners = o.partners;
        if (o.records) Object.keys(S.records).forEach(function (k) { if (Array.isArray(o.records[k])) S.records[k] = o.records[k]; });
        if (Array.isArray(o.activity)) S.activity = o.activity;
        if (Array.isArray(o.contacts)) S.contacts = o.contacts;
        if (o.assign && typeof o.assign === 'object') S.assign = o.assign;
        if (Array.isArray(o.acts)) S.acts = o.acts;
        if (o.override && typeof o.override === 'object') S.override = o.override;
        if (Array.isArray(o.advisors)) S.advisors = o.advisors;
        if (o.advisorMeta && typeof o.advisorMeta === 'object') S.advisorMeta = o.advisorMeta;
        if (o.serverMeta && typeof o.serverMeta === 'object') S.serverMeta = o.serverMeta;
      }
    } catch (e) { /* 저장소가 막혀 있으면 스냅샷만으로 동작 */ }
    return S;
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        session: S.session, members: S.members, partners: S.partners, records: S.records, activity: S.activity.slice(0, 800),
        contacts: S.contacts, assign: S.assign, acts: S.acts.slice(0, 1200), override: S.override, advisors: S.advisors, advisorMeta: S.advisorMeta,
        serverMeta: S.serverMeta
      }));
    } catch (e) { /* noop */ }
  }

  /* ── 계정 ───────────────────────────────────────────── */
  function memberByEmail(email) {
    var e = String(email || '').trim().toLowerCase();
    if (!e) return null;
    for (var i = 0; i < S.members.length; i++) if (String(S.members[i].email || '').toLowerCase() === e) return S.members[i];
    return null;
  }
  function memberByName(name) {
    var n = String(name || '').replace(/\s/g, '');
    for (var i = 0; i < S.members.length; i++) if (String(S.members[i].name || '').replace(/\s/g, '') === n) return S.members[i];
    return null;
  }
  function login(name, email, code) {
    name = String(name || '').trim();
    email = String(email || '').trim().toLowerCase();
    if (!name) return { ok: false, error: '이름을 입력해 주세요.' };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: '회사 메일 주소를 정확히 입력해 주세요.' };
    if (CFG.mailDomain && email.split('@')[1] !== CFG.mailDomain) {
      return { ok: false, error: 'NAI 메일(@' + CFG.mailDomain + ')로만 들어올 수 있습니다.' };
    }
    if (CFG.accessCode && String(code || '').trim() !== CFG.accessCode) return { ok: false, error: '접속코드가 맞지 않습니다.' };
    var m = memberByEmail(email);
    if (!m) {
      var byName = memberByName(name);
      if (byName && !byName.email) {
        /* 관리자가 초대 자리만 만들어 둔 멤버 — 첫 로그인에서 본인 메일을 묶습니다. */
        byName.email = email;
        m = byName;
      } else if (byName && byName.email) {
        return { ok: false, error: '이 이름은 이미 다른 메일로 등록되어 있습니다. 관리자에게 문의해 주세요.' };
      } else {
        return { ok: false, error: '등록되지 않은 계정입니다. 관리자에게 초대를 요청해 주세요.' };
      }
    }
    if (m.role !== 'admin' && String(m.name).replace(/\s/g, '') !== name.replace(/\s/g, '')) {
      return { ok: false, error: '이 메일은 ' + m.name + ' 님 계정입니다. 이름을 확인해 주세요.' };
    }
    S.session = { name: m.name, title: m.title || '', email: m.email, role: m.role, at: nowIso() };
    setPreview(false);
    log('login', '-', m.name, '접속');
    save();
    return { ok: true, member: m };
  }
  function logout() {
    setPreview(false);
    S.session = null; save();
    /* 접속 게이트 인증 기록까지 비웁니다 — 나가면 게이트 인증 화면부터 다시 시작합니다. */
    try { localStorage.removeItem(GATE_KEY); } catch (e) { /* noop */ }
  }
  /* ── 관리자 「일반 모드 미리보기」 (2026-12-22) ─────────────────────
     · 실제 로그인 세션(S.session · localStorage)과 게이트 토큰은 절대 바꾸지 않고,
       미리보기 중에만 권한 판정(isAdmin)과 표시 주체(me)를 일반 멤버 기준으로 바꿉니다.
     · 상태는 sessionStorage 'nbl_preview_member' 에만 둡니다 — 탭을 닫으면 사라지고,
       새로 고침해도 실제 관리자 세션(localStorage)은 그대로라 언제든 관리자로 복귀합니다.
     · 실제 세션이 관리자가 아니면 미리보기는 항상 꺼진 것으로 봅니다(멤버 계정에는 노출 안 됨). */
  var PREVIEW_KEY = 'nbl_preview_member';
  var previewFlag = false;
  try { previewFlag = sessionStorage.getItem(PREVIEW_KEY) === '1'; } catch (e) { previewFlag = false; }
  function realAdmin() { return !!(S.session && S.session.role === 'admin'); }
  function isPreview() { return previewFlag && realAdmin(); }
  function setPreview(on) {
    previewFlag = realAdmin() && !!on;
    try {
      if (previewFlag) sessionStorage.setItem(PREVIEW_KEY, '1');
      else sessionStorage.removeItem(PREVIEW_KEY);
    } catch (e) { /* 저장소 차단 시 메모리 상태만 */ }
    return previewFlag;
  }
  function previewMember() {
    for (var i = 0; i < S.members.length; i++) if (S.members[i] && S.members[i].role !== 'admin') return S.members[i];
    return null;
  }
  /* 미리보기 중 지금의 주체 — 실제로는 관리자지만 일반 멤버(첫 멤버)의 자격으로 봅니다. */
  function eff() {
    if (!isPreview()) return S.session;
    var m = previewMember();
    return m ? { name: m.name, title: m.title || '', email: m.email || '', role: 'member' } : { name: '', title: '', email: '', role: 'member' };
  }
  function myName() { var w = eff(); return (w && w.name) || ''; }
  function myEmail() { var w = eff(); return (w && w.email) || ''; }
  function realMe() { return S.session; }
  function me() {
    if (!isPreview()) return S.session;
    var e = eff();
    return { name: e.name || '일반 멤버', title: e.title || '', email: e.email || '', role: 'member', preview: true };
  }
  function isAdmin() { return realAdmin() && !isPreview(); }
  function members() { return S.members; }
  function addMember(email, name, title) {
    email = String(email || '').trim().toLowerCase();
    if (!email || !name) return { ok: false, error: '이름과 메일을 모두 입력해 주세요.' };
    if (memberByEmail(email)) return { ok: false, error: '이미 등록된 메일입니다.' };
    var m = memberByName(name);
    if (m) { m.email = email; m.title = title || m.title; }
    else S.members.push({ name: name, title: title || '', email: email, role: 'member' });
    log('member', '-', name, '멤버 초대 링크 발급(메일 발송 안 함)');
    save();
    return { ok: true };
  }
  function inviteLink(email) {
    var base = location.href.replace(/[^/]*$/, '') + 'index.html';
    return base + '?invite=' + encodeURIComponent(email);
  }

  /* ── 활동 기록 ───────────────────────────────────────── */
  function log(kind, target, label, note) {
    var who = eff() || { name: '시스템', email: '' };
    S.activity.unshift({ id: uid('act'), ts: nowIso(), by: who.name, byEmail: who.email, kind: kind, target: target || '-', label: label || '', note: note || '' });
    if (S.activity.length > 800) S.activity.length = 800;
  }
  function activity() { return S.activity; }
  function activityFor(targetId) { return S.activity.filter(function (a) { return a.target === targetId; }); }
  function lastTouch(item) {
    var best = item.updated || item.created || '';
    activityFor(item.id).forEach(function (a) { if (a.ts.slice(0, 10) > best) best = a.ts.slice(0, 10); });
    return best;
  }
  function gapDays(item) {
    var t = lastTouch(item);
    if (!t) return null;
    var d = (new Date(today()) - new Date(t)) / 86400000;
    return isFinite(d) ? Math.floor(d) : null;
  }
  /* 2027-01-02 A안(준오님 확정) — 30일 '미갱신' 경고는 실제 영업 활동 기록(TR·매입·화주)에만 남깁니다.
     물건·부지·개발·임대 리스팅 같은 정적 기준 데이터는 초기 적재일 기준일(as-of)만 조용히 표시합니다.
     · 활동 신호: 활동 기록(S.acts: 미팅·통화·메일·자료·기타) · 활동 이력 로그(S.activity) · 컨택 기준일(c.asOf)
     · 스냅샷의 updated/created(초기 적재일)는 경고 근거로 쓰지 않습니다. */
  var ACTIVITY_RECORD_TYPES = { shippers: 1, tr: 1, buys: 1 };
  function isActivityType(t) { return !!ACTIVITY_RECORD_TYPES[String(t || '')]; }
  function isActivityRecord(item) { return !!(item && ACTIVITY_RECORD_TYPES[String(item._type || '')]); }
  function asOfDate(item) { return (item && (item.updated || item.created)) || ''; }
  function gapOfDate(t) {
    if (!t) return null;
    var d = (new Date(today()) - new Date(t)) / 86400000;
    return isFinite(d) ? Math.floor(d) : null;
  }
  function lastActivityTouch(item) {
    if (!item) return '';
    var best = '', id = String(item.id), ent = String(item._type || '');
    S.acts.forEach(function (a) {
      if (String(a.entId) !== id || !a.date) return;
      if (ent && a.ent && a.ent !== ent) return;
      if (a.date > best) best = a.date;
    });
    activityFor(item.id).forEach(function (a) {
      var t = String(a.ts || '').slice(0, 10);
      if (t > best) best = t;
    });
    S.contacts.forEach(function (c) {
      if (c.deleted || String(c.entId) !== id || !c.asOf) return;
      if (ent && c.ent && c.ent !== ent) return;
      if (c.asOf > best) best = c.asOf;
    });
    return best;
  }
  function activityGapDays(item) { return gapOfDate(lastActivityTouch(item)); }
  function isStale(item) {
    if (!isActivityRecord(item)) return false;
    var g = activityGapDays(item);
    return g !== null && g >= (CFG.gapDays || 30);
  }

  /* ── 목록 ───────────────────────────────────────────── */
  function withMeta(list, type) {
    return (list || []).map(function (x) {
      var y = {};
      for (var k in x) y[k] = x[k];
      y._type = type;
      y._local = !!x._local;
      var ov = S.override[type + ':' + x.id];
      if (ov) { for (var o in ov) y[o] = ov[o]; y._edited = true; }
      return y;
    });
  }
  function patchEntity(ent, id, patch) {
    if (!S.session) return { ok: false, error: '로그인이 필요합니다.' };
    if (!canEditEntity(ent, id)) return { ok: false, error: ent === 'shippers' ? '로그인이 필요합니다.' : '배정된 담당자 또는 관리자만 수정할 수 있습니다.' };
    var k = ent + ':' + id;
    S.override[k] = S.override[k] || {};
    Object.keys(patch).forEach(function (f) { S.override[k][f] = patch[f]; });
    S.override[k]._by = myName(); S.override[k]._at = today();
    log('entity:update', id, String(id), Object.keys(patch).join(', ') + ' 수정');
    save();
    return { ok: true };
  }
  function imported(type) {
    return (IMP.items || []).filter(function (x) { return x.type === type; }).map(function (x) {
      var y = {};
      for (var k in x) y[k] = x[k];
      y._type = type;
      y._imported = true;
      if (!y.name) y.name = x.title;
      if (!y.notes) y.notes = x.memo;
      return y;
    });
  }
  /* KB 물건 — 물류 물건(props) 중 KB자산운용·KB부동산신탁이 운용·소개·매도 주체인 건만 따로
     모읍니다. 레코드는 props 그대로라 상세·수정도 props 쪽에서 합니다(_type 은 'props' 유지). */
  function kbOwnerOf(x) {
    var s = String((x && x.amc) || '') + ' ' + String((x && x.intro) || '') + ' ' + String((x && x.owner) || '');
    if (/KB자산운용|KB부동산신탁|KB물류펀드|KB운용/.test(s)) return true;
    /* 매도 주체만 KB인 건(신탁재산 정리 건)도 'KB 물건'으로 봅니다. */
    return /KB자산운용|KB부동산신탁|KB물류펀드/.test(String((x && x.notes) || ''));
  }
  /* 2026-12-25 지시 — KB자산운용 소개 물건(KB 물건)은 일반 모드에서 보이지 않습니다.
     관리자 모드(isAdmin() === true이고 미리보기 OFF)에서만 그대로 보입니다.
     목록·검색·건수·지도·CSV·상세가 모두 all('props') 를 거치므로 여기 한 곳에서 빼면 누락이 없습니다. */
  function kbAllowed() { return isAdmin(); }
  /* 2027-01-01 지시 — NBL은 물류만. 주용도가 데이터센터(방송통신·데이터센터·엣지 DC·AIDC)인 건은
     순수 데이터센터(비물류)라서 목록·집계·지도·개략 설계에서 뺍니다. 원본 데이터(nbl_data.js)는
     지우지 않고 화면에서만 제외합니다(각 행 excl = '비물류(데이터센터)').
     물류센터가 데이터센터로의 전환을 검토·추진 중인 건은 주용도가 물류센터이므로 그대로 둡니다.
     주용도(use) 문구로도 걸러지므로 데이터가 다시 들어와도 자동으로 빠집니다(재유입 방지). */
  var NONLOGI_DC = /방송통신|데이터\s*센터|데이터\s*센타|AIDC|\bIDC\b|하이퍼\s*스케일/;
  function isNonLogiDC(x) {
    if (!x) return false;
    if (x.excl && /데이터\s*센터|방송통신|AIDC/.test(String(x.excl))) return true;
    return NONLOGI_DC.test(String(x.use || ''));
  }
  function all(type) {
    if (type === 'kb') return all('props').filter(kbOwnerOf);
    var base = [], imp = [];
    if (type === 'shippers') base = withMeta(SNAP.shippers, 'shippers');
    else if (type === 'sites') base = withMeta(SNAP.sites, 'sites');
    else if (type === 'tr') base = withMeta(SNAP.tr, 'tr');
    else if (type === 'buys') base = withMeta(SNAP.buys, 'buys');
    else if (type === 'props') base = withMeta(SNAP.props, 'props');
    else if (type === 'dev') base = withMeta(SNAP.dev, 'dev');
    else if (type === 'lm') base = withMeta(SNAP.lm, 'lm');
    else if (type === 'mpl') base = withMeta(SNAP.mpl, 'mpl');
    else if (type === 'lease') base = withMeta(SNAP.lease, 'lease');
    else if (type === 'vestas') base = withMeta(((window.NBL_VESTAS && window.NBL_VESTAS.items) || []).filter(function (x) {
      var dem = (window.NBL_VESTAS && window.NBL_VESTAS.demand && window.NBL_VESTAS.demand.regions) || ['용인', '오산', '화성', '수원'];
      return dem.indexOf(String(x.region || '')) >= 0;
    }).map(function (x) {
      var y = {}; for (var k in x) y[k] = x[k];
      if (y.id == null) y.id = y.no;
      return y;
    }), 'vestas');
    if (type === 'tr' || type === 'buys' || type === 'props' || type === 'mpl') imp = imported(type);
    var mine = (S.records[type] || []).map(function (x) { var y = {}; for (var k in x) y[k] = x[k]; y._type = type; y._local = true; return y; });
    var out = mine.concat(imp, base);
    out = out.filter(function (x) { return !isNonLogiDC(x); });
    if (type === 'props' && !kbAllowed()) out = out.filter(function (x) { return !kbOwnerOf(x); });
    return out;
  }
  function requests() { return S.records.requests || []; }
  function inbound() { return S.records.inbound || []; }
  function repliesOf(reqId) { return (S.records.requests || []).filter(function (r) { return r.id === reqId; }).map(function (r) { return r.replies || []; })[0] || []; }

  /* ── 등록 ───────────────────────────────────────────── */
  function add(type, obj) {
    if (!S.session) return { ok: false, error: '로그인이 필요합니다.' };
    var rec = obj || {};
    rec.id = rec.id || uid('loc');
    rec._local = true;
    rec.owner = myName();
    rec.ownerEmail = myEmail();
    rec.updated = today();
    rec.created = rec.created || today();
    S.records[type] = S.records[type] || [];
    S.records[type].unshift(rec);
    log('create:' + type, rec.id, labelOf(rec), '등록');
    save();
    return { ok: true, record: rec };
  }
  function update(type, id, patch, note) {
    var list = S.records[type] || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        for (var k in patch) list[i][k] = patch[k];
        list[i].updated = today();
        log('update:' + type, id, labelOf(list[i]), note || '수정');
        save();
        return { ok: true, record: list[i] };
      }
    }
    return { ok: false, error: '해당 건을 찾지 못했습니다(스냅샷 건은 서버 연결 후 수정됩니다).' };
  }
  function touch(type, id, label, note) { log('touch:' + type, id, label, note || '확인'); save(); }
  function labelOf(o) { return o.company || o.name || o.title || o.no || o.id || ''; }

  /* ── 요청 · 회신 ─────────────────────────────────────── */
  function createRequest(o) {
    if (!S.session) return { ok: false, error: '로그인이 필요합니다.' };
    var r = {
      id: uid('req'), trId: o.trId || '', title: o.title || '', body: o.body || '',
      partners: o.partners || [], due: o.due || '', status: '초안',
      owner: myName(), ownerEmail: myEmail(), created: today(), updated: today(), replies: []
    };
    S.records.requests.unshift(r);
    log('create:request', r.id, r.title, '요청서 초안 작성(발송 안 함)');
    save();
    return { ok: true, record: r };
  }
  function addReply(reqId, reply) {
    var r = (S.records.requests || []).filter(function (x) { return x.id === reqId; })[0];
    if (!r) return { ok: false, error: '요청을 찾지 못했습니다.' };
    reply.id = uid('rep');
    reply.by = myName();
    reply.at = nowIso();
    r.replies = r.replies || [];
    r.replies.push(reply);
    r.status = '회신 접수';
    r.updated = today();
    log('reply', r.id, r.title, '회신 기록');
    save();
    return { ok: true };
  }
  function setRequestStatus(id, status) {
    var r = (S.records.requests || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return { ok: false };
    r.status = status; r.updated = today();
    log('request:' + status, r.id, r.title, status);
    save();
    return { ok: true };
  }

  /* ── 메일 수신 → 검토 대기 등록 ───────────────────────── */
  function parseMail(text) {
    var t = String(text || '');
    var company = (t.match(/^\s*회사\s*[:：]\s*(.+)$/m) || [])[1] ||
      (t.match(/([가-힣A-Za-z0-9()·&.\-]{2,30}(?:\(주\)|㈜|주식회사|물류|로지스|유통|마트|식품|제약|화학|전자|패션))\s*(?:에서|가|이)\s*(?:임차|매입|TR)/) || [])[1] || '';
    var region = (t.match(/(?:지역|권역|소재)\s*[:：]\s*(.+)$/m) || [])[1] || (t.match(/(서울|경기|인천|부산|대구|대전|광주|충남|충북|경남|경북|전북|전남|울산|강원|제주|수도권)[^\n]{0,12}/) || [])[1] || '';
    var area = (t.match(/([\d,]{3,7})\s*평/) || [])[1] || '';
    var rent = (t.match(/평당\s*([\d,.]+)\s*만\s*원/) || [])[0] || '';
    var when = (t.match(/(20\d{2})\s*년?\s*(\d{1,2})?\s*(?:월|분기)?/) || [])[0] || '';
    var kind = /매입|매수/.test(t) ? '매입' : (/임대|공실|리스/.test(t) ? 'LM' : 'TR');
    return {
      id: uid('inb'), company: company, region: String(region).trim(), area: area, rent: rent, timeline: when,
      kind: kind, raw: t.slice(0, 900), status: '검토 대기', created: today(), by: myName(),
      subject: (t.match(/^(?:제목|Subject)\s*[:：]\s*(.+)$/m) || [])[1] || ''
    };
  }
  function addInbound(text) {
    var d = parseMail(text);
    S.records.inbound = S.records.inbound || [];
    S.records.inbound.unshift(d);
    log('inbound', d.id, d.company || '메일', '수신 메일 파싱(검토 대기)');
    save();
    return d;
  }
  function confirmInbound(id, type) {
    var list = S.records.inbound || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== id) continue;
      var d = list[i], rec;
      if (type === 'lm') {
        rec = add('lm', { name: d.company || '메일 접수 공실', region: d.region, avail: d.area, rent: d.rent, status: '확인 필요', note: d.raw });
      } else {
        rec = add('tr', { no: 'MAIL-' + d.created.replace(/-/g, ''), title: (d.kind === '매입' ? '[매입] ' : '[TR] ') + (d.company || '메일 접수') + ' · ' + (d.region || '권역 미상'), company: d.company, region: d.region, area: d.area, rent: d.rent, timeline: d.timeline, sector: '물류', deal: d.kind === '매입' ? '매입' : '임차', status: '접수', memo: d.raw });
      }
      list[i].status = '확정'; list[i].confirmedId = rec.record && rec.record.id;
      log('inbound-confirm', d.id, d.company || '메일', '검토 후 ' + type + ' 로 확정');
      save();
      return { ok: true, record: rec.record };
    }
    return { ok: false };
  }
  function dropInbound(id) {
    S.records.inbound = (S.records.inbound || []).filter(function (x) { return x.id !== id; });
    log('inbound-drop', id, '메일', '오탐으로 제외');
    save();
    return { ok: true };
  }

  /* ══════════════════════════════════════════════════════════
     컨택 포인트 · 담당 배정 · 활동 기록 — 비공개 계층
     · 컨택 개인정보는 스냅샷(data/)에 두지 않고 이 계층에만 담습니다.
     · 권한은 화면이 아니라 이 계층에서 거릅니다(관리자 전부 / 멤버 본인 등록분 + 배정 업체).
     ══════════════════════════════════════════════════════════ */
  function normCo(s) {
    var t = String(s == null ? '' : s).replace(/\([^)]*\)/g, ' ').replace(/[\u3000]/g, ' ');
    t = t.replace(/주식회사|유한회사/g, ' ').replace(/[^0-9A-Za-z가-힣]/g, '');
    return t.toLowerCase();
  }
  function baseCo(s) { return String(s == null ? '' : s).split(' / ')[0].trim(); }

  /* ── 담당 배정 ──────────────────────────────────────────── */
  function akey(ent, id) { return String(ent) + ':' + String(id); }
  function assignees(ent, id) { return (S.assign[akey(ent, id)] || []).slice(); }
  function isAssigned(ent, id) {
    if (!S.session) return false;
    var w = eff(); if (!w) return false;
    var a = assignees(ent, id);
    return (!!w.name && a.indexOf(w.name) >= 0) || (!!w.email && a.indexOf(w.email) >= 0);
  }
  /* 화주(shippers)는 배정 여부와 별개로 로그인한 멤버 누구나 팔로업(메모·수요·컨택·활동)을 작성·수정합니다(2026-12-23). */
  function canEditEntity(ent, id) {
    if (!S.session) return false;
    if (isAdmin() || isAssigned(ent, id)) return true;
    return ent === 'shippers';
  }
  function setAssignees(ent, id, names) {
    if (!isAdmin()) return { ok: false, error: '담당 배정은 관리자만 할 수 있습니다.' };
    var list = (names || []).filter(Boolean);
    if (list.length) S.assign[akey(ent, id)] = list; else delete S.assign[akey(ent, id)];
    log('assign', id, String(id), '담당 배정: ' + (list.join(', ') || '해제'));
    save();
    return { ok: true };
  }

  /* ── 컨택 포인트 ────────────────────────────────────────── */
  /* 관리자(role==='admin')가 등록한 컨택인지 — owner 이름·메일을 관리자 명단과 대조합니다.
     owner 가 비어 있는 가져온 번들 컨택은 관리자 것도 일반 모드에서 보입니다(2026-12-23). */
  function isAdminOwner(c) {
    if (!c) return false;
    var on = String(c.owner || '').replace(/\s/g, '').toLowerCase();
    var oe = String(c.ownerEmail || '').trim().toLowerCase();
    if (!on && !oe) return false;
    var ms = S.members || [];
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i]; if (!m || m.role !== 'admin') continue;
      var mn = String(m.name || '').replace(/\s/g, '').toLowerCase();
      var me = String(m.email || '').trim().toLowerCase();
      if ((on && mn && on === mn) || (oe && me && oe === me)) return true;
    }
    return false;
  }
  function contactVisible(c) {
    if (!c || c.deleted) return false;
    if (!S.session) return false;
    if (isAdmin()) return true;
    /* 화주 컨택은 로그인한 멤버 누구나 — 다만 비공개 묶음(priv)에서 온 컨택과
       관리자가 등록한 컨택은 일반 모드(미리보기 포함)에서 숨깁니다(2026-12-23). */
    if (c.ent === 'shippers') return !(c.priv === true || isAdminOwner(c));
    var w = eff(); if (!w) return false;
    if (c.ownerEmail && w.email && c.ownerEmail === w.email) return true;
    if (c.owner && w.name && c.owner === w.name) return true;
    return isAssigned(c.ent, c.entId);
  }
  function contactsOf(ent, id) {
    return S.contacts.filter(function (c) {
      return !c.deleted && c.ent === ent && String(c.entId) === String(id) && contactVisible(c);
    }).sort(function (a, b) { return String(b.asOf || b.updated || '').localeCompare(String(a.asOf || a.updated || '')); });
  }
  function contactsByCompany(company) {
    var n = normCo(company);
    return S.contacts.filter(function (c) {
      return !c.deleted && n && normCo(c.company) === n && contactVisible(c);
    });
  }
  function contactStat(ent, id) {
    var list = contactsOf(ent, id);
    return {
      n: list.length,
      named: list.filter(function (c) { return c.name; }).length,
      mail: list.filter(function (c) { return c.email; }).length,
      tel: list.filter(function (c) { return c.phone; }).length
    };
  }
  function addContact(rec) {
    if (!S.session) return { ok: false, error: '로그인이 필요합니다.' };
    var ent = String(rec.ent || ''), id = String(rec.entId || '');
    if (!ent || !id) return { ok: false, error: '대상 업체가 지정되지 않았습니다.' };
    if (!canEditEntity(ent, id)) return { ok: false, error: ent === 'shippers' ? '로그인이 필요합니다.' : '배정된 담당자만 이 업체의 컨택을 등록할 수 있습니다.' };
    if (!rec.name) return { ok: false, error: '담당자 이름을 입력해 주세요.' };
    var c = {
      id: uid('ct'), ent: ent, entId: id, company: rec.company || '',
      name: rec.name || '', org: rec.org || rec.company || '', dept: rec.dept || '', title: rec.title || '',
      email: rec.email || '', phone: rec.phone || '', note: rec.note || '',
      source: rec.source || '직접 등록', asOf: rec.asOf || today(),
      owner: myName(), ownerEmail: myEmail(), created: today(), updated: today()
    };
    S.contacts.unshift(c);
    log('contact:create', id, labelCt(c), '컨택 등록');
    save();
    return { ok: true, contact: c };
  }
  function updateContact(cid, patch) {
    for (var i = 0; i < S.contacts.length; i++) {
      var c = S.contacts[i];
      if (c.id !== cid || c.deleted) continue;
      if (!contactVisible(c)) return { ok: false, error: '이 컨택을 수정할 권한이 없습니다.' };
      for (var k in patch) if (['name', 'org', 'dept', 'title', 'email', 'phone', 'note', 'source', 'asOf'].indexOf(k) >= 0) c[k] = patch[k];
      c.updated = today();
      log('contact:update', c.entId, labelCt(c), '컨택 수정');
      save();
      return { ok: true, contact: c };
    }
    return { ok: false, error: '컨택을 찾지 못했습니다.' };
  }
  function deleteContact(cid) {
    for (var i = 0; i < S.contacts.length; i++) {
      var c = S.contacts[i];
      if (c.id !== cid || c.deleted) continue;
      if (!contactVisible(c)) return { ok: false, error: '이 컨택을 삭제할 권한이 없습니다.' };
      c.deleted = today(); c.deletedBy = myName(); c.updated = today();
      log('contact:delete', c.entId, labelCt(c), '컨택 삭제(이력 보존)');
      save();
      return { ok: true };
    }
    return { ok: false, error: '컨택을 찾지 못했습니다.' };
  }
  function labelCt(c) { return [c.company || c.org, c.name].filter(Boolean).join(' · '); }

  /* ── 활동 기록 (미팅·통화·메일) ─────────────────────────── */
  var ACT_KINDS = ['미팅', '통화', '메일', '자료', '기타'];
  function addActivity(rec) {
    if (!S.session) return { ok: false, error: '로그인이 필요합니다.' };
    var ent = String(rec.ent || ''), id = String(rec.entId || '');
    if (!canEditEntity(ent, id)) return { ok: false, error: ent === 'shippers' ? '로그인이 필요합니다.' : '배정된 담당자만 활동을 기록할 수 있습니다.' };
    if (!rec.date) return { ok: false, error: '날짜를 입력해 주세요.' };
    var a = {
      id: uid('act2'), ent: ent, entId: id, kind: rec.kind || '미팅', date: rec.date,
      who: rec.who || '', result: rec.result || '', nextAction: rec.nextAction || '', nextDate: rec.nextDate || '',
      by: myName(), byEmail: myEmail(), at: nowIso()
    };
    S.acts.unshift(a);
    log('activity:' + a.kind, id, a.who || '', a.result || a.kind);
    save();
    return { ok: true, act: a };
  }
  function activitiesOf(ent, id) {
    if (!S.session) return [];
    if (ent !== 'shippers' && !isAdmin() && !isAssigned(ent, id)) {
      /* 배정 전 본인이 남긴 기록은 남겨 둡니다(자기 기록 열람). */
      return S.acts.filter(function (a) { return a.ent === ent && String(a.entId) === String(id) && a.byEmail === myEmail(); })
        .sort(function (x, y) { return String(y.date).localeCompare(String(x.date)); });
    }
    return S.acts.filter(function (a) { return a.ent === ent && String(a.entId) === String(id); })
      .sort(function (x, y) { return String(y.date).localeCompare(String(x.date)); });
  }
  function lastActivity(ent, id) { var l = activitiesOf(ent, id); return l[0] || null; }
  /* 진행 단계 — 활동 기록과 컨택 유무에서 규칙으로 계산합니다(추정 표기 없음). */
  var STAGES = ['미접촉', '접촉', '미팅', '제안·검토', '협상', '계약·종결'];
  function stageOf(ent, id) {
    var list = activitiesOf(ent, id), n = list.length, st = 0;
    if (n || contactsOf(ent, id).length) st = 1;
    function has(re) { return list.some(function (a) { return re.test(String(a.kind + ' ' + a.result + ' ' + a.nextAction)); }); }
    if (has(/미팅|방문|회의/)) st = Math.max(st, 2);
    if (has(/제안|견적|자료|검토|회신|티저|IM/)) st = Math.max(st, 3);
    if (has(/협상|조건|가격|LOI|의향서/)) st = Math.max(st, 4);
    if (has(/계약|체결|종결|클로징/)) st = Math.max(st, 5);
    return { n: st, label: STAGES[st], acts: n, last: list[0] || null };
  }

  /* ── 조인: 화주 ↔ 사용센터 ↔ 수요 ────────────────────────── */
  function siteCoMatch(site, company) {
    var a = normCo(baseCo(site.co)), b = normCo(company);
    return !!a && !!b && a === b;
  }
  function sitesOfShipper(sh) {
    if (!sh) return [];
    return SNAP.sites.filter(function (s) { return siteCoMatch(s, sh.company); });
  }
  function regionOfSites(list) {
    var cnt = {};
    (list || []).forEach(function (s) { var r = s.region; if (r) cnt[r] = (cnt[r] || 0) + 1; });
    var keys = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; });
    return keys.length ? { top: keys[0], n: cnt[keys[0]], all: keys } : null;
  }
  function demandCompany(x) { return normCo(x.company); }
  function demandsOf(company) {
    var n = normCo(company);
    if (!n) return [];
    return all('tr').concat(all('buys')).filter(function (x) {
      var c = demandCompany(x);
      if (!c) return false;
      if (c === n) return true;
      /* 회사명 앞부분 일치(예: '쿠팡 CLS' ↔ '쿠팡(주)') — 3글자 이상일 때만 */
      return n.length >= 3 && (c.indexOf(n) === 0 || n.indexOf(c) === 0);
    }).map(function (x) {
      var c = demandCompany(x);
      x._link = (c === n) ? '회사명 일치' : '회사명 부분 일치';
      return x;
    });
  }
  function areaRangeOf(text) {
    var s = String(text || '').replace(/,/g, '');
    var nums = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(function (v) { return v >= 300; });
    if (!nums.length) return null;
    var lo = Math.min.apply(null, nums), hi = Math.max.apply(null, nums);
    if (lo === hi) { lo = Math.round(hi * 0.85); hi = Math.round(hi * 1.15); }
    return [lo, hi];
  }
  function propSize(p) { return Number(p.gfa || p.size_py || p.land || 0) || 0; }
  var NBL_CITIES = ['용인','오산','화성','수원','안성','이천','광주','평택','안산','김포','시흥','부천','인천','서울','군포','의왕','하남','남양주','양주','포천','파주','고양','음성','진천','청주','천안','아산','세종','대전','부산','김해','양산','대구','전주','익산','논산','당진','김천','구미','칠곡','울산','여주','양평','안양','광명','의정부','동두천','홍성','예산','원주','춘천','강릉','목포','여수','순천','사천','진주','창원','포항','경주','안동','구리','성남','과천','오창'];
  function citySet(text) {
    var t = String(text || ''), out = [];
    NBL_CITIES.forEach(function (c) { if (t.indexOf(c) >= 0 && out.indexOf(c) < 0) out.push(c); });
    return out;
  }
  function demandsForProp(p) {
    if (!p) return [];
    var range = areaRangeOf(p.scale || p.gfa || p.size_py);
    var size = propSize(p);
    var ct = String(p.region || '') + ' ' + String(p.address || '') + ' ' + String(p.name || '');
    var tokens = ct.split(/[·,\/()\[\]\s]+/).filter(function (x) { return String(x).replace(/[^\w가-힣]/g, '').length >= 2; });
    var out = [];
    all('tr').concat(all('buys')).forEach(function (x) {
      var ax = [], score = 0;
      var rt = String(x.region || '') + ' ' + String(x.title || '');
      var hitR = tokens.some(function (t) { return rt.indexOf(t) >= 0; });
      var wide = /수도권|경기|인천|서울|전국/.test(rt);
      var dcities = citySet(x.region + ' ' + x.title), pcities = citySet(ct);
      var rGot, rNote;
      if (dcities.length >= 2) {
        /* 수요에 희망 시·군이 여러 개 적혀 있으면 그 목록 밖은 후보로 올리지 않습니다. */
        var okCity = pcities.some(function (c) { return dcities.indexOf(c) >= 0; });
        rGot = okCity ? 45 : 0;
        rNote = okCity ? '희망 권역 일치(' + dcities.join('·') + ')' : '희망 권역 밖(' + dcities.join('·') + ')';
      } else {
        rGot = hitR ? 45 : (wide && /경기|인천|서울|수도권/.test(ct) ? 25 : 0);
        rNote = hitR ? '희망 권역 일치' : (rGot ? '수도권 범위(부분)' : '희망 권역 밖');
      }
      score += rGot;
      ax.push({ k: '권역', s: rGot, note: rNote });
      var dr = areaRangeOf(x.area);
      var aGot = 0, aNote = '수요 면적 미확인';
      if (dr && size) {
        if (size >= dr[0] * 0.8 && size <= dr[1] * 1.25) { aGot = 40; aNote = '희망 규모 부합'; }
        else if (size >= dr[0] * 0.5 && size <= dr[1] * 2) { aGot = 15; aNote = '규모 차이 큼'; }
        else aNote = '희망 규모와 불일치';
      } else if (dr) aNote = '물건 면적 미확인';
      score += aGot;
      ax.push({ k: '규모', s: aGot, note: aNote + (dr ? ' (' + dr[0].toLocaleString('ko-KR') + '~' + dr[1].toLocaleString('ko-KR') + '평)' : '') });
      var dGot = (x.deal === '매입' && /매각|공매|경매|입찰|매입/.test(String(p.status || '') + String(p.sub || ''))) ? 15
        : (x.deal !== '매입' ? 15 : 8);
      score += dGot;
      ax.push({ k: '거래형태', s: dGot, note: x.deal === '매입' ? '매입 수요' : '임차 수요' });
      if (score >= 45) out.push({ d: x, score: score, axes: ax, verdict: score >= 80 ? '적합' : (score >= 55 ? '조건부' : '약함') });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  /* ── 채움률 (화주 1건이 가져야 할 칸) ────────────────────── */
  var SHIP_CELLS = [
    { k: 'industry', label: '업종', why: '원천 investors에 업종 없음' },
    { k: 'region', label: '주 권역', why: '권역·사용센터 좌표 없음' },
    { k: 'centers', label: '사용센터', why: 'sites에 이 화주 센터 행 없음' },
    { k: 'expansion', label: '확장·부족', why: '원천에 확장 계획 없음' },
    { k: 'demand', label: '수요', why: '연결되는 TR·매입 수요 없음' },
    { k: 'contact', label: '컨택', why: '비공개 컨택 미등록' },
    { k: 'email', label: '이메일', why: '컨택에 이메일 없음' },
    { k: 'activity', label: '활동', why: '활동 기록 없음' }
  ];
  function shipProfile(sh) {
    var sites = sitesOfShipper(sh), rg = regionOfSites(sites), dem = demandsOf(sh.company);
    var cs = contactStat('shippers', sh.id), st = stageOf('shippers', sh.id);
    var got = {
      industry: !!sh.industry, region: !!(sh.region || rg), centers: sites.length > 0,
      expansion: !!sh.expansion, demand: dem.length > 0, contact: cs.n > 0, email: cs.mail > 0, activity: st.acts > 0
    };
    var cells = SHIP_CELLS.map(function (c) {
      return { k: c.k, label: c.label, ok: !!got[c.k], why: got[c.k] ? '' : c.why };
    });
    return {
      sites: sites, region: sh.region || (rg ? rg.top : ''), regionFrom: rg, demands: dem,
      contacts: contactsOf('shippers', sh.id), contactStat: cs, stage: st, cells: cells,
      filled: cells.filter(function (c) { return c.ok; }).length, total: cells.length
    };
  }
  function fillStats(list) {
    var agg = {}; SHIP_CELLS.forEach(function (c) { agg[c.k] = { label: c.label, ok: 0, no: 0, why: c.why }; });
    (list || []).forEach(function (sh) {
      var p = shipProfile(sh);
      p.cells.forEach(function (c) { agg[c.k][c.ok ? 'ok' : 'no']++; });
    });
    return agg;
  }

  /* ── 자문사·NAI LM 담당자 (주소록 동기화) ───────────────── */
  var ADVISOR_GROUPS = ['NAI 임직원', '에스원', '컬리어스', '알스퀘어', '기타 자문사'];
  function advisorList() { return S.advisors.slice(); }
  function advisorGroups() {
    var out = {};
    ADVISOR_GROUPS.forEach(function (g) { out[g] = []; });
    S.advisors.forEach(function (a) { (out[a.group] = out[a.group] || []).push(a); });
    return out;
  }
  /* 요청·회신 대상 목록 — 설정의 그룹 + 주소록에서 온 담당자(메일 포함) */
  function advisorOptions() {
    var out = [];
    var groups = advisorGroups();
    Object.keys(groups).forEach(function (g) {
      if (!groups[g].length) {
        out.push({ id: 'grp-' + g, name: g + ' LM 담당자', group: g, email: '', org: g, title: '', missing: true });
        return;
      }
      groups[g].forEach(function (a) {
        out.push({ id: a.id, name: a.name, group: g, org: a.org, dept: a.dept, title: a.title, email: a.email, phone: a.phone, missing: !a.email });
      });
    });
    return out;
  }
  function addAdvisor(rec) {
    if (!isAdmin()) return { ok: false, error: '관리자만 담당자를 등록할 수 있습니다.' };
    if (!rec || !rec.name) return { ok: false, error: '이름을 입력해 주세요.' };
    var r = {
      id: uid('adv'), group: rec.group || '기타 자문사', name: rec.name, org: rec.org || '',
      dept: rec.dept || '', title: rec.title || '', email: rec.email || '', phone: rec.phone || '',
      source: rec.source || '직접 등록', asOf: rec.asOf || today()
    };
    S.advisors.push(r);
    log('advisor:add', r.id, r.name, r.group + ' 담당자 등록');
    save();
    return { ok: true, advisor: r };
  }
  function updateAdvisor(id, patch) {
    if (!isAdmin()) return { ok: false, error: '관리자만 수정할 수 있습니다.' };
    for (var i = 0; i < S.advisors.length; i++) {
      if (S.advisors[i].id !== id) continue;
      ['group', 'name', 'org', 'dept', 'title', 'email', 'phone', 'note'].forEach(function (k) { if (patch[k] !== undefined) S.advisors[i][k] = patch[k]; });
      S.advisors[i].updated = today();
      log('advisor:update', id, S.advisors[i].name, '담당자 정보 수정');
      save();
      return { ok: true, advisor: S.advisors[i] };
    }
    return { ok: false, error: '담당자를 찾지 못했습니다.' };
  }
  /* 주소록 행을 S.advisors 에 합칩니다 — 수동 동기화(관리자)와 서버 자동 로드가 같은 규칙을 씁니다. */
  function mergeAdvisors(rows, bundle) {
    var added = 0, upd = 0;
    if (!Array.isArray(rows)) return { added: added, updated: upd };
    var idx = {};
    S.advisors.forEach(function (a) { idx[a.group + '|' + a.name + '|' + (a.email || '')] = a; });
    rows.forEach(function (r) {
      if (!r || !r.name) return;
      var k = (r.group || '기타 자문사') + '|' + r.name + '|' + (r.email || '');
      if (idx[k]) {
        var a = idx[k];
        ['org', 'dept', 'title', 'phone', 'email', 'source', 'asOf'].forEach(function (f) { if (r[f]) a[f] = r[f]; });
        a.updated = today(); upd++;
      } else {
        S.advisors.push({
          id: uid('adv'), group: r.group || '기타 자문사', name: r.name, org: r.org || '', dept: r.dept || '',
          title: r.title || '', email: r.email || '', phone: r.phone || '', source: r.source || '주소록', asOf: r.asOf || '',
          created: today()
        });
        added++;
      }
    });
    return { added: added, updated: upd };
  }
  function importAdvisors(bundle) {
    if (!isAdmin()) return { ok: false, error: '주소록 동기화는 관리자만 할 수 있습니다.' };
    var rows = (bundle && (bundle.advisors || bundle)) || [];
    if (!Array.isArray(rows)) return { ok: false, error: '형식이 맞지 않습니다.' };
    var m = mergeAdvisors(rows, bundle);
    S.advisorMeta = { at: nowIso(), added: m.added, updated: m.updated, total: S.advisors.length, source: (bundle && bundle.meta && bundle.meta.source) || '주소록' };
    log('advisor:import', '-', '주소록', '신규 ' + m.added + ' · 갱신 ' + m.updated);
    save();
    return { ok: true, added: m.added, updated: m.updated, total: S.advisors.length };
  }

  /* ── 비공개 컨택 묶음 불러오기/내보내기 ─────────────────── */
  /* 컨택 행을 S.contacts 에 합칩니다 — 수동 불러오기(관리자)와 서버 자동 로드가 같은 규칙을 씁니다. */
  function mergeContacts(rows, bundle) {
    var added = 0, upd = 0;
    if (!Array.isArray(rows)) return { added: added, updated: upd };
    var idx = {};
    S.contacts.forEach(function (c) { idx[c.ent + '|' + c.entId + '|' + (c.name || '') + '|' + (c.email || '')] = c; });
    rows.forEach(function (r) {
      if (!r || !r.ent || !r.entId || !r.name) return;
      var k = r.ent + '|' + r.entId + '|' + r.name + '|' + (r.email || '');
      if (idx[k]) {
        var c = idx[k];
        ['dept', 'title', 'email', 'phone', 'note', 'source', 'asOf', 'org'].forEach(function (f) { if (r[f]) c[f] = r[f]; });
        c.priv = true;   /* 비공개 묶음에서 온 행 — 일반 모드(미리보기 포함)에서는 숨김 */
        c.updated = today(); upd++;
      } else {
        var c2 = {
          id: uid('ct'), ent: r.ent, entId: String(r.entId), company: r.company || '', name: r.name,
          org: r.org || r.company || '', dept: r.dept || '', title: r.title || '', email: r.email || '', phone: r.phone || '',
          note: r.note || '', source: r.source || '비공개 묶음', asOf: r.asOf || '',
          owner: (S.session && S.session.name) || '', ownerEmail: (S.session && S.session.email) || '', created: today(), updated: today(),
          priv: true
        };
        S.contacts.push(c2); idx[k] = c2; added++;
      }
    });
    if (bundle && bundle.assign) {
      Object.keys(bundle.assign).forEach(function (k2) { if (!S.assign[k2]) S.assign[k2] = bundle.assign[k2]; });
    }
    return { added: added, updated: upd };
  }
  function importContacts(bundle) {
    if (!isAdmin()) return { ok: false, error: '컨택 불러오기는 관리자만 할 수 있습니다.' };
    var rows = (bundle && (bundle.contacts || bundle)) || [];
    if (!Array.isArray(rows)) return { ok: false, error: '형식이 맞지 않습니다.' };
    var m = mergeContacts(rows, bundle);
    log('contact:import', '-', '컨택 묶음', '신규 ' + m.added + ' · 갱신 ' + m.updated);
    save();
    return { ok: true, added: m.added, updated: m.updated, total: S.contacts.filter(function (c) { return !c.deleted; }).length };
  }
  function exportContacts() {
    if (!isAdmin()) return null;
    return {
      meta: { built: nowIso(), app: 'NBL', note: '비공개 컨택 묶음 — 공개 저장소에 올리지 않습니다.' },
      contacts: S.contacts.filter(function (c) { return !c.deleted; }).map(function (c) {
        return { ent: c.ent, entId: c.entId, company: c.company, name: c.name, org: c.org, dept: c.dept, title: c.title,
          email: c.email, phone: c.phone, note: c.note, source: c.source, asOf: c.asOf };
      }),
      assign: S.assign, acts: S.acts
    };
  }

  /* ── 서버(게이트) 자동 로드 ─────────────────────────────
     · 컨택·주소록 원본은 공개 저장소에 두지 않고 Drive 비공개 파일에 둡니다.
       Gate.gs 가 이메일 인증 세션을 확인한 뒤에만 파일 내용을 내려줍니다.
     · 접속코드로 들어온 경우 세션 토큰이 없어 내려받지 않습니다(브라우저 저장분·수동 불러오기로 동작).
     · 받은 값은 아래 mergeContacts/mergeAdvisors 로 기존 항목과 합쳐지므로,
       화면에서 고친 값·직접 등록한 담당자는 남고 서버 값이 덮어씁니다. */
  var GATE_KEY = 'nbl:gate:v1';
  var GATE_API = 'https://script.google.com/macros/s/AKfycbz2Kxvr6Mow5LBWLZcCxK1jE-XTWIiVnFxNEBCeoDjAvwOiWAR_419LvLkAepQtqknz/exec';
  var SRV_TTL_MS = 6 * 3600 * 1000;
  var srvPending = null;

  function gateToken() {
    try {
      var g = JSON.parse(localStorage.getItem(GATE_KEY) || 'null');
      return (g && g.tok) ? String(g.tok) : '';
    } catch (e) { return ''; }
  }
  function gateFetchData(key) {
    var tok = gateToken();
    if (!tok) return Promise.reject({ error: 'no_session' });
    var u = GATE_API + (GATE_API.indexOf('?') < 0 ? '?' : '&') + 'type=gate_data&site=nbl&key=' + encodeURIComponent(key) +
      '&token=' + encodeURIComponent(tok) + '&_=' + Date.now();
    return fetch(u, { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
      var j = null;
      try { j = JSON.parse(t); } catch (e) { throw { error: 'bad_response' }; }
      if (!j || j.ok !== true) throw { error: (j && j.error) || 'failed' };
      return j;
    });
  }
  function gatePayload(j) {
    try { var o = JSON.parse(String(j.text || '')); return (o && typeof o === 'object') ? o : null; } catch (e) { return null; }
  }
  function serverSync(opts) {
    if (srvPending) return srvPending;
    var force = !!(opts && opts.force);
    var meta = S.serverMeta || (S.serverMeta = {});
    if (!gateToken()) {
      meta.ok = false; meta.error = 'no_session';
      return Promise.resolve({ ok: false, error: 'no_session' });
    }
    if (!force && meta.ok && meta.at && (Date.now() - Number(meta.at)) < SRV_TTL_MS) {
      return Promise.resolve({ ok: true, cached: true, contacts: meta.contacts || 0, advisors: meta.advisors || 0 });
    }
    function one(key) {
      return gateFetchData(key).then(function (j) {
        return { key: key, body: gatePayload(j), as_of: j.as_of || '' };
      }, function (e) { return { key: key, error: (e && e.error) || 'failed' }; });
    }
    srvPending = Promise.all([one('contacts'), one('advisors')]).then(function (rs) {
      var out = { ok: false, error: '', added: 0, updated: 0, contacts: 0, advisors: 0 };
      var bad = rs.filter(function (r) { return r.error; })[0];
      var cb = rs[0].body, ab = rs[1].body;
      if (bad) out.error = bad.error;
      else if (!cb || !Array.isArray(cb.contacts)) out.error = 'data_parse_failed';
      else if (!ab || !Array.isArray(ab.advisors)) out.error = 'data_parse_failed';
      else {
        var mc = mergeContacts(cb.contacts, cb);
        var ma = mergeAdvisors(ab.advisors, ab);
        out.ok = true; out.added = mc.added + ma.added; out.updated = mc.updated + ma.updated;
        out.contacts = cb.contacts.length; out.advisors = ab.advisors.length;
        meta.at = Date.now(); meta.contacts = out.contacts; meta.advisors = out.advisors;
        meta.built = (cb.meta && cb.meta.built) || ''; meta.asOf = rs[0].as_of || '';
        log('server:load', '-', '서버 데이터', '컨택 ' + out.contacts + ' · 주소록 ' + out.advisors + ' (신규 ' + mc.added + ' · 갱신 ' + mc.updated + ')');
        save();
      }
      meta.ok = !!out.ok; meta.error = out.error || '';
      try { document.dispatchEvent(new CustomEvent('nbl:serverdata', { detail: out })); } catch (e) { /* noop */ }
      return out;
    }).then(function (out) { srvPending = null; return out; }, function (e) { srvPending = null; return { ok: false, error: (e && e.error) || 'failed' }; });
    return srvPending;
  }

  /* ── 내보내기 (연락처 컬럼 없음) ──────────────────────── */
  function toCSV(rows, cols) {
    var head = cols.map(function (c) { return c[1]; }).join(',');
    var body = rows.map(function (r) {
      return cols.map(function (c) {
        var v = typeof c[0] === 'function' ? c[0](r) : r[c[0]];
        v = (v == null ? '' : String(v)).replace(/"/g, '""');
        return '"' + v + '"';
      }).join(',');
    }).join('\n');
    return '\ufeff' + head + '\n' + body;
  }
  function download(name, text) {
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    log('export', '-', name, 'CSV 내보내기(연락처 제외)');
    save();
  }

  function refresh() {
    if (window.NBL_DATA) SNAP = window.NBL_DATA;
    if (window.NBL_IMPORT) IMP = window.NBL_IMPORT;
    return SNAP;
  }
  window.NBL = {
    cfg: CFG, snap: SNAP, state: S, refresh: refresh,
    load: load, save: save, me: me, realMe: realMe, isAdmin: isAdmin, members: members, addMember: addMember,
    isPreview: isPreview, setPreview: setPreview, previewMember: previewMember,
    login: login, logout: logout, inviteLink: inviteLink,
    all: all, kbOwnerOf: kbOwnerOf, isNonLogiDC: isNonLogiDC, requests: requests, inbound: inbound, repliesOf: repliesOf,
    imported: imported,
    meetings: function () { return (IMP.meetings || []).slice(); },
    importPending: function () { return (IMP.pending || []).slice(); },
    importMeta: function () { return IMP.meta || {}; },
    add: add, update: update, touch: touch, createRequest: createRequest, addReply: addReply, setRequestStatus: setRequestStatus,
    /* 컨택·배정·활동 (비공개 계층) */
    normCo: normCo, baseCo: baseCo, akey: akey, assignees: assignees, isAssigned: isAssigned, canEditEntity: canEditEntity, setAssignees: setAssignees,
    contactsOf: contactsOf, contactsByCompany: contactsByCompany, contactStat: contactStat, contactVisible: contactVisible,
    addContact: addContact, updateContact: updateContact, deleteContact: deleteContact,
    ACT_KINDS: ACT_KINDS, addActivity: addActivity, activitiesOf: activitiesOf, lastActivity: lastActivity, stageOf: stageOf, STAGES: STAGES,
    sitesOfShipper: sitesOfShipper, regionOfSites: regionOfSites, citySet: citySet, demandsOf: demandsOf, demandsForProp: demandsForProp, areaRangeOf: areaRangeOf, propSize: propSize,
    SHIP_CELLS: SHIP_CELLS, shipProfile: shipProfile, fillStats: fillStats,
    importContacts: importContacts, exportContacts: exportContacts, contacts: function () { return S.contacts; }, acts: function () { return S.acts; },
    serverSync: serverSync, serverMeta: function () { return S.serverMeta || {}; },
    patchEntity: patchEntity, override: function () { return S.override; },
    ADVISOR_GROUPS: ADVISOR_GROUPS, advisorList: advisorList, advisorGroups: advisorGroups, advisorOptions: advisorOptions,
    addAdvisor: addAdvisor, updateAdvisor: updateAdvisor, importAdvisors: importAdvisors, advisorMeta: function () { return S.advisorMeta; },
    addInbound: addInbound, confirmInbound: confirmInbound, dropInbound: dropInbound,
    activity: activity, activityFor: activityFor, lastTouch: lastTouch, gapDays: gapDays, isStale: isStale,
    isActivityType: isActivityType, isActivityRecord: isActivityRecord, asOfDate: asOfDate, gapOfDate: gapOfDate,
    lastActivityTouch: lastActivityTouch, activityGapDays: activityGapDays,
    log: log, toCSV: toCSV, download: download, uid: uid, today: today, esc: esc,
    partners: function () { return S.advisors.length ? advisorOptions() : S.partners; },
    setPartners: function (p) { S.partners = p; save(); }
  };
})();
