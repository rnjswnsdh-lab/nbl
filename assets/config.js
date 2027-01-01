/* =========================================================================
   NAI 리스킷 로지스틱스 (NBL) — 설정
   -------------------------------------------------------------------------
   · 이름·이메일·파트너 목록은 코드에 박지 않고 이 파일에서만 바꿉니다.
   · 관리자 계정은 회사 메일(jk@naikorea.com) 기준입니다.
   · 외부 서비스 메일 도메인은 이 앱에서 쓰지 않습니다.
   ========================================================================= */
window.NBL_CONFIG = {
  appName: 'NAI 비스킷 로지스틱스',
  appShort: 'NBL',
  tagline: '물류 TFT 운영 · 데이터 축적',
  adminEmail: 'jk@naikorea.com',          // 관리자 식별용 — 회사 메일
  mailDomain: 'naikorea.com',             // 이 도메인 메일만 멤버로 인정

  /* 로그인 — 본인 이름 + 회사 메일. accessCode 를 채우면 코드 한 개를 더 확인합니다. */
  accessCode: '',

  /* 멤버 명부 — 이사 3인은 이메일을 관리자가 초대하면서 채웁니다(초대 메일 발송은 하지 않음). */
  members: [
    { name: '권준오', title: '상무', email: 'jk@naikorea.com', role: 'admin' },
    { name: '박태현', title: '이사', email: '', role: 'member' },
    { name: '최병록', title: '이사', email: '', role: 'member' },
    { name: '서호섭', title: '이사', email: '', role: 'member' }
  ],

  /* 외부 요청·회신 대상 — 자문사 LM 담당자 그룹. 개인 이름·메일은 여기에 넣지 않고
     운영 탭의 주소록(비공개)에서 불러옵니다. 주소록이 비어 있으면 이 그룹 이름만 보입니다. */
  partners: [
    { id: 'grp-NAI 임직원', name: 'NAI 임직원 LM 담당자', kind: 'NAI LM 담당', email: '' },
    { id: 'grp-에스원', name: '에스원 LM 담당자', kind: '자문사 LM', email: '' },
    { id: 'grp-컬리어스', name: '컬리어스 LM 담당자', kind: '자문사 LM', email: '' },
    { id: 'grp-알스퀘어', name: '알스퀘어 LM 담당자', kind: '자문사 LM', email: '' },
    { id: 'grp-기타 자문사', name: '기타 자문사 LM 담당자', kind: '자문사 LM', email: '' }
  ],

  /* 외부 발송 — 관리자 확인 전에는 초안 저장까지만 동작합니다. */
  outbound: { enabled: false, note: '메일 발송은 관리자 확인 전까지 비활성 — 요청서 초안 저장까지만 됩니다.' },

  /* 메일 수신 자동 등록 — NAI 메일함 연결 전에는 수동 붙여넣기만 동작합니다. */
  inbound: { connected: false, mailbox: 'jk@naikorea.com', note: 'NAI 메일함 미연결 — 지금은 붙여넣기로 등록하고, 검토 후 확정합니다.' },

  gapDays: 30,                 // 활동 공백 기준(일)
  snapshotAsOf: '2026-12-11',  // 데이터 스냅샷 기준일

  /* 카카오맵 JavaScript 키 — 지도 탭에서 사용합니다.
     카카오 개발자 콘솔 → 내 애플리케이션 → [플랫폼] → Web 플랫폼에
     이 앱을 여는 도메인(예: https://rnjswnsdh-lab.github.io)이 등록되어 있어야 합니다.
     등록되지 않은 도메인에서는 SDK가 401(domain mismatched)로 막히고, 앱은 도형 지도 + 사유 표시로 대체됩니다. */
  KAKAO_JS_KEY: '38ad693430e19f1395ff6005d6250dce',

  /* 지형(DEM) — 2027-01-01
     provider: 'auto' → vworld(키 있을 때) → terrarium(AWS Open Data 30m급) → open-meteo(Copernicus GLO-90) 순서로 시도.
     rnjswnsdh-lab.github.io 용 브이월드 개발키(서비스명 'NBL 3D 물류 지도') 2027-01-01 발급 → 만료 2027-07-01.
     ※ 다른 도메인용 키는 넣지 않으며, 키가 없으면 공개 DEM을 자동으로 씁니다. */
  terrain: { provider: 'auto', vworldKey: 'CDA3A4CC-8023-44A1-9D92-5B8C3AB0770C', vworldDomain: 'https://rnjswnsdh-lab.github.io' }
};
