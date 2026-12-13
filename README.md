# Frenchie HQ

A mobile-first, installable Progressive Web App (**PWA**) built with **Python (Flask)**, **SQLite**, and **Pillow** for managing daily care, brachycephalic walk safety, weight & vet records, and a photo vault for your two female French Bulldogs.

## Mobile & Phone Support

- **Installable PWA** — Includes `manifest.json`, a root-scoped Service Worker (`sw.js`), and real home-screen icons generated from your photo (`static/icons/`). Add it to your iPhone or Android home screen to launch full-screen like a native app.
- **Native Mobile UX** — Fixed bottom tab bar with safe-area support, large thumb-friendly care buttons, bottom-sheet modals, 16px no-zoom form inputs on iOS, and direct phone camera photo uploads.
- **Same Wi-Fi Phone Access** — Binds to `0.0.0.0:5050` by default and prints your exact local Wi-Fi URL on startup (also accessible via the **Phone** button inside the app).

## Quick Start

```powershell
cd C:\Users\danth\.gemini\antigravity\scratch\frenchie-hq
python app.py
```

1. On your computer: open `http://127.0.0.1:5050`
2. On your phone (same Wi-Fi): open the `http://<your-pc-ip>:5050` URL printed in the terminal
   - **iPhone (Safari):** Tap **Share** → **Add to Home Screen**
   - **Android (Chrome):** Tap **⋮ Menu** → **Install app / Add to Home screen**

> **Windows Firewall note:** If your phone can't reach port `5050` on the first try, allow Python on your Private Wi-Fi network in Windows Defender Firewall.

## Running Tests

```powershell
python -m unittest discover -s tests -v
```
