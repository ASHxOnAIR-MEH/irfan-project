/**
 * Phase 4 — Independent INMP441 Microphone Diagnostic Firmware
 * Target: Seeed Studio XIAO ESP32-S3 (pio run -e mic_diagnostic)
 */
#include <Arduino.h>
#include <esp_heap_caps.h>
#include "config.h"
#include "microphone.h"

static MicrophoneDriver mic;
static int16_t blockPcm[PACKET_SAMPLES]; // 480 samples = 30 ms

static uint32_t windowSamples = 0;
static uint32_t windowStartMs = 0;
static uint32_t windowClipCount = 0;
static uint32_t windowZeroCount = 0;
static uint32_t windowRailCount = 0;
static int32_t windowPeak = 0;
static double windowSumSq = 0.0;
static int32_t lastRaw[4] = {0, 0, 0, 0};
static int32_t windowRawMin = INT32_MAX;
static int32_t windowRawMax = INT32_MIN;
static uint32_t windowInvalidBlocks = 0;
static MicHealthStatus lastHealth = MicHealthStatus::UNINITIALIZED;

static void printMemoryStats() {
    Serial.printf(
        "[MEM] Flash: %lu B | Free Heap: %lu B | PSRAM Total: %lu B | PSRAM Free: %lu B\n",
        static_cast<unsigned long>(ESP.getFlashChipSize()),
        static_cast<unsigned long>(ESP.getFreeHeap()),
        static_cast<unsigned long>(ESP.getPsramSize()),
        static_cast<unsigned long>(ESP.getFreePsram())
    );
}

static void printHelp() {
    Serial.println("[DIAG-CMD] Commands: gain=<0.5..4.0> | dc=<0|1> | shift=<12..18> | mem | help");
}

static void handleSerialCmd() {
    if (!Serial.available()) return;
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    if (cmd.length() == 0) return;

    if (cmd.startsWith("gain=")) {
        const float g = cmd.substring(5).toFloat();
        mic.setGain(g);
        Serial.printf("[DIAG] Gain set to %.2fx\n", mic.gain());
    } else if (cmd.startsWith("dc=")) {
        const bool en = cmd.substring(3).toInt() != 0;
        mic.setDcRemovalEnabled(en);
        Serial.printf("[DIAG] DC removal %s\n", mic.dcRemovalEnabled() ? "ON" : "OFF");
    } else if (cmd.startsWith("shift=")) {
        const int s = cmd.substring(6).toInt();
        mic.setShiftBits(static_cast<uint8_t>(s));
        Serial.printf("[DIAG] Bit-shift set to >>%u\n", mic.shiftBits());
    } else if (cmd.equalsIgnoreCase("mem")) {
        printMemoryStats();
    } else {
        printHelp();
    }
}

void setup() {
    Serial.begin(115200);
    const unsigned long waitStart = millis();
    while (!Serial && (millis() - waitStart) < 2500) {
        delay(10);
    }

    Serial.println("\n========================================================");
    Serial.println(" Phase 4: Independent INMP441 Microphone Diagnostic");
    Serial.println("========================================================");
    Serial.printf("Pins -> BCLK=GPIO%d, WS=GPIO%d, SD=GPIO%d, L/R=GND\n", MIC_BCLK, MIC_WS, MIC_DATA);
    Serial.printf("Format -> %lu Hz | %u-bit signed PCM | Mono Left | DMA 32-bit slots\n",
        static_cast<unsigned long>(AUDIO_SAMPLE_RATE), AUDIO_BITS_PER_SAMPLE);
    printMemoryStats();

    if (mic.begin()) {
        Serial.printf("[MIC] INIT=OK (Gain=%.2fx, DC_Removal=%s, Shift=>>%u)\n",
            mic.gain(), mic.dcRemovalEnabled() ? "ON" : "OFF", mic.shiftBits());
    } else {
        Serial.printf("[MIC] INIT=FAIL (%s)\n", mic.lastError());
    }
    printHelp();
    windowStartMs = millis();
}

void loop() {
    handleSerialCmd();

    if (!mic.isInitialized()) {
        Serial.println("[MIC] ERROR: Driver not initialized. Retrying in 2s...");
        delay(2000);
        mic.begin();
        return;
    }

    MicFrameStats st;
    if (!mic.captureBlock(blockPcm, PACKET_SAMPLES, st)) {
        Serial.printf("[MIC] ERROR: %s\n", mic.lastError());
        delay(500);
        return;
    }

    if (windowSamples == 0) {
        for (int i = 0; i < 4; i++) lastRaw[i] = st.rawFirst[i];
    }
    if (st.rawMin < windowRawMin) windowRawMin = st.rawMin;
    if (st.rawMax > windowRawMax) windowRawMax = st.rawMax;
    if (st.pcmPeak > windowPeak) windowPeak = st.pcmPeak;

    windowSamples += st.sampleCount;
    windowZeroCount += st.zeroCount;
    windowRailCount += st.railCount;
    windowClipCount += static_cast<uint32_t>(lroundf((st.clippingPercent * st.sampleCount) / 100.0f));
    windowSumSq += static_cast<double>(st.pcmRms) * static_cast<double>(st.pcmRms) * static_cast<double>(st.sampleCount);
    if (st.health != MicHealthStatus::OK) windowInvalidBlocks++;
    lastHealth = st.health;

    const uint32_t elapsed = millis() - windowStartMs;
    if (elapsed >= 1000) {
        const float sec = elapsed / 1000.0f;
        const float sps = windowSamples / sec;
        const float rms = windowSamples > 0 ? sqrt(windowSumSq / windowSamples) : 0.0f;
        const float clipPct = windowSamples > 0 ? (100.0f * windowClipCount / windowSamples) : 0.0f;
        const float zeroPct = windowSamples > 0 ? (100.0f * windowZeroCount / windowSamples) : 0.0f;

        MicHealthStatus aggHealth = lastHealth;
        if (windowZeroCount == windowSamples) {
            aggHealth = MicHealthStatus::ALL_ZEROS;
        } else if (windowInvalidBlocks > 0 || clipPct > 2.0f || zeroPct > 25.0f ||
                   (windowRawMin >= 0 && windowRawMax > 0 && rms < 120.0f)) {
            aggHealth = MicHealthStatus::STUCK_HIGH_OR_RAIL;
        }

        Serial.printf(
            "[MIC] Status=%-15s | Rate=%.0f samp/s | RMS=%7.1f | Peak=%5ld/32767 | Clip=%.2f%% | Zeros=%.1f%% | Raw[0..2]=[%ld, %ld, %ld] Range=[%ld..%ld] | FreeRAM=%lu PSRAM=%lu\n",
            MicrophoneDriver::healthToString(aggHealth),
            sps,
            rms,
            static_cast<long>(windowPeak),
            clipPct,
            zeroPct,
            static_cast<long>(lastRaw[0]),
            static_cast<long>(lastRaw[1]),
            static_cast<long>(lastRaw[2]),
            static_cast<long>(windowRawMin),
            static_cast<long>(windowRawMax),
            static_cast<unsigned long>(ESP.getFreeHeap()),
            static_cast<unsigned long>(ESP.getFreePsram())
        );

        if (aggHealth != MicHealthStatus::OK) {
            Serial.printf("[MIC] WARNING: Disconnected/invalid mic pattern (zeros=%.1f%%, clip=%.2f%%, badBlocks=%lu) -> verify VDD=3V3, GND, L/R=GND, SCK=D1, WS=D3, SD=D4.\n",
                zeroPct,
                clipPct,
                static_cast<unsigned long>(windowInvalidBlocks));
        }

        windowSamples = 0;
        windowClipCount = 0;
        windowZeroCount = 0;
        windowRailCount = 0;
        windowInvalidBlocks = 0;
        windowPeak = 0;
        windowSumSq = 0.0;
        windowRawMin = INT32_MAX;
        windowRawMax = INT32_MIN;
        windowStartMs = millis();
    }
}
