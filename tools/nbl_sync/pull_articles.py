#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NBL 물류 아티클 수집 — append only

  실행:  python3 work/nbl_sync/pull_articles.py            # 새 기사만 추가
        python3 work/nbl_sync/pull_articles.py --dry-run  # 파일 쓰지 않고 결과만
        python3 work/nbl_sync/pull_articles.py --max=60   # 이번 실행에서 추가할 최대 건수

동작
  · 구글뉴스 RSS(한국) 검색 결과에서 물류센터·물류시설 관련 '보도'만 골라
    data/nbl_articles.js 에 **추가**한다. 기존 기사는 지우거나 덮어쓰지 않는다.
  · 중복 판단: 원문 URL, 없으면 (매체 + 제목) 조합.
  · 저장 항목은 제목·매체·발행일·요약(2줄)·원문 링크·태그뿐 — 기사 전문은 저장하지 않는다(저작권).
  · 요약은 RSS에 실린 설명문이 있을 때만 채우고, 없으면 빈 문자열로 둔다(요약을 만들지 않는다).
  · NBL은 물류만 — 물류 단서가 없는 순수 데이터센터·AIDC·GPU 기사는 넣지 않는다
    (is_non_logistics_dc · 2026-12-25 준오님 지시. 물류센터·공장의 DC 전환·리모델링 기사는 유지).

· 원문 주소: 구글뉴스 RSS 래퍼(news.google.com/rss/articles/…)는 googlenewsdecoder 로 풀어
  final_url·url_final 에 원문 주소를 저장한다(실패하면 비워 두고 다음 실행에서 재시도).
정기 갱신: 하루 1~2회 실행하면 된다(예: 06:15 일일 점검 뒤). 스케줄은 메인이 건다.
"""
import json, os, re, sys, subprocess, datetime, time, urllib.parse
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, 'data')   # nbl 저장소 루트의 data/ (GitHub Actions: rnjswnsdh-lab/nbl 체크아웃)
ART = os.path.join(DATA, 'nbl_articles.js')
SEED = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seed_articles_20261212.json')
KST = datetime.timezone(datetime.timedelta(hours=9))

QUERIES = [
    '물류센터 매각',
    '물류센터 인수',
    '물류센터 임대차',
    '물류센터 개발 인허가',
    '물류센터 공실률 임대료',
    '물류센터 리츠 운용사',
]

MUST = re.compile(r'물류센터|물류단지|물류창고|창고|풀필먼트|물류시설|배후단지')
# ── NBL은 물류만 — 순수 데이터센터(비물류) 기사 제외 (준오님 지시 2026-12-25) ──────────────
#   데이터센터·AIDC·GPU·하이퍼스케일 기사라도 '물류센터·공장 → 데이터센터 전환·리모델링'처럼
#   물류가 맥락에 있는 기사(예: 옛 물류센터를 엣지 DC로 리모델링, 물류센터 공실률·아침 브리핑)는
#   물류 보도로 보고 남깁니다. 물류 단서가 전혀 없는 순수 DC 기사만 거부합니다.
DC_WORD = re.compile(r'데이터센터|데이터 센터|AIDC|IDC\b|하이퍼스케일|GPU|코로케이션|엣지 ?DC|AI ?DC', re.I)
LOGI_CTX = re.compile(r'물류|창고|풀필먼트|터미널|화물|로지스|배후단지|상온|저온|냉동|냉장|공장|제조|배송|택배')

def is_non_logistics_dc(title, summary=''):
    """물류 단서가 없는 순수 데이터센터·AIDC 기사인가 — 맞으면 NBL에 넣지 않는다."""
    text = (title or '') + ' ' + (summary or '')
    return bool(DC_WORD.search(text)) and not LOGI_CTX.search(text)

TOPIC = {
    '매각·매입': re.compile(r'매각|매입|인수|거래|엑시트|클로징|통매각|입찰|우협|우선협상|매물|공매|경매|매도|팔리|처분'),
    '임대차': re.compile(r'임대료|임차|임대차|책임임차|공실|렌트프리|전대'),
    '개발·인허가': re.compile(r'개발|인허가|착공|준공|건축허가|교통영향|부지|공급|증축|리모델링'),
    '운용·투자': re.compile(r'자산운용|리츠|펀드|투자|캡레이트|수익률|AMC'),
    '시장동향': re.compile(r'공실률|시장|전망|동향|물가|지수'),
}
HEAD = ('/* NBL 물류 아티클 — append only. pull_articles.py 가 추가하며 기존 기사는 지우지 않습니다.\n'
        '   저장 항목(스키마): {\n'
        '     id, title, publisher, published_at(YYYY-MM-DD), collected_at(YYYY-MM-DD HH:MM),\n'
        '     summary(2줄 이내, RSS 설명이 있을 때만), url(수집 RSS 링크), publisher_url, tags[], source_query,\n'
        '     final_url · url_final(원문 주소 — 구글뉴스 RSS 래퍼를 푼 링크, 화면 "원문에서 보기"에 사용)\n'
        '   } — 기사 전문은 저장하지 않습니다(제목·매체·날짜·요약·링크만).\n'
        '   화면은 물류 아티클을 테마별로 묶고 월별 아카이브로 보여줍니다. (2026-12-25: 순수 데이터센터·AIDC 기사 제외)\n'
        '   ※ NBL은 물류만 다룹니다 — 순수 데이터센터 기사는 넣지 않습니다. */\n')


def clean(t):
    t = re.sub(r'<[^>]+>', '', t or '')
    t = (t.replace('&quot;', '"').replace('&amp;', '&').replace('&lt;', '<')
         .replace('&gt;', '>').replace('&#39;', "'").replace('&nbsp;', ' '))
    return re.sub(r'\s+', ' ', t).strip()


def load_existing():
    if not os.path.exists(ART):
        return {'meta': {}, 'items': []}
    s = open(ART, encoding='utf-8').read()
    eq = s.index('=', s.index('window.'))
    body = s[s.index('{', eq):].rstrip()
    if body.endswith(';'):
        body = body[:-1]
    return json.JSONDecoder().raw_decode(body)[0]


def fetch(query):
    url = 'https://news.google.com/rss/search?' + urllib.parse.urlencode(
        {'q': query, 'hl': 'ko', 'gl': 'KR', 'ceid': 'KR:ko'})
    r = subprocess.run(['curl', '-s', '-m', '30', '-A', 'Mozilla/5.0 (NBL sync)', url],
                       capture_output=True, text=True)
    if r.returncode != 0 or not r.stdout.strip():
        return []
    try:
        root = ET.fromstring(r.stdout)
    except ET.ParseError:
        return []
    ch = root.find('channel')
    out = []
    for it in (ch.findall('item') if ch is not None else []):
        title = clean(it.findtext('title'))
        link = (it.findtext('link') or '').strip()
        pub = it.findtext('pubDate') or ''
        src_el = it.find('source')
        publisher = clean(it.findtext('source')) or ''
        if len(publisher) > 14 and ' - ' in publisher:
            publisher = publisher.split(' - ')[0].strip()
        pub_url = src_el.attrib.get('url', '') if src_el is not None else ''
        # 제목 끝의 ' - 매체명' 제거
        if publisher and title.endswith(' - ' + publisher):
            title = title[:-(len(publisher) + 3)].strip()
        elif ' - ' in title:
            tail = title.rsplit(' - ', 1)[-1]
            if len(tail) <= 20:
                title = title.rsplit(' - ', 1)[0].strip()
        desc = clean(it.findtext('description'))
        desc = re.sub(r'https?://\S+', '', desc).strip()
        if publisher and publisher in desc:
            desc = desc.split(publisher)[0].strip()
        desc = re.sub(r'^[^가-힣A-Za-z0-9]+', '', desc)
        if desc == title or title.startswith(desc) and len(desc) < 20:
            desc = ''
        out.append({'title': title, 'url': link, 'published_raw': pub,
                    'publisher': publisher, 'publisher_url': pub_url,
                    'summary': desc[:220], 'query': query})
    return out


def pubdate(s):
    for fmt in ('%a, %d %b %Y %H:%M:%S %Z', '%Y-%m-%d'):
        try:
            d = datetime.datetime.strptime(s.strip(), fmt)
            return d.strftime('%Y-%m-%d')
        except Exception:
            pass
    m = re.search(r'(\d{4})-(\d{2})-(\d{2})', s or '')
    return m.group(0) if m else ''


def key(it):
    return (it.get('url') or '').strip() or (str(it.get('publisher')) + '|' + str(it.get('title')))


# ── 원문 주소(final_url·url_final) 채우기 — 2027-01-01 추가 ────────────────────────────────
#   구글뉴스 RSS 링크(news.google.com/rss/articles/…)는 원문 기사가 아니라 래퍼 주소라서
#   그대로 두면 화면의 "원문에서 보기"가 원문이 아닌 래퍼로 간다.
#   새로 추가한 기사와, 아직 final_url 이 없는 기존 기사(손으로 append 한 항목 포함)의
#   래퍼를 googlenewsdecoder 로 풀어 final_url·url_final 에 원문 주소를 넣는다.
#   url(수집 RSS 링크)은 중복 판정에 쓰이므로 건드리지 않는다(append only).
def is_wrapper(u):
    return 'news.google.com' in (u or '')


_DECODER = None
_DECODER_TRIED = False


def _load_decoder():
    """googlenewsdecoder 를 불러온다. 없으면 pip 로 한 번 설치해 본다(실패하면 None)."""
    global _DECODER, _DECODER_TRIED
    if _DECODER is not None or _DECODER_TRIED:
        return _DECODER
    _DECODER_TRIED = True
    try:
        from googlenewsdecoder import gnewsdecoder
        _DECODER = gnewsdecoder
        return _DECODER
    except Exception:
        pass
    try:
        r = subprocess.run([sys.executable, '-m', 'pip', 'install', '--quiet', '--disable-pip-version-check',
                            'googlenewsdecoder==0.2.2'], capture_output=True, text=True, timeout=180)
        if r.returncode != 0:
            return None
        from googlenewsdecoder import gnewsdecoder
        _DECODER = gnewsdecoder
    except Exception:
        _DECODER = None
    return _DECODER


def decode_wrapper(u):
    """구글뉴스 RSS 래퍼 링크 → 원문 주소. 실패하면 '' (추측 URL 을 넣지 않는다)."""
    if not is_wrapper(u):
        return u or ''
    gnewsdecoder = _load_decoder()
    if gnewsdecoder is None:
        return ''
    # 첫 시도는 링크에 붙은 로케일 그대로, 실패하면 한국어·영문 로케일로 다시 시도한다.
    for suffix in ('', '&hl=ko&gl=KR&ceid=KR:ko', '&hl=en-US&gl=US&ceid=US:en'):
        try:
            r = gnewsdecoder(u + suffix, interval=1)
        except Exception:
            r = None
        if r and r.get('success') and r.get('decoded_url') and not is_wrapper(r['decoded_url']):
            return r['decoded_url']
        time.sleep(1)
    return ''


def fill_final_urls(items, limit=80):
    """final_url 이 없는 항목에 원문 주소를 채운다. 이미 값이 있는 항목은 건드리지 않는다."""
    filled = 0
    tried = 0
    for it in items:
        if it.get('final_url') or it.get('url_final'):
            continue
        u = (it.get('url') or '').strip()
        if not u:
            continue
        if is_wrapper(u):
            if tried >= limit:
                continue
            tried += 1
            final = decode_wrapper(u)
            if not final:
                continue
            time.sleep(0.5)
        else:
            final = u   # 이미 원문(또는 매체) 주소 — 그대로 원문 주소로 기록
        it['final_url'] = final
        it['url_final'] = final
        filled += 1
    return filled


def main():
    dry = '--dry-run' in sys.argv
    max_add = 80
    for a in sys.argv[1:]:
        if a.startswith('--max='):
            max_add = int(a.split('=', 1)[1])
    now = datetime.datetime.now(KST)
    stamp = now.strftime('%Y-%m-%d %H:%M')

    doc = load_existing()
    items = doc.setdefault('items', [])
    have = set(key(x) for x in items)
    have_title = set((x.get('publisher', ''), x.get('title', '')) for x in items)

    added = []

    # 1) 손으로 확인해 넣은 시드(최초 1회) — 이미 있는 건 건너뜀
    if os.path.exists(SEED):
        seed = json.load(open(SEED, encoding='utf-8'))
        for s in seed.get('items', []):
            it = {
                'title': s['title'], 'publisher': s['publisher'], 'published_at': s['published_at'],
                'collected_at': stamp, 'summary': s.get('summary', ''), 'url': s['url'],
                'publisher_url': '', 'tags': s.get('tags', []), 'source_query': 'seed(수동 확인)',
            }
            if key(it) in have or (it['publisher'], it['title']) in have_title:
                continue
            if is_non_logistics_dc(it['title'], it.get('summary', '')):
                continue   # 순수 데이터센터(비물류) 기사 제외 — 2026-12-25
            it['id'] = 'art-' + re.sub(r'[^0-9]', '', it['published_at']) + '-' + str(len(items) + 1)
            items.append(it)
            have.add(key(it)); have_title.add((it['publisher'], it['title']))
            added.append(it)

    # 2) 구글뉴스 RSS
    for q in QUERIES:
        for raw in fetch(q):
            title = raw['title']
            if not title or not MUST.search(title):
                continue
            if is_non_logistics_dc(title, raw.get('summary', '')):
                continue   # 순수 데이터센터(비물류) 기사 제외 — 2026-12-25
            if len(title) < 8:
                continue
            pub_day = pubdate(raw['published_raw'])
            if not pub_day:
                continue
            # 최근 400일 이내만(과거 기사가 섞이는 것을 막는다)
            try:
                if (now.date() - datetime.date.fromisoformat(pub_day)).days > 400:
                    continue
            except ValueError:
                continue
            tags = [k for k, rx in TOPIC.items() if rx.search(title)]
            if not tags:
                continue
            it = {
                'title': title, 'publisher': raw['publisher'], 'published_at': pub_day,
                'collected_at': stamp, 'summary': raw['summary'], 'url': raw['url'],
                'publisher_url': raw['publisher_url'], 'tags': tags, 'source_query': q,
            }
            if key(it) in have or (it['publisher'], it['title']) in have_title:
                continue
            if len(added) >= max_add:
                break
            it['id'] = 'art-' + pub_day.replace('-', '') + '-' + str(len(items) + 1)
            items.append(it)
            have.add(key(it)); have_title.add((it['publisher'], it['title']))
            added.append(it)

    # 3) 원문 주소 — 새로 추가한 기사와 final_url 이 비어 있는 기존 기사의 래퍼를 푼다
    filled_urls = fill_final_urls(items)

    items.sort(key=lambda x: (x.get('published_at') or '', x.get('collected_at') or ''), reverse=True)

    months = sorted(set((x.get('published_at') or '')[:7] for x in items if x.get('published_at')), reverse=True)
    doc['meta'] = {
        'updated_at': stamp,
        'count': len(items),
        'months': months,
        'rule': 'append only — 수집분을 지우거나 덮어쓰지 않습니다. 제목·매체·발행일·요약·원문 링크만 저장(전문 미저장).',
        'source': '구글뉴스 RSS(한국) + 수동 확인 시드',
        'summary_note': 'RSS에 설명문이 없는 기사는 summary 가 비어 있습니다(요약을 만들지 않음).',
    }

    print('[%s] 새로 추가 %d건 / 전체 %d건 · 원문 주소 채움 %d건' % (stamp, len(added), len(items), filled_urls))
    still = sum(1 for x in items if not (x.get('final_url') or x.get('url_final')))
    if still:
        print('  · final_url 미채움 %d건 — 다음 실행에서 다시 시도' % still)
    for a in added[:15]:
        print('  +', a['published_at'], a['publisher'], '|', a['title'][:60])
    if dry:
        return
    open(ART, 'w', encoding='utf-8').write(HEAD + 'window.NBL_ARTICLES = ' +
                                          json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + ';\n')


if __name__ == '__main__':
    main()
