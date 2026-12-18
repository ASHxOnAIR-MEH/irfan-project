#include <Arduino.h>
#include <WiFi.h>
#include <esp_system.h>
#include "config.h"
#include "microphone.h"
#include "deviceControl.h"
#include "audioStream.h"

static MicrophoneDriver mic;
static DeviceControl deviceCtrl;
static AudioStreamManager audioStream;

static void handleSerialCommands() {
    if (!Serial.available()) return;
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    if (cmd.length() == 0) return;

    if (cmd.equalsIgnoreCase("status")) {
        Serial.printf(
            "[STATUS] State=%s | Mic=%s | LED=%s | Buffer=%.1fs | Unacked=%u | AP=%s | Clients=%u | Http=%lu | Uptime=%lus | Reset=%d | FreeHeap=%lu | FreePSRAM=%lu\n",
            DeviceControl::stateToString(deviceCtrl.state()),
            mic.isInitialized() ? "OK" : "ERR",
            deviceCtrl.isLedOn() ? "ON" : "OFF",
            audioStream.bufferCapacitySeconds(),
            static_cast<unsigned int>(audioStream.unackedSlots()),
            WiFi.softAPIP().toString().c_str(),
            static_cast<unsigned int>(WiFi.softAPgetStationNum()),
            static_cast<unsigned long>(audioStream.httpHits()),
            static_cast<unsigned long>(millis() / 1000),
            static_cast<int>(esp_reset_reason()),
            static_cast<unsigned long>(ESP.getFreeHeap()),
            static_cast<unsigned long>(ESP.getFreePsram())
        );
    } else if (cmd.equalsIgnoreCase("start")) {
        String err;
        if (!audioStream.startRecording(-1, err)) {
            Serial.println("[CMD] start failed: " + err);
        }
    } else if (cmd.equalsIgnoreCase("stop")) {
        audioStream.stopRecording("SERIAL_STOP");
    } else if (cmd.startsWith("gain=")) {
        mic.setGain(cmd.substring(5).toFloat());
        Serial.printf("[MIC] Gain=%.2fx\n", mic.gain());
    }
}

void setup() {
    Serial.begin(115200);
    const unsigned long waitStart = millis();
    while (!Serial && (millis() - waitStart) < 2000) {
        delay(10);
    }

    Serial.println("\n========================================================");
    Serial.printf(" %s v%s\n", FW_NAME, FW_VERSION);
    Serial.println("========================================================");

    deviceCtrl.begin();
    deviceCtrl.logHardwareBootInfo();

    if (mic.begin()) {
        Serial.printf("[MIC] INMP441 initialized cleanly (Gain=%.2fx, DC=%s)\n",
            mic.gain(), mic.dcRemovalEnabled() ? "ON" : "OFF");
    } else {
        Serial.printf("[MIC] ERROR: %s\n", mic.lastError());
    }

    audioStream.begin(&mic, &deviceCtrl);
    Serial.println("[SYS] Ready. Serial commands: status | start | stop | gain=<f>");
    Serial.println("========================================================\n");
}

void loop() {
    deviceCtrl.update();
    audioStream.loopTick();
    handleSerialCommands();
    delay(2);
}
