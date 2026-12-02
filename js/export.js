'use strict';
/* ============================================================
   Exports: streaming PNG (any size), ZIP package, AE .jsx,
   PDF sheets (print), project JSON.
   ============================================================ */
PMS.X = {};
PMS.X.download = (blob, name) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
PMS.X.safe = (s) => String(s || 'EVENT').replace(/[^\w\-]+/g, '_');

/* ---------- CRC32 ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
PMS.X.crc32 = (bytes, crc = 0) => { crc = crc ^ -1; for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8); return (crc ^ -1) >>> 0; };

/* ---------- Streaming PNG encoder: renders in strips, so 18k+ px canvases work everywhere ---------- */
PMS.X.renderPNG = async (p, mode, onProgress = () => {}) => {
  const W = p.canvas.w, H = p.canvas.h;
  const SH = Math.max(1, Math.min(H, Math.floor(6e6 / W)));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = SH;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const cs = new CompressionStream('deflate'); const writer = cs.writable.getWriter();
  const outP = new Response(cs.readable).arrayBuffer();
  const stride = W * 4;
  for (let y0 = 0; y0 < H; y0 += SH) {
    const h = Math.min(SH, H - y0);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, SH);
    ctx.setTransform(1, 0, 0, 1, 0, -y0);
    PMS.R.drawAll(ctx, p, mode, { logoImg: PMS.logoImg, clip: { x0: 0, y0, x1: W, y1: y0 + h } });
    const d = ctx.getImageData(0, 0, W, h).data;
    const buf = new Uint8Array(h * (stride + 1));
    for (let r = 0; r < h; r++) {
      const o = r * (stride + 1), s = r * stride; buf[o] = 1; // PNG "Sub" filter
      for (let i = 0; i < 4; i++) buf[o + 1 + i] = d[s + i];
      for (let i = 4; i < stride; i++) buf[o + 1 + i] = (d[s + i] - d[s + i - 4]) & 255;
    }
    await writer.write(buf); onProgress((y0 + h) / H);
  }
  await writer.close();
  const idat = new Uint8Array(await outP);
  const chunk = (type, data) => {
    const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, data.length);
    const td = new Uint8Array(4 + data.length); for (let i = 0; i < 4; i++) td[i] = type.charCodeAt(i); td.set(data, 4);
    const crc = new Uint8Array(4); new DataView(crc.buffer).setUint32(0, PMS.X.crc32(td));
    return [len, td, crc];
  };
  const ihdr = new Uint8Array(13); const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', ihdr), ...chunk('IDAT', idat), ...chunk('IEND', new Uint8Array(0))];
  return new Blob(parts, { type: 'image/png' });
};

/* ---------- ZIP (store, no compression — PNGs are already compressed) ---------- */
PMS.X.zip = async (files) => {
  const enc = new TextEncoder(); const parts = [], central = []; let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const data = f.data instanceof Uint8Array ? f.data : typeof f.data === 'string' ? enc.encode(f.data) : new Uint8Array(await f.data.arrayBuffer());
    const name = enc.encode(f.name); const crc = PMS.X.crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
};

/* ---------- After Effects ExtendScript ---------- */
PMS.X.jsx = (p, files = {}) => {
  const D = {
    event: p.event, rev: p.revision, canvas: [p.canvas.w, p.canvas.h], fps: +p.settings.fps || 25, dur: +p.settings.dur || 10,
    master: PMS.X.safe(p.event) + '_MASTER_' + p.canvas.w + 'x' + p.canvas.h,
    files: { map: files.map || '', test: files.test || '' }, includeTest: !!p.settings.includeTest, guideInScreens: !!p.settings.guideInScreens,
    screens: p.screens.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((s) => ({
      comp: PMS.compName(s), name: s.name, x: s.x, y: s.y, w: s.w, h: s.h, gaps: PMS.gapRects(s),
    })),
  };
  return `// ==========================================================
// PixelMap Studio -> After Effects builder
// Event: ${p.event}   Revision: ${p.revision}   Canvas: ${p.canvas.w} x ${p.canvas.h}
// Generated: ${new Date().toISOString()}
// HOW TO RUN: After Effects > File > Scripts > Run Script File...
// Keep the PNG files from the package in the same folder as this script.
// ==========================================================
(function () {
var D = ${JSON.stringify(D)};
if (!confirm("Build After Effects project for " + D.event + " (" + D.rev + ")?\\n\\n" + D.screens.length + " screen comps + MASTER " + D.canvas[0] + "x" + D.canvas[1] + "\\n\\nA NEW project will be created.")) return;
app.newProject();
var P = app.project;
app.beginUndoGroup("PixelMap Studio build");
P.bitsPerChannel = 8;
var BLACK = [0, 0, 0], RED = [1, 0.1, 0.2];
var fMaster = P.items.addFolder("00_MASTER"), fScreens = P.items.addFolder("01_SCREENS"), fContent = P.items.addFolder("02_CONTENT (work here)"),
    fGuides = P.items.addFolder("04_GUIDES");
var fTest = D.includeTest ? P.items.addFolder("03_TEST_PATTERNS") : null;
var here = new File($.fileName).parent;
function imp(name) {
  if (!name) return null;
  var f = new File(here.fsName + "/" + name);
  if (!f.exists) return null;
  try { var it = P.importFile(new ImportOptions(f)); it.parentFolder = fGuides; return it; } catch (e) { return null; }
}
function place(layer, x, y) {
  layer.property("Transform").property("Anchor Point").setValue([0, 0]);
  layer.property("Transform").property("Position").setValue([x, y]);
}
function solid(comp, col, name, g) {
  var s = comp.layers.addSolid(col, name, g[2], g[3], 1, comp.duration);
  place(s, g[0], g[1]); return s;
}
var mapItem = imp(D.files.map), testItem = D.includeTest ? imp(D.files.test) : null;
var master = P.items.addComp(D.master, D.canvas[0], D.canvas[1], 1, D.dur, D.fps);
master.parentFolder = fMaster; master.bgColor = BLACK;
var testMaster = null;
if (testItem) {
  testMaster = P.items.addComp("TEST_" + D.master, D.canvas[0], D.canvas[1], 1, D.dur, D.fps);
  testMaster.parentFolder = fTest; testMaster.bgColor = BLACK;
  var tl = testMaster.layers.add(testItem); place(tl, 0, 0);
}
var lines = [];
for (var i = 0; i < D.screens.length; i++) {
  var s = D.screens[i];
  // CONTENT comp: where the designer works
  var cc = P.items.addComp(s.comp + "_CONTENT", s.w, s.h, 1, D.dur, D.fps);
  cc.parentFolder = fContent; cc.bgColor = BLACK;
  if (mapItem && D.guideInScreens) { var mg = cc.layers.add(mapItem); place(mg, -s.x, -s.y); mg.guideLayer = true; mg.opacity.setValue(40); mg.locked = true; mg.name = "GUIDE pixel map (does not render)"; }
  for (var g = 0; g < s.gaps.length; g++) { var gg = solid(cc, RED, "GUIDE gap " + s.gaps[g][2] + "x" + s.gaps[g][3] + " (does not render)", s.gaps[g]); gg.guideLayer = true; gg.opacity.setValue(55); gg.locked = true; }
  // OUTPUT comp: content + black gaps locked on top
  var oc = P.items.addComp(s.comp, s.w, s.h, 1, D.dur, D.fps);
  oc.parentFolder = fScreens; oc.bgColor = BLACK;
  var cl = oc.layers.add(cc); place(cl, 0, 0); cl.name = "CONTENT (double-click to edit)";
  for (var g2 = 0; g2 < s.gaps.length; g2++) { var gs = solid(oc, BLACK, "GAP keep black " + s.gaps[g2][2] + "x" + s.gaps[g2][3], s.gaps[g2]); gs.locked = true; }
  var ml = master.layers.add(oc); place(ml, s.x, s.y); ml.locked = true;
  if (testItem) {
    var tc = P.items.addComp("TEST_" + s.comp, s.w, s.h, 1, D.dur, D.fps);
    tc.parentFolder = fTest; tc.bgColor = BLACK;
    var tli = tc.layers.add(testItem); place(tli, -s.x, -s.y); tli.locked = true;
  }
  lines.push(s.comp + "   @ " + s.x + ", " + s.y + (s.gaps.length ? "   gaps: " + s.gaps.length : ""));
}
if (mapItem) { var gl = master.layers.add(mapItem); place(gl, 0, 0); gl.guideLayer = true; gl.opacity.setValue(40); gl.moveToBeginning(); gl.locked = true; gl.name = "GUIDE pixel map (does not render)"; }
master.openInViewer();
app.endUndoGroup();
var miss = [];
if (D.files.map && !mapItem) miss.push(D.files.map);
if (D.includeTest && D.files.test && !testItem) miss.push(D.files.test);
alert("Done: " + D.screens.length + " screens + MASTER (" + D.canvas[0] + "x" + D.canvas[1] + ").\\n\\n" + lines.join("\\n") +
  (miss.length ? "\\n\\nNot found next to the script (skipped):\\n" + miss.join("\\n") : ""));
})();
`;
};

/* ---------- Package: everything in one zip ---------- */
PMS.X.package = async (onStatus = () => {}) => {
  const p = PMS.state.project; const base = PMS.X.safe(p.event) + '_' + PMS.X.safe(p.revision);
  const mapName = base + '_pixelmap.png', testName = base + '_testpattern.png';
  onStatus('Rendering pixel map PNG…', 0);
  const map = await PMS.X.renderPNG(p, 'map', (f) => onStatus('Rendering pixel map PNG…', f * 0.45));
  let test = null;
  if (p.settings.includeTest) { onStatus('Rendering test pattern PNG…', 0.45); test = await PMS.X.renderPNG(p, 'test', (f) => onStatus('Rendering test pattern PNG…', 0.45 + f * 0.45)); }
  onStatus('Writing After Effects script…', 0.92);
  const files = [
    { name: base + '/' + base + '_build_AE.jsx', data: PMS.X.jsx(p, { map: mapName, test: test ? testName : '' }) },
    { name: base + '/' + mapName, data: map },
    { name: base + '/' + base + '.pxmap.json', data: JSON.stringify(p, null, 1) },
    { name: base + '/README.txt', data: PMS.X.readme(p, base) },
  ];
  if (test) files.splice(2, 0, { name: base + '/' + testName, data: test });
  const zip = await PMS.X.zip(files);
  PMS.X.download(zip, base + '_AE_package.zip'); onStatus('Package downloaded', 1);
};
PMS.X.readme = (p, base) => `PixelMap Studio package — ${p.event} ${p.revision}
Canvas ${p.canvas.w} x ${p.canvas.h} px · ${p.screens.length} screens · ${p.settings.fps} fps · ${p.settings.dur} s

1. Unzip this folder anywhere (keep all files together).
2. After Effects > File > Scripts > Run Script File... > ${base}_build_AE.jsx
3. Work inside 02_CONTENT (work here). Black gaps are locked on top in 01_SCREENS, so they always stay black.
4. Render the MASTER (00_MASTER) or individual screen comps (01_SCREENS).
   Guide layers (pixel map, red gap guides) never render.

Screens:
${p.screens.map((s) => `  ${PMS.compName(s).padEnd(34)} ${String(s.w + ' x ' + s.h).padEnd(12)} @ ${s.x}, ${s.y}${s.gaps.length ? '   gaps: ' + PMS.gapRects(s).map((g) => g[2] + 'x' + g[3] + '@' + g[0] + ',' + g[1]).join(' ') : ''}`).join('\n')}
`;

/* ---------- PDF sheets (print view -> Save as PDF) ---------- */
PMS.X.printSheets = () => {
  const p = PMS.state.project, tb = p.titleBlock, T = PMS.totals();
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const screens = p.screens.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const N = screens.length + 1;
  const overview = PMS.R.renderScaled(p, 'map', 3000, 1300).toDataURL('image/png');
  const block = (n, title) => `
    <div class="tb">
      <div class="logo">${tb.logo ? `<img src="${tb.logo}">` : `<b>${esc(tb.company)}</b>`}</div>
      <div><label>Company</label>${esc(tb.company)}</div>
      <div class="wide"><label>Project / Event</label><b>${esc(p.event)}</b> — ${esc(title)}</div>
      <div><label>Client</label>${esc(tb.client)}</div>
      <div><label>Venue</label>${esc(tb.venue)}</div>
      <div><label>Revision</label>${esc(p.revision)}</div>
      <div><label>Date</label>${esc(tb.date)}</div>
      <div><label>Drawn by</label>${esc(tb.drawnBy)}</div>
      <div><label>Approved by</label>${esc(tb.approvedBy)}</div>
      <div><label>Sheet</label>${n} / ${N}</div>
    </div>`;
  const row = (s) => { const m = PMS.metres(s), { cols, rows } = PMS.cells(s);
    return `<tr><td><b>${esc(s.name)}</b></td><td>${s.w} × ${s.h}</td><td>${s.x}, ${s.y}</td><td>P${s.pitch} · ${s.cabW}×${s.cabH}px</td><td>${cols} × ${rows}${s.gaps.length ? ` (−${s.gaps.length})` : ''}</td><td>${PMS.round(m.w)} × ${PMS.round(m.h)} m</td><td>${s.gaps.length ? PMS.gapRects(s).map((g) => `${g[2]}×${g[3]} @ ${g[0]},${g[1]}`).join('<br>') : '—'}</td></tr>`; };
  let html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.event)} — Pixel map sheets ${esc(p.revision)}</title><style>
  @page { size: A3 landscape; margin: 9mm; }
  * { box-sizing: border-box; } body { font: 11px/1.35 Arial, sans-serif; color: #111; margin: 0; }
  .sheet { height: 277mm; display: flex; flex-direction: column; page-break-after: always; border: 1.2px solid #111; padding: 7mm; }
  h1 { font-size: 20px; margin: 0 0 2mm; } h2 { font-size: 15px; margin: 0 0 3mm; color: #444; font-weight: normal; }
  .art { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; background: #f2f2f2; border: 1px solid #ccc; position: relative; padding: 9mm; }
  .art img { max-width: 100%; max-height: 100%; image-rendering: auto; }
  .dimw { position: absolute; top: 2mm; left: 0; right: 0; text-align: center; font-weight: bold; } .dimh { position: absolute; right: 2mm; top: 50%; transform: rotate(90deg); transform-origin: right center; font-weight: bold; }
  table { border-collapse: collapse; width: 100%; margin-top: 3mm; } td, th { border: 1px solid #999; padding: 1.2mm 2mm; text-align: left; vertical-align: top; } th { background: #222; color: #fff; }
  .stats { display: flex; gap: 6mm; margin: 2mm 0; } .stats div { background: #eee; padding: 1.5mm 3mm; } .stats b { font-size: 13px; }
  .tb { display: grid; grid-template-columns: 38mm 1fr 2fr 1fr 1fr 18mm 22mm 1fr 1fr 16mm; border: 1.2px solid #111; margin-top: 4mm; }
  .tb > div { border-left: 1px solid #111; padding: 1.5mm 2mm; min-height: 13mm; } .tb > div:first-child { border-left: 0; }
  .tb label { display: block; font-size: 8px; text-transform: uppercase; color: #666; letter-spacing: .04em; }
  .tb .logo { display: flex; align-items: center; justify-content: center; } .tb .logo img { max-width: 100%; max-height: 11mm; }
  @media screen { body { background: #555; } .sheet { background: #fff; width: 400mm; margin: 10mm auto; } .bar { display: none; } }
  @media print { .bar { display: none; } }
  </style></head><body><div class="bar">Print → choose <b>Save as PDF</b>, paper A3 landscape. <button onclick="print()">Print / Save PDF</button></div>`;
  html += `<div class="sheet"><h1>${esc(p.event)} — LED Pixel Map</h1><h2>Canvas ${p.canvas.w} × ${p.canvas.h} px · Revision ${esc(p.revision)}</h2>
    <div class="stats"><div>Screens <b>${T.screens}</b></div><div>Active pixels <b>${T.px.toLocaleString()}</b></div><div>LED area <b>${PMS.round(T.m2, 1)} m²</b></div><div>Cabinets <b>${T.cab}</b></div>${T.kg ? `<div>Est. weight <b>${Math.round(T.kg)} kg</b></div>` : ''}${T.watt ? `<div>Est. max power <b>${PMS.round(T.watt / 1000, 1)} kW</b></div>` : ''}</div>
    <div class="art"><img src="${overview}"></div>
    <table><tr><th>Screen</th><th>Resolution (px)</th><th>Position X, Y</th><th>Panel</th><th>Cabinets</th><th>Size</th><th>Black gaps</th></tr>${screens.map(row).join('')}</table>
    ${tb.notes ? `<p><b>Notes:</b> ${esc(tb.notes)}</p>` : ''}${block(1, 'Overview')}</div>`;
  screens.forEach((s, i) => {
    const k = Math.min(2200 / s.w, 1100 / s.h, 1); const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(s.w * k)); cv.height = Math.max(1, Math.round(s.h * k));
    const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, -s.x * k, -s.y * k);
    PMS.R.drawScreenMap(c, s, p, { shadowScale: k, logoImg: PMS.logoImg });
    const m = PMS.metres(s), { cols, rows } = PMS.cells(s);
    html += `<div class="sheet"><h1>${esc(s.name)} — ${s.w} × ${s.h} px</h1><h2>${PMS.round(m.w)} × ${PMS.round(m.h)} m · ${cols} × ${rows} cabinets of ${s.cabW}×${s.cabH} px (${s.mmW}×${s.mmH} mm, P${s.pitch}) · Position in canvas X ${s.x}, Y ${s.y}${s.twin && PMS.byId(s.twin) ? ' · Mirror of ' + esc(PMS.byId(s.twin).name) : ''}</h2>
      <div class="art"><span class="dimw">${s.w} px · ${PMS.round(m.w)} m</span><span class="dimh">${s.h} px · ${PMS.round(m.h)} m</span><img src="${cv.toDataURL('image/png')}"></div>
      <table><tr><th>Comp name</th><th>Active cabinets</th><th>Black gaps</th><th>Data ports @ ${p.numbering.pxPerPort.toLocaleString()} px</th><th>Est. weight</th><th>Est. power</th></tr>
      <tr><td>${esc(PMS.compName(s))}</td><td>${cols * rows - s.gaps.length}</td><td>${s.gaps.length ? PMS.gapRects(s).map((g) => `${g[2]}×${g[3]} px @ ${g[0]}, ${g[1]}`).join('<br>') : 'none'}</td><td>${PMS.portCount(s)}</td><td>${s.kg ? Math.round((cols * rows - s.gaps.length) * s.kg) + ' kg' : '—'}</td><td>${s.watt ? PMS.round((cols * rows - s.gaps.length) * s.watt / 1000, 2) + ' kW' : '—'}</td></tr></table>
      ${block(i + 2, s.name)}</div>`;
  });
  html += '</body></html>';
  // in-app preview (no pop-up blockers): iframe + Print / Save PDF
  let ov = document.getElementById('sheetsOv'); if (ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'sheetsOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:90;background:#333;display:flex;flex-direction:column';
  ov.innerHTML = `<div style="display:flex;gap:8px;align-items:center;padding:8px 12px;background:#12161d;border-bottom:1px solid #2e3746">
    <b style="flex:1">PDF sheets — ${N} sheet${N > 1 ? 's' : ''} (A3 landscape). Click Print, then choose “Save as PDF”.</b>
    <button id="shPrint" class="primary">Print / Save PDF</button><button id="shHtml">Download HTML</button><button id="shClose">Close</button></div>
    <iframe id="shFrame" style="flex:1;border:0;background:#555"></iframe>`;
  document.body.appendChild(ov);
  const fr = ov.querySelector('#shFrame'); fr.srcdoc = html;
  ov.querySelector('#shPrint').onclick = () => fr.contentWindow.print();
  ov.querySelector('#shHtml').onclick = () => PMS.X.download(new Blob([html], { type: 'text/html' }), PMS.X.safe(p.event) + '_sheets.html');
  ov.querySelector('#shClose').onclick = () => ov.remove();
  return true;
};

PMS.X.saveJSON = () => {
  const p = PMS.state.project;
  PMS.X.download(new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' }), PMS.X.safe(p.event) + '_' + PMS.X.safe(p.revision) + '.pxmap.json');
};
