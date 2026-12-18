# Hardware Wiring Guide — Seeed Studio XIAO ESP32-S3

This Wi-Fi streaming prototype has **no microSD module** and uses **zero SPI/SD storage**.

## Pin Connections

| Component Pin | XIAO ESP32-S3 Pin | GPIO | Configuration & Notes |
|---|---|---|---|
| **INMP441 `VDD`** | `3V3` | Power | **3.3V only — never connect to `5V`** |
| **INMP441 `GND`** | `GND` | Ground | Common ground |
| **INMP441 `L/R`** | `GND` | Ground | Tie `L/R` to `GND` for Left-channel slot output |
| **INMP441 `SCK`** | `D1` | `GPIO2` | `MIC_BCLK` |
| **INMP441 `WS`** | `D3` | `GPIO4` | `MIC_WS` |
| **INMP441 `SD`** | `D4` | `GPIO5` | `MIC_DATA` |
| **Recording LED (+)** | `D0` | `GPIO1` | Connect through a **`220 Ω` resistor** to LED anode; cathode to `GND` (also mirrored automatically on the onboard XIAO LED `GPIO21`, active-LOW) |
| **Stop Push Button** | `D5` | `GPIO6` | Connect switch between `D5` and `GND` (`INPUT_PULLUP`, 50 ms debounce) |

## Additional Checks

- Attach the included **U.FL Wi-Fi antenna** to the XIAO ESP32-S3 before testing Wi-Fi hotspot range.
- **B** (BOOT) and **R** (RESET) on the XIAO PCB are only for flashing/resetting.
- Never wire the stop switch inline with `3V3` or `5V` power.
