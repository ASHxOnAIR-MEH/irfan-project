# Build & Flashing Guide (Antigravity Integrated Terminal + PlatformIO Core CLI)

Do **not** open Arduino IDE or install a VS Code PlatformIO extension.

## 1. Verify PlatformIO CLI

```powershell
pio --version
# Fallback if not on PATH:
& "C:\Espressif\tools\python\Scripts\pio.exe" --version
```

## 2. Detect the XIAO ESP32-S3 Serial Port

Connect the XIAO ESP32-S3 using a **USB data cable** and run:

```powershell
pio device list
```

Look for `USB Serial Device (COMx)` with Hardware ID `USB VID:PID=303A:1001` or `2886:0056`. Ignore `Standard Serial over Bluetooth link (COMx)` ports.

## 3. Build & Flash Phase 4 Microphone Diagnostic First

```powershell
cd firmware
pio run -e mic_diagnostic -t upload --upload-port COMx
pio device monitor --port COMx --baud 115200
```

Speak clearly into the INMP441 for 5 seconds and verify `RMS`, `Peak`, `Rate=16000 samp/s`, and `FreeRAM` / `PSRAM` report cleanly without `ALL_ZEROS` or `NO_DATA`.

## 4. Build & Flash Production Wi-Fi Firmware

Close any open serial monitor first, then upload `xiao_esp32s3`:

```powershell
pio run -e xiao_esp32s3 -t upload --upload-port COMx
pio device monitor --port COMx --baud 115200
```

## 5. Manual Bootloader Mode (If Upload Fails to Connect)

1. Hold **B** (BOOT).
2. Tap and release **R** (RESET).
3. Release **B** (BOOT).
4. Run `pio device list` again to check if Windows assigned a new COM port, then run `-t upload --upload-port COMx`.
5. Press **R** once after flashing finishes.
