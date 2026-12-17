/* NBL 시동 스크립트 — data·store 로드 뒤, ui.js 앞에서 저장 상태를 읽어 들입니다.
   (app.html 인라인 NBL.load() 호출을 defer 스크립트 순서 안으로 옮긴 것 — 2026-12-17) */
try { window.NBL.load(); } catch (e) { /* store.js 미로드 시 ui.js 가 안내 */ }
