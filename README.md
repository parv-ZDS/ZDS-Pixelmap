# ZDS PixelMap Studio v1

Turn an LED pixel map into a ready-to-use After Effects project. Screens and black gaps are detected automatically.

## Open it
Double-click **`index.html`**. It opens in Chrome, Edge or Safari, with no install and no server needed.
Everything runs on your computer and nothing is uploaded. The only exceptions are the 3D preview and the QR code, which load small libraries from the internet the first time.

## Try it first
Click **▶ Tutorial** in the top bar for a 3-minute hands-on tour with a demo stage (it also starts by itself the first time you open the app).

## Workflow
1. **Import map**: drop a pixel-map PNG/JPG onto the window.
   - **1:1 native maps** with cabinet grid lines are measured **exactly**, using the cabinet grid.
   - Flat-colour maps and scaled screenshots are traced pixel by pixel, which is *approximate*. Always check the result.
   - Coloured blocks become screens. **Black areas inside a screen become locked black gaps.**
2. **Check**: the *Checks* tab lists overlaps, off-canvas screens, part-cabinet sizes, broken mirror pairs and duplicate names. Click an item to select the screens involved.
3. **Fix / build**:
   - Select, move (snaps to edges), resize (snaps to whole cabinets), Alt-drag to duplicate.
   - **Paint gaps (B)**: click-drag over cabinets to mark or unmark black gaps.
   - **Mirror / Live symmetry**: edits copy to the mirror twin on the other side of the axis.
   - **Add display ↑ ↓ ← →**, **Clone**, **Copy / Paste props**, **Draw (R)** new screens.
   - **Panel library**: size screens in pixels, panels or metres, and add your own panels ("★ My panels").
   - **Auto-name**: L01… / R01… / C01…, with mirror pairs sharing a number.
4. **Export ▾**
   - **AE package (.zip)**: the `.jsx` builder, the 1:1 house-style pixel map PNG, the 1:1 test pattern PNG, the project file and a README.
   - In After Effects: **File ▸ Scripts ▸ Run Script File…** and pick the `.jsx`, with the PNGs in the same folder. It builds:
     - `00_MASTER`: the full canvas, with every screen at its exact X/Y and the pixel map as a guide layer that doesn't render.
     - `01_SCREENS`: one comp per screen, with the black gap solids **locked on top**.
     - `02_CONTENT (work here)`: where designers animate, with the pixel map and red gap guides (neither renders).
     - `03_TEST_PATTERNS`: a test comp per screen, plus a test MASTER.
   - Also available: pixel map PNG, test pattern PNG, **PDF sheets** (overview + one sheet per screen with title block → Print → Save as PDF), project JSON.
5. **3D**: a stage preview with real panel sizes. Per-screen *3D placement* lets you move, turn and curve screens (arc °). You can show the pixel map, the test pattern, or load your MASTER render (image or video).
6. **Share**:
   - **Client viewer (.html)**: a single file with the 3D stage, to send by WhatsApp or email.
   - **Link + QR**: works for anyone once this folder is hosted on a web server. When opened from a local file, the link only works on this computer.

## Style
**Style tab**:
- Skins (saved styles): fill (gradient/solid), grid lines, border, background.
- Labels: resolution, name, metres, pitch, cabinets.
- Logo on screens: upload it under *Project ▸ Title block*.
- Cabinet numbering: 01…, A1…, or port P1-01… with the snake data route, gaps skipped.

**Project tab**: canvas, mirror axis, fps, duration, comp name pattern (`{event}_{name}_{w}x{h}`), safety margin (spread screens apart by N px), title block, panel library.

## Keyboard
V select · B paint gaps · R draw · H / Space pan · M magnet · F fit · G show imported map · T test-pattern preview · arrows nudge (Shift ×10, Alt one cabinet) · ⌘/Ctrl+D clone · ⌘/Ctrl+C/V copy/paste properties · ⌘/Ctrl+Z undo · ⌘/Ctrl+S save · ? help

## Files
`index.html` (UI) · `js/state.js` (data, panels, skins, symmetry, checks) · `js/detect.js` (auto-detect) · `js/render.js` (map + test pattern drawing) · `js/editor.js` (2D canvas) · `js/export.js` (PNG/ZIP/JSX/PDF) · `js/view3d.js` (3D, share) · `js/ui.js` (panels, dialogs)

Your work autosaves in this browser. Use **Save** to keep a `.pxmap.json` file you can share or reopen.
