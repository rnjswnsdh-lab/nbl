#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NBL 일일 수집 진입점 — GitHub Actions 에서 하루 한 번 실행 (기존 스크립트를 그대로 감싼다)

  1) tools/nbl_sync/pull_market.py        — 권역별 임대료 스냅샷 append + nbl_market.js 갱신
  2) tools/nbl_sync/pull_articles.py --max=80 — 구글뉴스 RSS 물류 보도 append
  3) 바뀐 데이터 파일에 맞춰 tools/nbl_sync/bump_cache.py 로 캐시 버스터만 올린다
  4) data/ 3개 파일에서 금지 문자열 0건 확인
  5) 변경 요약을 한 줄로 출력하고 GITHUB_OUTPUT 에 changed=1 / msg=... 를 남긴다

수집·매칭·append 규칙은 기존 스크립트 그대로다(로직 변경 없음 — 경로만 이 저장소 기준).
"""
import json
import os
import re
import subprocess
import sys
import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, 'data')
KST = datetime.timezone(datetime.timedelta(hours=9))

DATA_FILES = ['data/nbl_market.js', 'data/nbl_market_history.js', 'data/nbl_articles.js', 'data/nbl_rtms_deals.js']
FORBIDDEN = re.compile('|'.join(['\ub51c\ube0c\ub9bf\uc9c0', 'deal' + 'bridge', 'OA' + 'AB', 'Acl' + r'\.gs']), re.I)
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')
PHONE = re.compile(r'01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}')


def load_js_var(path):
    s = open(path, encoding='utf-8').read()
    eq = s.index('=', s.index('window.'))
    body = s[s.index('{', eq):].rstrip()
    if body.endswith(';'):
        body = body[:-1]
    return json.JSONDecoder().raw_decode(body)[0]


def snapshot_state():
    arts = load_js_var(os.path.join(DATA, 'nbl_articles.js'))
    hist = load_js_var(os.path.join(DATA, 'nbl_market_history.js'))
    snaps = hist.get('snapshots', [])
    return {
        'articles': arts.get('items', []),
        'snaps': snaps,
        'latest': snaps[-1] if snaps else None,
    }


def git_changed():
    r = subprocess.run(['git', 'status', '--porcelain'], cwd=ROOT, capture_output=True, text=True)
    out = []
    for ln in r.stdout.splitlines():
        if len(ln) > 3:
            out.append(ln[3:].strip().strip('"'))
    return out


def run(cmd):
    print('$', ' '.join(cmd), flush=True)
    r = subprocess.run(cmd, cwd=ROOT)
    if r.returncode != 0:
        raise SystemExit('실패(exit %d): %s' % (r.returncode, ' '.join(cmd)))


def region_changes(prev, latest):
    """직전 스냅샷 대비 권역×온도 평균 임대료가 바뀐 칸 수."""
    if not prev or not latest:
        return 0
    a = {(x['region'], x['temp']): x.get('rent_avg') for x in prev.get('rows', [])}
    b = {(x['region'], x['temp']): x.get('rent_avg') for x in latest.get('rows', [])}
    return sum(1 for k in set(a) | set(b) if a.get(k) != b.get(k))


def main():
    now = datetime.datetime.now(KST)
    today = now.strftime('%Y-%m-%d')
    before = snapshot_state()

    # 1) 시장지표 · 2) 아티클 — 기존 스크립트 그대로
    run([sys.executable, os.path.join(HERE, 'pull_market.py')])
    run([sys.executable, os.path.join(HERE, 'pull_articles.py'), '--max=80'])

    changed = git_changed()
    print('changed files:', changed)
    market_changed = any(f in changed for f in ('data/nbl_market.js', 'data/nbl_market_history.js'))
    articles_changed = 'data/nbl_articles.js' in changed

    # 3) 캐시 버스터 — 바뀐 데이터 파일만
    if market_changed or articles_changed:
        cmd = [sys.executable, os.path.join(HERE, 'bump_cache.py')]
        if market_changed:
            cmd.append('--market')
        if articles_changed:
            cmd.append('--articles')
        run(cmd)

    # 4) 금지 문자열 검사 (데이터 파일 3개)
    bad = []
    for rel in DATA_FILES:
        s = open(os.path.join(ROOT, rel), encoding='utf-8').read()
        for m in FORBIDDEN.finditer(s):
            bad.append((rel, m.group(0)))
    if bad:
        raise SystemExit('금지 문자열 발견: %s' % bad[:10])

    # 개인정보(이메일·휴대폰) — 늘어난 경우에만 경고 (RSS 설명문에 실린 매체 연락처 등 기존 수집분은 그대로)
    em_before = sum(len(EMAIL.findall(x.get('summary', '') + x.get('title', ''))) for x in before['articles'])
    em_after = sum(len(EMAIL.findall(x.get('summary', '') + x.get('title', ''))) for x in
                   load_js_var(os.path.join(DATA, 'nbl_articles.js')).get('items', []))
    if em_after > em_before:
        print('::warning::새 수집분에서 이메일 %d건이 늘었습니다 — 확인 필요' % (em_after - em_before))

    after = snapshot_state()
    n_before, n_after = len(before['articles']), len(after['articles'])
    added_ids = set(x.get('id') for x in after['articles']) - set(x.get('id') for x in before['articles'])
    added = [x for x in after['articles'] if x.get('id') in added_ids]
    snap_added = (after['latest'] or {}).get('asof') == today and \
                 (before['latest'] or {}).get('asof') != today
    prev_snap = None
    snaps = after['snaps']
    for s in snaps:
        if s.get('asof', '') < today:
            prev_snap = s
    chg = region_changes(prev_snap, after['latest']) if snap_added else 0

    total_changed = bool(changed)
    parts = []
    if market_changed:
        parts.append('임대료 스냅샷 %s%s' % (today, (' (직전 대비 변동 %d칸)' % chg) if snap_added else ' (변동 없음)'))
    if articles_changed:
        sample = ', '.join((x.get('title') or '')[:40] for x in added[:3])
        parts.append('물류 보도 %d건 추가(%d→%d%s)' % (n_after - n_before, n_before, n_after,
                                                 (': ' + sample) if sample else ''))
    app = open(os.path.join(ROOT, 'app.html'), encoding='utf-8').read()
    m = re.search(r'data/nbl_market\.js\?v=(\d{8}[a-z])', app)
    ver = m.group(1) if m else ''
    msg = '📰 NBL 일일 수집(자동) — ' + (' · '.join(parts) if parts else '변경 없음')
    if total_changed and ver:
        msg += ' · 캐시 %s' % ver
    print(msg)

    gh_out = os.environ.get('GITHUB_OUTPUT')
    if gh_out:
        with open(gh_out, 'a', encoding='utf-8') as f:
            f.write('changed=%d\n' % (1 if total_changed else 0))
            f.write('msg=%s\n' % msg.replace('\n', ' '))
    msg_file = os.environ.get('COMMIT_MSG_FILE')
    if msg_file:
        with open(msg_file, 'w', encoding='utf-8') as f:
            f.write(msg + '\n')


if __name__ == '__main__':
    main()
