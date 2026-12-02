'use strict';
/* ============================================================
   Rendering: house-style pixel map + test patterns.
   Everything draws in native LED pixels; caller sets the transform.
   Used by the editor (scaled), PNG export (strips), PDF and 3D.
   ============================================================ */
PMS.R = {};
PMS.R.rgb = (hex) => { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
PMS.R.shade = (hex, amt) => {
  const [r, g, b] = PMS.R.rgb(hex);
  const f = (v) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};
PMS.R.roundRect = (ctx, x, y, w, h, r) => {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
};
PMS.R.visible = (s, clip) => !clip || !(s.x > clip.x1 || s.x + s.w < clip.x0 || s.y > clip.y1 || s.y + s.h < clip.y0);

/* ---------- Pixel map (house style) ---------- */
PMS.R.drawScreenMap = (ctx, s, p, o = {}) => {
  const sk = p.skin; const { cols, rows } = PMS.cells(s);
  // fill
  if (sk.fill === 'gradient') {
    const g = ctx.createLinearGradient(0, s.y, 0, s.y + s.h);
    g.addColorStop(0, PMS.R.shade(s.color, 0.12)); g.addColorStop(1, PMS.R.shade(s.color, -0.45));
    ctx.fillStyle = g;
  } else ctx.fillStyle = s.color;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  // cabinet grid
  if (sk.gridWidth > 0 && (!o.minCabPx || s.cabW * (o.viewScale || 1) >= o.minCabPx)) {
    ctx.save(); ctx.globalAlpha = sk.gridAlpha; ctx.fillStyle = sk.gridColor; const gw = sk.gridWidth;
    for (let c = 1; c < cols; c++) ctx.fillRect(s.x + c * s.cabW - gw / 2, s.y, gw, s.h);
    for (let r = 1; r < rows; r++) ctx.fillRect(s.x, s.y + r * s.cabH - gw / 2, s.w, gw);
    ctx.restore();
  }
  // border
  if (sk.border && sk.borderWidth > 0) {
    ctx.strokeStyle = sk.borderColor; ctx.lineWidth = sk.borderWidth;
    ctx.strokeRect(s.x + sk.borderWidth / 2, s.y + sk.borderWidth / 2, s.w - sk.borderWidth, s.h - sk.borderWidth);
  }
  // gaps (pillars / venue cut-outs) — always solid black
  ctx.fillStyle = '#000';
  PMS.gapRects(s).forEach(([x, y, w, h]) => ctx.fillRect(s.x + x, s.y + y, w, h));
  PMS.R.drawNumbering(ctx, s, p, o);
  PMS.R.drawLabel(ctx, s, p, o);
};

PMS.R.drawNumbering = (ctx, s, p, o) => {
  const n = p.numbering; if (n.mode === 'off') return;
  if (o.viewScale && s.cabW * o.viewScale < 18) return; // too small to read in editor
  const labels = PMS.cellLabels(s); const fs = Math.max(6, Math.min(s.cabW, s.cabH) * 0.2);
  ctx.save();
  if (n.showRoute && labels.length > 1) {
    ctx.strokeStyle = 'rgba(255,230,0,0.9)'; ctx.lineWidth = Math.max(1, Math.min(s.cabW, s.cabH) * 0.05); ctx.lineJoin = 'round';
    let port = -1; ctx.beginPath();
    labels.forEach(({ c, r, port: pt }) => {
      const [x, y, w, h] = PMS.cellRect(s, c, r); const cx = s.x + x + w / 2, cy = s.y + y + h / 2;
      if (pt !== port) { ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx, cy); port = pt; } else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    // start dots per port
    ctx.fillStyle = 'rgba(255,230,0,1)'; port = -1;
    labels.forEach(({ c, r, port: pt }) => {
      if (pt === port) return; port = pt;
      const [x, y, w, h] = PMS.cellRect(s, c, r);
      ctx.beginPath(); ctx.arc(s.x + x + w / 2, s.y + y + h / 2, Math.min(w, h) * 0.12, 0, Math.PI * 2); ctx.fill();
    });
  }
  ctx.font = `bold ${fs}px Arial`; ctx.textBaseline = 'top'; ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
  labels.forEach(({ c, r, t }) => { const [x, y] = PMS.cellRect(s, c, r); ctx.fillText(t, s.x + x + fs * 0.35, s.y + y + fs * 0.3); });
  ctx.restore();
};

PMS.R.labelLines = (s, p) => {
  const L = p.skin.label, m = PMS.metres(s), { cols, rows } = PMS.cells(s), lines = [];
  if (L.name) lines.push({ t: s.name, k: 0.55 });
  if (L.res) lines.push({ t: `${s.w} x ${s.h}`, k: 1, res: true });
  if (L.metres) lines.push({ t: `${PMS.round(m.w)} × ${PMS.round(m.h)} m`, k: 0.45 });
  const extra = [];
  if (L.pitch) extra.push(`P${s.pitch}`);
  if (L.cabinets) extra.push(`${cols}×${rows} cab`);
  if (extra.length) lines.push({ t: extra.join(' · '), k: 0.45 });
  return lines;
};

PMS.R.drawLabel = (ctx, s, p, o) => {
  const sk = p.skin; let lines = PMS.R.labelLines(s, p);
  const s0 = s; { const [ax, ay, aw, ah] = PMS.activeRect(s); s = Object.assign({}, s, { x: s.x + ax, y: s.y + ay, w: aw, h: ah }); }
  const logo = sk.logo && o.logoImg;
  if (!lines.length && !logo) return;
  const font = (px) => `bold ${px}px ${sk.font || 'Arial'}, Arial, sans-serif`;
  let F = Math.min(s.h * 0.17, s.w * 0.3) * sk.labelScale;
  ctx.save();
  const widthAt = (F) => Math.max(...lines.map((l) => { ctx.font = font(F * l.k); return ctx.measureText(l.t).width; }), 1);
  if (lines.length) {
    let wmax = widthAt(F);
    if (wmax > s.w * 0.84) F *= (s.w * 0.84) / wmax;
    // narrow screen: stack the resolution as W / x / H
    if (F < s.h * 0.06 && lines.some((l) => l.res)) {
      const i = lines.findIndex((l) => l.res);
      lines.splice(i, 1, { t: String(s0.w), k: 1 }, { t: 'x', k: 0.8 }, { t: String(s0.h), k: 1 });
      F = Math.min(s.h * 0.12, s.w * 0.3) * sk.labelScale; wmax = widthAt(F);
      if (wmax > s.w * 0.84) F *= (s.w * 0.84) / wmax;
    }
    const totalH = lines.reduce((a, l) => a + F * l.k * 1.12, 0);
    if (totalH > s.h * 0.8) F *= (s.h * 0.8) / totalH;
  }
  const lh = lines.map((l) => F * l.k * 1.12); const totalH = lh.reduce((a, b) => a + b, 0);
  const wmax = lines.length ? widthAt(F) : 0;
  const cx = s.x + s.w / 2; let cy = s.y + s.h / 2;
  // logo above the label
  if (logo) {
    const im = o.logoImg; const ar = im.width / im.height;
    let lw = s.w * sk.logoScale, lhgt = lw / ar;
    const maxH = s.h * (lines.length ? 0.28 : 0.6); if (lhgt > maxH) { lhgt = maxH; lw = lhgt * ar; }
    const ly = lines.length ? s.y + s.h * 0.08 : s.y + (s.h - lhgt) / 2;
    if (lines.length) cy = Math.max(cy, ly + lhgt + totalH / 2 + F * 0.4);
    ctx.drawImage(im, cx - lw / 2, ly, lw, lhgt);
  }
  if (!lines.length) { ctx.restore(); return; }
  const ss = o.shadowScale || 1;
  if (sk.labelBox) {
    const bw = wmax + F * 0.9, bh = totalH + F * 0.45;
    PMS.R.roundRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, F * 0.25);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = Math.max(1, F * 0.03); ctx.stroke();
  }
  ctx.fillStyle = sk.textColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (sk.textColor.toLowerCase() === '#ffffff') { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = F * 0.12 * ss; ctx.shadowOffsetY = F * 0.05 * ss; }
  let y = cy - totalH / 2;
  lines.forEach((l, i) => { ctx.font = font(F * l.k); ctx.fillText(l.t, cx, y + lh[i] / 2); y += lh[i]; });
  ctx.restore();
};

/* ---------- Test pattern ---------- */
PMS.R.drawScreenTest = (ctx, s, p, o = {}) => {
  const { cols, rows } = PMS.cells(s); const m = Math.min(s.w, s.h);
  const [ax, ay, aw, ah] = PMS.activeRect(s); const tcx = s.x + ax + aw / 2, tcy = s.y + ay + ah * 0.36;
  ctx.save();
  ctx.beginPath(); ctx.rect(s.x, s.y, s.w, s.h); ctx.clip();
  // checker per cabinet
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [x, y, w, h] = PMS.cellRect(s, c, r);
    ctx.fillStyle = (r + c) % 2 ? '#2a2a2a' : '#141414'; ctx.fillRect(s.x + x, s.y + y, w, h);
  }
  // cabinet grid 1px
  ctx.fillStyle = '#7a7a7a';
  for (let c = 1; c < cols; c++) ctx.fillRect(s.x + c * s.cabW, s.y, 1, s.h);
  for (let r = 1; r < rows; r++) ctx.fillRect(s.x, s.y + r * s.cabH, s.w, 1);
  // diagonals + centre cross
  ctx.lineWidth = Math.max(1, m / 600);
  ctx.strokeStyle = '#00e5ff'; ctx.beginPath();
  ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + s.w, s.y + s.h); ctx.moveTo(s.x + s.w, s.y); ctx.lineTo(s.x, s.y + s.h); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(s.x + Math.floor(s.w / 2), s.y, 1, s.h); ctx.fillRect(s.x, s.y + Math.floor(s.h / 2), s.w, 1);
  // circle 1:1
  ctx.strokeStyle = '#ffd400'; ctx.lineWidth = Math.max(2, m / 300);
  ctx.beginPath(); ctx.arc(s.x + s.w / 2, s.y + s.h / 2, m / 2 - ctx.lineWidth, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(s.x + s.w / 2, s.y + s.h / 2, m / 4, 0, Math.PI * 2); ctx.stroke();
  // orientation corner (top-left only = asymmetric)
  const t = m * 0.14; ctx.fillStyle = '#ff00c8';
  ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + t, s.y); ctx.lineTo(s.x, s.y + t); ctx.closePath(); ctx.fill();
  const fs = Math.max(8, m * 0.05); ctx.font = `bold ${fs}px Arial`; ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillText('TL', s.x + fs * 0.4, s.y + t * 0.55);
  ctx.textAlign = 'right'; ctx.fillText('TR', s.x + s.w - fs * 0.4, s.y + fs * 0.4);
  ctx.textBaseline = 'bottom'; ctx.fillText('BR', s.x + s.w - fs * 0.4, s.y + s.h - fs * 0.4);
  ctx.textAlign = 'left'; ctx.fillText('BL', s.x + fs * 0.4, s.y + s.h - fs * 0.4);
  // RGBW swatches
  const sw = Math.max(4, Math.min(aw, ah) * 0.09); const sx = tcx - sw * 2, sy = s.y + ay + ah * 0.74 - sw / 2;
  ['#ff0000', '#00ff00', '#0000ff', '#ffffff'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(sx + i * sw, sy, sw, sw); });
  // name / res / origin
  const F = Math.max(10, Math.min(ah * 0.1, aw * 0.12));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${F}px Arial`; ctx.fillText(s.name, tcx, tcy);
  ctx.font = `bold ${F * 0.6}px Arial`; ctx.fillText(`${s.w} x ${s.h}`, tcx, tcy + F * 0.85);
  ctx.font = `${F * 0.4}px Arial`; ctx.fillText(`X ${s.x}  Y ${s.y}`, tcx, tcy + F * 1.45);
  // 1px edge lines: outermost pixel red, 8px inset green
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(s.x, s.y, s.w, 1); ctx.fillRect(s.x, s.y + s.h - 1, s.w, 1); ctx.fillRect(s.x, s.y, 1, s.h); ctx.fillRect(s.x + s.w - 1, s.y, 1, s.h);
  ctx.fillStyle = '#00ff00'; const k = Math.min(8, Math.floor(m / 8));
  ctx.fillRect(s.x + k, s.y + k, s.w - 2 * k, 1); ctx.fillRect(s.x + k, s.y + s.h - 1 - k, s.w - 2 * k, 1);
  ctx.fillRect(s.x + k, s.y + k, 1, s.h - 2 * k); ctx.fillRect(s.x + s.w - 1 - k, s.y + k, 1, s.h - 2 * k);
  // gaps stay black
  ctx.fillStyle = '#000'; PMS.gapRects(s).forEach(([x, y, w, h]) => ctx.fillRect(s.x + x, s.y + y, w, h));
  ctx.restore();
  PMS.R.drawNumbering(ctx, s, p, o);
};

/* ---------- Whole canvas ---------- */
/** mode: 'map' | 'test'. clip = visible native rect for culling. */
PMS.R.drawAll = (ctx, p, mode, o = {}) => {
  const bg = mode === 'test' ? '#000000' : p.skin.bg;
  if (bg && bg !== 'transparent' && !o.noBg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, p.canvas.w, p.canvas.h); }
  p.screens.forEach((s) => {
    if (!PMS.R.visible(s, o.clip)) return;
    if (mode === 'test') PMS.R.drawScreenTest(ctx, s, p, o); else PMS.R.drawScreenMap(ctx, s, p, o);
  });
};

/** Render the whole canvas into a small canvas (for previews, PDF, 3D texture). */
PMS.R.renderScaled = (p, mode, maxW, maxH, o = {}) => {
  const k = Math.min(maxW / p.canvas.w, (maxH || 1e9) / p.canvas.h, 1);
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(p.canvas.w * k)); cv.height = Math.max(1, Math.round(p.canvas.h * k));
  const ctx = cv.getContext('2d'); ctx.setTransform(k, 0, 0, k, 0, 0);
  PMS.R.drawAll(ctx, p, mode, Object.assign({ shadowScale: k, logoImg: PMS.logoImg }, o));
  return cv;
};
