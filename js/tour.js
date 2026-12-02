'use strict';
/* ============================================================
   Interactive tutorial: spotlight + step card. Steps with a task
   wait until you actually do it (click, drag, press a key), then
   tick and move on. Uses the built-in DEMO map (no client data).
   ============================================================ */
PMS.Tour = (function () {
  const $ = (s) => document.querySelector(s);
  const P = () => PMS.state.project;
  const byName = (n) => P().screens.find((s) => s.name === n);
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  let i = -1, hole, card, poll, raf, done = false, memo = {}, active = false;

  const steps = [
    { place: 'center', title: 'Welcome to PixelMap Studio',
      body: `This hands-on tour takes about <b>3 minutes</b>. You'll load a <b>demo stage</b>, let the app find the LED screens and black gaps, edit a few things, and see how the After Effects export works.<br><br>Each step with a <b>▶ Try it</b> task waits for you to do it, then moves on by itself.`,
      note: () => (P().screens.length ? 'Your current project is saved first. You can restore it at the end.' : ''),
      next: 'Start the tour' },

    { target: () => [...document.querySelectorAll('#dlgF button')].find((b) => b.textContent === 'Detect screens'), place: 'top',
      title: 'Import a pixel map',
      body: `This is the import dialog you see after <b>Import map</b> or dragging a PNG onto the window. The demo map is <b>6400 × 1792 px</b>, a 1:1 map with a 128 px cabinet grid, so the defaults are right.`,
      task: 'Click <b>Detect screens</b>.',
      enter: async () => {
        memo.before = JSON.stringify(P());
        PMS.loadProject(PMS.newProject()); PMS.state.guide = null; PMS.emit('load');
        const b = await PMS.makeSampleBlob(); PMS.UI.openImport(b, PMS.SAMPLE.name);
      },
      wait: () => P().screens.length >= 6 && !$('#dlg').open && !PMS.UI.isBusy() },

    { target: '#left', place: 'right', title: 'Screens and gaps found',
      body: `The app measured every coloured block: <b>6 screens</b> with their exact size and position. It found the <b>black gaps</b> (pillars and truss corners), matched the panel to the 128 px cabinets (P3.9), linked the mirror pairs (⇄) and named everything <b>L / C / R</b>.<br><br><b>Checks</b> shows ✅, so nothing overlaps or sits off the canvas.`,
      enter: () => PMS.Editor.fit() },

    { target: '#stageWrap', place: 'bottom-in', title: 'Select a screen',
      body: 'The canvas shows the map at real proportions. Scroll to zoom and hold <kbd>Space</kbd> and drag to pan.',
      task: 'Click the <b>orange left wing (L02)</b>.',
      wait: () => PMS.selected().length === 1 && PMS.selected()[0].name === 'L02' },

    { target: '#right', place: 'left', title: 'Everything about this screen',
      body: `The right panel shows the selected screen: <b>name</b>, the <b>After Effects comp name</b>, <b>panel</b> type, size in <b>pixels, panels or metres</b> (edit any one and the others follow), and <b>X / Y position</b>.<br><br>Lower down: <b>Add display ↑ ↓ ← →</b>, Clone, black gaps, mirror twin and 3D placement.` },

    { target: '#stageWrap', place: 'bottom-in', title: 'Move it and watch the mirror',
      body: 'Drag a screen to move it. It snaps to edges (Magnet). <b>Live symmetry</b> is on, so its twin on the other side moves as a mirror image.',
      task: 'Drag <b>L02</b> a little in any direction.',
      enter: () => { const s = byName('L02'); memo.x = s.x; memo.y = s.y; },
      wait: () => { const s = byName('L02'); return s && (s.x !== memo.x || s.y !== memo.y); } },

    { target: '#bUndo', place: 'bottom', title: 'Undo anything',
      body: 'R02 followed. Undo works for every change (up to 100 steps).',
      task: `Press <kbd>${mod}</kbd>+<kbd>Z</kbd> or click ↶ to put it back.`,
      wait: () => { const s = byName('L02'); return s && s.x === memo.x && s.y === memo.y; } },

    { target: '#tools [data-tool=paint]', place: 'bottom', title: 'Paint black gaps',
      body: 'A gap is a cabinet with no LED, such as a pillar or set piece. In After Effects, gaps become <b>locked black solids</b> on top of the content, so they can never be covered by accident.',
      task: 'Press <kbd>B</kbd> (or click <b>Paint gaps</b>), then click any cabinet on a screen. Click again to remove a gap.',
      enter: () => { memo.gaps = P().screens.reduce((a, s) => a + s.gaps.join('|'), ''); },
      wait: () => PMS.state.tool === 'paint' && P().screens.reduce((a, s) => a + s.gaps.join('|'), '') !== memo.gaps },

    { target: '#tools [data-tool=select]', place: 'bottom', title: 'Back to Select',
      body: 'Painting also mirrors onto the twin. You can drag across many cabinets at once.',
      task: 'Press <kbd>Esc</kbd> or <kbd>V</kbd> to go back to the Select tool.',
      wait: () => PMS.state.tool === 'select' },

    { target: () => $('#bSym').parentElement, place: 'bottom', title: 'Symmetry and naming',
      body: `<b>Live symmetry</b> copies edits to mirror twins. <b>Mirror</b> creates twins for screens that don't have one. <b>Auto-name</b> renames to L01… R01… C01…, and mirror pairs share a number.<br><br><b>Magnet</b> controls snapping to edges and whole cabinets.` },

    { target: '#ltabs [data-tab=checks]', place: 'right', title: 'Checks before every export',
      body: 'Checks lists overlaps, screens off the canvas, odd cabinet counts, broken mirror pairs and duplicate names. Click a problem to select the screens involved.',
      task: 'Open the <b>Checks</b> tab.', wait: () => PMS.UI.leftTab() === 'checks' },

    { target: '#ltabs [data-tab=style]', place: 'right', title: 'Style the pixel map',
      body: 'Skins control how the map looks in the editor, the PNG export and the PDF: labels, grid, logo and background.',
      task: 'Open <b>Style</b>, pick <b>Full Technical</b> in the skin menu and click <b>Apply</b>.',
      wait: () => P().skin.name === 'Full Technical' },

    { target: () => $('[data-bind="numbering.mode"]'), place: 'right', title: 'Cabinet numbering',
      body: 'Number cabinets for the LED crew: <b>01, 02…</b>, <b>A1…</b> or by data <b>port</b>. The order follows the cabling (snake from bottom-left by default) and skips gaps.',
      task: 'Set <b>Numbers</b> to <b>01, 02, 03…</b>. Optionally tick <b>Draw data cable route</b>.',
      enter: () => { if (PMS.UI.leftTab() !== 'style') PMS.UI.setLeftTab('style'); setTimeout(() => { const e = $('[data-bind="numbering.mode"]'); e && e.scrollIntoView({ block: 'center' }); }, 50); },
      wait: () => P().numbering.mode !== 'off' },

    { target: '#ltabs [data-tab=project]', place: 'right', title: 'Project settings',
      body: 'Set the canvas, mirror axis, <b>frame rate and duration</b>, the <b>comp name pattern</b> (<code>{event}_{name}_{w}x{h}</code>), the PDF <b>title block and logo</b>, and your own panels.',
      task: 'Open the <b>Project</b> tab.', wait: () => PMS.UI.leftTab() === 'project' },

    { target: '#mExport', place: 'bottom', title: 'Export to After Effects',
      body: `<b>AE package (.zip)</b> contains the After Effects script, the 1:1 pixel-map PNG, the test pattern PNG and the project file. In After Effects use <b>File → Scripts → Run Script File…</b> to build:<br>• a <b>MASTER</b> comp with every screen at its exact position<br>• one comp per screen with <b>black gaps locked on top</b><br>• <b>content comps</b> to animate in, plus test-pattern comps`,
      cardAt: '#center', place: 'bottom-in',
      task: 'Click <b>Export ▾</b> to see the options.', wait: () => $('#mExport').classList.contains('open'),
      leave: () => $('#mExport').classList.remove('open') },

    { target: '#b3d', place: 'bottom', title: 'See it on a stage',
      body: 'The 3D view places every screen at its real size in metres, with a person for scale.',
      task: 'Click <b>3D</b>.', wait: () => document.body.classList.contains('mode3d') },

    { target: '#bar3d', cardAt: '#center', place: 'bottom-in', title: '3D preview',
      body: 'Drag to orbit and scroll to zoom. <b>Load content…</b> plays your MASTER render (image or video) on the screens. Curve or turn a screen with <b>3D placement</b> in its properties.',
      task: 'Switch <b>Show</b> to <b>test pattern</b>.', wait: () => PMS.V.mediaKind === 'test' },

    { target: '#bShare', place: 'bottom', title: 'Share with the client',
      body: '<b>Share</b> makes a single <b>client viewer file</b> with this 3D stage that you can send on WhatsApp or email, or a <b>link + QR code</b> once the app is hosted online.<br><br><b>Export → PDF sheets</b> gives the crew an overview plus one sheet per screen with your title block.',
      leave: () => PMS.UI.set3d(false) },

    { place: 'center', title: "You're ready 🎉",
      body: `That's the whole workflow: <b>Import → Check → Fix → Export</b>.<br><br>For a real job, drop your vendor's 1:1 pixel map onto the window. Press <kbd>?</kbd> any time for keyboard shortcuts, and click <b>Tutorial</b> in the top bar to run this tour again.`,
      final: true },
  ];

  function ensureDom() {
    if (hole) return;
    hole = document.createElement('div'); hole.id = 'tourHole'; hole.setAttribute('popover', 'manual');
    card = document.createElement('div'); card.id = 'tourCard'; card.setAttribute('popover', 'manual'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-live', 'polite');
    document.body.append(hole, card);
  }
  const canPopover = () => typeof HTMLElement.prototype.showPopover === 'function';
  function toTop() { // keep above modal dialogs (top layer)
    if (!canPopover()) return;
    [hole, card].forEach((e) => { try { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } catch (err) { /* ignore */ } });
  }

  function start() {
    ensureDom(); active = true; done = false; memo = {};
    if (canPopover()) toTop(); else { hole.style.display = card.style.display = 'block'; }
    go(0);
  }
  function stop() {
    active = false; clearInterval(poll); cancelAnimationFrame(raf);
    const s = steps[i]; if (s && s.leave) s.leave();
    if (canPopover()) { try { hole.hidePopover(); card.hidePopover(); } catch (e) { /* */ } } else { hole.style.display = card.style.display = 'none'; }
    try { localStorage.setItem('pms_tour_done', '1'); } catch (e) { /* */ }
  }
  async function go(n) {
    clearInterval(poll);
    const prev = steps[i]; if (prev && prev.leave && n !== i) prev.leave();
    i = n; const s = steps[i]; if (!s) { stop(); return; }
    done = !s.wait;
    render();
    if (s.enter) { try { await s.enter(); } catch (e) { console.error(e); } }
    setTimeout(toTop, 60); // a dialog may have opened in enter()
    if (s.wait) {
      poll = setInterval(() => {
        if (!active || steps[i] !== s) { clearInterval(poll); return; }
        if (!done && s.wait()) { done = true; render(); clearInterval(poll); setTimeout(() => { if (active && steps[i] === s) go(i + 1); }, 900); }
      }, 200);
    }
    loop();
  }

  function render() {
    const s = steps[i]; const total = steps.length;
    const note = s.note ? s.note() : '';
    card.innerHTML = `
      <div class="tc-top"><span class="tc-n">${i === 0 ? 'Tutorial' : s.final ? 'Finished' : `Step ${i} of ${total - 2}`}</span><button class="tc-x" title="Close tutorial" aria-label="Close tutorial">✕</button></div>
      <div class="tc-bar"><i style="width:${Math.round((i / (total - 1)) * 100)}%"></i></div>
      <h4>${s.title}</h4><div class="tc-body">${s.body}</div>
      ${s.task ? `<div class="tc-task ${done ? 'ok' : ''}"><span>${done ? '✓' : '▶'}</span><div>${done ? 'Done!' : 'Try it: ' + s.task}</div></div>` : ''}
      ${note ? `<div class="tc-note">${note}</div>` : ''}
      <div class="tc-btns">
        ${i > 0 && !s.final ? '<button class="tc-back">Back</button>' : '<span></span>'}
        ${s.final ? `${memo.before && JSON.parse(memo.before).screens.length ? '<button class="tc-restore">Restore my project</button>' : ''}<button class="primary tc-next">Finish</button>`
          : `<button class="${s.task && !done ? '' : 'primary '}tc-next">${s.next || (s.task && !done ? 'Skip' : 'Next')}</button>`}
      </div>`;
    card.querySelector('.tc-x').onclick = stop;
    const nb = card.querySelector('.tc-next'); nb.onclick = () => (s.final ? stop() : go(i + 1));
    const bb = card.querySelector('.tc-back'); if (bb) bb.onclick = () => go(i - 1);
    const rb = card.querySelector('.tc-restore');
    if (rb) rb.onclick = () => { PMS.loadProject(JSON.parse(memo.before)); PMS.emit('load'); PMS.Editor.fit(); PMS.toast('Your project is back'); stop(); };
    position();
  }

  function target() { const s = steps[i]; if (!s || !s.target) return null; const t = typeof s.target === 'function' ? s.target() : $(s.target); return t && t.getClientRects().length ? t : null; }
  function position() {
    if (!active) return;
    const s = steps[i]; const t = target(); const pad = 6; const vw = innerWidth, vh = innerHeight;
    let r;
    if (t) {
      const b = t.getBoundingClientRect();
      r = { x: Math.max(4, b.left - pad), y: Math.max(4, b.top - pad), w: Math.min(vw - 8, b.width + pad * 2), h: Math.min(vh - 8, b.height + pad * 2) };
      Object.assign(hole.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', outlineColor: '' });
    } else Object.assign(hole.style, { left: vw / 2 + 'px', top: vh / 2 + 'px', width: '0px', height: '0px', outlineColor: 'transparent' });
    // optionally park the card somewhere else than next to the spotlight
    if (t && s.cardAt) { const c = $(s.cardAt); if (c && c.getClientRects().length) { const b = c.getBoundingClientRect(); r = { x: b.left, y: b.top, w: b.width, h: b.height }; } }
    const cw = card.offsetWidth, ch = card.offsetHeight, gap = 14; let x, y;
    const place = t ? s.place : 'center';
    if (place === 'center') { x = (vw - cw) / 2; y = (vh - ch) / 2; }
    else if (place === 'bottom') { x = r.x + r.w / 2 - cw / 2; y = r.y + r.h + gap; if (y + ch > vh - 8) y = r.y - ch - gap; }
    else if (place === 'top') { x = r.x + r.w / 2 - cw / 2; y = r.y - ch - gap; if (y < 8) y = r.y + r.h + gap; }
    else if (place === 'right') { x = r.x + r.w + gap; y = r.y + 10; if (x + cw > vw - 8) x = r.x - cw - gap; }
    else if (place === 'left') { x = r.x - cw - gap; y = r.y + 10; if (x < 8) x = r.x + r.w + gap; }
    else if (place === 'bottom-in') { x = r.x + r.w - cw - 16; y = r.y + r.h - ch - 16; }
    x = Math.max(8, Math.min(vw - cw - 8, x)); y = Math.max(8, Math.min(vh - ch - 8, y));
    card.style.left = x + 'px'; card.style.top = y + 'px';
  }
  function loop() { cancelAnimationFrame(raf); const tick = () => { if (!active) return; position(); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); }

  return { start, stop, isActive: () => active };
})();
