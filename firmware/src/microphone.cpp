#include "microphone.h"
#include <math.h>
#include <stdlib.h>
#include <driver/gpio.h>

const char* MicrophoneDriver::healthToString(MicHealthStatus st) {
    switch (st) {
        case MicHealthStatus::OK: return "OK";
        case MicHealthStatus::NO_DATA: return "NO_DATA";
        case MicHealthStatus::ALL_ZEROS: return "ALL_ZEROS";
        case MicHealthStatus::STUCK_HIGH_OR_RAIL: return "INVALID_PATTERN";
        default: return "UNINITIALIZED";
    }
}

void MicrophoneDriver::setGain(float gain) {
    if (gain < 0.1f) gain = 0.1f;
    if (gain > 8.0f) gain = 8.0f;
    _gain = gain;
}

void MicrophoneDriver::setDcRemovalEnabled(bool enabled) {
    _dcRemoval = enabled;
}

void MicrophoneDriver::setShiftBits(uint8_t shiftBits) {
    if (shiftBits < 8) shiftBits = 8;
    if (shiftBits > 20) shiftBits = 20;
    _shiftBits = shiftBits;
}

void MicrophoneDriver::resetFilter() {
    _hpPrevIn = 0.0f;
    _hpPrevOut = 0.0f;
}

bool MicrophoneDriver::begin() {
    end();
    resetFilter();

    _i2s.setPins(MIC_BCLK, MIC_WS, -1, MIC_DATA);
    if (!_i2s.begin(
            I2S_MODE_STD,
            AUDIO_SAMPLE_RATE,
            I2S_DATA_BIT_WIDTH_32BIT,
            I2S_SLOT_MODE_MONO,
            I2S_STD_SLOT_LEFT)) {
        _initialized = false;
        _lastError = "I2S STD 32-bit mono-left begin() failed (check GPIO2, GPIO4, GPIO5)";
        return false;
    }

    // Pull down MIC_DATA weakly (~45k) so an unplugged/tri-stated SD wire reads 0 instead of floating crosstalk
    gpio_set_pull_mode(static_cast<gpio_num_t>(MIC_DATA), GPIO_PULLDOWN_ONLY);

    // Flush initial DMA startup transient frames (~150 ms)
    int32_t warm[256];
    for (int i = 0; i < 10; i++) {
        _i2s.readBytes(reinterpret_cast<char*>(warm), sizeof(warm));
    }

    _initialized = true;
    _lastError = "";
    return true;
}

void MicrophoneDriver::end() {
    if (_initialized) {
        _i2s.end();
        _initialized = false;
    }
}

bool MicrophoneDriver::captureBlock(int16_t* outPcm, size_t maxSamples, MicFrameStats& outStats) {
    outStats = MicFrameStats{};
    if (!_initialized || outPcm == nullptr || maxSamples == 0) {
        outStats.health = MicHealthStatus::UNINITIALIZED;
        return false;
    }

    size_t remaining = maxSamples;
    size_t totalReadSamples = 0;
    int32_t rMin = INT32_MAX;
    int32_t rMax = INT32_MIN;
    int64_t sumSq = 0;
    int32_t peak = 0;
    uint32_t zeros = 0;
    uint32_t clipped = 0;
    uint32_t rails = 0;
    int32_t prevRaw = 0;
    bool allSameRaw = true;

    while (remaining > 0) {
        const size_t chunkSamples = (remaining > 640) ? 640 : remaining;
        const size_t wantBytes = chunkSamples * sizeof(int32_t);
        const size_t gotBytes = _i2s.readBytes(reinterpret_cast<char*>(_rawScratch), wantBytes);
        const size_t gotSamples = gotBytes / sizeof(int32_t);

        if (gotSamples == 0) {
            outStats.health = MicHealthStatus::NO_DATA;
            _lastError = "I2S readBytes returned 0 samples (check BCLK/WS wiring)";
            return false;
        }

        for (size_t i = 0; i < gotSamples; i++) {
            const int32_t raw = _rawScratch[i];
            if (totalReadSamples + i < 4) {
                outStats.rawFirst[totalReadSamples + i] = raw;
            }
            if (totalReadSamples == 0 && i == 0) {
                prevRaw = raw;
            } else if (raw != prevRaw) {
                allSameRaw = false;
            }

            if (raw < rMin) rMin = raw;
            if (raw > rMax) rMax = raw;
            if (raw == 0) zeros++;
            if (raw == -1 || raw == INT32_MAX || raw == INT32_MIN) rails++;

            // Extract signed 24-bit microphone word positioned cleanly into 16-bit audio range
            float x = static_cast<float>(raw >> _shiftBits);
            if (_dcRemoval) {
                const float y = x - _hpPrevIn + (DC_FILTER_ALPHA * _hpPrevOut);
                _hpPrevIn = x;
                _hpPrevOut = y;
                x = y;
            }

            x *= _gain;

            int32_t rounded = static_cast<int32_t>(lroundf(x));
            if (rounded >= 32767) {
                rounded = 32767;
                clipped++;
            } else if (rounded <= -32768) {
                rounded = -32768;
                clipped++;
            }

            const int16_t pcm16 = static_cast<int16_t>(rounded);
            outPcm[totalReadSamples + i] = pcm16;

            const int32_t absVal = abs(static_cast<int32_t>(pcm16));
            if (absVal > peak) peak = absVal;
            sumSq += static_cast<int64_t>(pcm16) * static_cast<int64_t>(pcm16);
        }

        totalReadSamples += gotSamples;
        remaining -= gotSamples;

        if (gotSamples < chunkSamples) {
            break;
        }
    }

    outStats.sampleCount = totalReadSamples;
    outStats.rawMin = rMin;
    outStats.rawMax = rMax;
    outStats.pcmPeak = peak;
    outStats.pcmRms = totalReadSamples > 0
        ? sqrtf(static_cast<float>(sumSq) / static_cast<float>(totalReadSamples))
        : 0.0f;
    outStats.clippingPercent = totalReadSamples > 0
        ? (100.0f * static_cast<float>(clipped)) / static_cast<float>(totalReadSamples)
        : 0.0f;
    outStats.zeroCount = zeros;
    outStats.railCount = rails;

    // INMP441 only drives 24 MSBs and tri-states bits [7:0]; noisy non-zero LSB patterns with excessive clipping signal a disconnected/floating wire
    uint32_t garbageLsbCount = 0;
    for (size_t i = 0; i < totalReadSamples && i < 64; i++) {
        const uint8_t lsb = static_cast<uint8_t>(_rawScratch[i] & 0xFF);
        if (lsb != 0x00 && lsb != 0xFF) {
            garbageLsbCount++;
        }
    }

    if (zeros == totalReadSamples) {
        outStats.health = MicHealthStatus::ALL_ZEROS;
        outStats.signalValid = false;
        _lastError = "All captured I2S samples are zero (check INMP441 VDD=3V3, GND, L/R=GND, SD=GPIO5)";
    } else if (rails == totalReadSamples || (allSameRaw && totalReadSamples >= 16) ||
               (outStats.clippingPercent > 5.0f && garbageLsbCount > 16)) {
        outStats.health = MicHealthStatus::STUCK_HIGH_OR_RAIL;
        outStats.signalValid = false;
        _lastError = "Invalid constant/floating I2S sample pattern detected (check SD=GPIO5, SCK=GPIO2, WS=GPIO4, 3V3, GND)";
    } else {
        outStats.health = MicHealthStatus::OK;
        outStats.signalValid = true;
        _lastError = "";
    }

    return true;
}
