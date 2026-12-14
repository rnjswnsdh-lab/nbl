/* NBL 수정 반영 (2026-12-14 업무지시 13건)
   - 데이터 보정은 store.js 로드 전에, 화면 양식은 ui.js 로드 후에 적용됩니다.
   - 공개 범위·인증 방식은 바꾸지 않습니다. */
(function () {
  'use strict';
  var CORE = ['용인', '오산', '화성', '수원'];
  var TFT = ['권준오', '박태현', '최병록', '서호섭'];
  var stats = { vestasCore: 0, vestasOut: 0, addrCheck: [], overlap: 0, auction: 0, kbProps: 0 };

  function normAddr(s) {
    return String(s || '').replace(/\s+/g, '').replace(/경기도|경기/g, '').replace(/일원|일대|외\d+필지/g, '');
  }

  /* ── 1단계: 데이터 보정 (store 로드 전) ─────────────────────────────── */
  if (!window.__NBL_FIX_DATA__) {
    window.__NBL_FIX_DATA__ = true;
    var D = window.NBL_DATA || {};
    var V = window.NBL_VESTAS || {};
    var CFG = window.NBL_CONFIG || {};

    /* 13. 요청·회신 대상: 자문사 LM 담당자 (운영 탭과 같은 목록 사용) */
    CFG.partners = [
      { id: 'lm-nai', name: 'NAI 임직원 (권준오 상무)', kind: 'NAI LM 담당', email: 'jk@naikorea.com', memo: '내부 담당' },
      { id: 'lm-s1', name: '에스원 LM 담당자', kind: '자문사 LM', email: '', memo: '운영 탭에서 메일 등록' },
      { id: 'lm-colliers', name: '컬리어스 LM 담당자', kind: '자문사 LM', email: '', memo: '운영 탭에서 메일 등록' },
      { id: 'lm-rsquare', name: '알스퀘어 LM 담당자', kind: '자문사 LM', email: '', memo: '운영 탭에서 메일 등록' },
      { id: 'lm-etc', name: '기타 자문사 LM 담당자', kind: '자문사 LM', email: '', memo: '운영 탭에서 이름·메일 등록' }
    ];

    /* 1·2. 베스타스 후보: 권역 구분 + 지번 재확인 표시 */
    (V.items || []).forEach(function (x) {
      x.scope = CORE.indexOf(x.region) >= 0 ? '핵심권역' : '권역 외(참고)';
      if (x.scope === '핵심권역') stats.vestasCore++; else stats.vestasOut++;
      var a = String(x.address || '');
      if (/국제물류|M8블록|M4|M6/.test(String(x.name || '') + a)) {
        x.addr_note = '단지 대표지번은 용인시 처인구 고림동 산28-6 일원(M2블록 공시 기준). 블록별 지번은 고시 도면 확인 중이라 임의로 적지 않았습니다.';
        stats.addrCheck.push(x.no + ' ' + x.name);
      } else if (/지번 미확인|일원|일대|\(평택항\)|유통3부지/.test(a)) {
        x.addr_note = '지번 재확인 필요 — 현재 표기는 일원 단위입니다.';
        stats.addrCheck.push(x.no + ' ' + x.name + ' (' + a + ')');
      }
      if (x.scope !== '핵심권역') x.grp = (x.grp ? x.grp + ' · ' : '') + '권역 외(참고)';
    });
    if (V.meta) V.meta.scope_note = '핵심권역(용인·오산·화성·수원) ' + stats.vestasCore + '건 / 권역 외 참고 ' + stats.vestasOut + '건으로 구분해 표시합니다.';

    /* 3. KB자산운용 소개 물건 표시 */
    (D.props || []).forEach(function (x) {
      if (/KB자산운용/.test(String(x.amc || ''))) {
        stats.kbProps++;
        if (!/KB자산운용 소개/.test(String(x.notes || ''))) x.notes = '[KB자산운용 소개 물건] ' + (x.notes || '');
        x.intro = 'KB자산운용';
      }
    });

    /* 7·8·9·10. TR·매입: 베스타스/KB/케펠 건 확인 + TR-261125-04 표기 수정 + 담당 필드 */
    (D.tr || []).concat(D.buys || []).forEach(function (x) {
      if (x.no === 'TR-261125-04') {
        x.company = 'KB자산운용';
        x.memo = String(x.memo || '').replace(/쿠팡 CLS/g, 'KB자산운용');
        x.title = String(x.title || '').replace(/쿠팡 CLS/g, 'KB자산운용');
      }
      if (!('owner' in x)) x.owner = '';
    });

    /* 11. 개발·인허가 사업주체 */
    (D.dev || []).forEach(function (x) {
      x.sponsor = x.amc || x.owner || '';
    });

    /* 12. 물류가능부지·개발인허가 겹침 + 경공매 표기 */
    var devAddr = {};
    (D.dev || []).forEach(function (x) { var k = normAddr(x.address); if (k) devAddr[k] = x.name; });
    (D.mpl || []).forEach(function (x) {
      var k = normAddr(x.address);
      if (k && devAddr[k]) { x.overlap_dev = devAddr[k]; stats.overlap++; }
      if (/경매|공매/.test(String(x.sub || '') + String(x.grp || '') + String(x.status || ''))) {
        x.auction_label = '경공매(물류가능부지)';
        stats.auction++;
      }
    });

    window.__NBL_FIX_STATS__ = stats;
    return;
  }

  /* ── 2단계: 화면 양식 (ui 로드 후) ──────────────────────────────────── */
  var S = window.__NBL_FIX_STATS__ || stats;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function panel(id, title, body) {
    return '<div class="panel" id="' + id + '"><header><h2>' + title + '</h2></header><div class="body">' + body + '</div></div>';
  }
  var inputStyle = 'width:100%;padding:8px 10px;border:1px solid #cfd7e2;border-radius:6px';

  function enhance() {
    var view = document.getElementById('view');
    if (!view) return;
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

    /* 10. TR 건별 담당자 지정 */
    if (hash.indexOf('#tr') === 0) {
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

    /* 1·2. 베스타스 권역 구분 안내 (지도) */
    if (hash.indexOf('#map') === 0 && !document.getElementById('fixVestas')) {
      var side = document.getElementById('mapSide') || view;
      side.insertAdjacentHTML('beforeend', panel('fixVestas', '베스타스 후보 권역 구분',
        '<p class="mini">핵심권역(용인·오산·화성·수원) <b>' + S.vestasCore + '건</b> · 권역 외 참고 <b>' + S.vestasOut + '건</b>으로 구분했습니다. 지번 재확인 대상 ' + S.addrCheck.length + '건은 상세에 사유를 표시합니다.</p>' +
        '<button class="btn sm line" id="fxCoreOnly">핵심권역만 보기</button>'));
      var b = document.getElementById('fxCoreOnly');
      if (b) b.onclick = function () {
        document.querySelectorAll('.vsec-vestas tbody tr, .vlist tbody tr').forEach(function (tr) {
          if (/안성|이천|광주|평택|안산/.test(tr.textContent)) tr.style.display = 'none';
        });
      };
    }

    /* 13. 요청·회신: LM 담당자 지정 발송 */
    if (hash.indexOf('#requests') === 0 && !document.getElementById('fixReq')) {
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
  }
  function enhanceRefresh() { ['fixShipper'].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); }); enhance(); }

  var timer = null;
  new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(enhance, 60); })
    .observe(document.getElementById('view') || document.body, { childList: true, subtree: false });
  window.addEventListener('hashchange', function () { setTimeout(enhance, 80); });
  setTimeout(enhance, 120);
})();
