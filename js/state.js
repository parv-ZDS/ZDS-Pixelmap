'use strict';
/* ============================================================
   PixelMap Studio — data model, panel library, skins, undo, save
   All positions/sizes are native LED pixels, origin top-left.
   ============================================================ */
const PMS = (window.PMS = {});
PMS.uid = () => Math.random().toString(36).slice(2, 9);
PMS.listeners = [];
PMS.on = (fn) => PMS.listeners.push(fn);
PMS.emit = (what) => { PMS.listeners.forEach((f) => f(what || 'change')); PMS.autosave(); };

/* ---------- Panel library ---------- */
PMS.DEFAULT_PANELS = [
  { id: 'p26-500', name: 'P2.6 · 500×500', pitch: 2.6, mmW: 500, mmH: 500, pxW: 192, pxH: 192, kg: 7.5, watt: 160 },
  { id: 'p29-500', name: 'P2.9 · 500×500', pitch: 2.9, mmW: 500, mmH: 500, pxW: 168, pxH: 168, kg: 7.5, watt: 150 },
  { id: 'p39-500', name: 'P3.9 · 500×500', pitch: 3.9, mmW: 500, mmH: 500, pxW: 128, pxH: 128, kg: 7.5, watt: 150 },
  { id: 'p39-1000', name: 'P3.9 · 500×1000', pitch: 3.9, mmW: 500, mmH: 1000, pxW: 128, pxH: 256, kg: 13, watt: 300 },
  { id: 'p48-500', name: 'P4.8 · 500×500', pitch: 4.8, mmW: 500, mmH: 500, pxW: 104, pxH: 104, kg: 8, watt: 140 },
  { id: 'p59-500', name: 'P5.9 · 500×500', pitch: 5.9, mmW: 500, mmH: 500, pxW: 84, pxH: 84, kg: 8, watt: 140 },
  { id: 'p16-960', name: 'P16 · 960×960', pitch: 16, mmW: 960, mmH: 960, pxW: 60, pxH: 60, kg: 27.65, watt: 0 },
  { id: 'p16-1280', name: 'P16 · 960×1280', pitch: 16, mmW: 960, mmH: 1280, pxW: 60, pxH: 80, kg: 36.86, watt: 0 },
];
PMS.customPanels = () => { try { return JSON.parse(localStorage.getItem('pms_panels') || '[]'); } catch (e) { return []; } };
PMS.saveCustomPanels = (list) => localStorage.setItem('pms_panels', JSON.stringify(list));
PMS.panels = () => PMS.DEFAULT_PANELS.concat(PMS.customPanels());
PMS.getPanel = (id) => PMS.panels().find((p) => p.id === id) || null;
PMS.panelForCab = (px) => PMS.panels().find((p) => p.pxW === px && p.pxH === px) || null;

/* ---------- Skins (visual styles for the pixel-map PNG / editor) ---------- */
PMS.DEFAULT_SKINS = [
  { name: 'ZDS House', fill: 'gradient', gridColor: '#ffffff', gridAlpha: 0.85, gridWidth: 2, border: true, borderColor: '#ffffff', borderWidth: 3,
    label: { name: false, res: true, metres: false, pitch: false, cabinets: false }, labelBox: true, textColor: '#ffffff',
    font: 'Arial', labelScale: 1, bg: 'transparent', logo: true, logoScale: 0.3 },
  { name: 'Full Technical', fill: 'gradient', gridColor: '#ffffff', gridAlpha: 0.7, gridWidth: 2, border: true, borderColor: '#ffffff', borderWidth: 3,
    label: { name: true, res: true, metres: true, pitch: true, cabinets: true }, labelBox: true, textColor: '#ffffff',
    font: 'Arial', labelScale: 0.9, bg: '#000000', logo: true, logoScale: 0.25 },
  { name: 'Flat Colour', fill: 'solid', gridColor: '#000000', gridAlpha: 0.25, gridWidth: 2, border: false, borderColor: '#ffffff', borderWidth: 0,
    label: { name: false, res: true, metres: false, pitch: false, cabinets: false }, labelBox: false, textColor: '#000000',
    font: 'Arial', labelScale: 1, bg: '#ffffff', logo: false, logoScale: 0.3 },
];
PMS.userSkins = () => { try { return JSON.parse(localStorage.getItem('pms_skins') || '[]'); } catch (e) { return []; } };
PMS.saveUserSkins = (l) => localStorage.setItem('pms_skins', JSON.stringify(l));
PMS.skins = () => PMS.DEFAULT_SKINS.concat(PMS.userSkins());
PMS.clone = (o) => JSON.parse(JSON.stringify(o));

PMS.PALETTE = ['#e8490f', '#7b1fd1', '#1f4fd1', '#0a9a3a', '#d10f6a', '#0aa3a3', '#d1a10f', '#5b2bd1', '#c2185b', '#2e7d32', '#f57c00', '#3949ab'];

/* ---------- Project ---------- */
PMS.newProject = () => ({
  app: 'PixelMap Studio', version: 1,
  event: 'EVENT', revision: 'R1',
  canvas: { w: 3840, h: 2160 },
  axis: 1920, liveSymmetry: true,
  settings: { fps: 25, dur: 10, namePattern: '{event}_{name}_{w}x{h}', includeTest: true, guideInScreens: true, defaultPanel: 'p39-500' },
  titleBlock: { company: 'Zero Design Studio', client: '', venue: '', date: new Date().toISOString().slice(0, 10), drawnBy: '', approvedBy: '', notes: '', logo: null },
  skin: PMS.clone(PMS.DEFAULT_SKINS[0]),
  numbering: { mode: 'off', order: 'snakeRowBL', pxPerPort: 650000, showRoute: false },
  screens: [],
});

PMS.makeScreen = (o) => {
  const p = PMS.getPanel(o.panelId || PMS.state.project.settings.defaultPanel) || PMS.DEFAULT_PANELS[2];
  return Object.assign({
    id: PMS.uid(), name: 'Screen', x: 0, y: 0, w: p.pxW * 4, h: p.pxH * 3,
    color: PMS.PALETTE[PMS.state.project.screens.length % PMS.PALETTE.length],
    panelId: p.id, cabW: p.pxW, cabH: p.pxH, mmW: p.mmW, mmH: p.mmH, pitch: p.pitch, kg: p.kg, watt: p.watt,
    gaps: [], twin: null, d3: { dx: 0, dy: 0, dz: 0, yaw: 0, curve: 0 },
  }, o);
};

PMS.state = {
  project: null, sel: [], tool: 'select', magnet: true,
  view: { scale: 0.1, ox: 40, oy: 40 },
  guide: null, guideName: '', guideOpacity: 0.5, showGuide: true,
  propClipboard: null, undo: [], redo: [], mode2d: true,
};

/* ---------- Undo / redo ---------- */
PMS.checkpoint = () => {
  const st = PMS.state;
  st.undo.push(JSON.stringify(st.project));
  if (st.undo.length > 100) st.undo.shift();
  st.redo = [];
};
PMS.undo = () => {
  const st = PMS.state; if (!st.undo.length) return;
  st.redo.push(JSON.stringify(st.project)); st.project = JSON.parse(st.undo.pop());
  st.sel = st.sel.filter((id) => PMS.byId(id)); PMS.emit('load');
};
PMS.redo = () => {
  const st = PMS.state; if (!st.redo.length) return;
  st.undo.push(JSON.stringify(st.project)); st.project = JSON.parse(st.redo.pop());
  st.sel = st.sel.filter((id) => PMS.byId(id)); PMS.emit('load');
};

/* ---------- Persistence ---------- */
let saveTimer = null;
PMS.autosave = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem('pms_project', JSON.stringify(PMS.state.project)); } catch (e) { /* quota: logo too big */ } }, 400);
};
PMS.loadProject = (obj) => {
  const base = PMS.newProject();
  const p = Object.assign(base, obj);
  p.settings = Object.assign(PMS.newProject().settings, obj.settings || {});
  p.titleBlock = Object.assign(PMS.newProject().titleBlock, obj.titleBlock || {});
  p.numbering = Object.assign(PMS.newProject().numbering, obj.numbering || {});
  p.skin = Object.assign(PMS.clone(PMS.DEFAULT_SKINS[0]), obj.skin || {});
  p.skin.label = Object.assign(PMS.clone(PMS.DEFAULT_SKINS[0].label), (obj.skin || {}).label || {});
  PMS.state.project = p;
  p.screens = (p.screens || []).map((s) => PMS.makeScreen(s));
  PMS.state.sel = []; PMS.state.undo = []; PMS.state.redo = [];
};
PMS.byId = (id) => PMS.state.project.screens.find((s) => s.id === id);
PMS.selected = () => PMS.state.sel.map(PMS.byId).filter(Boolean);

/* ---------- Geometry helpers ---------- */
PMS.cells = (s) => ({ cols: Math.ceil(s.w / s.cabW), rows: Math.ceil(s.h / s.cabH) });
PMS.gapSet = (s) => new Set(s.gaps);
PMS.cellRect = (s, c, r) => {
  const x = c * s.cabW, y = r * s.cabH;
  return [x, y, Math.min(s.cabW, s.w - x), Math.min(s.cabH, s.h - y)];
};
/** Gap cells merged into rectangles, relative to the screen (px). */
PMS.gapRects = (s) => {
  const { cols, rows } = PMS.cells(s); const g = PMS.gapSet(s); const runs = [];
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (!g.has(c + ',' + r)) { c++; continue; }
      const c0 = c; while (c < cols && g.has(c + ',' + r)) c++;
      runs.push({ c0, c1: c, r0: r, r1: r + 1 });
    }
  }
  // merge vertically identical runs
  runs.sort((a, b) => a.c0 - b.c0 || a.c1 - b.c1 || a.r0 - b.r0);
  const out = [];
  for (const k of runs) {
    const last = out[out.length - 1];
    if (last && last.c0 === k.c0 && last.c1 === k.c1 && last.r1 === k.r0) last.r1 = k.r1; else out.push(Object.assign({}, k));
  }
  return out.map((k) => {
    const x = k.c0 * s.cabW, y = k.r0 * s.cabH;
    return [x, y, Math.min(k.c1 * s.cabW, s.w) - x, Math.min(k.r1 * s.cabH, s.h) - y];
  });
};
/** Largest rectangle of real LED (no gap cells), relative px — used to place labels. */
PMS.activeRect = (s) => {
  if (!s.gaps.length) return [0, 0, s.w, s.h];
  const { cols, rows } = PMS.cells(s); const g = PMS.gapSet(s); const hgt = new Array(cols).fill(0);
  let best = { a: 0, c0: 0, c1: cols, r0: 0, r1: rows };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) hgt[c] = g.has(c + ',' + r) ? 0 : hgt[c] + 1;
    const stack = [];
    for (let c = 0; c <= cols; c++) {
      const h = c < cols ? hgt[c] : 0; let start = c;
      while (stack.length && stack[stack.length - 1][1] >= h) {
        const [i, hh] = stack.pop(); const area = hh * (c - i);
        if (area > best.a) best = { a: area, c0: i, c1: c, r0: r - hh + 1, r1: r + 1 };
        start = i;
      }
      stack.push([start, h]);
    }
  }
  const x = best.c0 * s.cabW, y = best.r0 * s.cabH;
  return [x, y, Math.min(best.c1 * s.cabW, s.w) - x, Math.min(best.r1 * s.cabH, s.h) - y];
};
PMS.metres = (s) => ({ w: (s.w / s.cabW) * s.mmW / 1000, h: (s.h / s.cabH) * s.mmH / 1000 });
PMS.round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/* ---------- Symmetry ---------- */
PMS.applyMirror = (src, dst) => {
  const ax = PMS.state.project.axis;
  dst.x = Math.round(2 * ax - (src.x + src.w)); dst.y = src.y; dst.w = src.w; dst.h = src.h;
  ['panelId', 'cabW', 'cabH', 'mmW', 'mmH', 'pitch', 'kg', 'watt', 'color'].forEach((k) => (dst[k] = src[k]));
  const { cols } = PMS.cells(src);
  dst.gaps = src.gaps.map((k) => { const [c, r] = k.split(',').map(Number); return (cols - 1 - c) + ',' + r; });
  dst.d3 = Object.assign({}, src.d3, { dx: -src.d3.dx, yaw: -src.d3.yaw });
};
/** After editing `edited` screens, push changes to their twins (live symmetry). */
PMS.syncTwins = (edited) => {
  const p = PMS.state.project; if (!p.liveSymmetry) return;
  const ids = new Set(edited.map((s) => s.id));
  edited.forEach((s) => { const t = s.twin && PMS.byId(s.twin); if (t && !ids.has(t.id)) PMS.applyMirror(s, t); });
};
PMS.isCentred = (s) => Math.abs(s.x + s.w / 2 - PMS.state.project.axis) <= 1;
PMS.mirrorSelection = () => {
  const p = PMS.state.project; PMS.checkpoint();
  let src = PMS.selected();
  if (!src.length) src = p.screens.filter((s) => s.x + s.w / 2 < p.axis - 1 && !s.twin);
  const made = [];
  src.forEach((s) => {
    if (s.twin && PMS.byId(s.twin)) { PMS.applyMirror(s, PMS.byId(s.twin)); return; }
    if (PMS.isCentred(s)) return;
    const t = PMS.makeScreen({ name: PMS.mirrorName(s.name) });
    PMS.applyMirror(s, t); t.twin = s.id; s.twin = t.id; p.screens.push(t); made.push(t);
  });
  PMS.emit(); return made.length;
};
PMS.mirrorName = (n) => {
  if (/^[LR]\d/.test(n)) return n.replace(/^([LR])/, (m) => (m === 'L' ? 'R' : 'L'));
  if (/left/i.test(n)) return n.replace(/left/i, 'Right');
  if (/right/i.test(n)) return n.replace(/right/i, 'Left');
  return n + ' (mirror)';
};
PMS.linkTwins = () => {
  const p = PMS.state.project; let n = 0;
  p.screens.forEach((s) => (s.twin = null));
  p.screens.forEach((s) => {
    if (s.twin || PMS.isCentred(s)) return;
    const mx = Math.round(2 * p.axis - (s.x + s.w));
    const t = p.screens.find((o) => o !== s && !o.twin && o.x === mx && o.y === s.y && o.w === s.w && o.h === s.h);
    if (t) { s.twin = t.id; t.twin = s.id; n++; }
  });
  return n;
};
/** L01.. (outside→in), R01.. (outside→in, mirror pairs share number), C01.. (top→bottom) */
PMS.autoName = () => {
  const p = PMS.state.project, ax = p.axis;
  const L = p.screens.filter((s) => s.x + s.w / 2 < ax - 1).sort((a, b) => a.x - b.x || a.y - b.y);
  const R = p.screens.filter((s) => s.x + s.w / 2 > ax + 1).sort((a, b) => (b.x + b.w) - (a.x + a.w) || a.y - b.y);
  const C = p.screens.filter((s) => Math.abs(s.x + s.w / 2 - ax) <= 1).sort((a, b) => a.y - b.y);
  const pad = (i) => String(i + 1).padStart(2, '0');
  L.forEach((s, i) => (s.name = 'L' + pad(i)));
  R.forEach((s, i) => (s.name = 'R' + pad(i)));
  C.forEach((s, i) => (s.name = 'C' + pad(i)));
  // make mirror pairs share their number
  L.forEach((s) => { const t = s.twin && PMS.byId(s.twin); if (t && R.includes(t)) t.name = 'R' + s.name.slice(1); });
};
PMS.compName = (s) => {
  const p = PMS.state.project;
  return p.settings.namePattern.replace('{event}', p.event).replace('{name}', s.name).replace('{w}', s.w).replace('{h}', s.h)
    .replace('{rev}', p.revision).replace(/[\\/:*?"<>|]/g, '-');
};

/* ---------- Validation ---------- */
PMS.validate = () => {
  const p = PMS.state.project, out = [];
  const add = (level, msg, ids) => out.push({ level, msg, ids: ids || [] });
  const S = p.screens;
  if (p.canvas.w > 30000 || p.canvas.h > 30000) add('err', `Canvas ${p.canvas.w}×${p.canvas.h} is larger than After Effects' 30,000 px limit.`);
  const names = {};
  S.forEach((s) => {
    if (s.x < 0 || s.y < 0 || s.x + s.w > p.canvas.w || s.y + s.h > p.canvas.h) add('err', `${s.name} goes outside the canvas.`, [s.id]);
    if (s.w % s.cabW || s.h % s.cabH) add('warn', `${s.name}: ${s.w}×${s.h} is not a whole number of ${s.cabW}×${s.cabH} cabinets.`, [s.id]);
    if (s.w < 1 || s.h < 1) add('err', `${s.name} has no size.`, [s.id]);
    (names[s.name] = names[s.name] || []).push(s.id);
    if (s.twin) {
      const t = PMS.byId(s.twin);
      if (!t) add('warn', `${s.name}: its mirror twin was deleted.`, [s.id]);
      else if (s.x < t.x && (t.x !== Math.round(2 * p.axis - (s.x + s.w)) || t.y !== s.y || t.w !== s.w || t.h !== s.h)) add('warn', `${s.name} and ${t.name} are no longer mirror images.`, [s.id, t.id]);
    } else if (!PMS.isCentred(s)) add('info', `${s.name} has no mirror twin on the other side.`, [s.id]);
  });
  Object.entries(names).forEach(([n, ids]) => ids.length > 1 && add('err', `${ids.length} screens are named "${n}".`, ids));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const a = S[i], b = S[j];
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ix > 0 && iy > 0) add('err', `${a.name} and ${b.name} overlap by ${ix}×${iy} px.`, [a.id, b.id]);
  }
  if (!S.length) add('info', 'No screens yet. Import a pixel map or draw screens (R).');
  return out;
};

/* ---------- Spread screens apart (safety margin) ---------- */
PMS.spread = (n) => {
  const p = PMS.state.project; PMS.checkpoint();
  const rights = [...new Set(p.screens.map((s) => s.x + s.w))].sort((a, b) => a - b);
  const bottoms = [...new Set(p.screens.map((s) => s.y + s.h))].sort((a, b) => a - b);
  const pos = p.screens.map((s) => ({ s, dx: n * rights.filter((e) => e <= s.x).length, dy: n * bottoms.filter((e) => e <= s.y).length }));
  pos.forEach(({ s, dx, dy }) => { s.x += dx; s.y += dy; });
  p.canvas.w += n * (rights.length - 1); p.canvas.h += n * (bottoms.length - 1); p.axis = p.canvas.w / 2;
  PMS.emit();
};

/* ---------- Cabinet order / numbering ---------- */
PMS.cellOrder = (s, order) => {
  const { cols, rows } = PMS.cells(s); const g = PMS.gapSet(s); const out = [];
  const push = (c, r) => { if (!g.has(c + ',' + r)) out.push([c, r]); };
  const R = [...Array(rows).keys()], C = [...Array(cols).keys()];
  switch (order) {
    case 'row': R.forEach((r) => C.forEach((c) => push(c, r))); break;
    case 'col': C.forEach((c) => R.forEach((r) => push(c, r))); break;
    case 'rowBL': R.slice().reverse().forEach((r) => C.forEach((c) => push(c, r))); break;
    case 'snakeRow': R.forEach((r, i) => (i % 2 ? C.slice().reverse() : C).forEach((c) => push(c, r))); break;
    case 'snakeCol': C.forEach((c, i) => (i % 2 ? R.slice().reverse() : R).forEach((r) => push(c, r))); break;
    case 'snakeRowBL': default: R.slice().reverse().forEach((r, i) => (i % 2 ? C.slice().reverse() : C).forEach((c) => push(c, r))); break;
  }
  return out;
};
PMS.cellLabels = (s) => {
  const n = PMS.state.project.numbering; if (n.mode === 'off') return [];
  const order = PMS.cellOrder(s, n.order);
  const perPort = Math.max(1, Math.floor(n.pxPerPort / (s.cabW * s.cabH)));
  const pad = String(order.length).length < 2 ? 2 : String(order.length).length;
  return order.map(([c, r], i) => {
    let t;
    if (n.mode === 'seq') t = String(i + 1).padStart(pad, '0');
    else if (n.mode === 'matrix') t = PMS.rowLetter(r) + (c + 1);
    else t = 'P' + (Math.floor(i / perPort) + 1) + '-' + String((i % perPort) + 1).padStart(2, '0');
    return { c, r, t, port: Math.floor(i / perPort) };
  });
};
PMS.rowLetter = (r) => { let s = ''; r++; while (r > 0) { const m = (r - 1) % 26; s = String.fromCharCode(65 + m) + s; r = Math.floor((r - 1) / 26); } return s; };
PMS.portCount = (s) => {
  const n = PMS.state.project.numbering; const cells = PMS.cellOrder(s, n.order).length;
  return Math.ceil(cells / Math.max(1, Math.floor(n.pxPerPort / (s.cabW * s.cabH))));
};

/* ---------- Totals ---------- */
PMS.totals = () => {
  const S = PMS.state.project.screens; let px = 0, m2 = 0, cab = 0, kg = 0, watt = 0;
  S.forEach((s) => {
    const { cols, rows } = PMS.cells(s); const n = cols * rows - s.gaps.length; const m = PMS.metres(s);
    const gapFrac = s.gaps.length / (cols * rows || 1);
    px += s.w * s.h * (1 - gapFrac); m2 += m.w * m.h * (1 - gapFrac); cab += n; kg += n * (s.kg || 0); watt += n * (s.watt || 0);
  });
  return { screens: S.length, px: Math.round(px), m2, cab, kg, watt };
};
