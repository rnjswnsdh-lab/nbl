#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NBL 화면 점검 — 로그인 → 탭·목록 건수·권역 노출 확인 → 스크린샷.

사용:
  python3 tools/qa_check.py --base http://127.0.0.1:8771 --out screenshots/qa
"""
import argparse, json, os, sys
from playwright.sync_api import sync_playwright

LOGIN = {'name': '권준오', 'email': 'jk@naikorea.com'}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='http://127.0.0.1:8771')
    ap.add_argument('--out', default='screenshots/qa')
    ap.add_argument('--only', default='')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    logs = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1440, 'height': 1000})
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append('pageerror: ' + str(e)))
        pg.goto(args.base + '/index.html')
        pg.fill('#name', LOGIN['name'])
        pg.fill('#email', LOGIN['email'])
        pg.click('#loginForm button[type=submit]')
        pg.wait_for_url('**/app.html', timeout=8000)
        pg.wait_for_timeout(1500)
        for t in ['#home', '#map', '#market', '#shippers', '#tr', '#lm', '#mpl', '#review', '#dev']:
            pg.goto(args.base + '/app.html' + t)
            pg.wait_for_timeout(900)
            txt = pg.inner_text('#view')
            shot = os.path.join(args.out, 'view%s.png' % t.replace('#', '-'))
            pg.screenshot(path=shot, full_page=False)
            print(t, 'len', len(txt), '| 안성', txt.count('안성'), '이천', txt.count('이천'),
                  '평택', txt.count('평택'), '안산', txt.count('안산'), '광주', txt.count('광주'),
                  '| 보도', txt.count('물류 보도') + txt.count('최신 물류'), '| shot', shot)
        print('--- console ---')
        for l in logs[:40]:
            print(l)
        b.close()


if __name__ == '__main__':
    main()
