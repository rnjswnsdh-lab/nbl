#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""아티클 팝업·더 보기 검증 + 새로 고침 검증.

  python3 tools/qa_article.py --base http://127.0.0.1:8771 --out screenshots/qa
"""
import argparse, json, os
from playwright.sync_api import sync_playwright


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
        pg.goto(a.base + '/app.html#home'); pg.wait_for_timeout(1200)
        # 홈 아티클 패널 펼치기
        if not pg.is_visible('#artList'):
            try:
                pg.click('[data-hmkt]')
                pg.wait_for_timeout(300)
            except Exception:
                pass
        out['label_today'] = pg.eval_on_selector_all('.hmk-h', 'els=>els.map(e=>e.innerText.trim())')
        out['art_items_home'] = pg.eval_on_selector_all('#artList .art-item', 'els=>els.length')
        out['art_first'] = pg.eval_on_selector('#artList .art-item', 'e=>e.innerText.replace(/\\s+/g," ")')
        out['old_wording'] = {'최신 물류 보도': pg.evaluate('document.body.innerText.includes("최신 물류 보도")'),
                              '물류 보도': pg.evaluate('document.body.innerText.includes("물류 보도")')}
        pg.eval_on_selector('#artList', 'e=>e.scrollIntoView({block:"start"})')
        pg.wait_for_timeout(200)
        pg.screenshot(path=os.path.join(a.out, 'e-today-articles.png'))
        # 더 보기
        pg.click('[data-artmore]')
        pg.wait_for_timeout(700)
        out['art_items_after_more'] = pg.eval_on_selector_all('#artList .art-item', 'els=>els.length')
        out['art_foot'] = pg.inner_text('.artfoot') if pg.is_visible('.artfoot') else ''
        pg.screenshot(path=os.path.join(a.out, 'f-articles-more.png'))
        # 항목 클릭 → 팝업
        pg.click('#artList .art-item >> nth=0')
        pg.wait_for_timeout(500)
        out['modal_open'] = pg.eval_on_selector('#modal', 'e=>e.classList.contains("open")')
        out['modal_title'] = pg.inner_text('#modalTitle')
        out['modal_body'] = pg.inner_text('#modalBody')[:400]
        out['modal_foot'] = pg.inner_text('#modalFoot')
        out['foot_has_wonmun'] = pg.evaluate('document.getElementById("modalFoot").innerHTML.includes("원문 보기")')
        out['foot_href'] = pg.eval_on_selector('#modalFoot a', 'e=>e.getAttribute("href")') if pg.query_selector('#modalFoot a') else ''
        pg.screenshot(path=os.path.join(a.out, 'g-article-modal.png'))
        # ESC 닫기
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        out['modal_closed_esc'] = pg.eval_on_selector('#modal', 'e=>!e.classList.contains("open")')
        # 배경 클릭 닫기
        pg.click('#artList .art-item >> nth=1'); pg.wait_for_timeout(400)
        pg.mouse.click(30, 500); pg.wait_for_timeout(300)
        out['modal_closed_backdrop'] = pg.eval_on_selector('#modal', 'e=>!e.classList.contains("open")')
        # 아티클 목록으로
        pg.click('#artList .art-item >> nth=2'); pg.wait_for_timeout(400)
        pg.click('[data-artlist]'); pg.wait_for_timeout(400)
        out['modal_closed_list'] = pg.eval_on_selector('#modal', 'e=>!e.classList.contains("open")')
        # 새로 고침
        out['stamp_before'] = pg.inner_text('#syncStamp')
        pg.click('#reloadBtn')
        pg.wait_for_timeout(2500)
        out['sync_notice'] = pg.inner_text('#syncNot')
        out['stamp_after'] = pg.inner_text('#syncStamp')
        pg.screenshot(path=os.path.join(a.out, 'h-refresh.png'))
        out['errors'] = errs[:6]
        b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
