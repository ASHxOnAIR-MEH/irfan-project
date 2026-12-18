# Troubleshooting Guide

## Microphone Reports `ALL_ZEROS` or `NO_DATA`
- **All zeros:** Check `INMP441 VDD → 3V3`, `GND → GND`, `L/R → GND`, and `SD → D4 (GPIO5)`. If `L/R` is floating high or wired to `3V3`, the mic transmits in the Right I2S slot while firmware reads Left slot, producing `0`.
- **`NO_DATA` (0 bytes read):** Check `SCK → D1 (GPIO2)` and `WS → D3 (GPIO4)`.
- **Low audio / distortion:** Connect Serial Monitor (`115200`) on `mic_diagnostic` or `xiao_esp32s3` and adjust `gain=1.5` or `shift=13` / `14` (avoid `gain > 4.0`).

## Cannot Connect to `http://192.168.4.1/`
- Confirm the U.FL Wi-Fi antenna is snapped onto the XIAO ESP32-S3.
- Turn **off mobile data temporarily** or accept **Stay connected without internet** on Android/iOS so the phone doesn't silently route `192.168.4.1` over LTE/5G.
- Check serial output at `115200` baud (`status` command) to confirm `[WiFi] SoftAP Ready`.

## Direct Mode Blocked Inside Vercel HTTPS PWA
- **Expected browser security:** Browsers forbid Mixed Content (`https://...` -> `ws://192.168.4.1/ws`). Tap **Open Pendant Controls (`192.168.4.1`)**, download the `.wav`, return to the PWA, and tap **Recordings → Import WAV**.

## Upload / Serial Port Issues
- Ensure `pio device list` shows `USB VID:PID=303A:1001` (not Bluetooth `BTHENUM` COM ports).
- Close all open terminal serial monitors before flashing.
- Hold **B**, tap **R**, release **B**, re-check `pio device list`, and re-upload.

## Gemini Analysis Fails
- Keep audio playback intact (WAV storage in IndexedDB is completely independent of Gemini).
- Ensure phone switched off `AmbientPendant-WiFi` back onto normal Wi-Fi or mobile data with internet access.
- Verify the pasted API key in **Settings** has Generative Language API access and isn't expired/quota-exhausted.
