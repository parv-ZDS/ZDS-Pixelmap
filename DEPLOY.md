# Deploy ZDS PixelMap Studio (GitHub + Vercel)

It's a static website: plain HTML and JavaScript, with no build step and no server code.

## 1. Put it on GitHub
1. On github.com click **New repository**. Name it **`zds-pixelmap-studio`** and choose Public or Private, then **Create repository**.
2. On the empty repo page click **uploading an existing file**, or **Add file → Upload files**.
3. **Unzip `zds-pixelmap-studio.zip` first.** Then drag the **contents** of the folder onto the page: `index.html`, `js/`, `README.md`, `DEPLOY.md`, `vercel.json`, `.nojekyll`, `.gitignore`.
   GitHub does not unpack a zip you upload, so don't upload the zip itself.
   If the files starting with a dot are hidden in Finder, press `⌘ + Shift + .` to show them. They're optional.
4. Click **Commit changes**.

## 2. Host it on Vercel
1. Go to vercel.com, sign in with GitHub, then **Add New… → Project**.
2. **Import** the `zds-pixelmap-studio` repository. Allow Vercel to access the repo if it asks.
3. Use these settings:
   - **Framework Preset:** Other
   - **Root Directory:** `./`
   - **Build Command:** leave empty (or turn the override on and leave it blank)
   - **Output Directory:** leave empty (the repo root is served)
4. Click **Deploy**. After about 30 seconds you get a link like `https://zds-pixelmap-studio.vercel.app`.

## 3. Updating
Upload the changed files to the GitHub repo (Add file → Upload files → Commit). Vercel redeploys automatically within a minute.
If you change files in `js/`, also raise the `?v=` number on the script tags in `index.html` (e.g. `v=1.9` → `v=2.0`), so everyone's browser loads the new version.

## Good to know
- **Nothing is uploaded to the server.** Pixel maps are processed in each person's browser, and projects autosave in that browser. Use **Save** to keep a `.pxmap.json`.
- **Share → Link + QR** works for everyone once the site is hosted.
- The 3D preview and the QR code load small libraries from esm.sh (a public CDN), so the site needs internet access for those two features.
- **Vercel plans:** the free Hobby plan is meant for personal, non-commercial use. For company use, Vercel asks for a Pro team. A private repo owned by a GitHub organisation also needs a Pro team on Vercel.
- **Custom domain:** in Vercel go to Project → Settings → Domains, e.g. `pixelmap.yourstudio.com`.
