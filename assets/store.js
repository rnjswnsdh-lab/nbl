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
    activity: []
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
      }
    } catch (e) { /* 저장소가 막혀 있으면 스냅샷만으로 동작 */ }
    return S;
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        session: S.session, members: S.members, partners: S.partners, records: S.records, activity: S.activity.slice(0, 800)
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
    log('login', '-', m.name, '접속');
    save();
    return { ok: true, member: m };
  }
  function logout() { S.session = null; save(); }
  function me() { return S.session; }
  function isAdmin() { return !!(S.session && S.session.role === 'admin'); }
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
    var who = S.session || { name: '시스템', email: '' };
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
  function isStale(item) { var g = gapDays(item); return g !== null && g >= (CFG.gapDays || 30); }

  /* ── 목록 ───────────────────────────────────────────── */
  function withMeta(list, type) {
    return (list || []).map(function (x) {
      var y = {};
      for (var k in x) y[k] = x[k];
      y._type = type;
      y._local = !!x._local;
      return y;
    });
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
  function all(type) {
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
    else if (type === 'vestas') base = withMeta(((window.NBL_VESTAS && window.NBL_VESTAS.items) || []).map(function (x) {
      var y = {}; for (var k in x) y[k] = x[k];
      if (y.id == null) y.id = y.no;
      return y;
    }), 'vestas');
    if (type === 'tr' || type === 'buys' || type === 'props' || type === 'mpl') imp = imported(type);
    var mine = (S.records[type] || []).map(function (x) { var y = {}; for (var k in x) y[k] = x[k]; y._type = type; y._local = true; return y; });
    return mine.concat(imp, base);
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
    rec.owner = S.session.name;
    rec.ownerEmail = S.session.email;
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
      owner: S.session.name, ownerEmail: S.session.email, created: today(), updated: today(), replies: []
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
    reply.by = (S.session && S.session.name) || '';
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
      kind: kind, raw: t.slice(0, 900), status: '검토 대기', created: today(), by: (S.session && S.session.name) || '',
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

  window.NBL = {
    cfg: CFG, snap: SNAP, state: S,
    load: load, save: save, me: me, isAdmin: isAdmin, members: members, addMember: addMember,
    login: login, logout: logout, inviteLink: inviteLink,
    all: all, requests: requests, inbound: inbound, repliesOf: repliesOf,
    imported: imported,
    meetings: function () { return (IMP.meetings || []).slice(); },
    importPending: function () { return (IMP.pending || []).slice(); },
    importMeta: function () { return IMP.meta || {}; },
    add: add, update: update, touch: touch, createRequest: createRequest, addReply: addReply, setRequestStatus: setRequestStatus,
    addInbound: addInbound, confirmInbound: confirmInbound, dropInbound: dropInbound,
    activity: activity, activityFor: activityFor, lastTouch: lastTouch, gapDays: gapDays, isStale: isStale,
    log: log, toCSV: toCSV, download: download, uid: uid, today: today, esc: esc,
    partners: function () { return S.partners; },
    setPartners: function (p) { S.partners = p; save(); }
  };
})();
