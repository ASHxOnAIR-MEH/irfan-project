#include "deviceControl.h"
#include <esp_system.h>

void DeviceControl::begin() {
    pinMode(RECORD_LED, OUTPUT);
    pinMode(BUILTIN_RECORD_LED, OUTPUT);
    setLed(false);

    pinMode(STOP_BUTTON, INPUT_PULLUP);
    delay(5);

    const bool rawPressed = (digitalRead(STOP_BUTTON) == LOW);
    _lastRawPressed = rawPressed;
    _debouncedPressed = rawPressed;
    _pressLatched = false;
    _lastEdgeMs = millis();

    _state = RecordingState::IDLE;
}

void DeviceControl::update() {
    const bool rawPressed = (digitalRead(STOP_BUTTON) == LOW);
    const unsigned long now = millis();

    if (rawPressed != _lastRawPressed) {
        _lastRawPressed = rawPressed;
        _lastEdgeMs = now;
    }

    if ((now - _lastEdgeMs) >= STOP_BUTTON_DEBOUNCE_MS) {
        if (rawPressed != _debouncedPressed) {
            _debouncedPressed = rawPressed;
            if (_debouncedPressed) {
                _pressLatched = true;
                Serial.printf("[CTRL] Debounced physical stop button pressed on GPIO%d\n", STOP_BUTTON);
            }
        }
    }
}

void DeviceControl::setLed(bool on) {
    _ledOn = on;
    digitalWrite(RECORD_LED, on ? HIGH : LOW);
    // Built-in XIAO ESP32-S3 user LED on GPIO21 is active-LOW (LOW = ON, HIGH = OFF)
    digitalWrite(BUILTIN_RECORD_LED, on ? LOW : HIGH);
}

bool DeviceControl::consumeStopButtonPressed() {
    if (_pressLatched) {
        _pressLatched = false;
        return true;
    }
    return false;
}

void DeviceControl::setState(RecordingState st) {
    _state = st;
}

const char* DeviceControl::stateToString(RecordingState st) {
    switch (st) {
        case RecordingState::IDLE: return "IDLE";
        case RecordingState::READY: return "READY";
        case RecordingState::RECORDING: return "RECORDING";
        case RecordingState::RECONNECTING: return "RECONNECTING";
        case RecordingState::FINALIZING: return "FINALIZING";
        case RecordingState::COMPLETED: return "COMPLETED";
        case RecordingState::ERROR: return "ERROR";
        default: return "IDLE";
    }
}

void DeviceControl::logHardwareBootInfo() {
    Serial.printf("[HW] Chip: %s Rev %d | CPU: %lu MHz | Cores: %d | ResetReason: %d\n",
        ESP.getChipModel(),
        ESP.getChipRevision(),
        static_cast<unsigned long>(ESP.getCpuFreqMHz()),
        ESP.getChipCores(),
        static_cast<int>(esp_reset_reason()));
    Serial.printf("[HW] Flash Size: %lu bytes | Free Heap: %lu / %lu bytes\n",
        static_cast<unsigned long>(ESP.getFlashChipSize()),
        static_cast<unsigned long>(ESP.getFreeHeap()),
        static_cast<unsigned long>(ESP.getHeapSize()));
    Serial.printf("[HW] PSRAM Supported: %s | PSRAM Total: %lu bytes | PSRAM Free: %lu bytes\n",
        psramFound() ? "YES" : "NO",
        static_cast<unsigned long>(ESP.getPsramSize()),
        static_cast<unsigned long>(ESP.getFreePsram()));
    Serial.printf("[HW] GPIOs -> BCLK=%d WS=%d SD=%d LED=%d BuiltinLED=%d(active-LOW) STOP_BTN=%d (INPUT_PULLUP)\n",
        MIC_BCLK, MIC_WS, MIC_DATA, RECORD_LED, BUILTIN_RECORD_LED, STOP_BUTTON);
}
