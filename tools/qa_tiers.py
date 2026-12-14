#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""핵심/1차/2차 확장 3단계 검증 — 지도 탭 DOM 실측 + 스크린샷."""
import argparse, json, os
from playwright.sync_api import sync_playwright


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='http://127.0.0.1:8771')
    ap.add_argument('--out', default='screenshots/qa')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    o = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1440, 'height': 1000})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(a.base + '/index.html')
        pg.fill('#name', '권준오'); pg.fill('#email', 'jk@naikorea.com')
        pg.click('#loginForm button[type=submit]')
        pg.wait_for_url('**/app.html', timeout=8000)
        pg.goto(a.base + '/app.html#map'); pg.wait_for_timeout(1800)
        o['default_stage'] = pg.eval_on_selector_all('button.chip.on[data-vstage]', 'els=>els.map(e=>e.getAttribute("data-vstage"))')
        o['default_rows'] = pg.eval_on_selector_all('.vtw tbody tr', 'els=>els.length')
        o['default_badges'] = pg.eval_on_selector_all('.vtw .vzone', 'els=>els.map(e=>e.innerText)')
        o['default_regions'] = pg.eval_on_selector_all('.vtw tbody tr', 'els=>els.map(e=>e.innerText.split("\\n")[0])')
        o['label_scope'] = pg.eval_on_selector('button[data-vstage="0"]', 'e=>e.innerText.replace(/\\s+/g," ")')
        pg.screenshot(path=os.path.join(a.out, 'i-stage0-core.png'))
        # 1차
        pg.click('button[data-vstage="1"] >> nth=0'); pg.wait_for_timeout(900)
        o['stage1_rows'] = pg.eval_on_selector_all('.vtw tbody tr', 'els=>els.length')
        o['stage1_badges'] = sorted(set(pg.eval_on_selector_all('.vtw .vzone', 'els=>els.map(e=>e.innerText)')))
        o['stage1_count'] = pg.inner_text('#mapCount')
        pg.screenshot(path=os.path.join(a.out, 'j-stage1.png'))
        # 2차
        pg.click('button[data-vstage="2"] >> nth=0'); pg.wait_for_timeout(900)
        o['stage2_rows'] = pg.eval_on_selector_all('.vtw tbody tr', 'els=>els.length')
        o['stage2_badges'] = sorted(set(pg.eval_on_selector_all('.vtw .vzone', 'els=>els.map(e=>e.innerText)')))
        o['stage2_count'] = pg.inner_text('#mapCount')
        o['stage2_foot'] = pg.inner_text('.vfoot')
        pg.screenshot(path=os.path.join(a.out, 'k-stage2.png'))
        # 다시 핵심
        pg.click('button[data-vstage="0"] >> nth=0'); pg.wait_for_timeout(900)
        o['back_rows'] = pg.eval_on_selector_all('.vtw tbody tr', 'els=>els.length')
        o['back_ext_rows'] = pg.eval_on_selector_all('.vtw tbody tr', 'els=>els.filter(e=>/안성|이천|평택|안산|광주/.test(e.innerText)).length')
        o['errors'] = errs[:5]
        b.close()
    print(json.dumps(o, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
