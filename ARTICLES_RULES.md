# 아티클 작성·발행 규칙 (ARTICLES_RULES) — v1.0 (2026-12-21 제정)

이 저장소에 게시되는 모든 아티클은 아래 5개 조항을 발행 전에 자동 검사(`tools/article_lint.py`)로 통과해야 합니다.
전체 기준·근거·예시: `deliverables/아티클_발행_기준_20261221.md` (+ `.pdf`).

## 5개 조항 (요약)

| 조항 | 통과 조건 | 반려(FAIL) |
|---|---|---|
| **A. 원문 유사도** | 원문과 공백 제외 연속 일치 **20자 미만** (15~19자는 경고) | 20자 이상 1건 이상 |
| **B. 직접인용** | 문장 1개당 1회, 본문 글자 수 10% 이내, 인용 직후 매체·날짜 표기(`"..."`만 직접인용, 강조는 `'...'`) | 다중 인용·10% 초과·출처 없는 인용 |
| **C. 출처 표기** | JSON `source`·`date`·`source_url` 필수, HTML·MD 블록마다 `(매체 날짜)` | 필드 누락, 블록 출처 없음(신규) |
| **D. 교차 중복** | NBL↔딜브릿지/캐마, 같은 사이트 다른 기사 간 **30자 미만** (20~29자는 경고) | 30자 이상. 단 딜브릿지↔캐마의 같은 정본 데일리 브리핑·trend 기사(공유 게재 페어)는 예외 |
| **E. 기타** | 추측·미확인 없음, 100 이상 수치 단위, 개인정보 없음 | 전화·이메일·주민번호형 문자열 |

- 판정: **PASS**(경고 포함) / **FAIL**(반려 → 문장 재작성 후 재검사) / **INCOMPLETE**(원문 텍스트 미확보 → `source_text` 저장 후 재검사).
- 신규 아티클은 원문 URL(`source_url`)과 원문 스니펫(`source_text`, 페이월·404 대비)을 반드시 남긴다. URL이 있으면 `--fetch-source`로 원문 본문을 받아 대조한다.
- 표준 고지·면책 문구는 `tools/data/boilerplate_allowlist.json`에 등록된 것만 D 교차 중복에서 제외한다.
- 기존 게재분 검사는 `--legacy` 모드(원문 대조 불가·블록 출처 누락을 WARN으로 집계).

## 검사기 실행

```bash
# JSON 아티클 1건
python3 tools/article_lint.py --article art.json --out report.json

# HTML 아티클(원문 스니펫 모음과 대조)
python3 tools/article_lint.py --html ../../deliverables/articles/daily_YYYYMMDD.html \
    --source-text-file ../../tools/data/original_snippets_20261221.json --out report.json

# 자가시험
python3 tools/tests/test_article_lint.py
```

- 종료 코드: 0 PASS / 2 FAIL / 3 INCOMPLETE. FAIL 0·INCOMPLETE 0일 때만 업로드한다.
- `tools/article_lint.py`는 워크스페이스 정본 `tools/article_lint.py`와 **바이트 동일 사본**이다(수정은 정본에서 하고 3개 저장소 사본을 함께 복사).
- 딜브릿지 시트 스냅샷(교차 중복 대조용)은 워크스페이스에서 `python3 tools/pull_dealbridge_articles.py`로 갱신한다.

## NBL(nai-biscuit-logistics, 이 저장소) 적용 메모

- 수집 뉴스는 `data/nbl_articles.js` → `window.NBL_ARTICLES.items[]` (append-only). 항목 필드: `title, publisher, published_at, summary, body, url, publisher_url, tags, source_query, id, source_url, source_text`.
- 2026-12-21 마이그레이션으로 `source_url`(기존 `url` 값) · `source_text` 필드를 추가했다(`tools/migrate_article_fields.py`). 수집 뉴스의 `url`은 곧 원문 URL이다.
- NBL 항목은 외부 발행처 요약문(RSS)이므로 B(직접인용)·C(블록 출처) 기준은 적용하지 않고, **D 교차 중복(NBL↔딜브릿지/캐마 30자 이상)** 만 검사한다. 새 데일리 브리핑을 올릴 때 NBL에 이미 실린 요약 문장과 30자 이상 겹치면 **브리핑 문장을 먼저 바꾼다**(NBL 수집문은 손대지 않는다).
- 이 저장소의 `tools/article_lint.py`는 정본 사본이다(버전 v1.0.0).
- **NBL은 물류만 다룬다(2026-12-25 준오님 지시)** — 순수 데이터센터·AIDC·GPU(비물류) 기사는 `data/nbl_articles.js`에 넣지 않는다. 수집 스크립트 `tools/nbl_sync/pull_articles.py`의 `is_non_logistics_dc()`가 물류 단서 없는 DC 기사를 거부한다. 단, 물류센터·공장을 데이터센터로 바꾸는 전환·리모델링 기사나 물류가 핵심 내용인 기사(물류센터 공실률·아침 브리핑 등)는 물류 보도이므로 유지한다.
- 아티클 화면은 물류 보도를 **테마별 묶음**(매각·매입 / 개발·인허가 / 임대차·공실 / 운용·투자 / 시장동향·정책)으로 보여 준다 — 태그 기준 주 테마 1곳 귀속, 월별 필터는 그대로.
