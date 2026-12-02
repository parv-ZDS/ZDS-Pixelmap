'use strict';
/* ============================================================
   3D stage preview (three.js from CDN), curved screens,
   client share link + QR, standalone client viewer file.
   ============================================================ */
PMS.V = {};
PMS.V.THREE_URL = 'https://esm.sh/three@0.170.0';
PMS.V.load = async () => {
  if (PMS.V.lib) return PMS.V.lib;
  const THREE = await import(PMS.V.THREE_URL);
  const { OrbitControls } = await import(PMS.V.THREE_URL + '/examples/jsm/controls/OrbitControls.js');
  return (PMS.V.lib = { THREE, OrbitControls });
};

/** Scene data: everything the 3D view needs, no PMS dependency. */
PMS.V.sceneData = (p) => ({
  event: p.event, canvas: [p.canvas.w, p.canvas.h], axis: p.axis,
  screens: p.screens.map((s) => ({ name: s.name, x: s.x, y: s.y, w: s.w, h: s.h, mx: s.mmW / s.cabW, my: s.mmH / s.cabH, gaps: PMS.gapRects(s), d3: s.d3 })),
});

/* Standalone scene builder — also copied verbatim into the client viewer file. */
PMS.V.sceneFn = function (container, data, THREE, OrbitControls, media) {
  const W = data.canvas[0], H = data.canvas[1];
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.innerHTML = ''; container.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x06080c); scene.fog = new THREE.Fog(0x06080c, 40, 140);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0x8899bb, 0x111111, 0.6));
  // texture canvas (content + black gaps)
  const k = Math.min(1, 4096 / W, 4096 / H);
  const tc = document.createElement('canvas'); tc.width = Math.max(1, Math.round(W * k)); tc.height = Math.max(1, Math.round(H * k));
  const tctx = tc.getContext('2d');
  const tex = new THREE.CanvasTexture(tc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  let cur = media;
  function paintTex() {
    tctx.fillStyle = '#000'; tctx.fillRect(0, 0, tc.width, tc.height);
    if (cur && cur.el) { try { tctx.drawImage(cur.el, 0, 0, tc.width, tc.height); } catch (e) { /* not ready */ } }
    tctx.fillStyle = '#000';
    data.screens.forEach((s) => s.gaps.forEach((g) => tctx.fillRect((s.x + g[0]) * k, (s.y + g[1]) * k, g[2] * k, g[3] * k)));
    tex.needsUpdate = true;
  }
  paintTex();
  // floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const grid = new THREE.GridHelper(200, 200, 0x1d2430, 0x141922); grid.position.y = 0.002; scene.add(grid);
  // screens
  const group = new THREE.Group(); scene.add(group);
  const box = new THREE.Box3();
  data.screens.forEach((s) => {
    const wM = s.w * s.mx / 1000, hM = s.h * s.my / 1000, d = s.d3 || {};
    const A = (d.curve || 0) * Math.PI / 180, seg = Math.abs(A) > 1e-4 ? 48 : 1;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const u = i / seg; let x, z;
      if (seg === 1) { x = (u - 0.5) * wM; z = 0; } else { const R = wM / A, t = (u - 0.5) * A; x = R * Math.sin(t); z = R * (1 - Math.cos(t)); }
      for (let j = 0; j <= 1; j++) { pos.push(x, j * hM, z); uv.push((s.x + u * s.w) / W, 1 - (s.y + (1 - j) * s.h) / H); }
    }
    for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide }));
    const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x15181e, side: THREE.BackSide }));
    const g = new THREE.Group(); g.add(mesh, back);
    g.position.set((s.x + s.w / 2 - data.axis) * s.mx / 1000 + (d.dx || 0), (H - (s.y + s.h)) * s.my / 1000 + (d.dy || 0), d.dz || 0);
    g.rotation.y = -(d.yaw || 0) * Math.PI / 180;
    group.add(g); box.expandByObject(g);
  });
  // a 1.8 m person for scale
  const person = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.36, 4, 12), new THREE.MeshStandardMaterial({ color: 0x3a4250 }));
  const ctr = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  person.position.set(ctr.x + size.x * 0.12, 0.9, Math.max(3, size.x * 0.12)); scene.add(person);
  scene.add(new THREE.DirectionalLight(0xffffff, 0.6));
  function resize() { const w = container.clientWidth || 800, h = container.clientHeight || 500; renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / h; camera.updateProjectionMatrix(); }
  function home() {
    const tv = Math.tan((45 * Math.PI) / 360);
    const dist = Math.max(size.x / (2 * tv * camera.aspect), size.y / (2 * tv)) * 1.12 + size.z;
    camera.position.set(ctr.x, Math.max(1.7, ctr.y * 0.7), dist); controls.target.set(ctr.x, ctr.y, 0); controls.update();
  }
  resize(); home();
  const ro = new ResizeObserver(resize); ro.observe(container);
  let alive = true;
  (function loop() { if (!alive) return; requestAnimationFrame(loop); if (cur && cur.type === 'video') paintTex(); controls.update(); renderer.render(scene, camera); })();
  return {
    setMedia(m) { cur = m; paintTex(); },
    home,
    snapshot() { return renderer.domElement.toDataURL('image/png'); },
    dispose() { alive = false; ro.disconnect(); renderer.dispose(); container.innerHTML = ''; },
  };
};

/* ---------- App integration ---------- */
PMS.V.view = null; PMS.V.mediaKind = 'map';
PMS.V.makeMedia = (kind) => {
  const p = PMS.state.project;
  if (kind === 'test') return { type: 'canvas', el: PMS.R.renderScaled(p, 'test', 4096, 4096) };
  if (kind === 'content' && PMS.V.content) return PMS.V.content;
  return { type: 'canvas', el: PMS.R.renderScaled(p, 'map', 4096, 4096) };
};
PMS.V.open = async (container, status) => {
  try {
    status && status('Loading 3D engine…');
    const { THREE, OrbitControls } = await PMS.V.load();
    if (PMS.V.view) PMS.V.view.dispose();
    PMS.V.view = PMS.V.sceneFn(container, PMS.V.sceneData(PMS.state.project), THREE, OrbitControls, PMS.V.makeMedia(PMS.V.mediaKind));
    status && status('');
  } catch (e) {
    console.error(e);
    status && status('3D preview needs an internet connection the first time (it loads three.js). ' + e.message);
  }
};
PMS.V.close = () => { if (PMS.V.view) { PMS.V.view.dispose(); PMS.V.view = null; } };
PMS.V.setKind = (kind) => { PMS.V.mediaKind = kind; if (PMS.V.view) PMS.V.view.setMedia(PMS.V.makeMedia(kind)); };
PMS.V.loadContent = (file) => {
  const url = URL.createObjectURL(file);
  if (file.type.startsWith('video')) {
    const v = document.createElement('video'); v.src = url; v.loop = true; v.muted = true; v.playsInline = true; v.play();
    PMS.V.content = { type: 'video', el: v };
  } else { const im = new Image(); im.onload = () => PMS.V.view && PMS.V.view.setMedia(PMS.V.content); im.src = url; PMS.V.content = { type: 'image', el: im }; }
  PMS.V.setKind('content');
};

/* ---------- Share link (project in the URL hash) + QR ---------- */
const b64u = (bytes) => { let s = ''; bytes.forEach((b) => (s += String.fromCharCode(b))); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); };
PMS.V.encode = async (obj) => {
  const cs = new CompressionStream('deflate'); const w = cs.writable.getWriter(); w.write(new TextEncoder().encode(JSON.stringify(obj))); w.close();
  return b64u(new Uint8Array(await new Response(cs.readable).arrayBuffer()));
};
PMS.V.decode = async (str) => {
  const ds = new DecompressionStream('deflate'); const w = ds.writable.getWriter(); w.write(unb64u(str)); w.close();
  return JSON.parse(await new Response(ds.readable).text());
};
PMS.V.shareLink = async () => {
  const p = PMS.clone(PMS.state.project); p.titleBlock.logo = null;
  return location.href.split('#')[0] + '#view=' + (await PMS.V.encode(p));
};
PMS.V.qr = async (text) => {
  const mod = await import('https://esm.sh/qrcode-generator@1.4.4');
  const qrcode = mod.default || mod;
  const q = qrcode(0, 'L'); q.addData(text); q.make();
  return q.createDataURL(4, 4);
};

/* ---------- Standalone client viewer (.html) ---------- */
PMS.V.clientFile = () => {
  const p = PMS.state.project;
  const media = PMS.V.mediaKind === 'test' ? PMS.R.renderScaled(p, 'test', 4096, 4096) : PMS.V.mediaKind === 'content' && PMS.V.content && PMS.V.content.type === 'image'
    ? (() => { const c = document.createElement('canvas'); const el = PMS.V.content.el; const k = Math.min(1, 4096 / el.width); c.width = el.width * k; c.height = el.height * k; c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); return c; })()
    : PMS.R.renderScaled(p, 'map', 4096, 4096);
  const img = media.toDataURL('image/jpeg', 0.9);
  const data = PMS.V.sceneData(p);
  const esc = (s) => String(s).replace(/</g, '&lt;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.event)} — Stage preview</title>
<style>html,body{margin:0;height:100%;background:#06080c;color:#fff;font:14px Arial,sans-serif}#v{position:fixed;inset:0}
.hd{position:fixed;left:16px;top:14px;z-index:2;background:rgba(0,0,0,.5);padding:10px 14px;border-radius:8px}.hd b{font-size:16px}
.ft{position:fixed;left:16px;bottom:14px;z-index:2;opacity:.7;font-size:12px}</style></head><body>
<div id="v"></div><div class="hd"><b>${esc(p.event)}</b><br>${esc(p.titleBlock.company || '')} · ${esc(p.revision)} · ${p.screens.length} LED screens</div>
<div class="ft">Drag to orbit · scroll to zoom · right-drag to pan</div>
<script type="module">
import * as THREE from '${PMS.V.THREE_URL}';
import { OrbitControls } from '${PMS.V.THREE_URL}/examples/jsm/controls/OrbitControls.js';
const data = ${JSON.stringify(data)};
const sceneFn = ${PMS.V.sceneFn.toString()};
const im = new Image(); im.onload = () => sceneFn(document.getElementById('v'), data, THREE, OrbitControls, { type: 'image', el: im });
im.src = '${img}';
</script></body></html>`;
  PMS.X.download(new Blob([html], { type: 'text/html' }), PMS.X.safe(p.event) + '_stage_preview.html');
};
