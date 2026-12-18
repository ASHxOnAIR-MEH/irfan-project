#pragma once

#include <Arduino.h>
#include <stdint.h>
#include <stddef.h>

// ─── Firmware Identity ────────────────────────────────────────────────────────
constexpr const char* FW_NAME = "Ambient Memory Pendant (Wi-Fi Streamer)";
constexpr const char* FW_VERSION = "4.0.0-wifi-ws";

// ─── Fixed GPIO Assignments (Seeed Studio XIAO ESP32-S3) ──────────────────────
// Physical pins: BCLK=D1/GPIO2, WS=D3/GPIO4, SD=D4/GPIO5, LED=D0/GPIO1, BTN=D5/GPIO6
constexpr int MIC_BCLK = 2;
constexpr int MIC_WS = 4;
constexpr int MIC_DATA = 5;

constexpr int RECORD_LED = 1;
constexpr int BUILTIN_RECORD_LED = 21; // Onboard XIAO ESP32-S3 orange LED (active-LOW)
constexpr int STOP_BUTTON = 6;
constexpr unsigned long STOP_BUTTON_DEBOUNCE_MS = 50;

// ─── Audio Format Specifications ──────────────────────────────────────────────
constexpr uint32_t AUDIO_SAMPLE_RATE = 16000;
constexpr uint16_t AUDIO_CHANNELS = 1;
constexpr uint16_t AUDIO_BITS_PER_SAMPLE = 16;
constexpr uint32_t AUDIO_BYTES_PER_SAMPLE = AUDIO_BITS_PER_SAMPLE / 8; // 2 bytes
constexpr uint32_t AUDIO_BYTES_PER_SEC = AUDIO_SAMPLE_RATE * AUDIO_CHANNELS * AUDIO_BYTES_PER_SAMPLE; // 32,000 B/s
constexpr uint32_t WAV_HEADER_BYTES = 44;

// 40 ms per packet (inside 20-40 ms spec): 640 samples = 1,280 PCM bytes/packet (1 Wi-Fi/TCP MTU frame)
constexpr uint32_t PACKET_DURATION_MS = 40;
constexpr size_t PACKET_SAMPLES = (AUDIO_SAMPLE_RATE * PACKET_DURATION_MS) / 1000; // 640
constexpr size_t PACKET_PCM_BYTES = PACKET_SAMPLES * AUDIO_BYTES_PER_SAMPLE;       // 1280

// Duration ceilings & warnings
constexpr uint32_t MAX_RECORDING_SECONDS = 600; // 10 minutes = 19,200,000 PCM bytes + 44 B = 19,200,044 B
constexpr uint32_t WARN_RECORDING_SECONDS = 570; // 9 minutes 30 seconds warning threshold
constexpr uint64_t MAX_RECORDING_SAMPLES = static_cast<uint64_t>(AUDIO_SAMPLE_RATE) * MAX_RECORDING_SECONDS;

// ─── INMP441 Signal Conditioning Defaults ─────────────────────────────────────
// INMP441 outputs 24-bit left-aligned MSB in a 32-bit I2S frame.
// Right-shift by 14 maps normal speech comfortably into 16-bit signed range without distortion,
// followed by a 1st-order DC-blocking high-pass filter and configurable gentle gain.
constexpr uint8_t DEFAULT_I2S_SHIFT_BITS = 16;
constexpr float DEFAULT_MIC_GAIN = 1.0f;
constexpr bool DEFAULT_DC_REMOVAL = true;
constexpr float DC_FILTER_ALPHA = 0.995f;

// ─── Configurable Wi-Fi SoftAP & Endpoints (Change password before handover) ─
#ifndef PENDANT_WIFI_SSID
#define PENDANT_WIFI_SSID "AmbientPendant-WiFi"
#endif
#ifndef PENDANT_WIFI_PASS
#define PENDANT_WIFI_PASS "pendant123"
#endif

constexpr const char* WIFI_AP_SSID = PENDANT_WIFI_SSID;
constexpr const char* WIFI_AP_PASS = PENDANT_WIFI_PASS;
constexpr uint16_t WIFI_HTTP_PORT = 80;
constexpr const char* WIFI_WS_PATH = "/ws";
constexpr uint8_t WIFI_AP_CHANNEL = 11;
constexpr uint8_t WIFI_MAX_CLIENTS = 4;

// ─── Streaming, Buffering & Retransmission Bounds ─────────────────────────────
constexpr uint32_t PKT_MAGIC = 0x414D5031UL; // 'A','M','P','1'
constexpr uint16_t PKT_FLAG_FINAL = 0x0001U;
constexpr uint16_t PKT_FLAG_RETRANSMIT = 0x0002U;
constexpr uint8_t MAX_PACKET_RETRIES = 6;
constexpr uint32_t RETRANSMIT_RETRY_MS = 1500;
constexpr uint32_t CLIENT_HEARTBEAT_TIMEOUT_MS = 10000;
constexpr uint32_t FINALIZE_ACK_TIMEOUT_MS = 12000;
constexpr uint32_t STATUS_PUSH_INTERVAL_MS = 500;
