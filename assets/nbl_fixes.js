/* NBL 수정 반영 (2026-12-14 업무지시 13건) — 1단계: 데이터 보정
   - store.js 로드 전에 실행되어 스냅샷 데이터·설정을 보정합니다.
   - 화면 양식 보정은 assets/nbl_fixes_ui.js (ui.js 로드 후). 2026-12-17 한 파일 2중 로드 → 두 파일로 분리.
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
})();
