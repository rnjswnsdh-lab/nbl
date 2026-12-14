#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""베스타스 수요 권역 화면 검증 — 지도 탭에서 후보 표·목록·건수·상세를 실제 DOM으로 셉니다.

  python3 tools/qa_vestas.py --base http://127.0.0.1:8771 --out screenshots/qa
"""
import argparse, json, os
from playwright.sync_api import sync_playwright

EXT = ['안성', '이천', '평택', '안산', '광주']
DEM = ['용인', '오산', '화성', '수원']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='http://127.0.0.1:8771')
    ap.add_argument('--out', default='screenshots/qa')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    out = {}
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

        # 1) 임차 후보 표
        rows = pg.eval_on_selector_all('.vtw tbody tr', 'els => els.map(e => e.innerText.replace(/\\s+/g," ").trim())')
        out['table_rows'] = len(rows)
        out['table_ext_hits'] = [r for r in rows if any(x in r for x in EXT)]
        out['table_dem_hits'] = [r[:20] for r in rows if any(x in r for x in DEM)]
        out['tab_label'] = pg.inner_text('.vmode-tabs')
        out['map_count'] = pg.inner_text('#mapCount')
        out['map_count_sub'] = pg.inner_text('#mapCountSub')
        pg.screenshot(path=os.path.join(a.out, 'a-default.png'))

        # 2) 베스타스 후보만
        pg.click('.mftitle ~ .mchips') if False else None
        pg.click('button[data-solo="vestas"]')
        pg.wait_for_timeout(900)
        vrows = pg.eval_on_selector_all('#mapList .vrow', 'els => els.map(e => e.innerText.replace(/\\s+/g," ").trim())')
        out['solo_rows'] = len(vrows)
        out['solo_ext_hits'] = [r for r in vrows if any(x in r for x in EXT)]
        out['solo_count'] = pg.inner_text('#mapCount')
        out['solo_sub'] = pg.inner_text('#mapCountSub')
        out['solo_marker_count'] = pg.evaluate('(window.__qaMarkers||0)')
        pg.screenshot(path=os.path.join(a.out, 'b-solo.png'))

        # 3) 수요 권역만 (SOLO 끈 상태에서)
        pg.click('button[data-solo="vestas"]')   # 해제
        pg.wait_for_timeout(500)
        pg.click('button[data-donly="1"] >> nth=0')
        pg.wait_for_timeout(900)
        drows = pg.eval_on_selector_all('#mapList .mrow', 'els => els.map(e => e.innerText.replace(/\\s+/g," ").trim())')
        out['donly_rows'] = len(drows)
        out['donly_ext_hits'] = [r for r in drows if any(x in r for x in EXT)]
        out['donly_count'] = pg.inner_text('#mapCount')
        out['donly_sub'] = pg.inner_text('#mapCountSub')
        pg.screenshot(path=os.path.join(a.out, 'c-donly.png'))

        # 4) 상세 팝업
        pg.click('#mapList .vrow >> nth=0')
        pg.wait_for_timeout(800)
        out['detail_on'] = pg.eval_on_selector('#mapDetail', 'e => e.classList.contains("on")')
        out['detail_is_overlay'] = pg.eval_on_selector('#mapDetail', 'e => getComputedStyle(e).position')
        out['detail_has_card'] = pg.eval_on_selector('#mapDetail', 'e => !!e.querySelector(".mpcard")')
        out['detail_ext'] = [x for x in EXT if x in pg.inner_text('#mapDetail')]
        pg.screenshot(path=os.path.join(a.out, 'd-detail.png'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
        out['detail_closed_by_esc'] = pg.eval_on_selector('#mapDetail', 'e => !e.classList.contains("on")')

        # 5) 문서 전체에서 확장 권역명 (지도 탭, 임차 후보 영역만)
        out['side_text_ext'] = {x: pg.eval_on_selector('.mside', '(e,x)=>e.innerText.split(x).length-1', x) for x in EXT}
        out['html_len'] = pg.evaluate('document.documentElement.innerHTML.length')
        out['errors'] = errs[:5]
        b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
