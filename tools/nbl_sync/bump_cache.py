#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NBL 캐시 버스터 갱신 (GitHub Actions 일일 수집용)

  python3 tools/nbl_sync/bump_cache.py [--market] [--articles] [--rtms] [--dry-run]

  --market    data/nbl_market.js 가 바뀌었을 때 → app.html 의 data/nbl_market.js?v=YYYYMMDDx
  --articles  data/nbl_articles.js 가 바뀌었을 때 → assets/ui.js 의 var VER = 'YYYYMMDDx'
              와 app.html 의 assets/ui.js?v=YYYYMMDDx (지연 로드 캐시 버스터)
  --rtms      data/nbl_rtms_deals.js 가 바뀌었을 때 → app.html 의 data/nbl_rtms_deals.js?v=YYYYMMDDx

버전은 오늘(KST) 날짜 + a,b,c… 이다. 지금 저장소에 있는 버전이 이미 오늘 날짜면 다음 문자로 올린다.
(기존 mbl 저장소용 bump_cache.py 와 같은 규칙 — 파일 전체의 v= 를 한꺼번에 바꾸지 않고
 수집으로 바뀐 데이터 파일의 버전만 올린다.)
"""
import os, re, sys, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KST = datetime.timezone(datetime.timedelta(hours=9))


def find_versions(text):
    return re.findall(r"v=(\d{8}[a-z])", text) + re.findall(r"VER\s*=\s*'(\d{8}[a-z])'", text)


def next_ver(cur_versions):
    today = datetime.datetime.now(KST).strftime("%Y%m%d")
    today_vers = sorted(v for v in cur_versions if v.startswith(today))
    if today_vers:
        last = today_vers[-1][-1]
        return today + (chr(ord(last) + 1) if last < 'z' else 'a')
    return today + 'a'


def main():
    dry = '--dry-run' in sys.argv
    market = '--market' in sys.argv
    articles = '--articles' in sys.argv
    rtms = '--rtms' in sys.argv
    if not market and not articles and not rtms:
        market = articles = rtms = True

    app_path = os.path.join(ROOT, 'app.html')
    idx_path = os.path.join(ROOT, 'index.html')
    ui_path = os.path.join(ROOT, 'assets', 'ui.js')
    app = open(app_path, encoding='utf-8').read()
    ui = open(ui_path, encoding='utf-8').read()
    idx = open(idx_path, encoding='utf-8').read() if os.path.exists(idx_path) else ''

    cur = find_versions(app) + find_versions(ui) + find_versions(idx)
    new = next_ver(cur)
    print('cache version: %s → %s (market=%s, articles=%s)' % (sorted(cur)[-1] if cur else '(없음)', new, market, articles))

    if market:
        app2, n = re.subn(r'(data/nbl_market\.js\?v=)\d{8}[a-z]', r'\g<1>' + new, app)
        print('app.html data/nbl_market.js → %s (%d곳)' % (new, n))
        app = app2
    if rtms:
        app2, n = re.subn(r'(data/nbl_rtms_deals\.js\?v=)\d{8}[a-z]', r'\g<1>' + new, app)
        if n == 0:
            raise SystemExit('app.html 에서 data/nbl_rtms_deals.js?v= 를 찾지 못했습니다 — 캐시 버스터를 갱신하지 못함')
        print('app.html data/nbl_rtms_deals.js → %s (%d곳)' % (new, n))
        app = app2
    if articles:
        app2, n = re.subn(r'(assets/ui\.js\?v=)\d{8}[a-z]', r'\g<1>' + new, app)
        print('app.html assets/ui.js → %s (%d곳)' % (new, n))
        app = app2
        ui2, n = re.subn(r"(var VER = ')\d{8}[a-z](')", r'\g<1>' + new + r'\g<2>', ui)
        if n == 0:
            raise SystemExit('assets/ui.js 에서 var VER 를 찾지 못했습니다 — 캐시 버스터를 갱신하지 못함')
        print('assets/ui.js VER → %s (%d곳)' % (new, n))
        ui = ui2

    if dry:
        return
    open(app_path, 'w', encoding='utf-8').write(app)
    if articles:
        open(ui_path, 'w', encoding='utf-8').write(ui)


if __name__ == '__main__':
    main()
