# Ambient Pendant Firmware (`firmware/`)

PlatformIO Core CLI project targeting `seeed_xiao_esp32s3` (`espressif32 @ 8.0.0`, Arduino framework, `115200` baud serial monitor).

## Environments

1. **`mic_diagnostic`** (`diag/mic_diag_main.cpp` + `src/microphone.cpp`)
   - Validates INMP441 16 kHz / 32-bit mono left-slot I2S DMA capture, DC removal, gain control, sample rate, RMS, peak, clipping %, invalid/all-zero detection, and RAM/PSRAM availability.
2. **`xiao_esp32s3`** (Production Wi-Fi SoftAP + WebSocket streamer, default)
   - SoftAP: `AmbientPendant-WiFi` (prototype password `pendant123`, configurable via `PENDANT_WIFI_SSID` / `PENDANT_WIFI_PASS`)
   - IP: `192.168.4.1`, HTTP port `80`, WebSocket `/ws`
   - PSRAM bounded circular packet ring (`30 ms` / 480-sample packets, CRC-32 checked, `ACK_CHUNK`, bounded retries, `RESUME_SESSION` disconnect recovery)
   - Controls: `/ws` commands `START_RECORDING`, `STOP_RECORDING`, `GET_STATUS`, `ACK_CHUNK`, `RESUME_SESSION`, `PING`, `STORAGE_CONFIRMED`, plus physical stop button (`GPIO6`) and `600s` auto-stop (`9:30` warning).

## Build & Flash Commands

```powershell
cd firmware
pio run -e mic_diagnostic
pio run -e xiao_esp32s3
pio device list
pio run -e mic_diagnostic -t upload --upload-port COMx
pio device monitor --port COMx --baud 115200
```

If `pio` is not in `PATH`, invoke `& "C:\Espressif\tools\python\Scripts\pio.exe"`.
