#pragma once

#include <Arduino.h>
#include "config.h"

enum class RecordingState : uint8_t {
    IDLE = 0,
    READY = 1,
    RECORDING = 2,
    RECONNECTING = 3,
    FINALIZING = 4,
    COMPLETED = 5,
    ERROR = 6
};

class DeviceControl {
public:
    void begin();
    void update();

    void setLed(bool on);
    bool isLedOn() const { return _ledOn; }

    /**
     * Returns true once per debounced active-LOW button press on GPIO6.
     */
    bool consumeStopButtonPressed();

    RecordingState state() const { return _state; }
    void setState(RecordingState st);
    static const char* stateToString(RecordingState st);

    void logHardwareBootInfo();

private:
    bool _ledOn = false;
    RecordingState _state = RecordingState::IDLE;

    bool _lastRawPressed = false;
    bool _debouncedPressed = false;
    bool _pressLatched = false;
    unsigned long _lastEdgeMs = 0;
};
