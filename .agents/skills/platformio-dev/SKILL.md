---
name: platformio-dev
description: Build, upload, detect USB ports, monitor serial output, and recover bootloader mode for the Seeed Studio XIAO ESP32-S3 firmware using PlatformIO Core CLI in Windows PowerShell.
---

# PlatformIO Core CLI Development Guide (Seeed Studio XIAO ESP32-S3)

Use Antigravity's integrated PowerShell terminal and PlatformIO Core CLI directly (`pio`, or `& "C:\Espressif\tools\python\Scripts\pio.exe"` if missing from `PATH`). Never invoke Arduino IDE or require a separate VS Code PlatformIO extension.

## 1. Environments (`firmware/platformio.ini`)
- `mic_diagnostic`: Independent INMP441 I2S microphone diagnostic firmware (Phase 4 verification).
- `xiao_esp32s3`: Full Wi-Fi SoftAP + WebSocket audio streamer + embedded web recorder UI (default environment).

## 2. Build Commands
From `firmware/`:
```powershell
pio run -e mic_diagnostic
pio run -e xiao_esp32s3
```

## 3. Detecting Connected USB Port (Ignore Bluetooth COM Ports)
```powershell
pio device list
```
Identify the entry whose Hardware ID contains `USB VID:PID=303A:1001` or `2886:0056` (`USB Serial Device (COMx)`), and ignore `Standard Serial over Bluetooth link (COMx)`.

## 4. Flashing Firmware
Close any active serial monitor holding `COMx` before uploading:
```powershell
pio run -e mic_diagnostic -t upload --upload-port COMx
pio run -e xiao_esp32s3 -t upload --upload-port COMx
```

## 5. Serial Monitor (115200 baud)
```powershell
pio device monitor --port COMx --baud 115200
```
Note for Python `pyserial` scripts on ESP32-S3 native USB-Serial/JTAG: initialize `Serial()` with `dtr = False` and `rts = False` before calling `.open()` so opening the port does not inadvertently pull reset lines.

## 6. USB Bootloader Mode Recovery
If upload cannot connect:
1. Verify a USB **data** cable is used (not charge-only) and close other programs locking `COMx`.
2. Hold the **B** (BOOT) button on the XIAO ESP32-S3, tap and release **R** (RESET), then release **B**.
3. Re-run `pio device list` to confirm the bootloader COM port (which may have renumbered), then re-run `-t upload --upload-port COMx`.
4. After flashing from manual bootloader mode, tap **R** once to exit bootloader mode.
