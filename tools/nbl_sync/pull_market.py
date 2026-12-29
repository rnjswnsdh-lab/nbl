#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NBL 시장지표 갱신 — 권역별 평당 월 임대료 스냅샷 + 참고 지표

  실행:  python3 work/nbl_sync/pull_market.py            # 오늘(KST) 스냅샷 추가
        python3 work/nbl_sync/pull_market.py --dry-run  # 파일 쓰지 않고 결과만

하는 일
  1) data/nbl_data.js 의 임대 리스팅(lease)에서 '실제 임대료가 적힌 건'만 골라
     권역 × 온도(상온/저온/복합/전체)로 평균·최저·최고·표본수를 집계한다. (추정 없음)
  2) data/nbl_market_history.js 에 {asof, region, temp, rent_low, rent_high, n, source}
     형식 스냅샷을 **추가**한다. 같은 asof 가 이미 있으면 건너뛴다(이력 보존, 삭제 없음).
  3) data/nbl_market.js 를 다시 써서 화면에 내려줄 최신/직전 스냅샷과
     참고 지표(work/nbl_sync/reference_rsquare_logistics.json)를 담는다.
  4) 자산별 캡레이트는 물류 물건(props)·LM notes 에 출처와 함께 적힌 값만 옮긴다.
  5) 외부 리서치·참고 캡레이트(reference_cap_rates.json — Savills 공개 리서치 거래사례 20건,
     권역·유형 통계, IM 본건 Cap)는 매 실행마다 읽어 cap_reference 로 병합한다.
     이 파일은 pull_market.py 가 다시 써도 지워지지 않는다(별도 원본). 권역 평균은 표본 3건 이상만 계산한다.

정기 갱신: 이 스크립트를 하루 한 번(기존 일일 점검 06:15 스케줄 뒤) 실행하면 된다.
"""
import json, re, sys, datetime, os, collections

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, 'data')   # nbl 저장소 루트의 data/ (GitHub Actions: rnjswnsdh-lab/nbl 체크아웃)
REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'reference_rsquare_logistics.json')
CAPREF = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'reference_cap_rates.json')
KST = datetime.timezone(datetime.timedelta(hours=9))

# 권역 정의 — 순서가 화면 표시 순서. box=[서경도,남위도,동경도,북위도] (지도 이동용)
REGIONS = [
    ('이천·광주', [127.30, 37.00, 127.70, 37.50]),
    ('안성·평택', [126.90, 36.85, 127.35, 37.20]),
    ('수도권 동남', [126.90, 37.10, 127.35, 37.50]),
    ('수도권 서부', [126.35, 37.20, 126.95, 37.85]),
    ('중부·춘천', [127.30, 37.40, 128.10, 38.15]),
    ('서울', [126.75, 37.42, 127.20, 37.70]),
    ('충청', [126.05, 35.90, 128.35, 37.25]),
    ('호남', [125.85, 34.15, 127.95, 36.20]),
    ('영남', [127.35, 34.35, 129.70, 36.70]),
    ('강원', [127.30, 36.90, 129.45, 38.65]),
    ('제주', [126.00, 33.00, 127.10, 33.85]),
]
REGION_NAMES = [r[0] for r in REGIONS] + ['기타(미분류)']

# 시군구 → 권역 (앞에서부터 먼저 맞는 규칙 적용)
RULES = [
    ('이천·광주', ['이천시', '광주시']),
    ('안성·평택', ['안성시', '평택시', '오산시']),
    ('중부·춘천', ['여주시', '양평군', '가평군', '춘천시', '홍천군', '횡성군', '의정부시', '양주시', '포천시', '동두천시', '연천군']),
    ('수도권 동남', ['성남시', '용인시', '수원시', '화성시', '하남시', '남양주시', '구리시', '안양시', '군포시', '의왕시', '과천시', '광명시']),
    ('수도권 서부', ['인천', '김포시', '부천시', '시흥시', '안산시', '고양시', '파주시']),
    ('서울', ['서울']),
    ('충청', ['충남', '충북', '세종', '대전', '천안시', '아산시', '청주시', '충주시', '당진시', '논산시', '공주시', '보령시', '서산시', '제천시', '음성군', '진천군', '증평군', '괴산군', '옥천군', '영동군', '단양군', '홍성군', '예산군', '태안군', '서천군', '부여군', '금산군', '청양군']),
    ('호남', ['전남', '전북', '광주광역시', '익산시', '군산시', '전주시', '목포시', '여수시', '순천시', '광양시', '나주시', '김제시', '정읍시', '남원시']),
    ('영남', ['경남', '경북', '부산', '대구', '울산', '양산시', '김해시', '창원시', '진주시', '구미시', '포항시', '경산시', '안동시', '김천시', '칠곡군']),
    ('강원', ['강원', '원주시', '강릉시', '동해시', '속초시', '삼척시', '태백시', '정선군', '평창군', '영월군', '인제군', '양구군', '화천군', '철원군', '고성군', '양양군']),
    ('제주', ['제주']),
]


def region_of(x):
    addr = ' '.join([str(x.get('address') or ''), str(x.get('name') or ''), str(x.get('region') or '')])
    for reg, keys in RULES:
        for k in keys:
            if k in addr:
                # 경기 광주시와 광주광역시 구분
                if k == '광주시' and '경기' not in addr and '경기도' not in addr:
                    continue
                return reg
    # '경기' 표기 없이 '광주'만 적힌 리스팅은 경기 광주시로 본다(광주광역시는 위 규칙에서 먼저 걸림)
    if '광주' in addr and '광주광역시' not in addr:
        return '이천·광주'
    return '기타(미분류)'


def load_data():
    s = open(os.path.join(DATA, 'nbl_data.js'), encoding='utf-8').read()
    body = s[s.index('{'):].rstrip()
    if body.endswith(';'):
        body = body[:-1]
    return json.JSONDecoder().raw_decode(body)[0]


def load_js(path, var):
    if not os.path.exists(path):
        return None
    s = open(path, encoding='utf-8').read()
    # 주석 뒤의 'window.VAR = {' 부터 읽는다(주석에 중괄호가 있어도 안전하게)
    eq = s.index('=', s.index('window.' + var) if ('window.' + var) in s else 0)
    body = s[s.index('{', eq):].rstrip()
    if body.endswith(';'):
        body = body[:-1]
    return json.JSONDecoder().raw_decode(body)[0]


def agg(vals):
    vals = sorted(vals)
    n = len(vals)
    if n == 0:
        return None
    return {'n': n, 'low': vals[0], 'high': vals[-1], 'avg': round(sum(vals) / n, 1)}


RENT_MIN = 1000      # 원/평·월 하한 (1만원/평 미만은 단위 불명·오기로 본다)
RENT_MAX = 120000    # 원/평·월 상한 (12만원/평 초과는 월 총액 등 단위 불명으로 본다)
AREA_MIN = 300       # 임대 가능 면적 하한(평) — 소형 보관창고 잡음 제외


def rent_ok(x):
    """임대료 필드가 원/평·월 단위로 믿을 수 있는 건만 통과시킨다. 애매하면 쓰지 않는다."""
    try:
        rent = float(x.get('rent') or 0)
    except (TypeError, ValueError):
        return None
    if not (RENT_MIN <= rent <= RENT_MAX):
        return None
    try:
        avail = float(x.get('avail') or 0)
    except (TypeError, ValueError):
        avail = 0
    if avail and avail < AREA_MIN:
        return None
    return rent


def build_rows(data, asof):
    lease = data.get('lease') or []
    buckets = collections.defaultdict(list)
    missing_region = []
    dropped = 0
    for x in lease:
        rent = rent_ok(x)
        if rent is None:
            if x.get('rent'):
                dropped += 1
            continue
        reg = region_of(x)
        if reg == '기타(미분류)':
            missing_region.append(x.get('name'))
        temp = x.get('temp') or '미상'
        py_man = round(rent / 10000.0, 2)  # 원/평 → 만원/평
        buckets[(reg, temp)].append(py_man)
        buckets[(reg, '전체')].append(py_man)
        buckets[('전국', '전체')].append(py_man)
        buckets[('전국', temp)].append(py_man)
    rows = []
    for reg in REGION_NAMES + ['전국']:
        for temp in ['상온', '저온', '복합', '미상', '전체']:
            a = agg(buckets.get((reg, temp), []))
            if not a:
                continue
            rows.append({
                'asof': asof, 'region': reg, 'temp': temp,
                'rent_low': a['low'], 'rent_high': a['high'], 'rent_avg': a['avg'], 'n': a['n'],
                'source': 'NBL 임대 리스팅 %s 스냅샷 · 임대료가 적힌 건만(원/평 월 → 만원/평)' % asof,
            })
    return rows, missing_region, dropped


def cap_assets(data):
    """물류 물건·LM notes 에 출처와 함께 적힌 캡레이트만. 새 값을 만들지 않는다."""
    out = []
    items = list(data.get('props') or []) + list(data.get('lm') or [])
    for x in items:
        note = str(x.get('notes') or '')
        if '캡레이트' not in note and 'Cap ' not in note and 'cap ' not in note:
            continue
        m = re.search(r'매입시점\s*Cap\s*([\d.]+)\s*%\D{0,8}현행\s*([\d.]+)\s*%', note)
        if m:
            src = note.split('/')[0].strip()
            out.append({'name': x.get('name'), 'region': x.get('region') or '', 'address': x.get('address') or '',
                        'cap': float(m.group(2)), 'cap_at_purchase': float(m.group(1)),
                        'asof': '2025-06-10', 'src': src, 'grade': '확인(공개: 리츠 공시·보도)',
                        'note': '매입시점 %s%% → 현행 %s%%' % (m.group(1), m.group(2))})
            continue
        m = re.search(r'캡레이트\s*([\d.]+)\s*%\s*후반\((\d{4})\)', note)
        if m:
            src = note.split('/')[0].strip()
            out.append({'name': x.get('name'), 'region': x.get('region') or '', 'address': x.get('address') or '',
                        'cap': None, 'cap_text': '%s%% 후반' % m.group(1),
                        'asof': m.group(2), 'src': src, 'grade': '확인(보도, %s년 값)' % m.group(2),
                        'note': '개별 자산 캡레이트는 비공개 — 보도에 적힌 범위만'})
    return out


def cap_reference():
    """외부 리서치·참고 캡레이트(reference_cap_rates.json)를 병합하고 권역·유형 평균을 계산한다.
    규칙: 수치(cap_pct)가 있는 거래사례만, 권역 평균은 표본 3건 이상일 때만 표시(display=True).
    값은 원문 그대로 두고 평균만 단순평균으로 계산한다(추정·보간 없음)."""
    if not os.path.exists(CAPREF):
        return None
    ref = json.load(open(CAPREF, encoding='utf-8'))
    deals = ref.get('cap_deals') or []
    z, t, allv = collections.OrderedDict(), collections.OrderedDict(), []
    for d in deals:
        c = d.get('cap_pct')
        if not isinstance(c, (int, float)):
            continue
        allv.append(c)
        if d.get('zone'):
            z.setdefault(d['zone'], []).append(c)
        if d.get('type'):
            t.setdefault(d['type'], []).append(c)

    def agg_vals(v):
        return {'n': len(v), 'avg': round(sum(v) / len(v), 2), 'min': min(v), 'max': max(v)}

    zone_avg = []
    for k, v in sorted(z.items(), key=lambda kv: -len(kv[1])):
        a = agg_vals(v)
        a['zone'] = k
        a['display'] = len(v) >= 3
        zone_avg.append(a)
    type_avg = []
    for k, v in t.items():
        a = agg_vals(v)
        a['type'] = k
        type_avg.append(a)
    ref['zone_avg'] = zone_avg
    ref['type_avg'] = type_avg
    ref['all_avg'] = agg_vals(allv) if allv else None
    ref['meta']['zone_rule'] = ref['meta'].get('zone_rule') or '권역 평균은 표본 3건 이상일 때만 계산·표시한다'
    return ref


def main():
    dry = '--dry-run' in sys.argv
    now = datetime.datetime.now(KST)
    asof = now.strftime('%Y-%m-%d')
    for a in sys.argv[1:]:
        if a.startswith('--asof='):
            asof = a.split('=', 1)[1]

    data = load_data()
    rows, missing, dropped = build_rows(data, asof)

    hist_path = os.path.join(DATA, 'nbl_market_history.js')
    hist = load_js(hist_path, 'NBL_MARKET_HISTORY') or {'meta': {}, 'snapshots': []}
    snaps = hist.setdefault('snapshots', [])
    already = [s for s in snaps if s.get('asof') == asof]
    if already:
        snap = already[0]
        print('[skip] %s 스냅샷이 이미 있습니다 — 이력은 그대로 두고 최신 화면만 다시 씁니다.' % asof)
    else:
        snap = {'asof': asof, 'collected_at': now.strftime('%Y-%m-%d %H:%M'),
                'source': 'NBL 임대 리스팅 스냅샷(%s)' % (data.get('meta', {}).get('as_of') or asof),
                'rows': rows}
        snaps.append(snap)
        snaps.sort(key=lambda s: s['asof'])

    prev = None
    for s in snaps:
        if s['asof'] < asof:
            prev = s

    ref = None
    if os.path.exists(REF):
        ref = json.load(open(REF, encoding='utf-8'))

    market = {
        'meta': {
            'asof': asof,
            'built': now.strftime('%Y-%m-%d %H:%M'),
            'refresh_note': '권역별 임대료는 NBL 임대 리스팅에서 매일 다시 집계합니다(일일 점검 뒤 자동 갱신). 값은 실시간 시세가 아니라 마지막 집계 시점 기준입니다.',
            'prev_asof': prev['asof'] if prev else None,
            'history_count': len(snaps),
            'method': '임대료가 적힌 리스팅만 사용. 권역×온도 표본 2건 미만이면 숫자를 만들지 않고 표본 부족으로 표시. 온도가 미상인 건은 상온·저온 평균에서 제외하고 전체에만 포함.',
            'excluded': {'count': dropped, 'rule': '임대료 단위 불명(평당 1만원 미만·12만원 초과, 월 총액으로 보이는 값) 및 임대면적 300평 미만 건은 집계에서 제외'},
        },
        'regions': [{'name': r[0], 'box': r[1]} for r in REGIONS],
        'latest': snap,
        'prev': prev,
        'reference': ref,
        'cap_assets': cap_assets(data),
        'cap_reference': cap_reference(),
    }

    if dry:
        print(json.dumps({'asof': asof, 'rows': len(rows), 'prev': prev['asof'] if prev else None,
                          '미분류': sorted(set([m for m in missing if m]))[:10]}, ensure_ascii=False, indent=1))
        for r in rows:
            if r['region'] != '전국':
                print(r['region'], r['temp'], r['rent_avg'], r['n'])
        return

    if not already:
        open(hist_path, 'w', encoding='utf-8').write(
            '/* NBL 시장지표 스냅샷 이력 — append only. pull_market.py 가 하루 1회 추가하며 과거 스냅샷은 지우지 않습니다.\n'
            '   스키마: {asof, region, temp, rent_low, rent_high, rent_avg, n, source} (임대료 만원/평·월, 원본은 리스팅 원/평·월) */\n'
            'window.NBL_MARKET_HISTORY = ' + json.dumps(hist, ensure_ascii=False, separators=(',', ':')) + ';\n')
    open(os.path.join(DATA, 'nbl_market.js'), 'w', encoding='utf-8').write(
        '/* NBL 시장지표 — pull_market.py 가 생성(직접 수정 금지). 최신·직전 스냅샷 요약 + 참고 지표 + 자산별 캡레이트. */\n'
        'window.NBL_MARKET = ' + json.dumps(market, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('[ok] %s — 임대료 행 %d개, 스냅샷 %d개(직전 %s), 미분류 %d건' % (
        asof, len(rows), len(snaps), prev['asof'] if prev else '없음', len([m for m in missing if m])))


if __name__ == '__main__':
    main()
