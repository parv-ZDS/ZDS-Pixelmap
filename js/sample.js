'use strict';
/* ============================================================
   Built-in demo pixel map (a made-up stage, no client data).
   Drawn like a real vendor map: 128 px cabinet grid, gradient
   screens, W x H labels, black pillar gaps, transparent background.
   Canvas 6400 x 1792 px.
   ============================================================ */
PMS.SAMPLE = {
  name: 'DEMO stage pixel map.png',
  w: 6400, h: 1792, cab: 128,
  // x, y, w, h, colour, gaps [x,y,w,h] relative
  screens: [
    [0, 384, 384, 1408, '#8a1fd1', []],                                // L01 totem
    [384, 512, 1280, 1280, '#e8590f', [[0, 1024, 256, 256]]],           // L02 wing, pillar bottom-outer
    [1664, 256, 3072, 1536, '#1f5bd1', [[0, 0, 256, 256], [2816, 0, 256, 256]]], // C02 centre, truss corners
    [4736, 512, 1280, 1280, '#e8590f', [[1024, 1024, 256, 256]]],       // R02 wing
    [6016, 384, 384, 1408, '#8a1fd1', []],                              // R01 totem
    [2048, 0, 2304, 256, '#d10f6a', []],                                // C01 header
  ],
};

PMS.makeSampleBlob = () => new Promise((resolve) => {
  const S = PMS.SAMPLE, cv = document.createElement('canvas'); cv.width = S.w; cv.height = S.h;
  const c = cv.getContext('2d');
  const shade = PMS.R.shade;
  S.screens.forEach(([x, y, w, h, col, gaps]) => {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, shade(col, 0.15)); g.addColorStop(1, shade(col, -0.5));
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(255,255,255,0.9)';
    for (let gx = x; gx <= x + w; gx += S.cab) c.fillRect(gx - 1, y, 2, h);
    for (let gy = y; gy <= y + h; gy += S.cab) c.fillRect(x, gy - 1, w, 2);
    c.fillStyle = '#000'; gaps.forEach(([gx, gy, gw, gh]) => c.fillRect(x + gx, y + gy, gw, gh));
    // vendor-style label
    const t = `${w} x ${h}`; const F = Math.min(h * 0.16, w * 0.12);
    c.font = `bold ${F}px Arial`; const tw = c.measureText(t).width;
    c.fillStyle = 'rgba(255,255,255,0.18)'; PMS.R.roundRect(c, x + w / 2 - tw / 2 - F * 0.4, y + h / 2 - F * 0.7, tw + F * 0.8, F * 1.4, F * 0.25); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x + w / 2, y + h / 2);
  });
  cv.toBlob((b) => resolve(b), 'image/png');
});
