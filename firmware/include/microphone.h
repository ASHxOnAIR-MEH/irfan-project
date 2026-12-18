#pragma once

#include <Arduino.h>
#include <ESP_I2S.h>
#include "config.h"

enum class MicHealthStatus : uint8_t {
    UNINITIALIZED = 0,
    OK = 1,
    NO_DATA = 2,
    ALL_ZEROS = 3,
    STUCK_HIGH_OR_RAIL = 4
};

struct MicFrameStats {
    size_t sampleCount = 0;
    int32_t rawMin = 0;
    int32_t rawMax = 0;
    int32_t rawFirst[4] = {0, 0, 0, 0};
    int32_t pcmPeak = 0;
    float pcmRms = 0.0f;
    float clippingPercent = 0.0f;
    uint32_t zeroCount = 0;
    uint32_t railCount = 0;
    bool signalValid = false;
    MicHealthStatus health = MicHealthStatus::UNINITIALIZED;
};

class MicrophoneDriver {
public:
    bool begin();
    void end();

    bool isInitialized() const { return _initialized; }
    const char* lastError() const { return _lastError; }

    void setGain(float gain);
    float gain() const { return _gain; }

    void setDcRemovalEnabled(bool enabled);
    bool dcRemovalEnabled() const { return _dcRemoval; }

    void setShiftBits(uint8_t shiftBits);
    uint8_t shiftBits() const { return _shiftBits; }

    void resetFilter();

    /**
     * Reads exactly `maxSamples` (or available block) 32-bit I2S slots via DMA,
     * applies optional DC removal + gain + safe 16-bit saturation, writes PCM into `outPcm`,
     * and computes full diagnostic metrics into `outStats`.
     */
    bool captureBlock(int16_t* outPcm, size_t maxSamples, MicFrameStats& outStats);

    static const char* healthToString(MicHealthStatus st);

private:
    I2SClass _i2s;
    bool _initialized = false;
    const char* _lastError = "";

    float _gain = DEFAULT_MIC_GAIN;
    bool _dcRemoval = DEFAULT_DC_REMOVAL;
    uint8_t _shiftBits = DEFAULT_I2S_SHIFT_BITS;

    float _hpPrevIn = 0.0f;
    float _hpPrevOut = 0.0f;

    int32_t _rawScratch[640] = {0};
};
