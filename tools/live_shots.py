#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""라이브 화면 증빙 캡처 — 핵심/1차/2차 확장, 오늘 아티클 팝업, 새로 고침."""
import argparse, json, os
from playwright.sync_api import sync_playwright

BASE = 'https://rnjswnsdh-lab.github.io/nbl/'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='screenshots/live')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    o = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1440, 'height': 1000})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE + 'index.html')
        pg.fill('#name', '권준오'); pg.fill('#email', 'jk@naikorea.com')
        pg.click('#loginForm button[type=submit]')
        pg.wait_for_url('**/app.html', timeout=15000)
        pg.goto(BASE + 'app.html#map'); pg.wait_for_timeout(3000)
        o['stage_default'] = pg.eval_on_selector_all('button.chip.on[data-vstage]', 'els=>els.map(e=>e.getAttribute("data-vstage"))')
        o['rows_default'] = pg.eval_on_selector_all('.vt tbody tr', 'els=>els.length')
        o['ext_default'] = pg.eval_on_selector_all('.vt tbody tr', 'els=>els.filter(e=>/안성|이천|평택|안산|광주/.test(e.innerText)).length')
        o['count_default'] = pg.inner_text('#mapCount')
        pg.screenshot(path=os.path.join(a.out, '1-core-default.png'))
        pg.click('button.chip[data-vstage="1"]'); pg.wait_for_timeout(1500)
        o['rows_stage1'] = pg.eval_on_selector_all('.vt tbody tr', 'els=>els.length')
        pg.screenshot(path=os.path.join(a.out, '2-ext1.png'))
        pg.click('button.chip[data-vstage="2"]'); pg.wait_for_timeout(1500)
        o['rows_stage2'] = pg.eval_on_selector_all('.vt tbody tr', 'els=>els.length')
        pg.screenshot(path=os.path.join(a.out, '3-ext2.png'))
        pg.click('button.chip[data-vstage="0"]'); pg.wait_for_timeout(1200)
        o['rows_back'] = pg.eval_on_selector_all('.vt tbody tr', 'els=>els.length')
        # 상세 팝업 (용인국제물류단지 4.0 M8)
        try:
            pg.click('[data-vmode="vestas"]'); pg.wait_for_timeout(800)
        except Exception:
            pass
        pg.eval_on_selector('[data-vrow="N-02"]', 'e=>e.click()'); pg.wait_for_timeout(1500)
        o['detail_open'] = pg.eval_on_selector('#mapDetail', 'e=>e.classList.contains("on")')
        o['detail_text'] = pg.inner_text('#mapDetail')[:300] if pg.query_selector('#mapDetail') else ''
        pg.screenshot(path=os.path.join(a.out, '4-detail-m8.png'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
        # 오늘 아티클
        pg.goto(BASE + 'app.html#home'); pg.wait_for_timeout(2500)
        if not pg.query_selector('#artList'):
            try: pg.click('[data-hmkt]')
            except Exception: pass
            pg.wait_for_timeout(600)
        o['art_label'] = pg.eval_on_selector_all('.hmk-h', 'els=>els.map(e=>e.innerText.split(" ")[0])')
        o['art_items'] = pg.eval_on_selector_all('#artList .art-item', 'els=>els.length')
        pg.eval_on_selector('#artList', 'e=>e.scrollIntoView({block:"start"})')
        pg.screenshot(path=os.path.join(a.out, '5-today-articles.png'))
        pg.click('#artList .art-item'); pg.wait_for_timeout(800)
        o['modal_open'] = pg.eval_on_selector('#modal', 'e=>e.classList.contains("open")')
        o['modal_foot'] = pg.inner_text('#modalFoot')
        pg.screenshot(path=os.path.join(a.out, '6-article-modal.png'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
        # 새로 고침
        o['stamp'] = pg.inner_text('#syncStamp')
        pg.click('#reloadBtn'); pg.wait_for_timeout(3000)
        o['notice'] = pg.inner_text('#syncNot')
        o['stamp_after'] = pg.inner_text('#syncStamp')
        pg.screenshot(path=os.path.join(a.out, '7-refresh.png'))
        o['errors'] = errs[:5]
        b.close()
    print(json.dumps(o, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
