#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""좌표·주소 대조 점검 — 데이터의 주소(지번)와 좌표가 같은 곳을 가리키는지 자동 확인.

방법
  1) 행의 좌표가 있으면 역지오코딩(maps geocode "lat, lng")으로 실제 주소를 받는다.
  2) 데이터 주소/지번에서 시·구·읍면·동/리 토큰을 뽑아 역지오코딩 주소와 비교한다.
  3) 좌표가 없거나 불일치면 지번(없으면 주소)을 정지오코딩해 후보 좌표를 만든다.
  4) 결과를 일치 / 불일치 / 미확인으로 나눠 JSON·CSV로 남긴다.

사용:
  python3 tools/check_coords.py --file data/nbl_vestas.js --key items --out work/coord_check_vestas.json
  python3 tools/check_coords.py --file data/nbl_data.js --key dev --limit 40
원칙: 행정구역(시·구)만 잡힌 좌표는 '미확인'으로 본다 — 동/리까지 맞아야 일치.
"""
import argparse, json, os, re, subprocess, sys

TOKEN = re.compile(r'([가-힣]+(?:시|군|구|읍|면|동|리))')
CACHE = {}


def geocode(q, timeout=25):
    if q in CACHE:
        return CACHE[q]
    try:
        r = subprocess.run(['maps', 'geocode', q, '--country', 'KR'],
                           capture_output=True, text=True, timeout=timeout)
        d = json.loads(r.stdout)
        out = d.get('data') if d.get('ok') else None
    except Exception:
        out = None
    CACHE[q] = out
    return out


def tokens(addr):
    seen, out = set(), []
    for m in TOKEN.findall(str(addr or '')):
        if m not in seen:
            seen.add(m)
            out.append(m)
    return out


def last_tokens(addr, k=2):
    t = tokens(addr)
    return t[-k:] if len(t) >= k else t


def norm(s):
    return re.sub(r'\s+', '', str(s or ''))


def compare(data_addr, rev_addr):
    """동/리 단위까지 겹치면 일치. 시·구만 겹치면 미확인(행정구역 단위)."""
    dt, rt = tokens(data_addr), tokens(rev_addr)
    if not dt or not rt:
        return '미확인'
    dong = [t for t in dt if t.endswith(('동', '리', '읍', '면'))]
    rdong = [t for t in rt if t.endswith(('동', '리', '읍', '면'))]
    if dong and rdong:
        return '일치' if set(dong) & set(rdong) else '불일치'
    return '미확인'


def load(path, key):
    s = open(path, encoding='utf-8').read()
    i = s.index('=', s.index('window.'))
    d = json.loads(s[i + 1:].strip().rstrip(';'))
    return d[key] if key else d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--file', required=True)
    ap.add_argument('--key', default='items')
    ap.add_argument('--out', default='')
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--apply', action='store_true', help='불일치·미확인 좌표를 지번 지오코딩 값으로 바꿔 파일에 씁니다')
    a = ap.parse_args()
    rows = load(a.file, a.key)
    if a.limit:
        rows = rows[:a.limit]
    rep = {'file': a.file, 'checked': 0, '일치': 0, '불일치': 0, '미확인': 0, 'rows': []}
    for r in rows:
        no = r.get('no') or r.get('id') or r.get('name')
        addr = r.get('jibun') or r.get('address') or ''
        lat, lng = r.get('lat'), r.get('lng')
        rec = {'no': no, 'name': r.get('name'), 'addr': addr, 'lat': lat, 'lng': lng}
        rev = geocode('%s, %s' % (lat, lng)) if (lat and lng) else None
        rec['rev_address'] = (rev or {}).get('address', '')
        rec['rev_source'] = (rev or {}).get('source', '')
        verdict = compare(addr, rec['rev_address']) if rev else '미확인'
        if verdict == '일치':
            rec['verdict'] = '일치'
        elif verdict == '불일치':
            rec['verdict'] = '불일치'
            fwd = geocode(addr)
            rec['suggest'] = {'lat': fwd.get('latitude'), 'lng': fwd.get('longitude'),
                              'address': fwd.get('address'), 'source': fwd.get('source')} if fwd else None
        else:
            rec['verdict'] = '미확인'
            fwd = geocode(addr) if addr else None
            rec['suggest'] = {'lat': fwd.get('latitude'), 'lng': fwd.get('longitude'),
                              'address': fwd.get('address'), 'source': fwd.get('source')} if fwd else None
        rep[rec['verdict']] += 1
        rep['checked'] += 1
        rep['rows'].append(rec)
        print('%-6s %-30s %s' % (rec['verdict'], str(no), str(addr)[:40]))
    out = a.out or ('work/coord_check_%s.json' % os.path.basename(a.file).replace('.js', ''))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    json.dump(rep, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('---', {k: rep[k] for k in ('checked', '일치', '불일치', '미확인')}, '→', out)
    if a.apply:
        print('apply는 별도 스크립트(tools/apply_coord_fix.py)에서 처리합니다.')


if __name__ == '__main__':
    main()
