# Mobile Testing & Verification Guide

## Expected WAV File Sizes (16,000 Hz · Mono · 16-bit PCM = 32,000 B/s + 44 B Header)

| Duration | Exact WAV File Size |
|---|---|
| 10 seconds | `320,044` bytes |
| 2 minutes (`120 s`) | `3,840,044` bytes |
| 4 minutes (`240 s`) | `7,680,044` bytes |
| 10 minutes (`600 s`) | `19,200,044` bytes |

---

## Step 1 — Local ESP32 Recording Test (`http://192.168.4.1/`)

1. On Android or iPhone, connect Wi-Fi to **`AmbientPendant-WiFi`** with password **`pendant123`**.
2. When prompted *"Internet may not be available"*, choose **Stay connected / Keep Wi-Fi connection**.
3. Open Chrome (Android) or Safari (iPhone) and navigate to **`http://192.168.4.1/`**.
4. Confirm status pill shows **READY** and Microphone shows **READY**.
5. Keep phone screen awake and this tab visible. Tap **Start**:
   - Verify the external **D0 LED turns ON**.
   - Speak continuously during the test (`10 s`, then repeat for `2 min`, `4 min`, and `10 min` verifying the `9:30` warning and `10:00` auto-stop).
6. Stop using either the phone **Stop & Save** button or the physical **D5 push button** (`GPIO6`).
   - Verify **D0 LED turns OFF**, packet loss stays `0`, size matches exact expected bytes (`SIZE VERIFIED`), playback works, and **Download / Save WAV** saves the `.wav` file to your phone.

## Step 2 — Install & Verify Doomsday Mobile PWA

1. While online (or on your Vercel HTTPS deployment URL), open the PWA:
   - **Android Chrome:** Menu (`⋮`) → **Install app**
   - **iPhone Safari:** **Share** → **Add to Home Screen**
2. Open the installed PWA once online so the service worker precaches all assets (`Offline ready` in Settings).
3. Tap **Recordings → Import WAV** and select the downloaded pendant `.wav` file. Verify waveform playback and scrubbing.
4. Put the phone in **Airplane Mode / Offline**, reopen the PWA, and verify the imported recording still plays and seeks cleanly from IndexedDB.
5. Reconnect to normal internet, open **Settings**, paste a restricted **Gemini API key** (`session memory only`), open **Recordings → Analyze with Gemini**, confirm the privacy dialog, and inspect the Malayalam/English report in **Intelligence**.

> **Note on HTTPS Direct Mode vs Universal Fallback:** Modern browsers block `https://` apps from opening insecure `ws://192.168.4.1/ws` WebSockets and isolate cross-origin IndexedDB. Direct Mode activates automatically only in unencrypted `http://` contexts; on HTTPS deployments, always use Universal Fallback (`192.168.4.1 → Download WAV → Import WAV in PWA`).
