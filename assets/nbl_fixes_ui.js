/* NBL 수정 반영 (2026-12-14 업무지시 13건) — 2단계: 화면 양식
   - ui.js 로드 후 실행됩니다. 1단계(assets/nbl_fixes.js)가 남긴 __NBL_FIX_STATS__ 를 읽습니다.
   - 공개 범위·인증 방식은 바꾸지 않습니다. 2026-12-17 nbl_fixes.js 에서 분리. */
(function () {
  'use strict';
  var TFT = ['권준오', '박태현', '최병록', '서호섭'];
  var S = window.__NBL_FIX_STATS__ || { vestasCore: 0, vestasOut: 0, addrCheck: [], overlap: 0, auction: 0, kbProps: 0 };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function panel(id, title, body) {
    return '<div class="panel" id="' + id + '"><header><h2>' + title + '</h2></header><div class="body">' + body + '</div></div>';
  }
  var inputStyle = 'width:100%;padding:8px 10px;border:1px solid #cfd7e2;border-radius:6px';

  /* 2026-12-31 전 화면 가로 스크롤 제거 — 표의 열 이름(thead)을 각 셀 data-l 에 복사해 둡니다.
     좁은 화면(≤760px)에서 표를 카드형으로 세로 배치할 때 CSS ::before 라벨로 씁니다(내용은 그대로 보존). */
  function labelTables(root) {
    var scope = root || document.body;
    if (!scope) return;
    scope.querySelectorAll('table').forEach(function (t) {
      var head = t.querySelector('thead tr:last-child'), hs = [];
      if (head) hs = Array.prototype.map.call(head.children, function (c) { return (c.textContent || '').replace(/\s+/g, ' ').trim(); });
      t.classList.add('tbl-lab');
      t.querySelectorAll('tbody tr').forEach(function (tr) {
        Array.prototype.forEach.call(tr.children, function (cell, i) {
          if (cell.colSpan > 1) { cell.removeAttribute('data-l'); return; }
          var l = hs[i] || '';
          if (l) cell.setAttribute('data-l', l); else cell.removeAttribute('data-l');
        });
      });
    });
  }
  window.__NBL_LABEL_TABLES__ = labelTables;

  function enhance() {
    var view = document.getElementById('view');
    if (!view) return;
    /* 2027-01-01 — 운영성 도구(TR 담당자 지정·자문사 요청 발송 패널)는 관리자 화면에만 붙입니다(일반 모드 숨김). */
    var adm = !!(window.NBL && window.NBL.isAdmin && window.NBL.isAdmin());
    /* 5·6. 문구 삭제 + 외부 플랫폼 언급 제거 */
    view.querySelectorAll('p.desc, .desc, .note, .mini').forEach(function (el) {
      if (/오피스·사옥 화주는/.test(el.textContent)) el.textContent = '';
      if (/딜브릿지|DealBridge/i.test(el.textContent)) el.textContent = el.textContent.replace(/딜브릿지|DealBridge/gi, '통합 DB');
    });
    var hash = location.hash || '#home';

    /* 4. 화주 컨택 업데이트 양식 */
    if (false && hash.indexOf('#shippers') === 0 && !document.getElementById('fixShipper')) { /* 화주 상세(인라인 컨택·활동)로 통합 — 중복 패널 숨김 */
      var saved = lsGet('nbl:shipper-contact', []);
      var rows = saved.map(function (r) {
        return '<tr><td>' + esc(r.company) + '</td><td>' + esc(r.owner) + '</td><td>' + esc(r.contact) + '</td><td>' + esc(r.activity) + '</td><td class="mini">' + esc(r.at) + '</td></tr>';
      }).join('');
      var html = panel('fixShipper', '화주 컨택 업데이트',
        '<p class="mini">화주사별로 TFT 담당(4인 중 지정), 컨택포인트, 마케팅·활동 내역을 남깁니다. 관리자 화면과 별도로 화주사 단위로 기록됩니다.</p>' +
        '<div class="formgrid">' +
        '<div class="field"><label>화주사</label><input id="fxCompany" style="' + inputStyle + '" placeholder="화주사명"></div>' +
        '<div class="field"><label>TFT 담당</label><select id="fxOwner" style="' + inputStyle + '">' + TFT.map(function (n) { return '<option>' + n + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label>컨택포인트 (부서·직함)</label><input id="fxContact" style="' + inputStyle + '" placeholder="예) 물류기획팀 팀장"></div>' +
        '<div class="field wide"><label>마케팅·활동 내역</label><textarea id="fxActivity" rows="3" style="' + inputStyle + '" placeholder="예) 12/14 후보 3건 소개, 회신 대기"></textarea></div>' +
        '<div class="field wide"><button class="btn primary sm" id="fxSave">컨택 기록 저장</button></div></div>' +
        (rows ? '<div class="sectitle">저장된 컨택 기록</div><div class="case-scroll"><table><thead><tr><th>화주사</th><th>TFT 담당</th><th>컨택포인트</th><th>마케팅·활동 내역</th><th>기록일</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : ''));
      view.insertAdjacentHTML('beforeend', html);
      var btn = document.getElementById('fxSave');
      if (btn) btn.onclick = function () {
        var rec = { company: document.getElementById('fxCompany').value.trim(), owner: document.getElementById('fxOwner').value, contact: document.getElementById('fxContact').value.trim(), activity: document.getElementById('fxActivity').value.trim(), at: new Date().toISOString().slice(0, 10) };
        if (!rec.company) { alert('화주사를 입력해 주세요.'); return; }
        var list = lsGet('nbl:shipper-contact', []); list.unshift(rec); lsSet('nbl:shipper-contact', list); enhanceRefresh();
      };
    }

    /* 10. TR 건별 담당자 지정 — 관리자 전용 */
    if (adm && hash.indexOf('#tr') === 0) {
      var owners = lsGet('nbl:tr-owner', {});
      view.querySelectorAll('tr[data-open]').forEach(function (tr) {
        if (tr.querySelector('.fx-owner')) return;
        var id = (tr.getAttribute('data-open') || '').split(':')[1];
        var cell = tr.cells[tr.cells.length - 1];
        if (!cell || !id) return;
        var sel = document.createElement('select');
        sel.className = 'fx-owner'; sel.style.cssText = 'padding:5px 6px;border:1px solid #cfd7e2;border-radius:6px';
        sel.innerHTML = '<option value="">담당 미지정</option>' + TFT.map(function (n) { return '<option' + (owners[id] === n ? ' selected' : '') + '>' + n + '</option>'; }).join('');
        sel.onchange = function () { var o = lsGet('nbl:tr-owner', {}); o[id] = sel.value; lsSet('nbl:tr-owner', o); };
        sel.onclick = function (e) { e.stopPropagation(); };
        cell.innerHTML = ''; cell.appendChild(sel);
      });
    }

    /* 11. 개발·인허가 사업주체 열 */
    if (hash.indexOf('#dev') === 0) {
      var devs = (window.NBL_DATA || {}).dev || [];
      var byName = {}; devs.forEach(function (x) { byName[x.name] = x.sponsor || x.amc || ''; });
      view.querySelectorAll('table').forEach(function (tb) {
        if (tb.querySelector('.fx-sponsor-th')) return;
        var head = tb.querySelector('thead tr'); if (!head) return;
        var th = document.createElement('th'); th.className = 'fx-sponsor-th'; th.textContent = '사업주체'; head.appendChild(th);
        tb.querySelectorAll('tbody tr').forEach(function (tr) {
          if (tr.classList.contains('grp-tr')) return;   /* 권역·소유자별 그룹 머리 행(2027-01-02)은 사업주체 열을 붙이지 않습니다 */
          var name = (tr.cells[0] ? tr.cells[0].textContent : '').trim();
          var td = document.createElement('td'); td.textContent = byName[name] || '미확인'; tr.appendChild(td);
        });
      });
    }

    /* 12. 부지 경공매 표기 + 겹침 안내 */
    if (hash.indexOf('#mpl') === 0 && !document.getElementById('fixMpl')) {
      view.insertAdjacentHTML('afterbegin', panel('fixMpl', '구분 안내',
        '<p class="mini">경·공매 건은 <b>경공매(물류가능부지)</b>로 표기합니다(현재 ' + S.auction + '건). 개발·인허가와 소재지가 겹치는 부지는 ' + S.overlap + '건으로 확인됐습니다.</p>'));
      view.querySelectorAll('tbody tr').forEach(function (tr) {
        if (/공매|경매|수의계약|입찰/.test(tr.textContent) && !/경공매\(물류가능부지\)/.test(tr.textContent)) {
          var c = tr.cells[0]; if (c) c.insertAdjacentHTML('beforeend', ' <span class="tag warn">경공매(물류가능부지)</span>');
        }
      });
    }

    /* 1·2. 베스타스 권역 구분 안내 (지도) — 권역 필터는 ui.js 의 3단계 칩(핵심·1차·2차 확장)이
       단독으로 계산합니다. 여기서 버튼을 또 만들면 같은 일을 하는 버튼이 둘로 보여 지웠습니다(2026-12-15). */

    /* 13. 요청·회신: LM 담당자 지정 발송 — 관리자 전용(일반 모드에서는 #requests 자체가 열리지 않음) */
    if (adm && hash.indexOf('#requests') === 0 && !document.getElementById('fixReq')) {
      var partners = (window.NBL && window.NBL.partners && window.NBL.partners()) || (window.NBL_CONFIG || {}).partners || [];
      var trs = ((window.NBL_DATA || {}).tr || []).concat((window.NBL_DATA || {}).buys || []);
      var html2 = panel('fixReq', '자문사 LM 담당자 지정 발송',
        '<p class="mini">NAI 임직원·에스원·컬리어스·알스퀘어 등 자문사 LM 담당자를 지정해 요청서를 보낼 수 있습니다. 담당자 목록은 운영 탭과 연계됩니다(운영 탭에서 이름·메일을 등록하면 여기에도 반영).</p>' +
        '<div class="formgrid">' +
        '<div class="field"><label>LM 담당자</label><select id="fxPartner" style="' + inputStyle + '">' + partners.map(function (p) { return '<option value="' + esc(p.email || '') + '">' + esc(p.name) + (p.email ? ' (' + esc(p.email) + ')' : ' (메일 미등록)') + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label>연결 TR·매입 건</label><select id="fxTr" style="' + inputStyle + '">' + trs.map(function (x) { return '<option>' + esc((x.no || '') + ' · ' + (x.company || '')) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field wide"><label>요청 내용</label><textarea id="fxReqBody" rows="4" style="' + inputStyle + '" placeholder="조건에 맞는 물건·자료 회신을 요청합니다."></textarea></div>' +
        '<div class="field wide"><button class="btn primary sm" id="fxSend">메일로 발송</button> <button class="btn sm line" id="fxCopy">요청서 복사</button></div></div>');
      view.insertAdjacentHTML('afterbegin', html2);
      var send = document.getElementById('fxSend'), copy = document.getElementById('fxCopy');
      function reqText() { return '[요청] ' + document.getElementById('fxTr').value + '\n\n' + document.getElementById('fxReqBody').value; }
      if (send) send.onclick = function () {
        var to = document.getElementById('fxPartner').value;
        if (!to) { alert('담당자 메일이 등록되지 않았습니다. 운영 탭에서 먼저 등록해 주세요.'); return; }
        location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent('[요청] ' + document.getElementById('fxTr').value) + '&body=' + encodeURIComponent(reqText());
      };
      if (copy) copy.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(reqText()); alert('요청서를 복사했습니다.'); };
    }
    labelTables(view);
  }
  function enhanceRefresh() { ['fixShipper'].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); }); enhance(); }

  var timer = null;
  new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(enhance, 60); })
    .observe(document.getElementById('view') || document.body, { childList: true, subtree: false });
  /* 부분 갱신(개략 설계 선택 변경 등) 뒤에도 표 라벨(data-l)을 다시 붙입니다. */
  var labTimer = null;
  new MutationObserver(function () { clearTimeout(labTimer); labTimer = setTimeout(function () { labelTables(); }, 100); })
    .observe(document.getElementById('view') || document.body, { childList: true, subtree: true });
  ['modalBody', 'drawerBody'].forEach(function (id) {
    var b = document.getElementById(id);
    if (b) new MutationObserver(function () { clearTimeout(labTimer); labTimer = setTimeout(function () { labelTables(); }, 60); }).observe(b, { childList: true, subtree: true });
  });
  window.addEventListener('hashchange', function () { setTimeout(enhance, 80); });
  setTimeout(enhance, 120);
})();
