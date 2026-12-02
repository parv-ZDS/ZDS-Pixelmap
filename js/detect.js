'use strict';
/* ============================================================
   Auto-detect screens + black gaps from a pixel-map image.
   1. find the cabinet grid pitch from the white grid lines
   2. classify every cabinet cell: empty / black gap / LED colour
   3. join neighbour cells unless the colour breaks across >=40% of their shared edge
   4. each group = one screen; black cells inside its box = gaps
   Reads the image in strips so huge maps (e.g. 18048x2048) work in every browser.
   ============================================================ */
PMS.detect = async function (img, opts = {}) {
  const W = img.width, H = img.height;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const read = (x, y, w, h) => {
    cv.width = w; cv.height = h; ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const progress = opts.onProgress || (() => {});
  const tick = () => new Promise((r) => setTimeout(r, 0));

  /* ---- 1. grid pitch ---- */
  const isWhite = (d, i) => d[i + 3] > 128 && d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200;
  function pitch(lines, len) {
    const hist = {}, offs = {};
    lines.forEach((d) => {
      let i = 0; const centres = [];
      while (i < len) {
        if (!isWhite(d, i * 4)) { i++; continue; }
        const s = i; while (i < len && isWhite(d, i * 4)) i++;
        if (i - s <= 6) centres.push((s + i - 1) / 2);
      }
      for (let k = 1; k < centres.length; k++) { const df = Math.round(centres[k] - centres[k - 1]); if (df >= 8) hist[df] = (hist[df] || 0) + 1; }
      lines._c = (lines._c || []).concat(centres);
    });
    const best = Object.entries(hist).sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] < 6) return null;
    const G = +best[0];
    (lines._c || []).forEach((c) => { const o = Math.round(c) % G; offs[o] = (offs[o] || 0) + 1; });
    let off = +(Object.entries(offs).sort((a, b) => b[1] - a[1])[0] || [0])[0];
    if (off > G / 2) off -= G; if (off < 0) off = 0;
    // how well do the found lines sit on an exact integer grid? (scaled copies drift)
    const cs = lines._c || []; let hit = 0;
    cs.forEach((c) => { const m = ((c - off) % G + G) % G; if (m <= 1.5 || m >= G - 1.5) hit++; });
    return { G, off, quality: cs.length ? hit / cs.length : 0, hits: hit };
  }
  const goodGrid = (g) => g && g.G >= 24 && g.quality >= 0.6 && g.hits >= 10;
  let gx = null, gy = null;
  if (opts.grid) { gx = { G: opts.grid, off: 0 }; gy = { G: opts.grid, off: 0 }; }
  else {
    const rows = [], cols = [];
    for (let k = 0; k < 14; k++) rows.push(read(0, Math.floor(H * (k + 0.5) / 14), W, 1));
    for (let k = 0; k < 14; k++) cols.push(read(Math.floor(W * (k + 0.5) / 14), 0, 1, H));
    gx = pitch(rows, W); gy = pitch(cols, H);
    if (!goodGrid(gx)) gx = null; if (!goodGrid(gy)) gy = null;
    if (!gx && gy) gx = { G: gy.G, off: 0 }; if (!gy && gx) gy = { G: gx.G, off: 0 };
  }
  // no exact cabinet grid (flat colours, or a scaled copy) -> trace colour blocks pixel by pixel
  if ((!gx && opts.mode !== 'grid') || opts.mode === 'pixels') return PMS.detectPixels(img, opts);
  const gridFound = !!gx;
  if (!gx) { gx = { G: 16, off: 0 }; gy = { G: 16, off: 0 }; }
  const Gx = gx.G, Gy = gy.G, ox = gx.off, oy = gy.off;
  const C = Math.floor((W - ox) / Gx), R = Math.floor((H - oy) / Gy);
  const O = Math.max(2, Math.min(5, Math.floor(Math.min(Gx, Gy) / 4)));

  /* ---- 2. classify cells + measure edges ---- */
  const typ = new Int8Array(R * C);            // 0 empty, 1 LED, 2 black
  const col = new Float32Array(R * C * 3);
  const vd = new Float32Array(R * C).fill(999); // diff across right edge of cell
  const hd = new Float32Array(R * C).fill(999); // diff across bottom edge of cell
  const kx = Math.max(3, Math.min(12, Math.floor(Gx / 6))), ky = Math.max(3, Math.min(12, Math.floor(Gy / 6)));
  const inset = Math.min(4, Math.floor(Math.min(Gx, Gy) / 5));
  const med = (a) => { if (!a.length) return 0; a.sort((x, y) => x - y); return a[a.length >> 1]; };
  const usable = (d, i) => d[i + 3] > 128 && !(d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) && Math.max(d[i], d[i + 1], d[i + 2]) > 40;

  for (let r = 0; r < R; r++) {
    const y0 = oy + r * Gy, hs = Math.min(Gy + O + 1, H - y0);
    const d = read(0, y0, W, hs);
    const px = (x, y) => (y * W + x) * 4;
    for (let c = 0; c < C; c++) {
      const x0 = ox + c * Gx;
      let n = 0, tr = 0, bl = 0, wh = 0; const cr = [], cg = [], cb = [];
      for (let j = 0; j < ky; j++) for (let i = 0; i < kx; i++) {
        const x = x0 + inset + Math.round(i * (Gx - 2 * inset - 1) / (kx - 1));
        const y = inset + Math.round(j * (Gy - 2 * inset - 1) / (ky - 1));
        if (y >= hs) continue;
        const q = px(x, y); n++;
        if (d[q + 3] <= 128) { tr++; continue; }
        const mx = Math.max(d[q], d[q + 1], d[q + 2]), mn = Math.min(d[q], d[q + 1], d[q + 2]);
        if (mx < 40) { bl++; continue; }
        if (mn > 200) { wh++; continue; }
        cr.push(d[q]); cg.push(d[q + 1]); cb.push(d[q + 2]);
      }
      const k = r * C + c, op = n - tr;
      if (tr / n > 0.5) typ[k] = 0;
      else if (bl / op > 0.6) typ[k] = 2;
      else if (cr.length / op < 0.15) typ[k] = 0; // white background
      else { typ[k] = 1; col[k * 3] = med(cr); col[k * 3 + 1] = med(cg); col[k * 3 + 2] = med(cb); }
    }
    // edges
    for (let c = 0; c < C; c++) {
      const x0 = ox + c * Gx;
      if (c + 1 < C) {
        const xe = x0 + Gx; const ds = []; let tot = 0;
        for (let y = 0; y < Math.min(Gy, hs); y += 2) {
          tot++;
          const a = px(xe - O, y), b = px(Math.min(W - 1, xe + O), y);
          if (usable(d, a) && usable(d, b)) ds.push(Math.max(Math.abs(d[a] - d[b]), Math.abs(d[a + 1] - d[b + 1]), Math.abs(d[a + 2] - d[b + 2])));
        }
        vd[r * C + c] = ds.length >= tot * 0.25 ? med(ds) : 999;
      }
      if (r + 1 < R && Gy + O < hs) {
        const ds = []; let tot = 0;
        for (let x = x0; x < x0 + Gx; x += 2) {
          tot++;
          const a = px(x, Gy - O), b = px(x, Gy + O);
          if (usable(d, a) && usable(d, b)) ds.push(Math.max(Math.abs(d[a] - d[b]), Math.abs(d[a + 1] - d[b + 1]), Math.abs(d[a + 2] - d[b + 2])));
        }
        hd[r * C + c] = ds.length >= tot * 0.25 ? med(ds) : 999;
      }
    }
    if (r % 2 === 0) { progress(r / R); await tick(); }
  }

  /* ---- 3. union with edge voting ---- */
  const TH = opts.threshold || 25;
  const par = new Int32Array(R * C).map((_, i) => i);
  const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const join = (a, b) => { par[f(a)] = f(b); };
  const cellDiff = (a, b) => Math.max(Math.abs(col[a * 3] - col[b * 3]), Math.abs(col[a * 3 + 1] - col[b * 3 + 1]), Math.abs(col[a * 3 + 2] - col[b * 3 + 2]));
  const decide = (run) => {
    const ds = run.map((e) => e.d).filter((v) => v !== 999);
    // edge unreadable (text over it, or a gradient fading to black): fall back to comparing whole-cell colours
    if (!ds.length) return run.filter((e) => cellDiff(e.a, e.b) < TH * 1.5).length / run.length >= 0.6;
    return ds.filter((v) => v >= TH).length / ds.length < 0.4;
  };
  for (let c = 0; c + 1 < C; c++) {
    let run = [];
    const flush = () => { if (run.length && decide(run)) run.forEach((e) => join(e.a, e.b)); run = []; };
    for (let r = 0; r < R; r++) {
      const a = r * C + c, b = a + 1;
      if (typ[a] === 1 && typ[b] === 1) run.push({ a, b, d: vd[a] }); else flush();
    }
    flush();
  }
  for (let r = 0; r + 1 < R; r++) {
    let run = [];
    const flush = () => { if (run.length && decide(run)) run.forEach((e) => join(e.a, e.b)); run = []; };
    for (let c = 0; c < C; c++) {
      const a = r * C + c, b = a + C;
      if (typ[a] === 1 && typ[b] === 1) run.push({ a, b, d: hd[a] }); else flush();
    }
    flush();
  }

  /* ---- 4. groups -> screens ---- */
  const groups = new Map();
  for (let k = 0; k < R * C; k++) if (typ[k] === 1) { const g = f(k); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(k); }
  const sc = opts.scale || 1;
  const hex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  const screens = [];
  for (const cells of groups.values()) {
    let r0 = 1e9, r1 = -1, c0 = 1e9, c1 = -1, sr = 0, sg = 0, sb = 0;
    cells.forEach((k) => {
      const r = Math.floor(k / C), c = k % C;
      r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
      sr += col[k * 3]; sg += col[k * 3 + 1]; sb += col[k * 3 + 2];
    });
    if (cells.length === 1) continue; // stray cell (label shadow, logo, text)
    const gaps = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (typ[r * C + c] === 2) gaps.push((c - c0) + ',' + (r - r0));
    const n = cells.length;
    screens.push({
      x: Math.round((ox + c0 * Gx) * sc), y: Math.round((oy + r0 * Gy) * sc),
      w: Math.round((c1 - c0 + 1) * Gx * sc), h: Math.round((r1 - r0 + 1) * Gy * sc),
      cabW: Math.round(Gx * sc), cabH: Math.round(Gy * sc), gaps,
      color: '#' + hex(sr / n) + hex(sg / n) + hex(sb / n),
    });
  }
  screens.sort((a, b) => a.x - b.x || a.y - b.y);
  progress(1);
  return { canvas: { w: Math.round(W * sc), h: Math.round(H * sc) }, grid: { x: Gx, y: Gy, ox, oy, found: gridFound }, mode: 'grid', screens };
};

/* ============================================================
   Fallback: trace colour blocks pixel by pixel (maps without an
   exact cabinet grid, flat-colour maps, scaled copies).
   ============================================================ */
PMS.detectPixels = async function (img, opts = {}) {
  const W0 = img.width, H0 = img.height;
  const k = Math.min(1, Math.sqrt(16e6 / (W0 * H0)));
  const W = Math.max(1, Math.round(W0 * k)), H = Math.max(1, Math.round(H0 * k)), N = W * H;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const progress = opts.onProgress || (() => {}); const tick = () => new Promise((r) => setTimeout(r, 0));
  // classes: 0 background/transparent, 1 colour, 2 black, 3 white
  const cls = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const q = i * 4; if (d[q + 3] < 128) continue;
    const mx = Math.max(d[q], d[q + 1], d[q + 2]), mn = Math.min(d[q], d[q + 1], d[q + 2]);
    cls[i] = mx < 45 ? 2 : mn > 205 ? 3 : 1;
  }
  progress(0.15); await tick();
  const par = new Int32Array(N); for (let i = 0; i < N; i++) par[i] = i;
  const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const T = opts.threshold || 30;
  const diff = (a, b) => { const p = a * 4, q = b * 4; return Math.max(Math.abs(d[p] - d[q]), Math.abs(d[p + 1] - d[q + 1]), Math.abs(d[p + 2] - d[q + 2])); };
  const L = 5; // bridge across grid lines / text strokes up to 4 px
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const a = row + x; if (cls[a] !== 1) continue;
      // right
      if (x + 1 < W) {
        const b = a + 1;
        if (cls[b] === 1 && diff(a, b) < T) par[f(a)] = f(b);
        else for (let j = 2; j <= L && x + j < W; j++) { const c = a + j; if (cls[c] === 1 && diff(a, c) < T) { par[f(a)] = f(c); break; } }
      }
      // down
      if (y + 1 < H) {
        const b = a + W;
        if (cls[b] === 1 && diff(a, b) < T) par[f(a)] = f(b);
        else for (let j = 2; j <= L && y + j < H; j++) { const c = a + j * W; if (cls[c] === 1 && diff(a, c) < T) { par[f(a)] = f(c); break; } }
      }
    }
    if (y % 64 === 0) { progress(0.15 + 0.6 * y / H); await tick(); }
  }
  // components
  const comps = new Map();
  for (let i = 0; i < N; i++) {
    if (cls[i] !== 1) continue;
    const r = f(i); let c = comps.get(r);
    const x = i % W, y = (i / W) | 0;
    if (!c) { c = { n: 0, x0: x, x1: x, y0: y, y1: y, r: 0, g: 0, b: 0 }; comps.set(r, c); }
    c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
    c.r += d[i * 4]; c.g += d[i * 4 + 1]; c.b += d[i * 4 + 2];
  }
  const minN = Math.max(30, N * 0.0004);
  let list = [...comps.values()].filter((c) => c.n >= minN && c.x1 - c.x0 >= 3 && c.y1 - c.y0 >= 3);
  // absorb blocks that sit inside a bigger block (label boxes, logos)
  list.sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
  const keep = [];
  list.forEach((c) => { if (!keep.some((B) => c.x0 >= B.x0 - 2 && c.x1 <= B.x1 + 2 && c.y0 >= B.y0 - 2 && c.y1 <= B.y1 + 2)) keep.push(c); });
  progress(0.85); await tick();
  // snap nearly-equal edges together (anti-aliasing leaves 1-3 px slivers)
  const snapAxis = (vals) => {
    const s = [...new Set(vals)].sort((a, b) => a - b), map = new Map(); let grp = [];
    const flush = () => { if (!grp.length) return; const m = grp[grp.length >> 1]; grp.forEach((v) => map.set(v, m)); grp = []; };
    s.forEach((v) => { if (grp.length && v - grp[grp.length - 1] > 3) flush(); grp.push(v); }); flush();
    return map;
  };
  const xs = snapAxis(keep.flatMap((c) => [c.x0, c.x1 + 1])), ys = snapAxis(keep.flatMap((c) => [c.y0, c.y1 + 1]));
  keep.forEach((c) => { c.X0 = xs.get(c.x0); c.X1 = xs.get(c.x1 + 1); c.Y0 = ys.get(c.y0); c.Y1 = ys.get(c.y1 + 1); });
  // solid black rectangles inside a block = gaps
  const bl = new Int32Array(N).fill(-1); const blacks = [];
  for (let i = 0; i < N; i++) {
    if (cls[i] !== 2 || bl[i] >= 0) continue;
    const id = blacks.length; const b = { n: 0, x0: 1e9, x1: -1, y0: 1e9, y1: -1 }; blacks.push(b);
    const stack = [i]; bl[i] = id;
    while (stack.length) {
      const p = stack.pop(); const x = p % W, y = (p / W) | 0; b.n++;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      if (x > 0 && cls[p - 1] === 2 && bl[p - 1] < 0) { bl[p - 1] = id; stack.push(p - 1); }
      if (x + 1 < W && cls[p + 1] === 2 && bl[p + 1] < 0) { bl[p + 1] = id; stack.push(p + 1); }
      if (y > 0 && cls[p - W] === 2 && bl[p - W] < 0) { bl[p - W] = id; stack.push(p - W); }
      if (y + 1 < H && cls[p + W] === 2 && bl[p + W] < 0) { bl[p + W] = id; stack.push(p + W); }
    }
  }
  const solid = blacks.filter((b) => b.n >= Math.max(40, N * 0.0002) && b.n / ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1)) >= 0.85);
  const sc = (opts.scale || 1) / k;
  const panel = PMS.getPanel(PMS.state.project.settings.defaultPanel) || PMS.DEFAULT_PANELS[2];
  const cab = opts.grid ? Math.round(opts.grid * (opts.scale || 1)) : panel.pxW;
  const hex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  const screens = keep.map((c) => {
    const s = { x: Math.round(c.X0 * sc), y: Math.round(c.Y0 * sc), w: Math.round((c.X1 - c.X0) * sc), h: Math.round((c.Y1 - c.Y0) * sc), cabW: cab, cabH: opts.grid ? cab : panel.pxH,
      color: '#' + hex(c.r / c.n) + hex(c.g / c.n) + hex(c.b / c.n), gaps: [] };
    const rects = solid.filter((b) => b.x0 >= c.x0 - 2 && b.x1 <= c.x1 + 2 && b.y0 >= c.y0 - 2 && b.y1 <= c.y1 + 2)
      .map((b) => [b.x0 * sc - s.x, b.y0 * sc - s.y, (b.x1 + 1 - b.x0) * sc, (b.y1 + 1 - b.y0) * sc]);
    if (rects.length) {
      const cols = Math.ceil(s.w / s.cabW), rows = Math.ceil(s.h / s.cabH);
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const cx0 = q * s.cabW, cy0 = r * s.cabH, cx1 = Math.min(s.w, cx0 + s.cabW), cy1 = Math.min(s.h, cy0 + s.cabH); let cov = 0;
        rects.forEach(([x, y, w, h]) => { cov += Math.max(0, Math.min(cx1, x + w) - Math.max(cx0, x)) * Math.max(0, Math.min(cy1, y + h) - Math.max(cy0, y)); });
        if (cov > 0.5 * (cx1 - cx0) * (cy1 - cy0)) s.gaps.push(q + ',' + r);
      }
    }
    return s;
  }).sort((a, b) => a.x - b.x || a.y - b.y);
  progress(1);
  return { canvas: { w: Math.round(W0 * (opts.scale || 1)), h: Math.round(H0 * (opts.scale || 1)) }, grid: { x: cab, y: screens[0] ? screens[0].cabH : cab, found: false }, mode: 'pixels', screens };
};

/** Load an image file/blob into something drawImage accepts (ImageBitmap if possible). */
PMS.loadImage = async (blob) => {
  if (window.createImageBitmap) { try { return await createImageBitmap(blob); } catch (e) { /* fall through */ } }
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(blob); });
};
