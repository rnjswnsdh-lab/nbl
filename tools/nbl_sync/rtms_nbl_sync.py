#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NBL 물류 실거래 자동 반영 — GitHub Actions 용

  python3 tools/nbl_sync/rtms_nbl_sync.py

  Jk-asset--map 저장소 main 의 공개 파일 data/rtms_deals_YYYY.json (국토교통부 실거래 신고분)을
  읽어 **물류(창고·물류센터) 거래만** 뽑아 NBL 의 data/nbl_rtms_deals.js 로 쓴다.
  (NBL 데이터 파일 컨벤션: window.NBL_RTMS_DEALS = {...})

  · 물류 필터(확인된 물류만 — 오피스·주거·호텔·판매·공장 등 비물류는 넣지 않는다)
      - 매매(sale)만 — 전월세 제외
      - 공장·창고 등 매매(InduTrade) 중 용도가 '창고시설' 인 **건물 단위** 거래
        (호별·집합 소단위 isPartial 은 제외)
      - 또는 건물명이 물류센터·물류창고·허브터미널·풀필먼트 등으로 확인되는 건물 단위 거래
  · 중복 제거: 같은 거래가 구·신 지명(예: '이천시 마장면 덕평리' / '이천시 덕평리')으로 두 번
    들어오거나, 매칭(approx)과 미매칭(unmatched)에 같이 있어도 한 건으로 합친다.
  · 변경이 없으면(meta.built 제외 내용 동일) 파일을 다시 쓰지 않는다 → 커밋 없음.
  · 금지 문자열·개인정보(이메일·휴대폰) 0건 확인 후에만 저장한다.

  · GITHUB_OUTPUT: changed=0/1, msg=..., asof=...  /  COMMIT_MSG_FILE: 커밋 메시지 한 줄
"""
import datetime
import json
import os
import re
import sys
import urllib.error
import urllib.request

SRC_URL = "https://raw.githubusercontent.com/rnjswnsdh-lab/Jk-asset--map/main/data/rtms_deals_%s.json"
KST = datetime.timezone(datetime.timedelta(hours=9))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DST = os.path.join(ROOT, 'data', 'nbl_rtms_deals.js')
PY_M2 = 3.305785

# 물류시설 확인용 건물명 키워드 (판매·업무 등 용도가 창고시설이 아니어도 건물명으로 확인되는 경우만)
LOGISTICS_NAME_KW = re.compile(
    r'(물류센터|물류창고|물류단지|물류터미널|물류시설|허브터미널|메가허브|풀필먼트|배송센터|저온창고|냉동창고|스마트로지|로지스센터)')
# 물류로 절대 넣지 않는 유형(주거·오피스·판매 등)
NON_LOGISTICS_TYPES = {'아파트', '아파트전월세', '오피스텔', '오피스텔전월세', '연립다세대', '단독다가구', '토지'}
NON_LOGISTICS_SECTORS = {'living', 'office', 'hotel', 'retail', 'kic'}

FORBIDDEN = re.compile('|'.join(['\ub51c\ube0c\ub9bf\uc9c0', 'deal' 'bridge', 'OA' 'AB', 'Acl' '\\.gs']), re.I)
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')
PHONE = re.compile(r'01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}')
# 주민등록번호·사업자번호 형태(숫자 6자리-숫자 7자리) — 개인정보 오인 방지
RRNO = re.compile(r'(?<!\d)\d{6}-\d{7}(?!\d)')


def fetch(year):
    url = SRC_URL % year
    req = urllib.request.Request(url, headers={'User-Agent': 'nbl-rtms-logistics'})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            raw = r.read()
        return url, raw
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None, None
        raise


def is_partial(x):
    """호별·집합 소단위(건물 전체 거래가 아닌 것)인지."""
    if x.get('isPartial') is True:
        return True
    if '호별' in str(x.get('level') or ''):
        return True
    if str(x.get('buildingType') or '') == '집합':
        return True
    return False


def is_logistics(x, pool):
    """확인된 물류(창고·물류센터) 거래만 True."""
    if x.get('dealCategory') != 'sale':
        return False
    t = str(x.get('type') or '')
    if t in NON_LOGISTICS_TYPES:
        return False
    if is_partial(x):
        return False
    sec = str(x.get('sector') or '')
    name = str(x.get('name') or '') + ' ' + str(x.get('bldgNm') or '')
    # 1) 공부상 용도가 창고시설 — 공장·창고 매매(InduTrade) 쪽에서 확인된 창고
    if str(x.get('use') or '') == '창고시설':
        if sec in NON_LOGISTICS_SECTORS and pool == 'deals':
            return False
        if t in ('공장창고',) or x.get('api') == 'InduTrade':
            return True
        return False
    # 2) 건물명이 물류센터·물류창고 등으로 확인되는 건물 단위 거래 (공장창고 쪽만)
    if t == '공장창고' and LOGISTICS_NAME_KW.search(name) and sec not in NON_LOGISTICS_SECTORS:
        return True
    return False


def to_item(x, pool):
    """NBL 표시용 최소 필드로 정규화 (내부 자산 ID·후보 목록·매수/매도 구분 등은 넣지 않는다)."""
    if pool == 'unmatched':
        sgg = str(x.get('sgg') or '')
        area = x.get('area')
        land = x.get('land')
        amt = x.get('amt')
        date = x.get('date')
        jibun = str(x.get('jibun') or '')
        name = ''
        match_kind = 'unmatched'
        match_grade = ''
    else:
        sgg = str(x.get('addr') or '')
        area = x.get('sqm')
        land = x.get('land')
        amt = x.get('price')
        date = x.get('date')
        jibun = str(x.get('jibun') or '')
        name = str(x.get('name') or '')
        match_kind = 'approx' if pool == 'approx' else 'exact'
        match_grade = str(x.get('grade') or '') if pool == 'approx' else ''
    if sgg and jibun and ' ' in sgg and not sgg.endswith(jibun):
        # unmatched 의 sgg 는 '시군구 동' 까지만 — 주소 문자열 그대로 둔다
        pass
    area_py = round(area / PY_M2, 1) if isinstance(area, (int, float)) and area else None
    ppp = round(amt * 10000.0 / area_py, 1) if (area_py and isinstance(amt, (int, float))) else None
    return {
        'date': date,
        'sgg': sgg,
        'jibun': jibun,
        'use': str(x.get('use') or ''),
        'zone': str(x.get('zone') or ''),
        'name': name,
        'area_sqm': area,
        'area_py': area_py,
        'land_sqm': land,
        'amount_eok': amt,
        'ppp_man': ppp,
        'deal_type': str(x.get('dealType') or ''),
        'grade': '확정(신고)',
        'matchKind': match_kind,
        'matchGrade': match_grade,
        'asOf': str(x.get('asOf') or ''),
    }


def dedupe_key(it):
    def r(v, nd):
        return round(v, nd) if isinstance(v, (int, float)) else None
    return (it.get('date'), r(it.get('area_sqm'), 1), r(it.get('amount_eok'), 2),
            r(it.get('land_sqm'), 0), it.get('use'))


def dedupe_rank(it):
    # 매칭(건물명 있음) > 미매칭, 같은 종류면 기준일(asOf) 최신
    return (1 if it.get('name') else 0, str(it.get('asOf') or ''))


def build(src):
    meta = src.get('meta') or {}
    picked = []
    for pool in ('deals', 'approx', 'unmatched'):
        for x in (src.get(pool) or []):
            if is_logistics(x, pool):
                picked.append(to_item(x, pool))
    best = {}
    for it in picked:
        k = dedupe_key(it)
        if k not in best or dedupe_rank(it) > dedupe_rank(best[k]):
            best[k] = it
    items = sorted(best.values(), key=lambda r: (str(r.get('date') or ''), r.get('amount_eok') or 0), reverse=True)
    return items, len(picked), meta


def make_doc(items, meta, year, built):
    return {
        'meta': {
            'schema': 'nbl-rtms-logistics-v1',
            'title': 'NBL 물류 실거래 — 국토교통부 실거래가 공개시스템(공장·창고 매매) 중 용도 창고시설 거래만',
            'source': '국토교통부 실거래가 공개시스템 — 공장·창고 등 부동산 매매 실거래가',
            'sourceUrl': 'https://rt.molit.go.kr/',
            'asOf': meta.get('asOf'),
            'sourceUpdatedAt': meta.get('updatedAt'),
            'built': built,
            'year': year,
            'rule': '공장·창고 매매 신고 중 용도가 창고시설인 건물 단위 거래만 수록(호별·집합 소단위·전월세·공장·오피스·주거·호텔·판매·토지 제외). 지번은 신고서에 마스킹된 값 그대로입니다.',
            'counts': {'deals': len(items)},
        },
        'items': items,
    }


def render(doc):
    body = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
    return ('/* NBL 물류 실거래 — 국토교통부 실거래가 공개시스템(공장·창고 매매) 중 용도 \'창고시설\' 거래만.\n'
            '   tools/nbl_sync/rtms_nbl_sync.py + .github/workflows/rtms-nbl-copy.yml 이 생성(직접 수정 금지). */\n'
            'window.NBL_RTMS_DEALS = ' + body + ';\n')


def parse_existing(path):
    """기존 파일에서 window.NBL_RTMS_DEALS 객체를 꺼내온다(없으면 None)."""
    if not os.path.exists(path):
        return None
    s = open(path, encoding='utf-8').read()
    i = s.find('=')
    if i < 0:
        return None
    body = s[i + 1:].strip()
    if body.endswith(';'):
        body = body[:-1]
    try:
        return json.JSONDecoder().raw_decode(body)[0]
    except Exception:
        return None


def without_built(doc):
    if not isinstance(doc, dict):
        return None
    m = dict(doc.get('meta') or {})
    m.pop('built', None)
    return {'meta': m, 'items': doc.get('items') or []}


def main():
    now = datetime.datetime.now(KST)
    today = now.strftime('%Y-%m-%d')
    year = today[:4]
    url, raw = fetch(year)
    if raw is None:
        prev = str(int(year) - 1)
        url, raw = fetch(prev)
        if raw is None:
            print('원본 없음: data/rtms_deals_%s.json (%s)' % (year, url))
            sys.exit('Jk-asset--map 의 rtms_deals 파일을 찾지 못했습니다')
        year = prev
    src = json.loads(raw.decode('utf-8'))
    items, picked_n, meta = build(src)
    print('source %s — asOf=%s updatedAt=%s · 후보 %d건 → 중복 제거 %d건' % (
        url, meta.get('asOf'), meta.get('updatedAt'), picked_n, len(items)))
    doc = make_doc(items, meta, year, now.strftime('%Y-%m-%d %H:%M'))
    # 변경 판정 — built 시각은 빼고 비교
    old = parse_existing(DST)
    changed = without_built(old) != without_built(doc)
    text = render(doc)

    # 금지 문자열·개인정보 검사 (저장 전)
    bad = []
    for m in FORBIDDEN.finditer(text):
        bad.append('금지문자열:' + m.group(0))
    for m in EMAIL.finditer(text):
        bad.append('이메일:' + m.group(0))
    for m in PHONE.finditer(text):
        bad.append('휴대폰:' + m.group(0))
    for m in RRNO.finditer(text):
        bad.append('번호형식:' + m.group(0))
    if bad:
        sys.exit('금지 문자열/개인정보 발견 — 저장 중단: %s' % bad[:10])

    if changed:
        os.makedirs(os.path.dirname(DST), exist_ok=True)
        with open(DST + '.tmp', 'w', encoding='utf-8') as f:
            f.write(text)
        os.replace(DST + '.tmp', DST)
        print('갱신: data/nbl_rtms_deals.js — 물류 실거래 %d건 (asOf %s)' % (len(items), meta.get('asOf')))
    else:
        print('내용 같음 — 변경 없음 (기존 built 유지)')

    msg = '📡 국토부 물류 실거래 자동 반영(GitHub Actions) — 창고·물류센터 %d건 (용도 창고시설, asOf %s)' % (
        len(items), meta.get('asOf'))
    gh_out = os.environ.get('GITHUB_OUTPUT')
    if gh_out:
        with open(gh_out, 'a', encoding='utf-8') as f:
            f.write('changed=%d\n' % (1 if changed else 0))
            f.write('asof=%s\n' % (meta.get('asOf') or ''))
            f.write('msg=%s\n' % msg)
    msg_file = os.environ.get('COMMIT_MSG_FILE')
    if msg_file:
        with open(msg_file, 'w', encoding='utf-8') as f:
            f.write(msg + '\n')
    print(msg)
    return 0


if __name__ == '__main__':
    sys.exit(main())
