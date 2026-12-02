'use strict';
/* ============================================================
   UI: top bar, side panels, dialogs, import flow, shortcuts,
   share, viewer mode.
   ============================================================ */
(function () {
  const st = PMS.state;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const P = () => st.project;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let leftTab = 'screens';

  /* ---------- small helpers ---------- */
  let toastT;
  const toast = (t, ms = 2600) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); };
  PMS.toast = toast;
  const busy = (on, text, f) => { $('#busy').classList.toggle('on', on); if (text) $('#busyT').textContent = text; $('#busyP').style.width = Math.round((f || 0) * 100) + '%'; };
  function dialog(title, body, buttons = [{ label: 'Close' }]) {
    const d = $('#dlg'); $('#dlgT').textContent = title; $('#dlgB').innerHTML = body; const ft = $('#dlgF'); ft.innerHTML = '';
    buttons.forEach((b) => {
      const el = document.createElement('button'); el.textContent = b.label; if (b.primary) el.className = 'primary';
      el.onclick = async () => { const keep = b.onClick ? await b.onClick() : false; if (!keep) d.close(); };
      ft.appendChild(el);
    });
    $('#dlgX').onclick = () => d.close();
    d.showModal(); return $('#dlgB');
  }
  const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const setPath = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; };
  const num = (v, d = 0) => { const n = parseFloat(v); return isFinite(n) ? n : d; };

  /** Bind inputs with data-bind="path.in.project" */
  function bindPaths(root) {
    $$('[data-bind]', root).forEach((el) => {
      const path = el.dataset.bind; const v = getPath(P(), path);
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
      el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
        let val = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? num(el.value) : el.value;
        if (el.type !== 'range') PMS.checkpoint();
        setPath(P(), path, val);
        if (path === 'canvas.w' && el.dataset.axis !== 'keep') P().axis = P().canvas.w / 2;
        PMS.emit(el.type === 'range' ? 'live' : 'change');
      });
    });
  }

  /* ---------- logo ---------- */
  function loadLogo() {
    const src = P().titleBlock.logo; PMS.logoImg = null;
    if (!src) return;
    const im = new Image(); im.onload = () => { PMS.logoImg = im; PMS.Editor.draw(); }; im.src = src;
  }

  /* ---------- top bar ---------- */
  function refreshTop() {
    $('#evName').value = P().event; $('#evRev').value = P().revision;
    $$('#tools button').forEach((b) => b.classList.toggle('on', b.dataset.tool === st.tool));
    $('#bMagnet').classList.toggle('on', st.magnet);
    $('#bSym').classList.toggle('on', P().liveSymmetry);
    $('#bUndo').disabled = !st.undo.length; $('#bRedo').disabled = !st.redo.length;
    $('#bGuide').classList.toggle('on', !!(st.guide && st.showGuide)); $('#bGuide').disabled = !st.guide;
    $('#bTestPrev').classList.toggle('on', !!st.previewTest);
    $('#empty').style.display = P().screens.length ? 'none' : 'flex';
  }
  function setTool(t) { st.tool = t; refreshTop(); PMS.Editor.draw(); const c = $('#stage'); c.style.cursor = t === 'paint' ? 'cell' : t === 'draw' ? 'crosshair' : t === 'pan' ? 'grab' : 'default'; }

  /* ---------- LEFT: screens ---------- */
  function screensTab() {
    const S = P().screens.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return `<div class="btns"><button id="lAdd">+ Add screen</button><button id="lDel" class="danger">Delete</button></div>
    <div class="list">${S.map((s) => `<div class="it ${st.sel.includes(s.id) ? 'sel' : ''}" data-id="${s.id}">
      <span class="sw" style="background:${s.color}"></span><span class="nm">${esc(s.name)}</span>
      ${s.gaps.length ? `<span class="badge" title="black gap cabinets">${s.gaps.length} gap</span>` : ''}${s.twin ? '<span class="badge tw" title="mirror twin linked">⇄</span>' : ''}
      <span class="meta">${s.w}×${s.h}</span></div>`).join('') || '<p class="muted">No screens yet.</p>'}</div>
    <p class="small muted">Click to select · Shift/⌘-click for several · double-click a screen on the canvas to rename.</p>`;
  }
  function bindScreensTab(root) {
    $$('.it', root).forEach((el) => el.addEventListener('click', (e) => {
      const id = el.dataset.id;
      if (e.shiftKey || e.metaKey || e.ctrlKey) st.sel = st.sel.includes(id) ? st.sel.filter((i) => i !== id) : st.sel.concat(id); else st.sel = [id];
      PMS.emit('select');
    }));
    $('#lAdd', root).onclick = addScreen; $('#lDel', root).onclick = deleteSel;
  }

  /* ---------- LEFT: checks ---------- */
  function checksTab() {
    const v = PMS.validate(); const T = PMS.totals();
    const n = { err: v.filter((x) => x.level === 'err').length, warn: v.filter((x) => x.level === 'warn').length };
    return `<div class="card"><b>${n.err ? `⛔ ${n.err} error${n.err > 1 ? 's' : ''}` : '✅ No errors'}</b>${n.warn ? ` · ⚠ ${n.warn} warning${n.warn > 1 ? 's' : ''}` : ''}
      <div class="small muted" style="margin-top:4px">${T.screens} screens · ${T.px.toLocaleString()} active px · ${PMS.round(T.m2, 1)} m² · ${T.cab} cabinets${T.kg ? ` · ~${Math.round(T.kg)} kg` : ''}${T.watt ? ` · ~${PMS.round(T.watt / 1000, 1)} kW` : ''}</div></div>
      ${v.map((x, i) => `<div class="chk-item ${x.level}" data-i="${i}"><span class="dot"></span><span>${esc(x.msg)}</span></div>`).join('')}`;
  }
  function bindChecksTab(root) {
    const v = PMS.validate();
    $$('.chk-item', root).forEach((el) => el.addEventListener('click', () => { const ids = v[+el.dataset.i].ids; if (ids.length) { st.sel = ids.slice(); PMS.emit('select'); } }));
  }

  /* ---------- LEFT: style ---------- */
  function styleTab() {
    const sk = P().skin, n = P().numbering;
    const skins = PMS.skins();
    return `<h3>Skin (saved style)</h3>
    <div class="row"><select id="skSel">${skins.map((s, i) => `<option value="${i}" ${s.name === sk.name ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select><button id="skApply">Apply</button></div>
    <div class="btns"><button id="skSave">Save current as skin…</button><button id="skDel" class="danger">Delete skin</button></div>
    <h3>Fill & grid</h3>
    <div class="row"><label>Fill</label><select data-bind="skin.fill"><option value="gradient">Gradient</option><option value="solid">Solid colour</option></select></div>
    <div class="row"><label>Grid lines</label><input type="color" data-bind="skin.gridColor"><input type="number" min="0" max="20" data-bind="skin.gridWidth" title="width px" style="width:60px"><input type="range" min="0" max="1" step="0.05" data-bind="skin.gridAlpha" title="opacity"></div>
    <div class="row"><label>Border</label><input type="checkbox" data-bind="skin.border"><input type="color" data-bind="skin.borderColor"><input type="number" min="0" max="40" data-bind="skin.borderWidth" style="width:60px"></div>
    <div class="row"><label>Background</label><select data-bind="skin.bg"><option value="transparent">Transparent</option><option value="#000000">Black</option><option value="#ffffff">White</option></select></div>
    <h3>Labels</h3>
    <label class="chk"><input type="checkbox" data-bind="skin.label.res"> Resolution (W x H)</label>
    <label class="chk"><input type="checkbox" data-bind="skin.label.name"> Screen name</label>
    <label class="chk"><input type="checkbox" data-bind="skin.label.metres"> Size in metres</label>
    <label class="chk"><input type="checkbox" data-bind="skin.label.pitch"> Pixel pitch</label>
    <label class="chk"><input type="checkbox" data-bind="skin.label.cabinets"> Cabinet count</label>
    <label class="chk"><input type="checkbox" data-bind="skin.labelBox"> Glass label box</label>
    <div class="row"><label>Text</label><input type="color" data-bind="skin.textColor"><select data-bind="skin.font"><option>Arial</option><option>Arial Black</option><option>Helvetica</option><option>Inter</option><option>Impact</option><option>Verdana</option></select></div>
    <div class="row"><label>Label size</label><input type="range" min="0.3" max="2" step="0.05" data-bind="skin.labelScale"></div>
    <h3>Logo on screens</h3>
    <label class="chk"><input type="checkbox" data-bind="skin.logo"> Show logo (upload it in Project → Title block)</label>
    <div class="row"><label>Logo size</label><input type="range" min="0.05" max="0.9" step="0.01" data-bind="skin.logoScale"></div>
    <h3>Cabinet numbering</h3>
    <div class="row"><label>Numbers</label><select data-bind="numbering.mode"><option value="off">Off</option><option value="seq">01, 02, 03…</option><option value="matrix">Matrix A1, A2…</option><option value="port">Port P1-01…</option></select></div>
    <div class="row"><label>Order</label><select data-bind="numbering.order">
      <option value="snakeRowBL">Snake rows from bottom-left</option><option value="snakeRow">Snake rows from top-left</option><option value="snakeCol">Snake columns from top-left</option>
      <option value="row">Rows top-left →</option><option value="rowBL">Rows bottom-left →</option><option value="col">Columns top-left ↓</option></select></div>
    <div class="row"><label>Px per port</label><input type="number" step="1000" data-bind="numbering.pxPerPort"></div>
    <label class="chk"><input type="checkbox" data-bind="numbering.showRoute"> Draw data cable route (snake)</label>
    <p class="small muted">Gaps are skipped in numbering. These styles apply to the editor, pixel-map PNG and PDF.</p>`;
  }
  function bindStyleTab(root) {
    bindPaths(root);
    $('#skApply', root).onclick = () => { PMS.checkpoint(); P().skin = PMS.clone(PMS.skins()[+$('#skSel', root).value]); PMS.emit(); toast('Skin applied'); };
    $('#skSave', root).onclick = () => {
      const name = prompt('Name for this skin:', P().skin.name + ' copy'); if (!name) return;
      const l = PMS.userSkins().filter((s) => s.name !== name); const sk = PMS.clone(P().skin); sk.name = name; l.push(sk); PMS.saveUserSkins(l);
      P().skin.name = name; PMS.emit(); toast('Skin saved');
    };
    $('#skDel', root).onclick = () => {
      const s = PMS.skins()[+$('#skSel', root).value];
      if (PMS.DEFAULT_SKINS.some((d) => d.name === s.name)) { toast('Built-in skins cannot be deleted'); return; }
      PMS.saveUserSkins(PMS.userSkins().filter((x) => x.name !== s.name)); PMS.emit(); toast('Skin deleted');
    };
  }

  /* ---------- LEFT: project ---------- */
  function projectTab() {
    const p = P(), tb = p.titleBlock;
    const custom = PMS.customPanels();
    return `<h3>Canvas</h3>
    <div class="grid2"><div class="fld"><span>Width px</span><input type="number" data-bind="canvas.w"></div><div class="fld"><span>Height px</span><input type="number" data-bind="canvas.h"></div></div>
    <div class="row"><label>Mirror axis X</label><input type="number" data-bind="axis"><button id="pAxis">Centre</button></div>
    <div class="btns"><button id="pFitCanvas">Fit canvas to screens</button></div>
    <h3>After Effects</h3>
    <div class="grid2"><div class="fld"><span>Frame rate</span><select data-bind="settings.fps"><option>23.976</option><option>24</option><option>25</option><option>29.97</option><option>30</option><option>50</option><option>59.94</option><option>60</option></select></div>
    <div class="fld"><span>Duration (s)</span><input type="number" min="1" data-bind="settings.dur"></div></div>
    <div class="fld" style="margin-bottom:6px"><span>Comp name pattern</span><input data-bind="settings.namePattern" title="{event} {name} {w} {h} {rev}"></div>
    <p class="small muted" style="margin-top:-2px">Tokens: {event} {name} {w} {h} {rev}</p>
    <label class="chk"><input type="checkbox" data-bind="settings.includeTest"> Include test-pattern comps</label>
    <label class="chk"><input type="checkbox" data-bind="settings.guideInScreens"> Pixel-map guide inside each content comp</label>
    <h3>Imported map (guide)</h3>
    ${st.guide ? `<p class="small">${esc(st.guideName)} — ${st.guide.width}×${st.guide.height}</p>
      <label class="chk"><input type="checkbox" id="pGuideShow" ${st.showGuide ? 'checked' : ''}> Show underneath (G)</label>
      <div class="row"><label>Screens opacity</label><input type="range" id="pGuideOp" min="0" max="1" step="0.05" value="${st.guideOpacity}"></div>
      <div class="btns"><button id="pGuideDel" class="danger">Remove guide</button></div>` : '<p class="small muted">Import a pixel map to compare against it.</p>'}
    <h3>Safety margin</h3>
    <div class="row"><input type="number" id="pSpreadN" value="16" style="width:70px"><button id="pSpread">Spread screens apart by N px</button></div>
    <p class="small muted">Adds N px between touching screens (moves screens, grows canvas). Undo with Ctrl+Z.</p>
    <h3>Title block (PDF)</h3>
    ${['company', 'client', 'venue', 'date', 'drawnBy', 'approvedBy'].map((k) => `<div class="row"><label>${{ company: 'Company', client: 'Client', venue: 'Venue', date: 'Date', drawnBy: 'Drawn by', approvedBy: 'Approved by' }[k]}</label><input data-bind="titleBlock.${k}" ${k === 'date' ? 'type="date"' : ''}></div>`).join('')}
    <div class="fld" style="margin-bottom:6px"><span>Notes</span><textarea rows="2" data-bind="titleBlock.notes"></textarea></div>
    <div class="row"><label>Logo</label>${tb.logo ? `<img src="${tb.logo}" style="max-height:28px;max-width:90px;background:#333;padding:2px;border-radius:3px">` : ''}<button id="pLogo">${tb.logo ? 'Change' : 'Upload'}</button>${tb.logo ? '<button id="pLogoDel" class="danger">✕</button>' : ''}</div>
    <h3>Panel library</h3>
    <div class="row"><label>Default panel</label><select data-bind="settings.defaultPanel">${PMS.panels().map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>
    ${custom.length ? `<div class="list">${custom.map((x) => `<div class="it"><span class="nm">★ ${esc(x.name)}</span><span class="meta">${x.pxW}×${x.pxH}px</span><button data-delpanel="${x.id}" class="danger" style="padding:1px 6px">✕</button></div>`).join('')}</div>` : ''}
    <details class="card"><summary>+ Add my panel</summary>
      <div class="fld" style="margin:6px 0"><span>Name</span><input id="npName" placeholder="e.g. ROE BP2 · 500×500"></div>
      <div class="grid3"><div class="fld"><span>Pitch mm</span><input id="npPitch" type="number" step="0.1" value="2.6"></div><div class="fld"><span>W mm</span><input id="npMmW" type="number" value="500"></div><div class="fld"><span>H mm</span><input id="npMmH" type="number" value="500"></div></div>
      <div class="grid2"><div class="fld"><span>W px</span><input id="npPxW" type="number" value="192"></div><div class="fld"><span>H px</span><input id="npPxH" type="number" value="192"></div></div>
      <div class="grid2"><div class="fld"><span>Weight kg</span><input id="npKg" type="number" step="0.1" value="7.5"></div><div class="fld"><span>Max watt</span><input id="npW" type="number" value="150"></div></div>
      <button id="npAdd" class="primary">Save panel</button></details>`;
  }
  function bindProjectTab(root) {
    bindPaths(root);
    $('#pAxis', root).onclick = () => { PMS.checkpoint(); P().axis = P().canvas.w / 2; PMS.emit(); };
    $('#pFitCanvas', root).onclick = () => {
      const S = P().screens; if (!S.length) return; PMS.checkpoint();
      const minX = Math.min(...S.map((s) => s.x)), minY = Math.min(...S.map((s) => s.y));
      S.forEach((s) => { s.x -= minX; s.y -= minY; });
      P().canvas.w = Math.max(...S.map((s) => s.x + s.w)); P().canvas.h = Math.max(...S.map((s) => s.y + s.h)); P().axis = P().canvas.w / 2;
      PMS.emit(); PMS.Editor.fit();
    };
    const gs = $('#pGuideShow', root); if (gs) gs.onchange = () => { st.showGuide = gs.checked; PMS.emit('live'); refreshTop(); };
    const go = $('#pGuideOp', root); if (go) go.oninput = () => { st.guideOpacity = num(go.value); PMS.Editor.draw(); };
    const gd = $('#pGuideDel', root); if (gd) gd.onclick = () => { st.guide = null; PMS.emit(); };
    $('#pSpread', root).onclick = () => { const n = Math.round(num($('#pSpreadN', root).value, 16)); if (n > 0) { PMS.spread(n); toast(`Spread by ${n} px — canvas now ${P().canvas.w}×${P().canvas.h}`); PMS.Editor.fit(); } };
    $('#pLogo', root).onclick = () => $('#fLogo').click();
    const ld = $('#pLogoDel', root); if (ld) ld.onclick = () => { PMS.checkpoint(); P().titleBlock.logo = null; loadLogo(); PMS.emit(); };
    $$('[data-delpanel]', root).forEach((b) => (b.onclick = () => { PMS.saveCustomPanels(PMS.customPanels().filter((x) => x.id !== b.dataset.delpanel)); PMS.emit(); }));
    $('#npAdd', root).onclick = () => {
      const pn = { id: 'u-' + PMS.uid(), name: $('#npName', root).value || 'My panel', pitch: num($('#npPitch', root).value), mmW: num($('#npMmW', root).value, 500), mmH: num($('#npMmH', root).value, 500),
        pxW: Math.round(num($('#npPxW', root).value, 128)), pxH: Math.round(num($('#npPxH', root).value, 128)), kg: num($('#npKg', root).value), watt: num($('#npW', root).value) };
      PMS.saveCustomPanels(PMS.customPanels().concat(pn)); PMS.emit(); toast('Panel saved to your library');
    };
  }

  function refreshLeft() {
    $$('#ltabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === leftTab));
    const root = $('#lbody'); const scroll = $('#left').scrollTop;
    if (root.contains(document.activeElement) && document.activeElement.matches('input,textarea,select') && leftTab !== 'screens' && leftTab !== 'checks') return; // don't clobber typing
    root.innerHTML = { screens: screensTab, checks: checksTab, style: styleTab, project: projectTab }[leftTab]();
    ({ screens: bindScreensTab, checks: bindChecksTab, style: bindStyleTab, project: bindProjectTab })[leftTab](root);
    $('#left').scrollTop = scroll;
  }

  /* ---------- RIGHT: properties ---------- */
  function refreshRight() {
    const root = $('#rbody'); const sel = PMS.selected(); const scroll = $('#right').scrollTop;
    if (root.contains(document.activeElement) && document.activeElement.matches('input,select,textarea')) { softUpdateRight(); return; }
    if (!sel.length) {
      const T = PMS.totals(), p = P();
      root.innerHTML = `<h3>Project</h3><div class="card"><b>${esc(p.event)}</b> <span class="muted">${esc(p.revision)}</span><br>
        <span class="small muted">Canvas ${p.canvas.w} × ${p.canvas.h} px</span><br><span class="small muted">${T.screens} screens · ${PMS.round(T.m2, 1)} m² · ${T.cab} cabinets</span></div>
        <h3>Quick start</h3><ol class="small muted" style="padding-left:18px;margin:0">
        <li>Import a pixel map (screens + black gaps are detected)</li><li>Check the <b>Checks</b> tab, fix sizes, names (Auto-name)</li>
        <li>Paint gaps (B) where pillars/venue block LEDs</li><li>Export ▸ <b>AE package</b> and run the .jsx in After Effects</li></ol>
        <h3>Selection</h3><p class="small muted">Click a screen to edit it. Drag to move (snaps to edges), drag handles to resize in whole cabinets, Alt-drag to duplicate.</p>`;
      return;
    }
    if (sel.length > 1) {
      root.innerHTML = `<h3>${sel.length} screens selected</h3>
        <div class="row"><label>Panel</label><select id="mPanel"><option value="">— keep —</option>${PMS.panels().map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>
        <div class="row"><label>Colour</label><input type="color" id="mColor" value="${sel[0].color}"></div>
        <div class="btns"><button id="mMirror">Mirror</button><button id="mClone">Clone</button><button id="mCopy">Copy props</button><button id="mPaste" ${st.propClipboard ? '' : 'disabled'}>Paste props</button></div>
        <h3>Align</h3><div class="btns"><button data-al="top">Top</button><button data-al="bottom">Bottom</button><button data-al="left">Left</button><button data-al="right">Right</button><button data-al="row">Butt in a row</button></div>
        <div class="btns"><button id="mDel" class="danger">Delete ${sel.length} screens</button></div>`;
      $('#mPanel').onchange = (e) => { if (e.target.value) setField('panelId', e.target.value); };
      $('#mColor').onchange = (e) => setField('color', e.target.value);
      $('#mMirror').onclick = () => toast(PMS.mirrorSelection() + ' mirror twin(s) created');
      $('#mClone').onclick = cloneSel; $('#mCopy').onclick = copyProps; $('#mPaste').onclick = pasteProps; $('#mDel').onclick = deleteSel;
      $$('[data-al]').forEach((b) => (b.onclick = () => align(b.dataset.al)));
      return;
    }
    const s = sel[0], m = PMS.metres(s), { cols, rows } = PMS.cells(s), tw = s.twin && PMS.byId(s.twin);
    const panels = PMS.panels(); const known = panels.some((x) => x.id === s.panelId);
    root.innerHTML = `
      <div class="row" style="margin-bottom:8px"><input id="prop-name" data-s="name" value="${esc(s.name)}" style="font-weight:700;font-size:14px"><input type="color" data-s="color" value="${s.color}"></div>
      <div class="small muted" style="margin:-4px 0 6px">Comp: ${esc(PMS.compName(s))}</div>
      <h3>Panel / cabinet</h3>
      <div class="row"><select data-s="panelId">${known ? '' : `<option value="${esc(s.panelId)}" selected>Custom (${s.cabW}×${s.cabH} px)</option>`}${panels.map((x) => `<option value="${x.id}" ${x.id === s.panelId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="grid3"><div class="fld"><span>Cab W px</span><input type="number" data-s="cabW" value="${s.cabW}"></div><div class="fld"><span>Cab H px</span><input type="number" data-s="cabH" value="${s.cabH}"></div><div class="fld"><span>Pitch</span><input type="number" step="0.1" data-s="pitch" value="${s.pitch}"></div></div>
      <div class="grid2"><div class="fld"><span>Cab W mm</span><input type="number" data-s="mmW" value="${s.mmW}"></div><div class="fld"><span>Cab H mm</span><input type="number" data-s="mmH" value="${s.mmH}"></div></div>
      <h3>Size</h3>
      <div class="grid2"><div class="fld"><span>Width px</span><input type="number" data-s="w" value="${s.w}"></div><div class="fld"><span>Height px</span><input type="number" data-s="h" value="${s.h}"></div></div>
      <div class="grid2"><div class="fld"><span>Panels across</span><input type="number" data-s="cols" value="${PMS.round(s.w / s.cabW, 2)}"></div><div class="fld"><span>Panels down</span><input type="number" data-s="rows" value="${PMS.round(s.h / s.cabH, 2)}"></div></div>
      <div class="grid2"><div class="fld"><span>Width m</span><input type="number" step="0.01" data-s="mW" value="${PMS.round(m.w)}"></div><div class="fld"><span>Height m</span><input type="number" step="0.01" data-s="mH" value="${PMS.round(m.h)}"></div></div>
      <div class="small muted" id="rInfo">${PMS.round(m.w * m.h, 2)} m² · ${cols * rows - s.gaps.length} active cabinets${s.kg ? ` · ~${Math.round((cols * rows - s.gaps.length) * s.kg)} kg` : ''}</div>
      <h3>Position (canvas px)</h3>
      <div class="grid2"><div class="fld"><span>X</span><input type="number" data-s="x" value="${s.x}"></div><div class="fld"><span>Y</span><input type="number" data-s="y" value="${s.y}"></div></div>
      <h3>Add display</h3>
      <div class="grid4"><button data-add="top" title="Add same screen above">↑ Top</button><button data-add="bottom" title="Add below">↓ Bottom</button><button data-add="left" title="Add left">← Left</button><button data-add="right" title="Add right">Right →</button></div>
      <div class="btns"><button id="rClone" title="Ctrl+D">Clone</button><button id="rCopy" title="Ctrl+C">Copy props</button><button id="rPaste" title="Ctrl+V" ${st.propClipboard ? '' : 'disabled'}>Paste props</button></div>
      <h3>Black gaps</h3>
      <div class="row"><span>${s.gaps.length} cabinet${s.gaps.length === 1 ? '' : 's'} marked as gap</span></div>
      <div class="btns"><button id="rPaint" class="${st.tool === 'paint' ? 'on' : ''}">Paint gaps (B)</button><button id="rClearGaps" ${s.gaps.length ? '' : 'disabled'}>Clear gaps</button><button id="rInvert">Invert</button></div>
      <h3>Mirror twin</h3>
      <div class="row">${tw ? `<span>⇄ <b>${esc(tw.name)}</b></span><button id="rUnlink">Unlink</button>` : `<span class="muted">${PMS.isCentred(s) ? 'Centred on the axis' : 'None'}</span>${PMS.isCentred(s) ? '' : '<button id="rMirror">Create mirror</button>'}`}</div>
      <h3>3D placement</h3>
      <div class="grid3"><div class="fld"><span>Move X m</span><input type="number" step="0.1" data-s="d3.dx" value="${s.d3.dx}"></div><div class="fld"><span>Move Y m</span><input type="number" step="0.1" data-s="d3.dy" value="${s.d3.dy}"></div><div class="fld"><span>Forward m</span><input type="number" step="0.1" data-s="d3.dz" value="${s.d3.dz}"></div></div>
      <div class="grid2"><div class="fld"><span>Turn (yaw °)</span><input type="number" step="1" data-s="d3.yaw" value="${s.d3.yaw}"></div><div class="fld"><span>Curve (arc °)</span><input type="number" step="1" data-s="d3.curve" value="${s.d3.curve}" title="Total arc of the screen. + = curves towards the audience"></div></div>
      <div class="btns" style="margin-top:12px"><button data-z="front">Bring to front</button><button data-z="back">Send to back</button></div>
      <div class="btns"><button id="rDel" class="danger">Delete screen</button></div>`;
    $$('[data-s]', root).forEach((el) => el.addEventListener('change', () => setField(el.dataset.s, el.type === 'number' ? num(el.value) : el.value)));
    $$('[data-add]', root).forEach((b) => (b.onclick = () => addAdjacent(b.dataset.add)));
    $('#rClone', root).onclick = cloneSel; $('#rCopy', root).onclick = copyProps; $('#rPaste', root).onclick = pasteProps;
    $('#rPaint', root).onclick = () => setTool(st.tool === 'paint' ? 'select' : 'paint');
    $('#rClearGaps', root).onclick = () => { PMS.checkpoint(); s.gaps = []; PMS.syncTwins([s]); PMS.emit(); };
    $('#rInvert', root).onclick = () => { PMS.checkpoint(); const g = new Set(s.gaps); const out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!g.has(c + ',' + r)) out.push(c + ',' + r); s.gaps = out; PMS.syncTwins([s]); PMS.emit(); };
    const ul = $('#rUnlink', root); if (ul) ul.onclick = () => { PMS.checkpoint(); const t = PMS.byId(s.twin); if (t) t.twin = null; s.twin = null; PMS.emit(); };
    const mi = $('#rMirror', root); if (mi) mi.onclick = () => toast(PMS.mirrorSelection() ? 'Mirror twin created' : 'Nothing to mirror');
    $$('[data-z]', root).forEach((b) => (b.onclick = () => { PMS.checkpoint(); const S = P().screens; S.splice(S.indexOf(s), 1); b.dataset.z === 'front' ? S.push(s) : S.unshift(s); PMS.emit(); }));
    $('#rDel', root).onclick = deleteSel;
    $('#right').scrollTop = scroll;
  }
  /** While dragging: just update the numbers without rebuilding the panel. */
  function softUpdateRight() {
    const s = PMS.selected()[0]; if (!s) return;
    $$('#rbody [data-s]').forEach((el) => {
      if (el === document.activeElement) return;
      const k = el.dataset.s; const m = PMS.metres(s);
      const v = { cols: PMS.round(s.w / s.cabW, 2), rows: PMS.round(s.h / s.cabH, 2), mW: PMS.round(m.w), mH: PMS.round(m.h) }[k] ?? getPath(s, k);
      if (v !== undefined && el.type !== 'color') el.value = v;
    });
  }

  function setField(key, val) {
    const sel = PMS.selected(); if (!sel.length) return; PMS.checkpoint();
    sel.forEach((s) => {
      switch (key) {
        case 'cols': s.w = Math.max(1, Math.round(val * s.cabW)); break;
        case 'rows': s.h = Math.max(1, Math.round(val * s.cabH)); break;
        case 'mW': s.w = Math.max(1, Math.round(val * 1000 / s.mmW) * s.cabW); break;
        case 'mH': s.h = Math.max(1, Math.round(val * 1000 / s.mmH) * s.cabH); break;
        case 'panelId': { const pn = PMS.getPanel(val); if (pn) Object.assign(s, { panelId: pn.id, cabW: pn.pxW, cabH: pn.pxH, mmW: pn.mmW, mmH: pn.mmH, pitch: pn.pitch, kg: pn.kg, watt: pn.watt }); P().settings.defaultPanel = val; break; }
        case 'cabW': case 'cabH': s[key] = Math.max(1, Math.round(val)); s.panelId = 'custom'; break;
        case 'x': case 'y': case 'w': case 'h': s[key] = Math.round(val); if (key === 'w' || key === 'h') s[key] = Math.max(1, s[key]); break;
        default:
          if (key.startsWith('d3.')) s.d3[key.slice(3)] = val; else s[key] = val;
      }
      const { cols, rows } = PMS.cells(s); s.gaps = s.gaps.filter((k) => { const [c, r] = k.split(',').map(Number); return c < cols && r < rows; });
    });
    if (key !== 'name') PMS.syncTwins(sel);
    PMS.emit();
  }

  /* ---------- screen actions ---------- */
  function addScreen() {
    PMS.checkpoint(); const p = P(); const pn = PMS.getPanel(p.settings.defaultPanel) || PMS.DEFAULT_PANELS[2];
    const s = PMS.makeScreen({ panelId: pn.id, w: pn.pxW * 8, h: pn.pxH * 4, name: 'S' + String(p.screens.length + 1).padStart(2, '0') });
    s.x = Math.max(0, Math.round(p.axis - s.w / 2)); s.y = Math.max(0, Math.round((p.canvas.h - s.h) / 2));
    p.screens.push(s); st.sel = [s.id]; PMS.emit(); PMS.emit('select');
  }
  function deleteSel() {
    const sel = PMS.selected(); if (!sel.length) return; PMS.checkpoint();
    const ids = new Set(sel.map((s) => s.id));
    P().screens.forEach((s) => { if (s.twin && ids.has(s.twin)) s.twin = null; });
    P().screens = P().screens.filter((s) => !ids.has(s.id)); st.sel = []; PMS.emit(); PMS.emit('select');
  }
  function dup(s, o) { const c = PMS.makeScreen(Object.assign(PMS.clone(s), { id: PMS.uid(), twin: null }, o)); return c; }
  function addAdjacent(dir) {
    const s = PMS.selected()[0]; if (!s) return; PMS.checkpoint();
    const pos = { top: { x: s.x, y: s.y - s.h }, bottom: { x: s.x, y: s.y + s.h }, left: { x: s.x - s.w, y: s.y }, right: { x: s.x + s.w, y: s.y } }[dir];
    const n = dup(s, Object.assign({ gaps: [], name: s.name + '-' + dir[0].toUpperCase() }, pos)); P().screens.push(n);
    if (P().liveSymmetry && s.twin && PMS.byId(s.twin)) { const t = dup(n, { name: PMS.mirrorName(n.name) }); PMS.applyMirror(n, t); n.twin = t.id; t.twin = n.id; P().screens.push(t); }
    st.sel = [n.id]; PMS.emit(); PMS.emit('select');
  }
  function cloneSel() {
    const sel = PMS.selected(); if (!sel.length) return; PMS.checkpoint();
    const bx1 = Math.max(...sel.map((s) => s.x + s.w)), bx0 = Math.min(...sel.map((s) => s.x));
    const made = sel.map((s) => { const c = dup(s, { x: s.x + (bx1 - bx0), name: s.name + ' copy' }); P().screens.push(c); return c; });
    st.sel = made.map((c) => c.id); PMS.emit(); PMS.emit('select'); toast('Cloned');
  }
  function copyProps() {
    const s = PMS.selected()[0]; if (!s) return;
    st.propClipboard = PMS.clone({ panelId: s.panelId, cabW: s.cabW, cabH: s.cabH, mmW: s.mmW, mmH: s.mmH, pitch: s.pitch, kg: s.kg, watt: s.watt, color: s.color, w: s.w, h: s.h, gaps: s.gaps, d3: s.d3 });
    toast(`Copied properties of ${s.name}`); PMS.emit('select');
  }
  function pasteProps() {
    if (!st.propClipboard) return; const sel = PMS.selected(); if (!sel.length) return; PMS.checkpoint();
    sel.forEach((s) => Object.assign(s, PMS.clone(st.propClipboard))); PMS.syncTwins(sel); PMS.emit(); toast(`Pasted onto ${sel.length} screen(s)`);
  }
  function align(how) {
    const sel = PMS.selected(); PMS.checkpoint();
    if (how === 'top') { const v = Math.min(...sel.map((s) => s.y)); sel.forEach((s) => (s.y = v)); }
    if (how === 'bottom') { const v = Math.max(...sel.map((s) => s.y + s.h)); sel.forEach((s) => (s.y = v - s.h)); }
    if (how === 'left') { const v = Math.min(...sel.map((s) => s.x)); sel.forEach((s) => (s.x = v)); }
    if (how === 'right') { const v = Math.max(...sel.map((s) => s.x + s.w)); sel.forEach((s) => (s.x = v - s.w)); }
    if (how === 'row') { const o = sel.slice().sort((a, b) => a.x - b.x); let x = o[0].x; o.forEach((s) => { s.x = x; x += s.w; }); }
    PMS.syncTwins(sel); PMS.emit();
  }
  function nudge(dx, dy) {
    const sel = PMS.selected(); if (!sel.length) return; PMS.checkpoint();
    sel.forEach((s) => { s.x += dx; s.y += dy; }); PMS.syncTwins(sel); PMS.emit();
  }

  /* ---------- status ---------- */
  function refreshStatus() {
    const p = P(), T = PMS.totals();
    $('#stZoom').textContent = Math.round(st.view.scale * 1000) / 10 + '%';
    $('#stCanvas').textContent = `${p.canvas.w} × ${p.canvas.h}`;
    const v = PMS.validate(); const e = v.filter((x) => x.level === 'err').length, w = v.filter((x) => x.level === 'warn').length;
    $('#stTotals').innerHTML = `${T.screens} screens · ${T.px.toLocaleString()} px · ${PMS.round(T.m2, 1)} m² · ${T.cab} cabinets · ${e ? `<span style="color:var(--err)">⛔ ${e}</span>` : '✅'}${w ? ` <span style="color:var(--warn)">⚠ ${w}</span>` : ''}`;
  }
  PMS.onCursor = (x, y) => { $('#stCur').textContent = `${Math.floor(x)}, ${Math.floor(y)}`; };

  /* ---------- refresh wiring ---------- */
  let rebuild3d = 0;
  function refreshAll() { refreshTop(); refreshLeft(); refreshRight(); refreshStatus(); PMS.Editor.draw(); }
  PMS.on((what) => {
    if (what === 'live') { PMS.Editor.draw(); softUpdateRight(); refreshStatus(); return; }
    if (what === 'view') { refreshStatus(); return; }
    if (what === 'select') { refreshLeft(); refreshRight(); PMS.Editor.draw(); refreshTop(); return; }
    if (what === 'load') loadLogo();
    refreshAll();
    if (document.body.classList.contains('mode3d')) { clearTimeout(rebuild3d); rebuild3d = setTimeout(() => PMS.V.open($('#view3d'), msg3d), 350); }
  });
  const msg3d = (t) => { $('#msg3d').textContent = t; };

  /* ---------- import ---------- */
  async function openImport(blob, name) {
    let img;
    try { img = await PMS.loadImage(blob); } catch (e) { toast('Could not read that image'); return; }
    const url = URL.createObjectURL(blob);
    const body = dialog('Import pixel map', `
      <img class="thumb" src="${url}"><p><b>${esc(name)}</b> — ${img.width} × ${img.height} px</p>
      <label class="chk"><input type="radio" name="isc" value="1" checked> The image is 1:1 native LED pixels <span class="muted">(recommended — exact positions)</span></label>
      <label class="chk"><input type="radio" name="isc" value="2"> It's a scaled copy — the real canvas width is <input id="impW" type="number" value="${img.width}" style="width:100px"> px</label>
      <div class="row" style="margin-top:8px"><label>Cabinet grid</label><select id="impGrid"><option value="">Auto-detect from grid lines</option><option value="m">Set cabinet px manually →</option></select><input id="impGridPx" type="number" placeholder="px" style="width:80px"></div>
      <label class="chk"><input type="checkbox" id="impReplace" checked> Replace current screens and canvas</label>
      <label class="chk"><input type="checkbox" id="impGuide" checked> Keep the image as a guide underneath (toggle with G)</label>
      <p class="small muted">Coloured blocks become screens. Black areas inside a screen become locked <b>black gaps</b>. Transparent / white / black background is ignored. You can fix anything afterwards.</p>`,
      [{ label: 'Cancel' }, { label: 'Detect screens', primary: true, onClick: () => runImport(img, name, body) }]);
  }
  async function runImport(img, name, body) {
    const scaled = $('input[name=isc]:checked', body).value === '2';
    const scale = scaled ? num($('#impW', body).value, img.width) / img.width : 1;
    const manual = $('#impGrid', body).value === 'm' ? Math.round(num($('#impGridPx', body).value, 0)) : 0;
    const replace = $('#impReplace', body).checked, guide = $('#impGuide', body).checked;
    $('#dlg').close();
    busy(true, 'Detecting screens and gaps…', 0);
    let res;
    try { res = await PMS.detect(img, { scale, grid: manual ? Math.round(manual / scale) : 0, onProgress: (f) => busy(true, 'Detecting screens and gaps…', f) }); }
    catch (e) { busy(false); console.error(e); toast('Detection failed: ' + e.message, 5000); return; }
    busy(false);
    const p = P(); PMS.checkpoint();
    if (replace) { p.screens = []; p.canvas = res.canvas; p.axis = res.canvas.w / 2; }
    if (p.event === 'EVENT') p.event = (name.replace(/\.[a-z]+$/i, '').split(/[\s_\-]+/)[0] || 'EVENT').toUpperCase();
    res.screens.forEach((d) => {
      const pn = PMS.panelForCab(d.cabW);
      const base = pn ? { panelId: pn.id, mmW: pn.mmW, mmH: pn.mmH, pitch: pn.pitch, kg: pn.kg, watt: pn.watt }
        : { panelId: 'custom', mmW: 500, mmH: Math.round(500 * d.cabH / d.cabW), pitch: PMS.round(500 / d.cabW, 2), kg: 0, watt: 0 };
      p.screens.push(PMS.makeScreen(Object.assign(base, { x: d.x, y: d.y, w: d.w, h: d.h, cabW: d.cabW, cabH: d.cabH, color: d.color, gaps: d.gaps })));
    });
    PMS.linkTwins(); PMS.autoName();
    if (guide) { st.guide = img; st.guideName = name; st.showGuide = false; }
    st.sel = []; PMS.emit('load'); PMS.Editor.fit();
    const gaps = res.screens.reduce((a, s) => a + (s.gaps.length ? 1 : 0), 0);
    toast(`Detected ${res.screens.length} screens (${gaps} with black gaps) · cabinet grid ${res.grid.x}×${res.grid.y} px${res.grid.found ? '' : ' (no grid lines found — check edges)'}`, 6000);
    leftTab = 'checks'; refreshLeft();
  }

  /* ---------- export / share ---------- */
  async function doExport(kind) {
    const p = P(); const base = PMS.X.safe(p.event) + '_' + PMS.X.safe(p.revision);
    const errs = PMS.validate().filter((x) => x.level === 'err');
    if (errs.length && ['package', 'jsx'].includes(kind) && !confirm(`There are ${errs.length} error(s) in Checks (e.g. "${errs[0].msg}"). Export anyway?`)) return;
    try {
      if (kind === 'package') { busy(true, 'Building package…', 0); await PMS.X.package((t, f) => busy(true, t, f)); busy(false); toast('AE package downloaded — unzip and run the .jsx in After Effects', 5000); }
      if (kind === 'jsx') { PMS.X.download(new Blob([PMS.X.jsx(p, {})], { type: 'text/plain' }), base + '_build_AE.jsx'); toast('Script downloaded (no PNG guides — use the package for those)'); }
      if (kind === 'map' || kind === 'test') {
        busy(true, 'Rendering PNG…', 0); const b = await PMS.X.renderPNG(p, kind, (f) => busy(true, `Rendering ${p.canvas.w}×${p.canvas.h} PNG…`, f)); busy(false);
        PMS.X.download(b, base + (kind === 'map' ? '_pixelmap.png' : '_testpattern.png')); toast(`PNG ${p.canvas.w}×${p.canvas.h} downloaded`);
      }
      if (kind === 'pdf') { if (!PMS.X.printSheets()) toast('Pop-up blocked — downloaded the sheets as HTML; open it and print to PDF', 5000); }
      if (kind === 'json') PMS.X.saveJSON();
    } catch (e) { busy(false); console.error(e); toast('Export failed: ' + e.message, 6000); }
  }
  function shareDialog() {
    const hosted = /^https?:/.test(location.protocol);
    const body = dialog('Share with client', `
      <div class="card"><b>Client viewer file (.html)</b><p class="small muted">One file with the interactive 3D stage and your pixel map, test pattern or loaded content image. Send it on WhatsApp / email; it opens in any browser (needs internet for the 3D engine).</p>
        <button id="shFile" class="primary">Download client viewer</button></div>
      <div class="card"><b>Link + QR code</b><p class="small muted">${hosted ? 'Anyone with this link sees the 3D stage preview of this layout.' : 'PixelMap Studio is running from a file on this computer, so this link only opens on this computer. Put the PixelMap_Studio folder on any web host (or a shared drive with web access) and links will work for everyone.'}</p>
        <button id="shLink">Create link + QR</button><div id="shOut" style="margin-top:8px"></div></div>`);
    $('#shFile', body).onclick = () => { PMS.V.clientFile(); toast('Client viewer downloaded'); };
    $('#shLink', body).onclick = async () => {
      const out = $('#shOut', body); out.innerHTML = '<span class="muted">Creating…</span>';
      const link = await PMS.V.shareLink();
      out.innerHTML = `<div class="row"><input id="shUrl" readonly value="${esc(link)}"><button id="shCopy">Copy</button></div><div id="shQr" class="small muted">Making QR…</div>`;
      $('#shCopy', out).onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch (e) { $('#shUrl', out).select(); document.execCommand('copy'); toast('Link copied'); } };
      try { const q = await PMS.V.qr(link); $('#shQr', out).innerHTML = `<img src="${q}" style="background:#fff;padding:6px;border-radius:6px;max-width:260px;image-rendering:pixelated"><br><a download="${PMS.X.safe(P().event)}_QR.gif" href="${q}" style="color:var(--accent)">Download QR</a>`; }
      catch (e) { $('#shQr', out).textContent = 'QR needs an internet connection (it loads a small QR library).'; }
    };
  }
  function helpDialog() {
    const k = [['V', 'Select / move / resize'], ['B', 'Paint black gaps (click-drag over cabinets)'], ['R', 'Draw a new screen'], ['H or hold Space', 'Pan'], ['M', 'Magnet (snap to edges, whole cabinets)'], ['F', 'Fit view'],
      ['G', 'Show imported map underneath'], ['T', 'Preview test pattern'], ['Wheel / pinch', 'Zoom · Shift+wheel / swipe: pan'], ['Arrows', 'Nudge 1 px (Shift: 10 px, Alt: 1 cabinet)'], ['Alt + drag', 'Duplicate while dragging'],
      ['Shift + drag', 'Move in one direction'], ['Ctrl/⌘ + D', 'Clone'], ['Ctrl/⌘ + C / V', 'Copy / paste properties'], ['Delete', 'Delete selection'], ['Ctrl/⌘ + Z / Shift+Z', 'Undo / redo'], ['Ctrl/⌘ + S', 'Save project file'], ['Esc', 'Deselect / back to Select']];
    dialog('Keyboard shortcuts', `<table class="kb">${k.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`,
      [{ label: 'Start interactive tutorial', onClick: () => { setTimeout(() => PMS.Tour.start(), 50); } }, { label: 'Close', primary: true }]);
  }
  function set3d(on) {
    document.body.classList.toggle('mode3d', on); $('#b3d').classList.toggle('on', on); $('#b2d').classList.toggle('on', !on);
    if (on) PMS.V.open($('#view3d'), msg3d); else { PMS.V.close(); msg3d(''); setTimeout(() => PMS.Editor.draw(), 30); }
  }

  /* ---------- bindings ---------- */
  function bind() {
    $('#evName').onchange = (e) => { PMS.checkpoint(); P().event = e.target.value.trim() || 'EVENT'; PMS.emit(); };
    $('#evRev').onchange = (e) => { PMS.checkpoint(); P().revision = e.target.value.trim() || 'R1'; PMS.emit(); };
    $('#bNew').onclick = () => { if (!confirm('Start a new project? (Unsaved changes are lost — use Save first.)')) return; PMS.loadProject(PMS.newProject()); st.guide = null; PMS.emit('load'); PMS.Editor.fit(); };
    $('#bOpen').onclick = () => $('#fJson').click();
    $('#bSave').onclick = () => PMS.X.saveJSON();
    $('#bImport').onclick = $('#bImport2').onclick = () => $('#fImg').click();
    $('#bDemo').onclick = () => { PMS.checkpoint(); P().canvas = { w: 3840, h: 2160 }; P().axis = 1920; addScreen(); PMS.Editor.fit(); };
    $('#bUndo').onclick = PMS.undo; $('#bRedo').onclick = PMS.redo;
    $$('#tools button').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
    $('#bMagnet').onclick = () => { st.magnet = !st.magnet; refreshTop(); };
    $('#bSym').onclick = () => { P().liveSymmetry = !P().liveSymmetry; PMS.emit(); toast('Live symmetry ' + (P().liveSymmetry ? 'ON — edits copy to mirror twins' : 'OFF')); };
    $('#bMirror').onclick = () => { const n = PMS.mirrorSelection(); toast(n ? `${n} mirror twin(s) created` : 'Mirrored (twins updated)'); };
    $('#bAutoName').onclick = () => { PMS.checkpoint(); PMS.linkTwins(); PMS.autoName(); PMS.emit(); toast('Named L01… R01… C01… (mirror pairs share numbers)'); };
    $('#b2d').onclick = () => set3d(false); $('#b3d').onclick = () => set3d(true);
    $('#bShare').onclick = shareDialog; $('#bHelp').onclick = helpDialog;
    $('#bTour').onclick = () => PMS.Tour.start(); $('#bTour2').onclick = () => PMS.Tour.start();
    $('#bZoomIn').onclick = () => PMS.Editor.zoomBy(1.4); $('#bZoomOut').onclick = () => PMS.Editor.zoomBy(1 / 1.4); $('#bFit').onclick = PMS.Editor.fit;
    $('#bGuide').onclick = () => { st.showGuide = !st.showGuide; refreshTop(); PMS.Editor.draw(); };
    $('#bTestPrev').onclick = () => { st.previewTest = !st.previewTest; refreshTop(); PMS.Editor.draw(); };
    const mx = $('#mExport'); mx.querySelector('button').onclick = (e) => { e.stopPropagation(); mx.classList.toggle('open'); };
    document.addEventListener('click', () => mx.classList.remove('open'));
    $$('[data-x]', mx).forEach((b) => (b.onclick = () => { mx.classList.remove('open'); doExport(b.dataset.x); }));
    $$('#ltabs button').forEach((b) => (b.onclick = () => { leftTab = b.dataset.tab; refreshLeft(); }));
    bind3d();
    $('#fImg').onchange = (e) => { const f = e.target.files[0]; if (f) openImport(f, f.name); e.target.value = ''; };
    $('#fJson').onchange = async (e) => { const f = e.target.files[0]; if (f) await openJson(f); e.target.value = ''; };
    $('#fLogo').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return; const r = new FileReader();
      r.onload = () => { // shrink big logos so they fit in local storage
        const im = new Image(); im.onload = () => { const k = Math.min(1, 800 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); PMS.checkpoint(); P().titleBlock.logo = c.toDataURL('image/png'); loadLogo(); PMS.emit(); toast('Logo set'); };
        im.src = r.result; };
      r.readAsDataURL(f); e.target.value = '';
    };
    // drag & drop
    let dc = 0;
    window.addEventListener('dragenter', (e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) { dc++; document.body.classList.add('dragging'); } });
    window.addEventListener('dragleave', () => { dc = Math.max(0, dc - 1); if (!dc) document.body.classList.remove('dragging'); });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', async (e) => {
      e.preventDefault(); dc = 0; document.body.classList.remove('dragging');
      const f = e.dataTransfer.files[0]; if (!f) return;
      if (/json$/i.test(f.name)) await openJson(f); else if (f.type.startsWith('image')) openImport(f, f.name); else toast('Drop a PNG/JPG pixel map or a .pxmap.json project');
    });
    window.addEventListener('keydown', keys);
  }
  /** 3D toolbar — used by the editor and by the client viewer (share link). */
  function bind3d() {
    $('#kind3d').onchange = (e) => { if (e.target.value === 'content' && !PMS.V.content) { $('#fContent').click(); return; } PMS.V.setKind(e.target.value); };
    $('#bContent3d').onclick = () => $('#fContent').click();
    $('#bHome3d').onclick = () => PMS.V.view && PMS.V.view.home();
    $('#bShot3d').onclick = () => { if (!PMS.V.view) return; const a = document.createElement('a'); a.href = PMS.V.view.snapshot(); a.download = PMS.X.safe(P().event) + '_stage.png'; a.click(); };
    $('#fContent').onchange = (e) => { const f = e.target.files[0]; if (f) { PMS.V.loadContent(f); $('#kind3d').value = 'content'; } e.target.value = ''; };
  }
  async function openJson(f) {
    try { const obj = JSON.parse(await f.text()); PMS.loadProject(obj); st.guide = null; PMS.emit('load'); PMS.Editor.fit(); toast('Opened ' + f.name); }
    catch (e) { toast('Not a valid project file'); }
  }
  function keys(e) {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('#dlg').open) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? PMS.redo() : PMS.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); PMS.redo(); return; }
    if (mod && k === 's') { e.preventDefault(); PMS.X.saveJSON(); return; }
    if (mod && k === 'd') { e.preventDefault(); cloneSel(); return; }
    if (mod && k === 'c') { copyProps(); return; }
    if (mod && k === 'v') { pasteProps(); return; }
    if (mod && k === 'a') { e.preventDefault(); st.sel = P().screens.map((s) => s.id); PMS.emit('select'); return; }
    if (mod) return;
    if (document.body.classList.contains('mode3d')) return;
    const step = e.shiftKey ? 10 : 1; const s0 = PMS.selected()[0];
    switch (e.key) {
      case 'v': case 'V': setTool('select'); break;
      case 'b': case 'B': setTool(st.tool === 'paint' ? 'select' : 'paint'); break;
      case 'r': case 'R': setTool('draw'); break;
      case 'h': case 'H': setTool('pan'); break;
      case 'm': case 'M': st.magnet = !st.magnet; refreshTop(); toast('Magnet ' + (st.magnet ? 'on' : 'off')); break;
      case 'f': case 'F': PMS.Editor.fit(); break;
      case 'g': case 'G': if (st.guide) { st.showGuide = !st.showGuide; refreshTop(); PMS.Editor.draw(); } break;
      case 't': case 'T': st.previewTest = !st.previewTest; refreshTop(); PMS.Editor.draw(); break;
      case '?': helpDialog(); break;
      case 'Escape': st.sel = []; setTool('select'); PMS.emit('select'); break;
      case 'Delete': case 'Backspace': e.preventDefault(); deleteSel(); break;
      case 'ArrowLeft': e.preventDefault(); nudge(-(e.altKey && s0 ? s0.cabW : step), 0); break;
      case 'ArrowRight': e.preventDefault(); nudge(e.altKey && s0 ? s0.cabW : step, 0); break;
      case 'ArrowUp': e.preventDefault(); nudge(0, -(e.altKey && s0 ? s0.cabH : step)); break;
      case 'ArrowDown': e.preventDefault(); nudge(0, e.altKey && s0 ? s0.cabH : step); break;
    }
  }

  PMS.UI = { openImport, setTool, set3d, toast, leftTab: () => leftTab, setLeftTab: (t) => { leftTab = t; refreshLeft(); }, isBusy: () => $('#busy').classList.contains('on') };

  /* ---------- boot ---------- */
  async function boot() {
    PMS.Editor.init($('#stage'));
    if (location.hash.startsWith('#view=')) { // client viewer mode
      PMS.autosave = () => {};
      try { PMS.loadProject(await PMS.V.decode(location.hash.slice(6))); } catch (e) { document.body.innerHTML = '<p style="padding:30px">This share link is damaged or incomplete.</p>'; return; }
      document.body.classList.add('viewer');
      $('#viewerHead').innerHTML = `<b>${esc(P().event)}</b> · ${esc(P().revision)}<br><span class="small muted">${P().screens.length} LED screens · drag to orbit, scroll to zoom</span>`;
      bind3d(); set3d(true); return;
    }
    const saved = localStorage.getItem('pms_project');
    try { PMS.loadProject(saved ? JSON.parse(saved) : PMS.newProject()); } catch (e) { PMS.loadProject(PMS.newProject()); }
    loadLogo(); bind(); refreshAll(); setTimeout(PMS.Editor.fit, 60);
    let seen = false; try { seen = !!localStorage.getItem('pms_tour_done'); } catch (e) { /* */ }
    if (!saved && !seen && !new URLSearchParams(location.search).get('map')) setTimeout(() => PMS.Tour.start(), 400);
    const q = new URLSearchParams(location.search);
    if (q.get('map')) { try { const b = await (await fetch(q.get('map'))).blob(); openImport(b, decodeURIComponent(q.get('map').split('/').pop())); } catch (e) { toast('Could not load ' + q.get('map')); } }
  }
  boot();
})();
