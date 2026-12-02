'use strict';
/* ============================================================
   2D editor canvas: zoom/pan, select, move+snap, resize,
   paint gaps, draw new screens, marquee, live symmetry.
   ============================================================ */
PMS.Editor = (function () {
  const st = PMS.state;
  let cv, ctx, dpr = 1, W = 0, H = 0, raf = 0;
  let drag = null, hover = null, spaceDown = false, snapLines = [], cursorNative = [0, 0];

  const P = () => st.project;
  const toN = (mx, my) => [(mx - st.view.ox) / st.view.scale, (my - st.view.oy) / st.view.scale];
  const toS = (x, y) => [x * st.view.scale + st.view.ox, y * st.view.scale + st.view.oy];

  function init(canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    new ResizeObserver(resize).observe(cv.parentElement); resize();
    cv.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    cv.addEventListener('wheel', wheel, { passive: false });
    cv.addEventListener('dblclick', (e) => { const s = hitScreen(...toN(e.offsetX, e.offsetY)); if (s) { st.sel = [s.id]; PMS.emit('select'); setTimeout(() => { const n = document.getElementById('prop-name'); n && (n.focus(), n.select()); }, 30); } });
    window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !isTyping(e)) { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); } });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; setCursor(); } });
  }
  const isTyping = (e) => /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName);

  function resize() {
    const r = cv.parentElement.getBoundingClientRect(); dpr = window.devicePixelRatio || 1;
    W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px'; request();
  }
  function fit() {
    const p = P(); const pad = 60;
    const s = Math.min((W - pad * 2) / p.canvas.w, (H - pad * 2) / p.canvas.h);
    st.view.scale = s > 0 ? s : 0.05; st.view.ox = (W - p.canvas.w * st.view.scale) / 2; st.view.oy = (H - p.canvas.h * st.view.scale) / 2;
    request(); PMS.emit('view');
  }
  function zoomBy(f, mx = W / 2, my = H / 2) {
    const v = st.view; const [nx, ny] = toN(mx, my);
    v.scale = Math.max(0.005, Math.min(8, v.scale * f)); v.ox = mx - nx * v.scale; v.oy = my - ny * v.scale; request(); PMS.emit('view');
  }
  function request() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }

  /* ---------- hit testing ---------- */
  function hitScreen(x, y) {
    const S = P().screens;
    for (let i = S.length - 1; i >= 0; i--) { const s = S[i]; if (x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h) return s; }
    return null;
  }
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  function handlePos(s, h) {
    const x = { w: s.x, n: s.x + s.w / 2, s: s.x + s.w / 2, e: s.x + s.w }, y = { n: s.y, e: s.y + s.h / 2, w: s.y + s.h / 2, s: s.y + s.h };
    const hx = h.includes('w') ? s.x : h.includes('e') ? s.x + s.w : x[h] ?? s.x + s.w / 2;
    const hy = h.includes('n') ? s.y : h.includes('s') ? s.y + s.h : y[h] ?? s.y + s.h / 2;
    return toS(hx, hy);
  }
  function hitHandle(mx, my) {
    const sel = PMS.selected(); if (sel.length !== 1 || st.tool !== 'select') return null;
    for (const h of HANDLES) { const [hx, hy] = handlePos(sel[0], h); if (Math.abs(mx - hx) <= 6 && Math.abs(my - hy) <= 6) return h; }
    return null;
  }
  function cellAt(s, x, y) {
    const c = Math.floor((x - s.x) / s.cabW), r = Math.floor((y - s.y) / s.cabH); const { cols, rows } = PMS.cells(s);
    return c >= 0 && r >= 0 && c < cols && r < rows ? [c, r] : null;
  }

  /* ---------- snapping ---------- */
  function snapTargets(excl) {
    const p = P(), xs = [0, p.canvas.w, p.axis], ys = [0, p.canvas.h];
    p.screens.forEach((s) => { if (!excl.has(s.id)) { xs.push(s.x, s.x + s.w); ys.push(s.y, s.y + s.h); } });
    return { xs, ys };
  }
  function bestSnap(cands, targets, thr) {
    let best = null;
    cands.forEach((c) => targets.forEach((t) => { const d = t - c; if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t }; }));
    return best;
  }

  /* ---------- mouse ---------- */
  function down(e) {
    if (e.button === 2) return;
    const mx = e.offsetX, my = e.offsetY; const [x, y] = toN(mx, my);
    if (e.button === 1 || spaceDown || st.tool === 'pan') { drag = { type: 'pan', mx, my, ox: st.view.ox, oy: st.view.oy }; cv.style.cursor = 'grabbing'; return; }
    if (st.tool === 'paint') {
      const s = hitScreen(x, y); if (!s) return; const cell = cellAt(s, x, y); if (!cell) return;
      PMS.checkpoint(); const key = cell.join(','); const val = !s.gaps.includes(key);
      drag = { type: 'paint', val, done: new Set(), last: [x, y] }; paintAt(x, y); return;
    }
    if (st.tool === 'draw') { drag = { type: 'draw', x0: x, y0: y, x1: x, y1: y }; return; }
    const h = hitHandle(mx, my);
    if (h) { const s = PMS.selected()[0]; PMS.checkpoint(); drag = { type: 'resize', h, s, o: { x: s.x, y: s.y, w: s.w, h: s.h }, x0: x, y0: y, moved: false }; return; }
    const s = hitScreen(x, y);
    if (s) {
      if (e.shiftKey || e.metaKey || e.ctrlKey) { st.sel = st.sel.includes(s.id) ? st.sel.filter((i) => i !== s.id) : st.sel.concat(s.id); }
      else if (!st.sel.includes(s.id)) st.sel = [s.id];
      PMS.emit('select');
      const sel = PMS.selected();
      drag = { type: 'move', x0: x, y0: y, items: sel.map((t) => ({ s: t, x: t.x, y: t.y })), moved: false, alt: e.altKey };
    } else {
      if (!e.shiftKey) { st.sel = []; PMS.emit('select'); }
      drag = { type: 'marquee', x0: x, y0: y, x1: x, y1: y, add: e.shiftKey };
    }
  }

  function move(e) {
    const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    const [x, y] = toN(mx, my); cursorNative = [x, y];
    if (PMS.onCursor) PMS.onCursor(x, y);
    if (!drag) {
      if (e.target === cv) {
        const nh = st.tool === 'paint' ? (() => { const s = hitScreen(x, y); const c = s && cellAt(s, x, y); return c ? { s, c } : null; })() : null;
        if (JSON.stringify(nh && [nh.s.id, nh.c]) !== JSON.stringify(hover && [hover.s.id, hover.c])) { hover = nh; request(); }
        setCursor(hitHandle(mx, my));
      }
      return;
    }
    const thr = 8 / st.view.scale;
    if (drag.type === 'pan') { st.view.ox = drag.ox + mx - drag.mx; st.view.oy = drag.oy + my - drag.my; request(); return; }
    if (drag.type === 'paint') {
      // walk the line from the last point so fast drags don't skip cabinets
      const [lx, ly] = drag.last || [x, y]; const stepPx = Math.max(1, 4 / st.view.scale);
      const n = Math.max(1, Math.ceil(Math.hypot(x - lx, y - ly) / stepPx));
      for (let i = 1; i <= n; i++) paintAt(lx + (x - lx) * i / n, ly + (y - ly) * i / n);
      drag.last = [x, y]; return;
    }
    if (drag.type === 'draw' || drag.type === 'marquee') { drag.x1 = x; drag.y1 = y; request(); return; }
    if (drag.type === 'move') {
      let dx = x - drag.x0, dy = y - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) * st.view.scale < 3) return;
      if (!drag.moved) { PMS.checkpoint(); drag.moved = true; if (drag.alt) duplicateForDrag(); }
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      snapLines = [];
      if (st.magnet) {
        const ex = new Set(drag.items.map((i) => i.s.id));
        const bx0 = Math.min(...drag.items.map((i) => i.x)) + dx, bx1 = Math.max(...drag.items.map((i) => i.x + i.s.w)) + dx;
        const by0 = Math.min(...drag.items.map((i) => i.y)) + dy, by1 = Math.max(...drag.items.map((i) => i.y + i.s.h)) + dy;
        const T = snapTargets(ex);
        const sx = bestSnap([bx0, bx1, (bx0 + bx1) / 2], T.xs, thr), sy = bestSnap([by0, by1], T.ys, thr);
        if (sx) { dx += sx.d; snapLines.push({ x: sx.t }); }
        if (sy) { dy += sy.d; snapLines.push({ y: sy.t }); }
      }
      dx = Math.round(dx); dy = Math.round(dy);
      drag.items.forEach((i) => { i.s.x = i.x + dx; i.s.y = i.y + dy; });
      PMS.syncTwins(drag.items.map((i) => i.s));
      request(); PMS.emit('live'); return;
    }
    if (drag.type === 'resize') {
      const { h, s, o } = drag; let dx = x - drag.x0, dy = y - drag.y0;
      let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      if (h.includes('w')) x0 += dx; if (h.includes('e')) x1 += dx; if (h.includes('n')) y0 += dy; if (h.includes('s')) y1 += dy;
      snapLines = [];
      if (st.magnet) {
        const T = snapTargets(new Set([s.id]));
        const snapEdge = (v, list, axis) => { const b = bestSnap([v], list, thr); if (b) { snapLines.push({ [axis]: b.t }); return b.t; } return null; };
        if (h.includes('w')) { const t = snapEdge(x0, T.xs, 'x'); x0 = t ?? x1 - Math.max(1, Math.round((x1 - x0) / s.cabW)) * s.cabW; }
        if (h.includes('e')) { const t = snapEdge(x1, T.xs, 'x'); x1 = t ?? x0 + Math.max(1, Math.round((x1 - x0) / s.cabW)) * s.cabW; }
        if (h.includes('n')) { const t = snapEdge(y0, T.ys, 'y'); y0 = t ?? y1 - Math.max(1, Math.round((y1 - y0) / s.cabH)) * s.cabH; }
        if (h.includes('s')) { const t = snapEdge(y1, T.ys, 'y'); y1 = t ?? y0 + Math.max(1, Math.round((y1 - y0) / s.cabH)) * s.cabH; }
      }
      s.x = Math.round(Math.min(x0, x1 - 1)); s.y = Math.round(Math.min(y0, y1 - 1));
      s.w = Math.max(1, Math.round(x1 - s.x)); s.h = Math.max(1, Math.round(y1 - s.y));
      drag.moved = true; PMS.syncTwins([s]); request(); PMS.emit('live');
    }
  }

  function up() {
    if (!drag) return;
    const d = drag; drag = null; snapLines = [];
    if (d.type === 'pan') { setCursor(); PMS.emit('view'); return; }
    if (d.type === 'paint') { PMS.emit(); return; }
    if (d.type === 'move') { if (d.moved) PMS.emit(); return; }
    if (d.type === 'resize') { trimGaps(d.s); const t = d.s.twin && PMS.byId(d.s.twin); if (t) trimGaps(t); PMS.emit(); return; }
    if (d.type === 'marquee') {
      const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
      if ((x1 - x0) * st.view.scale > 3) {
        const hit = P().screens.filter((s) => s.x < x1 && s.x + s.w > x0 && s.y < y1 && s.y + s.h > y0).map((s) => s.id);
        st.sel = d.add ? [...new Set(st.sel.concat(hit))] : hit;
      }
      PMS.emit('select'); request(); return;
    }
    if (d.type === 'draw') {
      const pnl = PMS.getPanel(P().settings.defaultPanel) || PMS.DEFAULT_PANELS[2];
      let x0 = Math.min(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), x1 = Math.max(d.x0, d.x1), y1 = Math.max(d.y0, d.y1);
      if (st.magnet) {
        const T = snapTargets(new Set()); const thr = 8 / st.view.scale;
        const sn = (v, l) => { const b = bestSnap([v], l, thr); return b ? b.t : Math.round(v); };
        x0 = sn(x0, T.xs); y0 = sn(y0, T.ys);
        x1 = x0 + Math.max(1, Math.round((x1 - x0) / pnl.pxW)) * pnl.pxW; y1 = y0 + Math.max(1, Math.round((y1 - y0) / pnl.pxH)) * pnl.pxH;
      }
      if ((x1 - x0) < 4 || (y1 - y0) < 4) { request(); return; }
      PMS.checkpoint();
      const s = PMS.makeScreen({ panelId: pnl.id, x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0), name: 'S' + String(P().screens.length + 1).padStart(2, '0') });
      P().screens.push(s); st.sel = [s.id]; st.tool = 'select'; setCursor(); PMS.emit(); PMS.emit('select');
    }
  }

  function duplicateForDrag() {
    const copies = drag.items.map((i) => { const c = PMS.makeScreen(PMS.clone(i.s)); c.id = PMS.uid(); c.twin = null; c.name = i.s.name + ' copy'; P().screens.push(c); return c; });
    drag.items = copies.map((c) => ({ s: c, x: c.x, y: c.y })); st.sel = copies.map((c) => c.id); PMS.emit('select');
  }
  function trimGaps(s) { const { cols, rows } = PMS.cells(s); s.gaps = s.gaps.filter((k) => { const [c, r] = k.split(',').map(Number); return c < cols && r < rows; }); }

  function paintAt(x, y) {
    const s = hitScreen(x, y); if (!s) return; const cell = cellAt(s, x, y); if (!cell) return;
    const key = cell.join(','); const id = s.id + ':' + key; if (drag.done.has(id)) return; drag.done.add(id);
    const has = s.gaps.includes(key);
    if (drag.val && !has) s.gaps.push(key); else if (!drag.val && has) s.gaps = s.gaps.filter((k) => k !== key);
    PMS.syncTwins([s]); request(); PMS.emit('live');
  }

  function wheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { zoomBy(Math.exp(-e.deltaY * 0.01), e.offsetX, e.offsetY); return; }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { st.view.ox -= (e.shiftKey ? e.deltaY : e.deltaX); request(); return; }
    zoomBy(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
  }
  function setCursor(h) {
    if (spaceDown || st.tool === 'pan') { cv.style.cursor = 'grab'; return; }
    if (h) { cv.style.cursor = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' }[h]; return; }
    cv.style.cursor = st.tool === 'paint' ? 'cell' : st.tool === 'draw' ? 'crosshair' : 'default';
  }

  /* ---------- drawing ---------- */
  function draw() {
    if (!ctx) return;
    const p = P(), v = st.view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#0d1015'; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.ox, dpr * v.oy);
    // canvas area
    ctx.fillStyle = p.skin.bg === 'transparent' ? '#191d25' : p.skin.bg; ctx.fillRect(0, 0, p.canvas.w, p.canvas.h);
    const clip = { x0: -v.ox / v.scale, y0: -v.oy / v.scale, x1: (W - v.ox) / v.scale, y1: (H - v.oy) / v.scale };
    const guideOn = st.guide && st.showGuide;
    if (guideOn) { ctx.globalAlpha = 1; ctx.drawImage(st.guide, 0, 0, p.canvas.w, p.canvas.h); }
    ctx.globalAlpha = guideOn ? 1 - st.guideOpacity : 1;
    PMS.R.drawAll(ctx, p, st.previewTest ? 'test' : 'map', { noBg: true, viewScale: v.scale, minCabPx: 5, shadowScale: v.scale, logoImg: PMS.logoImg, clip });
    ctx.globalAlpha = 1;
    // overlays in screen space
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [cx0, cy0] = toS(0, 0), [cx1, cy1] = toS(p.canvas.w, p.canvas.h);
    ctx.strokeStyle = '#3a4252'; ctx.lineWidth = 1; ctx.strokeRect(cx0 - 0.5, cy0 - 0.5, cx1 - cx0 + 1, cy1 - cy0 + 1);
    // symmetry axis
    const [ax] = toS(p.axis, 0);
    ctx.setLineDash([6, 5]); ctx.strokeStyle = p.liveSymmetry ? 'rgba(0,255,170,0.7)' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.moveTo(ax + 0.5, cy0 - 14); ctx.lineTo(ax + 0.5, cy1 + 14); ctx.stroke(); ctx.setLineDash([]);
    // paint mode: gap tint + cell grid
    if (st.tool === 'paint') {
      p.screens.forEach((s) => {
        if (!PMS.R.visible(s, clip)) return;
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; const { cols, rows } = PMS.cells(s);
        if (s.cabW * v.scale > 4) {
          ctx.beginPath();
          for (let c = 0; c <= cols; c++) { const [x, y0] = toS(s.x + Math.min(c * s.cabW, s.w), s.y), [, y1] = toS(0, s.y + s.h); ctx.moveTo(Math.round(x) + 0.5, y0); ctx.lineTo(Math.round(x) + 0.5, y1); }
          for (let r = 0; r <= rows; r++) { const [x0, y] = toS(s.x, s.y + Math.min(r * s.cabH, s.h)), [x1] = toS(s.x + s.w, 0); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(x1, Math.round(y) + 0.5); }
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,40,60,0.45)';
        PMS.gapRects(s).forEach(([x, y, w, h]) => { const [a, b] = toS(s.x + x, s.y + y); ctx.fillRect(a, b, w * v.scale, h * v.scale); });
      });
      if (hover) {
        const [x, y, w, h] = PMS.cellRect(hover.s, ...hover.c); const [a, b] = toS(hover.s.x + x, hover.s.y + y);
        ctx.strokeStyle = '#ffeb3b'; ctx.lineWidth = 2; ctx.strokeRect(a, b, w * v.scale, h * v.scale);
      }
    }
    // outlines + names when zoomed out
    p.screens.forEach((s) => {
      const [a, b] = toS(s.x, s.y); const w = s.w * v.scale, h = s.h * v.scale;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; ctx.strokeRect(a + 0.5, b + 0.5, w - 1, h - 1);
      if (w > 30 && h > 14) {
        ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
        const t = s.name + (s.twin ? ' ⇄' : ''); const tw = ctx.measureText(t).width;
        if (tw + 8 < w) { ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(a + 3, b + 3, tw + 6, 15); ctx.fillStyle = '#fff'; ctx.fillText(t, a + 6, b + 5); }
      }
    });
    // selection
    const sel = PMS.selected();
    sel.forEach((s) => {
      const [a, b] = toS(s.x, s.y); ctx.strokeStyle = '#3d9bff'; ctx.lineWidth = 2; ctx.strokeRect(a, b, s.w * v.scale, s.h * v.scale);
      const t = s.twin && PMS.byId(s.twin);
      if (t && !st.sel.includes(t.id)) { const [c, d] = toS(t.x, t.y); ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(0,255,170,0.8)'; ctx.strokeRect(c, d, t.w * v.scale, t.h * v.scale); ctx.setLineDash([]); }
    });
    if (sel.length === 1 && st.tool === 'select') {
      HANDLES.forEach((h) => { const [x, y] = handlePos(sel[0], h); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3d9bff'; ctx.lineWidth = 1.5; ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeRect(x - 4, y - 4, 8, 8); });
      const s = sel[0]; const [a, b] = toS(s.x, s.y + s.h);
      const t = `${s.w} × ${s.h}  @ ${s.x}, ${s.y}`; ctx.font = '600 11px Inter, system-ui'; const tw = ctx.measureText(t).width;
      ctx.fillStyle = '#3d9bff'; ctx.fillRect(a, b + 6, tw + 10, 17); ctx.fillStyle = '#fff'; ctx.textBaseline = 'top'; ctx.fillText(t, a + 5, b + 9);
    }
    // snap guides
    ctx.strokeStyle = '#ff2fd0'; ctx.lineWidth = 1;
    snapLines.forEach((l) => { ctx.beginPath(); if (l.x !== undefined) { const [x] = toS(l.x, 0); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); } else { const [, y] = toS(0, l.y); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); } ctx.stroke(); });
    // marquee / draw rect
    if (drag && (drag.type === 'marquee' || drag.type === 'draw')) {
      const [a, b] = toS(Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1));
      const w = Math.abs(drag.x1 - drag.x0) * v.scale, h = Math.abs(drag.y1 - drag.y0) * v.scale;
      ctx.fillStyle = drag.type === 'draw' ? 'rgba(0,255,170,0.15)' : 'rgba(61,155,255,0.12)'; ctx.fillRect(a, b, w, h);
      ctx.strokeStyle = drag.type === 'draw' ? '#00ffaa' : '#3d9bff'; ctx.strokeRect(a + 0.5, b + 0.5, w, h);
      if (drag.type === 'draw') { ctx.fillStyle = '#00ffaa'; ctx.font = '600 11px Inter'; ctx.fillText(`${Math.round(Math.abs(drag.x1 - drag.x0))} × ${Math.round(Math.abs(drag.y1 - drag.y0))}`, a + 4, b + h + 6); }
    }
  }

  return { init, draw: request, fit, zoomBy, cursor: () => cursorNative };
})();
