# Ambient Memory Pendant PWA

This Next.js App Router project exports a static site. Run `npm ci` and `npm run build` to rebuild. Upload the entire `out` directory to the root of an HTTPS static site. Open it online once and wait for Offline ready before testing offline. The deployed app needs no Node server, laptop, tunnel, or backend.

In Vercel, import this repository at its root. Use the Other framework preset to publish the static export. The build command and `out` directory are defined in `vercel.json`.

For hardware setup, see the [pendant firmware project](https://github.com/ASHxOnAIR-MEH/PENDENT-FINAL-/tree/main/firmware). Join AmbientPendant-WiFi on the phone and stay connected if it reports no internet. Open Pendant Controls, start recording, use the physical stop switch, download the completed WAV, and import it into Recordings. The original stays on microSD. Clearing site data removes the phone copies.

The new UI retains libraries created by the Next.js PWA on the same origin. The retired Vite prototype uses a separate library. Export its WAVs before switching and import them into this PWA.

For Gemini, reconnect the phone to the internet and enter your personal key using Gemini settings. The key remains in memory for this page session and is accessible to the browser during use. Audio is sent to Google only after confirmation. The default model can be changed in settings. The 12 MiB WAV limit applies only to Gemini analysis. Successful reports remain on the device and can be viewed offline.

The default uses Gemini 3.5 Flash-Lite with minimal thinking and a concise report, notes, and tasks. Enable the full transcript only when needed. Gemini receives the complete selected WAV in either mode.
