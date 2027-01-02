/* ============================================================================
   NBL 도면 3D 시뮬레이션 모듈 — nbl_3d_sim.js  (v1.0.0)
   ----------------------------------------------------------------------------
   · 도면(DXF · PNG/JPG 평면도 · PDF 안내)을 브라우저에서만 파싱해 물류센터의
     실내외 3D 공간(외부 야드·도크·램프·주차 / 실내 기둥·랙·구역·천장고)으로
     구현하는 독립 모듈.
   · 외부 서버 업로드 없음. 외부 CDN 없음. 오프라인 단일 동작.
   · 사용: NBL3DSim.mount(containerEl, { sample:'standard' })  → 인스턴스 반환
   · 재사용: ASCII DXF 파서는 사내 기존 도면(DXF) 파이프라인 파서를 계승해
     물류센터 레이어(도크·야드·랙·구역·층) 분류를 확장했다. 스카이돔·시간대 조명·
     환경맵(PMREM)·오류 가드·2D 캔버스 폴백 패턴은 기존 3D 뷰어에서 가져왔다.
     (vendor/three.min.js r147 · vendor/OrbitControls.js)
   ========================================================================== */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var DEG = Math.PI / 180;

  /* ═══════════════════════════════════════════════════════════════════════
     0. 공통 유틸
     ═══════════════════════════════════════════════════════════════════════ */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function num(v, d) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : (d || 0); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function fmt1(v) { return isFinite(v) ? (Math.round(v * 10) / 10).toLocaleString('ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: 1 }) : '-'; }
  function fmt0(v) { return isFinite(v) ? Math.round(v).toLocaleString('ko-KR') : '-'; }
  function fmt2(v) { return isFinite(v) ? (Math.round(v * 100) / 100).toLocaleString('ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : '-'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function nowMs() { try { return (global.performance && performance.now) ? performance.now() : Date.now(); } catch (e) { return Date.now(); } }

  /* ═══════════════════════════════════════════════════════════════════════
     1. ASCII DXF 파서  (기존 사내 DXF 파이프라인 파서 계승·확장)
        지원: LINE · LWPOLYLINE(bulge) · POLYLINE/VERTEX · CIRCLE · ARC ·
              ELLIPSE · SPLINE · TEXT · MTEXT · INSERT(블록 전개) ·
              3DFACE · SOLID/TRACE · LEADER
     ═══════════════════════════════════════════════════════════════════════ */
  function tokenize(text) {
    var lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    var out = [], i = 0, n = lines.length;
    while (i < n) {
      var t = String(lines[i]).trim();
      if (!/^-?\d+$/.test(t)) { i++; continue; }
      var code = parseInt(t, 10);
      var val = (i + 1 < n) ? lines[i + 1] : '';
      out.push([code, val]);
      i += 2;
    }
    return out;
  }

  function splitSections(pairs) {
    var secs = {}, cur = null, i = 0, n = pairs.length;
    while (i < n) {
      var c = pairs[i][0], v = String(pairs[i][1]).trim();
      if (c === 0 && v === 'SECTION') {
        var name = (i + 1 < n && pairs[i + 1][0] === 2) ? String(pairs[i + 1][1]).trim().toUpperCase() : '';
        cur = secs[name] || (secs[name] = []);
        i += 2; continue;
      }
      if (c === 0 && v === 'ENDSEC') { cur = null; i++; continue; }
      if (cur) cur.push(pairs[i]);
      i++;
    }
    return secs;
  }

  function gFirst(g, code) { for (var i = 0; i < g.length; i++) if (g[i][0] === code) return g[i][1]; return undefined; }
  function gRaw(g, code) { var v = gFirst(g, code); return v === undefined ? '' : String(v).replace(/\r/g, ''); }
  function gStr(g, code, d) { var v = gFirst(g, code); return v === undefined ? d : String(v).trim(); }
  function gNum(g, code, d) { var v = gFirst(g, code); if (v === undefined) return d; var x = parseFloat(String(v)); return isFinite(x) ? x : d; }
  function gAll(g, code) { var a = []; for (var i = 0; i < g.length; i++) if (g[i][0] === code) a.push(String(g[i][1])); return a; }

  function cleanMText(s) {
    return String(s || '')
      .replace(/\\P/g, ' ')
      .replace(/\\[A-Za-z][^;]*;/g, '')
      .replace(/\\[~]/g, ' ')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  function bulgePts(p1, p2, b) {
    if (!b || Math.abs(b) < 1e-6) return [];
    var theta = 4 * Math.atan(b);
    var dx = p2.x - p1.x, dy = p2.y - p1.y;
    var chord = Math.sqrt(dx * dx + dy * dy);
    if (chord < 1e-9) return [];
    var dmid = (chord / 2) * (1 - b * b) / (2 * b);
    var mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
    var nx = -dy / chord, ny = dx / chord;
    var cx = mx + nx * dmid, cy = my + ny * dmid;
    var a0 = Math.atan2(p1.y - cy, p1.x - cx);
    var seg = clamp(Math.ceil(Math.abs(theta) / (Math.PI / 12)), 2, 24);
    var out = [];
    for (var k = 1; k < seg; k++) {
      var a = a0 + theta * k / seg;
      var r = Math.sqrt((p1.x - cx) * (p1.x - cx) + (p1.y - cy) * (p1.y - cy));
      out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, z: p1.z || 0 });
    }
    return out;
  }

  function buildEntity(type, g, skipped) {
    var layer = gStr(g, 8, '0') || '0';
    var e, i;
    if (type === 'LINE') {
      return { type: 'LINE', layer: layer,
        pts: [{ x: gNum(g, 10, 0), y: gNum(g, 20, 0), z: gNum(g, 30, 0) }, { x: gNum(g, 11, 0), y: gNum(g, 21, 0), z: gNum(g, 31, 0) }] };
    }
    if (type === 'LWPOLYLINE') {
      var closed = (gNum(g, 70, 0) & 1) === 1;
      var elev = gNum(g, 38, 0);
      var pts = [], cur = null;
      for (i = 0; i < g.length; i++) {
        var c = g[i][0];
        if (c === 10) { cur = { x: parseFloat(String(g[i][1])) || 0, y: 0, z: elev, bulge: 0 }; pts.push(cur); }
        else if (c === 20 && cur) { cur.y = parseFloat(String(g[i][1])) || 0; }
        else if (c === 42 && cur) { cur.bulge = parseFloat(String(g[i][1])) || 0; }
        else if (c === 30 && cur) { cur.z = parseFloat(String(g[i][1])) || 0; }
      }
      if (pts.length < 2) return null;
      var hasB = false; for (i = 0; i < pts.length; i++) if (Math.abs(pts[i].bulge || 0) > 1e-6) { hasB = true; break; }
      if (hasB) {
        var out = [];
        for (i = 0; i < pts.length; i++) {
          var p1 = pts[i], p2 = pts[(i + 1) % pts.length];
          if (i === pts.length - 1 && !closed) { out.push({ x: p1.x, y: p1.y, z: p1.z }); break; }
          out.push({ x: p1.x, y: p1.y, z: p1.z });
          var bp = bulgePts(p1, p2, p1.bulge);
          for (var j = 0; j < bp.length; j++) out.push(bp[j]);
        }
        pts = out;
      }
      return { type: 'POLY', layer: layer, closed: closed, pts: pts.map(function (p) { return { x: p.x, y: p.y, z: p.z || 0 }; }) };
    }
    if (type === 'CIRCLE') {
      return { type: 'CIRCLE', layer: layer, center: { x: gNum(g, 10, 0), y: gNum(g, 20, 0), z: gNum(g, 30, 0) }, r: Math.abs(gNum(g, 40, 0)) };
    }
    if (type === 'ARC') {
      return { type: 'ARC', layer: layer, center: { x: gNum(g, 10, 0), y: gNum(g, 20, 0), z: gNum(g, 30, 0) },
        r: Math.abs(gNum(g, 40, 0)), a0: gNum(g, 50, 0), a1: gNum(g, 51, 360) };
    }
    if (type === 'TEXT' || type === 'ATTDEF') {
      var hx = (gNum(g, 72, 0) || gNum(g, 73, 0)) ? gNum(g, 11, gNum(g, 10, 0)) : gNum(g, 10, 0);
      var hy = (gNum(g, 72, 0) || gNum(g, 73, 0)) ? gNum(g, 21, gNum(g, 20, 0)) : gNum(g, 20, 0);
      var txt = gRaw(g, 1).trim();
      if (!txt) return null;
      return { type: 'TEXT', layer: layer, pos: { x: hx, y: hy, z: gNum(g, 30, 0) }, text: txt, h: gNum(g, 40, 2.5), rot: gNum(g, 50, 0) };
    }
    if (type === 'MTEXT') {
      var mt = '';
      var chunks = gAll(g, 3);
      for (i = 0; i < chunks.length; i++) mt += chunks[i];
      mt += gRaw(g, 1);
      mt = cleanMText(mt);
      if (!mt) return null;
      return { type: 'TEXT', layer: layer, pos: { x: gNum(g, 10, 0), y: gNum(g, 20, 0), z: gNum(g, 30, 0) }, text: mt, h: gNum(g, 40, 2.5), rot: gNum(g, 50, 0) };
    }
    if (type === 'INSERT') {
      return { type: 'INSERT', layer: layer, name: gStr(g, 2, ''), pos: { x: gNum(g, 10, 0), y: gNum(g, 20, 0), z: gNum(g, 30, 0) },
        sx: gNum(g, 41, 1) || 1, sy: gNum(g, 42, 1) || 1, sz: gNum(g, 43, 1) || 1, rot: gNum(g, 50, 0),
        cols: Math.max(1, Math.round(gNum(g, 70, 1))), rows: Math.max(1, Math.round(gNum(g, 71, 1))),
        colSp: gNum(g, 44, 0), rowSp: gNum(g, 45, 0) };
    }
    if (type === '3DFACE') {
      var fp = [];
      var codes = [[10, 20, 30], [11, 21, 31], [12, 22, 32], [13, 23, 33]];
      for (i = 0; i < 4; i++) fp.push({ x: gNum(g, codes[i][0], 0), y: gNum(g, codes[i][1], 0), z: gNum(g, codes[i][2], 0) });
      if (Math.abs(fp[3].x - fp[2].x) < 1e-9 && Math.abs(fp[3].y - fp[2].y) < 1e-9 && Math.abs(fp[3].z - fp[2].z) < 1e-9) fp.pop();
      return { type: 'FACE', layer: layer, pts: fp };
    }
    if (type === 'SOLID' || type === 'TRACE') {
      var sp = [];
      var sc = [[10, 20, 30], [11, 21, 31], [12, 22, 32], [13, 23, 33]];
      for (i = 0; i < 4; i++) sp.push({ x: gNum(g, sc[i][0], 0), y: gNum(g, sc[i][1], 0), z: gNum(g, sc[i][2], 0) });
      var o = [sp[0], sp[1], sp[3], sp[2]];
      return { type: 'POLY', layer: layer, closed: true, pts: o };
    }
    if (type === 'ELLIPSE') {
      var cx0 = gNum(g, 10, 0), cy0 = gNum(g, 20, 0), cz0 = gNum(g, 30, 0);
      var mx = gNum(g, 11, 1), my = gNum(g, 21, 0), mz = gNum(g, 31, 0);
      var ratio = gNum(g, 40, 1);
      var t0 = gNum(g, 41, 0), t1 = gNum(g, 42, Math.PI * 2);
      var mnx = -my * ratio, mny = mx * ratio;
      var epts = [];
      for (i = 0; i <= 24; i++) {
        var t = t0 + (t1 - t0) * i / 24;
        epts.push({ x: cx0 + Math.cos(t) * mx + Math.sin(t) * mnx, y: cy0 + Math.cos(t) * my + Math.sin(t) * mny, z: cz0 + Math.sin(t) * mz });
      }
      var eclosed = Math.abs(Math.abs(t1 - t0) - Math.PI * 2) < 0.01;
      if (eclosed) epts.pop();
      return { type: 'POLY', layer: layer, closed: eclosed, pts: epts };
    }
    if (type === 'SPLINE') {
      var fx = gAll(g, 11), fy = gAll(g, 21), fz = gAll(g, 31);
      var sx = gAll(g, 10), sy = gAll(g, 20), sz = gAll(g, 30);
      var xs = fx.length >= 2 ? fx : sx, ys = fx.length >= 2 ? fy : sy, zs = fx.length >= 2 ? fz : sz;
      var spts = [];
      for (i = 0; i < Math.min(xs.length, ys.length); i++) spts.push({ x: parseFloat(xs[i]) || 0, y: parseFloat(ys[i]) || 0, z: parseFloat(zs[i] || 0) || 0 });
      if (spts.length < 2) return null;
      return { type: 'POLY', layer: layer, closed: false, pts: spts };
    }
    if (type === 'LEADER') {
      var lx = gAll(g, 10), ly = gAll(g, 20);
      var lpts = [];
      for (i = 0; i < Math.min(lx.length, ly.length); i++) lpts.push({ x: parseFloat(lx[i]) || 0, y: parseFloat(ly[i]) || 0, z: 0 });
      if (lpts.length < 2) return null;
      return { type: 'POLY', layer: layer, closed: false, pts: lpts };
    }
    if (skipped) skipped[type] = (skipped[type] || 0) + 1;
    return null;
  }

  function parseEntityList(pairs, skipped) {
    var list = [], i = 0, n = pairs.length;
    while (i < n) {
      while (i < n && pairs[i][0] !== 0) i++;
      if (i >= n) break;
      var type = String(pairs[i][1]).trim().toUpperCase();
      i++;
      var g = [];
      while (i < n && pairs[i][0] !== 0) { g.push(pairs[i]); i++; }
      if (!type || type === 'SEQEND' || type === 'VERTEX' || type === 'ENDBLK' || type === 'BLOCK' || type === 'SECTION' || type === 'ENDSEC') continue;
      if (type === 'POLYLINE') {
        var flags = gNum(g, 70, 0), layer = gStr(g, 8, '0') || '0';
        var verts = [];
        while (i < n && pairs[i][0] === 0 && String(pairs[i][1]).trim().toUpperCase() === 'VERTEX') {
          i++;
          var vg = [];
          while (i < n && pairs[i][0] !== 0) { vg.push(pairs[i]); i++; }
          var vf = gNum(vg, 70, 0);
          if (vf & 16) continue;
          verts.push({ x: gNum(vg, 10, 0), y: gNum(vg, 20, 0), z: gNum(vg, 30, 0) });
        }
        if (i < n && pairs[i][0] === 0 && String(pairs[i][1]).trim().toUpperCase() === 'SEQEND') {
          i++; while (i < n && pairs[i][0] !== 0) i++;
        }
        if (verts.length >= 2) list.push({ type: 'POLY', layer: layer, closed: !!(flags & 1), pts: verts });
        continue;
      }
      var e = buildEntity(type, g, skipped);
      if (e) list.push(e);
    }
    return list;
  }

  function parseBlocks(pairs) {
    var blocks = {}, i = 0, n = pairs.length;
    while (i < n) {
      if (pairs[i][0] === 0 && String(pairs[i][1]).trim().toUpperCase() === 'BLOCK') {
        i++;
        var blk = { name: '', base: { x: 0, y: 0, z: 0 }, entities: [] };
        while (i < n && pairs[i][0] !== 0) {
          if (pairs[i][0] === 2) blk.name = String(pairs[i][1]).trim();
          if (pairs[i][0] === 10) blk.base.x = num(pairs[i][1], 0);
          if (pairs[i][0] === 20) blk.base.y = num(pairs[i][1], 0);
          if (pairs[i][0] === 30) blk.base.z = num(pairs[i][1], 0);
          i++;
        }
        var ep = [];
        while (i < n) {
          if (pairs[i][0] === 0 && String(pairs[i][1]).trim().toUpperCase() === 'ENDBLK') { i++; break; }
          ep.push(pairs[i]); i++;
        }
        var sk = {};
        blk.entities = parseEntityList(ep, sk);
        if (blk.name) blocks[blk.name.toUpperCase()] = blk;
        continue;
      }
      i++;
    }
    return blocks;
  }

  function mId() { return [1, 0, 0, 1, 0, 0]; }
  function mMul(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
  }
  function mTr(x, y) { return [1, 0, 0, 1, x, y]; }
  function mSc(sx, sy) { return [sx, 0, 0, sy, 0, 0]; }
  function mRot(deg) { var r = deg * DEG, c = Math.cos(r), s = Math.sin(r); return [c, s, -s, c, 0, 0]; }
  function applyXY(m, x, y) { return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }; }

  function cloneEnt(e) {
    if (e.type === 'LINE' || e.type === 'POLY' || e.type === 'FACE') {
      return { type: e.type, layer: e.layer, closed: e.closed, pts: e.pts.map(function (p) { return { x: p.x, y: p.y, z: p.z || 0 }; }) };
    }
    if (e.type === 'CIRCLE' || e.type === 'ARC') {
      return { type: e.type, layer: e.layer, center: { x: e.center.x, y: e.center.y, z: e.center.z || 0 }, r: e.r, a0: e.a0, a1: e.a1 };
    }
    if (e.type === 'TEXT') return { type: 'TEXT', layer: e.layer, pos: { x: e.pos.x, y: e.pos.y, z: e.pos.z || 0 }, text: e.text, h: e.h, rot: e.rot };
    return JSON.parse(JSON.stringify(e));
  }

  function transformEnt(e, m, zs, zo) {
    var i, q;
    if (e.type === 'LINE' || e.type === 'POLY' || e.type === 'FACE') {
      for (i = 0; i < e.pts.length; i++) {
        q = applyXY(m, e.pts[i].x, e.pts[i].y);
        e.pts[i].x = q.x; e.pts[i].y = q.y; e.pts[i].z = (e.pts[i].z || 0) * zs + zo;
      }
    } else if (e.type === 'CIRCLE' || e.type === 'ARC') {
      q = applyXY(m, e.center.x, e.center.y);
      e.center.x = q.x; e.center.y = q.y; e.center.z = (e.center.z || 0) * zs + zo;
      var det = Math.abs(m[0] * m[3] - m[1] * m[2]);
      e.r = e.r * Math.sqrt(det);
      if (e.type === 'ARC') { var rot = Math.atan2(m[1], m[0]) / DEG; e.a0 += rot; e.a1 += rot; }
    } else if (e.type === 'TEXT') {
      q = applyXY(m, e.pos.x, e.pos.y);
      e.pos.x = q.x; e.pos.y = q.y; e.pos.z = (e.pos.z || 0) * zs + zo;
      var det2 = Math.abs(m[0] * m[3] - m[1] * m[2]);
      e.h = e.h * Math.sqrt(det2);
      e.rot += Math.atan2(m[1], m[0]) / DEG;
    }
    return e;
  }

  function expandInserts(rawList, blocks) {
    var out = [], LIMIT = 40000, truncated = false;
    function walk(list, layerInherit, m, zs, zo, depth) {
      for (var i = 0; i < list.length; i++) {
        if (out.length >= LIMIT) { truncated = true; return; }
        var e = list[i];
        if (e.type === 'INSERT') {
          if (depth > 5) continue;
          var blk = blocks[String(e.name || '').toUpperCase()];
          if (!blk) continue;
          var cols = Math.max(1, e.cols || 1), rows = Math.max(1, e.rows || 1);
          for (var cc = 0; cc < cols; cc++) {
            for (var rr = 0; rr < rows; rr++) {
              var ix = e.pos.x + cc * (e.colSp || 0), iy = e.pos.y + rr * (e.rowSp || 0);
              var local = mMul(mTr(ix, iy), mMul(mRot(e.rot || 0), mMul(mSc(e.sx || 1, e.sy || 1), mTr(-blk.base.x, -blk.base.y))));
              var nm = mMul(m, local);
              var nl = (e.layer && e.layer !== '0') ? e.layer : layerInherit;
              walk(blk.entities, nl, nm, zs * (e.sz || 1), zo + zs * (e.pos.z || 0), depth + 1);
            }
          }
        } else {
          var c = cloneEnt(e);
          if (layerInherit && (!c.layer || c.layer === '0')) c.layer = layerInherit;
          transformEnt(c, m, zs, zo);
          out.push(c);
        }
      }
    }
    walk(rawList, '', mId(), 1, 0, 0);
    return { list: out, truncated: truncated };
  }

  function parseDXF(text) {
    var t0 = nowMs();
    if (!text || typeof text !== 'string') return { ok: false, error: 'DXF 텍스트가 비어 있습니다.' };
    var head = text.slice(0, 4000);
    if (/^AC10/m.test(text.slice(0, 200)) && !/SECTION/.test(head)) return { ok: false, error: '이 파일은 텍스트 DXF가 아니라 바이너리 DXF(DWG 계열)일 수 있습니다. CAD에서 ASCII DXF로 저장해 올려 주세요.' };
    var pairs = tokenize(text);
    if (!pairs.length) return { ok: false, error: 'DXF 내용을 읽지 못했습니다 (그룹코드 없음).' };
    var secs = splitSections(pairs);
    var header = {};
    var hp = secs.HEADER || [];
    for (var i = 0; i < hp.length; i++) {
      if (hp[i][0] === 9) {
        var name = String(hp[i][1]).trim().toUpperCase();
        var val = (i + 1 < hp.length) ? String(hp[i + 1][1]).trim() : '';
        header[name] = val;
      }
    }
    var blocks = parseBlocks(secs.BLOCKS || []);
    var skipped = {};
    var ents = parseEntityList(secs.ENTITIES || [], skipped);
    var exp = expandInserts(ents, blocks);
    if (!exp.list.length) return { ok: false, error: 'DXF ENTITIES 에서 그릴 수 있는 요소를 찾지 못했습니다.' };
    return {
      ok: true, header: header, blocks: blocks, rawEntities: exp.list, truncated: exp.truncated, skipped: skipped,
      insunits: parseInt(header['$INSUNITS'] || '0', 10) || 0, parseMs: Math.round(nowMs() - t0),
      totalEntities: exp.list.length
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     2. 단위 · 레이어 분류 · 도면(DXF) → 3D 모델
     ═══════════════════════════════════════════════════════════════════════ */
  var UNIT_INFO = {
    mm: { n: 'mm', scale: 0.001 }, cm: { n: 'cm', scale: 0.01 }, m: { n: 'm', scale: 1 },
    dm: { n: 'dm', scale: 0.1 }, 'in': { n: 'in', scale: 0.0254 }, ft: { n: 'ft', scale: 0.3048 }
  };
  var INSUNITS_MAP = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm', 14: 'dm' };

  function rawBBox(list) {
    var minX = 1e18, minY = 1e18, maxX = -1e18, maxY = -1e18, has = false;
    function pt(x, y) { if (!isFinite(x) || !isFinite(y)) return; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; has = true; }
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.type === 'LINE' || e.type === 'POLY' || e.type === 'FACE') {
        for (var j = 0; j < e.pts.length; j++) pt(e.pts[j].x, e.pts[j].y);
      } else if (e.type === 'CIRCLE' || e.type === 'ARC') {
        pt(e.center.x - e.r, e.center.y - e.r); pt(e.center.x + e.r, e.center.y + e.r);
      } else if (e.type === 'TEXT') pt(e.pos.x, e.pos.y);
    }
    if (!has) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: maxX - minX, d: maxY - minY };
  }

  function detectUnit(doc) {
    var iu = doc.insunits;
    if (INSUNITS_MAP[iu]) {
      var k = INSUNITS_MAP[iu];
      return { unit: k, scale: UNIT_INFO[k].scale, src: '$INSUNITS=' + iu, auto: true };
    }
    var bb = rawBBox(doc.rawEntities);
    var mx = bb ? Math.max(bb.w, bb.d) : 0;
    if (mx > 1500) return { unit: 'mm', scale: 0.001, src: '도면 크기 추정 (' + fmt0(mx) + ')', auto: true };
    if (mx > 150) return { unit: 'cm', scale: 0.01, src: '도면 크기 추정 (' + fmt0(mx) + ')', auto: true };
    return { unit: 'm', scale: 1, src: '도면 크기 추정 (' + fmt0(mx) + ')', auto: true };
  }

  /* ---- 레이어 이름 → 카테고리 ---- */
  var CAT_RULES = [
    ['anno', /(?:^|[^A-Z])(DIM|DIMS|DIMENSION|ANNO|TEXT|TXT|NOTE|NOTES|TITLE|LABEL|LABELS|GRID|AXIS|DEFPOINT|HATCH|CENTER|MARK|TAG|TACTILE|LEADER)(?:$|[^A-Z])|치수|주석|문자|텍스트|축선|태그|도면명|표제/],
    ['rack', /RACK|SHELF|STACK|PALLET|보관|랙/],
    ['cold', /COLD|FREEZ|저온|냉동|냉장/],
    ['dryzone', /ZONE[-_ ]?DRY|DRY[-_ ]?ZONE|ZONE[-_ ]?AMBIENT|상온/],
    ['ramp', /RAMP|램프/],
    ['dock', /DOCK|접안|도크|LOADING|하역|CANOPY|차양|LEVELER/],
    ['parking', /PARK|주차/],
    ['road', /ROAD|도로|DRIVE|STREET/],
    ['yard', /YARD|야드|APRON|회차/],
    ['green', /GREEN|LAWN|LANDSCAPE|조경|GARDEN|식재/],
    ['office', /OFFICE|사무|ADMIN|관리동/],
    ['core', /CORE|STAIR|ELEV|LIFT|SHAFT|TOILET|RESTROOM|화장실|계단|승강|코어|기계실|전기실|AHU/],
    ['column', /COLUMN|PILLAR|기둥|^COL(?:[-_ ]|$)|^C[-_ ]|^C\d/],
    ['steel', /STEEL|철골|A-STR|A-STL|^STR$|^STL$/],
    ['partition', /PARTITION|PARTI|칸막|내벽|INTERIOR|INT[-_ ]?WALL|(?:^|[^A-Z])IW[-_ ]/],
    ['wall', /WALL|벽|^W[-_ ]|^W\d|A-WAL|A-DWAL|A-CON|CONC|EXT/],
    ['opening', /DOOR|WINDOW|WIN|창|문|GLASS|CURTAIN|OPENING|개구|도어|A-WIN|A-DOOR|A-GLASS/],
    ['slab', /SLAB|FLOOR|FIN|바닥|FINISH|A-FIN|PATTERN|DECK|PLATE/],
    ['site', /SITE|BOUND|PROPERTY|PARCEL|PLOT|LAND|대지|부지|경계|용지/]
  ];

  var FLOOR_PREFIX_RE = /^(?:(B\d+F?|PH\d*|RF|P\d+F|지상\d+층|지하\d+층|\d+F)[_\- :]+)([\s\S]+)$/i;

  function canonFloor(tag) {
    if (!tag) return null;
    var t = String(tag).trim().toUpperCase();
    var m;
    if ((m = /^지하(\d+)층$/.exec(t))) return 'B' + m[1] + 'F';
    if ((m = /^지상(\d+)층$/.exec(t))) return m[1] + 'F';
    if ((m = /^B(\d+)F?$/.exec(t))) return 'B' + m[1] + 'F';
    if ((m = /^(\d+)F$/.exec(t))) return m[1] + 'F';
    if (/^PH\d*$/.test(t)) return 'PH';
    if (/^RF$/.test(t)) return 'RF';
    if ((m = /^P(\d+)F$/.exec(t))) return 'PH';
    return null;
  }

  function floorSortVal(id) {
    var m;
    if ((m = /^B(\d+)F$/.exec(id))) return -100 - parseInt(m[1], 10);
    if ((m = /^(\d+)F$/.exec(id))) return parseInt(m[1], 10);
    if (id === 'PH') return 900;
    if (id === 'RF') return 950;
    return 500;
  }

  function floorLabel(id) {
    var m;
    if ((m = /^B(\d+)F$/.exec(id))) return '지하 ' + m[1] + '층';
    if ((m = /^(\d+)F$/.exec(id))) return '지상 ' + m[1] + '층';
    if (id === 'PH') return '옥탑(PH)';
    if (id === 'RF') return '지붕층';
    return id;
  }

  function parseLayerName(layer) {
    var raw = String(layer || '0').trim();
    var tag = null, rest = raw;
    var m = FLOOR_PREFIX_RE.exec(raw);
    if (m) { tag = canonFloor(m[1]); rest = m[2]; }
    var up = rest.toUpperCase().replace(/[\[\]\(\)\{\}]/g, ' ').trim();
    var cat = 'other';
    for (var i = 0; i < CAT_RULES.length; i++) {
      if (CAT_RULES[i][1].test(up) || CAT_RULES[i][1].test(raw.toUpperCase())) { cat = CAT_RULES[i][0]; break; }
    }
    if (cat === 'dryzone') cat = 'zone-dry';
    if (cat === 'cold') cat = 'zone-cold';
    if (cat === 'ramp') cat = 'ramp';
    return { floor: tag, cat: cat, up: up };
  }

  /* ---- 2D 기하 도우미 ---- */
  function polyArea(pts) {
    var a = 0, n = pts.length;
    for (var i = 0; i < n; i++) { var j = (i + 1) % n; a += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1]; }
    return a / 2;
  }
  function polyBBox(pts) {
    var x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18;
    for (var i = 0; i < pts.length; i++) { if (pts[i][0] < x0) x0 = pts[i][0]; if (pts[i][0] > x1) x1 = pts[i][0]; if (pts[i][1] < z0) z0 = pts[i][1]; if (pts[i][1] > z1) z1 = pts[i][1]; }
    return { x0: x0, z0: z0, x1: x1, z1: z1, w: x1 - x0, d: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
  }
  /* 필지 도형 축소·확대 — 원점(도형 중심) 기준 배율 k */
  function polyScale(pts, k) { var o = []; for (var i = 0; i < pts.length; i++) o.push([pts[i][0] * k, pts[i][1] * k]); return o; }
  /* 수평선 z=zc 와 다각형 변의 교차 x 구간 [xmin, xmax] — 없으면 null (랙·도크를 도형 안으로 자를 때) */
  function polyScanX(pts, zc) {
    var xs = [], n = pts.length;
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      if ((a[1] <= zc && b[1] > zc) || (b[1] <= zc && a[1] > zc)) xs.push(a[0] + (zc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    if (xs.length < 2) return null;
    return [Math.min.apply(null, xs), Math.max.apply(null, xs)];
  }
  /* 반평면 자르기(Sutherland–Hodgman) — axis 0=x·1=z, keepLess=그 이하 영역 */
  function clipPolyHalf(pts, axis, val, keepLess) {
    var out = [], n = pts.length;
    function inside(p) { return keepLess ? p[axis] <= val : p[axis] >= val; }
    for (var i = 0; i < n; i++) {
      var A = pts[i], B = pts[(i + 1) % n], inA = inside(A), inB = inside(B);
      if (inA) out.push(A);
      if (inA !== inB) { var t = (val - A[axis]) / (B[axis] - A[axis]); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
    }
    return out.length >= 3 ? out : null;
  }
  /* 다각형 ∩ 직사각형 (대지 도형 안으로 도로·접안장·주차면 판을 자를 때) */
  function polyInRect(pts, x0, z0, x1, z1) {
    var q = pts;
    q = q && clipPolyHalf(q, 0, x1, true); q = q && clipPolyHalf(q, 0, x0, false);
    q = q && clipPolyHalf(q, 1, z1, true); q = q && clipPolyHalf(q, 1, z0, false);
    return q;
  }
  function triArea2(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); }
  /* 점이 단순다각형 안에 있는지 (레이 캐스팅) — 필지 도형 경계 판정 */
  function pointInPoly(pts, x, z) {
    var inside = false, n = pts.length, j = n - 1;
    for (var i = 0; i < n; i++) {
      var xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) inside = !inside;
      j = i;
    }
    return inside;
  }
  function ptInTri(p, a, b, c) {
    var d1 = triArea2(a, b, p), d2 = triArea2(b, c, p), d3 = triArea2(c, a, p);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  }
  function triangulate(pts) {
    var n = pts.length;
    if (n < 3) return [];
    var idx = [], i;
    for (i = 0; i < n; i++) idx.push(i);
    if (polyArea(pts) < 0) idx.reverse();
    var out = [], guard = 0;
    while (idx.length > 3 && guard++ < n * n + 20) {
      var ear = false;
      for (i = 0; i < idx.length; i++) {
        var i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
        var A = pts[i0], B = pts[i1], C = pts[i2];
        if (triArea2(A, B, C) <= 1e-9) continue;
        var has = false;
        for (var j = 0; j < idx.length; j++) {
          var k = idx[j]; if (k === i0 || k === i1 || k === i2) continue;
          if (ptInTri(pts[k], A, B, C)) { has = true; break; }
        }
        if (has) continue;
        out.push([i0, i1, i2]); idx.splice(i, 1); ear = true; break;
      }
      if (!ear) break;
    }
    if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
    else if (idx.length > 3) { for (var q = 1; q < idx.length - 1; q++) out.push([idx[0], idx[q], idx[q + 1]]); }
    return out;
  }

  function entPts(e) { /* 반환: [[x,z],...] (z = -도면 y) */
    if (e.type === 'LINE' || e.type === 'POLY' || e.type === 'FACE') {
      var o = [];
      for (var i = 0; i < e.pts.length; i++) o.push([e.pts[i].x, -e.pts[i].y]);
      return o;
    }
    if (e.type === 'CIRCLE') {
      var c = [];
      for (var k = 0; k < 12; k++) { var a = k / 12 * Math.PI * 2; c.push([e.center.x + Math.cos(a) * e.r, -(e.center.y + Math.sin(a) * e.r)]); }
      return c;
    }
    if (e.type === 'ARC') {
      var arc = [], a0 = e.a0 * DEG, a1 = e.a1 * DEG; if (a1 <= a0) a1 += Math.PI * 2;
      var steps = Math.max(4, Math.ceil((a1 - a0) / (Math.PI / 10)));
      for (var s = 0; s <= steps; s++) { var t = a0 + (a1 - a0) * s / steps; arc.push([e.center.x + Math.cos(t) * e.r, -(e.center.y + Math.sin(t) * e.r)]); }
      return arc;
    }
    return null;
  }

  /* ---- DXF 문서 → 렌더 모델 ---- */
  function docToModel(doc, opts) {
    opts = opts || {};
    var unitOpt = opts.unit && opts.unit !== 'auto' ? opts.unit : null;
    var det = detectUnit(doc);
    var uk = unitOpt || det.unit;
    var userScale = opts.scale > 0 && isFinite(opts.scale) ? opts.scale : 1;
    var sc = UNIT_INFO[uk].scale * userScale;

    var ents = [];
    for (var i = 0; i < doc.rawEntities.length; i++) ents.push(cloneEnt(doc.rawEntities[i]));
    for (var a = 0; a < ents.length; a++) {
      var e = ents[a], k;
      if (e.type === 'LINE' || e.type === 'POLY' || e.type === 'FACE') {
        for (k = 0; k < e.pts.length; k++) { e.pts[k].x *= sc; e.pts[k].y *= sc; e.pts[k].z = (e.pts[k].z || 0) * sc; }
      } else if (e.type === 'CIRCLE' || e.type === 'ARC') {
        e.center.x *= sc; e.center.y *= sc; e.center.z = (e.center.z || 0) * sc; e.r *= sc;
      } else if (e.type === 'TEXT') {
        e.pos.x *= sc; e.pos.y *= sc; e.pos.z = (e.pos.z || 0) * sc; e.h *= sc;
      }
    }
    var bb = rawBBox(ents) || { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, d: 0 };
    var cx = (bb.minX + bb.maxX) / 2, cy = (bb.minY + bb.maxY) / 2;
    for (var b = 0; b < ents.length; b++) {
      var q = ents[b], j;
      if (q.type === 'LINE' || q.type === 'POLY' || q.type === 'FACE') {
        for (j = 0; j < q.pts.length; j++) { q.pts[j].x -= cx; q.pts[j].y -= cy; }
      } else if (q.type === 'CIRCLE' || q.type === 'ARC') { q.center.x -= cx; q.center.y -= cy; }
      else if (q.type === 'TEXT') { q.pos.x -= cx; q.pos.y -= cy; }
    }

    /* 레이어 분석 + 층 목록 */
    var layerInfo = {};
    var floorSet = {}, floorList = [];
    for (var li = 0; li < ents.length; li++) {
      var L = ents[li].layer || '0';
      var inf = layerInfo[L];
      if (!inf) { inf = layerInfo[L] = parseLayerName(L); inf.count = 0; }
      inf.count++;
      if (inf.floor && !floorSet[inf.floor]) { floorSet[inf.floor] = 1; floorList.push(inf.floor); }
    }
    floorList.sort(function (p, r) { return floorSortVal(p) - floorSortVal(r); });
    var singleFloor = floorList.length === 1 ? floorList[0] : null;
    if (!floorList.length) floorList = ['1F'];

    var baseH = opts.height > 0 ? opts.height : 10;
    var wallThick = 0.4;
    var floors = [];
    var yAbove = 0, nBase = 0, baseIdx = 0, fj;
    for (fj = 0; fj < floorList.length; fj++) if (/^B\d+F$/.test(floorList[fj])) nBase++;
    for (var fi = 0; fi < floorList.length; fi++) {
      var fid = floorList[fi];
      var fh = baseH;
      var fo = { id: fid, label: floorLabel(fid), use: '', y: 0, h: fh, ceiling: Math.max(2.2, fh - 1.3) };
      if (/^B\d+F$/.test(fid)) { fo.y = -(nBase - baseIdx) * fh; baseIdx++; }
      else { fo.y = yAbove; yAbove += fh; }
      floors.push(fo);
    }
    var floorById = {};
    for (var ff = 0; ff < floors.length; ff++) floorById[floors[ff].id] = floors[ff];

    var prims = [];
    var labelCand = [];
    var lineCand = [];
    var dockBays = [];
    var counts = { wall: 0, column: 0, rack: 0, zone: 0, dock: 0, site: 0, skipped: 0 };
    var wallMaxArea = 0, wallAreas = [];

    function fOf(inf) {
      if (inf.floor) return inf.floor;
      if (singleFloor) return singleFloor;
      return floorList[0];
    }

    for (var ei = 0; ei < ents.length; ei++) {
      var en = ents[ei];
      var lname = en.layer || '0';
      var inf2 = layerInfo[lname];
      var cat = inf2.cat;
      var fid2 = fOf(inf2);
      var fl = floorById[fid2];
      var Y0 = fl.y, FH = fl.h;

      if (en.type === 'TEXT') {
        var tx = String(en.text || '').replace(/\s+/g, ' ').trim();
        if (tx && tx.length <= 28 && !/^[\d\.\-\+\,xX×\s]+$/.test(tx)) {
          labelCand.push({ fl: fid2, x: en.pos.x, z: -en.pos.y, text: tx });
        }
        continue;
      }
      var pts = entPts(en);
      if (!pts || pts.length < 2) { counts.skipped++; continue; }
      var closed = (en.type === 'POLY') ? !!en.closed : (en.type === 'CIRCLE');
      var isLineLike = (en.type === 'LINE' || en.type === 'POLY' || en.type === 'ARC' || en.type === 'CIRCLE');
      var bbx = polyBBox(pts);
      var area = closed && pts.length >= 3 ? Math.abs(polyArea(pts)) : 0;

      /* 원본 도면 라인워크 후보 (plan 레이어) */
      if (isLineLike && cat !== 'opening' && cat !== 'anno' && cat !== 'steel') {
        if (fid2 === '1F' || floorList.length === 1) lineCand.push({ pts: pts, closed: closed, cat: cat });
      }

      if (cat === 'wall' || cat === 'partition') {
        if (!isLineLike) { counts.skipped++; continue; }
        var th = cat === 'partition' ? 0.22 : (area > 800 ? 0.45 : 0.35);
        prims.push({ t: 'wall', layer: 'shell', fl: fid2, pts: pts, closed: closed, y0: Y0, h: FH, th: th, cat: cat });
        if (closed) { wallAreas.push(area); if (area > wallMaxArea) wallMaxArea = area; }
        counts.wall++;
      } else if (cat === 'column') {
        if (en.type === 'CIRCLE') {
          prims.push({ t: 'box', layer: 'structure', fl: fid2, x: bbx.cx, z: bbx.cz, w: bbx.w, d: bbx.d, y0: Y0, h: FH, kind: 'column', col: 0xd3dae3 });
          counts.column++;
        } else if (closed && bbx.w <= 3.5 && bbx.d <= 3.5 && area >= 0.02) {
          prims.push({ t: 'box', layer: 'structure', fl: fid2, x: bbx.cx, z: bbx.cz, w: Math.max(0.25, bbx.w), d: Math.max(0.25, bbx.d), y0: Y0, h: FH, kind: 'column', col: 0xd3dae3 });
          counts.column++;
        } else if (closed && area > 0) {
          prims.push({ t: 'wall', layer: 'shell', fl: fid2, pts: pts, closed: true, y0: Y0, h: FH, th: 0.3, cat: 'core' });
          counts.wall++;
        }
      } else if (cat === 'rack') {
        if (closed && area >= 0.5) {
          var isCold = /COLD|저온|냉동|냉장/.test(lname.toUpperCase());
          var rh = Math.min(Math.max(2.2, FH * 0.82), 8.5);
          prims.push({ t: 'box', layer: 'structure', fl: fid2, x: bbx.cx, z: bbx.cz, w: bbx.w, d: bbx.d, y0: Y0, h: rh, kind: isCold ? 'rackCold' : 'rackDry', col: isCold ? 0x2f8fd6 : 0xe08a2e });
          counts.rack++;
        }
      } else if (cat === 'zone-cold' || cat === 'zone-dry' || cat === 'zone-office' || cat === 'office') {
        if (closed && area >= 4) {
          var mat = (cat === 'zone-cold') ? 'cold' : ((cat === 'zone-office' || cat === 'office') ? 'office' : 'dry');
          prims.push({ t: 'plate', layer: 'structure', fl: fid2, pts: pts, y: Y0 + 0.04, mat: mat });
          counts.zone++;
          if (mat === 'office' || cat === 'office') {
            prims.push({ t: 'box', layer: 'structure', fl: fid2, x: bbx.cx, z: bbx.cz, w: bbx.w, d: bbx.d, y0: Y0, h: Math.min(3.8, FH * 0.45), kind: 'office', col: 0x86b6dc });
          }
        }
      } else if (cat === 'core') {
        if (closed && area >= 4 && area < 2500) {
          prims.push({ t: 'box', layer: 'structure', fl: fid2, x: bbx.cx, z: bbx.cz, w: bbx.w, d: bbx.d, y0: Y0, h: FH, kind: 'core', col: 0x9aa6b4 });
          counts.zone++;
        } else if (isLineLike) {
          prims.push({ t: 'wall', layer: 'shell', fl: fid2, pts: pts, closed: closed, y0: Y0, h: FH, th: 0.25, cat: 'core' });
        }
      } else if (cat === 'dock') {
        if (closed && area >= 1) {
          var bay = { fl: fid2, x0: bbx.x0, z0: bbx.z0, x1: bbx.x1, z1: bbx.z1, w: bbx.w, d: bbx.d, cx: bbx.cx, cz: bbx.cz };
          dockBays.push(bay);
          prims.push({ t: 'box', layer: 'dock', fl: fid2, x: bbx.cx, z: bbx.cz, w: bbx.w, d: bbx.d, y0: Y0, h: 1.2, kind: 'dockBay', col: 0x4a5568 });
          prims.push({ t: 'box', layer: 'dock', fl: fid2, x: bbx.cx, z: bbx.cz, w: Math.max(1.2, bbx.w * 0.55), d: Math.max(0.6, bbx.d * 0.3), y0: Y0 + 1.2, h: 0.14, kind: 'leveler', col: 0xb8c2cc });
          counts.dock++;
        } else if (isLineLike) {
          prims.push({ t: 'line', layer: 'dock', fl: fid2, pts: pts, closed: closed, y: Y0 + 0.08, col: 0x94a3b8 });
        }
      } else if (cat === 'ramp') {
        if (closed && area >= 4) {
          var alongZ = bbx.d >= bbx.w;
          prims.push({ t: 'ramp', layer: 'dock', fl: fid2, x0: bbx.x0, z0: bbx.z0, x1: bbx.x1, z1: bbx.z1, yLowSide: 'maxZ', yHigh: FH, y0: Y0 });
        }
      } else if (cat === 'parking') {
        if (closed && area >= 1) prims.push({ t: 'plate', layer: 'site', fl: 'G', pts: pts, y: 0.03, mat: area < 40 ? 'parkSlot' : 'paver' });
        else if (isLineLike) prims.push({ t: 'line', layer: 'site', fl: 'G', pts: pts, closed: closed, y: 0.05, col: 0xffffff });
      } else if (cat === 'road') {
        if (closed && area >= 10) prims.push({ t: 'plate', layer: 'site', fl: 'G', pts: pts, y: 0.02, mat: 'road' });
        else if (isLineLike) prims.push({ t: 'line', layer: 'site', fl: 'G', pts: pts, closed: closed, y: 0.05, col: 0xe8e0b0 });
      } else if (cat === 'yard') {
        if (closed && area >= 10) prims.push({ t: 'plate', layer: 'site', fl: 'G', pts: pts, y: 0.02, mat: 'asphalt' });
        else if (isLineLike) prims.push({ t: 'line', layer: 'site', fl: 'G', pts: pts, closed: closed, y: 0.04, col: 0xaab4c0 });
      } else if (cat === 'green') {
        if (closed && area >= 4) prims.push({ t: 'plate', layer: 'site', fl: 'G', pts: pts, y: 0.025, mat: 'grass' });
      } else if (cat === 'site') {
        if (closed && area >= 10) {
          prims.push({ t: 'plate', layer: 'site', fl: 'G', pts: pts, y: 0.01, mat: 'site' });
          prims.push({ t: 'line', layer: 'site', fl: 'G', pts: pts, closed: true, y: 0.09, col: 0xd4a640, thick: true });
        }
      } else if (cat === 'slab') {
        if (closed && area >= 4) prims.push({ t: 'plate', layer: 'structure', fl: fid2, pts: pts, y: Y0 + 0.02, mat: 'slab' });
      } else {
        counts.skipped++;
      }
    }

    /* 도크 캐노피 — 도크 베이 무리 바깥쪽(건물 중심에서 먼 쪽)으로 3.6m */
    if (dockBays.length) {
      var byFloor = {};
      for (var db = 0; db < dockBays.length; db++) { (byFloor[dockBays[db].fl] = byFloor[dockBays[db].fl] || []).push(dockBays[db]); }
      var wallBoxIts = prims.filter(function (p) { return p.t === 'wall' && p.fl === floorList[0]; });
      var wbp = bboxOfWalls(wallBoxIts);
      Object.keys(byFloor).forEach(function (fk) {
        var bays = byFloor[fk], fx = floorById[fk] || floors[0];
        var bx0 = 1e18, bz0 = 1e18, bx1 = -1e18, bz1 = -1e18;
        bays.forEach(function (by) { bx0 = Math.min(bx0, by.x0); bz0 = Math.min(bz0, by.z0); bx1 = Math.max(bx1, by.x1); bz1 = Math.max(bz1, by.z1); });
        var bcx = (bx0 + bx1) / 2, bcz = (bz0 + bz1) / 2;
        var wcx = wbp ? wbp.cx : 0, wcz = wbp ? wbp.cz : 0;
        var dx = bcx - wcx, dz = bcz - wcz;
        var cY = fx.y + Math.min(6.2, fx.h * 0.62), out = 3.8, ov = 2.0, cth = 0.4;
        if (Math.abs(dz) >= Math.abs(dx)) {
          if (dz > 0) prims.push({ t: 'box', layer: 'dock', fl: fk, x: bcx, z: bz1 - 0.2 + out / 2, w: (bx1 - bx0) + ov * 2, d: out, y0: cY, h: cth, kind: 'canopy', col: 0x5a7ba0 });
          else prims.push({ t: 'box', layer: 'dock', fl: fk, x: bcx, z: bz0 + 0.2 - out / 2, w: (bx1 - bx0) + ov * 2, d: out, y0: cY, h: cth, kind: 'canopy', col: 0x5a7ba0 });
        } else {
          if (dx > 0) prims.push({ t: 'box', layer: 'dock', fl: fk, x: bx1 - 0.2 + out / 2, z: bcz, w: out, d: (bz1 - bz0) + ov * 2, y0: cY, h: cth, kind: 'canopy', col: 0x5a7ba0 });
          else prims.push({ t: 'box', layer: 'dock', fl: fk, x: bx0 + 0.2 - out / 2, z: bcz, w: out, d: (bz1 - bz0) + ov * 2, y0: cY, h: cth, kind: 'canopy', col: 0x5a7ba0 });
        }
      });
    }

    /* 지붕 — 최상층 벽/기둥/슬래브 bbox */
    var topFl = floors[floors.length - 1];
    var topStruct = prims.filter(function (p) {
      return p.fl === topFl.id && ((p.t === 'wall') || (p.t === 'box' && (p.kind === 'column' || p.kind === 'core')) || (p.t === 'plate' && p.mat === 'slab'));
    });
    var rb = primsBBox(topStruct);
    if (rb && rb.w > 2 && rb.d > 2) {
      prims.push({ t: 'box', layer: 'shell', fl: topFl.id, x: rb.cx, z: rb.cz, w: rb.w + 0.8, d: rb.d + 0.8, y0: topFl.y + topFl.h, h: 0.45, kind: 'roof', col: 0x8c97a4 });
    }

    /* 라벨 (최대 22개) */
    labelCand.sort(function (p, r) { return p.text.length - r.text.length; });
    var seenLabel = {};
    var added = 0;
    for (var lc = 0; lc < labelCand.length && added < 22; lc++) {
      var lb = labelCand[lc];
      var keyL = lb.text + '@' + Math.round(lb.x / 4) + ',' + Math.round(lb.z / 4);
      if (seenLabel[keyL]) continue; seenLabel[keyL] = 1;
      var lfl = floorById[lb.fl] || floors[0];
      prims.push({ t: 'label', layer: 'structure', fl: lfl.id, x: lb.x, z: lb.z, y: lfl.y + 1.6, text: lb.text });
      added++;
    }

    /* 원본 도면 라인워크(plan 레이어) — 3500개 이하로 샘플링 */
    var stride = Math.max(1, Math.ceil(lineCand.length / 3000));
    var planPts = [];
    for (var pc = 0; pc < lineCand.length; pc += stride) {
      var lc2 = lineCand[pc];
      var lpts = lc2.closed ? lc2.pts.concat([lc2.pts[0]]) : lc2.pts;
      for (var s2 = 0; s2 < lpts.length - 1; s2++) planPts.push([lpts[s2][0], lpts[s2][1], lpts[s2 + 1][0], lpts[s2 + 1][1]]);
    }
    if (planPts.length) prims.push({ t: 'lines', layer: 'plan', fl: 'G', segs: planPts, y: 0.07, col: 0x7fb2e0 });

    /* 통계 · extent */
    var allB = primsBBox(prims.filter(function (p) { return p.t !== 'lines' && p.t !== 'label'; }));
    if (!allB) allB = { x0: -50, z0: -50, x1: 50, z1: 50, w: 100, d: 100, cx: 0, cz: 0 };
    var footprint = 0;
    if (wallAreas.length) { wallAreas.sort(function (p, r) { return r - p; }); footprint = wallAreas[0]; }
    if (!(footprint > 0) && rb) footprint = rb.w * rb.d;
    if (!(footprint > 0)) footprint = allB.w * allB.d;
    var gfa = footprint * floors.length;
    var totalH = (floors[floors.length - 1].y + floors[floors.length - 1].h) - floors[0].y;

    floors.forEach(function (f) {
      var hasDry = false, hasCold = false, hasRack = false;
      for (var z = 0; z < prims.length; z++) {
        var pp = prims[z]; if (pp.fl !== f.id) continue;
        if (pp.mat === 'dry') hasDry = true; if (pp.mat === 'cold') hasCold = true; if (pp.kind === 'rackDry' || pp.kind === 'rackCold') hasRack = true;
      }
      var u = [];
      if (hasCold) u.push('저온'); if (hasDry) u.push('상온');
      if (hasRack && !u.length) u.push('상온');
      f.use = u.join('+') || '';
    });

    return {
      id: 'dxf', name: opts.fileName || '업로드 DXF', sourceType: 'dxf',
      truth: '실측(도면 파싱)', truthCls: 'truth-measure',
      note: '업로드한 DXF의 폴리라인을 그대로 파싱해 압출했습니다. 층고·유효고는 입력값 기준입니다.',
      unitNote: (unitOpt ? '단위 수동 ' + uk : '단위 자동 ' + uk + ' (' + det.src + ')') + ' · 배율 ' + fmt2(userScale) + '×',
      scaleNote: '1 도면단위 = ' + fmt2(UNIT_INFO[uk].scale * userScale) + ' m',
      extent: { x0: allB.x0, z0: allB.z0, x1: allB.x1, z1: allB.z1, w: allB.w, d: allB.d },
      floors: floors, prims: prims,
      stats: { footprint: footprint, gfa: gfa, totalH: totalH, counts: counts, entities: doc.totalEntities, lines: lineCand.length, parseMs: doc.parseMs, truncated: doc.truncated }
    };
  }

  function bboxOfWalls(walls) {
    var x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18, has = false;
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      for (var j = 0; j < w.pts.length; j++) {
        var p = w.pts[j]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; has = true;
      }
    }
    if (!has) return null;
    return { x0: x0, z0: z0, x1: x1, z1: z1, w: x1 - x0, d: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
  }

  function primsBBox(prims) {
    var x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18, has = false;
    function pt(x, z) { if (!isFinite(x) || !isFinite(z)) return; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; has = true; }
    for (var i = 0; i < prims.length; i++) {
      var p = prims[i];
      if (p.t === 'box') { pt(p.x - p.w / 2, p.z - p.d / 2); pt(p.x + p.w / 2, p.z + p.d / 2); }
      else if (p.t === 'wall' || p.t === 'plate') { for (var j = 0; j < p.pts.length; j++) pt(p.pts[j][0], p.pts[j][1]); }
      else if (p.t === 'ramp' || p.t === 'rampFlight') { pt(p.x0, p.z0); pt(p.x1, p.z1); }
      else if (p.t === 'label') pt(p.x, p.z);
      else if (p.t === 'line' || p.t === 'lines') {
        if (p.pts) for (var k = 0; k < p.pts.length; k++) pt(p.pts[k][0], p.pts[k][1]);
        if (p.segs) for (var s = 0; s < p.segs.length; s++) { pt(p.segs[s][0], p.segs[s][1]); pt(p.segs[s][2], p.segs[s][3]); }
      }
    }
    if (!has) return null;
    return { x0: x0, z0: z0, x1: x1, z1: z1, w: x1 - x0, d: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     3. 내장 샘플 모델 · 이미지 평면도 모델
     ═══════════════════════════════════════════════════════════════════════ */
  function rectPts(x0, z0, x1, z1) { return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; }
  function pBox(prims, layer, fl, x0, z0, x1, z1, y0, h, kind, col) {
    prims.push({ t: 'box', layer: layer, fl: fl, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: Math.abs(x1 - x0), d: Math.abs(z1 - z0), y0: y0, h: h, kind: kind, col: col });
  }
  function pPlate(prims, layer, fl, pts, y, mat) { prims.push({ t: 'plate', layer: layer, fl: fl, pts: pts, y: y, mat: mat }); }
  function pLine(prims, layer, fl, pts, closed, y, col, thick) { prims.push({ t: 'line', layer: layer, fl: fl, pts: pts, closed: !!closed, y: y, col: col, thick: !!thick }); }
  function pLabel(prims, fl, x, z, y, text, cls) { prims.push({ t: 'label', layer: 'structure', fl: fl, x: x, z: z, y: y, text: text, cls: cls || 'zone' }); }

  function synthPlanLines(prims) {
    var segs = [];
    function rectSeg(x0, z0, x1, z1) {
      segs.push([x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]);
    }
    for (var i = 0; i < prims.length; i++) {
      var p = prims[i];
      if (p.t === 'wall') {
        var q = p.closed ? p.pts.concat([p.pts[0]]) : p.pts;
        for (var k = 0; k < q.length - 1; k++) if (Math.abs(p.y0) < 0.01) segs.push([q[k][0], q[k][1], q[k + 1][0], q[k + 1][1]]);
      } else if (p.t === 'box' && Math.abs(p.y0) < 0.01 && (p.kind === 'column' || p.kind === 'rackDry' || p.kind === 'rackCold' || p.kind === 'dockBay' || p.kind === 'office' || p.kind === 'core')) {
        rectSeg(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2);
      } else if (p.t === 'plate' && (p.mat === 'asphalt' || p.mat === 'road' || p.mat === 'grass' || p.mat === 'paver')) {
        for (var j = 0; j < p.pts.length; j++) { var a = p.pts[j], b = p.pts[(j + 1) % p.pts.length]; segs.push([a[0], a[1], b[0], b[1]]); }
      }
    }
    if (segs.length > 4000) { var st = Math.ceil(segs.length / 4000), o = []; for (var s = 0; s < segs.length; s += st) o.push(segs[s]); segs = o; }
    return segs;
  }

  /* ---- (A) 내장 표준 물류센터 샘플 (2층 · 접안 도크 8 · 상온/저온 랙 · 사무동 · 램프) ---- */
  function buildStandardModel(opts) {
    opts = opts || {};
    var H1 = opts.height > 0 ? clamp(opts.height, 5, 18) : 10.0;
    var H2 = Math.round(H1 * 0.9 * 10) / 10;
    var floors = [
      { id: '1F', label: '지상 1층', use: '상온+저온 · 도크', y: 0, h: H1, ceiling: Math.round((H1 - 1.3) * 10) / 10 },
      { id: '2F', label: '지상 2층', use: '상온+저온 · 램프', y: H1, h: H2, ceiling: Math.round((H2 - 1.3) * 10) / 10 }
    ];
    var P = [];
    var SITE = [-95, -60, 95, 60], BLD = [-60, -36, 60, 20], YARD = [-74, 20, 74, 48], ROAD = [-95, 48, 95, 60];
    var COLD = [16, -34, 58, 18], DRY = [-58, -34, 16, 18], OFFICE = [-58, -8, -36, 18];
    var COLS_X = [], COLS_Z = [];
    for (var i = 0; i < 10; i++) COLS_X.push(-54 + 12 * i);
    for (var j = 0; j < 5; j++) COLS_Z.push(-30 + 12 * j);
    var DOCKS_X = [-49, -35, -21, -7, 7, 21, 35, 49];
    var RACKS_DRY = [[-34, -30, 12, -28.8], [-34, -25, 12, -23.8], [-34, -20, 12, -18.8], [-34, -15, 12, -13.8], [-34, -10, 12, -8.8], [-34, 2, 12, 3.2], [-34, 7, 12, 8.2], [-34, 12, 12, 13.2]];
    var RACKS_COLD = [[20, -30, 54, -28.8], [20, -25, 54, -23.8], [20, -20, 54, -18.8], [20, -15, 54, -13.8], [20, -10, 54, -8.8], [20, 2, 54, 3.2], [20, 7, 54, 8.2], [20, 12, 54, 13.2]];

    /* 외부 */
    pPlate(P, 'site', 'G', rectPts(-95, -50, -76, 20), 0.025, 'grass');
    pPlate(P, 'site', 'G', rectPts(-95, -60, 95, -50), 0.025, 'grass');
    pPlate(P, 'site', 'G', rectPts(-95, 48, 95, 60), 0.02, 'road');
    pPlate(P, 'site', 'G', rectPts(-74, 20, 74, 48), 0.02, 'asphalt');
    pPlate(P, 'site', 'G', rectPts(74, 12, 93, 46), 0.025, 'paver');
    pLine(P, 'site', 'G', rectPts(SITE[0], SITE[1], SITE[2], SITE[3]), true, 0.09, 0xd4a640, true);
    for (var x = -92; x < 90; x += 8) P.push({ t: 'line', layer: 'site', fl: 'G', pts: [[x, 54], [x + 4, 54]], closed: false, y: 0.06, col: 0xe8df9a });
    for (var pi = 0; pi < 12; pi++) {
      var pz = 12.6 + pi * 2.8;
      pPlate(P, 'site', 'G', rectPts(76.0, pz, 78.6, pz + 5.2), 0.035, 'parkSlot');
      pPlate(P, 'site', 'G', rectPts(88.0, pz, 90.6, pz + 5.2), 0.035, 'parkSlot');
    }
    /* 램프 — 서측 외벽 옆 2F 직선 램프(폭 9m · 94m · 약 10.6%) + 2F 착지대 12m (2027-01-02 정밀 표현) */
    (function () {
      var RX0 = -69.35, RX1 = -60.35, RZ0 = -34, RZ1 = 60, xc = (RX0 + RX1) / 2;
      function yAt(z) { var t = (z - RZ0) / (RZ1 - RZ0); return H1 + (0 - H1) * t; }
      P.push({ t: 'rampFlight', layer: 'dock', fl: '1F', x0: RX0, x1: RX1, z0: RZ0, z1: RZ1, ya: H1, yb: 0, kind: 'ground', baseY: 0, parapet: 1.1 });
      pBox(P, 'dock', '1F', RX0, RZ0 - 12, RX1, RZ0, H1 - 0.38, 0.42, 'rampDeck', 0xb9c2cd);    /* 2F 착지대 12m */
      pBox(P, 'dock', '1F', -60.4, -36, -56.5, -24, H1 - 0.06, 0.18, 'rampDeck', 0xc4ccd6);       /* 2F 진입 */
      pBox(P, 'dock', '1F', RX0, RZ0 - 12, RX0 + 0.35, RZ0, H1, 1.1, 'parapet', 0xd2d8df);
      pBox(P, 'dock', '1F', RX0, RZ0 - 12, RX1, RZ0 - 11.65, H1, 1.1, 'parapet', 0xd2d8df);
      P.push({ t: 'rampMark', layer: 'dock', fl: '1F', pts: [{ x: RX0 + 0.4, z: RZ0, y: H1 }, { x: RX0 + 0.4, z: RZ1, y: 0 }], w: 0.16, col: 0xf3f6fa });
      P.push({ t: 'rampMark', layer: 'dock', fl: '1F', pts: [{ x: RX1 - 0.4, z: RZ0, y: H1 }, { x: RX1 - 0.4, z: RZ1, y: 0 }], w: 0.16, col: 0xf3f6fa });
      P.push({ t: 'rampMark', layer: 'dock', fl: '1F', pts: [{ x: xc, z: RZ0, y: H1 }, { x: xc, z: RZ1, y: 0 }], w: 0.14, col: 0xf2c84b, dashed: true, dash: [3, 3] });
      for (var zz = RZ0 + 6; zz < RZ1 - 4; zz += 13) {
        P.push({ t: 'rampArrow', layer: 'dock', fl: '1F', x: xc + 2.2, z: zz, y: yAt(zz), dx: 0, dz: -1, len: 4.2, w: 1.7, col: 0xffffff });
        P.push({ t: 'rampArrow', layer: 'dock', fl: '1F', x: xc - 2.2, z: zz, y: yAt(zz), dx: 0, dz: 1, len: 4.2, w: 1.7, col: 0xffc94a });
      }
      pLabel(P, '1F', -64.8, 14, 6.6, '차량 램프 94m · 경사 ' + fmt1(H1 / 94 * 100) + '%(1:' + Math.round(94 / H1) + ') · 폭 9.0m', 'yard');
      pLabel(P, '1F', -64.8, RZ0 - 6, H1 + 2.4, '2F 착지대 12m · 착지 연결', 'dock');
    })();
    /* 건물 벽 */
    P.push({ t: 'wall', layer: 'shell', fl: '1F', pts: rectPts(BLD[0], BLD[1], BLD[2], BLD[3]), closed: true, y0: 0, h: H1, th: 0.45, cat: 'wall' });
    P.push({ t: 'wall', layer: 'shell', fl: '2F', pts: rectPts(BLD[0], BLD[1], BLD[2], BLD[3]), closed: true, y0: H1, h: H2, th: 0.45, cat: 'wall' });
    P.push({ t: 'wall', layer: 'shell', fl: '1F', pts: [[16, -34], [16, 18]], closed: false, y0: 0, h: H1, th: 0.35, cat: 'partition' });
    P.push({ t: 'wall', layer: 'shell', fl: '2F', pts: [[16, -34], [16, 18]], closed: false, y0: H1, h: H2, th: 0.35, cat: 'partition' });
    P.push({ t: 'wall', layer: 'shell', fl: '1F', pts: rectPts(-58, -8, -36, 18), closed: true, y0: 0, h: 3.6, th: 0.25, cat: 'partition' });
    P.push({ t: 'wall', layer: 'shell', fl: '2F', pts: rectPts(-58, -8, -36, 18), closed: true, y0: H1, h: 3.6, th: 0.25, cat: 'partition' });
    /* 지붕 */
    pBox(P, 'shell', '2F', -60.5, -36.5, 60.5, 20.5, H1 + H2, 0.5, 'roof', 0x8c97a4);
    pBox(P, 'shell', '2F', -59.5, -35.5, -40.5, -10.5, H1 + H2 + 0.5, 2.0, 'roofUnit', 0xa8b3be); /* 옥상 기계실(AHU) */

    /* 기둥 · 랙 · 사무동 · 구역 (1F/2F 공통 루프) */
    for (var fi = 0; fi < floors.length; fi++) {
      var ff = floors[fi], FID = ff.id, Y = ff.y, H = ff.h;
      pPlate(P, 'structure', FID, rectPts(DRY[0], DRY[1], DRY[2], DRY[3]), Y + 0.04, 'dry');
      pPlate(P, 'structure', FID, rectPts(COLD[0], COLD[1], COLD[2], COLD[3]), Y + 0.04, 'cold');
      pPlate(P, 'structure', FID, rectPts(OFFICE[0], OFFICE[1], OFFICE[2], OFFICE[3]), Y + 0.06, 'office');
      for (var cxi = 0; cxi < COLS_X.length; cxi++) for (var czi = 0; czi < COLS_Z.length; czi++) {
        pBox(P, 'structure', FID, COLS_X[cxi] - 0.325, COLS_Z[czi] - 0.325, COLS_X[cxi] + 0.325, COLS_Z[czi] + 0.325, Y, H, 'column', 0xd3dae3);
      }
      var rhDry = Math.min(0.8 * H, 8.2), rhCold = Math.min(0.72 * H, 6.8);
      for (var ri = 0; ri < RACKS_DRY.length; ri++) pBox(P, 'structure', FID, RACKS_DRY[ri][0], RACKS_DRY[ri][1], RACKS_DRY[ri][2], RACKS_DRY[ri][3], Y, rhDry, 'rackDry', 0xe08a2e);
      for (var ci = 0; ci < RACKS_COLD.length; ci++) pBox(P, 'structure', FID, RACKS_COLD[ci][0], RACKS_COLD[ci][1], RACKS_COLD[ci][2], RACKS_COLD[ci][3], Y, rhCold, 'rackCold', 0x2f8fd6);
      pBox(P, 'structure', FID, OFFICE[0] + 0.3, OFFICE[1] + 0.3, OFFICE[2] - 0.3, OFFICE[3] - 0.3, Y, 3.6, 'office', 0x86b6dc);
      pBox(P, 'structure', FID, -58, -36, -52, -30, Y, 2.6, 'stairCore', 0x9aa6b4); /* 계단 코어 */
    }

    /* 도크 8베이 · 캐노피 · 트럭 */
    for (var di = 0; di < DOCKS_X.length; di++) {
      var dx = DOCKS_X[di];
      pBox(P, 'dock', '1F', dx - 2.0, 20.0, dx + 2.0, 22.4, 0, 1.2, 'dockBay', 0x4a5568);
      pBox(P, 'dock', '1F', dx - 1.25, 20.3, dx + 1.25, 21.3, 1.2, 0.14, 'leveler', 0xb8c2cc);
    }
    pBox(P, 'dock', '1F', -55, 20.0, 55, 25.2, 5.6, 0.4, 'canopy', 0x5a7ba0);
    [0, 1, 2].forEach(function (ti) {
      var tx = [-35, 7, 49][ti];
      pBox(P, 'dock', '1F', tx - 1.25, 22.6, tx + 1.25, 35.6, 0.95, 3.3, 'truckTrailer', 0xf1f4f7);
      pBox(P, 'dock', '1F', tx - 1.2, 36.0, tx + 1.2, 38.6, 0.65, 2.9, 'truckCab', 0x2f6fed);
    });
    /* 가로등 · 조경수 */
    [[-70, 44], [-35, 44], [0, 44], [35, 44], [70, 44], [85, 47]].forEach(function (lp) {
      P.push({ t: 'lamp', layer: 'site', fl: 'G', x: lp[0], z: lp[1], h: 12 });
    });
    [[-86, 14], [-86, 6], [-86, -2], [-86, -10], [-86, -18], [-86, -26], [-86, -34], [-86, -42],
     [-70, -55], [-42, -55], [-14, -55], [14, -55], [42, -55], [70, -55]].forEach(function (tp) {
      P.push({ t: 'tree', layer: 'site', fl: 'G', x: tp[0], z: tp[1], r: 2.3, h: 6.2 });
    });
    /* 라벨 */
    pLabel(P, '1F', -14, -14, 1.8, '상온 구역 (DRY)', 'zone');
    pLabel(P, '1F', 36, -16, 1.8, '저온 구역 (COLD)', 'cold');
    pLabel(P, '1F', -47, 6, 4.2, '사무동', 'office');
    pLabel(P, '1F', 0, 26.2, 7.2, '도크 8베이 · 접안', 'dock');
    pLabel(P, '1F', -22, 37, 0.5, '트럭 야드 · 회차장 (24m)', 'yard');
    pLabel(P, '2F', -14, -14, H1 + 1.8, '2F 상온 랙', 'zone');
    pLabel(P, '2F', 36, -16, H1 + 1.8, '2F 저온 랙', 'cold');

    /* 원본 도면(plan) 레이어 — 1F 프리미티브에서 합성한 도면선 */
    var segs = synthPlanLines(P.filter(function (pp) { return pp.fl === '1F' || pp.fl === 'G'; }));
    if (segs.length) P.push({ t: 'lines', layer: 'plan', fl: 'G', segs: segs, y: 0.065, col: 0x7fb2e0 });

    var totalH = H1 + H2 + 0.5;
    return {
      id: 'standard', name: '표준 물류센터 샘플 (2층)', sourceType: 'sample',
      truth: '가정(내장 표준 샘플)', truthCls: 'truth-assume',
      note: '연습용 표준 물류센터 모델입니다. 실제 물건의 도면·치수가 아닙니다.',
      unitNote: '내장 샘플 · 미터(m) 기준', scaleNote: '1F ' + fmt1(H1) + 'm · 2F ' + fmt1(H2) + 'm (입력값)',
      extent: { x0: SITE[0], z0: SITE[1], x1: SITE[2], z1: SITE[3], w: SITE[2] - SITE[0], d: SITE[3] - SITE[1] },
      floors: floors, prims: P,
      stats: { footprint: 6720, gfa: 6720 * 2, totalH: totalH, entities: P.length, lines: segs.length }
    };
  }

  /* ---- (B) 김포 고촌 KMTC물류센터 스케일 기반 간이 프리셋 (실제 CAD 아님) ---- */
  function buildKmtcModel() {
    var H1 = 9.6, HU = 5.6;
    var floors = [];
    floors.push({ id: '1F', label: '지상 1층', use: '상온 · 접안 도크', y: 0, h: H1, ceiling: 9.0 });
    for (var n = 2; n <= 6; n++) floors.push({ id: n + 'F', label: '지상 ' + n + '층', use: '상온 랙', y: H1 + HU * (n - 2), h: HU, ceiling: Math.round((HU - 1.0) * 10) / 10 });
    var topY = H1 + HU * 5;
    var P = [];
    var SX = 35.2, SZ = 35.24;
    var B1X0 = -26.6, B1X1 = 26.6, B1Z0 = -32, B1Z1 = 21.2;
    var BUX0 = -26.6, BUX1 = 26.6, BUZ0 = -32, BUZ1 = 10;

    /* 외부: 사이트 · 도로 · 야드 · 주차 32 · 조경 */
    pPlate(P, 'site', 'G', rectPts(-SX, 30, SX, SZ), 0.02, 'road');
    pPlate(P, 'site', 'G', rectPts(-27.5, 23.6, 27.5, 30), 0.02, 'asphalt');
    pPlate(P, 'site', 'G', rectPts(-SX, -SZ, -SX + 6, 28), 0.025, 'grass');
    pPlate(P, 'site', 'G', rectPts(27.6, -29.5, 34.6, 20), 0.025, 'paver');
    pPlate(P, 'site', 'G', rectPts(-34.6, -29.5, -27.6, 20), 0.025, 'paver');
    pLine(P, 'site', 'G', rectPts(-SX, -SZ, SX, SZ), true, 0.09, 0xd4a640, true);
    for (var s = 0; s < 16; s++) {
      var pz = -29.0 + s * 3.05;
      pPlate(P, 'site', 'G', rectPts(28.2, pz, 30.7, pz + 5.2), 0.04, 'parkSlot');
      pPlate(P, 'site', 'G', rectPts(-33.8, pz, -31.3, pz + 5.2), 0.04, 'parkSlot');
      pPlate(P, 'site', 'G', rectPts(31.6, pz, 34.1, pz + 5.2), 0.04, 'parkSlot');
    }
    for (var xr = -32; xr < 32; xr += 8) P.push({ t: 'line', layer: 'site', fl: 'G', pts: [[xr, 32.6], [xr + 4, 32.6]], closed: false, y: 0.06, col: 0xe8df9a });

    /* 1F 벽 · 상부 2~6F 벽 */
    P.push({ t: 'wall', layer: 'shell', fl: '1F', pts: rectPts(B1X0, B1Z0, B1X1, B1Z1), closed: true, y0: 0, h: H1, th: 0.45, cat: 'wall' });
    for (var f = 1; f < floors.length; f++) {
      P.push({ t: 'wall', layer: 'shell', fl: floors[f].id, pts: rectPts(BUX0, BUZ0, BUX1, BUZ1), closed: true, y0: floors[f].y, h: HU, th: 0.45, cat: 'wall' });
    }
    /* 지붕 */
    pBox(P, 'shell', '6F', BUX0 - 0.4, BUZ0 - 0.4, BUX1 + 0.4, BUZ1 + 0.4, topY, 0.5, 'roof', 0x7c8794);
    /* 1층 남측 돌출부(상부 층보다 넓은 1F) 지붕 — 상부 층은 z≤10, 1F는 z≤21.2 */
    pBox(P, 'shell', '1F', B1X0 - 0.3, BUZ1, B1X1 + 0.3, B1Z1 + 0.3, H1 - 0.1, 0.5, 'roofUnit', 0x7c8794);

    /* 층별 내부: 상온 구역 · 랙 · 기둥 · 사무동(2층) */
    for (var fi = 0; fi < floors.length; fi++) {
      var ff = floors[fi], FID = ff.id, Y = ff.y, HH = ff.h;
      var zx0 = B1X0 + 0.6, zx1 = B1X1 - 0.6, zz0 = B1Z0 + 0.6, zz1 = (fi === 0 ? B1Z1 : BUZ1) - 0.6;
      pPlate(P, 'structure', FID, rectPts(zx0, zz0, zx1, zz1), Y + 0.04, 'dry');
      var rz = fi === 0 ? [-28, -23, -18, -13, -8] : [-28, -23, -18, -13];
      var rh = fi === 0 ? 6.6 : 4.0;
      for (var ri = 0; ri < rz.length; ri++) pBox(P, 'structure', FID, -24, rz[ri] - 0.6, 10, rz[ri] + 0.6, Y, rh, 'rackDry', 0xe08a2e);
      var cz = fi === 0 ? [-30, -18, -6, 6, 18] : [-30, -18, -6, 6];
      for (var gx = -24; gx <= 24; gx += 12) for (var gi = 0; gi < cz.length; gi++) {
        pBox(P, 'structure', FID, gx - 0.3, cz[gi] - 0.3, gx + 0.3, cz[gi] + 0.3, Y, HH, 'column', 0xd3dae3);
      }
      if (fi === 0) {
        pPlate(P, 'structure', FID, rectPts(-26, 2, -14, 20), Y + 0.06, 'office');
        pBox(P, 'structure', FID, -25.6, 2.4, -14.4, 19.6, Y, 3.6, 'office', 0x86b6dc);
      } else if (fi === 1) {
        pPlate(P, 'structure', FID, rectPts(-26, 2, -14, 9.4), Y + 0.06, 'office');
        pBox(P, 'structure', FID, -25.6, 2.4, -14.4, 9.0, Y, 3.4, 'office', 0x86b6dc);
      }
      /* 코어(화물엘리베이터·계단) — 전 층 관통 */
      if (fi === 0) pBox(P, 'structure', '1F', -4, -31.4, 8, -22, 0, topY, 'core', 0x8d99a8);
    }

    /* 도크 2베이 · 캐노피 · 트럭 1 */
    [-5.5, 5.5].forEach(function (dx) {
      pBox(P, 'dock', '1F', dx - 2.1, B1Z1, dx + 2.1, B1Z1 + 2.4, 0, 1.2, 'dockBay', 0x4a5568);
      pBox(P, 'dock', '1F', dx - 1.3, B1Z1 + 0.3, dx + 1.3, B1Z1 + 1.3, 1.2, 0.14, 'leveler', 0xb8c2cc);
    });
    pBox(P, 'dock', '1F', -11.5, B1Z1, 11.5, B1Z1 + 3.8, 5.4, 0.4, 'canopy', 0x5a7ba0);
    pBox(P, 'dock', '1F', -6.75, B1Z1 + 2.6, -4.25, B1Z1 + 14.6, 0.95, 3.2, 'truckTrailer', 0xf1f4f7);
    pBox(P, 'dock', '1F', -6.7, B1Z1 + 15.0, -4.3, B1Z1 + 17.4, 0.65, 2.8, 'truckCab', 0x2f6fed);
    /* 가로등 */
    [[-24, 27], [0, 27], [24, 27], [31, 24]].forEach(function (lp) { P.push({ t: 'lamp', layer: 'site', fl: 'G', x: lp[0], z: lp[1], h: 9 }); });
    /* 라벨 */
    pLabel(P, '1F', -6, 27.5, 6.8, '접안 도크 2베이', 'dock');
    pLabel(P, '1F', 0, 30.2, 0.5, '트럭 야드', 'yard');
    pLabel(P, '1F', 31, -8, 1.2, '주차 32대(옥외)', 'yard');
    pLabel(P, '1F', -8, -10, 1.8, '1F 상온 랙', 'zone');
    pLabel(P, '2F', -8, -10, floors[1].y + 1.8, '2F~6F 상온 랙', 'zone');

    var segs = synthPlanLines(P.filter(function (pp) { return pp.fl === '1F' || pp.fl === 'G'; }));
    if (segs.length) P.push({ t: 'lines', layer: 'plan', fl: 'G', segs: segs, y: 0.065, col: 0x7fb2e0 });

    return {
      id: 'kmtc', name: '김포 고촌 KMTC물류센터 — 스케일 기반 간이 프리셋', sourceType: 'preset',
      truth: '추정(스케일 프리셋 · 실제 CAD 아님)', truthCls: 'truth-est',
      note: '공개 개요(대지 4,962.1㎡ · 연면적 13,998.35㎡ · 지하1층/지상6층 · 1층 천정 9.6m · 접안 도크 2개소 · 주차 47대[옥외 32])의 수치만 맞춘 간이 프리셋입니다. 실제 도면 형상이 아니며 지하 1층은 표시에서 뺐습니다.',
      unitNote: '스케일 프리셋 · 미터(m) 기준 (실제 CAD 아님)', scaleNote: '대지 70.4×70.5m · 건축면적 53.2×53.2m · 연면적 ≈14,000㎡',
      extent: { x0: -SX, z0: -SZ, x1: SX, z1: SZ, w: SX * 2, d: SZ * 2 },
      floors: floors, prims: P,
      stats: { footprint: 2830.2, gfa: Math.round((2830.2 + 5 * 2234.4) * 10) / 10, totalH: topY + 0.5, entities: P.length, lines: segs.length }
    };
  }

  /* ---- (C) 평면도 이미지 모델 ---- */
  function defaultOutline(im) {
    var inset = clamp(im.inset, 0, 0.45);
    var x0 = -im.w / 2 + im.w * inset, x1 = im.w / 2 - im.w * inset;
    var z0 = -im.d / 2 + im.d * inset, z1 = im.d / 2 - im.d * inset;
    return rectPts(x0, z0, x1, z1);
  }

  function buildImageModel(im, opts) {
    opts = opts || {};
    var h = im.height > 0 ? clamp(im.height, 4, 20) : 10;
    var floors = [{ id: '1F', label: '지상 1층', use: '이미지 평면도', y: 0, h: h, ceiling: Math.round((h - 1.3) * 10) / 10 }];
    var P = [];
    var outline = (im.outline && im.outline.length >= 3) ? im.outline : defaultOutline(im);
    var ob = polyBBox(outline);
    P.push({ t: 'wall', layer: 'shell', fl: '1F', pts: outline, closed: true, y0: 0, h: h, th: 0.4, cat: 'wall' });
    pPlate(P, 'structure', '1F', outline, 0.035, 'slab');
    pBox(P, 'shell', '1F', ob.x0 - 0.3, ob.z0 - 0.3, ob.x1 + 0.3, ob.z1 + 0.3, h, 0.45, 'roof', 0x8c97a4);
    (im.yard || []).forEach(function (poly) { if (poly.length >= 3) pPlate(P, 'site', 'G', poly, 0.025, 'asphalt'); });
    (im.cold || []).forEach(function (poly) { if (poly.length >= 3) pPlate(P, 'structure', '1F', poly, 0.06, 'cold'); });
    (im.dry || []).forEach(function (poly) { if (poly.length >= 3) pPlate(P, 'structure', '1F', poly, 0.055, 'dry'); });
    (im.docks || []).forEach(function (poly) {
      if (poly.length < 3) return;
      var b = polyBBox(poly);
      pBox(P, 'dock', '1F', b.x0, b.z0, b.x1, b.z1, 0, 1.2, 'dockBay', 0x4a5568);
      pBox(P, 'dock', '1F', b.cx - b.w * 0.28, b.cz - b.d * 0.15, b.cx + b.w * 0.28, b.cz + b.d * 0.15, 1.2, 0.14, 'leveler', 0xb8c2cc);
    });
    if ((im.docks || []).length) {
      var db = primsBBox(im.docks.map(function (poly) { var b = polyBBox(poly); return { t: 'box', x: b.cx, z: b.cz, w: b.w, d: b.d }; }));
      var out = 3.6, cY = Math.min(6.0, h * 0.6);
      var dz = db.cz - ob.cz, dx = db.cx - ob.cx;
      if (Math.abs(dz) >= Math.abs(dx)) pBox(P, 'dock', '1F', db.x0 - 1.5, dz > 0 ? db.z1 : db.z0 - out, db.x1 + 1.5, dz > 0 ? db.z1 + out : db.z0, cY, 0.4, 'canopy', 0x5a7ba0);
      else pBox(P, 'dock', '1F', dx > 0 ? db.x1 : db.x0 - out, db.z0 - 1.5, dx > 0 ? db.x1 + out : db.x0, db.z1 + 1.5, cY, 0.4, 'canopy', 0x5a7ba0);
    }
    pLabel(P, '1F', ob.cx, ob.cz, 1.6, '외곽(추정) · ' + fmt1(ob.w) + '×' + fmt1(ob.d) + 'm', 'zone');

    var segs = synthPlanLines([{ t: 'wall', layer: 'shell', fl: '1F', pts: outline, closed: true, y0: 0 }]);
    (im.yard || []).concat(im.cold || [], im.dry || [], im.docks || []).forEach(function (poly) {
      for (var i = 0; i < poly.length; i++) { var a = poly[i], b = poly[(i + 1) % poly.length]; segs.push([a[0], a[1], b[0], b[1]]); }
    });

    var pxPerM = (im.pxW && im.w) ? im.pxW / im.w : 0;
    var fpArea = Math.abs(polyArea(outline));
    return {
      id: 'image', name: im.name || '평면도 이미지', sourceType: 'image',
      truth: '추정(평면도 이미지 · 스케일 보정)', truthCls: 'truth-est',
      note: '평면도 이미지를 바닥에 깔고, 지정한 외곽·구역을 입력 층고로 압출한 가정 모델입니다. 치수는 이미지 스케일 보정값(가로×세로 m) 기준입니다.',
      unitNote: '이미지 ' + (im.pxW || '?') + '×' + (im.pxH || '?') + 'px · ' + (pxPerM ? '1px ≈ ' + fmt2(1 / pxPerM) + ' m' : '스케일 미보정'),
      scaleNote: '가로 ' + fmt1(im.w) + 'm × 세로 ' + fmt1(im.d) + 'm (수동 보정)',
      extent: { x0: -im.w / 2, z0: -im.d / 2, x1: im.w / 2, z1: im.d / 2, w: im.w, d: im.d },
      floors: floors, prims: P,
      image: { el: im.el || null, dataUrl: im.dataUrl || null, w: im.w, d: im.d },
      stats: { footprint: fpArea, gfa: fpArea, totalH: h + 0.45, entities: P.length, lines: segs.length }
    };
  }

  /* ---- (D) 물건 · 개략 설계 스펙 기반 추정 매스 모델 (2027-01-01) -----------
     대지·건폐율·용적률·층수·층고·상온/저온 비율·도크·램프·접안장·주차대수를
     입력받아 부지마다 다른 매스를 만듭니다. 실제 도면 형상이 아닌 추정 매스이며,
     값이 없는 항목은 가정한 뒤 배지·정보 패널에 가정으로 적습니다. */
  /* 지형 격자 — DEM 표고(또는 수동 경사) 격자(p.hs, n×n, z행 우선)를 높이장으로.
     pad(평탄화한 부지 패드) 안은 0, 밖은 격자 보간 높이. */
  function terrHeightAt(p, x, z) {
    if (x >= p.pad.x0 - 1e-6 && x <= p.pad.x1 + 1e-6 && z >= p.pad.z0 - 1e-6 && z <= p.pad.z1 + 1e-6) return 0;
    var n = p.n, fx = (x - p.gx0) / p.gs, fz = (z - p.gz0) / p.gs;
    fx = clamp(fx, 0, n - 1); fz = clamp(fz, 0, n - 1);
    var i0 = Math.floor(fx), j0 = Math.floor(fz);
    if (i0 >= n - 1) i0 = n - 2; if (j0 >= n - 1) j0 = n - 2;
    var tx = fx - i0, tz = fz - j0;
    var h00 = p.hs[j0 * n + i0], h10 = p.hs[j0 * n + i0 + 1], h01 = p.hs[(j0 + 1) * n + i0], h11 = p.hs[(j0 + 1) * n + i0 + 1];
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  }
  function inPad(p, x, z) { return x >= p.pad.x0 && x <= p.pad.x1 && z >= p.pad.z0 && z <= p.pad.z1; }
  function terrColor(h, dhMax) {
    var t = clamp(Math.abs(h) / Math.max(0.5, dhMax || 1), 0, 1);
    var A = 0x9aa87f, B = h > 0 ? 0xc08a5a : 0x5f8cbb;   /* 절토=갈색 · 성토=청회색 */
    var r = Math.round(((A >> 16) & 255) * (1 - t) + ((B >> 16) & 255) * t);
    var g = Math.round(((A >> 8) & 255) * (1 - t) + ((B >> 8) & 255) * t);
    var bl = Math.round((A & 255) * (1 - t) + (B & 255) * t);
    return (r << 16) | (g << 8) | bl;
  }
  function addTerrainToGB(gb, p) {
    /* 3D 지형 메시 — 격자 정점 높이(PlaneGeometry 정점 Y 변형과 같은 방식) */
    var NG = 44, E = p.E, i, j;
    var xs = [], zs = [];
    for (i = 0; i <= NG; i++) { xs.push(-E + 2 * E * i / NG); zs.push(-E + 2 * E * i / NG); }
    for (i = 0; i < NG; i++) {
      for (j = 0; j < NG; j++) {
        var xa = xs[i], xb = xs[i + 1], za = zs[j], zb = zs[j + 1];
        var ha = terrHeightAt(p, xa, za), hb = terrHeightAt(p, xb, za), hc = terrHeightAt(p, xb, zb), hd = terrHeightAt(p, xa, zb);
        var hAvg = (ha + hb + hc + hd) / 4;
        var cxm = (xa + xb) / 2, czm = (za + zb) / 2;
        if (p.hole && cxm > p.hole.x0 && cxm < p.hole.x1 && czm > p.hole.z0 && czm < p.hole.z1) continue;   /* 지하 램프 트렌치 개구부 */
        var col = inPad(p, cxm, czm) ? 0x9db38a : terrColor(hAvg, p.dhMax);
        gb.quad([xa, ha, za], [xb, hb, za], [xb, hc, zb], [xa, hd, zb], col);
      }
    }
    /* 옹벽(패드 경계 단차) — 가장자리를 14등분해 단차 높이만큼 벽체 */
    var wallSeg = function (xa, za, xb, zb) {
      var h = terrHeightAt(p, (xa + xb) / 2 + ((xb - xa) === 0 ? (p.pad.x0 === xa ? -0.01 : 0.01) : 0), (za + zb) / 2 + ((zb - za) === 0 ? (p.pad.z0 === za ? -0.01 : 0.01) : 0));
      if (Math.abs(h) < 0.2) return;
      var y0 = Math.min(0, h), hh = Math.abs(h) + 0.02;
      var len = Math.sqrt((xb - xa) * (xb - xa) + (zb - za) * (zb - za));
      var cx = (xa + xb) / 2, cz = (za + zb) / 2;
      var w = Math.abs(xb - xa) > Math.abs(zb - za) ? len : 0.5;
      var d = Math.abs(xb - xa) > Math.abs(zb - za) ? 0.5 : len;
      gb.box(cx, y0 + hh / 2, cz, w, hh, d, 0xa9adb2);
    };
    var NW = 14;
    for (var k = 0; k < NW; k++) {
      var t0 = k / NW, t1 = (k + 1) / NW;
      wallSeg(p.pad.x0 + (p.pad.x1 - p.pad.x0) * t0, p.pad.z0, p.pad.x0 + (p.pad.x1 - p.pad.x0) * t1, p.pad.z0);
      wallSeg(p.pad.x0 + (p.pad.x1 - p.pad.x0) * t0, p.pad.z1, p.pad.x0 + (p.pad.x1 - p.pad.x0) * t1, p.pad.z1);
      wallSeg(p.pad.x0, p.pad.z0 + (p.pad.z1 - p.pad.z0) * t0, p.pad.x0, p.pad.z0 + (p.pad.z1 - p.pad.z0) * t1);
      wallSeg(p.pad.x1, p.pad.z0 + (p.pad.z1 - p.pad.z0) * t0, p.pad.x1, p.pad.z0 + (p.pad.z1 - p.pad.z0) * t1);
    }
  }
  /* 등고선 — 격자 셀에 marching squares. 반환: [{a:[x,y,z], b:[x,y,z]}] */
  function terrContours(p) {
    var out = [];
    if (!(p.contourStep > 0) || !p.hs || !(p.n >= 2)) return out;
    var n = p.n, hs = p.hs, mn = Infinity, mx = -Infinity, i;
    for (i = 0; i < hs.length; i++) { if (hs[i] < mn) mn = hs[i]; if (hs[i] > mx) mx = hs[i]; }
    if (!(mx > mn)) return out;
    var step = p.gs;
    var lv0 = Math.ceil(mn / p.contourStep) * p.contourStep;
    for (var lv = lv0; lv < mx; lv += p.contourStep) {
      for (var r = 0; r < n - 1; r++) {
        for (var c = 0; c < n - 1; c++) {
          var x0 = p.gx0 + c * step, z0 = p.gz0 + r * step, x1 = x0 + step, z1 = z0 + step;
          if (inPad(p, (x0 + x1) / 2, (z0 + z1) / 2)) continue;
          var a = hs[r * n + c], b = hs[r * n + c + 1], d = hs[(r + 1) * n + c + 1], e = hs[(r + 1) * n + c];
          if (lv < Math.min(a, b, d, e) || lv > Math.max(a, b, d, e)) continue;
          var pts = [];
          var edge = function (xa, za, va, xb, zb, vb) {
            if ((va < lv) !== (vb < lv)) { var tt = (lv - va) / (vb - va); pts.push([xa + (xb - xa) * tt, za + (zb - za) * tt]); }
          };
          edge(x0, z0, a, x1, z0, b);
          edge(x1, z0, b, x1, z1, d);
          edge(x1, z1, d, x0, z1, e);
          edge(x0, z1, e, x0, z0, a);
          var yy = lv + 0.14;
          if (pts.length === 2) out.push({ a: [pts[0][0], yy, pts[0][1]], b: [pts[1][0], yy, pts[1][1]], c: 0x2b1d0e });
          else if (pts.length === 4) {
            out.push({ a: [pts[0][0], yy, pts[0][1]], b: [pts[1][0], yy, pts[1][1]], c: 0x2b1d0e });
            out.push({ a: [pts[2][0], yy, pts[2][1]], b: [pts[3][0], yy, pts[3][1]], c: 0x2b1d0e });
          }
        }
      }
    }
    return out;
  }
  function contourStepFor(dh) {
    if (!(dh > 0)) return 0;
    if (dh < 4) return 1;
    if (dh < 12) return 2;
    return 5;
  }

  /* ── 차량 램프 자동 설계 (2027-01-01, 지형 표고 반영) ─────────────────
     스펙(신축) 매스의 차량 램프를 경사·폭·접합·지형 표고 기준으로 배치한다.
     · 경사: 스펙 rampSlope 또는 10%(1:10). 길이를 줄여 경사를 키우지 않는다.
     · 폭: 스펙 rampWidth 우선, 없으면 9.0m(편도 7.5m+여유 1.5m), 2단 지그재그는 2차선 19.0m.
     · 상단은 착지대(12m)로 각 층 바닥에 접합, 램프는 접안장·도크 남측 경계(bz1) 이북에만 둔다.
     · 지형 표고(DEM): 외부 램프는 진입부(남측) 실제 지면 표고(entryWest/entryEast, 1F 바닥 0m 기준)에서
       2F 바닥까지의 실제 높이차로 상승고·수평거리를 계산한다. 미확인(groundKnown=false)이면 0m 평지 가정 + 표기.
     · 지하: 지하층 전체 심도(층당 3.6m)를 외부 트렌치 직선으로 내려가며 같은 경사 기준. 진입부 표고 반영.
     · 순서: 외부 직선 → 외부 지그재그(2단) → 내부 직선 → 내부 지그재그(램프코어) → 배치 불가 표시.
     좌표계는 buildSpecModel·nbl_mass 도식과 동일(정방형 대지 S · 정방형 건물 B · z+ 남쪽 · 북측 여유 0.28·남측 0.72).
     ※ nbl_mass.js 에 같은 함수본이 복사되어 있습니다(두 파일 모두 독립 IIFE). 수정 시 함께 고칠 것. */
  function planRampLayout(g) {
    g = g || {};
    function n1(v) { return isFinite(v) ? String(Math.round(v * 10) / 10) : '-'; }
    function sgn1(v) { return (v > 0 ? '+' : '') + n1(v); }
    var S = +g.S || 0, B = +g.B || 0, fh = +g.fh || 10;
    var floorsAbove = Math.max(1, Math.round(+g.floorsAbove || 1));
    var floorsBelow = Math.max(0, Math.round(+g.floorsBelow || 0));
    var slopePct = (+g.slopePct > 0) ? Math.max(5, Math.min(20, +g.slopePct)) : 10;
    var apronD = (g.apronD == null || !isFinite(+g.apronD)) ? 32 : Math.max(0, +g.apronD);
    var margin = Math.max(2, S * 0.03);
    var free = Math.max(0, S - 2 * margin - B);
    var im0 = -S / 2 + margin, im1 = S / 2 - margin;
    var bx0 = -B / 2, bx1 = B / 2;
    var bz0 = im0 + free * 0.28, bz1 = bz0 + B;
    var gw = bx0 - im0, ge = im1 - bx1, gn = bz0 - im0;
    var yardD = im1 - bz1;
    var roadDepth = Math.min(8, Math.max(0, yardD * 0.28));
    var yardAvail = Math.max(0, yardD - (roadDepth >= 4 ? roadDepth + 1 : 1));
    var apDUse = Math.max(0, Math.min(apronD, yardAvail));
    var widthWarnings = [];

    /* 지형 표고 (1F 바닥 = 0m 기준, m) */
    var gKnown = !!g.groundKnown;
    var eWraw = (gKnown && isFinite(+g.entryWest)) ? +g.entryWest : 0;
    var eEraw = (gKnown && isFinite(+g.entryEast)) ? +g.entryEast : 0;
    var gMin = (gKnown && isFinite(+g.groundMin)) ? +g.groundMin : 0;
    function entryOf(side) {
      var v = (side === 'west') ? eWraw : eEraw;
      return Math.max(-15, Math.min(v, fh - 2));
    }
    function groundNote(ent) {
      if (!gKnown) return '표고 미확인·평지 가정';
      return '지형 표고 반영(진입부 ' + sgn1(ent) + 'm)';
    }

    var specW = (+g.specWidth > 0) ? +g.specWidth : 0;
    var width = specW > 0 ? specW : 9.0;
    if (specW > 0 && specW < 8.95) widthWarnings.push('스펙 램프 폭 ' + n1(specW) + 'm — 기준 9.0m(편도 7.5m+여유 1.5m) 미달');
    var levels = Math.max(0, floorsAbove - 1);
    var neededAbove = levels > 0;
    var specLen = (+g.specLen > 0) ? Math.round(+g.specLen) : 0;

    /* 상승고 riseAmt(m) → 기준 경사 유지 수평거리·스펙 길이 검증 */
    function calcMeter(riseAmt) {
      var r = Math.max(1, riseAmt);
      var lreq = Math.ceil(r * 100 / slopePct - 1e-6);
      var rl = lreq, used = false, rej = 0;
      if (specLen > 0) {
        var ss = r / specLen * 100;
        if (ss > slopePct + 0.2) rej = ss; else { rl = specLen; used = true; }
      }
      var sl = r / rl * 100;
      var warn = [];
      if (rej > 0) warn.push('스펙 램프 길이 ' + specLen + 'm → 경사 ' + n1(rej) + '%(기준 ' + n1(slopePct) + '% 초과) — 기준 길이 ' + lreq + 'm로 재산정');
      return { rise: r, Lreq: lreq, runLen: rl, halfRun: rl / 2, specUsed: used, specRejected: rej, slopeActual: Math.round(sl * 100) / 100, ratio: Math.round(100 / sl), warn: warn };
    }
    var defMeter = calcMeter(fh);

    var landL = Math.max(12, Math.round(width));
    var divider = 1.0;
    var swW = 2 * width + divider;
    var entryD = Math.min(10, Math.max(4, Math.round(B * 0.12)));
    var zS = bz1 - 0.5;                     /* 남측 경계 — 접안장·도크와 0.5m 이격 */
    function sideFree(side) { return side === 'west' ? gw : ge; }
    function sideName(side) { return side === 'west' ? '서측' : '동측'; }

    /* 🚚 램프 설계 기준(공통) + 마킹·파라펫 생성 헬퍼 — 2027-01-02 정밀 반영 */
    var RSTD = (global.NBL_3DSPEC && NBL_3DSPEC.RAMP_STD) ? NBL_3DSPEC.RAMP_STD : { slopeRecMin: 6, slopeRecMax: 8, slopeMax: 10, landingMin: 12, turningRadius: 15, parapetH: 1.1 };
    function pushRail(p, x0, z0, x1, z1, y, h) { p.rails.push({ x0: x0, z0: z0, x1: x1, z1: z1, y: y, h: (h != null ? h : 1.1) }); }

    /* 직선 flight(–z/+z 방향) 마킹 — 흰 실선 테두리 · 노란 점선 중앙선(2차선) · 흰 화살표(진입 상행) · 노란 화살표(진출 하행)
       entryDown=true(지하 트렌치)이면 진입 방향이 하행이므로 흰 화살표를 하행 방향으로 그립니다. */
    function mkStraightMarks(p, f, entryDown) {
      var w = f.x1 - f.x0, xc = (f.x0 + f.x1) / 2;
      function yAt(z) { var t = (z - f.z0) / (f.z1 - f.z0); if (!isFinite(t)) t = 0; t = clamp(t, 0, 1); return f.ya + (f.yb - f.ya) * t; }
      var upAtZ0 = f.ya > f.yb;
      var zA = entryDown ? (upAtZ0 ? f.z0 : f.z1) : (upAtZ0 ? f.z1 : f.z0);
      var zB = entryDown ? (upAtZ0 ? f.z1 : f.z0) : (upAtZ0 ? f.z0 : f.z1);
      var zLo = Math.min(f.z0, f.z1), zHi = Math.max(f.z0, f.z1);
      /* 테두리 흰 실선 */
      p.marks.push({ pts: [{ x: f.x0 + 0.4, z: zLo, y: yAt(zLo) }, { x: f.x0 + 0.4, z: zHi, y: yAt(zHi) }], w: 0.16, col: 0xf3f6fa });
      p.marks.push({ pts: [{ x: f.x1 - 0.4, z: zLo, y: yAt(zLo) }, { x: f.x1 - 0.4, z: zHi, y: yAt(zHi) }], w: 0.16, col: 0xf3f6fa });
      var dzn = (zB > zA) ? 1 : -1;
      var start = Math.min(zA, zB) + 5, end = Math.max(zA, zB) - 5;
      if (w >= 7.5) {
        p.marks.push({ pts: [{ x: xc, z: zLo, y: yAt(zLo) }, { x: xc, z: zHi, y: yAt(zHi) }], w: 0.14, col: 0xf2c84b, dashed: true, dash: [3, 3] });
        var upLatX = (dzn > 0) ? -1 : 1;        /* 진행 방향 오른쪽(우측통행) */
        var laneOff = Math.min(w * 0.25, 2.4);
        for (var z = start; z <= end; z += 13) {
          var yy = yAt(z);
          p.arrows.push({ x: xc + upLatX * laneOff, z: z, y: yy, dx: 0, dz: dzn, len: 4.2, w: 1.7, col: 0xffffff });
          p.arrows.push({ x: xc - upLatX * laneOff, z: z, y: yy, dx: 0, dz: -dzn, len: 4.2, w: 1.7, col: 0xffc94a });
        }
      } else {
        for (var z2 = start; z2 <= end; z2 += 13) p.arrows.push({ x: xc, z: z2, y: yAt(z2), dx: 0, dz: dzn, len: 4.2, w: 2.0, col: 0xffffff });
      }
    }
    /* 곡선·나선 경로 마킹 — 경로 pts(진행 방향) 기준 테두리·중앙선·진입/진출 화살표 */
    function mkPathMarks(p, pts, w) {
      p.marks.push({ pts: pts, lat: -(w / 2 - 0.4), w: 0.16, col: 0xf3f6fa });
      p.marks.push({ pts: pts, lat: (w / 2 - 0.4), w: 0.16, col: 0xf3f6fa });
      if (w >= 7.5) {
        p.marks.push({ pts: pts, w: 0.14, col: 0xf2c84b, dashed: true, dash: [3, 3] });
        var acc = 0, nextAt = 6, off = Math.min(w * 0.25, 2.4);
        for (var i = 0; i < pts.length - 1; i++) {
          var a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.sqrt(dx * dx + dz * dz);
          if (L < 1e-6) continue;
          var tx = dx / L, tz = dz / L, rx = -tz, rz = tx;
          while (acc + L >= nextAt) {
            var tt = (nextAt - acc) / L;
            var px = a.x + dx * tt, pz = a.z + dz * tt, py = a.y + (b.y - a.y) * tt;
            p.arrows.push({ x: px + rx * off, z: pz + rz * off, y: py, dx: tx, dz: tz, len: 4.2, w: 1.7, col: 0xffffff });
            p.arrows.push({ x: px - rx * off, z: pz - rz * off, y: py, dx: -tx, dz: -tz, len: 4.2, w: 1.7, col: 0xffc94a });
            nextAt += 13;
          }
          acc += L;
        }
      } else {
        var acc2 = 0, next2 = 6;
        for (var j = 0; j < pts.length - 1; j++) {
          var a2 = pts[j], b2 = pts[j + 1], dx2 = b2.x - a2.x, dz2 = b2.z - a2.z, L2 = Math.sqrt(dx2 * dx2 + dz2 * dz2);
          if (L2 < 1e-6) continue;
          while (acc2 + L2 >= next2) {
            var t2 = (next2 - acc2) / L2;
            p.arrows.push({ x: a2.x + dx2 * t2, z: a2.z + dz2 * t2, y: a2.y + (b2.y - a2.y) * t2, dx: dx2 / L2, dz: dz2 / L2, len: 4.2, w: 2.0, col: 0xffffff });
            next2 += 13;
          }
          acc2 += L2;
        }
      }
    }
    /* 랜딩(착지대) 가장자리 파라펫·가드레일 — edges: 'N' 북측(z0) · 'S' 남측(z1) · outer 바깥 측면 */
    function mkLandingRails(p, L, edges, outerSide) {
      if (edges.indexOf('N') >= 0) pushRail(p, L.x0, L.z0 + 0.05, L.x1, L.z0 + 0.4, L.y, 1.1);
      if (edges.indexOf('S') >= 0) pushRail(p, L.x0, L.z1 - 0.4, L.x1, L.z1 - 0.05, L.y, 1.1);
      if (edges.indexOf('outer') >= 0) {
        if (outerSide === 'west') pushRail(p, L.x0 + 0.05, L.z0, L.x0 + 0.4, L.z1, L.y, 1.1);
        else pushRail(p, L.x1 - 0.4, L.z0, L.x1 - 0.05, L.z1, L.y, 1.1);
      }
    }

    function basePlan(type, typeLabel, meter, ent) {
      return {
        neededAbove: true, feasible: true, type: type, typeLabel: typeLabel, side: null,
        slopePct: slopePct, slopeActual: meter.slopeActual, ratio: meter.ratio,
        rise: meter.rise, runLen: meter.runLen, halfRun: meter.halfRun, Lreq: meter.Lreq,
        width: width, swW: swW, landing: landL, levels: levels,
        entryElev: gKnown ? ent : 0, groundKnown: gKnown,
        flights: [], landings: [], entries: [], labels: [], rects: [], marks: [], arrows: [], ribbons: [], rails: [],
        spiral: null, hairpin: null, internalStrip: null,
        warnings: widthWarnings.concat(meter.warn), specLenUsed: meter.specUsed, summary: '', reason: ''
      };
    }

    /* 1) 외부 직선 — 2F까지만. 건물 측면을 따라 남(진입부 지면)→북(상단) 직선, 상단 착지대가 건물 길이 안에서 2F 바닥 진입 */
    function tryExtStraight(side) {
      if (levels !== 1) return null;
      if (sideFree(side) < width + 0.35) return null;
      var ent = entryOf(side), mtr = calcMeter(fh - ent);
      var zHi = zS - mtr.runLen, zLandN = zHi - landL;
      if (zLandN < bz0 + 0.7 - 0.01) return null;
      /* 건물 외벽과 0.35m 이격(벽체와 관통 방지) */
      var x0 = side === 'west' ? bx0 - 0.35 - width : bx1 + 0.35, x1 = x0 + width;
      var p = basePlan('ext-straight', '외부 직선 램프', mtr, ent);
      p.side = side;
      p.flights.push({ x0: x0, x1: x1, z0: zHi, z1: zS, ya: fh, yb: ent, kind: 'ground', baseY: Math.min(ent, gMin), parapet: 1.1 });
      var LND = { x0: x0, x1: x1, z0: zLandN, z1: zHi, y: fh, kind: 'floor' };
      p.landings.push(LND);
      var ex0 = side === 'west' ? bx0 : bx1 - entryD, ex1 = ex0 + entryD;
      p.entries.push({ x0: ex0, x1: ex1, z0: zLandN, z1: zHi, y: fh });
      p.rects.push({ x0: x0, x1: x1, z0: zLandN, z1: zS, kind: 'above', part: 'straight' });
      mkStraightMarks(p, p.flights[0]);
      mkLandingRails(p, LND, 'N,outer', side);
      p.labels.push({ x: (x0 + x1) / 2, z: (zHi + zS) / 2, y: fh / 2 + 2.4, text: '차량 램프 ' + mtr.runLen + 'm · 경사 ' + n1(mtr.slopeActual) + '%(1:' + mtr.ratio + ') · 폭 ' + n1(width) + 'm' });
      p.labels.push({ x: (x0 + x1) / 2, z: (zLandN + zHi) / 2, y: fh + 2.2, text: '2F 착지대 ' + landL + 'm · 접안 연결' });
      p.summary = '외부 직선 램프(' + sideName(side) + ') · 폭 ' + n1(width) + 'm · 경사 ' + n1(mtr.slopeActual) + '%(1:' + mtr.ratio + ') · 수평 ' + mtr.runLen + 'm(상승 ' + n1(fh - ent) + 'm) · 착지대 ' + landL + 'm → 2F 바닥 연결 · ' + groundNote(ent);
      return p;
    }
    /* 1-b) 외부 스파이럴(곡선) 램프 — 3층 이상 대형 부지에서 측면에 회전 원(나선) 램프 타워를 세우고
       한 층에 1회전(360°)씩 상승해 층마다 건물 외벽으로 진입 브리지를 잇습니다.
       · 경사 = fh / (2π·Rc) — 기준 경사(10%) 이하가 되는 최소 반경(Rc≥11m, 내측 R≥6.5m)을 고른다
       · 한 층 회전 시 경사가 6% 미만이면(너무 완만) 스파이럴 대신 지그재그를 쓴다
       · 회전 원(외경 2·Rout)이 측면 여유 안에 들어가야 한다 */
    function tryExtSpiral(side) {
      if (levels < 2) return null;
      var w = width;
      var RcMin = Math.max(11, (w / 2) + RSTD.spiralMinInnerR);
      var Rc = Math.max(RcMin, fh / (2 * Math.PI * (slopePct / 100)));
      var slopeAt = fh / (2 * Math.PI * Rc) * 100;
      if (slopeAt > slopePct + 0.05) return null;
      if (slopeAt < RSTD.slopeRecMin - 0.05) return null;
      var Rin = Rc - w / 2, Rout = Rc + w / 2;
      var reqFree = 2 * Rout + 0.35;
      if (sideFree(side) < reqFree - 0.001) return null;
      var czS = (bz0 + bz1) / 2;
      if (czS - Rout < im0 + 0.3 || czS + Rout > im1 - 0.3) return null;
      var cxS = side === 'west' ? bx0 - 0.35 - Rout : bx1 + 0.35 + Rout;
      var ratio = Math.round(100 / slopeAt);
      var mtr = { slopeActual: Math.round(slopeAt * 100) / 100, ratio: ratio, runLen: Math.round(2 * Math.PI * Rc * levels), halfRun: Math.round(Math.PI * Rc), rise: fh, Lreq: Math.ceil(fh * 100 / slopePct - 1e-6), specUsed: false, warn: [] };
      var p = basePlan('ext-spiral', '외부 스파이럴(곡선) 램프', mtr, 0);
      p.side = side; p.lane = 1;
      p.hairpin = null;
      p.spiral = { cx: cxS, cz: czS, Rc: Rc, Rin: Rin, Rout: Rout, turns: levels, slope: slopeAt };
      /* 나선 경로 — t: 0→2π·levels · x = cx - Rc·cos t · z = cz + Rc·sin t · y = fh·t/(2π) */
      var NU = 30, NSEG = NU * levels, tot = 2 * Math.PI * levels, pts = [], i;
      for (i = 0; i <= NSEG; i++) {
        var t = tot * i / NSEG;
        pts.push({ x: cxS - Rc * Math.cos(t), z: czS + Rc * Math.sin(t), y: fh * t / (2 * Math.PI) });
      }
      /* 외측에만 파라펫(내측은 층별 진입 브리지 개구부) — center를 넘겨 바깥쪽 가장자리를 판정 */
      p.ribbons.push({ pts: pts, w: w, kind: 'elev', thick: 0.5, parapet: 1.1, parapetSide: 'outer', center: { x: cxS, z: czS }, col: 0xbac3ce });
      mkPathMarks(p, pts, w);
      /* 교각 — 30° 간격(약 10m) */
      for (var j = 2; j < NSEG - 1; j += 3) {
        var pyj = pts[j].y - 0.5;
        if (pyj < 1.2) continue;
        p.rails.push({ x0: pts[j].x - 0.4, x1: pts[j].x + 0.4, z0: pts[j].z - 0.4, z1: pts[j].z + 0.4, y: 0, h: pyj, kind: 'col' });
      }
      /* 층별 진입 브리지 — t=2πk 지점(내측 가장자리가 건물 벽 쪽)에서 외벽까지 평탄 브리지 */
      var bridgeX0, bridgeX1;
      if (side === 'west') { bridgeX0 = cxS + Rin - 0.3; bridgeX1 = bx0; }
      else { bridgeX0 = bx1; bridgeX1 = cxS - Rin + 0.3; }
      var brW = w;
      for (var k = 1; k <= levels; k++) {
        var yk = k * fh;
        if (bridgeX1 - bridgeX0 > 0.2) {
          var BL = { x0: bridgeX0, x1: bridgeX1, z0: czS - brW / 2, z1: czS + brW / 2, y: yk, kind: 'floor' };
          p.landings.push(BL);
          pushRail(p, BL.x0, BL.z0 + 0.05, BL.x1, BL.z0 + 0.4, yk, 1.1);
          pushRail(p, BL.x0, BL.z1 - 0.4, BL.x1, BL.z1 - 0.05, yk, 1.1);
        }
        p.entries.push({ x0: side === 'west' ? bx0 : bx1 - entryD, x1: side === 'west' ? bx0 + entryD : bx1, z0: czS - brW / 2, z1: czS + brW / 2, y: yk });
        p.labels.push({ x: (bridgeX0 + bridgeX1) / 2, z: czS, y: yk + 2.0, text: (k + 1) + 'F 진입 브리지 ' + n1(Math.abs(bridgeX1 - bridgeX0)) + 'm' });
      }
      /* 1F 진입 차도 — 야드(남측)에서 나선 시작점(내측 가장자리)까지 측면 차도 9m */
      var laneX0 = side === 'west' ? cxS - Rin : cxS + Rin - w;
      var laneX1 = laneX0 + w;
      p.entryLane = { x0: laneX0, x1: laneX1, z0: czS + w / 2, z1: Math.max(bz1 + Math.min(apDUse, 4), czS + Rout + 1) };
      for (var az = p.entryLane.z0 + 6; az < im1 - 2; az += 13) p.arrows.push({ x: (laneX0 + laneX1) / 2, z: az, y: 0.02, dx: 0, dz: -1, len: 4.2, w: 1.9, col: 0xffffff });
      p.labels.push({ x: (laneX0 + laneX1) / 2, z: p.entryLane.z1 - 3, y: 2.2, text: '1F 진입 → 스파이럴 상승 → ' + (levels + 1) + 'F' });
      /* 점유 영역(주차 제외) — 회전 원 바운딩 박스 + 측면 차도 */
      p.rects.push({ x0: cxS - Rout, x1: cxS + Rout, z0: czS - Rout, z1: czS + Rout, kind: 'above', part: 'spiral' });
      p.rects.push({ x0: laneX0, x1: laneX1, z0: czS + w / 2, z1: p.entryLane.z1, kind: 'above', part: 'lane' });
      p.labels.push({ x: cxS, z: czS, y: (levels + 1) * fh + 3.0, text: '스파이럴 램프 Rc ' + n1(Rc) + 'm(내측 R ' + n1(Rin) + '·외측 R ' + n1(Rout) + 'm) · 폭 ' + n1(w) + 'm · 경사 ' + n1(slopeAt) + '%(1:' + ratio + ') · 1회전/층' });
      p.summary = '외부 스파이럴(곡선) 램프(' + sideName(side) + ') · 회전반경 Rc ' + n1(Rc) + 'm(내측 R ' + n1(Rin) + 'm·외측 R ' + n1(Rout) + 'm) · 폭 ' + n1(w) + 'm · 경사 ' + n1(slopeAt) + '%(1:' + ratio + ') · 1회전/층 → 지상 2~' + (levels + 1) + 'F 진입 브리지(' + levels + '개 층) · 1F 진입 차도(야드측) · 기준 1F 바닥(0m)';
      return p;
    }
    /* 2) 외부 지그재그(2단·헤어핀) — 측면 2차선(2×W+중앙 1m)을 헤어핀(180° 곡선 우회)으로 잇는다.
       한 층 = flight 2개 + 북측 180° 곡선 랜딩, 남측 층 착지대에서 각 층 진입. 층수만큼 적층 */
    function tryExtSwitch(side) {
      if (sideFree(side) < swW + 0.35 - 0.001) return null;
      var ent = entryOf(side);
      var govern = (levels === 1) ? (fh - ent) : Math.max(fh, fh - ent);
      var mtr = calcMeter(govern), halfRun = mtr.halfRun;
      var zFs = zS - landL, zFn = zFs - halfRun, zLandN = zFn - landL;
      if (zLandN < im0 - 0.01) return null;
      if (zFs < bz0 + 0.7 - 0.01) return null;
      var p = basePlan('ext-switch', (levels > 1 ? '외부 헤어핀(2단) 다층 램프' : '외부 헤어핀(2단) 램프'), mtr, ent);
      p.side = side;
      var xOut0, xOut1, xIn0, xIn1;
      if (side === 'west') { xOut0 = bx0 - 0.35 - swW; xOut1 = xOut0 + width; xIn1 = bx0 - 0.35; xIn0 = xIn1 - width; }
      else { xIn0 = bx1 + 0.35; xIn1 = xIn0 + width; xOut1 = bx1 + 0.35 + swW; xOut0 = xOut1 - width; }
      var e0 = Math.max(zFs, bz0 + 0.7), e1 = Math.min(zS, bz1 - 0.7);
      var ex0 = side === 'west' ? bx0 : bx1 - entryD, ex1 = ex0 + entryD;
      var xo = (xOut0 + xOut1) / 2, xi = (xIn0 + xIn1) / 2, midX = (xo + xi) / 2, hRc = Math.abs(xi - xo) / 2;
      p.hairpin = { cx: midX, cz: zFn, Rc: hRc, rIn: Math.max(0, hRc - width / 2), outer: side };
      for (var k = 1; k <= levels; k++) {
        var y0 = (k === 1) ? ent : (k - 1) * fh;
        var dl = (k === 1) ? (fh - ent) : fh;
        p.flights.push({ x0: xOut0, x1: xOut1, z0: zFn, z1: zFs, ya: y0 + dl / 2, yb: y0, kind: 'elev', thick: 0.5, rail: 0.9, parapet: 1.1 });
        p.flights.push({ x0: xIn0, x1: xIn1, z0: zFn, z1: zFs, ya: y0 + dl, yb: y0 + dl / 2, kind: 'elev', thick: 0.5, rail: 0.9, parapet: 1.1 });
        var midY = y0 + dl / 2;
        var ML = { x0: xOut0, x1: xIn1, z0: zLandN, z1: zFn, y: midY, kind: 'mid' };
        var FL = { x0: xOut0, x1: xIn1, z0: zFs, z1: zS, y: y0 + dl, kind: 'floor' };
        p.landings.push(ML); p.landings.push(FL);
        p.entries.push({ x0: ex0, x1: ex1, z0: e0, z1: e1, y: y0 + dl });
        /* 헤어핀(180° 곡선) 랜딩 — 외측 차선 → 내측 차선으로 180° 회전 */
        var a0 = (xo < xi) ? Math.PI : 0, a1 = (xo < xi) ? 2 * Math.PI : -Math.PI;
        var arc = [];
        for (var ai = 0; ai <= 16; ai++) {
          var ang = a0 + (a1 - a0) * ai / 16;
          arc.push({ x: midX + hRc * Math.cos(ang), z: zFn + hRc * Math.sin(ang), y: midY + 0.045 });
        }
        p.ribbons.push({ pts: arc, w: width, kind: 'elev', thick: 0.06, parapet: 1.1, parapetSide: 'both', center: { x: midX, z: zFn }, col: 0xc3cad4 });
        mkPathMarks(p, arc, width);
        /* 직선 flight 마킹·랜딩 레일 */
        mkStraightMarks(p, p.flights[p.flights.length - 2]);
        mkStraightMarks(p, p.flights[p.flights.length - 1]);
        mkLandingRails(p, ML, 'N,outer', side);
        mkLandingRails(p, FL, 'S,outer', side);
      }
      p.rects.push({ x0: xOut0, x1: xIn1, z0: zLandN, z1: zS, kind: 'above', part: 'switch' });
      p.labels.push({ x: midX, z: (zFn + zFs) / 2, y: fh / 2 + 2.6, text: '헤어핀 2단 ' + n1(halfRun) + 'm×2' + (levels > 1 ? '×' + levels + '층' : '') + ' · 1:' + mtr.ratio + ' · 폭 ' + n1(swW) + 'm' });
      p.labels.push({ x: midX, z: zFn - hRc, y: fh / 2 + 4.2, text: '헤어핀 180° R' + n1(hRc) + 'm(내측 R' + n1(Math.max(0, hRc - width / 2)) + 'm)' });
      p.summary = '외부 헤어핀(2단) 램프(' + sideName(side) + ') · 전체 폭 ' + n1(swW) + 'm(1차선 ' + n1(width) + 'm×2 + 중앙 ' + n1(divider) + 'm) · 경사 ' + n1(mtr.slopeActual) + '%(1:' + mtr.ratio + ') · flight ' + n1(halfRun) + 'm×2/층 · 헤어핀 180° 곡선 R' + n1(hRc) + 'm(내측 R' + n1(Math.max(0, hRc - width / 2)) + 'm) · 착지대 ' + landL + 'm · ' + (levels > 1 ? ('지상 2~' + (levels + 1) + 'F ' + levels + '개 층 적층') : '2F 바닥 연결') + ' · ' + groundNote(ent);
      return p;
    }
    /* 3) 내부 직선 — 건물 동측 벽 안쪽 띠(폭 9m)를 1F 바닥(0m)→2F로 직결. 1F 랙·기둥은 띠를 비운다 (실내 기준, 지형 표고 무관) */
    function tryIntStraight() {
      if (levels !== 1) return null;
      var x1 = bx1 - 0.7, x0 = x1 - width;
      var zLo = bz1 - 0.7, zHi = zLo - defMeter.runLen;
      if (zHi < bz0 + 0.7 - 0.01) return null;
      if (x0 < bx0 + 0.7 - 0.01) return null;
      var p = basePlan('int-straight', '내부 직선 램프', defMeter, 0);
      p.side = 'east';
      p.flights.push({ x0: x0, x1: x1, z0: zHi, z1: zLo, ya: fh, yb: 0, kind: 'ground', baseY: 0, parapet: 1.1 });
      p.rects.push({ x0: x0, x1: x1, z0: zHi, z1: zLo, kind: 'above', part: 'straight' });
      p.internalStrip = { x0: x0, x1: x1, z0: zHi, z1: zLo, scope: '1F', side: 'east' };
      mkStraightMarks(p, p.flights[0]);
      p.labels.push({ x: (x0 + x1) / 2, z: (zHi + zLo) / 2, y: fh / 2 + 2.4, text: '차량 램프 ' + defMeter.runLen + 'm · 경사 ' + n1(defMeter.slopeActual) + '%(1:' + defMeter.ratio + ') · 폭 ' + n1(width) + 'm' });
      p.summary = '내부 직선 램프(동측 벽면 안쪽) · 폭 ' + n1(width) + 'm · 경사 ' + n1(defMeter.slopeActual) + '%(1:' + defMeter.ratio + ') · 수평 ' + defMeter.runLen + 'm → 2F 바닥 직결(1F 랙·기둥 제외) · 실내 기준(1F 바닥 0m)';
      return p;
    }
    /* 4) 내부 지그재그(헤어핀) — 동측 벽 안쪽 램프코어(2차선 폭). 전 층 랙·기둥을 비운다 */
    function tryIntSwitch() {
      var halfRun = defMeter.halfRun;
      var x1 = bx1 - 0.7, x0 = x1 - swW;
      var zS2 = bz1 - 0.7, zFs = zS2 - landL, zFn = zFs - halfRun, zLandN = zFn - landL;
      if (zLandN < bz0 + 0.7 - 0.01) return null;
      if (x0 < bx0 + 0.7 - 0.01) return null;
      var p = basePlan('int-switch', (levels > 1 ? '내부 헤어핀 램프코어(2단·다층)' : '내부 헤어핀 램프코어(2단)'), defMeter, 0);
      p.side = 'east';
      var xIn0 = x1 - width, xIn1 = x1, xOut0 = x0, xOut1 = x0 + width;
      var xo = (xOut0 + xOut1) / 2, xi = (xIn0 + xIn1) / 2, midX = (xo + xi) / 2, hRc = Math.abs(xi - xo) / 2;
      p.hairpin = { cx: midX, cz: zFn, Rc: hRc, rIn: Math.max(0, hRc - width / 2), outer: 'west' };
      for (var k = 1; k <= levels; k++) {
        var yb = (k - 1) * fh;
        p.flights.push({ x0: xOut0, x1: xOut1, z0: zFn, z1: zFs, ya: yb + fh / 2, yb: yb, kind: 'elev', thick: 0.5, rail: 0.9, parapet: 1.1 });
        p.flights.push({ x0: xIn0, x1: xIn1, z0: zFn, z1: zFs, ya: yb + fh, yb: yb + fh / 2, kind: 'elev', thick: 0.5, rail: 0.9, parapet: 1.1 });
        var ML = { x0: x0, x1: x1, z0: zLandN, z1: zFn, y: yb + fh / 2, kind: 'mid' };
        var FL = { x0: x0, x1: x1, z0: zFs, z1: zS2, y: yb + fh, kind: 'floor' };
        p.landings.push(ML); p.landings.push(FL);
        var a0 = (xo < xi) ? Math.PI : 0, a1 = (xo < xi) ? 2 * Math.PI : -Math.PI;
        var arc = [];
        for (var ai = 0; ai <= 16; ai++) {
          var ang = a0 + (a1 - a0) * ai / 16;
          arc.push({ x: midX + hRc * Math.cos(ang), z: zFn + hRc * Math.sin(ang), y: yb + fh / 2 + 0.045 });
        }
        p.ribbons.push({ pts: arc, w: width, kind: 'elev', thick: 0.06, parapet: 1.1, parapetSide: 'both', center: { x: midX, z: zFn }, col: 0xc3cad4 });
        mkPathMarks(p, arc, width);
        mkStraightMarks(p, p.flights[p.flights.length - 2]);
        mkStraightMarks(p, p.flights[p.flights.length - 1]);
        mkLandingRails(p, ML, 'N,outer', 'west');
        mkLandingRails(p, FL, 'S,outer', 'west');
      }
      p.rects.push({ x0: x0, x1: x1, z0: zLandN, z1: zS2, kind: 'above', part: 'switch' });
      p.internalStrip = { x0: x0, x1: x1, z0: zLandN, z1: zS2, scope: 'all', side: 'east' };
      p.labels.push({ x: midX, z: (zFn + zFs) / 2, y: fh / 2 + 2.6, text: '헤어핀 램프코어 2단 ' + n1(halfRun) + 'm×2' + (levels > 1 ? '×' + levels + '층' : '') + ' · 1:' + defMeter.ratio + ' · 폭 ' + n1(swW) + 'm' });
      p.summary = '내부 헤어핀 램프코어(동측) · 폭 ' + n1(swW) + 'm(1차선 ' + n1(width) + 'm×2 + 중앙 ' + n1(divider) + 'm) · 경사 ' + n1(defMeter.slopeActual) + '%(1:' + defMeter.ratio + ') · flight ' + n1(halfRun) + 'm×2/층 · 헤어핀 180° 곡선 R' + n1(hRc) + 'm(내측 R' + n1(Math.max(0, hRc - width / 2)) + 'm) · 착지대 ' + landL + 'm · ' + (levels > 1 ? ('지상 2~' + (levels + 1) + 'F ' + levels + '개 층 적층') : '2F 바닥 직결') + ' · 전 층 랙·기둥 제외';
      return p;
    }

    var above = null;
    if (neededAbove) {
      if (levels === 1) {
        above = tryExtStraight('west') || tryExtStraight('east') || tryExtSwitch('west') || tryExtSwitch('east') || tryIntStraight() || tryIntSwitch();
      } else {
        above = tryExtSpiral('west') || tryExtSpiral('east') || tryExtSwitch('west') || tryExtSwitch('east') || tryIntSwitch();
      }
      if (!above) {
        above = basePlan('none', '램프 배치 불가 — 대지 여유 확인 필요', defMeter, 0);
        above.feasible = false;
        above.reason = '경사 ' + n1(slopePct) + '% 유지 시(진입부 표고: ' + (gKnown ? ('서 ' + sgn1(eWraw) + 'm·동 ' + sgn1(eEraw) + 'm') : '표고 미확인·평지 가정') + ') 직선 ' + defMeter.runLen + 'm+착지 ' + landL + 'm(건물 측면 ' + n1(B) + 'm·측면 여유 ' + n1(Math.max(gw, ge)) + 'm 필요) / 지그재그 2단 폭 ' + n1(swW) + 'm·길이 ' + n1(landL + defMeter.halfRun + landL) + 'm 필요(건물 안쪽 ' + n1(B - 1.4) + 'm) — 대지 여유·건물 규모 확인 필요';
        above.summary = above.typeLabel;
      }
    }

    /* 지하 램프 — 지하 층 전체 심도(층당 3.6m)를 외부 트렌치 직선으로 내려간다. 진입부 표고 반영, 경사·폭 동일 기준 */
    function planBasement() {
      if (floorsBelow <= 0) return null;
      var totalD = Math.round(floorsBelow * 3.6 * 10) / 10;
      var landB = landL;
      var sides = (above && above.feasible && (above.type === 'ext-straight' || above.type === 'ext-switch') && above.side === 'west') ? ['east', 'west'] : ['west', 'east'];
      var b = {
        floors: floorsBelow, depth: totalD, width: width, landing: landB, slopePct: slopePct,
        runLen: 0, slopeActual: 0, ratio: 10, side: null, feasible: false, type: 'none',
        typeLabel: '지하 램프 배치 불가 — 대지 여유 확인 필요', entryElev: 0, groundKnown: gKnown,
        flights: [], landings: [], entries: [], labels: [], rects: [], hole: null, summary: '', reason: '',
        marks: [], arrows: [], ribbons: [], rails: [], spiral: null, hairpin: null, lane: 1
      };
      var tried = [];
      for (var si = 0; si < 2; si++) {
        var sd = sides[si];
        if (sideFree(sd) < width - 0.001) { tried.push(sideName(sd) + ' 폭 ' + n1(sideFree(sd)) + 'm<' + n1(width) + 'm'); continue; }
        var ent = entryOf(sd);
        var drop = totalD + ent;
        if (drop < 0.6) drop = 0.6;
        var runB = Math.ceil(drop * 100 / slopePct - 1e-6);
        var zBot = zS - runB;
        if (zBot - landB < bz0 + 0.7 - 0.01) { tried.push(sideName(sd) + ' 길이 ' + n1(runB + landB) + 'm>건물 ' + n1(B - 1.2) + 'm'); continue; }
        var x0 = sd === 'west' ? bx0 - width : bx1, x1 = x0 + width;
        var bSlope = drop / runB * 100, bRatio = Math.round(100 / bSlope);
        b.feasible = true; b.side = sd; b.type = 'trench-straight'; b.typeLabel = '지하 램프(외부 트렌치 직선)';
        b.runLen = runB; b.slopeActual = Math.round(bSlope * 100) / 100; b.ratio = bRatio; b.entryElev = gKnown ? ent : 0;
        b.flights.push({ x0: x0, x1: x1, z0: zBot, z1: zS, ya: -totalD, yb: ent, kind: 'trench', baseY: Math.min(-totalD, gMin) });
        var lx0 = sd === 'west' ? x0 : bx1 - entryD, lx1 = sd === 'west' ? bx0 + entryD : x1;
        b.landings.push({ x0: lx0, x1: lx1, z0: zBot - landB, z1: zBot, y: -totalD, kind: 'basement' });
        b.rects.push({ x0: x0, x1: x1, z0: zBot, z1: zS, kind: 'below', part: 'trench' });
        b.hole = { x0: x0, x1: x1, z0: zBot - landB, z1: zS };
        mkStraightMarks(b, b.flights[0], true);     /* 진입(하행) 방향이 낮은 쪽 — 트렌치는 진입이 하행 */
        pushRail(b, x0 - 0.4, zBot - landB, x0 - 0.05, zS, 0, 1.1);
        pushRail(b, x1 + 0.05, zBot - landB, x1 + 0.4, zS, 0, 1.1);
        pushRail(b, x0, zBot - landB - 0.4, x1, zBot - landB - 0.05, 0, 1.1);
        b.labels.push({ x: (x0 + x1) / 2, z: (zBot + zS) / 2, y: 2.4, text: '지하 ' + floorsBelow + '층 램프 ' + runB + 'm · 경사 ' + n1(bSlope) + '%(1:' + bRatio + ') · 폭 ' + n1(width) + 'm' });
        b.summary = '지하 ' + floorsBelow + '층 램프(외부 ' + sideName(sd) + ' 트렌치 직선) · 폭 ' + n1(width) + 'm · 경사 ' + n1(bSlope) + '%(1:' + bRatio + ') · 수평 ' + runB + 'm(하강 ' + n1(drop) + 'm · 굴착 ' + n1(totalD) + 'm) · B' + floorsBelow + ' 직결 · ' + groundNote(ent);
        b.warnings = widthWarnings.slice();
        break;
      }
      if (!b.feasible) {
        b.runLen = Math.ceil(totalD * 100 / slopePct);
        b.reason = '지하 램프 소요 ' + Math.ceil(totalD * 100 / slopePct) + 'm+착지 ' + landB + 'm(경사 ' + n1(slopePct) + '%) — ' + (tried.join(' / ') || ('측면 여유 ' + n1(Math.min(gw, ge)) + 'm·건물 안쪽 ' + n1(B - 1.4) + 'm 부족'));
      }
      return b;
    }
    var basement = planBasement();

    var topMeter = (above && above.feasible) ? { slopeActual: above.slopeActual, ratio: above.ratio, runLen: above.runLen, halfRun: above.halfRun, rise: above.rise, Lreq: above.Lreq } : defMeter;
    var topWarn = (above && above.feasible) ? above.warnings : (basement && basement.feasible ? basement.warnings : widthWarnings.concat(defMeter.warn));
    return {
      needed: neededAbove || floorsBelow > 0, neededAbove: neededAbove,
      feasibleAbove: !!(above && above.feasible), above: above || null, basement: basement,
      slopePct: slopePct, slopeActual: topMeter.slopeActual, ratio: topMeter.ratio,
      runLen: topMeter.runLen, Lreq: topMeter.Lreq, halfRun: topMeter.halfRun, width: width, swW: swW, landL: landL,
      specLenUsed: !!(above && above.specLenUsed), warnings: topWarn || [],
      groundKnown: gKnown, entryWest: gKnown ? Math.round(eWraw * 10) / 10 : 0, entryEast: gKnown ? Math.round(eEraw * 10) / 10 : 0,
      groundMin: gMin, basementDefault: floorsBelow > 0,
      S: S, B: B, margin: margin, free: free, im0: im0, im1: im1, bx0: bx0, bx1: bx1, bz0: bz0, bz1: bz1,
      gw: gw, ge: ge, gn: gn, yardD: yardD, roadDepth: roadDepth, yardAvail: yardAvail, apDUse: apDUse, divider: divider
    };
  }

  function buildSpecModel(spec, opts) {
    opts = opts || {};
    var sp = spec || {};
    var origin = sp.origin === 'mass' ? 'mass' : 'asset';
    var name = String(sp.name || '물건');
    var fh = clamp(num(sp.fh, 10), 4, 20);
    var floorsAbove = clamp(Math.round(num(sp.floorsAbove, 1)), 1, 30);
    var floorsBelow = clamp(Math.round(num(sp.floorsBelow, 0)), 0, 8);
    var landM2 = num(sp.landM2, 0) > 0 ? num(sp.landM2, 0) : 0;
    var gfaDbM2 = num(sp.gfaM2, 0) > 0 ? num(sp.gfaM2, 0) : 0;
    var gfaM2 = num(sp.gfaDesignM2, 0) > 0 ? num(sp.gfaDesignM2, 0) : gfaDbM2;   /* 허용 용적률·건폐률 적용 설계값 우선 (2027-01-01) */
    var footprintM2 = num(sp.footprintM2, 0) > 0 ? num(sp.footprintM2, 0) : 0;
    var bcr = (sp.bcr != null && isFinite(+sp.bcr)) ? +sp.bcr : null;
    var far = (sp.far != null && isFinite(+sp.far)) ? +sp.far : null;
    var mode = opts.mode || 'input';
    if (mode !== 'input' && sp.compare && sp.compare.length && landM2 > 0) {
      for (var ci = 0; ci < sp.compare.length; ci++) {
        var cmp = sp.compare[ci];
        if (cmp && cmp.key === mode && cmp.bcr > 0 && cmp.far > 0) {
          bcr = +cmp.bcr; far = +cmp.far;
          footprintM2 = landM2 * bcr / 100;
          gfaM2 = landM2 * far / 100;
          floorsAbove = Math.max(1, Math.ceil(gfaM2 / Math.max(1, footprintM2) - 1e-6));
          break;
        }
      }
    }
    if (!footprintM2 && gfaM2) footprintM2 = gfaM2 / floorsAbove;
    if (!(footprintM2 > 0)) return null;
    if (!gfaM2) gfaM2 = footprintM2 * floorsAbove;

    /* 대지 경계(지적 필지 도형) — 3D 지도(map3d) 등에서 필지 좌표를 넘기면 그 도형을 대지로 쓴다.
       허용: spec.siteBoundary · spec.parcelPoly · spec.parcelBoundary · spec.sitePoly · spec.boundary · opts.boundary
       형식: [[x,z]](m) · [{x,z}] · [{lat,lng}] · [{points|pts|coords|ring}] · lat/lng 는 spec.lat/lng 기준 로컬 m로 변환. 없으면 정방형 가정 */
    var siteShape = null, geoCenter = null;
    (function parseBoundary() {
      var raw = sp.siteBoundary || sp.parcelPoly || sp.parcelBoundary || sp.sitePoly || sp.boundary || (opts && (opts.boundary || opts.parcelPoly || opts.siteBoundary));
      if (!raw) return;
      if (!Array.isArray(raw)) raw = raw.pts || raw.points || raw.coords || raw.ring || raw.polygon || null;
      if (!Array.isArray(raw) || raw.length < 3) return;
      var pts = [], kind = '';
      for (var i = 0; i < raw.length; i++) {
        var q = raw[i]; if (!q) continue;
        if (Array.isArray(q) && q.length >= 2) {
          var a = +q[0], b2 = +q[1]; if (!isFinite(a) || !isFinite(b2)) continue;
          pts.push([a, b2]);
        } else if (typeof q === 'object') {
          if (isFinite(+q.x) && isFinite(+q.z)) { pts.push([+q.x, +q.z]); kind = 'xz'; }
          else if (isFinite(+q.x) && isFinite(+q.y)) { pts.push([+q.x, +q.y]); kind = 'xz'; }
          else if (isFinite(+q.lat) && isFinite(+q.lng)) { pts.push([+q.lng, +q.lat]); kind = 'll'; }
          else if (isFinite(+q.latitude) && isFinite(+q.longitude)) { pts.push([+q.longitude, +q.latitude]); kind = 'll'; }
        }
      }
      if (pts.length < 3) return;
      var llOrder = '';
      if (kind === 'll') llOrder = 'lnglat';
      else {
        /* [a,b] 배열: 스펙 좌표가 있고 값이 한반도 위경도 범위면 [lng,lat]·[lat,lng] 로 해석 */
        var p0 = pts[0];
        if (isFinite(+sp.lat) && isFinite(+sp.lng)) {
          if (p0[0] >= 33 && p0[0] <= 39 && p0[1] >= 124 && p0[1] <= 132) { kind = 'll'; llOrder = 'latlng'; }
          else if (p0[0] >= 124 && p0[0] <= 132 && p0[1] >= 33 && p0[1] <= 39) { kind = 'll'; llOrder = 'lnglat'; }
          else kind = 'xz';
        } else kind = 'xz';
      }
      if (kind === 'll') {
        var lat0 = +sp.lat || (llOrder === 'latlng' ? pts[0][0] : pts[0][1]), lng0 = +sp.lng || (llOrder === 'latlng' ? pts[0][1] : pts[0][0]);
        if (!isFinite(lat0) || !isFinite(lng0)) return;
        var cosl = Math.cos(lat0 * Math.PI / 180), out = [];
        for (var j2 = 0; j2 < pts.length; j2++) {
          var la2 = llOrder === 'latlng' ? pts[j2][0] : pts[j2][1];
          var lo2 = llOrder === 'latlng' ? pts[j2][1] : pts[j2][0];
          out.push([(lo2 - lng0) * 111320 * cosl, -(la2 - lat0) * 110574]);
        }
        pts = out;
      }
      var bb = polyBBox(pts);
      var ccx = bb.cx, ccz = bb.cz, out2 = [];
      /* 모델 원점(0,0)의 지리 좌표 — 원점은 대지 도형의 중심(bbox 중심)이고, spec.lat/lng 기준 로컬 m를
         중심만큼 이동했으므로 그만큼 지리 좌표도 되돌립니다. 위성지도 타일을 모델 원점에 정확히 맞추는 데 씁니다. */
      if (kind === 'll') geoCenter = { lat: lat0 - ccz / 110574, lng: lng0 + ccx / (111320 * cosl) };
      for (var k2 = 0; k2 < pts.length; k2++) out2.push([pts[k2][0] - ccx, pts[k2][1] - ccz]);
      pts = out2; bb = polyBBox(pts);
      var ar = Math.abs(polyArea(pts));
      if (!(ar >= 300)) { siteShape = null; return; }
      siteShape = { pts: pts, area: ar, bbox: bb, n: pts.length, src: kind === 'll' ? 'latlng' : 'xy' };
    })();
    if (!geoCenter && isFinite(+sp.lat) && isFinite(+sp.lng) && Math.abs(+sp.lat) > 0.01 && Math.abs(+sp.lng) > 0.01) geoCenter = { lat: +sp.lat, lng: +sp.lng };
    if (siteShape) { if (!(landM2 > 0)) landM2 = siteShape.area; if (!gfaM2) gfaM2 = footprintM2 * floorsAbove; }

    var siteAssumed = false;
    var S;
    if (landM2 > 0) S = Math.sqrt(landM2);
    else { S = Math.sqrt(footprintM2) * 2.2; siteAssumed = true; }
    S = clamp(S, 30, 1400);
    var B = Math.min(S * 0.94, Math.sqrt(footprintM2));
    var margin = Math.max(2, S * 0.03);
    var free = Math.max(0, S - 2 * margin - B);
    var z0 = -S / 2 + margin + free * 0.28;
    var z1 = z0 + B;
    var x0 = -B / 2, x1 = B / 2;
    var yardD = (S / 2 - margin) - z1;
    var temp = sp.temp || '상온';
    var coldRatio = (sp.coldRatio != null && isFinite(+sp.coldRatio)) ? clamp(+sp.coldRatio, 0, 1) : (temp === '저온' ? 1 : (temp === '복합' ? 0.5 : 0));
    var clearHRaw = num(sp.clearH, 0) > 0 ? num(sp.clearH, 0) : Math.round((fh - 1.3) * 10) / 10;
    var clearH = Math.min(clearHRaw, Math.round((fh - 1.3) * 10) / 10);
    var temps = temp === '저온' ? '저온' : (temp === '복합' ? '상온+저온' : '상온');
    var P = [];
    var bx0 = x0, bx1 = x1, bz0 = z0, bz1 = z1;
    var cx = 0, cz = (z0 + z1) / 2;
    var topY = floorsAbove * fh;

    /* ── 필지 도형 기반 건물 풋프린트 (2027-01-01) ────────────────────────
       대지 경계 도형(연속지적도 필지)을 중심으로 sqrt(건축면적 ÷ 대지도형 면적) 만큼 줄여(또는 늘려)
       그 모양 그대로 건물 외곽으로 씁니다. 허용 건폐률 한도 안의 건축면적(spec.footprintM2)을 넘지 않습니다.
       도형이 없으면 기존대로 정방형 추정 치수로 그리고 배지에 '필지 미확인·추정 형상'을 적습니다. */
    var fPoly = null, footScale = 1;
    if (siteShape && footprintM2 > 0 && siteShape.area > 0) {
      footScale = Math.sqrt(footprintM2 / siteShape.area);
      fPoly = polyScale(siteShape.pts, footScale);
      var fbb = polyBBox(fPoly);
      bx0 = fbb.x0; bx1 = fbb.x1; bz0 = fbb.z0; bz1 = fbb.z1; cx = fbb.cx; cz = fbb.cz;
    }
    var shellPts = fPoly || rectPts(bx0, bz0, bx1, bz1);

    /* ── 대지 · 지반 ── */
    var inner = { x0: -S / 2 + margin, z0: -S / 2 + margin, x1: S / 2 - margin, z1: S / 2 - margin };
    var terrGridOk = !!(opts.terrain && opts.terrain.hs && opts.terrain.hs.length === (+opts.terrain.n) * (+opts.terrain.n) && +opts.terrain.n >= 2);
    var terrOn = !!(terrGridOk && opts.terrain.dh >= 0.15);
    var terrManualFlat = !!(opts.terrain && opts.terrain.state === 'manualzero');
    var groundKnown = terrGridOk || terrManualFlat;
    function terrRawAt(x, z) {
      if (!terrGridOk) return 0;
      var tn = +opts.terrain.n, tspan = +opts.terrain.span || 240, tgx0 = -tspan / 2, tgs = tspan / (tn - 1);
      var fx = clamp((x - tgx0) / tgs, 0, tn - 1), fz = clamp((z - tgx0) / tgs, 0, tn - 1);
      var i0 = Math.floor(fx), j0 = Math.floor(fz); if (i0 >= tn - 1) i0 = tn - 2; if (j0 >= tn - 1) j0 = tn - 2;
      var tx = fx - i0, tz = fz - j0, hsA = opts.terrain.hs;
      var h00 = hsA[j0 * tn + i0], h10 = hsA[j0 * tn + i0 + 1], h01 = hsA[(j0 + 1) * tn + i0], h11 = hsA[(j0 + 1) * tn + i0 + 1];
      return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
    }
    var roadDepth = Math.min(8, Math.max(0, yardD * 0.28));
    var apD = num(sp.apronD, 0) > 0 ? num(sp.apronD, 0) : 32;
    var yardAvail = Math.max(0, yardD - (roadDepth >= 4 ? roadDepth + 1 : 1));
    var apDUse = Math.max(0, Math.min(apD, yardAvail));
    /* 지형 표고(DEM·수동 경사) → 램프 진입부 표고(1F 바닥 0m 기준). 미확인이면 0m 평지 가정으로 표기 */
    var entW = 0, entE = 0, terrMinRel = 0;
    if (terrGridOk) {
      var rwGuess = num(sp.rampWidth, 0) > 0 ? num(sp.rampWidth, 0) : 9;
      var entZ = clamp(bz1 - 1.5, inner.z0, inner.z1);
      entW = Math.round(terrRawAt(clamp(bx0 - rwGuess / 2, inner.x0, inner.x1), entZ) * 10) / 10;
      entE = Math.round(terrRawAt(clamp(bx1 + rwGuess / 2, inner.x0, inner.x1), entZ) * 10) / 10;
      terrMinRel = Math.min(0, entW, entE);
      var tgStep = Math.max(4, (inner.x1 - inner.x0) / 8);
      for (var tgx = inner.x0; tgx <= inner.x1 + 0.001; tgx += tgStep) for (var tgz = inner.z0; tgz <= inner.z1 + 0.001; tgz += tgStep) {
        var tgh = terrRawAt(tgx, tgz); if (tgh < terrMinRel) terrMinRel = tgh;
      }
      terrMinRel = Math.round(terrMinRel * 10) / 10;
    }
    /* 차량 램프 자동 설계 (2027-01-01 개편) — 경사·폭·착지대 접합·지형 표고 반영·겹침 검증 */
    var rampNeeded = !!sp.rampNeeded || floorsAbove >= 2 || floorsBelow > 0;
    var rampPlan = rampNeeded ? planRampLayout({
      S: S, B: B, fh: fh, floorsAbove: floorsAbove, floorsBelow: floorsBelow,
      slopePct: num(sp.rampSlope, 0) || 10, apronD: apD, specLen: num(sp.rampLen, 0), specWidth: num(sp.rampWidth, 0),
      groundKnown: groundKnown, entryWest: entW, entryEast: entE, groundMin: terrMinRel
    }) : null;
    /* 필지 경계(지적 도형)가 주어졌으면 램프 footprint가 경계 안에 있는지 확인 */
    if (rampPlan && siteShape) {
      var shapeCheck = function (ra) {
        if (!ra || !ra.feasible || !ra.rects || !ra.rects.length) return true;
        for (var rq = 0; rq < ra.rects.length; rq++) {
          var rqR = ra.rects[rq];
          var probes = [[rqR.x0, rqR.z0], [rqR.x1, rqR.z0], [rqR.x1, rqR.z1], [rqR.x0, rqR.z1], [(rqR.x0 + rqR.x1) / 2, (rqR.z0 + rqR.z1) / 2]];
          for (var pq = 0; pq < probes.length; pq++) if (!pointInPoly(siteShape.pts, probes[pq][0], probes[pq][1])) return false;
        }
        return true;
      };
      if (rampPlan.above && rampPlan.above.feasible && !shapeCheck(rampPlan.above)) {
        rampPlan.above.feasible = false; rampPlan.above.type = 'none';
        rampPlan.above.typeLabel = '램프 배치 불가 — 필지 경계 밖';
        rampPlan.above.reason = '필지 경계 도형 밖으로 램프 footprint가 걸침 — 측면 여유·필지 형상 확인 필요';
        rampPlan.above.summary = rampPlan.above.typeLabel;
      }
      if (rampPlan.basement && rampPlan.basement.feasible && !shapeCheck(rampPlan.basement)) {
        rampPlan.basement.feasible = false; rampPlan.basement.type = 'none';
        rampPlan.basement.typeLabel = '지하 램프 배치 불가 — 필지 경계 밖';
        rampPlan.basement.reason = '필지 경계 도형 밖으로 지하 램프가 걸침';
        rampPlan.basement.summary = rampPlan.basement.typeLabel;
      }
      rampPlan.feasibleAbove = !!(rampPlan.above && rampPlan.above.feasible);
    }

    /* ── 지형 경사 분류 → 램프 유형 자동 분기 (2027-01-01) ─────────────────
       평지(평균 경사 <5% 또는 고저차 <5m): 인공 램프 — 건물 측면의 슬로프·교각
       경사지(평균 경사 ≥5% 그리고 고저차 ≥5m): 자연 램프 — 대형 인공 램프 대신 지형 단차·절토/성토
       테라스로 층별 직결 접안. 기준값은 추정 기준이며 패널에 내역을 적습니다. */
    var slopeCls = (window.NBL_3DSPEC && NBL_3DSPEC.slopeClass)
      ? NBL_3DSPEC.slopeClass(terrGridOk ? (+opts.terrain.slopePct || 0) : 0, terrGridOk ? (+opts.terrain.dh || 0) : 0)
      : { kind: ((terrGridOk && (+opts.terrain.slopePct || 0) >= 5 && (+opts.terrain.dh || 0) >= 5) ? 'slope' : 'flat'), slopePct: +((opts.terrain || {}).slopePct || 0), dh: +((opts.terrain || {}).dh || 0), minPct: 5, minDh: 5, ramp: 'artificial', rampLabel: '', basis: '추정 기준 — 대지 평균 경사 5% 이상 그리고 고저차 5m 이상이면 경사지(자연 램프), 그 미만은 평지(인공 램프)' };
    var isSlopeSite = !!(terrGridOk && slopeCls.kind === 'slope');
    /* 자연 램프 계획 — 경사지에서만. 고측(지형이 높은 쪽) 외벽을 따라 층별 접안 레벨과 테라스를 계산 */
    function planNatRamp() {
      var gx = +(opts.terrain.dirX || 0), gz = +(opts.terrain.dirZ || 0), side;
      if (Math.abs(gx) >= Math.abs(gz)) side = gx >= 0 ? 'E' : 'W'; else side = gz >= 0 ? 'S' : 'N';
      var sideLabel = ({ N: '북측', S: '남측', E: '동측', W: '서측' })[side];
      var NS = 6, samples = [], i, t, edgeLen = 0;
      function edgeH(t2) {
        if (side === 'S') return terrRawAt(bx0 + (bx1 - bx0) * t2, bz1 + 2.5);
        if (side === 'N') return terrRawAt(bx0 + (bx1 - bx0) * t2, bz0 - 2.5);
        if (side === 'E') return terrRawAt(bx1 + 2.5, bz0 + (bz1 - bz0) * t2);
        return terrRawAt(bx0 - 2.5, bz0 + (bz1 - bz0) * t2);
      }
      for (i = 0; i < NS; i++) samples.push(edgeH((i + 0.5) / NS));
      samples.sort(function (a, b) { return a - b; });
      var hEdge = Math.round(samples[Math.floor(NS / 2)] * 10) / 10;
      var hEdgeMax = Math.round(samples[NS - 1] * 10) / 10, hEdgeMin = Math.round(samples[0] * 10) / 10;
      edgeLen = (side === 'S' || side === 'N') ? (bx1 - bx0) : (bz1 - bz0);
      var fl = [], main = null, k;
      for (k = 0; k < floorsAbove; k++) {
        var y = k * fh, diff = Math.round((hEdge - y) * 10) / 10;
        var access = '불가(인공 램프 필요)', ok = false;
        if (Math.abs(diff) <= 1.5) { access = '직결 접안'; ok = true; }
        else if (diff > 1.5 && diff <= fh * 1.2) { access = '절토 접안(' + fmt1(diff) + 'm)'; ok = true; }
        else if (diff < -1.5 && -diff <= fh * 0.9) { access = '성토 접안(+' + fmt1(-diff) + 'm)'; ok = true; }
        var rec = { floor: k + 1, y: y, diff: diff, access: access, ok: ok };
        fl.push(rec);
        if (ok && (!main || Math.abs(diff) < Math.abs(main.diff))) main = rec;
      }
      /* 테라스 — 고측 외벽에서 바깥으로 14m, 외벽 중간 폭(최대 24m). 바깥 끝은 자연 지반 표고에 맞춘 경사 */
      var depth = 14, halfW = Math.min(12, Math.max(4, edgeLen * 0.22));
      var th = null;
      if (main) {
        var yT = main.y, zOut, xOut, hOut;
        if (side === 'S') { xOut = cx; zOut = bz1 + depth; hOut = terrRawAt(xOut, zOut); th = { x0: cx - halfW, x1: cx + halfW, z0: bz1, z1: zOut, ya: yT, yb: clamp(hOut, yT - fh, yT + fh) }; }
        else if (side === 'N') { xOut = cx; zOut = bz0 - depth; hOut = terrRawAt(xOut, zOut); th = { x0: cx - halfW, x1: cx + halfW, z0: zOut, z1: bz0, ya: clamp(hOut, yT - fh, yT + fh), yb: yT }; }
        else if (side === 'E') { xOut = bx1 + depth; hOut = terrRawAt(xOut, cz); th = { x0: bx1, x1: xOut, z0: cz - halfW, z1: cz + halfW, ya: yT, yb: clamp(hOut, yT - fh, yT + fh) }; }
        else { xOut = bx0 - depth; hOut = terrRawAt(xOut, cz); th = { x0: xOut, x1: bx0, z0: cz - halfW, z1: cz + halfW, ya: clamp(hOut, yT - fh, yT + fh), yb: yT }; }
        th.baseY = Math.min(th.ya, th.yb) - 1.5;
      }
      var okFloors = fl.filter(function (f) { return f.ok; });
      var txtOk = okFloors.map(function (f) { return '지상 ' + f.floor + '층(+' + fmt1(f.y) + 'm) ' + f.access; }).join(' · ');
      var summary = '자연 램프 (경사지 단차 직결 접안 · ' + sideLabel + ' 고측 지형 표고 ' + (hEdge >= 0 ? '+' : '') + fmt1(hEdge) + 'm) · ' +
        (txtOk || '접안 가능 층 없음 — 인공 램프 또는 성토 램프 별도 검토 필요') +
        ' · 층별 접안 레벨 ' + fl.map(function (f) { return f.floor + 'F ' + (f.diff >= 0 ? '-' : '+') + fmt1(Math.abs(f.diff)) + 'm ' + (f.ok ? '가능' : '불가'); }).join(' / ');
      return { kind: 'natural', side: side, sideLabel: sideLabel, hEdge: hEdge, hEdgeMin: hEdgeMin, hEdgeMax: hEdgeMax, floors: fl, main: main, terrace: th, 
        rampAreaM2: main ? (depth * halfW * 2) : 0, summary: summary, txtOk: txtOk, label: main ? ('자연 램프 · 지상 ' + main.floor + '층(+' + fmt1(main.y) + 'm) 접안 · ' + sideLabel + ' 지형 ' + (hEdge >= 0 ? '+' : '') + fmt1(hEdge) + 'm') : '자연 램프 — 접안 가능 층 없음' };
    }
    var natRamp = (isSlopeSite && floorsAbove >= 1) ? planNatRamp() : null;
    if (natRamp && rampPlan) { rampPlan.above = null; rampPlan.feasibleAbove = false; }   /* 경사지 — 대형 인공 램프를 세우지 않는다 */
    var rampAboveOk = !!(rampPlan && rampPlan.above && rampPlan.above.feasible);
    var rampBelowOk = !!(rampPlan && rampPlan.basement && rampPlan.basement.feasible);
    var rHole = rampBelowOk ? rampPlan.basement.hole : null;
    /* 대지 도형(필지)이 있으면 도로·접안장·주차면 판을 도형 안으로 잘라(교집합) 도형 밖으로 넘치지 않게 — 반환: 놓았으면 true */
    function gplate(x0g, z0g, x1g, z1g, yg, mat) {
      if (siteShape) { var qg = polyInRect(siteShape.pts, x0g, z0g, x1g, z1g); if (!qg) return false; pPlate(P, 'site', 'G', qg, yg, mat); return true; }
      pPlate(P, 'site', 'G', rectPts(x0g, z0g, x1g, z1g), yg, mat); return true;
    }
    if (!terrOn) {
      if (siteShape) {
        pPlate(P, 'site', 'G', siteShape.pts, 0.02, 'grass');
        if (rHole) pPlate(P, 'site', 'G', rectPts(rHole.x0, rHole.z0, rHole.x1, rHole.z1), 0.026, 'road');   /* 지하 트렌치 개구부 표시 */
      } else {
        var hcut = false;
        if (rHole) {
          var hx0 = Math.max(inner.x0, rHole.x0), hx1 = Math.min(inner.x1, rHole.x1), hz0 = Math.max(inner.z0, rHole.z0), hz1 = Math.min(inner.z1, rHole.z1);
          if (hx1 > hx0 + 0.01 && hz1 > hz0 + 0.01) {
            hcut = true;
            if (hz0 > inner.z0 + 0.01) pPlate(P, 'site', 'G', rectPts(inner.x0, inner.z0, inner.x1, hz0), 0.02, 'grass');
            if (inner.z1 > hz1 + 0.01) pPlate(P, 'site', 'G', rectPts(inner.x0, hz1, inner.x1, inner.z1), 0.02, 'grass');
            if (hx0 > inner.x0 + 0.01) pPlate(P, 'site', 'G', rectPts(inner.x0, hz0, hx0, hz1), 0.02, 'grass');
            if (inner.x1 > hx1 + 0.01) pPlate(P, 'site', 'G', rectPts(hx1, hz0, inner.x1, hz1), 0.02, 'grass');
          }
        }
        if (!hcut) pPlate(P, 'site', 'G', rectPts(inner.x0, inner.z0, inner.x1, inner.z1), 0.02, 'grass');
      }
    }
    if (siteShape) pLine(P, 'site', 'G', siteShape.pts, true, 0.09, 0xd4a640, true);
    else pLine(P, 'site', 'G', rectPts(-S / 2, -S / 2, S / 2, S / 2), true, 0.09, 0xd4a640, true);
    /* 도로(남측 경계) */
    if (roadDepth >= 4) gplate(inner.x0, inner.z1 - roadDepth, inner.x1, inner.z1, 0.028, 'road');
    for (var rx = inner.x0 + 4; rx < inner.x1 - 6; rx += 8) P.push({ t: 'line', layer: 'site', fl: 'G', pts: [[rx, inner.z1 - roadDepth / 2], [rx + 4, inner.z1 - roadDepth / 2]], closed: false, y: 0.06, col: 0xe8df9a });

    /* 접안장(에이프런) — 도크 앞 야드 (측면 램프 띠와 겹치지 않게 건물 폭 ±1.5m) */
    if (yardAvail > 2) gplate(Math.max(inner.x0, bx0 - 1.5), bz1, Math.min(inner.x1, bx1 + 1.5), bz1 + Math.max(2, apDUse), 0.03, 'asphalt');

    /* ── 층 ── */
    var floors = [];
    for (var fi = 0; fi < floorsAbove; fi++) {
      var natAcc = !!(natRamp && natRamp.floors[fi] && natRamp.floors[fi].ok);
      var flUse = fi === 0 ? (temps + ' · 도크' + (rampAboveOk ? ' · 램프' : '') + (natAcc ? ' · 자연 램프 접안' : '')) : (temps + ' 랙' + (fi === 1 && rampAboveOk ? ' · 램프 진입' : '') + (natAcc ? ' · 자연 램프 접안' : ''));
      floors.push({ id: (fi + 1) + 'F', label: '지상 ' + (fi + 1) + '층', use: flUse, y: Math.round(fi * fh * 100) / 100, h: fh, ceiling: Math.min(clearH, Math.round((fh - 1.3) * 10) / 10) });
    }

    /* ── 외벽 · 지붕 — 필지 도형(fPoly)이 있으면 그 도형 외곽을 그대로 씁니다 ── */
    for (var wi = 0; wi < floors.length; wi++) {
      P.push({ t: 'wall', layer: 'shell', fl: floors[wi].id, pts: shellPts, closed: true, y0: floors[wi].y, h: fh, th: 0.45, cat: 'wall' });
    }
    if (fPoly) {
      pPlate(P, 'shell', floors[floors.length - 1].id, fPoly, topY, 'roof');
      pLine(P, 'shell', 'G', shellPts, true, topY + 0.03, 0xdfe6ee, false);
    } else {
      pBox(P, 'shell', floors[floors.length - 1].id, bx0 - 0.4, bz0 - 0.4, bx1 + 0.4, bz1 + 0.4, topY, 0.5, 'roof', 0x8c97a4);
    }
    /* 층 경계선 — 다층 매스에서 층수를 눈으로 셀 수 있게 (2027-01-01) */
    if (floorsAbove >= 2) {
      for (var bl = 1; bl < floorsAbove; bl++) pLine(P, 'shell', 'G', shellPts, true, bl * fh, 0x5f7085, false);
    }
    var roofW = bx1 - bx0, roofD = bz1 - bz0;
    if (Math.min(roofW, roofD) >= 20) pBox(P, 'shell', floors[floors.length - 1].id, bx0 + roofW * 0.12, bz0 + roofD * 0.16, bx0 + roofW * 0.12 + Math.min(12, roofW * 0.18), bz0 + roofD * 0.16 + Math.min(8, roofD * 0.12), topY + 0.5, 2.0, 'roofUnit', 0xa8b3be);

    /* ── 지하층 매스 (2027-01-01) — 층당 건축면적×0.92, 층고 3.6m, 지하 외곽선·외벽 포함 ── */
    if (floorsBelow > 0) {
      var bPoly = fPoly ? polyScale(fPoly, Math.sqrt(0.92)) : null;
      var bInset = B * (1 - Math.sqrt(0.92)) / 2;
      var bfx0 = bx0 + bInset, bfx1 = bx1 - bInset, bfz0 = bz0 + bInset, bfz1 = bz1 - bInset;
      for (var kb = 1; kb <= floorsBelow; kb++) {
        var by0 = -kb * 3.6;
        if (bPoly) {
          pPlate(P, 'structure', '1F', bPoly, by0 + 0.02, 'slab');
          P.push({ t: 'wall', layer: 'shell', fl: '1F', pts: bPoly, closed: true, y0: by0, h: 3.6, th: 0.35, cat: 'core' });
        } else {
          pPlate(P, 'structure', '1F', rectPts(bfx0, bfz0, bfx1, bfz1), by0 + 0.02, 'slab');
          pBox(P, 'structure', '1F', bfx0, bfz0, bfx1, bfz0 + 0.35, by0, 3.6, 'basementWall', 0x8d99a8);
          pBox(P, 'structure', '1F', bfx0, bfz1 - 0.35, bfx1, bfz1, by0, 3.6, 'basementWall', 0x8d99a8);
          pBox(P, 'structure', '1F', bfx0, bfz0, bfx0 + 0.35, bfz1, by0, 3.6, 'basementWall', 0x8d99a8);
          pBox(P, 'structure', '1F', bfx1 - 0.35, bfz0, bfx1, bfz1, by0, 3.6, 'basementWall', 0x8d99a8);
        }
      }
      pLine(P, 'site', 'G', bPoly || rectPts(bfx0, bfz0, bfx1, bfz1), true, 0.085, 0x3f6fa8, false);
    }

    /* ── 층별 내부: 상온/저온 구획 · 랙 · 기둥 · 사무동 · 코어 ── */
    var inX0 = bx0 + 0.7, inX1 = bx1 - 0.7, inZ0 = bz0 + 0.7, inZ1 = bz1 - 0.7;
    var inW = Math.max(1, inX1 - inX0);
    var coldLen = inW * coldRatio;
    var splitX = inX1 - coldLen;            /* 서쪽=상온, 동쪽=저온 */
    var racksZ = [], rzStep = 5.4;
    var rzN = Math.max(1, Math.min(9, Math.floor((inZ1 - inZ0 - 1.6) / rzStep)));
    var rzStart = inZ0 + ((inZ1 - inZ0) - (rzN - 1) * rzStep) / 2;
    for (var ri = 0; ri < rzN; ri++) racksZ.push(rzStart + ri * rzStep);
    var nx = clamp(Math.ceil(B / 13), 2, 8), nz = clamp(Math.ceil(B / 13), 2, 8);
    for (var fj = 0; fj < floors.length; fj++) {
      var F2 = floors[fj], FID = F2.id, FY = F2.y;
      if (fPoly) {
        /* 필지 도형 바닥판 — 건축면적 도형(fPoly)을 상온(서)·저온(동)으로 잘라 그대로 깝니다 */
        var dryPoly = null, coldPoly = null;
        if (coldLen > 1) { dryPoly = clipPolyHalf(fPoly, 0, splitX, true); coldPoly = clipPolyHalf(fPoly, 0, splitX, false); }
        else if (coldRatio >= 0.999) coldPoly = fPoly; else dryPoly = fPoly;
        if (dryPoly) pPlate(P, 'structure', FID, dryPoly, FY + 0.04, 'dry');
        if (coldPoly) pPlate(P, 'structure', FID, coldPoly, FY + 0.04, 'cold');
      } else {
        if (coldLen > 0.5) pPlate(P, 'structure', FID, rectPts(inX0, inZ0, splitX, inZ1), FY + 0.04, 'dry');
        if (coldLen > 0.5 && splitX < inX1 - 0.5) pPlate(P, 'structure', FID, rectPts(Math.max(inX0, splitX), inZ0, inX1, inZ1), FY + 0.04, 'cold');
        if (coldRatio <= 0.001) pPlate(P, 'structure', FID, rectPts(inX0, inZ0, inX1, inZ1), FY + 0.04, 'dry');
        if (coldRatio >= 0.999) pPlate(P, 'structure', FID, rectPts(inX0, inZ0, inX1, inZ1), FY + 0.04, 'cold');
      }
      if (coldLen > 0.5 && splitX > inX0 + 0.5 && splitX < inX1 - 0.5) {
        if (fPoly) {
          /* 칸막이는 도형 안 구간에만 — x=splitX 직선과 도형 변의 교차 z 를 구해 안쪽 구간에 선분 */
          var zInts = [], nn2 = fPoly.length;
          for (var ei = 0; ei < nn2; ei++) {
            var A2 = fPoly[ei], B3 = fPoly[(ei + 1) % nn2];
            if ((A2[0] - splitX) * (B3[0] - splitX) <= 0 && A2[0] !== B3[0]) {
              var t2 = (splitX - A2[0]) / (B3[0] - A2[0]);
              if (t2 >= 0 && t2 <= 1) zInts.push(A2[1] + (B3[1] - A2[1]) * t2);
            }
          }
          if (zInts.length >= 2) {
            zInts.sort(function (a, b) { return a - b; });
            var pzA = Math.max(zInts[0], bz0 + 1), pzB = Math.min(zInts[zInts.length - 1], bz1 - 1);
            if (pzB - pzA > 4) P.push({ t: 'wall', layer: 'shell', fl: FID, pts: [[splitX, pzA], [splitX, pzB]], closed: false, y0: FY, h: fh - 0.6, th: 0.3, cat: 'partition' });
          }
        } else P.push({ t: 'wall', layer: 'shell', fl: FID, pts: [[splitX, inZ0], [splitX, inZ1]], closed: false, y0: FY, h: fh - 0.6, th: 0.3, cat: 'partition' });
      }
      /* 랙 — 상온(주황) / 저온(파랑). 내부 램프 띠(램프코어·내부 직선)는 비운다 */
      var rhDry = Math.min(0.8 * fh, 8.2), rhCold = Math.min(0.72 * fh, 6.8);
      var rst = null;
      if (rampPlan && rampPlan.above && rampPlan.above.feasible && rampPlan.above.internalStrip) {
        var stR = rampPlan.above.internalStrip;
        if (stR.scope === 'all' || fj === 0) rst = stR;
      }
      for (var rk = 0; rk < racksZ.length; rk++) {
        var zc = racksZ[rk];
        var cutR = (rst && rst.side === 'east' && zc > rst.z0 - 1.2 && zc < rst.z1 + 1.2) ? rst.x0 - 1.0 : Infinity;
        var lo = inX0 + 1.2, hi = inX1 - 1.2;
        if (fPoly) { var sxr = polyScanX(fPoly, zc); if (!sxr) continue; lo = Math.max(lo, sxr[0] + 1.2); hi = Math.min(hi, sxr[1] - 1.2); }
        if (hi - lo < 2.0) continue;
        var spLo = clamp(splitX, lo, hi);
        if (spLo - lo > 1.0) {
          var dx1 = Math.min(spLo - 1.2, cutR);
          if (dx1 - lo > 1.0) pBox(P, 'structure', FID, lo, zc - 0.6, dx1, zc + 0.6, FY, rhDry, 'rackDry', 0xe08a2e);
        }
        if (hi - spLo > 1.0) {
          var cx0r = Math.min(hi - 1.6, spLo + 1.2), cx1r = Math.min(hi, cutR);
          if (cx1r - cx0r > 1.0) pBox(P, 'structure', FID, cx0r, zc - 0.6, cx1r, zc + 0.6, FY, rhCold, 'rackCold', 0x2f8fd6);
        }
      }
      /* 기둥 — 램프 띠 안 기둥·도형 밖 기둥은 제외 */
      for (var cxi = 0; cxi < nx; cxi++) for (var czi = 0; czi < nz; czi++) {
        var px = inX0 + (nx <= 1 ? 0 : inW * cxi / (nx - 1));
        var pz = inZ0 + (nz <= 1 ? 0 : (inZ1 - inZ0) * czi / (nz - 1));
        if (rst && px > rst.x0 - 0.6 && px < rst.x1 + 0.6 && pz > rst.z0 - 0.6 && pz < rst.z1 + 0.6) continue;
        if (fPoly && !pointInPoly(fPoly, px, pz)) continue;
        pBox(P, 'structure', FID, px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, FY, fh, 'column', 0xd3dae3);
      }
      /* 사무동(1층 남서 모서리) */
      if (fj === 0 && B >= 24) {
        var ow = Math.min(14, B * 0.16), od = Math.min(9, B * 0.16);
        if (!fPoly || (pointInPoly(fPoly, inX0 + 1, inZ1 - od + 1) && pointInPoly(fPoly, inX0 + ow - 1, inZ1 - 1))) {
          pPlate(P, 'structure', FID, rectPts(inX0, inZ1 - od, inX0 + ow, inZ1), FY + 0.06, 'office');
          pBox(P, 'structure', FID, inX0 + 0.3, inZ1 - od + 0.3, inX0 + ow - 0.3, inZ1 - 0.3, FY, Math.min(3.6, fh - 1), 'office', 0x86b6dc);
        }
      }
    }
    /* 코어(화물엘리베이터 · 계단) — 전 층 관통 */
    if (B >= 18) {
      var cw = Math.min(8, B * 0.1), cd = Math.min(6, B * 0.08);
      if (!fPoly || (pointInPoly(fPoly, -cw / 2, bz0 + 1.2) && pointInPoly(fPoly, cw / 2, bz0 + 1.2 + cd) && pointInPoly(fPoly, cw / 2, bz0 + 1.2) && pointInPoly(fPoly, -cw / 2, bz0 + 1.2 + cd))) pBox(P, 'structure', '1F', -cw / 2, bz0 + 1.2, cw / 2, bz0 + 1.2 + cd, 0, topY, 'core', 0x8d99a8);
    }

    /* ── 도크 · 캐노피 · 트럭 ── */
    var dockAssumed = false;
    var nd = num(sp.docks, 0);
    if (!(nd > 0)) {
      nd = clamp(Math.round(B / 15), 2, 14); dockAssumed = true;
    }
    nd = clamp(Math.round(nd), 0, 160);
    var pitchUse = Math.min(num(sp.dockPitch, 0) > 0 ? num(sp.dockPitch, 0) : 3.8, (B - 4) / Math.max(1, nd));
    var dockSpan0 = cx - (nd * pitchUse) / 2, dockSpan1 = cx + (nd * pitchUse) / 2;
    if (fPoly) {
      /* 필지 도형이 있으면 남측 외벽 도형 안 실제 폭에 도크를 맞춥니다 — 남측 10% 띠에서 가장 넓은 폭 */
      var dsx = null;
      for (var kz = 0; kz <= 5; kz++) {
        var zz = bz1 - (bz1 - bz0) * 0.02 * kz, s1 = polyScanX(fPoly, zz);
        if (s1 && (!dsx || (s1[1] - s1[0]) > (dsx[1] - dsx[0]))) dsx = s1;
      }
      if (dsx) {
        var dlen = Math.max(4, dsx[1] - dsx[0] - 1.0);
        pitchUse = Math.min(pitchUse, dlen / Math.max(1, nd));
        if (pitchUse < 2.6) { nd = Math.max(1, Math.floor(dlen / 2.6)); pitchUse = Math.min(num(sp.dockPitch, 0) > 0 ? num(sp.dockPitch, 0) : 3.8, dlen / Math.max(1, nd)); }
        var dc = (dsx[0] + dsx[1]) / 2; dockSpan0 = dc - (nd * pitchUse) / 2; dockSpan1 = dc + (nd * pitchUse) / 2;
      }
    }
    var bayW = Math.max(1.8, pitchUse * 0.74);
    for (var di = 0; di < nd; di++) {
      var dcx = dockSpan0 + pitchUse * (di + 0.5);
      pBox(P, 'dock', '1F', dcx - bayW / 2, bz1, dcx + bayW / 2, bz1 + 2.4, 0, 1.2, 'dockBay', 0x4a5568);
      pBox(P, 'dock', '1F', dcx - bayW * 0.34, bz1 + 0.3, dcx + bayW * 0.34, bz1 + 1.3, 1.2, 0.14, 'leveler', 0xb8c2cc);
    }
    if (nd > 0) {
      pBox(P, 'dock', '1F', dockSpan0 - 1.2, bz1, dockSpan1 + 1.2, bz1 + 3.4, Math.min(5.6, fh * 0.55), 0.4, 'canopy', 0x5a7ba0);
      var nTruck = Math.min(nd, 3);
      for (var ti = 0; ti < nTruck; ti++) {
        var tcx = dockSpan0 + pitchUse * (Math.round((nd - 1) * (ti + 0.5) / nTruck) + 0.5);
        pBox(P, 'dock', '1F', tcx - 1.25, bz1 + 2.6, tcx + 1.25, bz1 + Math.min(12, apDUse + 8), 0.95, 3.3, 'truckTrailer', 0xf1f4f7);
        var tcz = bz1 + Math.min(12, apDUse + 8);
        if (tcz + 2.8 <= inner.z1 - 1) pBox(P, 'dock', '1F', tcx - 1.2, tcz + 0.4, tcx + 1.2, tcz + 2.9, 0.65, 2.9, 'truckCab', 0x2f6fed);
      }
    }

    /* ── 차량 램프 (2027-01-01 자동 설계 결과 — 램프 flight·착지대·층 진입판) ── */
    function emitRampToPrims(ra) {
      if (!ra) return;
      for (var i = 0; i < ra.flights.length; i++) {
        var f = ra.flights[i];
        P.push({ t: 'rampFlight', layer: 'dock', fl: '1F', x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, ya: f.ya, yb: f.yb, kind: f.kind || 'ground', thick: f.thick, rail: f.rail, baseY: f.baseY, parapet: f.parapet });
        /* 고가 램프(인공 램프) 교각 — 9m 간격 기둥으로 하부 공간을 드러낸다 */
        if ((f.kind === 'elev') && Math.max(f.ya, f.yb) - (f.thick != null ? f.thick : 0.5) > 4) {
          var fLen = Math.sqrt((f.x1 - f.x0) * (f.x1 - f.x0) + (f.z1 - f.z0) * (f.z1 - f.z0));
          var nP = Math.max(2, Math.round(fLen / 9));
          var alongZ = Math.abs(f.z1 - f.z0) >= Math.abs(f.x1 - f.x0);
          for (var pi2 = 1; pi2 < nP; pi2++) {
            var tt = pi2 / nP, yTopP = f.yb + (f.ya - f.yb) * tt - (f.thick != null ? f.thick : 0.5);
            if (yTopP < 1.5) continue;
            if (alongZ) { var pzp = f.z0 + (f.z1 - f.z0) * tt; pBox(P, 'dock', '1F', (f.x0 + f.x1) / 2 - 0.35, pzp - 0.35, (f.x0 + f.x1) / 2 + 0.35, pzp + 0.35, 0, yTopP, 'rampDeck', 0x9aa5b0); }
            else { var pxp = f.x0 + (f.x1 - f.x0) * tt; pBox(P, 'dock', '1F', pxp - 0.35, (f.z0 + f.z1) / 2 - 0.35, pxp + 0.35, (f.z0 + f.z1) / 2 + 0.35, 0, yTopP, 'rampDeck', 0x9aa5b0); }
          }
        }
      }
      for (var j = 0; j < ra.landings.length; j++) {
        var LND = ra.landings[j];
        pBox(P, 'dock', '1F', LND.x0, LND.z0, LND.x1, LND.z1, LND.y - 0.38, 0.42, 'rampDeck', 0xb9c2cd);
      }
      for (var e = 0; e < ra.entries.length; e++) {
        var ENT = ra.entries[e];
        pBox(P, 'dock', '1F', ENT.x0, ENT.z0, ENT.x1, ENT.z1, ENT.y - 0.06, 0.18, 'rampDeck', 0xc4ccd6);
      }
      for (var lb = 0; lb < ra.labels.length; lb++) {
        var LB = ra.labels[lb];
        pLabel(P, '1F', LB.x, LB.z, LB.y, LB.text, 'yard');
      }
      /* 곡선·나선 리본 데크 · 차선/화살표 마킹 · 파라펫 레일 (2027-01-02) */
      var rbs = ra.ribbons || [], mks = ra.marks || [], ars = ra.arrows || [], rls = ra.rails || [];
      for (var rb = 0; rb < rbs.length; rb++) {
        var RR = rbs[rb];
        P.push({ t: 'rampRibbon', layer: 'dock', fl: '1F', pts: RR.pts, w: RR.w, kind: RR.kind || 'elev', thick: RR.thick, baseY: RR.baseY, parapet: RR.parapet, parapetSide: RR.parapetSide, center: RR.center, col: RR.col });
      }
      for (var mk = 0; mk < mks.length; mk++) {
        var MK = mks[mk];
        P.push({ t: 'rampMark', layer: 'dock', fl: '1F', pts: MK.pts, w: MK.w, col: MK.col, lat: MK.lat || 0, dashed: !!MK.dashed, dash: MK.dash, yOff: MK.yOff });
      }
      for (var ar = 0; ar < ars.length; ar++) {
        var AR = ars[ar];
        P.push({ t: 'rampArrow', layer: 'dock', fl: '1F', x: AR.x, z: AR.z, y: AR.y, dx: AR.dx, dz: AR.dz, len: AR.len, w: AR.w, col: AR.col });
      }
      for (var rl = 0; rl < rls.length; rl++) {
        var RL = rls[rl];
        if (RL.kind === 'col') pBox(P, 'dock', '1F', RL.x0, RL.z0, RL.x1, RL.z1, RL.y, RL.h, 'rampDeck', 0x9aa5b0);
        else pBox(P, 'dock', '1F', RL.x0, RL.z0, RL.x1, RL.z1, RL.y, RL.h, 'parapet', 0xd2d8df);
      }
    }
    /* 자연 램프(경사지) — 층별 접안 레벨 표시와 테라스(절토·성토 단차 직결) */
    if (natRamp) {
      if (natRamp.terrace) {
        var TR = natRamp.terrace;
        P.push({ t: 'rampFlight', layer: 'dock', fl: '1F', x0: TR.x0, x1: TR.x1, z0: TR.z0, z1: TR.z1, ya: TR.ya, yb: TR.yb, kind: 'ground', baseY: TR.baseY });
      }
      for (var nf = 0; nf < natRamp.floors.length; nf++) {
        var NFF = natRamp.floors[nf];
        if (!NFF.ok) continue;
        var lx2 = cx, lz2 = cz;
        if (natRamp.side === 'S') lz2 = bz1 + 1.4; else if (natRamp.side === 'N') lz2 = bz0 - 1.4; else if (natRamp.side === 'E') lx2 = bx1 + 1.4; else lx2 = bx0 - 1.4;
        pLabel(P, '1F', lx2, lz2, NFF.y + 2.2, '자연 접안 ' + NFF.floor + 'F +' + fmt1(NFF.y) + 'm · ' + NFF.access, nf === 0 ? 'yard' : 'dock');
      }
      if (natRamp.main) pLabel(P, '1F', cx, cz, Math.max(4, topY + 5), natRamp.label, 'zone');
    }
    if (rampPlan) {
      if (rampPlan.above && rampPlan.above.feasible) emitRampToPrims(rampPlan.above);
      else if (rampPlan.above) pLabel(P, '1F', cx, cz, Math.max(6, topY * 0.5 + 4), rampPlan.above.typeLabel, 'zone');
      if (rampPlan.basement && rampPlan.basement.feasible) emitRampToPrims(rampPlan.basement);
      else if (rampPlan.basement) pLabel(P, '1F', cx, bz1 + 3, 3.2, rampPlan.basement.typeLabel, 'zone');
      /* 스파이럴 램프 1F 진입 차도(야드 → 나선 시작점) */
      if (rampPlan.above && rampPlan.above.feasible && rampPlan.above.entryLane) {
        var ELN = rampPlan.above.entryLane;
        gplate(ELN.x0, ELN.z0, ELN.x1, ELN.z1, 0.031, 'asphalt');
      }
    }
    /* 1층 평면 접안 — 진입 램프(진입 레인): 도로 → 도크 앞 평면 진입로에 차선·화살표 (2027-01-02) */
    var entryLanePlan = null;
    if (!rampNeeded && nd > 0 && yardAvail > 4) {
      var elW = Math.min(num(sp.rampWidth, 0) > 0 ? num(sp.rampWidth, 0) : 9.0, Math.max(4, pitchUse * 2));
      var elCx = cx;
      var elZ1 = bz1 + 2.0;
      var elZ0 = Math.max(elZ1 + 1.5, inner.z1 - roadDepth - 0.2);
      var elX0 = elCx - elW / 2, elX1 = elCx + elW / 2;
      entryLanePlan = { x0: elX0, x1: elX1, z0: elZ0, z1: elZ1, w: elW };
      P.push({ t: 'rampMark', layer: 'dock', fl: '1F', pts: [{ x: elX0 + 0.4, z: elZ0, y: 0.031 }, { x: elX0 + 0.4, z: elZ1, y: 0.031 }], w: 0.16, col: 0xf3f6fa });
      P.push({ t: 'rampMark', layer: 'dock', fl: '1F', pts: [{ x: elX1 - 0.4, z: elZ0, y: 0.031 }, { x: elX1 - 0.4, z: elZ1, y: 0.031 }], w: 0.16, col: 0xf3f6fa });
      P.push({ t: 'rampMark', layer: 'dock', fl: '1F', pts: [{ x: elCx, z: elZ0, y: 0.031 }, { x: elCx, z: elZ1, y: 0.031 }], w: 0.14, col: 0xf2c84b, dashed: true, dash: [3, 3] });
      for (var eaz = elZ0 + 6; eaz < elZ1 - 3; eaz += 13) {
        P.push({ t: 'rampArrow', layer: 'dock', fl: '1F', x: elCx + elW * 0.25, z: eaz, y: 0.031, dx: 0, dz: -1, len: 4.2, w: 1.7, col: 0xffffff });
        P.push({ t: 'rampArrow', layer: 'dock', fl: '1F', x: elCx - elW * 0.25, z: eaz, y: 0.031, dx: 0, dz: 1, len: 4.2, w: 1.7, col: 0xffc94a });
      }
      pLabel(P, '1F', elCx, (elZ0 + elZ1) / 2, 1.4, '1F 진입 램프(평면 접안) · 폭 ' + fmt1(elW) + 'm', 'yard');
    }

    /* ── 주차 (법정 주차대수) ── */
    var parkAssumed = false;
    var parkSlots = num(sp.parkSlots, 0);
    if (!(parkSlots > 0)) {
      parkSlots = Math.max(1, Math.floor((gfaM2) / 400)); parkAssumed = true;
    }
    var drawSlots = Math.min(48, Math.round(parkSlots));
    var slotL = 5.2, slotW = 2.6, stepZ = 2.9;
    /* 램프·트렌치가 쓰는 자리는 주차면을 건너뛰고 양측 여유 공간에 다시 채운다 */
    var occRects = [];
    if (rampPlan) {
      var rr = [].concat((rampPlan.above && rampPlan.above.feasible) ? rampPlan.above.rects : [], (rampPlan.basement && rampPlan.basement.feasible) ? rampPlan.basement.rects : []);
      for (var oi = 0; oi < rr.length; oi++) occRects.push({ x0: rr[oi].x0 - 0.6, x1: rr[oi].x1 + 0.6, z0: rr[oi].z0 - 0.6, z1: rr[oi].z1 + 0.6 });
    }
    function hitOcc(x0, z0, x1, z1) {
      for (var k = 0; k < occRects.length; k++) { var R = occRects[k]; if (x0 < R.x1 && x1 > R.x0 && z0 < R.z1 && z1 > R.z0) return true; }
      return false;
    }
    var stripW = S / 2 - margin - (bx1 + 2.5);
    var parkRects = 0;
    if (drawSlots > 0 && stripW >= 3.2) {
      var pz0 = inner.z0 + 1, pz1 = inner.z1 - slotL - 1;
      var perCol = Math.max(1, Math.floor((pz1 - pz0) / stepZ));
      var sides = ['east', 'west'];
      for (var si2 = 0; si2 < sides.length && parkRects < drawSlots; si2++) {
        var psd = sides[si2];
        var pxs = psd === 'east' ? (bx1 + 2.6) : (bx0 - 2.6 - slotW);
        for (var pi = 0; pi < drawSlots * 2 && parkRects < drawSlots; pi++) {
          var pzz = pz0 + (pi % perCol) * stepZ;
          var row = Math.floor(pi / perCol);
          var pxx = psd === 'east' ? (pxs + row * (slotW + 0.25)) : (pxs - row * (slotW + 0.25));
          if (psd === 'east' ? (pxx + slotW > inner.x1) : (pxx < inner.x0)) break;
          if (pzz + slotL > inner.z1 - 1) continue;
          if (hitOcc(pxx, pzz, pxx + slotW, pzz + slotL)) continue;
          if (gplate(pxx, pzz, pxx + slotW, pzz + slotL, 0.036, 'parkSlot')) parkRects++;
        }
      }
    }
    if (drawSlots > 0 && parkRects < Math.min(drawSlots, 24) && yardAvail > apDUse + 8) {
      /* 남측 야드 뒤쪽 가로 주차 */
      var yStart = z1 + apDUse + 2.5;
      var perRow = Math.max(1, Math.floor((Math.min(inner.x1, x1 + 6) - Math.max(inner.x0, x0 - 6)) / (slotW + 0.25)));
      for (var pj = parkRects; pj < drawSlots; pj++) {
        var idx2 = pj - parkRects;
        var col = idx2 % perRow, row2 = Math.floor(idx2 / perRow);
        var qx = Math.max(inner.x0, x0 - 6) + col * (slotW + 0.25);
        var qz = yStart + row2 * (slotL + 0.8);
        if (qz + slotL > inner.z1 - (roadDepth >= 4 ? roadDepth + 1 : 1)) break;
        if (hitOcc(qx, qz, qx + slotW, qz + slotL)) continue;
        if (gplate(qx, qz, qx + slotW, qz + slotL, 0.036, 'parkSlot')) parkRects++;
      }
    }

    /* ── 라벨 ── */
    var gfaPy = gfaM2 / 3.305785;
    pLabel(P, '1F', cx, cz, 1.8, name.length > 16 ? name.slice(0, 16) + '…' : name, 'zone');
    pLabel(P, '1F', cx, cz, floorsAbove > 1 ? topY / 2 : 4.4, '지상 ' + floorsAbove + '층 · 연면적 ' + fmt0(gfaPy) + '평', 'zone');
    if (floorsBelow > 0) pLabel(P, '1F', cx, bz1 - Math.min(6, B * 0.1), 4.8, '지하 ' + floorsBelow + '층 · 건축면적×0.92', 'yard');
    if (nd > 0) pLabel(P, '1F', cx, bz1 + 2.2, Math.min(5.6, fh * 0.55) + 1.6, '도크 ' + nd + '개' + (dockAssumed ? ' (가정)' : '') + ' · 접안장 ' + fmt1(apDUse) + 'm', 'dock');
    if (parkSlots > 0) pLabel(P, '1F', Math.min(inner.x1 - 4, bx1 + 4), inner.z0 + Math.max(3, B * 0.25), 1.6, '법정 주차 ' + fmt0(parkSlots) + '대', 'yard');

    /* ── 지형(DEM 격자 · 수동 보정) — 실제 표고 비율의 지형 메시 + 등고선 ── */
    var dhMax = 0, terrRec = null, terrMinY = 0, cutMax = 0, fillMax = 0;
    if (terrOn) {
      var tn = +opts.terrain.n, tspan = +opts.terrain.span || 240, ths = opts.terrain.hs.slice();
      var E = Math.max(S * 0.8, tspan * 0.62);
      var padR = {
        x0: Math.max(inner.x0, bx0 - 1.5), z0: Math.max(inner.z0, bz0 - 1.5),
        x1: Math.min(inner.x1, bx1 + 1.5), z1: Math.min(inner.z1, bz1 + Math.max(6, apDUse + 2) + 1.5)
      };   /* 패드 평탄화는 건물+접안장만 — 측면 램프·트렌치 부지는 자연지반 표고를 그대로 쓴다 */
      dhMax = Math.round((+opts.terrain.dh || 0) * 10) / 10;
      var hsMin = 0, hsMax = 0, imax = 0, imin = 0;
      for (var hi = 0; hi < ths.length; hi++) { if (ths[hi] < hsMin) { hsMin = ths[hi]; imin = hi; } if (ths[hi] > hsMax) { hsMax = ths[hi]; imax = hi; } }
      terrMinY = Math.round(hsMin * 10) / 10; cutMax = Math.round(hsMax * 10) / 10; fillMax = Math.round(-hsMin * 10) / 10;
      var tgx0 = -tspan / 2, tgz0 = -tspan / 2, tgs = tspan / (tn - 1);
      P.push({ t: 'terrain', layer: 'terrain', fl: 'G', E: E, gx0: tgx0, gz0: tgz0, gs: tgs, n: tn, hs: ths, pad: padR, dhMax: Math.max(0.5, dhMax), contourStep: contourStepFor(dhMax), hole: rHole ? { x0: rHole.x0, x1: rHole.x1, z0: rHole.z0, z1: rHole.z1 } : null });
      var isDem = opts.terrain.src === 'dem';
      terrRec = { src: opts.terrain.src || 'manual', provider: opts.terrain.provider || '', providerLabel: opts.terrain.providerLabel || '', resolutionM: opts.terrain.resolutionM || 0, dh: dhMax, slopePct: +opts.terrain.slopePct || 0, minElev: opts.terrain.minElev, maxElev: opts.terrain.maxElev, meanElev: opts.terrain.meanElev, contourStep: contourStepFor(dhMax) };
      /* 절토/성토 라벨 — 격자에서 가장 높은 점·가장 낮은 점 */
      var maxC = imax % tn, maxR = Math.floor(imax / tn), minC = imin % tn, minR = Math.floor(imin / tn);
      var lxp = tgx0 + maxC * tgs, lzp = tgz0 + maxR * tgs;
      var lxn = tgx0 + minC * tgs, lzn = tgz0 + minR * tgs;
      if (hsMax > 0.3 && !inPad({ pad: padR }, lxp, lzp)) pLabel(P, '1F', lxp * 0.92, lzp * 0.92, Math.abs(hsMax) + 3.5, '절토(자연지반 높음) +' + fmt1(Math.abs(hsMax)) + 'm', 'yard');
      if (hsMin < -0.3 && !inPad({ pad: padR }, lxn, lzn)) pLabel(P, '1F', lxn * 0.92, lzn * 0.92, 3.5, '성토(채움) −' + fmt1(Math.abs(hsMin)) + 'm', 'yard');
    }

    /* 원본 도면(plan) 레이어 — 1F 프리미티브에서 합성한 도면선 */
    var segs = synthPlanLines(P.filter(function (pp) { return pp.fl === '1F' || pp.fl === 'G'; }));
    if (segs.length) P.push({ t: 'lines', layer: 'plan', fl: 'G', segs: segs, y: 0.065, col: 0x7fb2e0 });

    var basementM2 = num(sp.basementM2, 0) > 0 ? num(sp.basementM2, 0) : (floorsBelow > 0 ? footprintM2 * 0.92 * floorsBelow : 0);
    var totalH = topY + 0.5;
    var truthWord = origin === 'mass' ? '추정(개략 설계 스펙 기반 · 실제 CAD 아님)' : '추정(물건 스펙 기반 · 실제 CAD 아님)';

    /* 배지 — 대지 · 용도지역 · 건폐율 · 허용 용적률 · 층수 */
    var badges = [];
    var zt0 = String(sp.zoneName || '').trim();
    var zoneTxt = zt0 ? (/지역|지구|구역|용지|관리/.test(zt0) ? zt0 : zt0 + '지역') : '용도지역 미확인';
    var b5 = [];
    if (origin !== 'mass' && gfaM2 > 0) b5.push('연면적 ' + fmt0(gfaM2 / 3.305785) + '평');
    if (landM2 > 0) b5.push('대지 ' + fmt0(landM2 / 3.305785) + '평');
    if (zt0) b5.push(zoneTxt);
    if (bcr != null && bcr > 0) b5.push('건폐율 ' + fmt1(bcr) + '%');
    if (far != null && far > 0) b5.push((mode === 'input' ? '허용 용적률 ' : '적용 용적률 ') + fmt1(far) + '%');
    b5.push('지상 ' + floorsAbove + '층' + (floorsBelow ? ' / 지하 ' + floorsBelow + '층' : ''));
    badges.push(b5.join(' · '));
    /* 토지 형상 — 필지 도형이 있으면 그 모양을 건축면적에 맞게 축소한 도형이 건물 외곽 */
    if (fPoly) badges.push('토지 형상: 필지 도형(' + siteShape.n + '각 · ' + fmt0(siteShape.area / 3.305785) + '평) 기준 — 건축면적 도형은 필지 도형의 ' + fmt1(footScale * 100) + '% 축소(건폐율 ' + fmt1(footprintM2 / landM2 * 100) + '%)' + (sp.parcelFull === false ? ' · 필지 도형이 대지 일부일 수 있음' : ''));
    else badges.push('토지 형상: 필지 미확인·추정 형상(직사각형 ' + fmt1(Math.sqrt(footprintM2)) + 'm × ' + fmt1(Math.sqrt(footprintM2)) + 'm)');
    /* 지형 */
    var terrBadge = '';
    if (opts.terrain && opts.terrain.src === 'dem') {
      var srcLab = opts.terrain.providerLabel || '공개 DEM';
      var resLab = opts.terrain.resolutionM ? (' · ' + fmt1(opts.terrain.resolutionM) + 'm 격자') : '';
      if (opts.terrain.dh > 0.15) {
        terrBadge = '지형: 추정(' + srcLab + resLab + ' 해발 ' + fmt1(opts.terrain.minElev) + '~' + fmt1(opts.terrain.maxElev) + 'm · 고저차 ' + fmt1(opts.terrain.dh) + 'm · 평균 경사 ' + fmt1(opts.terrain.slopePct) + '% · 실측 측량 아님)';
      } else {
        terrBadge = '지형: 확인(' + srcLab + resLab + ' 평지 · 해발 ' + fmt1(opts.terrain.meanElev) + 'm · 고저차 ' + fmt1(opts.terrain.dh) + 'm · 실측 측량 아님)';
      }
    } else if (opts.terrain && opts.terrain.src === 'manual' && opts.terrain.dh >= 0.15) {
      terrBadge = '지형: 수동 보정(경사 ' + fmt1(opts.terrain.slopePct) + '% 가정 · 고저차 약 ' + fmt1(opts.terrain.dh) + 'm)';
    } else if (opts.terrain && opts.terrain.state === 'manualzero') {
      terrBadge = '지형: 수동 보정(평지 지정 · 표고 미확인) · 램프는 표고 미확인·평지 가정';
    } else if (opts.terrain && opts.terrain.state === 'loading') {
      terrBadge = '지형: 표고 확인 중… · 램프는 표고 미확인·평지 가정(조회 전)';
    } else if (opts.terrain && opts.terrain.state === 'fail') {
      terrBadge = '지형: 표고 미확인·평지 가정(DEM 조회 실패 — 램프 진입부 0m 가정)';
    } else if (opts.terrain && opts.terrain.state === 'nocoord') {
      terrBadge = '지형: 표고 미확인·평지 가정(좌표 없음 — 램프 진입부 0m 가정)';
    } else {
      terrBadge = '지형: 표고 미확인·평지 가정(DEM 미조회 — 램프 진입부 0m 가정)';
    }
    if (rampPlan && groundKnown && (opts.terrain && (opts.terrain.src === 'dem' || opts.terrain.src === 'manual' || opts.terrain.state === 'manualzero'))) {
      var sgnEnt = function (v) { return (v > 0 ? '+' : '') + fmt1(v) + 'm'; };
      terrBadge += ' · 램프 진입부 표고 서 ' + sgnEnt(entW) + '·동 ' + sgnEnt(entE) + ' 반영';
    }
    badges.push(terrBadge);
    if (terrRec) badges.push('기준 GL = 대지 평균 표고(해발 ' + fmt1(opts.terrain.meanElev) + 'm) · 절토 최대 +' + fmt1(cutMax) + 'm · 성토 최대 −' + fmt1(fillMax) + 'm · 옹벽 ' + fmt1(Math.max(cutMax, fillMax)) + 'm(가정)');
    /* 설비 */
    var eq = [];
    if (nd > 0) eq.push('도크 ' + nd + '개' + (dockAssumed ? '(가정)' : ''));
    eq.push('접안장 ' + fmt1(apDUse) + 'm');
    if (natRamp) eq.push('램프 자연(경사지 단차 직결 접안 · ' + natRamp.sideLabel + ' 고측)');
    if (rampNeeded && rampPlan) {
      var eqShort = { 'ext-straight': '외부직선', 'int-straight': '내부직선', 'ext-switch': '외부헤어핀', 'int-switch': '내부헤어핀', 'ext-spiral': '외부스파이럴' };
      if (rampPlan.above && rampPlan.above.feasible) eq.push('램프 ' + (eqShort[rampPlan.above.type] || '') + ' ' + rampPlan.runLen + 'm(1:' + rampPlan.ratio + ')');
      else if (rampPlan.above) eq.push('램프 배치 불가(소요 ' + rampPlan.runLen + 'm)');
      if (rampPlan.basement) eq.push(rampPlan.basement.feasible ? ('지하램프 ' + rampPlan.basement.runLen + 'm') : '지하램프 배치 불가');
    }
    if (parkSlots > 0) eq.push('주차 ' + fmt0(parkSlots) + '대' + (parkAssumed ? '(가정)' : ''));
    eq.push(temps + (temp === '복합' ? ' ' + Math.round(coldRatio * 100) + ':' + Math.round((1 - coldRatio) * 100) : ''));
    badges.push(eq.join(' · '));

    var infoRows = [];
    function IR(k, v) { if (v) infoRows.push([k, v]); }
    IR('대지면적', landM2 > 0 ? fmt0(landM2 / 3.305785) + '평 (' + fmt0(landM2) + '㎡)' + (sp.parcel && Math.abs((sp.parcel.areaM2 || 0) - landM2) > 1 ? ' · 연속지적도 필지 ' + fmt0(sp.parcel.areaM2) + '㎡' : '') : (siteAssumed ? '미확인 — 건축면적의 2.2배 정방형 가정' : '미확인'));
    if (siteShape) IR('대지 경계', '연속지적도 필지 도형 반영 · ' + siteShape.n + '각형 · 도형 면적 ' + fmt0(siteShape.area) + '㎡(' + fmt0(siteShape.area / 3.305785) + '평)' + (fPoly ? ' · 건축면적 도형 = 필지 도형 ' + fmt1(footScale * 100) + '% 축소(모양 유지)' : '') + (sp.parcelFull === false ? ' · 이 도형은 대지 일부(다필지)일 수 있음' : ''));
    else IR('대지 경계', '필지 미확인·추정 형상 — 필지 도형이 없어 직사각형으로 가정');
    IR('용도지역', sp.zoneName ? sp.zoneName : '미확인');
    IR('허용 건폐율', bcr != null && bcr > 0 ? fmt1(bcr) + '% · 한도 건축면적 ' + fmt0(landM2 * bcr / 100) + '㎡(' + fmt0(landM2 * bcr / 100 / 3.305785) + '평) · ' + (sp.bcrSrc || (mode === 'input' ? '입력값' : '비교 프리셋')) + (sp.bcrGrade ? ' · ' + sp.bcrGrade : '') : '미확인');
    IR('허용 용적률', far != null && far > 0 ? fmt1(far) + '% · 한도 지상연면적 ' + fmt0(landM2 * far / 100) + '㎡(' + fmt0(landM2 * far / 100 / 3.305785) + '평) · ' + (sp.farSrc || (mode === 'input' ? '입력값' : '비교 프리셋')) + (sp.farGrade ? ' · ' + sp.farGrade : '') : '미확인');
    IR('적용 건축면적', fmt0(footprintM2) + '㎡ (' + fmt0(footprintM2 / 3.305785) + '평)' + (landM2 > 0 ? ' · 건폐율 ' + fmt1(footprintM2 / landM2 * 100) + '%' + (bcr > 0 ? ' ≤ 허용 ' + fmt1(bcr) + '% ✓' : '') : ''));
    IR('적용 지상연면적', fmt0(gfaM2) + '㎡ (' + fmt0(gfaM2 / 3.305785) + '평)' + (landM2 > 0 ? ' · 용적률 ' + fmt1(gfaM2 / landM2 * 100) + '%' + (far > 0 ? ' ≤ 허용 ' + fmt1(far) + '% ✓' : '') : '') + ' · 지상 ' + floorsAbove + '층 × 층바닥 ' + fmt0(footprintM2) + '㎡(모델 바닥면적)' + (gfaDbM2 > 0 && Math.abs(gfaDbM2 - gfaM2) > 1 ? ' · DB 연면적 ' + fmt0(gfaDbM2) + '㎡와 다자 — 설계 적용값 사용' : ''));
    if (sp.envelope && sp.envelope.notes && sp.envelope.notes.length) IR('용적률·건폐율 조정', sp.envelope.notes.join(' / '));
    if (floorsBelow > 0) IR('지하 층수', floorsBelow + '층 · 지하 연면적 ' + fmt0(basementM2 / 3.305785) + '평 (' + fmt0(basementM2) + '㎡)');
    IR('층고·유효고', '층고 ' + fmt1(fh) + 'm · 유효고 ' + fmt1(clearH) + 'm' + (Math.abs(clearH - clearHRaw) > 0.15 ? ' (스펙 유효고 ' + fmt1(clearHRaw) + 'm)' : '') + ' — 유효고 = 층고 − 1.3m 가정');
    IR('상온 / 저온', temps + (temp === '복합' ? ' (' + Math.round(coldRatio * 100) + '% 저온)' : ''));
    IR('도크', nd > 0 ? nd + '개' + (dockAssumed ? ' (가정 — 스펙 미기재)' : '') + ' · 피치 ' + fmt1(pitchUse) + 'm' : '미확인');
    IR('접안장(에이프런)', fmt1(apDUse) + 'm' + (apD > apDUse + 0.5 ? ' (계산 ' + fmt1(apD) + 'm · 야드 여유 ' + fmt1(yardAvail) + 'm로 제한)' : ''));
    if (!rampNeeded || !rampPlan) {
      if (!natRamp) {
        IR('차량 램프', '불필요(지상 1층 평면 접안)');
        if (entryLanePlan) IR('1F 진입 램프', '평면 접안 — 진입 레인 폭 ' + fmt1(entryLanePlan.w) + 'm · 경사 0%(평지) · 도크 ' + nd + '개·에이프런 ' + fmt1(apDUse) + 'm');
      }
    }
    if (natRamp) {
      IR('램프 유형', natRamp.summary);
    } else if (rampNeeded && rampPlan) {
      if (rampPlan.above && rampPlan.above.feasible) IR('차량 램프', rampPlan.above.summary);
      else if (rampPlan.above) IR('차량 램프', rampPlan.above.typeLabel + ' · ' + rampPlan.above.reason);
    }
    if (rampNeeded && rampPlan) {
      if (rampPlan.basement) IR('지하 램프', rampPlan.basement.feasible ? rampPlan.basement.summary : (rampPlan.basement.typeLabel + ' · ' + rampPlan.basement.reason));
      if (rampPlan.warnings && rampPlan.warnings.length) IR('램프 검증', rampPlan.warnings.join(' · '));
      if (!natRamp) {
        var sgnE = function (v) { return (v > 0 ? '+' : '') + fmt1(v) + 'm'; };
        var rampBaseTxt = '기준 경사 ' + fmt1(rampPlan.slopePct) + '%(1:' + Math.round(100 / rampPlan.slopePct) + ') · 적용 경사 ' + fmt1(rampPlan.slopeActual) + '% · 폭 ' + fmt1(rampPlan.width) + 'm';
        if (rampPlan.above && rampPlan.above.type && (rampPlan.above.type.indexOf('switch') >= 0 || rampPlan.above.type.indexOf('spiral') >= 0)) rampBaseTxt += '(2차선 ' + fmt1(rampPlan.swW) + 'm)';
        rampBaseTxt += ' · 착지대 ' + fmt1(rampPlan.landL) + 'm · ';
        if (groundKnown) rampBaseTxt += '진입부 표고 서 ' + sgnE(entW) + '·동 ' + sgnE(entE) + '(1F 바닥 0m 기준 DEM)';
        else rampBaseTxt += '진입부 표고 미확인·평지 가정(0m)';
        IR('램프 기준', rampBaseTxt);
        var RS0 = (global.NBL_3DSPEC && NBL_3DSPEC.RAMP_STD) || null;
        IR('램프 설계 기준', '일반 ' + (RS0 ? RS0.slopeRecMin : 6) + '~' + (RS0 ? RS0.slopeRecMax : 8) + '% 권장 · ' + (RS0 ? RS0.slopeMax : 10) + '% 내외 상한(대형 화물차 5t·11t·트레일러) · 유효폭 9.0m(편도 7.5+여유 1.5) · 착지대 ' + fmt1(rampPlan.landL) + 'm 평탄 · 회차 R ' + (RS0 ? RS0.turningRadius : 15) + 'm(트레일러 외측 · 추정) — NBL 자체 추정 기준, 인허가 설계 기준 아님');
      }
    }
    /* 램프 유형 분기 근거 · 점유면적(개략) */
    IR('램프 유형 기준', slopeCls ? slopeCls.basis + (terrGridOk ? ' · 이 대지: 고저차 ' + fmt1(slopeCls.dh) + 'm · 평균 경사 ' + fmt1(slopeCls.slopePct) + '% → ' + (isSlopeSite ? '경사지(자연 램프)' : '평지(인공 램프)') : ' · 이 대지: 표고 미확인 → 평지 가정(인공 램프)') : '');
    (function () {
      var occ = 0;
      if (natRamp) occ = natRamp.rampAreaM2;
      else if (rampPlan && rampPlan.above && rampPlan.above.feasible && rampPlan.above.rects) {
        for (var oi = 0; oi < rampPlan.above.rects.length; oi++) { var R = rampPlan.above.rects[oi]; occ += Math.max(0, R.x1 - R.x0) * Math.max(0, R.z1 - R.z0); }
      }
      if (occ > 0) IR('램프 점유면적(개략)', fmt0(occ) + '㎡ (' + fmt0(occ / 3.305785) + '평 · 대지의 ' + fmt1(occ / Math.max(1, landM2) * 100) + '%) · ' + (natRamp ? '자연 램프 테라스 직결 접안 면적(가정)' : '외부 인공 램프 띠·착지대 footprint(추정)'));
    })();
    if (terrRec) IR('기준 GL · 절·성토', 'GL = 대지 표고 평균(해발 ' + fmt1(opts.terrain.meanElev) + 'm) 기준 1F 바닥 0m · 최대 절토 +' + fmt1(cutMax) + 'm · 최대 성토 −' + fmt1(fillMax) + 'm · 건물+접안장 패드 평탄화 · 옹벽 최대 ' + fmt1(Math.max(cutMax, fillMax)) + 'm(가정)');
    IR('법정 주차', fmt0(parkSlots) + '대' + (parkAssumed ? ' (가정 — 400㎡당 1대)' : '') + ' · 3D 도식 ' + parkRects + '면');
    var terrInfoTxt;
    if (terrRec) {
      var tSrcTxt = (terrRec.src === 'dem') ? ('DEM(' + (terrRec.providerLabel || terrRec.provider || '공개 DEM') + (terrRec.resolutionM ? ' ' + fmt1(terrRec.resolutionM) + 'm' : '') + ')') : '수동 보정';
      terrInfoTxt = tSrcTxt + ' · 해발 ' + (terrRec.minElev != null && isFinite(terrRec.minElev) ? fmt1(terrRec.minElev) + '~' + fmt1(terrRec.maxElev) + 'm' : '—') + ' · 고저차 ' + fmt1(terrRec.dh) + 'm · 평균 경사 ' + fmt1(terrRec.slopePct) + '% · 등고선 ' + fmt1(terrRec.contourStep) + 'm 간격(가정) · 실측 측량 아님 · 램프 진입부 표고 반영';
    } else if (opts.terrain && opts.terrain.src === 'dem') {
      terrInfoTxt = 'DEM(' + (opts.terrain.providerLabel || '공개 DEM') + ') 평지 · 해발 ' + fmt1(opts.terrain.meanElev) + 'm · 고저차 ' + fmt1(opts.terrain.dh) + 'm · 램프 진입부 표고 0m';
    } else if (opts.terrain && opts.terrain.state === 'manualzero') {
      terrInfoTxt = '수동 보정(평지 지정) · 표고 미확인·평지 가정';
    } else if (opts.terrain && opts.terrain.state === 'loading') {
      terrInfoTxt = '표고 미확인·평지 가정(공개 DEM 조회 중)';
    } else {
      terrInfoTxt = '표고 미확인·평지 가정(Δh=0 — 램프 진입부 0m)';
    }
    IR('지형', terrInfoTxt);
    if (sp.assumed && sp.assumed.length) IR('가정', sp.assumed.join(' / '));
    if (sp.basis && sp.basis.length) IR('근거', sp.basis.join(' / '));
    var note = origin === 'mass'
      ? '개략 설계의 대지·용도지역·건폐율·용적률·층수·층고·도크·램프·접안장·주차 계산값으로 세운 추정 매스입니다. 실제 도면 형상·배치가 아닙니다.'
      : '물건 DB의 연면적·대지·층수·층고·온도 표기로 세운 추정 매스입니다. 실제 도면 형상·배치가 아닙니다.';
    if (siteAssumed) note += ' 대지면적 미확인 — 부지 외곽은 건축면적의 2.2배 정방형으로 가정했습니다.';

    /* 🚚 램프 설계 HUD 칩 (2027-01-02 — 출처·추정 등급 명시) — 3D 시뮬 패널에 표시 */
    var rampHud = [];
    (function () {
      var RS = (global.NBL_3DSPEC && NBL_3DSPEC.RAMP_STD) || { slopeRecMin: 6, slopeRecMax: 8, slopeMax: 10, widthMin: 7.5, shoulder: 1.5, turningRadius: 15, landingMin: 12, basis: '일반 6~8% 권장 · 10% 내외 상한 — NBL 자체 추정 기준(인허가 설계 기준 아님)' };
      if (natRamp) {
        rampHud.push({ k: '램프 유형', v: '자연 램프(경사지 단차 직결 접안) · ' + natRamp.sideLabel + ' 고측', g: '추정' });
        rampHud.push({ k: '접안 가능 층수', v: natRamp.txtOk || '없음', g: '추정' });
        rampHud.push({ k: '설계 기준', v: RS.basis, g: '추정' });
        return;
      }
      if (!rampNeeded || !rampPlan) {
        if (floorsAbove === 1 && floorsBelow === 0) {
          rampHud.push({ k: '램프 유형', v: '평면 접안(지상 1층 · 차량 램프 불필요)', g: '추정' });
          rampHud.push({ k: '진입 램프', v: entryLanePlan ? ('1F 평면 진입 레인 ' + fmt1(entryLanePlan.w) + 'm · 경사 0%(평지)') : '진입 레인 생략(야드 여유 부족)', g: '추정' });
          rampHud.push({ k: '회차 반경 · 에이프런', v: 'R ' + RS.turningRadius + 'm(트레일러 외측) · 에이프런 ' + fmt1(apDUse) + 'm' + (apDUse < 28 ? ' · 회차 여유 부족(주의)' : ' · 회차 여유 ✓'), g: '추정', warn: apDUse < 28 });
          rampHud.push({ k: '설계 기준', v: RS.basis, g: '추정' });
        }
        return;
      }
      var ra = (rampPlan.above && rampPlan.above.feasible) ? rampPlan.above : null;
      var rb = (rampPlan.basement && rampPlan.basement.feasible) ? rampPlan.basement : null;
      var topR = ra || rb || rampPlan.above || rampPlan.basement || {};
      var sl = (topR.slopeActual != null ? topR.slopeActual : rampPlan.slopeActual) || 0, rt = topR.ratio || rampPlan.ratio || 10;
      var slWarn = sl > RS.slopeMax + 0.2 ? ' · ⚠ 기준 초과' : (sl < RS.slopeRecMin - 0.05 ? ' · ⚠ 기준 미달(완만)' : '');
      var typeV;
      if (ra) typeV = ra.typeLabel + (ra.side ? '(' + (ra.side === 'west' ? '서측' : '동측') + ')' : '');
      else if (!rampPlan.neededAbove) typeV = '지상 램프 불필요(1층 평면 접안)';
      else typeV = (rampPlan.above ? rampPlan.above.typeLabel : '배치 불가');
      rampHud.push({ k: '램프 유형', v: typeV, g: '추정', warn: !ra && !!rampPlan.neededAbove });
      rampHud.push({ k: '경사(구배)', v: fmt1(sl) + '% (1:' + rt + ') · 권장 ' + RS.slopeRecMin + '~' + RS.slopeRecMax + '% · 상한 ' + RS.slopeMax + '% 내외' + slWarn, g: '추정', warn: !!slWarn });
      var twoLane = !!(ra && (ra.type === 'ext-switch' || ra.type === 'int-switch'));
      var wV = fmt1(rampPlan.width) + 'm' + (twoLane ? ' × 2차선 ' + fmt1(rampPlan.swW) + 'm(중앙 ' + fmt1(rampPlan.divider) + 'm)' : ' (편도 ' + RS.widthMin + 'm + 여유 ' + RS.shoulder + 'm)');
      rampHud.push({ k: '유효폭', v: wV, g: '추정' });
      rampHud.push({ k: '착지대(평탄 랜딩)', v: rampPlan.landL + 'm 평탄(경사 0%)', g: '추정' });
      if (ra && ra.spiral) {
        rampHud.push({ k: '회전 반경(스파이럴)', v: 'Rc ' + fmt1(ra.spiral.Rc) + 'm · 내측 R ' + fmt1(ra.spiral.Rin) + 'm · 외측 R ' + fmt1(ra.spiral.Rout) + 'm · 1회전/층', g: '추정' });
      } else if (ra && ra.hairpin) {
        rampHud.push({ k: '헤어핀 반경', v: 'R ' + fmt1(ra.hairpin.Rc) + 'm · 내측 R ' + fmt1(ra.hairpin.rIn) + 'm' + (ra.hairpin.rIn < 6 ? ' · ⚠ 대형 트레일러는 곡선 확폭 필요' : ''), g: '추정', warn: ra.hairpin.rIn < 6 });
      }
      rampHud.push({ k: '접안 가능 층수', v: '지상 1~' + floorsAbove + '층 · 1F 도크 ' + nd + '개' + (dockAssumed ? '(가정)' : '') + (floorsAbove > 1 ? ' · 상부 ' + (floorsAbove - 1) + '개 층 램프 착지' : ''), g: '추정' });
      rampHud.push({ k: '회차 반경 · 에이프런', v: 'R ' + RS.turningRadius + 'm(트레일러 외측) · 에이프런 ' + fmt1(apDUse) + 'm' + (apDUse < 28 ? ' · 회차 여유 부족(주의)' : ' · 회차 여유 ✓'), g: '추정', warn: apDUse < 28 });
      if (rb) rampHud.push({ k: '지하 램프', v: rb.typeLabel + ' · 경사 ' + fmt1(rb.slopeActual) + '%(1:' + rb.ratio + ') · 폭 ' + fmt1(rb.width) + 'm · 하강 ' + fmt1(rb.depth) + 'm', g: '추정' });
      rampHud.push({ k: '설계 기준', v: RS.basis, g: '추정 — NBL 자체 기준' });
    })();

    var extBox = siteShape ? siteShape.bbox : { x0: -S / 2, z0: -S / 2, x1: S / 2, z1: S / 2 };
    return {
      id: 'spec', name: name, sourceType: 'spec', truth: truthWord, truthCls: 'truth-est', geo: geoCenter,
      note: note, unitNote: '스펙 기반 추정 · 미터(m) 기준',
      scaleNote: (fPoly ? ('대지 필지 도형 ' + siteShape.n + '각(' + fmt0(siteShape.area / 3.305785) + '평) 중심 · 건축면적 도형 = 필지 도형 ' + fmt1(footScale * 100) + '% 축소 · 건축면적 ' + fmt0(footprintM2) + '㎡') : ((siteShape ? ('대지 필지 도형(' + siteShape.n + '각·' + fmt0(siteShape.area / 3.305785) + '평) · ') : ('대지 ' + fmt1(S) + 'm 정방형 · ')) + '건축면적 ' + fmt1(B) + 'm 정방형(추정)')),
      extent: { x0: Math.min(extBox.x0, -S / 2), z0: Math.min(extBox.z0, -S / 2), x1: Math.max(extBox.x1, S / 2), z1: Math.max(extBox.z1, S / 2), w: Math.max(extBox.x1 - extBox.x0, S), d: Math.max(extBox.z1 - extBox.z0, S) },
      floors: floors, prims: P,
      stats: { footprint: footprintM2, gfa: gfaM2 + basementM2, totalH: totalH, entities: P.length, lines: segs.length },
      badges: badges, infoRows: infoRows, rampHud: rampHud, groundMin: terrMinY, spec: sp, mode: mode
    };
  }

  function emptyModel() {
    return {
      id: 'empty', name: '도면 없음', sourceType: 'none', truth: '도면 대기', truthCls: 'truth-assume',
      note: 'DXF·평면도 이미지를 올리거나 내장 샘플을 눌러 시작하세요.',
      unitNote: '-', scaleNote: '-',
      extent: { x0: -50, z0: -50, x1: 50, z1: 50, w: 100, d: 100 },
      floors: [{ id: '1F', label: '지상 1층', use: '', y: 0, h: 10, ceiling: 8.7 }],
      prims: [], stats: { footprint: 0, gfa: 0, totalH: 10, entities: 0, lines: 0 }
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     🛰️ 브이월드(VWorld) 위성지도 바닥 레이어 — 2027-01-02 (기본 ON)
     -----------------------------------------------------------------------
     · 인증키: assets/config.js 의 window.NBL_CONFIG.terrain.vworldKey / vworldDomain 를
       그대로 읽습니다(키 원문은 이 파일에 적지 않습니다).
     · 엔드포인트: VWorld WMTS 1.0.0
         https://api.vworld.kr/req/wmts/1.0.0/{key}/{layer}/{z}/{y}/{x}.{ext}
       Hybrid(영상+라벨) png→jpg → Satellite(영상) jpeg→jpg 순서로 첫 타일을 탐사해
       응답하는 소스만 씁니다.
     · 좌표: 스펙 모델의 로컬 좌표는 x=동쪽(m) · z=남쪽(m), 원점은 모델의 geo(대지 도형 중심).
       그 원점을 기준으로 대상 주변 WMTS 타일을 3D 지면에 깝니다. 도면·샘플 모델(geo 없음)은 안내만.
     · 폴백: 키 없음 / 네트워크·CORS 오류 / 403 / 타일 없음 / 11초 타임아웃 →
       기본 지형으로 자동 폴백하고 안내 토스트만 남깁니다(검은 화면 없음).
     ═══════════════════════════════════════════════════════════════════════ */
  var SAT_LAYERS = [
    { layer: 'Hybrid', ext: 'png' }, { layer: 'Hybrid', ext: 'jpg' },
    { layer: 'Satellite', ext: 'jpeg' }, { layer: 'Satellite', ext: 'jpg' }
  ];
  var SAT_TILE_M = 110574, SAT_M_PER_LNG = 111320;
  function satCfg() {
    var C = global.NBL_CONFIG || {};
    var tr = C.terrain || {};
    var t3 = global.NBL_3D_TERRAIN || {};
    return { key: String(tr.vworldKey || t3.vworldKey || '').trim(), domain: String(tr.vworldDomain || t3.vworldDomain || '').trim() };
  }
  function satUrlFor(key, layer, ext, z, x, y) {
    return 'https://api.vworld.kr/req/wmts/1.0.0/' + encodeURIComponent(key) + '/' + layer + '/' + z + '/' + y + '/' + x + '.' + ext;
  }
  function satLatFromTileY(ty, n) { var s = Math.PI * (1 - 2 * ty / n); return Math.atan(Math.sinh(s)) * 180 / Math.PI; }
  function satLoadImg(url, ms) {
    return new Promise(function (resolve) {
      var img = new Image(), done = false;
      img.crossOrigin = 'anonymous';
      var t = setTimeout(function () { if (done) return; done = true; try { img.src = ''; } catch (e) { } resolve(null); }, ms || 9000);
      img.onload = function () { if (done) return; done = true; clearTimeout(t); resolve(img && img.width ? img : null); };
      img.onerror = function () { if (done) return; done = true; clearTimeout(t); resolve(null); };
      try { img.src = url; } catch (e) { clearTimeout(t); if (!done) { done = true; resolve(null); } }
    });
  }
  function satLat2y(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
  /* 대상 좌표 주변을 덮는 WMTS 타일 계획 — 한 변 최대 6장, 가능한 한 가장 세밀한 줌 */
  function satPlanFor(lat, lng, R) {
    var latR = lat * Math.PI / 180;
    var z = 18;
    while (z > 13) { var span = 256 * 156543.03392 * Math.cos(latR) / Math.pow(2, z); if (Math.ceil(2 * R / span) <= 6) break; z--; }
    var dLat = R / SAT_TILE_M, dLng = R / (SAT_M_PER_LNG * Math.max(0.2, Math.cos(latR)));
    var n = Math.pow(2, z);
    var x0 = Math.floor((lng - dLng + 180) / 360 * n), x1 = Math.floor((lng + dLng + 180) / 360 * n);
    var y0 = Math.floor(satLat2y(lat + dLat, z)), y1 = Math.floor(satLat2y(lat - dLat, z));
    var mLng = SAT_M_PER_LNG * Math.cos(latR);
    var tiles = [];
    for (var tx = x0; tx <= x1; tx++) for (var ty = y0; ty <= y1; ty++) {
      var lon0 = tx / n * 360 - 180, lon1 = (tx + 1) / n * 360 - 180;
      var latN = satLatFromTileY(ty, n), latS = satLatFromTileY(ty + 1, n);
      tiles.push({
        x: tx, y: ty,
        /* 로컬 좌표: x=동쪽(+), z=남쪽(+) — 타일 중심의 위·경도 차이를 미터로 */
        cx: ((lon0 + lon1) / 2 - lng) * mLng, cz: (lat - ((latN + latS) / 2)) * SAT_TILE_M,
        w: (lon1 - lon0) * mLng * 1.004, h: (latN - latS) * SAT_TILE_M * 1.004
      });
    }
    return { z: z, tiles: tiles, R: R };
  }
  /* 모델의 지리 원점 — 스펙 모델의 m.geo(대지 도형 중심). 도면·샘플 모델은 null */
  function satAnchorOf(m) {
    if (!m) return null;
    var g = m.geo;
    var lat = (g && isFinite(+g.lat)) ? +g.lat : 0, lng = (g && isFinite(+g.lng)) ? +g.lng : 0;
    if (!(Math.abs(lat) > 0.01 && Math.abs(lng) > 0.01)) return null;
    return { lat: lat, lng: lng, key: lat.toFixed(6) + ',' + lng.toFixed(6) };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     4. WebGL(Three.js r147) 뷰 — 스카이돔·시간대 조명·PMREM 환경맵·층 단면
        (기존 3D 뷰어의 조명·환경맵·오류 가드 패턴 계승)
     ═══════════════════════════════════════════════════════════════════════ */
  var TOD_CFG = {
    day: {
      skyTop: 0x3d7cc4, skyHor: 0xd6e7f5, skyGnd: 0x8f9aa0, sunCol: 0xfff1cf, sunAmt: 1.0, star: 0.0,
      sunDir: [0.42, 0.72, 0.52], sunColor: 0xfff4e2, sunInt: 1.45, hemiSky: 0xd9e6ff, hemiGnd: 0x6e6a60, hemiInt: 0.44,
      fillColor: 0x9cc4ff, fillInt: 0.20, rimColor: 0xffe4c0, rimInt: 0.16, fog: 0xb7c6d4,
      exposure: 0.86, lamp: 0.0, night: 0.0, glassEmis: 0.06,
      eq: [[0, '#3c79c0'], [0.26, '#6fa7dd'], [0.44, '#c2def2'], [0.50, '#e6f0f6'], [0.53, '#8d9585'], [0.72, '#6c7565'], [1, '#4f594d']],
      cloudCol: '255,255,255', cloudA: 0.8
    },
    dusk: {
      skyTop: 0x35286a, skyHor: 0xff9c58, skyGnd: 0x4b3a45, sunCol: 0xffb066, sunAmt: 1.35, star: 0.06,
      sunDir: [-0.60, 0.13, -0.56], sunColor: 0xffa45a, sunInt: 1.45, hemiSky: 0xc98fb4, hemiGnd: 0x3c3247, hemiInt: 0.40,
      fillColor: 0xffb684, fillInt: 0.32, rimColor: 0xff9d63, rimInt: 0.22, fog: 0xc07e5a,
      exposure: 0.88, lamp: 0.55, night: 0.5, glassEmis: 0.45,
      eq: [[0, '#24225a'], [0.24, '#6a4a86'], [0.40, '#d87458'], [0.49, '#ffab63'], [0.53, '#5a4048'], [0.75, '#3d2c36'], [1, '#2a1f28']],
      cloudCol: '255,170,120', cloudA: 0.7
    },
    night: {
      skyTop: 0x040915, skyHor: 0x1b2e52, skyGnd: 0x080d15, sunCol: 0xd8e4ff, sunAmt: 0.7, star: 1.0,
      sunDir: [0.34, 0.46, -0.56], sunColor: 0xa8c0ea, sunInt: 0.26, hemiSky: 0x34466f, hemiGnd: 0x0b0e14, hemiInt: 0.26,
      fillColor: 0x4a6aa8, fillInt: 0.15, rimColor: 0x7f97c8, rimInt: 0.14, fog: 0x060a14,
      exposure: 0.92, lamp: 1.0, night: 1.0, glassEmis: 1.0,
      eq: [[0, '#030713'], [0.30, '#0a1730'], [0.47, '#17284a'], [0.50, '#22345a'], [0.53, '#0d141f'], [0.75, '#080d15'], [1, '#05080e']],
      cloudCol: '40,60,95', cloudA: 0.35
    }
  };

  var BOX_KIND = {
    column: { b: 'solid', c: 0xd3dae3 }, rackDry: { b: 'solid', c: 0xe08a2e }, rackCold: { b: 'solid', c: 0x2f8fd6 },
    office: { b: 'glass', c: 0x86b6dc }, core: { b: 'solid', c: 0x8d99a8 }, stairCore: { b: 'solid', c: 0x9aa6b4 },
    roof: { b: 'metal', c: 0x7c8794 }, roofUnit: { b: 'metal', c: 0x9aa5b0 }, dockBay: { b: 'metal', c: 0x4a5568 },
    leveler: { b: 'metal', c: 0xc3ccd6 }, canopy: { b: 'metal', c: 0x5a7ba0 },
    rampDeck: { b: 'solid', c: 0xb9c2cd }, basementWall: { b: 'solid', c: 0x8d99a8 }, parapet: { b: 'solid', c: 0xd2d8df },
    truckTrailer: { b: 'solid', c: 0xf1f4f7 }, truckCab: { b: 'solid', c: 0x2f6fed }
  };

  function GeoBuilder() { this.p = []; this.n = []; this.c = []; this.u = []; }
  GeoBuilder.prototype.quad = function (a, b, c, d, col, uvs) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-12) return;
    nx /= l; ny /= l; nz /= l;
    var r = ((col >> 16) & 255) / 255, g = ((col >> 8) & 255) / 255, bl = (col & 255) / 255;
    var vs = [a, b, c, a, c, d], us;
    if (uvs) us = [uvs[0], uvs[1], uvs[2], uvs[0], uvs[2], uvs[3]];
    else {
      /* 2027-01-02 — PBR 텍스처용 월드 UV(m) — 수직면은 수평거리·높이, 수평면은 x·z */
      us = [];
      for (var ui = 0; ui < 6; ui++) {
        var vv = vs[ui];
        if (Math.abs(ny) > 0.55) us.push([vv[0], vv[2]]);
        else if (Math.abs(nx) > Math.abs(nz)) us.push([vv[2], vv[1]]);
        else us.push([vv[0], vv[1]]);
      }
    }
    for (var i = 0; i < 6; i++) {
      this.p.push(vs[i][0], vs[i][1], vs[i][2]);
      this.n.push(nx, ny, nz);
      this.c.push(r, g, bl);
      this.u.push(us[i][0], us[i][1]);
    }
  };
  GeoBuilder.prototype.box = function (cx, cy, cz, sx, sy, sz, col) {
    var x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
  };
  GeoBuilder.prototype.build = function (T) {
    if (!this.p.length) return null;
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    if (this.u.length === this.p.length / 3 * 2) geo.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    geo.computeBoundingSphere();
    return geo;
  };

  function addWallToGB(gb, pts, closed, y0, h, th, col) {
    var n = pts.length; if (n < 2) return;
    var segCount = closed ? n : n - 1;
    for (var i = 0; i < segCount; i++) {
      var p0 = pts[i], p1 = pts[(i + 1) % n];
      var dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      var len = Math.sqrt(dx * dx + dz * dz);
      if (len < 1e-4) continue;
      var nx = -dz / len * th / 2, nz = dx / len * th / 2;
      var a = [p0[0] + nx, p0[1] + nz], b = [p1[0] + nx, p1[1] + nz];
      var c = [p1[0] - nx, p1[1] - nz], d = [p0[0] - nx, p0[1] - nz];
      var y1 = y0 + h;
      gb.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], col);
      gb.quad([d[0], y0, d[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], col);
      gb.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], col);
      gb.quad([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]], col);
      if (!closed) {
        if (i === 0) gb.quad([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]], col);
        if (i === segCount - 1) gb.quad([b[0], y0, b[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [b[0], y1, b[1]], col);
      }
    }
  }

  function addPlateToGB(gb, pts, y, col, tile) {
    var tris = triangulate(pts);
    for (var i = 0; i < tris.length; i++) {
      var A = pts[tris[i][0]], B = pts[tris[i][1]], C = pts[tris[i][2]];
      var a = [A[0], y, A[1]], b = [B[0], y, B[1]], c = [C[0], y, C[1]];
      var uvs = tile ? [[A[0] / tile, A[1] / tile], [B[0] / tile, B[1] / tile], [C[0] / tile, C[1] / tile], null] : null;
      /* 위쪽(+Y) 면이 보이도록 감기 방향 보정 */
      var crossY = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (crossY < 0) { var t = b; b = c; c = t; if (uvs) { var tu = uvs[1]; uvs[1] = uvs[2]; uvs[2] = tu; } }
      gb.quad(a, b, c, c, col, uvs ? [uvs[0], uvs[1], uvs[2], uvs[2]] : null);
    }
  }

  function addRampToGB(gb, p, col) {
    var x0 = p.x0, x1 = p.x1, z0 = p.z0, z1 = p.z1, yLow = p.y0 || 0, yHigh = yLow + p.yHigh;
    var lowAtMaxZ = p.yLowSide !== 'minZ';
    function yAt(z) { var t = (z - z0) / (z1 - z0); if (!isFinite(t)) t = 0; t = clamp(t, 0, 1); return lowAtMaxZ ? (yHigh + (yLow - yHigh) * t) : (yLow + (yHigh - yLow) * t); }
    var ya = yAt(z0), yb = yAt(z1);
    gb.quad([x0, ya, z0], [x1, ya, z0], [x1, yb, z1], [x0, yb, z1], col);          /* 상판 */
    gb.quad([x0, yLow, z0], [x0, ya, z0], [x0, yb, z1], [x0, yLow, z1], col);      /* 좌측 */
    gb.quad([x1, yLow, z0], [x1, ya, z0], [x1, yb, z1], [x1, yLow, z1], col);      /* 우측 */
    gb.quad([x0, yLow, z0], [x1, yLow, z0], [x1, ya, z0], [x0, ya, z0], col);
    gb.quad([x0, yLow, z1], [x1, yLow, z1], [x1, yb, z1], [x0, yb, z1], col);
  }

  /* 신축 램프 flight(2027-01-01) — 경사 상판 + 측면(지상·트렌치: 바닥까지 / 고가: 두께+난간) */
  function addRampFlightToGB(gb, p, col) {
    col = col || 0xb9c2cd;
    var x0 = p.x0, x1 = p.x1, z0 = p.z0, z1 = p.z1, ya = p.ya, yb = p.yb;
    var kind = p.kind || 'ground';
    var cSide = 0xa5b0bd, cUnder = 0x8b96a3, cRail = 0xcbd3dd;
    gb.quad([x0, ya, z0], [x1, ya, z0], [x1, yb, z1], [x0, yb, z1], col);          /* 상판(경사) */
    if (kind === 'elev') {
      var th = (p.thick != null ? p.thick : 0.5), rail = (p.rail != null ? p.rail : 0.9);
      var ba = ya - th, bb = yb - th;
      gb.quad([x0, ba, z0], [x1, ba, z0], [x1, bb, z1], [x0, bb, z1], cUnder);
      gb.quad([x0, ba, z0], [x0, ya, z0], [x0, yb, z1], [x0, bb, z1], cSide);
      gb.quad([x1, ba, z0], [x1, ya, z0], [x1, yb, z1], [x1, bb, z1], cSide);
      gb.quad([x0, ba, z0], [x1, ba, z0], [x1, ya, z0], [x0, ya, z0], cSide);
      gb.quad([x0, bb, z1], [x1, bb, z1], [x1, yb, z1], [x0, yb, z1], cSide);
      if (rail > 0) {
        gb.quad([x0, ya, z0], [x0, ya + rail, z0], [x0, yb + rail, z1], [x0, yb, z1], cRail);
        gb.quad([x1, ya, z0], [x1, ya + rail, z0], [x1, yb + rail, z1], [x1, yb, z1], cRail);
      }
    } else {
      var base = (p.baseY != null ? p.baseY : 0);
      gb.quad([x0, base, z0], [x0, ya, z0], [x0, yb, z1], [x0, base, z1], cSide);
      gb.quad([x1, base, z0], [x1, ya, z0], [x1, yb, z1], [x1, base, z1], cSide);
      gb.quad([x0, base, z0], [x1, base, z0], [x1, ya, z0], [x0, ya, z0], cSide);
      gb.quad([x0, base, z1], [x1, base, z1], [x1, yb, z1], [x0, yb, z1], cSide);
    }
    /* 파라펫(콘크리트 측벽) — 램프 양쪽 가장자리 위로 parH 만큼 */
    if (p.parapet > 0) {
      var parH = +p.parapet || 1.1, pth = 0.35, cPar = 0xd2d8df;
      rampWallSegToGB(gb, { x: x0, z: z0, y: ya }, { x: x0, z: z1, y: yb }, -1, 0, pth, parH, cPar);
      rampWallSegToGB(gb, { x: x1, z: z0, y: ya }, { x: x1, z: z1, y: yb }, 1, 0, pth, parH, cPar);
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     🚚 램프 정밀 표현 공통 헬퍼 (2027-01-02) — 곡선·나선 리본 데크, 스트립 마킹(차선·중앙선),
        방향 화살표, 콘크리트 파라펫(측벽)·가드레일
     ═══════════════════════════════════════════════════════════════════════ */
  function flatQuad(gb, a, b, c, d, col) {
    /* 위(+Y)를 향하도록 감기 방향 보정 */
    var ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
    var ny = uz * vx - ux * vz;
    if (ny < 0) gb.quad(a, d, c, b, col); else gb.quad(a, b, c, d, col);
  }
  function flatTri(gb, a, b, c, col) {
    var ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
    var ny = uz * vx - ux * vz;
    if (ny < 0) gb.quad(a, c, b, b, col); else gb.quad(a, b, c, c, col);
  }
  /* 경로 프레임 — 각 점의 진행 방향(t)과 오른쪽 법선(r) */
  function rampPathFrames(pts) {
    var n = pts.length, out = [];
    for (var i = 0; i < n; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      var dx = b.x - a.x, dz = b.z - a.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
      out.push({ rx: -dz / l, rz: dx / l, tx: dx / l, tz: dz / l });
    }
    return out;
  }
  /* 콘크리트 파라펫(측벽) 한 구간 — a,b: 데크 상단 점, (nx,nz): 바깥으로 나가는 단위 법선 */
  function rampWallSegToGB(gb, a, b, nx, nz, th, h, col) {
    var hx = nx * th / 2, hz = nz * th / 2;
    var ax0 = a.x - hx, az0 = a.z - hz, ax1 = a.x + hx, az1 = a.z + hz;
    var bx0 = b.x - hx, bz0 = b.z - hz, bx1 = b.x + hx, bz1 = b.z + hz;
    var ay0 = a.y, ay1 = a.y + h, by0 = b.y, by1 = b.y + h;
    gb.quad([ax1, ay0, az1], [bx1, by0, bz1], [bx1, by1, bz1], [ax1, ay1, az1], col);   /* 바깥면 */
    gb.quad([ax0, ay0, az0], [ax0, ay1, az0], [bx0, by1, bz0], [bx0, by0, bz0], col);   /* 안쪽면 */
    gb.quad([ax0, ay1, az0], [ax1, ay1, az1], [bx1, by1, bz1], [bx0, by1, bz0], col);   /* 윗면 */
    gb.quad([ax0, ay0, az0], [ax1, ay0, az1], [ax1, ay1, az1], [ax0, ay1, az0], col);   /* 끝단 */
    gb.quad([bx0, by0, bz0], [bx0, by1, bz0], [bx1, by1, bz1], [bx1, by0, bz1], col);
  }
  /* 곡선·나선 램프 리본 데크 — pts[{x,z,y}](진행 방향 순서) · w 폭 · kind elev|ground|trench · parapet 높이(m) */
  function addRampRibbonToGB(gb, p) {
    var pts = p.pts || []; if (pts.length < 2) return;
    var w = p.w || 9, hw = w / 2, kind = p.kind || 'elev';
    var th = (p.thick != null ? p.thick : 0.5);
    var col = p.col != null ? p.col : 0xb9c2cd, cUnder = 0x8b96a3, cSide = 0xa9b4c1, cPar = 0xd2d8df;
    var parH = (p.parapet != null) ? +p.parapet : (kind === 'elev' ? 1.1 : 0);
    var fr = rampPathFrames(pts), n = pts.length, i;
    var R = [], L = [];
    for (i = 0; i < n; i++) {
      R.push({ x: pts[i].x + fr[i].rx * hw, z: pts[i].z + fr[i].rz * hw, y: pts[i].y, rx: fr[i].rx, rz: fr[i].rz });
      L.push({ x: pts[i].x - fr[i].rx * hw, z: pts[i].z - fr[i].rz * hw, y: pts[i].y, rx: -fr[i].rx, rz: -fr[i].rz });
    }
    for (i = 0; i < n - 1; i++) {
      var r0 = R[i], r1 = R[i + 1], l0 = L[i], l1 = L[i + 1];
      flatQuad(gb, [r0.x, r0.y, r0.z], [r1.x, r1.y, r1.z], [l1.x, l1.y, l1.z], [l0.x, l0.y, l0.z], col);   /* 상판 */
      if (kind === 'elev') {
        var t0 = r0.y - th, t1 = r1.y - th;
        flatQuad(gb, [r0.x, t0, r0.z], [l0.x, t0, l0.z], [l1.x, t1, l1.z], [r1.x, t1, r1.z], cUnder);   /* 하부 */
        gb.quad([r0.x, t0, r0.z], [r0.x, r0.y, r0.z], [r1.x, r1.y, r1.z], [r1.x, t1, r1.z], cSide);     /* 우측면 */
        gb.quad([l0.x, l0.y, l0.z], [l0.x, l0.y - th, l0.z], [l1.x, l1.y - th, l1.z], [l1.x, l1.y, l1.z], cSide);   /* 좌측면 */
      } else {
        var b0 = (p.baseY != null ? p.baseY : 0);
        gb.quad([r0.x, b0, r0.z], [r0.x, r0.y, r0.z], [r1.x, r1.y, r1.z], [r1.x, b0, r1.z], cSide);
        gb.quad([l0.x, l0.y, l0.z], [l0.x, b0, l0.z], [l1.x, b0, l1.z], [l1.x, l1.y, l1.z], cSide);
      }
    }
    if (parH > 0) {
      var pth = 0.35, sideMode = p.parapetSide || 'both', ctr = p.center;
      for (i = 0; i < n - 1; i++) {
        var useR = sideMode === 'both' || sideMode === 'R', useL = sideMode === 'both' || sideMode === 'L';
        if (sideMode === 'outer') {
          if (ctr) {
            var rdx = (R[i].x + R[i + 1].x) / 2 - ctr.x, rdz = (R[i].z + R[i + 1].z) / 2 - ctr.z;
            var ldx = (L[i].x + L[i + 1].x) / 2 - ctr.x, ldz = (L[i].z + L[i + 1].z) / 2 - ctr.z;
            useR = (rdx * rdx + rdz * rdz) >= (ldx * ldx + ldz * ldz); useL = !useR;
          } else { useR = true; useL = false; }
        }
        if (useR) rampWallSegToGB(gb, R[i], R[i + 1], R[i].rx, R[i].rz, pth, parH, cPar);
        if (useL) rampWallSegToGB(gb, L[i], L[i + 1], L[i].rx, L[i].rz, pth, parH, cPar);
      }
    }
  }
  /* 차선·중앙선 마킹 스트립 — pts(진행 방향) · lat: 진행 방향 오른쪽(+) 기준 평행 이동 · w 폭 · dashed */
  function addRampMarkToGB(gb, p) {
    var pts = p.pts || []; if (pts.length < 2) return;
    var w = p.w || 0.16, hw = w / 2, col = p.col != null ? p.col : 0xf3f6fa;
    var lat = p.lat || 0, yOff = (p.yOff != null ? p.yOff : 0.04);
    var fr = rampPathFrames(pts);
    function strip(a, b, fa, fb) {
      var aN = { x: a.x + fa.rx * (lat - hw), z: a.z + fa.rz * (lat - hw), y: a.y + yOff };
      var aP = { x: a.x + fa.rx * (lat + hw), z: a.z + fa.rz * (lat + hw), y: a.y + yOff };
      var bN = { x: b.x + fb.rx * (lat - hw), z: b.z + fb.rz * (lat - hw), y: b.y + yOff };
      var bP = { x: b.x + fb.rx * (lat + hw), z: b.z + fb.rz * (lat + hw), y: b.y + yOff };
      flatQuad(gb, [aN.x, aN.y, aN.z], [bN.x, bN.y, bN.z], [bP.x, bP.y, bP.z], [aP.x, aP.y, aP.z], col);
    }
    if (!p.dashed) {
      for (var i = 0; i < pts.length - 1; i++) strip(pts[i], pts[i + 1], fr[i], fr[i + 1]);
      return;
    }
    var dash = p.dash || [3, 3], di = 0, rem = dash[0], on = true;
    for (i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      var dx = b.x - a.x, dz = b.z - a.z, L = Math.sqrt(dx * dx + dz * dz);
      if (L < 1e-6) continue;
      var t = 0;
      while (t < L - 1e-6) {
        var take = Math.min(rem, L - t);
        if (on) {
          var t0 = t / L, t1 = (t + take) / L;
          var qa = { x: a.x + dx * t0, z: a.z + dz * t0, y: a.y + (b.y - a.y) * t0 };
          var qb = { x: a.x + dx * t1, z: a.z + dz * t1, y: a.y + (b.y - a.y) * t1 };
          strip(qa, qb, fr[i], fr[i + 1]);
        }
        t += take; rem -= take;
        if (rem <= 1e-6) { on = !on; di = (di + 1) % 2; rem = dash[di]; }
      }
    }
  }
  /* 방향 화살표 — x,z,y 중심 · dx,dz 진행 방향 · len 길이 · w 머리 폭 */
  function addRampArrowToGB(gb, p) {
    var len = p.len || 4.2, w = p.w || 1.7, col = p.col != null ? p.col : 0xffffff, yOff = 0.05;
    var dl = Math.sqrt(p.dx * p.dx + p.dz * p.dz) || 1, dx = p.dx / dl, dz = p.dz / dl, rx = -dz, rz = dx;
    var y = (p.y || 0) + yOff, cx = p.x, cz = p.z;
    function P(s, l) { return [cx + dx * s + rx * l, y, cz + dz * s + rz * l]; }
    var tip = len / 2, base = len / 2 - len * 0.45, tail = -len / 2, sw = w * 0.28;
    flatQuad(gb, P(tail, -sw), P(base, -sw), P(base, sw), P(tail, sw), col);
    flatTri(gb, P(base, -w / 2), P(base, w / 2), P(tip, 0), col);
  }

  function makeCanvasTex(T, kind) {
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    var c = cv.getContext('2d'); var rnd = (function (s) { return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })(kind.length * 977 + 13);
    var i, x, y;
    if (kind === 'asphalt') {
      c.fillStyle = '#8e9296'; c.fillRect(0, 0, 256, 256);
      for (i = 0; i < 9000; i++) { c.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,255,255,' : '20,22,26,') + (0.03 + rnd() * 0.07).toFixed(2) + ')'; c.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
    } else if (kind === 'road') {
      c.fillStyle = '#5d6268'; c.fillRect(0, 0, 256, 256);
      for (i = 0; i < 8000; i++) { c.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,255,255,' : '10,12,16,') + (0.03 + rnd() * 0.06).toFixed(2) + ')'; c.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
    } else if (kind === 'paver') {
      c.fillStyle = '#c9c7c1'; c.fillRect(0, 0, 256, 256);
      c.strokeStyle = 'rgba(90,94,100,0.35)'; c.lineWidth = 2;
      for (i = 0; i <= 256; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 256); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(256, i); c.stroke(); }
      for (i = 0; i < 1500; i++) { c.fillStyle = 'rgba(0,0,0,' + (0.02 + rnd() * 0.04).toFixed(2) + ')'; c.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
    } else if (kind === 'grass') {
      c.fillStyle = '#7f9a6c'; c.fillRect(0, 0, 256, 256);
      for (i = 0; i < 2600; i++) { c.fillStyle = 'rgba(' + (rnd() < 0.5 ? '120,150,96,' : '72,96,60,') + (0.15 + rnd() * 0.3).toFixed(2) + ')'; c.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2 + rnd() * 3); }
    } else if (kind === 'parkSlot') {
      c.fillStyle = '#aeb1b2'; c.fillRect(0, 0, 256, 256);
      c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 10; c.strokeRect(5, 5, 246, 246);
    } else { c.fillStyle = '#b8c0c9'; c.fillRect(0, 0, 256, 256); }
    var t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    try { t.encoding = T.sRGBEncoding; } catch (e) { }
    t.anisotropy = 4;
    return t;
  }

  function makeSkyEqCanvas(tod) {
    var cfg = TOD_CFG[tod] || TOD_CFG.day;
    var cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    var c = cv.getContext('2d');
    var g = c.createLinearGradient(0, 0, 0, 256);
    for (var i = 0; i < cfg.eq.length; i++) g.addColorStop(cfg.eq[i][0], cfg.eq[i][1]);
    c.fillStyle = g; c.fillRect(0, 0, 512, 256);
    var rnd = (function (s) { return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })(tod === 'day' ? 101 : tod === 'dusk' ? 202 : 303);
    for (var k = 0; k < 16; k++) {
      var cx = rnd() * 512, cy = 44 + rnd() * 62, rx = 26 + rnd() * 46, ry = 6 + rnd() * 10;
      for (var sx = -1; sx <= 1; sx++) {
        c.save(); c.translate(cx + sx * 512, cy); c.scale(rx, ry);
        var cg = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        cg.addColorStop(0, 'rgba(' + cfg.cloudCol + ',' + (cfg.cloudA * (0.5 + rnd() * 0.5)).toFixed(3) + ')');
        cg.addColorStop(1, 'rgba(' + cfg.cloudCol + ',0)');
        c.fillStyle = cg; c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill(); c.restore();
      }
    }
    if (tod === 'night') for (var s = 0; s < 90; s++) { c.fillStyle = 'rgba(220,230,255,' + (0.25 + rnd() * 0.6).toFixed(2) + ')'; c.fillRect(rnd() * 512, rnd() * 112, 1.2, 1.2); }
    return cv;
  }

  function makeLabelSprite(T, text, cls) {
    var pad = 18, fs = 34;
    var cv = document.createElement('canvas');
    var c = cv.getContext('2d');
    c.font = '700 ' + fs + 'px "Pretendard","Noto Sans KR","Malgun Gothic",sans-serif';
    var tw = Math.ceil(c.measureText(text).width);
    cv.width = Math.min(1024, tw + pad * 2); cv.height = fs + pad * 2 - 6;
    c = cv.getContext('2d');
    c.font = '700 ' + fs + 'px "Pretendard","Noto Sans KR","Malgun Gothic",sans-serif';
    var bg = cls === 'cold' ? 'rgba(18,74,130,0.86)' : cls === 'office' ? 'rgba(74,50,122,0.86)' : cls === 'dock' ? 'rgba(30,52,84,0.88)' : cls === 'yard' ? 'rgba(56,60,66,0.82)' : 'rgba(120,78,14,0.86)';
    c.fillStyle = bg;
    var r = 14, w = cv.width, h = cv.height;
    c.beginPath(); c.moveTo(r, 0); c.lineTo(w - r, 0); c.quadraticCurveTo(w, 0, w, r); c.lineTo(w, h - r); c.quadraticCurveTo(w, h, w - r, h); c.lineTo(r, h); c.quadraticCurveTo(0, h, 0, h - r); c.lineTo(0, r); c.quadraticCurveTo(0, 0, r, 0); c.fill();
    c.fillStyle = '#ffffff'; c.textBaseline = 'middle'; c.fillText(text, pad, h / 2 + 2);
    var tex = new T.CanvasTexture(cv);
    tex.minFilter = T.LinearFilter;
    var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false });
    var sp = new T.Sprite(mat);
    var scale = 0.05;
    sp.scale.set(cv.width * scale, cv.height * scale, 1);
    return sp;
  }

  function createWebGLView(stage, host) {
    var T = global.THREE;
    if (!T) throw new Error('three.js 라이브러리 없음');
    if (!T.WebGLRenderer) throw new Error('WebGLRenderer 없음');
    if (!T.OrbitControls) throw new Error('OrbitControls 없음');

    var probeGl = null;
    try {
      var pc = document.createElement('canvas');
      var po = { antialias: false, alpha: false };
      probeGl = pc.getContext('webgl2', po) || pc.getContext('webgl', po) || pc.getContext('experimental-webgl', po);
      if (probeGl) { try { var lc = probeGl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext(); } catch (e0) { } }
    } catch (e1) { probeGl = null; }
    if (!probeGl) throw new Error('WebGL 미지원');

    var renderer = null, lastErr = null;
    var optsList = [{ antialias: true, alpha: false, powerPreference: 'default' }, { antialias: false, alpha: false }, { antialias: false }];
    for (var oi = 0; oi < optsList.length && !renderer; oi++) {
      try {
        var rr = new T.WebGLRenderer(optsList[oi]);
        if (rr && rr.getContext && rr.getContext()) renderer = rr; else lastErr = new Error('GL 컨텍스트 없음');
      } catch (e2) { lastErr = e2; renderer = null; }
    }
    if (!renderer) throw (lastErr || new Error('WebGLRenderer 생성 실패'));

    try { renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2)); } catch (e3) { }
    try {
      renderer.shadowMap.enabled = true;
      if (T.PCFSoftShadowMap !== undefined) renderer.shadowMap.type = T.PCFSoftShadowMap;
    } catch (e4) { }
    try { if (T.sRGBEncoding !== undefined && ('outputEncoding' in renderer)) renderer.outputEncoding = T.sRGBEncoding; } catch (e5) { }
    try { if (T.ACESFilmicToneMapping !== undefined) { renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.86; } } catch (e6) { }
    try { renderer.localClippingEnabled = true; } catch (e7) { }
    try { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; } catch (e7b) { }

    var canvas = renderer.domElement;
    canvas.className = 'n3d-gl';
    canvas.style.touchAction = 'none';
    stage.appendChild(canvas);

    var scene = new T.Scene();
    scene.background = new T.Color(0x0c1118);
    scene.fog = new T.Fog(0xb7c6d4, 400, 2000);
    var camera = new T.PerspectiveCamera(42, 1, 0.5, 5000);
    var controls = new T.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minDistance = 3;
    controls.maxDistance = 900;
    controls.minPolarAngle = 0.02;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.9;
    controls.target.set(0, 5, 0);

    /* ---------- 스카이돔 ---------- */
    var skyUni = {
      cTop: { value: new T.Color(0x3d7cc4) }, cHor: { value: new T.Color(0xd3e6f5) }, cGnd: { value: new T.Color(0x8f9aa0) },
      cSun: { value: new T.Color(0xfff1cf) }, sunDir: { value: new T.Vector3(0.42, 0.72, 0.52).normalize() },
      sunAmt: { value: 1.0 }, starAmt: { value: 0.0 }
    };
    var skyMat = new T.ShaderMaterial({
      uniforms: skyUni, side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
      vertexShader: 'varying vec3 vWP; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'precision highp float;',
        'uniform vec3 cTop; uniform vec3 cHor; uniform vec3 cGnd; uniform vec3 cSun; uniform vec3 sunDir; uniform float sunAmt; uniform float starAmt;',
        'varying vec3 vWP;',
        'float hash3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }',
        'void main(){',
        '  vec3 d = normalize(vWP - cameraPosition);',
        '  float h = d.y;',
        '  float up = pow(clamp(h * 1.5, 0.0, 1.0), 0.55);',
        '  vec3 col = mix(cHor, cTop, up);',
        '  col = mix(col, cGnd, smoothstep(0.0, 0.10, -h));',
        '  col = mix(col, cHor, exp(-abs(h) * 12.0) * 0.55);',
        '  float sd = max(dot(d, sunDir), 0.0);',
        '  col += cSun * sunAmt * (pow(sd, 1400.0) * 2.4 + pow(sd, 48.0) * 0.32 + pow(sd, 6.0) * 0.10);',
        '  if (starAmt > 0.001 && h > -0.02) {',
        '    vec3 gcell = floor(d * 150.0);',
        '    float rnd = hash3(gcell);',
        '    float dotv = smoothstep(0.34, 0.02, length(fract(d * 150.0) - 0.5));',
        '    float st = step(0.994, rnd) * dotv * smoothstep(-0.02, 0.2, h);',
        '    col += vec3(0.86, 0.92, 1.0) * st * starAmt * (0.55 + 0.45 * hash3(gcell + 7.0));',
        '  }',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    var skyDome = new T.Mesh(new T.SphereGeometry(1800, 32, 20), skyMat);
    skyDome.renderOrder = -100;
    skyDome.frustumCulled = false;
    scene.add(skyDome);

    /* ---------- 조명 ---------- */
    var hemi = new T.HemisphereLight(0xd6e6ff, 0x807b6e, 1.0);
    scene.add(hemi);
    var sun = new T.DirectionalLight(0xfff2dd, 2.0);
    sun.castShadow = true;
    try {
      var shSize = (global.innerWidth < 700 && (global.devicePixelRatio || 1) > 1) ? 1024 : 2048;
      sun.shadow.mapSize.set(shSize, shSize);
      sun.shadow.bias = -0.0005;
      if ('normalBias' in sun.shadow) sun.shadow.normalBias = 0.15;
    } catch (e8) { }
    scene.add(sun);
    var sunTarget = new T.Object3D();
    scene.add(sunTarget);
    sun.target = sunTarget;
    var fill = new T.DirectionalLight(0x9cc4ff, 0.3);
    scene.add(fill);
    var rim = new T.DirectionalLight(0xffe4c0, 0.22);
    scene.add(rim);

    /* ---------- PMREM 환경맵 ---------- */
    var pmrem = null, envCache = {};
    try {
      if (T.PMREMGenerator) {
        pmrem = new T.PMREMGenerator(renderer);
        if (pmrem.compileEquirectangularShader) pmrem.compileEquirectangularShader();
      }
    } catch (ePm) { pmrem = null; }
    function ensureEnv(tod) {
      if (!pmrem) return null;
      if (envCache[tod]) return envCache[tod];
      try {
        var et = new T.CanvasTexture(makeSkyEqCanvas(tod));
        et.mapping = T.EquirectangularReflectionMapping;
        try { et.encoding = T.sRGBEncoding; } catch (e) { }
        et.needsUpdate = true;
        var rt = pmrem.fromEquirectangular(et);
        envCache[tod] = rt;
        try { et.dispose(); } catch (e2) { }
        return rt;
      } catch (eEnv) { return null; }
    }

    /* ---------- 텍스처 · 재질 ---------- */
    var TEX = {};
    var texNames = ['asphalt', 'road', 'paver', 'grass', 'parkSlot'];
    for (var tn = 0; tn < texNames.length; tn++) TEX[texNames[tn]] = makeCanvasTex(T, texNames[tn]);

    function stdMat(o) { return new T.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.84, metalness: 0.05, side: T.DoubleSide, envMapIntensity: 0.35 }, o)); }
    var MAT = {
      solid: stdMat({}),
      metal: stdMat({ roughness: 0.48, metalness: 0.55, envMapIntensity: 0.85 }),
      glass: stdMat({ roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.82, envMapIntensity: 1.1, emissive: 0x2a4a6a, emissiveIntensity: 0.0 }),
      shell: stdMat({ roughness: 0.82, metalness: 0.05, transparent: false, opacity: 1, envMapIntensity: 0.4 }),
      zone: stdMat({ roughness: 0.9, metalness: 0.0, transparent: true, opacity: 0.62, depthWrite: false, envMapIntensity: 0.1 }),
      emit: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      ground: new T.MeshStandardMaterial({ map: TEX.asphalt, vertexColors: true, roughness: 0.95, metalness: 0.0, side: T.DoubleSide, envMapIntensity: 0.15 }),
      line: new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }),
      planLine: new T.LineBasicMaterial({ color: 0x86bdf2, transparent: true, opacity: 0.55 })
    };
    var ZONE_COL = { dry: 0xe8c07a, cold: 0x4aa3e8, office: 0xb59ae6, site: 0x9aa4ae, slab: 0xb9c1ca, roof: 0x8c97a4 };
    var GROUND_COL = { asphalt: 0x9a9ea3, road: 0x8a8f95, paver: 0xd0cec7, parkSlot: 0xc4c6c6, grass: 0xa8bf95 };
    var GROUND_TEX = { asphalt: TEX.asphalt, road: TEX.road, paver: TEX.paver, parkSlot: TEX.parkSlot, grass: TEX.grass };
    var GROUND_MAT = {};
    function getGroundMat(k) {
      if (GROUND_MAT[k]) return GROUND_MAT[k];
      GROUND_MAT[k] = new T.MeshStandardMaterial({ map: GROUND_TEX[k] || TEX.asphalt, vertexColors: true, roughness: 0.95, metalness: 0.0, side: T.DoubleSide, envMapIntensity: 0.15 });
      return GROUND_MAT[k];
    }

    /* ---------- PBR 표면 텍스처 (2027-01-02 — 용산 포르쉐타워 3D급) ----------
       파사드 한 장 = 가로 4m × 세로 1개 층고(fh). uv 는 GeoBuilder 가 월드 좌표(m)로 넣고
       texture.repeat 이 (1/4, 1/fh) 를 곱합니다. (color · roughness · bump · emissive)
       kind: 'curtain' 도심 유리 커튼월(오피스·호텔·데이터센터) · 'metal' 물류센터 절판 금속 패널 */
    function mkCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
    function mkRepeatTex(canvas, srgb, rx, ry) {
      var t = new T.CanvasTexture(canvas);
      t.wrapS = t.wrapT = T.RepeatWrapping;
      if (srgb) { try { t.encoding = T.sRGBEncoding; } catch (e) { } }
      t.anisotropy = 8;
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
      return t;
    }
    function mkPbrSet(kind, fh) {
      var S = 512;
      var rnd = (function (s) { return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })(kind === 'curtain' ? 707 : (kind === 'metal' ? 919 : 1313));
      var mC = mkCanvas(S, S), rC = mkCanvas(S, S), bC = mkCanvas(S, S), eC = mkCanvas(S, S);
      var m = mC.getContext('2d'), r = rC.getContext('2d'), b = bC.getContext('2d'), e = eC.getContext('2d');
      var i, x, y, g;
      r.fillStyle = '#4c4c4c'; r.fillRect(0, 0, S, S);          /* roughness: 밝을수록 거칢(0.3~0.95) */
      b.fillStyle = '#000000'; b.fillRect(0, 0, S, S);        /* bump: 높이 */
      e.fillStyle = '#000000'; e.fillRect(0, 0, S, S);        /* emissive: 야간 창 불빛 */
      if (kind === 'curtain') {
        /* 유리 커튼월 — 한 층(fh) = 가로 2베이. 상단 11% 는 스팬드럴(층간 띠), 나머지 유리 */
        var spH = Math.round(S * 0.11);
        for (var bay = 0; bay < 2; bay++) {
          var bx = bay * (S / 2), bw = S / 2;
          /* 유리 — 강철빛 청회색(채도 낮춤) 그라디언트 · 위에서 아래로 어두워짐 */
          var top = 62 + Math.round(rnd() * 16);
          g = m.createLinearGradient(0, spH, 0, S);
          g.addColorStop(0, 'rgb(' + top + ',' + (top + 20) + ',' + (top + 50) + ')');
          g.addColorStop(0.55, 'rgb(' + (top - 22) + ',' + (top - 2) + ',' + (top + 30) + ')');
          g.addColorStop(1, 'rgb(' + (top - 42) + ',' + (top - 24) + ',' + (top + 6) + ')');
          m.fillStyle = g; m.fillRect(bx + 5, spH, bw - 10, S - spH);
          /* 유리 반사 사선 하이라이트 */
          m.save(); m.beginPath(); m.rect(bx + 5, spH, bw - 10, S - spH); m.clip();
          m.fillStyle = 'rgba(205,228,250,0.16)';
          m.beginPath(); m.moveTo(bx + bw * 0.30, spH); m.lineTo(bx + bw * 0.56, spH); m.lineTo(bx + bw * 0.22, S); m.lineTo(bx - bw * 0.04, S); m.closePath(); m.fill();
          m.restore();
          /* 창틀 안 패널 구분(세로) */
          m.fillStyle = '#c2cbd4'; m.fillRect(bx + bw / 2 - 3, spH, 6, S - spH);
          /* roughness/bump: 유리 매끈(어둡게), 프레임(밝고 높게) */
          r.fillStyle = '#2a2a2a'; r.fillRect(bx + 5, spH, bw - 10, S - spH);
          b.fillStyle = '#1b1b1b'; b.fillRect(bx + 5, spH, bw - 10, S - spH);
          r.fillStyle = '#9a9a9a'; r.fillRect(bx + bw / 2 - 3, spH, 6, S - spH);
          b.fillStyle = '#e0e0e0'; b.fillRect(bx + bw / 2 - 3, spH, 6, S - spH);
          /* 야간 불빛 — 베이별 확률로 켜짐 */
          if (rnd() < 0.62) {
            var lit = 214 + Math.round(rnd() * 40);
            var lg = e.createLinearGradient(0, spH, 0, S);
            lg.addColorStop(0, 'rgb(' + lit + ',' + Math.round(lit * 0.84) + ',' + Math.round(lit * 0.56) + ')');
            lg.addColorStop(1, 'rgb(' + Math.round(lit * 0.62) + ',' + Math.round(lit * 0.5) + ',' + Math.round(lit * 0.32) + ')');
            e.fillStyle = lg; e.fillRect(bx + 5, spH + 2, bw - 10, S - spH - 4);
            /* 불 켜진 창 안쪽 어둡게(천장등 위치·집기 실루엣) */
            e.fillStyle = 'rgba(0,0,0,0.22)'; e.fillRect(bx + bw * 0.25, S * 0.72, bw * 0.5, S * 0.2);
            r.fillStyle = '#3a3a3a'; r.fillRect(bx + 5, spH, bw - 10, S - spH);
          }
        }
        /* 스팬드럴 띠(층간) — 어두운 금속 */
        m.fillStyle = '#3a4552'; m.fillRect(0, 0, S, spH);
        m.fillStyle = '#54606f'; m.fillRect(0, 0, S, 3);
        r.fillStyle = '#8c8c8c'; r.fillRect(0, 0, S, spH);
        b.fillStyle = '#c0c0c0'; b.fillRect(0, 0, S, spH);
        /* 세로 멀리온 */
        for (i = 0; i < 3; i++) {
          x = i === 2 ? S - 6 : i * (S / 2) - 3;
          m.fillStyle = '#c8d1da'; m.fillRect(x, 0, 6, S);
          r.fillStyle = '#9a9a9a'; r.fillRect(x, 0, 6, S);
          b.fillStyle = '#f0f0f0'; b.fillRect(x, 0, 6, S);
        }
        /* 바닥 띠 */
        m.fillStyle = '#4a5563'; m.fillRect(0, S - 5, S, 5);
      } else if (kind === 'metal') {
        /* 물류센터 절판 금속 패널 — 가로 리브 + 세로 패널 이음 + 상단 띠창 */
        g = m.createLinearGradient(0, 0, 0, S);
        g.addColorStop(0, '#e2e7ec'); g.addColorStop(0.5, '#d2d9e0'); g.addColorStop(1, '#c4ccd5');
        m.fillStyle = g; m.fillRect(0, 0, S, S);
        r.fillStyle = '#9a9a9a'; r.fillRect(0, 0, S, S);
        for (y = 0; y < S; y += 12) {
          m.fillStyle = 'rgba(255,255,255,0.32)'; m.fillRect(0, y, S, 3);
          m.fillStyle = 'rgba(40,52,66,0.16)'; m.fillRect(0, y + 6, S, 3);
          b.fillStyle = '#d8d8d8'; b.fillRect(0, y, S, 3);
          b.fillStyle = '#303030'; b.fillRect(0, y + 6, S, 3);
          r.fillStyle = 'rgba(0,0,0,0.10)'; r.fillRect(0, y + 6, S, 3);
        }
        /* 세로 패널 이음 */
        for (i = 0; i < 4; i++) {
          x = i * (S / 4);
          m.fillStyle = 'rgba(52,64,78,0.42)'; m.fillRect(x, 0, 3, S);
          m.fillStyle = 'rgba(255,255,255,0.35)'; m.fillRect(x + 3, 0, 2, S);
          b.fillStyle = '#202020'; b.fillRect(x, 0, 3, S);
        }
        /* 상단 띠창 (0.45~0.95m) */
        var wy0 = Math.round(S * 0.055), wy1 = Math.round(S * 0.115);
        for (i = 0; i < 4; i++) {
          var wx = i * (S / 4) + 8, ww = S / 4 - 16;
          m.fillStyle = '#31465a'; m.fillRect(wx, wy0, ww, wy1 - wy0);
          g = m.createLinearGradient(0, wy0, 0, wy1);
          g.addColorStop(0, 'rgba(150,190,225,0.62)'); g.addColorStop(1, 'rgba(40,64,88,0.2)');
          m.fillStyle = g; m.fillRect(wx, wy0, ww, wy1 - wy0);
          m.fillStyle = '#9aa6b2'; m.fillRect(wx + ww / 2 - 2, wy0, 4, wy1 - wy0);
          r.fillStyle = '#2e2e2e'; r.fillRect(wx, wy0, ww, wy1 - wy0);
          b.fillStyle = '#101010'; b.fillRect(wx, wy0, ww, wy1 - wy0);
          if (rnd() < 0.58) {
            e.fillStyle = 'rgb(255,214,150)'; e.fillRect(wx, wy0 + 1, ww, wy1 - wy0 - 2);
            e.fillStyle = 'rgba(0,0,0,0.35)'; e.fillRect(wx, wy0 + 1, ww, 3);
          }
        }
        /* 상·하 패널 이음 */
        m.fillStyle = 'rgba(52,64,78,0.5)'; m.fillRect(0, 0, S, 3); m.fillRect(0, S - 3, S, 3);
        b.fillStyle = '#202020'; b.fillRect(0, 0, S, 3); b.fillRect(0, S - 3, S, 3);
      } else if (kind === 'roof') {
        /* 금속 지붕 — 골진(세로 리브) */
        m.fillStyle = '#aeb9c4'; m.fillRect(0, 0, S, S);
        r.fillStyle = '#7a7a7a'; r.fillRect(0, 0, S, S);
        for (x = 0; x < S; x += 16) {
          m.fillStyle = 'rgba(255,255,255,0.28)'; m.fillRect(x, 0, 4, S);
          m.fillStyle = 'rgba(30,42,56,0.22)'; m.fillRect(x + 7, 0, 5, S);
          b.fillStyle = '#e0e0e0'; b.fillRect(x, 0, 4, S);
          b.fillStyle = '#303030'; b.fillRect(x + 7, 0, 5, S);
        }
        for (i = 0; i < 400; i++) { r.fillStyle = 'rgba(0,0,0,' + (0.02 + rnd() * 0.05).toFixed(3) + ')'; r.fillRect(rnd() * S, rnd() * S, 6, 6); }
      } else {
        /* 콘크리트 (기둥·코어·램프·옹벽) */
        m.fillStyle = '#c3c9d0'; m.fillRect(0, 0, S, S);
        r.fillStyle = '#d6d6d6'; r.fillRect(0, 0, S, S);
        b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
        for (i = 0; i < 5200; i++) {
          var tone = rnd() < 0.5 ? '255,255,255,' : '70,78,88,';
          m.fillStyle = 'rgba(' + tone + (0.02 + rnd() * 0.05).toFixed(2) + ')';
          m.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 3);
          b.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,255,255,' : '0,0,0,') + (0.03 + rnd() * 0.05).toFixed(2) + ')';
          b.fillRect(rnd() * S, rnd() * S, 2, 2);
        }
        for (y = 0; y < S; y += S / 4) {
          m.fillStyle = 'rgba(60,70,82,0.22)'; m.fillRect(0, y, S, 2);
          m.fillStyle = 'rgba(255,255,255,0.16)'; m.fillRect(0, y + 2, S, 1);
          b.fillStyle = '#3a3a3a'; b.fillRect(0, y, S, 2);
        }
      }
      var ry = 1 / Math.max(2.6, fh || 4);
      return { map: mkRepeatTex(mC, true, 1 / 4, ry), rough: mkRepeatTex(rC, false, 1 / 4, ry), bump: mkRepeatTex(bC, false, 1 / 4, ry), emis: mkRepeatTex(eC, true, 1 / 4, ry) };
    }
    var PBR_CACHE = {};
    function getPbrSet(kind, fh) {
      var k = kind + '|' + Math.round((fh || 4) * 10);
      if (!PBR_CACHE[k]) PBR_CACHE[k] = mkPbrSet(kind, fh);
      return PBR_CACHE[k];
    }
    /* 파사드 재질 — 건물 유형(랙 보유 물류센터 → 절판 금속 / 그 외 도심 건물 → 유리 커튼월)에 따라
       MAT.shell 에 PBR 텍스처를 붙입니다. 실내 투시에서도 같은 재질을 반투명으로 씁니다. */
    var facadeKindNow = 'metal';
    function applyFacadeMat(m) {
      try {
        var hasRack = false, i;
        for (i = 0; i < m.prims.length; i++) { var p = m.prims[i]; if (p.t === 'box' && (p.kind === 'rackDry' || p.kind === 'rackCold')) { hasRack = true; break; } }
        var kind = m.facade || (hasRack ? 'metal' : 'curtain');
        var fh = (m.floors && m.floors[0] && m.floors[0].h) || 4;
        facadeKindNow = kind;
        var set = getPbrSet(kind, fh);
        MAT.shell.map = set.map; MAT.shell.roughnessMap = set.rough; MAT.shell.bumpMap = set.bump; MAT.shell.bumpScale = 0.9;
        MAT.shell.emissiveMap = set.emis; MAT.shell.emissive = new T.Color(0xffffff);
        MAT.shell.roughness = 1.0; MAT.shell.metalness = (kind === 'curtain') ? 0.18 : 0.18;
        MAT.shell.envMapIntensity = (kind === 'curtain') ? 0.85 : 0.55;
        MAT.shell.needsUpdate = true;
        /* 기둥·코어·램프 등 solid — 콘크리트 PBR, 지붕·캐노피 metal — 금속 골판 */
        var con = getPbrSet('concrete', 4), roof = getPbrSet('roof', 4);
        MAT.solid.map = con.map; MAT.solid.roughnessMap = con.rough; MAT.solid.bumpMap = con.bump; MAT.solid.bumpScale = 0.5; MAT.solid.roughness = 1.0; MAT.solid.metalness = 0.04; MAT.solid.needsUpdate = true;
        MAT.metal.map = roof.map; MAT.metal.roughnessMap = roof.rough; MAT.metal.bumpMap = roof.bump; MAT.metal.bumpScale = 0.7; MAT.metal.roughness = 1.0; MAT.metal.metalness = 0.55; MAT.metal.needsUpdate = true;
      } catch (eFac) { }
    }

    /* ---------- 그룹 ---------- */
    var world = new T.Group(); scene.add(world);
    var groups = {
      shell: new T.Group(), site: new T.Group(), dock: new T.Group(), ramp: new T.Group(), plan: new T.Group(), terrain: new T.Group(),
      floors: {}, roof: null, roofMesh: null, lamps: [], ceilLights: [], labels: [], pointLights: []
    };
    world.add(groups.shell); world.add(groups.site); world.add(groups.dock); world.add(groups.ramp); world.add(groups.plan); world.add(groups.terrain);

    var model = null;
    var state = host.getState();
    var clipPlane = new T.Plane(new T.Vector3(0, -1, 0), 100000);
    var drawLine = null;
    var disposed = false;
    var lastCamKey = '';
    var lastTod = '';
    var needsRender = true;

    /* ══════════════════════════════════════════════════════════════════════
       🛰️ 브이월드 위성지도 바닥 레이어 — 2027-01-02 (기본 ON)
       · 모델이 서면(스펙 모델 · geo 있음) 위성 타일을 바로 시도합니다(기본 ON, want=true).
         타일이 깔리면 기본 잔디 바닥·대지 잔디 판·지형(DEM) 메시를 숨기고 그 위에
         건물·도크·램프·차선·주차·도로 설계 레이어를 얹습니다.
         지형(DEM)이 있으면 타일을 지형 표고에 맞춰 드레이프해 경사도 그대로 보입니다.
       · 토글 OFF → 숨겼던 기본 지형을 그대로 되돌립니다.
       · 키 없음·네트워크/CORS·403·타일 없음·11초 타임아웃 → satFail 로 기본 지형 자동 폴백 + 안내.
       ══════════════════════════════════════════════════════════════════════ */
    var SAT_Y = 0.012;   /* 위성 타일 평면 높이(m) — GL 기준면 바로 위, 대지 도로·주차 판(0.028~0.036) 아래 */
    var sat = { want: true, on: false, loading: false, token: 0, group: null, prev: null, loaded: 0, failed: 0, tiles: 0, source: '', zoom: 0, R: 0, timer: 0, anchor: '', failedKey: '', hide: [], note: '', planAt: 0, lastD: 0, stillAt: 0, terrKey: '' };

    function satTerrPrim() {
      if (!model || !model.prims) return null;
      for (var i = 0; i < model.prims.length; i++) if (model.prims[i].t === 'terrain') return model.prims[i];
      return null;
    }
    function satShown() { return !!(sat.on && sat.group && sat.loaded > 0); }
    function applySatGround() {
      var hide = satShown();
      for (var i = 0; i < sat.hide.length; i++) { try { sat.hide[i].visible = !hide; } catch (e) { /* noop */ } }
      if (sat.group) { try { sat.group.visible = hide; } catch (e2) { /* noop */ } }
      needsRender = true;
    }
    function satNoteText() {
      if (sat.loading) return '브이월드 위성지도(Hybrid→Satellite)를 불러오는 중…';
      if (satShown()) return '바닥: 브이월드 위성지도(' + (String(sat.source).indexOf('Hybrid') === 0 ? '영상·라벨' : '영상') + ') © VWorld(국토교통부)' + (sat.failed ? ' · 일부 타일 누락 ' + sat.failed + '장' : '');
      return sat.note || '';
    }
    function satInfo() {
      var C = satCfg();
      return { on: !!sat.on, loading: !!sat.loading, loaded: sat.loaded, failed: sat.failed, tiles: sat.tiles, source: sat.source, zoom: sat.zoom, R: Math.round(sat.R || 0), geo: !!sat.anchor, hasKey: !!C.key, want: !!sat.want, note: satNoteText() };
    }
    function satNotify() { if (typeof host.onSat === 'function') { try { host.onSat(satInfo()); } catch (e) { /* noop */ } } }
    /* 시간대에 따른 위성영상 톤 — 주간 원색 / 노을 따뜻한 톤 / 야간 어둡게(건물·가로등과 톤 맞춤) */
    function satTint(tod) {
      if (!sat.group) return;
      var hx = tod === 'night' ? 0x3e4a5e : (tod === 'dusk' ? 0xc8b4a6 : 0xffffff);
      sat.group.traverse(function (o) { if (o.material && o.material.color) { try { o.material.color.setHex(hx); } catch (e) { } } });
    }
    function satToast(msg) { if (typeof host.onToast === 'function') { try { host.onToast(msg, 'warn'); } catch (e) { /* noop */ } } }
    function satKillGroup(g) {
      if (!g) return;
      try { world.remove(g); } catch (e0) { }
      g.traverse(function (o) {
        if (o.geometry) { try { o.geometry.dispose(); } catch (eg) { } }
        if (o.material) { try { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } catch (em) { } }
      });
    }
    function satClearGroup() {
      try { clearTimeout(sat.timer); } catch (e0) { }
      satKillGroup(sat.group); satKillGroup(sat.prev);
      sat.group = null; sat.prev = null; sat.loaded = 0; sat.failed = 0; sat.tiles = 0;
    }
    function satFail(msg) {
      if (!sat.on && !sat.loading) return;
      sat.token++; sat.on = false; sat.loading = false;
      sat.failedKey = sat.anchor || '';
      sat.note = '브이월드 위성지도를 불러오지 못해 기본 지형으로 표시합니다 — ' + (msg || '오류');
      satClearGroup(); applySatGround(); satNotify();
      satToast(sat.note);
    }
    function satTileMesh(t, img, terrPrim) {
      var tex = new T.Texture(img);
      tex.needsUpdate = true;
      try { tex.encoding = T.sRGBEncoding; } catch (e3) { }
      tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter;
      try { tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); } catch (eA) { }
      var mat = new T.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.08 });
      var mesh;
      if (terrPrim) {
        /* 지형(DEM)이 있으면 타일을 지형 표고에 맞춰 드레이프(경사·성토/절토 표현 유지) */
        var SEG = 16;
        var geoD = new T.PlaneGeometry(t.w, t.h, SEG, SEG);
        var pos = geoD.attributes.position;
        for (var vi = 0; vi < pos.count; vi++) {
          var lx = pos.getX(vi), ly = pos.getY(vi);
          var hh = terrHeightAt(terrPrim, t.cx + lx, t.cz - ly);
          pos.setZ(vi, hh + SAT_Y);
        }
        pos.needsUpdate = true;
        geoD.computeVertexNormals(); geoD.computeBoundingSphere();
        mesh = new T.Mesh(geoD, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(t.cx, 0, t.cz);
      } else {
        mesh = new T.Mesh(new T.PlaneGeometry(t.w, t.h), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(t.cx, SAT_Y, t.cz);
      }
      mesh.receiveShadow = true;
      return mesh;
    }
    function satBuild(plan, C, src, centerImg, centerTile, tok) {
      var oldG = sat.group;
      sat.prev = oldG || null;
      sat.group = null;
      var grp = new T.Group(); grp.name = 'satellite';
      /* 다시 계획할 때(확대/축소)는 새 타일이 다 올 때까지 기존 위성 타일을 그대로 두고 새 그룹을 살짝 위에 겹칩니다 */
      if (oldG) grp.position.y = 0.0015;
      sat.group = grp;
      world.add(grp);
      var terrPrim = satTerrPrim();
      sat.terrKey = terrPrim ? 'T' : 'F';
      var pending = plan.tiles.length;
      function finish() {
        if (tok !== sat.token || !sat.on) return;
        sat.loading = false;
        try { clearTimeout(sat.timer); } catch (e0) { }
        if (!sat.loaded) { satFail('타일을 받지 못했습니다'); return; }
        if (sat.prev) { satKillGroup(sat.prev); sat.prev = null; }
        grp.position.y = 0;
        sat.note = '';
        satTint(state.tod || 'day');
        applySatGround(); satNotify();
        try { renderer.shadowMap.needsUpdate = true; } catch (eS) { }
      }
      plan.tiles.forEach(function (t) {
        var p = (t === centerTile) ? Promise.resolve(centerImg) : satLoadImg(satUrlFor(C.key, src.layer, src.ext, plan.z, t.x, t.y), 11000);
        p.then(function (img) {
          if (tok !== sat.token || !sat.on) return;
          if (!img) { sat.failed++; pending--; if (pending <= 0) finish(); return; }
          try {
            grp.add(satTileMesh(t, img, terrPrim));
            sat.loaded++;
          } catch (e4) { sat.failed++; }
          pending--; if (pending <= 0) finish();
        });
      });
      needsRender = true;
    }
    function satStart(anchor) {
      var C = satCfg();
      var tok = ++sat.token;
      try { clearTimeout(sat.timer); } catch (e0) { }
      sat.failedKey = '';
      sat.anchor = anchor ? anchor.key : '';
      sat.on = false; sat.loading = false;
      if (!anchor) { sat.note = ''; applySatGround(); satNotify(); return false; }
      if (!C.key) {
        sat.note = '브이월드 인증키(vworldKey)가 설정되지 않아 기본 지형으로 표시합니다.';
        applySatGround(); satNotify(); satToast(sat.note); return false;
      }
      var dist = camera.position.distanceTo(controls.target) || 150;
      var R = clamp(dist * 1.9, 240, 780);
      var plan = satPlanFor(anchor.lat, anchor.lng, R);
      sat.on = true; sat.loading = true; sat.source = ''; sat.loaded = 0; sat.failed = 0;
      sat.zoom = plan.z; sat.tiles = plan.tiles.length; sat.R = plan.R;
      sat.planAt = nowMs(); sat.lastD = dist; sat.stillAt = 0; sat.note = '';
      satNotify();
      var center = null, bestD = 1e18;
      plan.tiles.forEach(function (t) { var d = t.cx * t.cx + t.cz * t.cz; if (d < bestD) { bestD = d; center = t; } });
      var si = 0;
      function probe() {
        if (tok !== sat.token || !sat.on) return;
        if (si >= SAT_LAYERS.length) { satFail('타일 응답 없음'); return; }
        var s = SAT_LAYERS[si++];
        satLoadImg(satUrlFor(C.key, s.layer, s.ext, plan.z, center.x, center.y), 6000).then(function (img) {
          if (tok !== sat.token || !sat.on) return;
          if (!img) { probe(); return; }
          sat.source = s.layer + '/' + s.ext;
          satBuild(plan, C, s, img, center, tok);
        });
      }
      probe();
      try { clearTimeout(sat.timer); } catch (e1) { }
      sat.timer = setTimeout(function () {
        if (tok !== sat.token || !sat.on) return;
        if (!sat.loaded) satFail('응답 시간 초과');
      }, 11000);
      return true;
    }
    /* 토글 — on=false 면 기본 지형 복귀, on=true 면 다시 시도(사용자가 직접 켜는 경우 failedKey 초기화) */
    function setSatellite(on) {
      if (!model) return false;
      var anchor = satAnchorOf(model);
      if (!on) {
        sat.want = false;
        sat.token++; sat.on = false; sat.loading = false;
        sat.note = '';
        satClearGroup(); applySatGround(); satNotify();
        return true;
      }
      sat.want = true;
      if (!anchor) { sat.note = '위성지도는 좌표가 있는 스펙 기반 3D 모델(물건·개략 설계)에서만 깔 수 있습니다.'; satNotify(); satToast(sat.note); return false; }
      return satStart(anchor);
    }
    /* 위성지도가 기본 ON 이므로 확대/축소로 보이는 범위가 달라지면 타일 계획을 다시 잡습니다(카메라 멈춤 0.4초 뒤, 반경 22% 이상 차이) */
    function satMaybeReplan() {
      if (!sat.on || sat.loading || !sat.loaded) return;
      var t = nowMs();
      var d = camera.position.distanceTo(controls.target);
      if (!(d > 0)) return;
      if (Math.abs(d - sat.lastD) > 1.5) { sat.lastD = d; sat.stillAt = t; }
      if (!sat.stillAt || t - sat.stillAt < 420 || sat.stillAt <= sat.planAt) return;
      var wantR = clamp(d * 1.9, 240, 780);
      if (!sat.R || Math.abs(wantR / sat.R - 1) < 0.22) return;
      satStart(satAnchorOf(model));
    }
    /* 모델이 새로 서면(스펙·경사·DEM 갱신 포함) — 같은 위치·같은 지형이면 위성을 유지, 새 물건이면 다시 깝니다(기본 ON). */
    function satAfterModel() {
      var anchor = satAnchorOf(model);
      if (!anchor) {
        if (sat.on || sat.loading || sat.group) { sat.token++; sat.on = false; sat.loading = false; satClearGroup(); }
        sat.anchor = ''; sat.failedKey = ''; sat.note = (model && model.id && model.id !== 'empty') ? '좌표가 있는 스펙 모델(물건·개략 설계)에서만 브이월드 위성지도를 깔 수 있습니다.' : '';
        applySatGround(); satNotify(); return;
      }
      var tk = satTerrPrim() ? 'T' : 'F';
      if (sat.anchor === anchor.key && sat.terrKey === tk) {
        if (sat.loading || satShown()) { applySatGround(); satNotify(); return; }
        if (sat.failedKey === anchor.key) { applySatGround(); satNotify(); return; }
      } else {
        sat.token++; sat.on = false; sat.loading = false; satClearGroup();
        if (sat.anchor !== anchor.key) sat.want = true;   /* 새 물건에 들어오면 위성지도 기본 ON */
        sat.anchor = anchor.key; sat.failedKey = ''; sat.note = '';
      }
      if (sat.want) satStart(anchor); else { applySatGround(); satNotify(); }
    }

    /* ---------- 모델 → 메시 ---------- */
    function clearGroup(g) {
      while (g.children.length) {
        var ch = g.children.pop();
        if (ch.geometry) { try { ch.geometry.dispose(); } catch (e) { } }
        if (ch.material && ch.material.__tmp) { try { if (ch.material.map) ch.material.map.dispose(); ch.material.dispose(); } catch (e2) { } }
      }
    }
    function clearModel() {
      clearGroup(groups.shell); clearGroup(groups.site); clearGroup(groups.dock); clearGroup(groups.ramp); clearGroup(groups.plan); clearGroup(groups.terrain);
      Object.keys(groups.floors).forEach(function (k) { clearGroup(groups.floors[k]); world.remove(groups.floors[k]); });
      for (var pli = 0; pli < groups.pointLights.length; pli++) { try { world.remove(groups.pointLights[pli]); } catch (ePl) { } }
      groups.floors = {}; groups.roof = null; groups.roofMesh = null; groups.lamps = []; groups.ceilLights = []; groups.labels = []; groups.pointLights = [];
    }

    function buildModel(m) {
      clearModel();
      model = m;
      sat.hide = [];   /* 🛰️ 위성지도가 깔리면 숨길 기본 바닥(잔디·지형 메시) 목록 — 모델을 새로 그릴 때마다 다시 모음 */
      var ext = m.extent;
      var R = Math.max(ext.w, ext.d, 20);
      var totalH = m.stats.totalH || 10;

      groups._R = R; groups._H = totalH;
      groups._Y0 = m.floors[0].y || 0;

      /* 층별 그룹 생성 */
      for (var fi = 0; fi < m.floors.length; fi++) {
        var fg = new T.Group();
        fg.name = 'floor-' + m.floors[fi].id;
        groups.floors[m.floors[fi].id] = fg;
        world.add(fg);
      }

      /* 빌더 모음: key = group|floor|bucket */
      var B = {};
      function gb(groupKey, floorId, bucket) {
        var key = groupKey + '|' + (floorId || 'G') + '|' + bucket;
        if (!B[key]) B[key] = new GeoBuilder();
        return B[key];
      }
      var lineData = { site: [], dock: [], plan: [], terrain: [], shell: [] };

      var RACK_COL = { rackDry: 0xe08a2e, rackCold: 0x2f8fd6 };
      for (var pi = 0; pi < m.prims.length; pi++) {
        var p = m.prims[pi];
        if (p.t === 'wall') {
          var col = p.cat === 'partition' ? 0xcfd8e3 : (p.cat === 'core' ? 0x9aa6b4 : 0xe3e9f0);
          addWallToGB(gb('shell', null, 'shell'), p.pts, p.closed, p.y0, p.h, p.th || 0.4, col);
        } else if (p.t === 'box') {
          var kind = BOX_KIND[p.kind] || { b: 'solid', c: p.col || 0xd0d6de };
          var c2 = p.col != null && RACK_COL[p.kind] ? RACK_COL[p.kind] : kind.c;
          var gk = p.layer === 'shell' ? 'shell' : ((p.kind === 'rampDeck' || p.kind === 'parapet') ? 'ramp' : (p.layer === 'dock' ? 'dock' : 'floor'));
          var bkt = kind.b;
          if (p.kind === 'roof') {
            gb('roofmesh', null, 'metal').box(p.x, p.y0 + p.h / 2, p.z, p.w, p.h, p.d, c2);
            continue;
          }
          var target = gk === 'floor' ? gb('floor', p.fl, bkt) : gb(gk, null, bkt);
          target.box(p.x, p.y0 + p.h / 2, p.z, p.w, p.h, p.d, c2);
        } else if (p.t === 'plate') {
          var mat = p.mat;
          if (GROUND_TEX[mat]) {
            addPlateToGB(gb('site', null, 'ground:' + mat), p.pts, p.y, GROUND_COL[mat] || 0xffffff, 8);
          } else if (mat === 'roof') {
            /* 지붕 판 — 필지 도형 외곽 그대로. shell 그룹에 넣어 실내 투시에서도 남는다 */
            addPlateToGB(gb('shell', null, 'metal'), p.pts, p.y, ZONE_COL.roof, 0);
          } else if (mat === 'slab') {
            addPlateToGB(gb('floor', p.fl, 'solid'), p.pts, p.y, ZONE_COL.slab, 0);
          } else {
            addPlateToGB(gb('floor', p.fl, 'zone'), p.pts, p.y, ZONE_COL[mat] || 0xaaaaaa, 0);
          }
        } else if (p.t === 'ramp') {
          addRampToGB(gb('ramp', null, 'solid'), p, 0xb9c2cd);
        } else if (p.t === 'rampFlight') {
          addRampFlightToGB(gb('ramp', null, 'solid'), p);
        } else if (p.t === 'rampRibbon') {
          addRampRibbonToGB(gb('ramp', null, 'solid'), p);
        } else if (p.t === 'rampMark') {
          addRampMarkToGB(gb('ramp', null, 'emit'), p);
        } else if (p.t === 'rampArrow') {
          addRampArrowToGB(gb('ramp', null, 'emit'), p);
        } else if (p.t === 'line') {
          var gk2 = p.layer === 'dock' ? 'dock' : (p.layer === 'shell' ? 'shell' : 'site');
          var q = p.closed ? p.pts.concat([p.pts[0]]) : p.pts;
          var lc = p.col != null ? p.col : 0xffffff;
          for (var k = 0; k < q.length - 1; k++) {
            (gk2 === 'dock' ? lineData.dock : (gk2 === 'shell' ? lineData.shell : lineData.site)).push({ a: [q[k][0], p.y, q[k][1]], b: [q[k + 1][0], p.y, q[k + 1][1]], c: lc });
          }
        } else if (p.t === 'lines') {
          lineData.plan = lineData.plan.concat(p.segs);
        } else if (p.t === 'label') {
          var sp = makeLabelSprite(T, p.text, p.cls);
          sp.position.set(p.x, p.y, p.z);
          var fgL = groups.floors[p.fl];
          if (fgL) fgL.add(sp); else groups.site.add(sp);
          groups.labels.push(sp);
          sp.userData.fl = p.fl;
        } else if (p.t === 'lamp') {
          gb('site', null, 'metal').box(p.x, p.h / 2, p.z, 0.28, p.h, 0.28, 0x4b5157);
          gb('site', null, 'metal').box(p.x, p.h + 0.05, p.z - 0.8, 0.22, 0.22, 1.9, 0x4b5157);
          gb('site', null, 'emit').box(p.x, p.h - 0.08, p.z - 1.5, 0.7, 0.16, 0.9, 0xffe1ad);
          var glow = new T.Mesh(new T.SphereGeometry(1.0, 10, 8), new T.MeshBasicMaterial({ color: 0xffdd9c, transparent: true, opacity: 0.0, depthWrite: false }));
          glow.position.set(p.x, p.h - 0.15, p.z - 1.5);
          glow.__tmp = true;
          groups.site.add(glow);
          groups.lamps.push(glow);
        } else if (p.t === 'tree') {
          gb('site', null, 'solid').box(p.x, p.h * 0.22, p.z, 0.4, p.h * 0.44, 0.4, 0x5c4737);
          gb('site', null, 'solid').box(p.x, p.h * 0.62, p.z, p.r * 1.6, p.h * 0.5, p.r * 1.6, 0x4f7f3f);
          gb('site', null, 'solid').box(p.x, p.h * 0.88, p.z, p.r * 1.0, p.h * 0.34, p.r * 1.0, 0x5c8f49);
        } else if (p.t === 'terrain') {
          /* 지형 메시 — DEM 표고 격자의 높이장(패드 평탄화 · 성토/절토 · 옹벽) + 등고선 (2027-01-01) */
          addTerrainToGB(gb('terrain', null, 'solid'), p);
          lineData.terrain = lineData.terrain.concat(terrContours(p));
        }
      }

      /* 빌더 → 메시 */
      applyFacadeMat(m);
      var gbKeys = Object.keys(B);
      for (var bi = 0; bi < gbKeys.length; bi++) {
        var parts = gbKeys[bi].split('|');
        var gKey = parts[0], fId = parts[1], bkt2 = parts[2];
        var geo = B[gbKeys[bi]].build(T);
        if (!geo) continue;
        var isGround = bkt2.indexOf('ground:') === 0;
        var mat = isGround ? getGroundMat(bkt2.slice(7)) : (MAT[bkt2] || MAT.solid);
        var mesh = new T.Mesh(geo, mat);
        mesh.castShadow = !(bkt2 === 'zone' || isGround);
        mesh.receiveShadow = true;
        if (gKey === 'roofmesh') { mesh.userData.isRoof = true; groups.shell.add(mesh); groups.roofMesh = mesh; }
        else if (gKey === 'shell') groups.shell.add(mesh);
        else if (gKey === 'site') { groups.site.add(mesh); if (bkt2 === 'ground:grass') sat.hide.push(mesh); }
        else if (gKey === 'dock') groups.dock.add(mesh);
        else if (gKey === 'ramp') groups.ramp.add(mesh);
        else if (gKey === 'terrain') { groups.terrain.add(mesh); sat.hide.push(mesh); }
        else if (gKey === 'floor') { var fgrp = groups.floors[fId]; if (fgrp) fgrp.add(mesh); }
      }

      /* 라인 */
      function addLines(list, group, yCol, plan) {
        if (!list.length) return;
        var pos = [], col = [], hasC = false;
        for (var i = 0; i < list.length; i++) {
          var s = list[i];
          if (plan) {
            pos.push(s[0], 0.07, s[1], s[2], 0.07, s[3]);
          } else {
            pos.push(s.a[0], s.a[1], s.a[2], s.b[0], s.b[1], s.b[2]);
            var cc = s.c, r = ((cc >> 16) & 255) / 255, g = ((cc >> 8) & 255) / 255, b = (cc & 255) / 255;
            col.push(r, g, b, r, g, b); hasC = true;
          }
        }
        var lg = new T.BufferGeometry();
        lg.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        if (plan) {
          var lmesh = new T.LineSegments(lg, MAT.planLine); groups.plan.add(lmesh);
        } else {
          lg.setAttribute('color', new T.Float32BufferAttribute(col, 3));
          var lm = new T.LineSegments(lg, MAT.line); group.add(lm);
        }
      }
      addLines(lineData.site, groups.site);
      addLines(lineData.dock, groups.dock);
      addLines(lineData.plan, groups.plan, null, true);
      addLines(lineData.terrain, groups.terrain);
      addLines(lineData.shell, groups.shell);

      /* 기본 바닥(잔디) — 외부 반경 */
      if (!model.image || true) {
        var gGeo = new T.PlaneGeometry(R * 3.2, R * 3.2, 1, 1);
        var gTex = TEX.grass.clone(); gTex.needsUpdate = true; gTex.wrapS = gTex.wrapT = T.RepeatWrapping; gTex.repeat.set(R * 0.35, R * 0.35);
        var gMat = new T.MeshStandardMaterial({ map: gTex, color: 0xa9bf96, roughness: 1.0, metalness: 0.0 });
        gMat.__tmp = false;
        var gMesh = new T.Mesh(gGeo, gMat);
        gMesh.rotation.x = -Math.PI / 2;
        var gLow = Math.min(0, groups._Y0 || 0);
        if (m.groundMin != null && isFinite(m.groundMin) && m.groundMin < gLow) gLow = m.groundMin;
        gMesh.position.y = gLow - 0.05; gMesh.receiveShadow = true;
        groups.site.add(gMesh);
        sat.hide.push(gMesh);   /* 🛰️ 위성지도가 깔리면 이 기본 잔디 바닥은 숨깁니다 */
      }

      /* 이미지 평면 */
      if (m.image && (m.image.dataUrl || m.image.el)) {
        var imgEl = m.image.el;
        function placeImg(elImg) {
          try {
            var tx = new T.Texture(elImg);
            tx.encoding = T.sRGBEncoding; tx.anisotropy = 4; tx.needsUpdate = true;
            var pg = new T.PlaneGeometry(m.image.w, m.image.d, 1, 1);
            var pm = new T.MeshBasicMaterial({ map: tx, transparent: false, side: T.DoubleSide });
            pm.__tmp = true;
            var pl = new T.Mesh(pg, pm);
            pl.rotation.x = -Math.PI / 2; pl.position.y = 0.015; pl.renderOrder = 1;
            groups.plan.add(pl);
          } catch (eImg) { }
        }
        if (imgEl) placeImg(imgEl);
        else if (m.image.dataUrl) { var im = new Image(); im.onload = function () { if (model === m && !disposed) { placeImg(im); apply(state, { force: true }); } }; im.src = m.image.dataUrl; }
      }

      /* 층별 천장 조명(야간) — 지붕 높이에 발광 평면 */
      for (var f2 = 0; f2 < m.floors.length; f2++) {
        var fl = m.floors[f2];
        var fb = floorFootprint(fl.id);
        if (!fb) continue;
        var cm = new T.MeshBasicMaterial({ color: 0xffe6bc, transparent: true, opacity: 0.0, depthWrite: false, side: T.DoubleSide });
        cm.__tmp = true;
        var cgeo = new T.PlaneGeometry(fb.w * 0.92, fb.d * 0.92, 1, 1);
        var cpl = new T.Mesh(cgeo, cm);
        cpl.rotation.x = -Math.PI / 2;
        cpl.position.set(fb.cx, fl.y + fl.h - 0.45, fb.cz);
        cpl.visible = false;
        var fgrp2 = groups.floors[fl.id];
        if (fgrp2) fgrp2.add(cpl);
        groups.ceilLights.push({ mesh: cpl, mat: cm });
      }

      /* 야간 조명(가로등·도크·야드) — 낮에는 0 */
      for (var nli = 0; nli < 6; nli++) {
        var ang = nli / 6 * Math.PI * 2 + 0.5;
        var nlx = Math.cos(ang) * R * 0.38, nlz = Math.sin(ang) * R * 0.38;
        var npl = new T.PointLight(0xffd9a0, 0, R * 0.95, 1.8);
        npl.position.set(nlx, Math.min(12, totalH * 0.5 + 3), nlz);
        npl.visible = false;
        world.add(npl);
        groups.pointLights.push(npl);
      }

      /* 그림자 범위 · 안개 */
      try {
        var shR = R * 0.72;
        sun.shadow.camera.left = -shR; sun.shadow.camera.right = shR;
        sun.shadow.camera.top = shR; sun.shadow.camera.bottom = -shR;
        sun.shadow.camera.near = 1; sun.shadow.camera.far = R * 5;
        sun.shadow.camera.updateProjectionMatrix();
      } catch (eSh) { }
      scene.fog = new T.Fog(0xb7c6d4, R * 2.2, R * 8.5);
      skyDome.scale.setScalar(Math.max(1, R * 3.2 / 1800 + 0.35));
      lastCamKey = '';
      lastTod = '';
      needsRender = true;
      try { renderer.shadowMap.needsUpdate = true; } catch (eSh2) { }
      /* 🛰️ 위성지도가 켜져 있으면 새로 그린 기본 바닥·지형 메시를 다시 숨김 */
      applySatGround();
    }

    function floorFootprint(fid) {
      var fgrp = groups.floors[fid];
      if (!fgrp) return null;
      var box = new T.Box3();
      var has = false;
      for (var i = 0; i < fgrp.children.length; i++) {
        var ch = fgrp.children[i];
        if (!ch.geometry || ch.isSprite) continue;
        ch.geometry.computeBoundingBox();
        if (!ch.geometry.boundingBox) continue;
        box.union(ch.geometry.boundingBox); has = true;
      }
      if (!has) return null;
      var cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
      return { cx: cx, cz: cz, w: box.max.x - box.min.x, d: box.max.z - box.min.z };
    }

    function buildingCenter() {
      if (!model) return { x: 0, z: 0, w: 100, d: 100 };
      var bx = new T.Box3(); var has = false;
      ['shell'].forEach(function (k) {
        for (var i = 0; i < groups[k].children.length; i++) {
          var ch = groups[k].children[i];
          if (!ch.geometry || ch.isSprite) continue;
          ch.geometry.computeBoundingBox();
          if (ch.geometry.boundingBox) { bx.union(ch.geometry.boundingBox); has = true; }
        }
      });
      if (!has) return { x: 0, z: 0, w: model.extent.w, d: model.extent.d };
      return { x: (bx.min.x + bx.max.x) / 2, z: (bx.min.z + bx.max.z) / 2, w: bx.max.x - bx.min.x, d: bx.max.z - bx.min.z };
    }

    /* 실내 카메라 위치: 렉·박스와 가장 여유 있는 통로 z 를 찾음 */
    function pickIndoorZ(m, flId, camX, z0, z1) {
      var boxes = [];
      for (var i = 0; i < m.prims.length; i++) {
        var p = m.prims[i];
        if (p.t === 'box' && p.fl === flId && (p.kind === 'rackDry' || p.kind === 'rackCold' || p.kind === 'office' || p.kind === 'core' || p.kind === 'stairCore' || p.kind === 'column')) boxes.push(p);
      }
      var czm = (z0 + z1) / 2, best = czm, bestScore = -1e9;
      for (var z = z0 + 1.5; z <= z1 - 1.5; z += 0.5) {
        var c = 1e9;
        for (var b = 0; b < boxes.length; b++) {
          var bx = boxes[b];
          if (Math.abs(camX - bx.x) > bx.w / 2 + 0.6) continue;
          var dz = Math.abs(z - bx.z) - bx.d / 2;
          if (dz < c) c = dz;
          if (c < 0) break;
        }
        var score = c - Math.abs(z - czm) * 0.05;
        if (score > bestScore) { bestScore = score; best = z; }
      }
      return best;
    }

    function dockInfo() {
      if (!model) return null;
      var xs = [], zs = [];
      for (var i = 0; i < model.prims.length; i++) {
        var p = model.prims[i];
        if (p.t === 'box' && p.kind === 'dockBay') { xs.push(p.x); zs.push(p.z); }
        if (p.t === 'box' && p.kind === 'canopy') { xs.push(p.x); zs.push(p.z); }
      }
      if (!xs.length) return null;
      var cx = 0, cz = 0;
      for (var j = 0; j < xs.length; j++) { cx += xs[j]; cz += zs[j]; }
      cx /= xs.length; cz /= zs.length;
      return { x: cx, z: cz };
    }

    /* ---------- 시간대 ---------- */
    var _sunDir = new T.Vector3();
    function applyTod(tod) {
      var cfg = TOD_CFG[tod] || TOD_CFG.day;
      skyUni.cTop.value.setHex(cfg.skyTop); skyUni.cHor.value.setHex(cfg.skyHor); skyUni.cGnd.value.setHex(cfg.skyGnd);
      skyUni.cSun.value.setHex(cfg.sunCol); skyUni.sunAmt.value = cfg.sunAmt; skyUni.starAmt.value = cfg.star;
      _sunDir.set(cfg.sunDir[0], cfg.sunDir[1], cfg.sunDir[2]).normalize();
      skyUni.sunDir.value.copy(_sunDir);
      var envRT = ensureEnv(tod);
      scene.environment = envRT ? envRT.texture : null;
      scene.fog.color.setHex(cfg.fog);
      var R = groups._R || 120;
      var H = groups._H || 12;
      var bc = buildingCenter();
      var dist = R * 1.9 + H;
      sun.color.setHex(cfg.sunColor); sun.intensity = cfg.sunInt;
      sun.position.set(bc.x + _sunDir.x * dist, H * 0.4 + _sunDir.y * dist, bc.z + _sunDir.z * dist);
      sunTarget.position.set(bc.x, H * 0.25, bc.z);
      hemi.color.setHex(cfg.hemiSky); hemi.groundColor.setHex(cfg.hemiGnd); hemi.intensity = cfg.hemiInt;
      fill.color.setHex(cfg.fillColor); fill.intensity = cfg.fillInt; fill.position.set(bc.x - R * 0.8, R * 0.5, bc.z - R * 0.7);
      rim.color.setHex(cfg.rimColor); rim.intensity = cfg.rimInt; rim.position.set(bc.x + R * 0.7, R * 0.35, bc.z + R * 0.8);
      renderer.toneMappingExposure = cfg.exposure;
      MAT.glass.emissiveIntensity = cfg.glassEmis;
      /* 파사드(커튼월·절판 패널) 창 불빛 — 주간에는 꺼지고 야간에 켜집니다 */
      MAT.shell.emissiveIntensity = cfg.glassEmis * (facadeKindNow === 'curtain' ? 1.25 : 0.95);
      /* 가로등 글로우 */
      for (var i = 0; i < groups.lamps.length; i++) { groups.lamps[i].material.opacity = cfg.lamp * 0.85; groups.lamps[i].visible = cfg.lamp > 0.05; }
      /* 천장 조명(야간·노을) */
      var cl = (state.view === 'indoor' || state.view === 'slice') ? cfg.night * 0.24 : 0;
      for (var k = 0; k < groups.ceilLights.length; k++) {
        groups.ceilLights[k].mat.opacity = (state.view === 'indoor') ? Math.max(0.06, cl) : cfg.night * 0.05;
        groups.ceilLights[k].mesh.visible = cfg.night > 0.1;
      }
      for (var pl = 0; pl < groups.pointLights.length; pl++) {
        groups.pointLights[pl].intensity = cfg.night * 0.22;
        groups.pointLights[pl].visible = cfg.night > 0.05;
      }
      lastTod = tod;
      try { satTint(tod); } catch (eSatT) { }
      needsRender = true;
      try { renderer.shadowMap.needsUpdate = true; } catch (eSh3) { }
    }

    /* ---------- 클리핑 · 표시 ---------- */
    function sliceCutY() {
      var H = groups._H || 10;
      var Y0 = groups._Y0 || 0;
      if (state.view === 'slice') return Y0 + H * clamp(state.slice, 0, 100) / 100;
      if (state.view === 'top') {
        var fl = null;
        if (model) for (var i = 0; i < model.floors.length; i++) if (model.floors[i].id === state.floor) fl = model.floors[i];
        if (fl) return fl.y + fl.h - 0.05;
        return Y0 + H;
      }
      return Y0 + H;
    }
    function applyClip() {
      var on = (state.view === 'slice' || state.view === 'top');
      if (on) {
        clipPlane.constant = sliceCutY();
        renderer.clippingPlanes = [clipPlane];
      } else {
        renderer.clippingPlanes = [];
      }
    }
    function applyVisibility() {
      var indoor = state.view === 'indoor';
      var H = groups._H || 10;
      var cutY = sliceCutY();
      var cutOn = (state.view === 'slice' || state.view === 'top');
      groups.shell.visible = state.layers.shell;
      /* 실내 투시: 외벽 반투명 */
      if (MAT.shell.transparent !== indoor) {
        MAT.shell.transparent = indoor; MAT.shell.opacity = indoor ? 0.14 : 1; MAT.shell.depthWrite = !indoor;
        MAT.shell.needsUpdate = true;
      }
      if (MAT.glass.opacity !== (indoor ? 0.28 : 0.82)) { MAT.glass.opacity = indoor ? 0.28 : 0.82; }
      /* 지붕은 실내/단면(지붕 아래 절단)/탑뷰에서 숨김 */
      var roofHidden = indoor || (cutOn && cutY < (groups._Y0 || 0) + H - 0.01);
      for (var i = 0; i < groups.shell.children.length; i++) {
        var ch = groups.shell.children[i];
        if (ch.userData && ch.userData.isRoof) ch.visible = !roofHidden;
      }
      groups.site.visible = state.layers.site;
      groups.dock.visible = state.layers.dock && !indoor;
      groups.ramp.visible = state.layers.dock;   /* 차량 램프는 실내 투시에서도 보임 */
      groups.plan.visible = state.layers.plan;
      groups.terrain.visible = (state.layers.terrain !== false);
      var ids = Object.keys(groups.floors);
      for (var f = 0; f < ids.length; f++) {
        var fid = ids[f], fg = groups.floors[fid];
        var sel = !state.floor || state.floor === fid;
        fg.visible = state.layers.structure && (!indoor || sel);
      }
      /* 라벨: 실내 투시에서는 숨기고, 절단면 위 라벨도 숨김 */
      for (var lb = 0; lb < groups.labels.length; lb++) {
        var sp = groups.labels[lb];
        sp.visible = !indoor && (!cutOn || sp.position.y < cutY);
      }
    }

    /* ---------- 카메라 ---------- */
    function viewParams() {
      var m = model || emptyModel();
      var ext = m.extent, R = Math.max(ext.w, ext.d, 20), H = m.stats.totalH || 10;
      var target = [0, H * 0.3, 0], az = 35, el = 30, dist = Math.max(R * 1.02 + H * 0.55, H * 1.7) + H * 0.15;
      /* 스펙 기반 추정 매스 — 고층(고밀) 매스가 화면을 덮지 않게 높이 비례해 카메라를 뒤로 (2027-01-01) */
      if (model && model.sourceType === 'spec' && state.view === 'aerial') dist = Math.max(R * 1.06 + H * 0.95, H * 2.1) + H * 0.2;
      if (state.view === 'slice') { az = 40; el = 32; dist = Math.max(R * 1.05 + H * 0.55, H * 1.7) + H * 0.15; target = [0, H * 0.25, 0]; }
      else if (state.view === 'indoor') {
        var fl = null;
        for (var i = 0; i < m.floors.length; i++) if (m.floors[i].id === state.floor) fl = m.floors[i];
        if (!fl) fl = m.floors[0];
        var fb = floorFootprint(fl.id);
        if (!fb) { var bci = buildingCenter(); fb = { cx: bci.x, cz: bci.z, w: bci.w, d: bci.d }; }
        var fw = Math.max(12, fb.w), fd = Math.max(12, fb.d);
        var camX = fb.cx + fw / 2 - Math.min(4, fw * 0.06);
        /* 랙 구역이 있으면 랙 구역 안쪽 끝에서 통로를 따라 들여다본다 */
        var rackX1 = null, rackZ0 = null, rackZ1 = null;
        for (var rpi = 0; rpi < m.prims.length; rpi++) {
          var rpp = m.prims[rpi];
          if (rpp.t === 'box' && rpp.fl === fl.id && (rpp.kind === 'rackDry' || rpp.kind === 'rackCold')) {
            var rx1 = rpp.x + rpp.w / 2;
            if (rackX1 === null || rx1 > rackX1) rackX1 = rx1;
            if (rackZ0 === null || rpp.z - rpp.d / 2 < rackZ0) rackZ0 = rpp.z - rpp.d / 2;
            if (rackZ1 === null || rpp.z + rpp.d / 2 > rackZ1) rackZ1 = rpp.z + rpp.d / 2;
          }
        }
        if (rackX1 !== null) camX = rackX1 - 2.0;
        var scanZ0 = fb.cz - fd / 2, scanZ1 = fb.cz + fd / 2;
        if (rackX1 !== null && rackZ1 - rackZ0 > 3) { scanZ0 = rackZ0; scanZ1 = rackZ1; }
        var camZ = pickIndoorZ(m, fl.id, camX, scanZ0, scanZ1);
        var camY = fl.y + Math.min(2.6, fl.h * 0.32);
        target = [fb.cx - fw * 0.25, fl.y + 2.0, camZ];
        var ddx = camX - target[0], ddy = camY - target[1], ddz = camZ - target[2];
        dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
        az = Math.atan2(ddx, ddz) / DEG;
        el = Math.asin(clamp(ddy / dist, -1, 1)) / DEG;
      } else if (state.view === 'dock') {
        var di = dockInfo();
        var bc = buildingCenter();
        var outX = di ? (di.x - bc.x) : 0, outZ = di ? (di.z - bc.z) : 1;
        if (Math.abs(outX) < 0.5 && Math.abs(outZ) < 0.5) outZ = 1;
        az = Math.atan2(outX, outZ) / DEG;
        target = [di ? di.x : 0, Math.max(3.6, H * 0.22), di ? di.z : 0];
        dist = Math.max(34, R * 0.40 + H * 0.5);
        el = 10;
      } else if (state.view === 'top') {
        az = 0; el = 89.3; dist = R * 0.98 + H * 0.35; target = [0, 0, 0];
      }
      return { az: az, el: el, dist: dist, target: target };
    }
    function applyCamera(force) {
      var key = state.view + '|' + (state.view === 'indoor' ? state.floor : '') + '|' + (model ? model.id + ':' + (model.stats.totalH || 0) : '');
      if (!force && key === lastCamKey) return;
      lastCamKey = key;
      var vp = viewParams();
      var elR = vp.el * DEG, azR = vp.az * DEG;
      controls.target.set(vp.target[0], vp.target[1], vp.target[2]);
      camera.position.set(
        vp.target[0] + vp.dist * Math.cos(elR) * Math.sin(azR),
        vp.target[1] + vp.dist * Math.sin(elR),
        vp.target[2] + vp.dist * Math.cos(elR) * Math.cos(azR)
      );
      camera.near = Math.max(0.3, vp.dist * 0.004);
      camera.far = Math.max(4000, vp.dist * 12);
      camera.updateProjectionMatrix();
      controls.maxDistance = vp.dist * 3.5;
      controls.minDistance = Math.max(2, vp.dist * 0.05);
      controls.update();
    }

    /* ---------- 상태 반영 ---------- */
    function apply(st, opts2) {
      opts2 = opts2 || {};
      if (st) state = st;
      if (!model) return;
      applyClip();
      applyVisibility();
      applySatGround();
      if (lastTod !== state.tod || opts2.force) applyTod(state.tod);
      applyCamera(!!opts2.camera || !!opts2.force);
      needsRender = true;
      /* 야간 천장 조명 갱신 */
      var cfg = TOD_CFG[state.tod] || TOD_CFG.day;
      for (var k = 0; k < groups.ceilLights.length; k++) {
        groups.ceilLights[k].mat.opacity = state.view === 'indoor' ? Math.max(0.08, cfg.night * 0.26) : cfg.night * 0.045;
      }
    }

    /* ---------- 크기 ---------- */
    function resize() {
      var w = stage.clientWidth || 1, h = stage.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRender = true;
    }

    /* ---------- 렌더 루프 (변경 있을 때만 그림 — 정지 화면에서 GPU 점유 최소) ---------- */
    var rafId = 0;
    function frame() {
      if (disposed) return;
      rafId = global.requestAnimationFrame(frame);
      try {
        var moved = controls.update();
        if (moved) needsRender = true;
        try { if (sat.on && sat.loaded) satMaybeReplan(); } catch (eSR) { }
        if (!needsRender) return;
        needsRender = false;
        /* 스카이돔을 카메라 주변으로 */
        skyDome.position.set(camera.position.x, 0, camera.position.z);
        renderer.render(scene, camera);
      } catch (eR) { handleRenderError(eR); }
    }
    var errCount = 0;
    function handleRenderError(e) {
      errCount++;
      if (errCount > 3) return;
      if (host.onRenderError) host.onRenderError(e);
    }

    /* ---------- 지면 클릭(그리기) ---------- */
    var raycaster = new T.Raycaster();
    var groundPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    var _ndc = new T.Vector2(), _hit = new T.Vector3();
    function groundPoint(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, camera);
      var hit = raycaster.ray.intersectPlane(groundPlane, _hit);
      if (!hit) return null;
      return { x: hit.x, z: hit.z };
    }
    function setDraw(pts, tool) {      if (drawLine) { scene.remove(drawLine); drawLine.geometry.dispose(); drawLine = null; }
      needsRender = true;
      if (!pts || !pts.length) return;
      var arr = [];
      for (var i = 0; i < pts.length; i++) arr.push(pts[i][0], 0.35, pts[i][1]);
      if (pts.length >= 2 && tool !== 'open') arr.push(pts[0][0], 0.35, pts[0][1]);
      var g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(arr, 3));
      drawLine = new T.Line(g, new T.LineBasicMaterial({ color: tool === 'yard' ? 0xffd166 : tool === 'dock' ? 0x7dd3fc : tool === 'cold' ? 0x60a5fa : tool === 'dry' ? 0xfbbf24 : 0xf87171, depthTest: false }));
      drawLine.renderOrder = 50;
      scene.add(drawLine);
    }
    function clearDraw() { setDraw(null); }

    function dispose() {
      disposed = true;
      sat.token++; sat.on = false; sat.loading = false;
      satClearGroup();
      try { global.cancelAnimationFrame(rafId); } catch (e) { }
      try { controls.dispose(); } catch (e2) { }
      clearModel();
      try { renderer.dispose(); } catch (e3) { }
      try { if (canvas.parentNode) canvas.parentNode.removeChild(canvas); } catch (e4) { }
      Object.keys(envCache).forEach(function (k) { try { envCache[k].dispose(); } catch (e5) { } });
    }

    resize();
    global.addEventListener('resize', resize);
    frame();

    return {
      kind: 'webgl',
      setModel: function (m) { buildModel(m); lastCamKey = ''; lastTod = ''; apply(state, { camera: true, force: true }); satAfterModel(); },
      apply: apply,
      resize: resize,      dispose: dispose,
      groundPoint: groundPoint,
      setDraw: setDraw,
      clearDraw: clearDraw,
      /* 🛰️ 브이월드 위성지도 (2027-01-02) */
      setSatellite: setSatellite,
      getSat: satInfo,
      getInfo: function () {
        var vp = viewParams();
        return { kind: 'webgl', az: Math.round(vp.az), el: Math.round(vp.el), dist: Math.round(vp.dist), triangles: renderer.info.render.triangles,
          cam: [Math.round(camera.position.x * 10) / 10, Math.round(camera.position.y * 10) / 10, Math.round(camera.position.z * 10) / 10],
          tgt: [Math.round(controls.target.x * 10) / 10, Math.round(controls.target.y * 10) / 10, Math.round(controls.target.z * 10) / 10] };
      },
      setControlsEnabled: function (on) { controls.enabled = !!on; }
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     5. 2D Canvas 폴백 뷰 — WebGL을 쓸 수 없을 때 같은 모델을 원근 투영으로 그림
     ═══════════════════════════════════════════════════════════════════════ */
  function createFallback2DView(stage, host) {
    var canvas = document.createElement('canvas');
    canvas.className = 'n3d-gl';
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.touchAction = 'none';
    stage.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D 캔버스를 만들 수 없습니다');

    var state = host.getState();
    var model = null;
    var faces = [], lines = [], labels = [];
    var cam = { az: 35, el: 30, dist: 260, tx: 0, ty: 4, tz: 0 };
    var lastKey = '';
    var disposed = false;
    var W = 1, H = 1, DPR = 1;
    var drawPts = null, drawTool = null;

    function resize() {
      DPR = Math.min(global.devicePixelRatio || 1, 2);
      W = stage.clientWidth || 1; H = stage.clientHeight || 1;
      canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      if (state) draw();
    }

    function hexRGB(hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; }
    function pushQuad(out, a, b, c, d, col, meta) {
      out.push({ pts: [a, b, c, d], col: hexRGB(col), y0: Math.min(a[1], b[1], c[1], d[1]), layer: meta.layer, fl: meta.fl, kind: meta.kind, alpha: meta.alpha || 1 });
    }
    function pushBoxFaces(out, x, y0, z, w, h, d, col, meta) {
      var x0 = x - w / 2, x1 = x + w / 2, y1 = y0 + h, z0 = z - d / 2, z1 = z + d / 2;
      pushQuad(out, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col, meta);
      pushQuad(out, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, meta);
      pushQuad(out, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, meta);
      pushQuad(out, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, meta);
      pushQuad(out, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, meta);
    }

    function build(model2) {
      model = model2; faces = []; lines = []; labels = [];
      var m = model, P = m.prims, i, j;
      var ZC = { dry: 0xe8c07a, cold: 0x4aa3e8, office: 0xb59ae6, site: 0x9aa4ae, slab: 0xb9c1ca };
      var GC = { asphalt: 0x9a9ea3, road: 0x8a8f95, paver: 0xd0cec7, parkSlot: 0xc4c6c6, grass: 0xa8bf95 };
      for (i = 0; i < P.length; i++) {
        var p = P[i];
        if (p.t === 'wall') {
          var q = p.closed ? p.pts.concat([p.pts[0]]) : p.pts;
          for (j = 0; j < q.length - 1; j++) {
            var col = p.cat === 'partition' ? 0xcfd8e3 : (p.cat === 'core' ? 0x9aa6b4 : 0xe7ecf2);
            pushQuad(faces, [q[j][0], p.y0, q[j][1]], [q[j + 1][0], p.y0, q[j + 1][1]], [q[j + 1][0], p.y0 + p.h, q[j + 1][1]], [q[j][0], p.y0 + p.h, q[j][1]], col, { layer: 'shell', fl: p.fl });
            pushQuad(faces, [q[j][0], p.y0, q[j][1]], [q[j + 1][0], p.y0, q[j + 1][1]], [q[j + 1][0], p.y0 + p.h, q[j + 1][1]], [q[j][0], p.y0 + p.h, q[j][1]], col, { layer: 'shell', fl: p.fl });
          }
        } else if (p.t === 'box') {
          var bc = p.col != null ? p.col : 0xd0d6de;
          var lay = p.kind === 'rampDeck' ? 'ramp' : (p.layer === 'shell' ? 'shell' : (p.layer === 'dock' ? 'dock' : 'structure'));
          var al = 1;
          if (p.kind === 'office') al = 0.72;
          pushBoxFaces(faces, p.x, p.y0, p.z, p.w, p.h, p.d, bc, { layer: lay, fl: p.fl, kind: p.kind, alpha: al });
        } else if (p.t === 'plate') {
          var isG = !!GC[p.mat];
          var pc = isG ? GC[p.mat] : (ZC[p.mat] || 0xaaaaaa);
          var tris = triangulate(p.pts);
          for (j = 0; j < tris.length; j++) {
            var A = p.pts[tris[j][0]], B = p.pts[tris[j][1]], C = p.pts[tris[j][2]];
            faces.push({ pts: [[A[0], p.y, A[1]], [B[0], p.y, B[1]], [C[0], p.y, C[1]]], col: hexRGB(pc), y0: p.y, layer: isG ? 'site' : 'structure', fl: isG ? 'G' : p.fl, kind: 'plate', alpha: isG ? 1 : 0.6 });
          }
        } else if (p.t === 'ramp') {
          var x0 = p.x0, x1 = p.x1, z0 = p.z0, z1 = p.z1, yL = p.y0 || 0, yH = yL + p.yHigh;
          var lowMax = p.yLowSide !== 'minZ';
          var ya = lowMax ? yH : yL, yb = lowMax ? yL : yH;
          pushQuad(faces, [x0, ya, z0], [x1, ya, z0], [x1, yb, z1], [x0, yb, z1], 0xb9c2cd, { layer: 'dock', fl: 'G' });
          pushQuad(faces, [x0, yL, z0], [x0, ya, z0], [x0, yb, z1], [x0, yL, z1], 0xaab5c2, { layer: 'dock', fl: 'G' });
          pushQuad(faces, [x1, yL, z0], [x1, ya, z0], [x1, yb, z1], [x1, yL, z1], 0xaab5c2, { layer: 'dock', fl: 'G' });
        } else if (p.t === 'rampFlight') {
          var fx0 = p.x0, fx1 = p.x1, fz0 = p.z0, fz1 = p.z1, fya = p.ya, fyb = p.yb;
          faces.push({ pts: [[fx0, fya, fz0], [fx1, fya, fz0], [fx1, fyb, fz1], [fx0, fyb, fz1]], col: hexRGB(0xb9c2cd), y0: Math.min(fya, fyb), layer: 'ramp', fl: 'G', kind: 'ramp', alpha: 1 });
        } else if (p.t === 'line') {
          var qq = p.closed ? p.pts.concat([p.pts[0]]) : p.pts;
          for (j = 0; j < qq.length - 1; j++) lines.push({ a: [qq[j][0], p.y, qq[j][1]], b: [qq[j + 1][0], p.y, qq[j + 1][1]], c: p.col != null ? p.col : 0xffffff, layer: p.layer === 'dock' ? 'dock' : 'site' });
        } else if (p.t === 'lines') {
          for (j = 0; j < p.segs.length; j++) {
            var s = p.segs[j];
            lines.push({ a: [s[0], 0.07, s[1]], b: [s[2], 0.07, s[3]], c: 0x7fb2e0, layer: 'plan' });
          }
        } else if (p.t === 'label') {
          labels.push({ x: p.x, y: p.y, z: p.z, text: p.text, fl: p.fl });
        } else if (p.t === 'lamp') {
          pushBoxFaces(faces, p.x, 0, p.z, 0.28, p.h, 0.28, 0x4b5157, { layer: 'site', fl: 'G' });
        } else if (p.t === 'tree') {
          pushBoxFaces(faces, p.x, 0, p.z, p.r * 1.5, p.h, p.r * 1.5, 0x4f7f3f, { layer: 'site', fl: 'G' });
        } else if (p.t === 'terrain') {
          /* 2D 폴백 — 같은 높이장을 10×10 격자로 그리고 등고선을 얹습니다 */
          var tNG = 10, tE = p.E, txs = [], tzs = [];
          for (var ti1 = 0; ti1 <= tNG; ti1++) { txs.push(-tE + 2 * tE * ti1 / tNG); tzs.push(-tE + 2 * tE * ti1 / tNG); }
          for (var ti2 = 0; ti2 < tNG; ti2++) for (var tj2 = 0; tj2 < tNG; tj2++) {
            var ta = txs[ti2], tb = txs[ti2 + 1], tc = tzs[tj2], td = tzs[tj2 + 1];
            var tha = terrHeightAt(p, ta, tc), thb = terrHeightAt(p, tb, tc), thc = terrHeightAt(p, tb, td), thd = terrHeightAt(p, ta, td);
            var tcol = inPad(p, (ta + tb) / 2, (tc + td) / 2) ? 0x9db38a : terrColor((tha + thb + thc + thd) / 4, p.dhMax);
            faces.push({ pts: [[ta, tha, tc], [tb, thb, tc], [tb, thc, td], [ta, thd, td]], col: hexRGB(tcol), y0: Math.min(tha, thb, thc, thd), layer: 'terrain', fl: 'G', kind: 'terrain', alpha: 1 });
          }
          var tcs = terrContours(p);
          for (var tci = 0; tci < tcs.length; tci++) lines.push({ a: tcs[tci].a, b: tcs[tci].b, c: tcs[tci].c, layer: 'terrain' });
        }
      }
      if (model.image && model.image.dataUrl) {
        var im = new Image();
        im.onload = function () { model.__imgEl = im; draw(); };
        im.src = model.image.dataUrl;
      }
      lastKey = '';
    }

    function viewParams() {
      var m = model || emptyModel();
      var ext = m.extent, R = Math.max(ext.w, ext.d, 20), H = m.stats.totalH || 10;
      var target = [0, H * 0.25, 0], az = 35, el = 30, dist = R * 1.02 + H * 1.1;
      if (m && m.sourceType === 'spec' && state.view === 'aerial') dist = Math.max(R * 1.06 + H * 0.95, H * 2.1) + H * 0.2;
      if (state.view === 'slice') { az = 40; el = 32; dist = R * 1.05 + H * 1.15; target = [0, H * 0.22, 0]; }
      else if (state.view === 'indoor') {
        var fl = null;
        for (var i = 0; i < m.floors.length; i++) if (m.floors[i].id === state.floor) fl = m.floors[i];
        if (!fl) fl = m.floors[0];
        var fbb = primsBBox(m.prims.filter(function (p) { return p.fl === fl.id && p.t !== 'label' && p.t !== 'lines'; })) || { cx: 0, cz: 0, w: 60, d: 40 };
        var fw = Math.max(12, fbb.w), fd = Math.max(12, fbb.d);
        var camX = fbb.cx + fw / 2 - Math.min(4, fw * 0.06), camZ = fbb.cz;
        var boxes = m.prims.filter(function (p) { return p.t === 'box' && p.fl === fl.id && (p.kind === 'rackDry' || p.kind === 'rackCold' || p.kind === 'office' || p.kind === 'core' || p.kind === 'stairCore' || p.kind === 'column'); });
        var rackX1f = null, rZ0 = null, rZ1 = null;
        boxes.forEach(function (bx) { if (bx.kind === 'rackDry' || bx.kind === 'rackCold') { var rx1 = bx.x + bx.w / 2; if (rackX1f === null || rx1 > rackX1f) rackX1f = rx1; if (rZ0 === null || bx.z - bx.d / 2 < rZ0) rZ0 = bx.z - bx.d / 2; if (rZ1 === null || bx.z + bx.d / 2 > rZ1) rZ1 = bx.z + bx.d / 2; } });
        if (rackX1f !== null) camX = rackX1f - 2.0;
        var sZ0 = fbb.cz - fd / 2, sZ1 = fbb.cz + fd / 2;
        if (rackX1f !== null && rZ1 - rZ0 > 3) { sZ0 = rZ0; sZ1 = rZ1; }
        var czm = (sZ0 + sZ1) / 2, bestScore = -1e9;
        for (var zc = sZ0 + 1.5; zc <= sZ1 - 1.5; zc += 0.5) {
          var clr = 1e9;
          for (var bI = 0; bI < boxes.length; bI++) {
            var bx = boxes[bI];
            if (Math.abs(camX - bx.x) > bx.w / 2 + 0.6) continue;
            var dzc = Math.abs(zc - bx.z) - bx.d / 2;
            if (dzc < clr) clr = dzc;
            if (clr < 0) break;
          }
          var sc = clr - Math.abs(zc - czm) * 0.05;
          if (sc > bestScore) { bestScore = sc; camZ = zc; }
        }
        var camY = fl.y + Math.min(2.6, fl.h * 0.32);
        target = [fbb.cx - fw * 0.25, fl.y + 2.0, camZ];
        var ddx = camX - target[0], ddy = camY - target[1], ddz = camZ - target[2];
        dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
        az = Math.atan2(ddx, ddz) / DEG;
        el = Math.asin(clamp(ddy / dist, -1, 1)) / DEG;
      } else if (state.view === 'dock') {
        var dx = [], dz = [];
        for (var p = 0; p < m.prims.length; p++) if (m.prims[p].t === 'box' && m.prims[p].kind === 'dockBay') { dx.push(m.prims[p].x); dz.push(m.prims[p].z); }
        var cx = 0, cz = 0;
        if (dx.length) { for (var k = 0; k < dx.length; k++) { cx += dx[k]; cz += dz[k]; } cx /= dx.length; cz /= dz.length; }
        else cz = ext.d * 0.3;
        az = Math.atan2(cx, cz || 1) / DEG;
        target = [cx, Math.max(3.6, H * 0.22), cz]; dist = Math.max(34, R * 0.40 + H * 0.5); el = 10;
      } else if (state.view === 'top') { az = 0; el = 89.3; dist = R * 0.98 + H * 0.35; target = [0, 0, 0]; }
      return { az: az, el: el, dist: dist, target: target };
    }
    function syncCamera(force) {
      var key = state.view + '|' + (state.view === 'indoor' ? state.floor : '') + '|' + (model ? model.id : '');
      if (!force && key === lastKey) return;
      lastKey = key;
      var vp = viewParams();
      cam.az = vp.az; cam.el = vp.el; cam.dist = vp.dist; cam.tx = vp.target[0]; cam.ty = vp.target[1]; cam.tz = vp.target[2];
    }

    function project(camPos, basis, p, out) {
      var vx = p[0] - camPos[0], vy = p[1] - camPos[1], vz = p[2] - camPos[2];
      var x = vx * basis.rx + vy * basis.ry + vz * basis.rz;
      var y = vx * basis.ux + vy * basis.uy + vz * basis.uz;
      var z = vx * basis.fx + vy * basis.fy + vz * basis.fz;
      if (z < 0.6) return false;
      var f = (H / 2) / Math.tan(21 * DEG);
      out[0] = W / 2 + x / z * f; out[1] = H / 2 - y / z * f; out[2] = z;
      return true;
    }

    function draw() {
      if (disposed || !ctx) return;
      var w = W, h = H;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      var cfg = TOD_CFG[state.tod] || TOD_CFG.day;
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#' + ('000000' + cfg.skyTop.toString(16)).slice(-6));
      g.addColorStop(0.62, '#' + ('000000' + cfg.skyHor.toString(16)).slice(-6));
      g.addColorStop(1, '#' + ('000000' + cfg.skyGnd.toString(16)).slice(-6));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      if (!model) return;

      var elR = clamp(cam.el, 2, 89) * DEG, azR = cam.az * DEG;
      var camPos = [cam.tx + cam.dist * Math.cos(elR) * Math.sin(azR), cam.ty + cam.dist * Math.sin(elR), cam.tz + cam.dist * Math.cos(elR) * Math.cos(azR)];
      var fx = cam.tx - camPos[0], fy = cam.ty - camPos[1], fz = cam.tz - camPos[2];
      var fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      var rx = -fz, rz = fx; var rl = Math.sqrt(rx * rx + rz * rz) || 1; rx /= rl; rz /= rl;
      var basis = { fx: fx, fy: fy, fz: fz, rx: rx, ry: 0, rz: rz };
      basis.ux = basis.ry * fz - basis.rz * fy; basis.uy = basis.rz * fx - basis.rx * fz; basis.uz = basis.rx * fy - basis.ry * fx;
      /* up = right × forward */

      var indoor = state.view === 'indoor';
      var totalH = model.stats.totalH || 10;
      var y0F = model.floors[0].y || 0;
      var sliceOn = state.view === 'slice' || state.view === 'top';
      var cutY = y0F + totalH * clamp(state.slice, 0, 100) / 100;
      if (state.view === 'top') {
        var flT = null;
        for (var fiT = 0; fiT < model.floors.length; fiT++) if (model.floors[fiT].id === state.floor) flT = model.floors[fiT];
        cutY = flT ? (flT.y + flT.h - 0.05) : (y0F + totalH);
      }
      var tint = state.tod === 'night' ? [0.42, 0.50, 0.68] : state.tod === 'dusk' ? [0.96, 0.78, 0.66] : [1, 1, 1];
      var sunDir = cfg.sunDir;
      var outp = [0, 0, 0], op2 = [0, 0, 0], op3 = [0, 0, 0], op4 = [0, 0, 0];
      var list = [];

      for (var i = 0; i < faces.length; i++) {
        var fc = faces[i];
        if (fc.layer === 'site' && !state.layers.site) continue;
        if (fc.layer === 'terrain' && state.layers.terrain === false) continue;
        if (fc.layer === 'dock' && (!state.layers.dock || (indoor && state.floor !== '1F'))) continue;
        if (fc.layer === 'ramp' && !state.layers.dock) continue;
        if (fc.layer === 'structure' && (!state.layers.structure || (indoor && fc.fl !== state.floor))) continue;
        if (fc.layer === 'shell') {
          if (!state.layers.shell) continue;
          if (fc.kind === 'roof' && (indoor || (sliceOn && cutY < y0F + totalH - 0.01))) continue;
        }
        if (sliceOn && fc.y0 >= cutY) continue;
        var pts = fc.pts, n = pts.length, ok = true, depth = 0;
        var scr = [];
        for (var k = 0; k < n; k++) {
          if (!project(camPos, basis, pts[k], outp)) { ok = false; break; }
          scr.push(outp[0], outp[1]); depth += outp[2];
        }
        if (!ok) continue;
        depth /= n;
        /* 법선 · 조도 */
        var ax = pts[1][0] - pts[0][0], ay = pts[1][1] - pts[0][1], az2 = pts[1][2] - pts[0][2];
        var bx = pts[2][0] - pts[0][0], by = pts[2][1] - pts[0][1], bz = pts[2][2] - pts[0][2];
        var nx = ay * bz - az2 * by, ny = az2 * bx - ax * bz, nz = ax * by - ay * bx;
        var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        var lam = Math.abs(nx * sunDir[0] + ny * sunDir[1] + nz * sunDir[2]);
        var sh = 0.55 + 0.45 * lam;
        if (state.tod === 'night') sh *= 0.8;
        var al = fc.alpha * (fc.layer === 'shell' && indoor ? 0.18 : 1);
        list.push({ scr: scr, depth: depth, r: fc.col[0] * sh * tint[0], g: fc.col[1] * sh * tint[1], b: fc.col[2] * sh * tint[2], a: al });
      }
      list.sort(function (p, q) { return q.depth - p.depth; });
      for (var d = 0; d < list.length; d++) {
        var L = list[d];
        ctx.beginPath();
        ctx.moveTo(L.scr[0], L.scr[1]);
        for (var s = 2; s < L.scr.length; s += 2) ctx.lineTo(L.scr[s], L.scr[s + 1]);
        ctx.closePath();
        ctx.fillStyle = 'rgba(' + Math.round(clamp(L.r, 0, 1) * 255) + ',' + Math.round(clamp(L.g, 0, 1) * 255) + ',' + Math.round(clamp(L.b, 0, 1) * 255) + ',' + L.a.toFixed(2) + ')';
        ctx.fill();
      }
      /* 바닥 이미지 평면 */
      if (state.layers.plan && model.image && model.__imgEl) {
        var iw = model.image.w / 2, id = model.image.d / 2;
        var q4 = [[-iw, 0.02, -id], [iw, 0.02, -id], [iw, 0.02, id], [-iw, 0.02, id]];
        if (!(sliceOn && 0.02 >= cutY)) {
          var sp = [], okq = true;
          for (var q = 0; q < 4; q++) { if (!project(camPos, basis, q4[q], outp)) { okq = false; break; } sp.push(outp[0], outp[1]); }
          if (okq) {
            ctx.save();
            ctx.beginPath(); ctx.moveTo(sp[0], sp[1]); ctx.lineTo(sp[2], sp[3]); ctx.lineTo(sp[4], sp[5]); ctx.lineTo(sp[6], sp[7]); ctx.closePath(); ctx.clip();
            /* 원근 4점 → 2D 근사(평행사변형 보간) */
            var u0 = sp[0], v0 = sp[1], u1 = sp[2], v1 = sp[3], u3 = sp[6], v3 = sp[7];
            var su = 14, sv = 9;
            var dup = sp[4] - u1 - u3 + u0, dvp = sp[5] - v1 - v3 + v0;
            for (var iy = 0; iy < sv; iy++) for (var ix = 0; ix < su; ix++) {
              var t0 = ix / su, t1 = (ix + 1) / su, s0 = iy / sv, s1 = (iy + 1) / sv;
              var p00 = [u0 + (u1 - u0) * t0 + (u3 - u0) * s0 + dup * t0 * s0, v0 + (v1 - v0) * t0 + (v3 - v0) * s0 + dvp * t0 * s0];
              var p10 = [u0 + (u1 - u0) * t1 + (u3 - u0) * s0 + dup * t1 * s0, v0 + (v1 - v0) * t1 + (v3 - v0) * s0 + dvp * t1 * s0];
              var p01 = [u0 + (u1 - u0) * t0 + (u3 - u0) * s1 + dup * t0 * s1, v0 + (v1 - v0) * t0 + (v3 - v0) * s1 + dvp * t0 * s1];
              var p11 = [u0 + (u1 - u0) * t1 + (u3 - u0) * s1 + dup * t1 * s1, v0 + (v1 - v0) * t1 + (v3 - v0) * s1 + dvp * t1 * s1];
              var dst = [[p00[0], p00[1]], [p10[0], p10[1]], [p11[0], p11[1]], [p01[0], p01[1]]];
              var sxs = [ix * model.__imgEl.width / su, (ix + 1) * model.__imgEl.width / su, (ix + 1) * model.__imgEl.width / su, ix * model.__imgEl.width / su];
              var sys = [iy * model.__imgEl.height / sv, iy * model.__imgEl.height / sv, (iy + 1) * model.__imgEl.height / sv, (iy + 1) * model.__imgEl.height / sv];
              drawTriImg(dst, sxs, sys);
            }
            ctx.restore();
          }
        }
      }
      /* 선 */
      ctx.lineWidth = 1;
      for (var li = 0; li < lines.length; li++) {
        var ln = lines[li];
        if (ln.layer === 'site' && !state.layers.site) continue;
        if (ln.layer === 'terrain' && state.layers.terrain === false) continue;
        if (ln.layer === 'dock' && !state.layers.dock) continue;
        if (ln.layer === 'plan' && !state.layers.plan) continue;
        if (sliceOn && ln.a[1] >= cutY) continue;
        if (!project(camPos, basis, ln.a, op2) || !project(camPos, basis, ln.b, op3)) continue;
        ctx.strokeStyle = '#' + ('000000' + ln.c.toString(16)).slice(-6);
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.moveTo(op2[0], op2[1]); ctx.lineTo(op3[0], op3[1]); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      /* 라벨 */
      ctx.font = '700 11px "Pretendard","Noto Sans KR",sans-serif';
      ctx.textAlign = 'center';
      for (var lb = 0; lb < labels.length; lb++) {
        var la = labels[lb];
        if (indoor) continue;
        if (sliceOn && la.y >= cutY) continue;
        if (!project(camPos, basis, [la.x, la.y, la.z], op4)) continue;
        var tw = ctx.measureText(la.text).width + 10;
        ctx.fillStyle = 'rgba(12,20,32,0.72)';
        ctx.fillRect(op4[0] - tw / 2, op4[1] - 9, tw, 18);
        ctx.fillStyle = '#fff'; ctx.fillText(la.text, op4[0], op4[1] + 4);
      }
      /* 그리기 미리보기 */
      if (drawPts && drawPts.length) {
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5; ctx.beginPath();
        var first = true;
        for (var dp = 0; dp < drawPts.length; dp++) {
          if (!project(camPos, basis, [drawPts[dp][0], 0.3, drawPts[dp][1]], op2)) continue;
          if (first) { ctx.moveTo(op2[0], op2[1]); first = false; } else ctx.lineTo(op2[0], op2[1]);
        }
        ctx.stroke();
      }
    }

    function drawTriImg(dst, sxs, sys) {
      var img = model.__imgEl; if (!img) return;
      /* 삼각형 2개로 나눠 affine 근사 */
      for (var t = 0; t < 2; t++) {
        var d0 = t === 0 ? dst[0] : dst[2], d1 = t === 0 ? dst[1] : dst[3], d2 = t === 0 ? dst[2] : dst[0];
        var s0x = t === 0 ? sxs[0] : sxs[2], s0y = t === 0 ? sys[0] : sys[2];
        var s1x = t === 0 ? sxs[1] : sxs[3], s1y = t === 0 ? sys[1] : sys[3];
        var s2x = t === 0 ? sxs[2] : sxs[0], s2y = t === 0 ? sys[2] : sys[0];
        var den = (s1x - s0x) * (s2y - s0y) - (s2x - s0x) * (s1y - s0y);
        if (Math.abs(den) < 1e-6) continue;
        var a = ((d1[0] - d0[0]) * (s2y - s0y) - (d2[0] - d0[0]) * (s1y - s0y)) / den;
        var b = ((d1[1] - d0[1]) * (s2y - s0y) - (d2[1] - d0[1]) * (s1y - s0y)) / den;
        var c = ((d2[0] - d0[0]) * (s1x - s0x) - (d1[0] - d0[0]) * (s2x - s0x)) / den;
        var dd = ((d2[1] - d0[1]) * (s1x - s0x) - (d1[1] - d0[1]) * (s2x - s0x)) / den;
        var e = d0[0] - a * s0x - c * s0y, f2 = d0[1] - b * s0x - dd * s0y;
        ctx.save();
        ctx.beginPath(); ctx.moveTo(d0[0], d0[1]); ctx.lineTo(d1[0], d1[1]); ctx.lineTo(d2[0], d2[1]); ctx.closePath(); ctx.clip();
        ctx.transform(a, b, c, dd, e, f2);
        ctx.drawImage(img, 0, 0, img.width, img.height);
        ctx.restore();
      }
    }

    /* 포인터 조작: 회전 · 휠 확대 */
    var pointers = {}, lastPt = null, pinchD = 0;
    function pdown(e) { pointers[e.pointerId] = { x: e.clientX, y: e.clientY }; lastPt = { x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (er) { } }
    function pmove(e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var d = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
        if (pinchD > 0) { cam.dist *= clamp(pinchD / d, 0.85, 1.18); draw(); }
        pinchD = d; return;
      }
      if (lastPt) {
        cam.az -= (e.clientX - lastPt.x) * 0.4;
        cam.el = clamp(cam.el + (e.clientY - lastPt.y) * 0.3, 3, 89);
        lastPt = { x: e.clientX, y: e.clientY };
        draw();
      }
    }
    function pup(e) { delete pointers[e.pointerId]; lastPt = null; pinchD = 0; }
    canvas.addEventListener('pointerdown', pdown);
    canvas.addEventListener('pointermove', pmove);
    canvas.addEventListener('pointerup', pup);
    canvas.addEventListener('pointercancel', pup);
    canvas.addEventListener('wheel', function (e) { e.preventDefault(); cam.dist *= (e.deltaY > 0 ? 1.1 : 0.9); draw(); }, { passive: false });

    function apply(st, opts2) {
      if (st) state = st;
      syncCamera(!!(opts2 && opts2.force));
      draw();
    }
    function dispose() {
      disposed = true;
      try { if (canvas.parentNode) canvas.parentNode.removeChild(canvas); } catch (e) { }
    }
    resize();

    return {
      kind: 'canvas2d',
      setModel: function (m) { build(m); lastKey = ''; syncCamera(true); draw(); },
      apply: apply,
      resize: resize,
      dispose: dispose,
      groundPoint: function () { return null; },
      setDraw: function (pts, tool) { drawPts = pts; drawTool = tool; draw(); },
      clearDraw: function () { drawPts = null; draw(); },
      getInfo: function () { return { kind: 'canvas2d', az: Math.round(cam.az), el: Math.round(cam.el), dist: Math.round(cam.dist) }; },
      setControlsEnabled: function () { }
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     6. UI · 인스턴스 API · mount
     ═══════════════════════════════════════════════════════════════════════ */
  var PY = 3.305785;

  function createInstance(container, options) {
    options = options || {};
    var root = el('div', 'n3d');
    if (options.height) root.style.height = options.height;
    container.appendChild(root);

    var force2d = !!options.force2d || /[?&]sim2d=1/.test(String(global.location && global.location.search || ''));
    var destroyed = false;

    var state = {
      view: 'aerial', tod: 'day', floor: '1F', slice: 100,
      layers: { shell: true, structure: true, site: true, dock: true, plan: true, terrain: true },
      height: 10, unit: 'auto', scale: 1
    };

    var model = emptyModel();
    var view = null;
    var lastDoc = null, lastDxfName = '', lastDxfOpts = { unit: 'auto', scale: 1 };
    var imageState = null;
    var draw = { tool: null, pts: [] };
    var toastTimer = null;
    var heightTouched = false;

    /* ---------- DOM ---------- */
    root.innerHTML =
      '<div class="n3d-top">' +
        '<div class="n3d-brand"><b>도면 3D 시뮬레이션</b><span class="n3d-sub">물류센터 실내외 공간 · 도면 업로드 → 3D</span></div>' +
        '<div class="n3d-actions">' +
          '<label class="n3d-btn primary" title="텍스트 DXF를 브라우저에서 바로 파싱합니다">＋ DXF 올리기<input type="file" accept=".dxf,text/plain" data-file="dxf"></label>' +
          '<label class="n3d-btn" title="PNG/JPG 평면도를 바닥에 깔고 외곽을 그립니다">＋ 평면도 이미지<input type="file" accept="image/png,image/jpeg" data-file="image"></label>' +
          '<label class="n3d-btn" title="PDF 1쪽은 PNG/JPG로 저장해 올려 주세요">＋ PDF<input type="file" accept="application/pdf,.pdf" data-file="pdf"></label>' +
          '<button type="button" class="n3d-btn gold-line" data-sample="standard">표준 물류센터 샘플</button>' +
          '<button type="button" class="n3d-btn gold-line" data-sample="kmtc">김포 고촌 KMTC 프리셋</button>' +
        '</div>' +
      '</div>' +
      '<div class="n3d-main">' +
        '<div class="n3d-stage">' +
          '<div class="n3d-badges"></div>' +
          '<div class="n3d-drawbar">' +
            '<button type="button" class="n3d-db" data-tool="outline">외곽</button>' +
            '<button type="button" class="n3d-db" data-tool="yard">야드</button>' +
            '<button type="button" class="n3d-db" data-tool="dock">도크</button>' +
            '<button type="button" class="n3d-db" data-tool="cold">저온</button>' +
            '<button type="button" class="n3d-db" data-tool="dry">상온</button>' +
            '<button type="button" class="n3d-db done" data-draw="done">완료</button>' +
            '<button type="button" class="n3d-db cancel" data-draw="cancel">취소</button>' +
            '<button type="button" class="n3d-db" data-draw="reset">외곽 초기화</button>' +
            '<span class="n3d-dbmsg"></span>' +
          '</div>' +
          '<div class="n3d-hint"></div>' +
          '<div class="n3d-toast"></div>' +
          '<div class="n3d-nogl"><div>이 브라우저에서는 3D 캔버스를 열 수 없습니다.<br>다른 브라우저(Chrome·Edge·Safari 최신)에서 다시 시도해 주세요.</div></div>' +
        '</div>' +
        '<aside class="n3d-panel">' +
          '<div class="n3d-sec"><h4>보기 <span class="n3d-mini">뷰 모드</span></h4>' +
            '<div class="n3d-chips" data-group="view">' +
              '<button type="button" class="n3d-chip" data-view="aerial">외부 조감</button>' +
              '<button type="button" class="n3d-chip" data-view="indoor">실내 투시</button>' +
              '<button type="button" class="n3d-chip" data-view="slice">층별 단면</button>' +
              '<button type="button" class="n3d-chip" data-view="dock">도크·야드 정면</button>' +
              '<button type="button" class="n3d-chip" data-view="top">평면(탑뷰)</button>' +
            '</div>' +
            '<div class="n3d-sliderrow" data-slice-row><span>절단 높이</span><input type="range" class="n3d-sl" min="0" max="100" step="1" value="100" data-slice><b data-slice-val>100%</b></div>' +
          '</div>' +
          '<div class="n3d-sec n3d-spec-sec hide" data-spec-sec>' +
            '<h4>부지 스펙 비교 <span class="n3d-mini">개략 설계 계산값 · 1클릭 비교</span></h4>' +
            '<div class="n3d-chips" data-spec-compare></div>' +
            '<h4 style="margin-top:10px">지형 <span class="n3d-mini">DEM 표고 · 수동 보정</span></h4>' +
            '<div class="n3d-sliderrow"><span>경사</span><input type="range" class="n3d-sl" min="0" max="10" step="0.1" value="0" data-slope><b data-slope-val>0%</b></div>' +
            '<div class="n3d-chips" data-slope-dir>' +
              '<button type="button" class="n3d-chip sm" data-sdir="N">높은 쪽 북</button>' +
              '<button type="button" class="n3d-chip sm" data-sdir="S">높은 쪽 남</button>' +
              '<button type="button" class="n3d-chip sm" data-sdir="E">높은 쪽 동</button>' +
              '<button type="button" class="n3d-chip sm" data-sdir="W">높은 쪽 서</button>' +
            '</div>' +
            '<p class="n3d-note" data-terrain-note></p>' +
          '</div>' +
          '<div class="n3d-sec"><h4>조명 <span class="n3d-mini">시간대</span></h4>' +
            '<div class="n3d-chips" data-group="tod">' +
              '<button type="button" class="n3d-chip gold" data-tod="day">☀ 주간</button>' +
              '<button type="button" class="n3d-chip gold" data-tod="dusk">🌇 노을</button>' +
              '<button type="button" class="n3d-chip gold" data-tod="night">🌙 야간</button>' +
            '</div>' +
          '</div>' +
          '<div class="n3d-sec"><h4>바닥 <span class="n3d-mini">배경 영상</span></h4>' +
            '<div class="n3d-chips"><button type="button" class="n3d-chip n3d-satbtn" data-sat aria-pressed="true" title="브이월드 위성지도(영상+라벨)를 3D 바닥에 깝니다(기본 ON) — 불러오지 못하면 기본 지형으로 자동 복귀">🛰️ 위성지도</button></div>' +
            '<p class="n3d-note" data-sat-note></p>' +
          '</div>' +
          '<div class="n3d-sec"><h4>층 <span class="n3d-mini">실내 투시=층 선택 · 단면=절단</span></h4>' +
            '<div class="n3d-floorlist" data-floors></div>' +
          '</div>' +
          '<div class="n3d-sec"><h4>표시 레이어</h4>' +
            '<div class="n3d-toggles">' +
              '<label class="n3d-tg" data-layer="shell"><span class="n3d-sw"></span>외벽 / 지붕</label>' +
              '<label class="n3d-tg" data-layer="structure"><span class="n3d-sw"></span>기둥 / 랙 / 구역</label>' +
              '<label class="n3d-tg" data-layer="site"><span class="n3d-sw"></span>야드 / 도로 / 주차</label>' +
              '<label class="n3d-tg" data-layer="dock"><span class="n3d-sw"></span>도크 / 램프</label>' +
              '<label class="n3d-tg" data-layer="plan"><span class="n3d-sw"></span>원본 도면 바닥</label>' +
              '<label class="n3d-tg" data-layer="terrain"><span class="n3d-sw"></span>등고선 / 지형</label>' +
            '</div>' +
          '</div>' +
          '<div class="n3d-sec"><h4>도면 설정 <span class="n3d-mini">층고 · 단위 · 스케일</span></h4>' +
            '<div class="n3d-form">' +
              '<label>층고</label><input type="number" data-height min="4" max="20" step="0.1" value="10"><span class="n3d-unit">m</span>' +
            '</div>' +
            '<div class="n3d-chips" style="margin-top:6px">' +
              '<button type="button" class="n3d-chip sm" data-hpre="9">상온 9m</button>' +
              '<button type="button" class="n3d-chip sm" data-hpre="10">상온 10m</button>' +
              '<button type="button" class="n3d-chip sm" data-hpre="7">저온 7m</button>' +
              '<button type="button" class="n3d-chip sm" data-hpre="8">저온 8m</button>' +
            '</div>' +
            '<div class="n3d-form" data-dxf-only>' +
              '<label>단위</label><select data-unit>' +
                '<option value="auto">자동 감지</option><option value="mm">mm</option><option value="cm">cm</option><option value="m">m</option>' +
              '</select>' +
              '<label>배율</label><input type="number" data-scale min="0.001" max="1000" step="0.01" value="1"><span class="n3d-unit">×</span>' +
            '</div>' +
            '<div class="n3d-form" data-img-only>' +
              '<label>가로</label><input type="number" data-imgw min="1" step="0.5"><span class="n3d-unit">m</span>' +
              '<label>세로</label><input type="number" data-imgd min="1" step="0.5"><span class="n3d-unit">m</span>' +
              '<label>여백</label><input type="number" data-inset min="0" max="45" step="1"><span class="n3d-unit">%</span>' +
              '<button type="button" class="n3d-chip sm" data-draw="reset">기본 박스</button>' +
            '</div>' +
            '<p class="n3d-note" data-height-note></p>' +
            '<div class="n3d-warn hide" data-pdf-note></div>' +
          '</div>' +
          '<div class="n3d-sec"><h4>정보 <span class="n3d-mini">치수 · 가정 배지</span></h4>' +
            '<div class="n3d-info" data-info></div>' +
          '</div>' +
        '</aside>' +
      '</div>';

    var stageEl = root.querySelector('.n3d-stage');
    var panelEl = root.querySelector('.n3d-panel');
    var badgesEl = root.querySelector('.n3d-badges');
    var hintEl = root.querySelector('.n3d-hint');
    var toastEl = root.querySelector('.n3d-toast');
    var drawbarEl = root.querySelector('.n3d-drawbar');
    var floorsEl = root.querySelector('[data-floors]');
    var infoEl = root.querySelector('[data-info]');
    var noglEl = root.querySelector('.n3d-nogl');
    var sliceRow = root.querySelector('[data-slice-row]');
    var sliceInput = root.querySelector('[data-slice]');
    var sliceVal = root.querySelector('[data-slice-val]');
    var heightInput = root.querySelector('[data-height]');
    var unitSel = root.querySelector('[data-unit]');
    var scaleInput = root.querySelector('[data-scale]');
    var imgWInput = root.querySelector('[data-imgw]');
    var imgDInput = root.querySelector('[data-imgd]');
    var insetInput = root.querySelector('[data-inset]');
    var heightNote = root.querySelector('[data-height-note]');
    var pdfNote = root.querySelector('[data-pdf-note]');
    var pdfNoteTimer = null;
    var specSecEl = root.querySelector('[data-spec-sec]');
    var specCmpEl = root.querySelector('[data-spec-compare]');
    var slopeInput = root.querySelector('[data-slope]');
    var slopeValEl = root.querySelector('[data-slope-val]');
    var slopeDirEl = root.querySelector('[data-slope-dir]');
    var terrainNoteEl = root.querySelector('[data-terrain-note]');
    var satBtnEl = root.querySelector('[data-sat]');      /* 🛰️ 위성지도 토글 (2027-01-02) */
    var satNoteEl = root.querySelector('[data-sat-note]');

    /* 스펙 기반 모델 상태 (2027-01-01) */
    var curSpec = null;
    var specState = { mode: 'input', slopePct: 0, dirX: 0, dirZ: 1, src: 'none', dh: 0, demState: 'idle', demData: null, grid: null };
    var slopeTouched = false, demKey = '';

    function toast(msg, kind) {
      toastEl.textContent = msg;
      toastEl.className = 'n3d-toast show ' + (kind || '');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.className = 'n3d-toast ' + (kind || ''); }, 4200);
    }

    /* ---------- 뷰 생성 (WebGL → 실패 시 2D 폴백) ---------- */
    /* 🛰️ 위성지도 토글 단추 상태 — WebGL 뷰의 host.onSat 으로 호출됩니다 (2027-01-02) */
    function updateSatUI(info) {
      if (!satBtnEl) return;
      info = info || {};
      var on = !!info.on, busy = !!info.loading;
      satBtnEl.classList.toggle('on', on && !busy);
      satBtnEl.classList.toggle('busy', busy);
      satBtnEl.setAttribute('aria-pressed', String(on));
      satBtnEl.disabled = !info.geo;
      satBtnEl.textContent = busy ? '🛰️ 위성 불러오는 중…' : (on ? '🛰️ 위성지도 ON' : '🛰️ 위성지도');
      if (satNoteEl) satNoteEl.textContent = info.note || '';
    }
    function toggleSat() {
      if (!view || typeof view.setSatellite !== 'function') { toast('지금은 3D 렌더(WebGL)가 아니라 위성지도를 깔 수 없습니다.', 'warn'); return; }
      var cur = view.getSat ? view.getSat() : null;
      view.setSatellite(!(cur && cur.on));
    }
    var host = {
      getState: function () { return state; },
      onRenderError: function (e) {
        var m = (e && e.message) ? e.message : String(e);
        if (view && view.kind === 'webgl') { switchTo2D('WebGL 렌더 오류: ' + m); }
      },
      onSat: function (info) { updateSatUI(info); },
      onToast: function (msg, kind) { toast(msg, kind); }
    };
    function makeView() {
      if (!force2d) {
        try {
          var v = createWebGLView(stageEl, host);
          return v;
        } catch (e) {
          try { console.warn('[NBL3D] WebGL 사용 불가 → 2D 폴백:', e && e.message ? e.message : e); } catch (e0) { }
        }
      }
      try { return createFallback2DView(stageEl, host); }
      catch (e2) { noglEl.classList.add('show'); return null; }
    }
    function switchTo2D(reason) {
      try { if (view && view.dispose) view.dispose(); } catch (e) { }
      view = null;
      try {
        view = createFallback2DView(stageEl, host);
        view.setModel(model);
        updateSatUI({ on: false, loading: false, geo: false, note: '2D 대체 표시 중에는 브이월드 위성지도를 깔 수 없습니다.' });
        toast('3D 렌더를 쓸 수 없어 2D 대체 렌더러로 표시합니다.', 'warn');
      } catch (e2) { noglEl.classList.add('show'); }
      refreshAll();
    }
    view = makeView();
    if (view) view.setModel(model);
    if (!view || view.kind !== 'webgl') updateSatUI({ on: false, loading: false, geo: false, note: view ? '2D 대체 표시 중에는 브이월드 위성지도를 깔 수 없습니다.' : '' });

    /* ---------- 모델 반영 ---------- */
    function applyModel(m, opts2) {
      opts2 = opts2 || {};
      model = m;
      if (!model.floors.some(function (f) { return f.id === state.floor; })) state.floor = model.floors[0].id;
      if (!opts2.keepLayers) {
        state.layers.plan = (model.sourceType === 'image' || model.sourceType === 'dxf');
      }
      if (model.sourceType === 'sample' || model.sourceType === 'preset') {
        state.height = model.floors[0].h;
      }
      if (view) {
        try { view.setModel(model); } catch (eM) { toast('모델 표시 오류: ' + (eM && eM.message ? eM.message : eM), 'err'); }
      }
      refreshAll();
    }

    function rebuildCurrent(keepLayers) {
      if (model.sourceType === 'dxf' && lastDoc) {
        applyModel(docToModel(lastDoc, { unit: state.unit, scale: state.scale, height: state.height, fileName: lastDxfName }), { keepLayers: true });
      } else if (model.sourceType === 'image' && imageState) {
        imageState.height = state.height;
        applyModel(buildImageModel(imageState), { keepLayers: true });
      } else if (model.sourceType === 'sample') {
        applyModel(buildStandardModel({ height: state.height }), { keepLayers: true });
      } else if (model.sourceType === 'preset') {
        state.height = 9.6;
        applyModel(buildKmtcModel(), { keepLayers: true });
      } else if (model.sourceType === 'spec' && curSpec && !model.gate) {
        curSpec.fh = state.height; curSpec.clearH = Math.round((state.height - 1.3) * 10) / 10;
        rebuildSpec();
      }
    }

    /* ---------- 스펙 기반 모델 (2027-01-01) ---------- */
    function specSpan() {
      if (global.NBL_3DSPEC && NBL_3DSPEC.demSpan) return NBL_3DSPEC.demSpan(num(curSpec && curSpec.landM2, 0), num(curSpec && curSpec.footprintM2, 0));
      return 240;
    }
    function demOpt(g) {
      return { src: 'dem', provider: g.provider, providerLabel: g.providerLabel, resolutionM: g.resolutionM, n: g.n, span: g.span, hs: g.hs, dh: g.dh, slopePct: g.slopePct, minElev: g.minElev, maxElev: g.maxElev, meanElev: g.meanElev };
    }
    function specTerrainOpt() {
      if (!curSpec) return null;
      if (specState.src === 'dem' && specState.demState === 'ok' && specState.grid) return demOpt(specState.grid);
      if (specState.src === 'manual' && specState.slopePct > 0) {
        var span = specSpan(), n = 9;
        var sg = (global.NBL_3DSPEC && NBL_3DSPEC.syntheticGrid) ? NBL_3DSPEC.syntheticGrid(span, n, specState.slopePct, specState.dirX, specState.dirZ) : null;
        if (sg) return { src: 'manual', provider: 'manual', providerLabel: '수동 보정', resolutionM: 0, n: n, span: span, hs: sg.hs, dh: sg.dh, slopePct: specState.slopePct, minElev: null, maxElev: null, meanElev: null };
      }
      if (slopeTouched) return { state: 'manualzero' };
      if (specState.demState === 'loading') return { state: 'loading' };
      if (specState.demState === 'ok' && specState.grid) return demOpt(specState.grid);
      if (specState.demState === 'fail') return { state: 'fail' };
      return { state: 'nocoord' };
    }
    function rebuildSpec() {
      if (!curSpec || curSpec.gate) return;
      var m = buildSpecModel(curSpec, { mode: specState.mode, terrain: specTerrainOpt() });
      if (!m) return;
      applyModel(m, { keepLayers: true });
    }
    function applyGateModel() {
      var nm = curSpec ? (curSpec.name || '부지') : '부지';
      var g = (curSpec && curSpec.gate) ? curSpec.gate : '대지면적·용도지역이 없어 추정 매스를 그릴 수 없습니다.';
      var m = {
        id: 'spec-gate', name: nm, sourceType: 'spec', truth: '스펙 미확인 — 매스 산출 불가', truthCls: 'truth-assume',
        note: '3D 모델을 만들 수 없습니다 — ' + g + '. 입력란에 대지면적·용도지역을 넣으면 이 자리에 그 부지의 추정 매스가 그려집니다.',
        unitNote: '-', scaleNote: '-',
        extent: { x0: -50, z0: -50, x1: 50, z1: 50, w: 100, d: 100 },
        floors: [{ id: '1F', label: '지상 1층', use: '', y: 0, h: 10, ceiling: 8.7 }],
        prims: [], stats: { footprint: 0, gfa: 0, totalH: 10, entities: 0, lines: 0 },
        badges: ['대지·용도지역·건폐율·용적률이 입력되면 이 부지의 추정 매스를 그립니다'], infoRows: [['사유', g]], spec: curSpec, gate: true
      };
      applyModel(m, { keepLayers: true });
    }
    function setModelFromSpecs(spec, opts) {
      opts = opts || {};
      curSpec = spec || null;
      specState.mode = opts.mode || 'input';
      specState.slopePct = 0; specState.dirX = 0; specState.dirZ = 1; specState.src = 'none'; specState.dh = 0;
      specState.demState = 'idle'; specState.demData = null; demKey = '';
      slopeTouched = false;
      endDraw();
      imageState = null; lastDoc = null;
      if (!curSpec || curSpec.gate) { applyGateModel(); return; }
      state.height = clamp(num(curSpec.fh, 10), 4, 20);
      state.floor = '1F'; state.slice = 100;
      if (state.view === 'indoor' && !(num(curSpec.floorsAbove, 1) >= 1)) state.view = 'aerial';
      /* DEM 표고 격자 조회 — 좌표가 있을 때만. 실패하면 평지 유지 + 배지에 미확인 */
      if (curSpec.lat && curSpec.lng && global.NBL_3DSPEC && NBL_3DSPEC.fetchTerrainGrid) {
        var span0 = specSpan();
        var myKey = String(curSpec.key || '') + '|' + curSpec.lat + ',' + curSpec.lng + '|' + span0;
        demKey = myKey;
        specState.demState = 'loading';
        specState.grid = null;
        rebuildSpec();
        NBL_3DSPEC.fetchTerrainGrid(curSpec.lat, curSpec.lng, span0, 9, function (d) {
          if (destroyed || demKey !== myKey) return;
          if (d && d.ok) {
            specState.demState = 'ok'; specState.grid = d; specState.demData = d;
            if (!slopeTouched) {
              specState.src = 'dem';
              specState.slopePct = d.slopePct || 0;
              specState.dirX = d.dirX || 0; specState.dirZ = d.dirZ || 1;
              specState.dh = d.dh || 0;
            }
          } else {
            specState.demState = 'fail'; specState.grid = null;
          }
          rebuildSpec();
        });
      } else {
        specState.demState = 'nocoord';
        rebuildSpec();
      }
    }

    /* ---------- 로더 ---------- */
    function loadSample(kind) {
      endDraw();
      imageState = null; lastDoc = null;
      state.height = kind === 'kmtc' ? 9.6 : 10;
      state.floor = '1F'; state.slice = 100;
      var m = kind === 'kmtc' ? buildKmtcModel() : buildStandardModel({ height: state.height });
      applyModel(m, { keepLayers: false });
      if (kind === 'kmtc') toast('김포 고촌 KMTC물류센터 — 공개 스케일 기반 간이 프리셋 (실제 CAD 아님)', 'warn');
      else toast('표준 물류센터 샘플 — 1층 도크·야드 + 2층 상온/저온 랙 모델', '');
    }

    function loadDXFText(text, name) {
      endDraw();
      var doc = parseDXF(text);
      if (!doc.ok) { toast('DXF 오류: ' + doc.error, 'err'); return false; }
      lastDoc = doc;
      lastDxfName = name || '업로드 DXF';
      imageState = null;
      state.unit = 'auto'; state.scale = 1;
      if (!(state.height > 0)) state.height = 10;
      var m = docToModel(doc, { unit: state.unit, scale: state.scale, height: state.height, fileName: lastDxfName });
      var autoH = false;
      if (!heightTouched && m.floors.length >= 4 && state.height > 6) {
        state.height = 4.5; autoH = true;
        m = docToModel(doc, { unit: state.unit, scale: state.scale, height: state.height, fileName: lastDxfName });
      }
      state.floor = m.floors[0].id; state.slice = 100;
      applyModel(m, { keepLayers: false });
      toast('DXF 파싱 완료 — 요소 ' + fmt0(doc.totalEntities) + '개 · 층 ' + m.floors.length + '개 · ' + m.unitNote + (autoH ? ' · 다층 도면이라 층고 4.5m 자동 적용(바꿀 수 있음)' : ''), '');
      return true;
    }

    function loadImageDataUrl(dataUrl, name) {
      endDraw();
      var img = new Image();
      img.onload = function () {
        if (destroyed) return;
        var pxW = img.naturalWidth || 1, pxH = img.naturalHeight || 1;
        if (!heightTouched && (state.height < 6 || state.height > 15)) state.height = 10;
        var w = 100, d = Math.round(100 * pxH / pxW * 10) / 10;
        if (pxH > pxW) { d = 100; w = Math.round(100 * pxW / pxH * 10) / 10; }
        imageState = { el: img, dataUrl: dataUrl, name: name || '평면도 이미지', pxW: pxW, pxH: pxH, w: w, d: d, inset: 0.12, height: state.height, outline: null, yard: [], docks: [], cold: [], dry: [] };
        lastDoc = null;
        state.floor = '1F'; state.slice = 100;
        applyModel(buildImageModel(imageState), { keepLayers: false });
        toast('평면도 이미지를 바닥에 깔았습니다 — 가로·세로 m를 맞추고, 그리기 도구로 외곽을 잡으세요.', '');
      };
      img.onerror = function () { toast('이미지를 열지 못했습니다.', 'err'); };
      img.src = dataUrl;
    }

    function showPdfNote(name) {
      pdfNote.classList.remove('hide');
      pdfNote.innerHTML = '<b>PDF 안내</b> — ' + esc(name || 'PDF') + ' 은(는) 이 브라우저에서 바로 변환할 수 없습니다. 오프라인 동작을 위해 외부 변환 서비스를 쓰지 않습니다.<br>① PDF 1쪽을 화면 캡처 또는 ‘이미지로 저장’(PNG/JPG) → ② <b>＋ 평면도 이미지</b>로 올려 주세요.' + (global.pdfjsLib ? ' (PDF.js 감지됨)' : '');
      if (pdfNoteTimer) clearTimeout(pdfNoteTimer);
      pdfNoteTimer = setTimeout(function () { pdfNote.classList.add('hide'); }, 12000);
    }

    function readFile(file, kind) {
      if (!file) return;
      var nm = file.name || 'file';
      if (kind === 'dxf') {
        var fr = new FileReader();
        fr.onload = function () {
          var txt = String(fr.result || '');
          if (/^\s*%PDF/.test(txt) || (file.size > 500000 && !/SECTION/.test(txt.slice(0, 20000)))) {
            toast('DXF가 아닌 파일로 보입니다: ' + nm, 'err'); return;
          }
          loadDXFText(txt, nm);
        };
        fr.onerror = function () { toast('파일을 읽지 못했습니다.', 'err'); };
        fr.readAsText(file);
      } else if (kind === 'image') {
        var fr2 = new FileReader();
        fr2.onload = function () { loadImageDataUrl(String(fr2.result || ''), nm); };
        fr2.onerror = function () { toast('이미지를 읽지 못했습니다.', 'err'); };
        fr2.readAsDataURL(file);
      } else if (kind === 'pdf') {
        var fr3 = new FileReader();
        fr3.onload = function () {
          if (global.pdfjsLib && global.pdfjsLib.getDocument) {
            try {
              global.pdfjsLib.getDocument({ data: new Uint8Array(fr3.result) }).promise.then(function (pdf) {
                return pdf.getPage(1);
              }).then(function (page) {
                var vp = page.getViewport({ scale: 2 });
                var cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
                return page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () { loadImageDataUrl(cv.toDataURL('image/png'), nm); });
              }).catch(function () { showPdfNote(nm); });
            } catch (ePdf) { showPdfNote(nm); }
          } else {
            showPdfNote(nm);
          }
        };
        fr3.onerror = function () { showPdfNote(nm); };
        fr3.readAsArrayBuffer(file);
      }
    }

    /* ---------- 그리기 도구 (평면도 이미지) ---------- */
    function startDraw(tool) {
      if (!imageState) { toast('평면도 이미지를 먼저 올려 주세요.', 'warn'); return; }
      draw.tool = tool; draw.pts = [];
      stageEl.classList.add('n3d-draw');
      if (view && view.setControlsEnabled) view.setControlsEnabled(false);
      if (view && view.clearDraw) view.clearDraw();
      setDrawMsg(0);
      refreshAll();
    }
    function setDrawMsg(n) {
      var msg = drawbarEl.querySelector('.n3d-dbmsg');
      var names = { outline: '건물 외곽', yard: '야드', dock: '도크', cold: '저온 구역', dry: '상온 구역' };
      if (!draw.tool) { msg.textContent = '도구를 고르면 지면을 클릭해 점을 찍습니다.'; return; }
      msg.textContent = names[draw.tool] + ' · 점 ' + n + '개' + (n >= 3 ? ' — 완료를 누르세요' : ' — 지면을 클릭');
    }
    function endDraw() {
      draw.tool = null; draw.pts = [];
      stageEl.classList.remove('n3d-draw');
      if (view) { if (view.clearDraw) view.clearDraw(); if (view.setControlsEnabled) view.setControlsEnabled(true); }
      refreshAll();
    }
    function finishDraw() {
      if (!draw.tool) return;
      if (draw.pts.length < 3) { toast('점을 3개 이상 찍어 주세요.', 'warn'); return; }
      if (!imageState) { endDraw(); return; }
      var pts = draw.pts.slice();
      if (draw.tool === 'outline') imageState.outline = pts;
      else if (draw.tool === 'yard') imageState.yard.push(pts);
      else if (draw.tool === 'dock') imageState.docks.push(pts);
      else if (draw.tool === 'cold') imageState.cold.push(pts);
      else if (draw.tool === 'dry') imageState.dry.push(pts);
      var tool = draw.tool;
      draw.tool = null; draw.pts = [];
      stageEl.classList.remove('n3d-draw');
      if (view) { if (view.clearDraw) view.clearDraw(); if (view.setControlsEnabled) view.setControlsEnabled(true); }
      imageState.height = state.height;
      applyModel(buildImageModel(imageState), { keepLayers: true });
      toast(({ outline: '건물 외곽', yard: '야드', dock: '도크', cold: '저온 구역', dry: '상온 구역' })[tool] + ' 반영 완료 — 3D에 압출했습니다.', '');
    }
    function resetOutline() {
      if (!imageState) return;
      imageState.outline = null; imageState.yard = []; imageState.docks = []; imageState.cold = []; imageState.dry = [];
      imageState.height = state.height;
      applyModel(buildImageModel(imageState), { keepLayers: true });
    }
    stageEl.addEventListener('pointerdown', function (e) {
      if (!draw.tool) return;
      if (e.button != null && e.button !== 0) return;
      var pt = view && view.groundPoint ? view.groundPoint(e.clientX, e.clientY) : null;
      if (!pt) { toast('이 화면에서는 지면 클릭 그리기를 쓸 수 없습니다.', 'warn'); return; }
      draw.pts.push([Math.round(pt.x * 10) / 10, Math.round(pt.z * 10) / 10]);
      if (view && view.setDraw) view.setDraw(draw.pts, draw.tool);
      setDrawMsg(draw.pts.length);
      e.preventDefault();
    }, true);
    stageEl.addEventListener('dblclick', function (e) {
      if (draw.tool && draw.pts.length >= 3) { e.preventDefault(); finishDraw(); }
    }, true);

    /* ---------- UI 갱신 ---------- */
    function refreshBadges() {
      var f0 = model.floors[0];
      var b = [];
      b.push('<span class="n3d-badge" title="현재 모델"><b>' + esc(model.name) + '</b></span>');
      b.push('<span class="n3d-badge ' + model.truthCls + '">' + esc(model.truth) + '</span>');
      if (model.badges && model.badges.length) {
        for (var bi = 0; bi < model.badges.length; bi++) b.push('<span class="n3d-badge spec">' + esc(model.badges[bi]) + '</span>');
      }
      b.push('<span class="n3d-badge">층고 ' + fmt1(model.floors[0].h) + 'm · 유효고 ' + fmt1(f0.ceiling) + 'm</span>');
      b.push('<span class="n3d-badge">' + esc(model.unitNote) + '</span>');
      if (model.sourceType === 'dxf' && model.stats.truncated) b.push('<span class="n3d-badge truth-est">요소 4만개 초과 — 일부 생략</span>');
      if (state.view === 'slice') b.push('<span class="n3d-badge">절단 ' + fmt1((model.floors[0].y || 0) + (model.stats.totalH || 10) * state.slice / 100) + 'm</span>');
      badgesEl.innerHTML = b.join('');
    }
    function refreshFloors() {
      var totalH = model.stats.totalH || 10;
      var h = '';
      model.floors.forEach(function (f) {
        var on = (state.floor === f.id);
        h += '<button type="button" class="n3d-frow' + (on ? ' on' : '') + '" data-floor="' + esc(f.id) + '">' +
          '<span class="n3d-fk">' + esc(f.id) + '</span>' +
          '<span class="n3d-fn">' + esc(f.label) + '<small>' + esc(f.use || '') + '</small></span>' +
          '<span class="n3d-fh">천장 ' + fmt1(f.h) + 'm<br>유효 ' + fmt1(f.ceiling) + 'm</span></button>';
      });
      floorsEl.innerHTML = h;
    }
    function refreshHint() {
      var hints = {
        aerial: '<b>외부 조감</b> — 드래그 회전 · 휠(두 손가락) 확대 · 우클릭(두 손가락) 이동',
        indoor: '<b>실내 투시</b> — 선택한 층의 기둥·랙·구역을 외벽 반투명으로 봅니다. 층을 눌러 바꾸세요.',
        slice: '<b>층별 단면</b> — 절단 높이 슬라이더로 위층을 잘라 내부를 봅니다. 층 버튼=그 층 천장에서 절단',
        dock: '<b>도크·야드 정면</b> — 트럭 접안 도크·캐노피·야드를 건물 눈높이에서 봅니다.',
        top: '<b>평면(탑뷰)</b> — 위에서 내려다보는 배치·도면 뷰 (북쪽이 위)'
      };
      var h = hints[state.view] || '';
      if (model.sourceType === 'image') h += '<br><b>이미지 모드</b> — 아래 그리기 도구로 외곽·야드·도크·구역을 잡으세요. (더블클릭=완료)';
      hintEl.innerHTML = h;
    }
    function refreshInfo() {
      var h = '';
      function kv(k, v) { h += '<div class="n3d-kv"><span>' + esc(k) + '</span><b>' + v + '</b></div>'; }
      kv('출처', esc(model.name));
      kv('구분', esc(model.truth));
      /* 🚚 램프 설계 칩 (2027-01-02) — 유형·경사·폭·착지대·반경·접안 층수 + 추정 등급 */
      if (model.rampHud && model.rampHud.length) {
        h += '<div class="n3d-rampsec"><div class="n3d-ramphead">🚚 램프 설계 <span>경사·유효폭·착지대·회차·접안 연결</span></div><div class="n3d-rampchips">';
        for (var rh = 0; rh < model.rampHud.length; rh++) {
          var RD = model.rampHud[rh];
          h += '<div class="n3d-rchip' + (RD.warn ? ' warn' : '') + '"><span>' + esc(RD.k) + '</span><b>' + esc(RD.v) + '</b>' + (RD.g ? '<i>' + esc(RD.g) + '</i>' : '') + '</div>';
        }
        h += '</div></div>';
      }
      if (model.infoRows && model.infoRows.length) {
        /* 스펙 기반 모델 — 계산·입력 근거를 그대로 나열 (2027-01-01) */
        for (var ir = 0; ir < model.infoRows.length; ir++) kv(model.infoRows[ir][0], esc(model.infoRows[ir][1]));
        if (model.stats.footprint > 0) kv('건축면적', fmt0(model.stats.footprint) + '㎡ (' + fmt0(model.stats.footprint / PY) + '평)' + (model.prims && model.prims.some(function (pp) { return pp.mat === 'roof'; }) ? ' · 필지 도형 외곽(건축면적 도형)' : ''));
        h += '<p class="n3d-note" style="margin-top:8px">' + esc(model.note) + '</p>';
        h += '<div class="n3d-warn">추정 매스입니다 — 실제 도면 형상·배치가 아니며, 인허가·실시설계에는 실측 도면이 필요합니다. 도면(DXF·PNG)을 올리면 업로드 도면 모드로 전환됩니다.</div>';
        infoEl.innerHTML = h;
        heightNote.innerHTML = (model.sourceType === 'spec' && curSpec && !model.gate)
          ? '층고를 바꾸면 스펙의 층고·유효고가 바뀝니다 (유효고 = 층고 − 1.3m 가정).'
          : '유효고 = 층고 − 1.3m(보·덕트·조명 여유 <b>가정</b>). 층고를 바꾸면 전 층에 적용됩니다.';
        return;
      }
      kv('층수', fmt0(model.floors.length) + '개 층 · 최고 ' + fmt1(model.stats.totalH) + 'm');
      if (model.stats.gfa > 0) kv('연면적', fmt0(model.stats.gfa) + '㎡ (' + fmt0(model.stats.gfa / PY) + '평)');
      if (model.stats.footprint > 0) kv('건축면적', fmt0(model.stats.footprint) + '㎡ (' + fmt0(model.stats.footprint / PY) + '평)');
      kv('외곽 범위', fmt1(model.extent.w) + 'm × ' + fmt1(model.extent.d) + 'm');
      kv('단위·스케일', esc(model.unitNote));
      kv('스케일 기준', esc(model.scaleNote));
      kv('유효고', model.floors.map(function (f) { return f.id + ' ' + fmt1(f.ceiling) + 'm'; }).slice(0, 3).join(' · ') + (model.floors.length > 3 ? ' …' : ''));
      h += '<p class="n3d-note" style="margin-top:8px">' + esc(model.note) + '</p>';
      if (model.sourceType === 'preset') h += '<div class="n3d-warn">간이 프리셋입니다 — 실제 CAD 도면이 아니며 형상·층별 배치는 추정입니다.</div>';
      infoEl.innerHTML = h;
      heightNote.innerHTML = '유효고 = 층고 − 1.3m(보·덕트·조명 여유 <b>가정</b>). 층고를 바꾸면 전 층에 적용됩니다.';
    }
    function refreshControls() {
      var q = function (s) { return root.querySelectorAll(s); };
      var i;
      var vch = q('[data-view]'); for (i = 0; i < vch.length; i++) vch[i].classList.toggle('on', vch[i].getAttribute('data-view') === state.view);
      var tch = q('[data-tod]'); for (i = 0; i < tch.length; i++) tch[i].classList.toggle('on', tch[i].getAttribute('data-tod') === state.tod);
      var lg = q('[data-layer]'); for (i = 0; i < lg.length; i++) lg[i].classList.toggle('on', !!state.layers[lg[i].getAttribute('data-layer')]);
      sliceRow.style.display = state.view === 'slice' ? '' : 'none';
      sliceInput.value = String(Math.round(state.slice));
      var totalH = model.stats.totalH || 10;
      sliceVal.textContent = fmt1((model.floors[0].y || 0) + totalH * state.slice / 100) + 'm (' + Math.round(state.slice) + '%)';
      heightInput.value = String(round1(state.height));
      unitSel.value = state.unit;
      scaleInput.value = String(state.scale);
      var isDxf = model.sourceType === 'dxf', isImg = model.sourceType === 'image';
      var dxfOnly = root.querySelector('[data-dxf-only]'), imgOnly = root.querySelector('[data-img-only]');
      dxfOnly.style.display = isDxf ? '' : 'none';
      imgOnly.style.display = isImg ? '' : 'none';
      drawbarEl.classList.toggle('show', isImg);
      if (isImg && imageState) {
        imgWInput.value = String(round1(imageState.w));
        imgDInput.value = String(round1(imageState.d));
        insetInput.value = String(Math.round(imageState.inset * 100));
      }
      var dbtns = q('.n3d-db[data-tool]'); for (i = 0; i < dbtns.length; i++) dbtns[i].classList.toggle('on', dbtns[i].getAttribute('data-tool') === draw.tool);
      var dCmd = q('[data-draw="done"],[data-draw="cancel"]'); for (i = 0; i < dCmd.length; i++) dCmd[i].style.display = draw.tool ? '' : 'none';
      /* 스펙 기반 모델 — 부지 스펙 비교 · 지형 컨트롤 (2027-01-01) */
      var isSpec = (model.sourceType === 'spec' && curSpec && !model.gate);
      specSecEl.classList.toggle('hide', !isSpec);
      var terTgl = root.querySelector('.n3d-tg[data-layer="terrain"]');
      if (terTgl) {
        var hasTerr = false;
        for (i = 0; i < model.prims.length; i++) if (model.prims[i].t === 'terrain') { hasTerr = true; break; }
        terTgl.style.display = hasTerr ? '' : 'none';
      }
      if (isSpec) {
        var cms = curSpec.compare || [];
        if (cms.length > 1) {
          specCmpEl.innerHTML = cms.map(function (c) {
            return '<button type="button" class="n3d-chip sm' + (specState.mode === c.key ? ' on' : '') + '" data-specmode="' + esc(c.key) + '">' + esc(c.label) + '</button>';
          }).join('');
        } else specCmpEl.innerHTML = '<span class="n3d-note" style="margin:0">입력 건폐율·용적률을 바꾸면 법정 허용과 비교 버튼이 나타납니다.</span>';
        if (document.activeElement !== slopeInput) slopeInput.value = String(round1(specState.slopePct));
        slopeValEl.textContent = fmt1(specState.slopePct) + '%';
        var dch = slopeDirEl.querySelectorAll('[data-sdir]');
        for (i = 0; i < dch.length; i++) {
          var dv = dch[i].getAttribute('data-sdir');
          var onDir = false;
          if (specState.slopePct > 0) {
            var ax = Math.abs(specState.dirX), az = Math.abs(specState.dirZ);
            if (dv === 'N') onDir = specState.dirZ < 0 && az >= ax; else if (dv === 'S') onDir = specState.dirZ > 0 && az >= ax;
            else if (dv === 'E') onDir = specState.dirX > 0 && ax >= az; else if (dv === 'W') onDir = specState.dirX < 0 && ax >= az;
          }
          dch[i].classList.toggle('on', onDir);
        }
        terrainNoteEl.innerHTML = terrainNoteHTML();
      }
    }
    function terrainNoteHTML() {
      var g = specState.grid;
      if (specState.src === 'dem' && specState.demState === 'ok' && g) {
        return '공개 DEM — <b>' + esc(g.providerLabel || g.provider) + '</b>' + (g.resolutionM ? ' (' + fmt1(g.resolutionM) + 'm 격자)' : '') + ' · ' + g.n + '×' + g.n + ' 표고 격자(대지 한 변의 약 1.4배) — 해발 <b>' + fmt1(g.minElev) + '~' + fmt1(g.maxElev) + 'm</b> · 고저차 <b>' + fmt1(g.dh) + 'm</b> · 평균 경사 <b>' + fmt1(g.slopePct) + '%</b>. 실측 지적·측량이 아닌 추정이며, 슬라이더로 현장 감각에 맞게 보정할 수 있습니다.';
      }
      if (specState.src === 'manual' && specState.slopePct > 0) return '수동 보정 — 경사 <b>' + fmt1(specState.slopePct) + '%</b> 가정. 성토(청회색)·절토(갈색)·옹벽·등고선을 이 비율로 그립니다.';
      if (specState.demState === 'loading') return '공개 DEM 표고를 조회하는 중…';
      if (specState.demState === 'fail') return 'DEM 조회 실패 — 경사를 꾸미지 않고 <b>평지(Δh=0)</b>로 둡니다. 현장 측량·지적도로 지형을 확인해 주세요.';
      if (specState.demState === 'nocoord') return '좌표가 없어 지형을 확인하지 못했습니다 — <b>평지(Δh=0)</b> 가정.';
      return '평지(Δh=0) — 지형 미확인.';
    }
    function round1(v) { return Math.round(v * 10) / 10; }

    function refreshAll() {
      refreshBadges(); refreshFloors(); refreshHint(); refreshInfo(); refreshControls();
      if (view) view.apply(state);
    }

    /* ---------- 이벤트 바인딩 ---------- */
    root.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== root && !t.getAttribute) t = t.parentNode;
      if (!t || t === root) return;
      var v = t.getAttribute('data-view');
      if (v) { state.view = v; if (v === 'slice' && state.slice >= 99.9) state.slice = 60; refreshAll(); if (view) view.apply(state, { camera: true }); return; }
      var td = t.getAttribute('data-tod');
      if (td) { state.tod = td; refreshAll(); return; }
      if (t.getAttribute('data-sat') !== null) { toggleSat(); return; }
      var ly = t.getAttribute('data-layer');
      if (ly) { state.layers[ly] = !state.layers[ly]; refreshAll(); return; }
      var fl = t.getAttribute('data-floor');
      if (fl) {
        state.floor = fl;
        var fo = null; model.floors.forEach(function (f) { if (f.id === fl) fo = f; });
        if (fo && state.view === 'slice') {
          var totalH = model.stats.totalH || 10;
          state.slice = clamp((fo.y + fo.h - (model.floors[0].y || 0)) / totalH * 100, 0, 100);
        }
        refreshAll();
        if (view) view.apply(state, { camera: state.view === 'indoor' });
        return;
      }
      var hp = t.getAttribute('data-hpre');
      if (hp) { state.height = parseFloat(hp); heightTouched = true; rebuildCurrent(true); return; }
      var sm = t.getAttribute('data-sample');
      if (sm) { loadSample(sm); return; }
      var tool = t.getAttribute('data-tool');
      if (tool) { if (draw.tool === tool) endDraw(); else startDraw(tool); return; }
      var dw = t.getAttribute('data-draw');
      if (dw === 'done') { finishDraw(); return; }
      if (dw === 'cancel') { endDraw(); return; }
      if (dw === 'reset') { resetOutline(); return; }
      /* 스펙 기반 — 매스 비교 프리셋 · 수동 지형 방향 (2027-01-01) */
      var smd = t.getAttribute('data-specmode');
      if (smd && curSpec && !curSpec.gate) { specState.mode = smd; rebuildSpec(); return; }
      var sdr = t.getAttribute('data-sdir');
      if (sdr && curSpec && !curSpec.gate) {
        slopeTouched = true; specState.src = 'manual';
        if (sdr === 'N') { specState.dirX = 0; specState.dirZ = -1; }
        else if (sdr === 'S') { specState.dirX = 0; specState.dirZ = 1; }
        else if (sdr === 'E') { specState.dirX = 1; specState.dirZ = 0; }
        else { specState.dirX = -1; specState.dirZ = 0; }
        if (!(specState.slopePct > 0)) specState.slopePct = 1.0;
        rebuildSpec(); return;
      }
    });

    root.addEventListener('input', function (e) {
      if (e.target === slopeInput) {
        var sv0 = parseFloat(slopeInput.value) || 0;
        if (slopeValEl) slopeValEl.textContent = fmt1(sv0) + '%';
      }
    });

    root.addEventListener('change', function (e) {
      var t = e.target;
      var fk = t.getAttribute && t.getAttribute('data-file');
      if (fk) { readFile(t.files && t.files[0], fk); t.value = ''; return; }
      if (t === heightInput) {
        var hv = parseFloat(t.value);
        if (!(hv >= 4 && hv <= 20)) { t.value = String(round1(state.height)); return; }
        state.height = hv; heightTouched = true;
        if (model.sourceType === 'preset') { toast('KMTC 프리셋은 공개 개요 치수(1F 9.6m) 고정 프리셋입니다.', 'warn'); }
        rebuildCurrent(true);
        return;
      }
      if (t === unitSel) { state.unit = t.value; rebuildCurrent(true); return; }
      if (t === slopeInput && curSpec && !curSpec.gate) {
        var slv = parseFloat(slopeInput.value) || 0;
        slopeTouched = true;
        specState.slopePct = clamp(slv, 0, 10);
        specState.src = specState.slopePct > 0 ? 'manual' : 'none';
        if (specState.src === 'manual' && !specState.dirX && !specState.dirZ) { specState.dirX = 0; specState.dirZ = 1; }
        rebuildSpec(); return;
      }
      if (t === scaleInput) {
        var sv = parseFloat(t.value);
        if (!(sv > 0)) { t.value = String(state.scale); return; }
        state.scale = sv; rebuildCurrent(true); return;
      }
      if (t === imgWInput || t === imgDInput || t === insetInput) {
        if (!imageState) return;
        if (t === imgWInput) imageState.w = Math.max(1, parseFloat(t.value) || imageState.w);
        if (t === imgDInput) imageState.d = Math.max(1, parseFloat(t.value) || imageState.d);
        if (t === insetInput) imageState.inset = clamp((parseFloat(t.value) || 0) / 100, 0, 0.45);
        imageState.height = state.height;
        imageState.outline = imageState.outline && t === insetInput ? imageState.outline : imageState.outline;
        applyModel(buildImageModel(imageState), { keepLayers: true });
        return;
      }
    });
    sliceInput.addEventListener('input', function () {
      state.slice = parseFloat(sliceInput.value) || 0;
      var totalH = model.stats.totalH || 10;
      sliceVal.textContent = fmt1((model.floors[0].y || 0) + totalH * state.slice / 100) + 'm (' + Math.round(state.slice) + '%)';
      refreshBadges();
      if (view) view.apply(state);
    });

    /* ---------- 시작 ---------- */
    if (options.sample === 'kmtc') loadSample('kmtc');
    else if (options.sample === 'standard') loadSample('standard');
    else if (options.spec) setModelFromSpecs(options.spec);
    else refreshAll();

    var resizeTimer = null;
    function onWinResize() { if (resizeTimer) clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { if (view) view.resize(); }, 120); }
    global.addEventListener('resize', onWinResize);

    /* ---------- 공개 인스턴스 API ---------- */
    var inst = {
      version: VERSION,
      dom: root,
      getState: function () { return state; },
      getModel: function () { return model; },
      getInfo: function () { return view ? view.getInfo() : { kind: 'none' }; },
      viewKind: function () { return view ? view.kind : 'none'; },
      setView: function (v) { state.view = v; refreshAll(); if (view) view.apply(state, { camera: true }); },
      setTod: function (t) { state.tod = t; refreshAll(); },
      setLayer: function (k, on) { state.layers[k] = !!on; refreshAll(); },
      /* 🛰️ 브이월드 위성지도 (2027-01-02) */
      setSatellite: function (on) { return (view && view.setSatellite) ? view.setSatellite(!!on) : false; },
      getSat: function () { return (view && view.getSat) ? view.getSat() : null; },
      setFloor: function (id) { state.floor = id; refreshAll(); if (view) view.apply(state, { camera: true }); },
      setSlice: function (pct) { state.slice = clamp(pct, 0, 100); refreshAll(); },
      setHeight: function (h) { if (h >= 4 && h <= 20) { state.height = h; rebuildCurrent(true); } },
      setUnit: function (u) { state.unit = u; rebuildCurrent(true); },
      setScale: function (s) { if (s > 0) { state.scale = s; rebuildCurrent(true); } },
      loadSample: loadSample,
      setModelFromSpecs: setModelFromSpecs,
      getSpec: function () { return curSpec; },
      getSpecState: function () { return specState; },
      loadDXFText: loadDXFText,
      loadImageDataUrl: loadImageDataUrl,
      loadFile: function (file) {
        var n = String(file && file.name || '').toLowerCase();
        var k = /\.dxf$/.test(n) ? 'dxf' : (/\.pdf$/.test(n) ? 'pdf' : 'image');
        readFile(file, k);
      },
      drawTool: function (tool) { if (tool) startDraw(tool); else endDraw(); },
      addDrawPoint: function (x, z) { if (!draw.tool) return; draw.pts.push([x, z]); if (view && view.setDraw) view.setDraw(draw.pts, draw.tool); setDrawMsg(draw.pts.length); },
      finishDraw: finishDraw,
      cancelDraw: endDraw,
      resetOutline: resetOutline,
      setImageSize: function (w, d) { if (!imageState) return; if (w > 0) imageState.w = w; if (d > 0) imageState.d = d; applyModel(buildImageModel(imageState), { keepLayers: true }); },
      toast: toast,
      destroy: function () {
        destroyed = true;
        global.removeEventListener('resize', onWinResize);
        try { if (view && view.dispose) view.dispose(); } catch (e) { }
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
    return inst;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     7. 공개 API
     ═══════════════════════════════════════════════════════════════════════ */
  var NBL3DSim = {
    version: VERSION,
    mount: function (container, options) {
      if (typeof container === 'string') container = document.querySelector(container);
      if (!container) throw new Error('NBL3DSim.mount: 컨테이너 요소를 찾을 수 없습니다.');
      return createInstance(container, options || {});
    },
    parseDXF: parseDXF,
    docToModel: docToModel,
    detectUnit: detectUnit,
    models: {
      standard: function (opts) { return buildStandardModel(opts || {}); },
      kmtc: function () { return buildKmtcModel(); },
      image: function (im) { return buildImageModel(im || { w: 100, d: 60 }); },
      spec: function (spec, opts) { return buildSpecModel(spec || {}, opts || {}); }
    },
    rampPlan: function (g) { return planRampLayout(g || {}); }
  };

  global.NBL3DSim = NBL3DSim;
  if (typeof module !== 'undefined' && module.exports) module.exports = NBL3DSim;

})(typeof window !== 'undefined' ? window : this);
