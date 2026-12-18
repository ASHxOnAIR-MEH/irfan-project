#pragma once

#include "config.h"
#include "deviceControl.h"
#include "microphone.h"
#include <Arduino.h>
#include <esp_http_server.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>
#include <freertos/task.h>

struct AudioPacketSlot {
  uint32_t sessionId;
  uint32_t seq;
  uint64_t sampleOffset;
  uint16_t payloadBytes;
  uint16_t flags;
  uint32_t lastSentMs;
  uint8_t retries;
  uint8_t pcm[PACKET_PCM_BYTES];
};

class AudioStreamManager {
public:
  bool begin(MicrophoneDriver *mic, DeviceControl *ctrl);
  void loopTick();

  bool startRecording(int requesterFd, String &outError,
                      uint32_t durationSec = 0);
  bool stopRecording(const char *reason);

  float bufferCapacitySeconds() const;
  size_t ringCapacitySlots() const { return _ringCapacity; }
  size_t unackedSlots() const;
  uint32_t httpHits() const { return _httpHits; }

private:
  bool startSoftAp();
  bool startHttpServer();

  static esp_err_t handleRootHttp(httpd_req_t *req);
  static esp_err_t handleFaviconHttp(httpd_req_t *req);
  static esp_err_t handleStatusHttp(httpd_req_t *req);
  static esp_err_t handleWs(httpd_req_t *req);
  static void httpdWorkPumpTrampoline(void *arg);
  static void captureTaskTrampoline(void *arg);

  esp_err_t onWsRequest(httpd_req_t *req);
  void handleControlJson(int fd, const char *jsonText);
  void onClientDisconnected(int fd);
  void schedulePump();
  void runHttpdPump();
  void runCaptureTask();

  void sendStatusJson(int fd, const char *eventType = "status",
                      const char *extraMsg = nullptr);
  void sendStreamEndJson(int fd);
  void sendSimpleMsg(int fd, const String &payload);
  bool sendBinarySlot(int fd, AudioPacketSlot &slot, bool isRetransmit);
  static uint32_t crc32Update(uint32_t crc, const uint8_t *data, size_t len);

  MicrophoneDriver *_mic = nullptr;
  DeviceControl *_ctrl = nullptr;
  httpd_handle_t _server = nullptr;
  SemaphoreHandle_t _mutex = nullptr;
  TaskHandle_t _captureTaskHandle = nullptr;

  AudioPacketSlot *_ring = nullptr;
  size_t _ringCapacity = 0;

  volatile bool _captureActive = false;
  volatile bool _stopRequested = false;
  volatile bool _pumpQueued = false;

  uint32_t _sessionNum = 0;
  String _sessionIdStr;
  String _stopReason;
  String _lastError;

  uint32_t _ringBaseSeq = 0;
  uint32_t _nextSendSeq = 0;
  uint32_t _nextWriteSeq = 0;
  int32_t _ackedThroughSeq = -1;
  uint64_t _capturedSamples = 0;
  uint64_t _targetSamples = MAX_RECORDING_SAMPLES;
  uint32_t _retransmitCount = 0;
  uint32_t _sessionStartMs = 0;
  uint32_t _lastStatusPushMs = 0;
  uint32_t _lastClientHeartbeatMs = 0;
  bool _streamEndSent = false;
  uint32_t _streamEndSentMs = 0;
  uint32_t _finalizeStartMs = 0;
  uint32_t _lastLoopPumpMs = 0;
  bool _limitWarningSent = false;

  int _ownerFd = -1;
  int _wsFds[4] = {-1, -1, -1, -1};

  volatile float _latestRms = 0.0f;
  volatile int32_t _latestPeak = 0;
  volatile MicHealthStatus _latestMicHealth = MicHealthStatus::UNINITIALIZED;

  uint8_t _txFrameBuf[28 + PACKET_PCM_BYTES] = {0};
  AudioPacketSlot _pumpSlot{};
  AudioPacketSlot _nackSlot{};
  int16_t _capPcmBuf[PACKET_SAMPLES] = {0};
  uint32_t _httpHits = 0;
};
