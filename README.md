# Ambient Memory Pendant — Wi-Fi Audio Streamer & PWA

Complete wearable voice-capture prototype pairing **Seeed Studio XIAO ESP32-S3 + INMP441 I2S microphone** (`firmware/`) with an installable **Doomsday Next.js Static PWA** (`app/`, `components/`, `services/`, `public/`) deployed at the repository root for Vercel (`outputDirectory: "out"`).

## Repository Layout

- **Repository Root (`app/`, `components/`, `services/`, `types/`, `public/`, `scripts/`, `vercel.json`)** — Next.js 15 + React 19 + TypeScript + Tailwind static PWA (`npm ci && npm run build` → `out/`).
- **`firmware/`** — PlatformIO ESP32-S3 Wi-Fi SoftAP + Binary WebSocket PCM audio streamer (`xiao_esp32s3` + `mic_diagnostic`, no SD card module required).
- **`docs/`** — [WIRING.md](docs/WIRING.md), [FLASHING.md](docs/FLASHING.md), [MOBILE_TESTING.md](docs/MOBILE_TESTING.md), and [TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).
- **`tests/`** — Protocol/WAV verification and automated headless Chrome PWA E2E checks.

## PWA Workflow & Vercel Deployment

1. Import this repository at its root in Vercel using preset **Other** (`vercel.json` runs `npm run build` and publishes `out/`).
2. Open the deployed HTTPS URL on Android Chrome or iPhone Safari (**Share → Add to Home Screen**) once online until **Offline ready** appears.
3. Turn **Mobile Data OFF** briefly, join **`AmbientPendant-WiFi`** (default password **`pendant123`**), stay connected if your phone reports no internet, and open **`http://192.168.4.1/`** to record (or connect directly in the PWA when hosted over HTTP/localhost).
4. Download the WAV (`320,044 B` for `10s`, `3,840,044 B` for `2m`, `7,680,044 B` for `4m`, `19,200,044 B` for `10m`) and tap **Import WAV** inside the PWA. Existing pilot IndexedDB recordings from `ambient-memory` are preserved automatically.
5. Switch back to normal Wi-Fi or mobile data, open **Settings**, enter your personal Google Gemini API key (verify live with **Verify Key with Gemini**; stays in React RAM by default unless you explicitly enable *Remember Key on This Device*), then open **Recordings** → **Analyze with Gemini**. Supports Malayalam, English, and Manglish (`gemini-2.5-flash-lite` default, optional full transcript off by default, Gemini Files API upload for large WAVs).

## Security Notes

- Never commit API keys or `.env` secrets to Git.
- Change prototype SoftAP defaults (`PENDANT_WIFI_SSID` / `PENDANT_WIFI_PASS`) in `firmware/include/config.h` before client handover.
