#include "audioStream.h"
#include "web_ui.h"
#include <ArduinoJson.h>
#include <WiFi.h>
#include <esp_heap_caps.h>
#include <esp_random.h>
#include <lwip/sockets.h>
#include <string.h>

static AudioStreamManager *g_streamMgr = nullptr;

static void onWiFiEventHandler(WiFiEvent_t event, WiFiEventInfo_t info) {
  switch (event) {
  case ARDUINO_EVENT_WIFI_AP_START:
    Serial.printf("[WiFi] SoftAP started: SSID=\"%s\" IP=%s\n", WIFI_AP_SSID,
                  WiFi.softAPIP().toString().c_str());
    break;
  case ARDUINO_EVENT_WIFI_AP_STACONNECTED:
    Serial.printf("[WiFi] Station connected (clients=%u)\n",
                  WiFi.softAPgetStationNum());
    break;
  case ARDUINO_EVENT_WIFI_AP_STADISCONNECTED:
    Serial.printf("[WiFi] Station disconnected (clients=%u)\n",
                  WiFi.softAPgetStationNum());
    break;
  case ARDUINO_EVENT_WIFI_AP_STAIPASSIGNED:
    Serial.printf(
        "[WiFi] DHCP IP assigned to client: %s\n",
        IPAddress(info.wifi_ap_staipassigned.ip.addr).toString().c_str());
    break;
  default:
    break;
  }
}

uint32_t AudioStreamManager::crc32Update(uint32_t crc, const uint8_t *data,
                                         size_t len) {
  uint32_t c = ~crc;
  for (size_t i = 0; i < len; i++) {
    c ^= data[i];
    for (int b = 0; b < 8; b++) {
      c = (c & 1U) ? ((c >> 1) ^ 0xEDB88320UL) : (c >> 1);
    }
  }
  return ~c;
}

bool AudioStreamManager::begin(MicrophoneDriver *mic, DeviceControl *ctrl) {
  _mic = mic;
  _ctrl = ctrl;
  g_streamMgr = this;

  if (!_mutex) {
    _mutex = xSemaphoreCreateMutex();
  }

  // Allocate bounded circular buffer preferably in PSRAM
  const size_t freePsram = psramFound() ? ESP.getFreePsram() : 0;
  size_t targetSlots = 0;
  if (freePsram >= sizeof(AudioPacketSlot) * 256) {
    targetSlots = (freePsram / 2) / sizeof(AudioPacketSlot);
    if (targetSlots > 4096)
      targetSlots = 4096; // ~122.88s @ 30ms packets (~4.06 MB)
    _ring = static_cast<AudioPacketSlot *>(
        ps_malloc(targetSlots * sizeof(AudioPacketSlot)));
  }
  if (!_ring) {
    const size_t freeRam = ESP.getFreeHeap();
    if (freeRam > 160000) {
      targetSlots = (freeRam - 120000) / sizeof(AudioPacketSlot);
      if (targetSlots > 128)
        targetSlots = 128;
      if (targetSlots > 0) {
        _ring = static_cast<AudioPacketSlot *>(
            malloc(targetSlots * sizeof(AudioPacketSlot)));
      }
    }
  }

  if (!_ring || targetSlots == 0) {
    Serial.println("[BUF] ERROR: Failed to allocate audio circular buffer!");
    _ctrl->setState(RecordingState::ERROR);
    _lastError = "Circular buffer allocation failed";
    return false;
  }

  _ringCapacity = targetSlots;
  memset(_ring, 0, _ringCapacity * sizeof(AudioPacketSlot));
  Serial.printf(
      "[BUF] Circular ring allocated: %u slots (%u bytes, %.1fs disconnect "
      "capacity, PSRAM=%s)\n",
      static_cast<unsigned int>(_ringCapacity),
      static_cast<unsigned int>(_ringCapacity * sizeof(AudioPacketSlot)),
      bufferCapacitySeconds(), psramFound() ? "YES" : "NO");

  if (!startSoftAp()) {
    _ctrl->setState(RecordingState::ERROR);
    _lastError = "SoftAP initialization failed";
    return false;
  }

  if (!startHttpServer()) {
    _ctrl->setState(RecordingState::ERROR);
    _lastError = "HTTP/WebSocket server initialization failed";
    return false;
  }

  if (_mic->isInitialized()) {
    _ctrl->setState(RecordingState::READY);
  } else {
    _ctrl->setState(RecordingState::ERROR);
    _lastError = _mic->lastError();
  }
  return true;
}

bool AudioStreamManager::startSoftAp() {
  WiFi.onEvent(onWiFiEventHandler);
  WiFi.mode(WIFI_AP);
  delay(50);

  const IPAddress localIp(192, 168, 4, 1);
  const IPAddress gateway(192, 168, 4, 1);
  const IPAddress subnet(255, 255, 255, 0);
  WiFi.softAPConfig(localIp, gateway, subnet);

  if (!WiFi.softAP(WIFI_AP_SSID, WIFI_AP_PASS, WIFI_AP_CHANNEL, 0,
                   WIFI_MAX_CLIENTS)) {
    Serial.println("[WiFi] ERROR: WiFi.softAP() returned false.");
    return false;
  }
  WiFi.softAPbandwidth(WIFI_BW_HT20);
  WiFi.setSleep(false); // Prevent SoftAP modem-sleep latency spikes during live
                        // audio streaming
  Serial.printf(
      "[WiFi] SoftAP Ready -> SSID: %s | URL: http://%s/ | WS: ws://%s%s\n",
      WIFI_AP_SSID, WiFi.softAPIP().toString().c_str(),
      WiFi.softAPIP().toString().c_str(), WIFI_WS_PATH);
  return true;
}

bool AudioStreamManager::startHttpServer() {
  httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
  cfg.server_port = WIFI_HTTP_PORT;
  cfg.max_open_sockets = 8;
  cfg.lru_purge_enable = true;
  cfg.recv_wait_timeout = 5;
  cfg.send_wait_timeout = 5;
  cfg.stack_size = 16384;

  if (httpd_start(&_server, &cfg) != ESP_OK) {
    return false;
  }

  static const httpd_uri_t uriRoot = {.uri = "/",
                                      .method = HTTP_GET,
                                      .handler =
                                          &AudioStreamManager::handleRootHttp,
                                      .user_ctx = this,
                                      .is_websocket = false,
                                      .handle_ws_control_frames = false,
                                      .supported_subprotocol = nullptr};
  static const httpd_uri_t uriFavicon = {
      .uri = "/favicon.ico",
      .method = HTTP_GET,
      .handler = &AudioStreamManager::handleFaviconHttp,
      .user_ctx = this,
      .is_websocket = false,
      .handle_ws_control_frames = false,
      .supported_subprotocol = nullptr};
  static const httpd_uri_t uriStatus = {
      .uri = "/api/status",
      .method = HTTP_GET,
      .handler = &AudioStreamManager::handleStatusHttp,
      .user_ctx = this,
      .is_websocket = false,
      .handle_ws_control_frames = false,
      .supported_subprotocol = nullptr};
  static const httpd_uri_t uriWs = {.uri = WIFI_WS_PATH,
                                    .method = HTTP_GET,
                                    .handler = &AudioStreamManager::handleWs,
                                    .user_ctx = this,
                                    .is_websocket = true,
                                    .handle_ws_control_frames = true,
                                    .supported_subprotocol = nullptr};

  httpd_register_uri_handler(_server, &uriRoot);
  httpd_register_uri_handler(_server, &uriFavicon);
  httpd_register_uri_handler(_server, &uriStatus);
  httpd_register_uri_handler(_server, &uriWs);
  return true;
}

esp_err_t AudioStreamManager::handleRootHttp(httpd_req_t *req) {
  auto *mgr = static_cast<AudioStreamManager *>(req->user_ctx);
  if (mgr) {
    mgr->_httpHits++;
    Serial.printf("[HTTP] GET / served (#%lu)\n",
                  static_cast<unsigned long>(mgr->_httpHits));
  }
  httpd_resp_set_type(req, "text/html; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  return httpd_resp_send(req, EMBEDDED_INDEX_HTML, HTTPD_RESP_USE_STRLEN);
}

esp_err_t AudioStreamManager::handleFaviconHttp(httpd_req_t *req) {
  httpd_resp_set_status(req, "204 No Content");
  return httpd_resp_send(req, nullptr, 0);
}

esp_err_t AudioStreamManager::handleStatusHttp(httpd_req_t *req) {
  auto *mgr = static_cast<AudioStreamManager *>(req->user_ctx);
  DynamicJsonDocument doc(512);
  doc["type"] = "status";
  doc["firmware"] = FW_VERSION;
  doc["state"] = DeviceControl::stateToString(mgr->_ctrl->state());
  doc["micOk"] = mgr->_mic->isInitialized();
  doc["micHealth"] = MicrophoneDriver::healthToString(mgr->_latestMicHealth);
  doc["wifiClients"] = WiFi.softAPgetStationNum();
  doc["bufferSeconds"] = mgr->bufferCapacitySeconds();
  doc["ledOn"] = mgr->_ctrl->isLedOn();
  doc["freeHeap"] = ESP.getFreeHeap();
  doc["freePsram"] = ESP.getFreePsram();
  String json;
  serializeJson(doc, json);

  httpd_resp_set_type(req, "application/json");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(req, json.c_str(), json.length());
}

esp_err_t AudioStreamManager::handleWs(httpd_req_t *req) {
  auto *mgr = static_cast<AudioStreamManager *>(req->user_ctx);
  return mgr ? mgr->onWsRequest(req) : ESP_FAIL;
}

esp_err_t AudioStreamManager::onWsRequest(httpd_req_t *req) {
  const int fd = httpd_req_to_sockfd(req);
  if (req->method == HTTP_GET) {
    // WebSocket handshake completed: disable Nagle's algorithm so 40ms packets
    // & ACKs flush immediately
    int nodelay = 1;
    setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &nodelay, sizeof(nodelay));

    xSemaphoreTake(_mutex, portMAX_DELAY);
    bool stored = false;
    for (int i = 0; i < 4; i++) {
      if (_wsFds[i] == fd) {
        stored = true;
        break;
      }
    }
    if (!stored) {
      for (int i = 0; i < 4; i++) {
        if (_wsFds[i] < 0) {
          _wsFds[i] = fd;
          stored = true;
          break;
        }
      }
    }
    if (_ownerFd < 0) {
      _ownerFd = fd;
    }
    _lastClientHeartbeatMs = millis();
    xSemaphoreGive(_mutex);

    Serial.printf("[WS] Client handshake OK (fd=%d)\n", fd);
    sendStatusJson(fd);
    return ESP_OK;
  }

  httpd_ws_frame_t wsPkt;
  memset(&wsPkt, 0, sizeof(httpd_ws_frame_t));
  esp_err_t ret = httpd_ws_recv_frame(req, &wsPkt, 0);
  if (ret != ESP_OK) {
    onClientDisconnected(fd);
    return ret;
  }

  if (wsPkt.type == HTTPD_WS_TYPE_CLOSE) {
    httpd_ws_frame_t closeAck = {};
    closeAck.type = HTTPD_WS_TYPE_CLOSE;
    httpd_ws_send_frame(req, &closeAck);
    onClientDisconnected(fd);
    return ESP_OK;
  }

  if (wsPkt.type == HTTPD_WS_TYPE_PING) {
    uint8_t pingBuf[128] = {0};
    if (wsPkt.len > 0 && wsPkt.len < sizeof(pingBuf)) {
      wsPkt.payload = pingBuf;
      httpd_ws_recv_frame(req, &wsPkt, wsPkt.len);
    }
    httpd_ws_frame_t pong = {};
    pong.type = HTTPD_WS_TYPE_PONG;
    pong.payload = pingBuf;
    pong.len = wsPkt.len < sizeof(pingBuf) ? wsPkt.len : 0;
    httpd_ws_send_frame(req, &pong);
    xSemaphoreTake(_mutex, portMAX_DELAY);
    _lastClientHeartbeatMs = millis();
    xSemaphoreGive(_mutex);
    return ESP_OK;
  }

  if (wsPkt.len > 0) {
    if (wsPkt.len > 2048) {
      return ESP_ERR_INVALID_SIZE;
    }
    char *buf = static_cast<char *>(calloc(1, wsPkt.len + 1));
    if (!buf)
      return ESP_ERR_NO_MEM;
    wsPkt.payload = reinterpret_cast<uint8_t *>(buf);
    ret = httpd_ws_recv_frame(req, &wsPkt, wsPkt.len);
    if (ret == ESP_OK && wsPkt.type == HTTPD_WS_TYPE_TEXT) {
      xSemaphoreTake(_mutex, portMAX_DELAY);
      _lastClientHeartbeatMs = millis();
      xSemaphoreGive(_mutex);
      handleControlJson(fd, buf);
    }
    free(buf);
    return ret;
  }
  return ESP_OK;
}

void AudioStreamManager::onClientDisconnected(int fd) {
  xSemaphoreTake(_mutex, portMAX_DELAY);
  for (int i = 0; i < 4; i++) {
    if (_wsFds[i] == fd)
      _wsFds[i] = -1;
  }
  const bool wasOwner = (fd == _ownerFd);
  if (wasOwner) {
    _ownerFd = -1;
    if (_ctrl->state() == RecordingState::RECORDING) {
      _ctrl->setState(RecordingState::RECONNECTING);
      Serial.printf("[WS] Recording owner disconnected (fd=%d); buffering in "
                    "PSRAM -> RECONNECTING\n",
                    fd);
    }
  }
  xSemaphoreGive(_mutex);
}

void AudioStreamManager::handleControlJson(int fd, const char *jsonText) {
  StaticJsonDocument<512> doc;
  if (deserializeJson(doc, jsonText) != DeserializationError::Ok) {
    return;
  }
  const char *cmd = doc["cmd"] | "";

  if (strcmp(cmd, "PING") == 0) {
    StaticJsonDocument<192> pong;
    pong["type"] = "pong";
    pong["ts"] = doc["ts"] | 0;
    pong["state"] = DeviceControl::stateToString(_ctrl->state());
    String s;
    serializeJson(pong, s);
    sendSimpleMsg(fd, s);
  } else if (strcmp(cmd, "GET_STATUS") == 0) {
    sendStatusJson(fd);
  } else if (strcmp(cmd, "START_RECORDING") == 0) {
    const uint32_t durationSec = doc["durationSec"] | 0;
    String err;
    if (!startRecording(fd, err, durationSec)) {
      sendStatusJson(fd, "error", err.c_str());
    }
  } else if (strcmp(cmd, "STOP_RECORDING") == 0) {
    xSemaphoreTake(_mutex, portMAX_DELAY);
    const bool isOwner = (_ownerFd < 0 || _ownerFd == fd);
    xSemaphoreGive(_mutex);
    if (isOwner) {
      stopRecording("MOBILE_STOP");
    } else {
      sendStatusJson(fd, "error",
                     "Only the active recording client may stop this session.");
    }
  } else if (strcmp(cmd, "NACK_CHUNKS") == 0) {
    const char *sid = doc["sessionId"] | "";
    JsonArray seqs = doc["seqs"].as<JsonArray>();
    if (_sessionIdStr.equals(sid) && !seqs.isNull()) {
      for (JsonVariant v : seqs) {
        const uint32_t wantSeq = v.as<uint32_t>();
        bool found = false;
        xSemaphoreTake(_mutex, portMAX_DELAY);
        if (wantSeq >= _ringBaseSeq && wantSeq < _nextWriteSeq) {
          AudioPacketSlot &slotRef = _ring[wantSeq % _ringCapacity];
          if (slotRef.seq == wantSeq && slotRef.sessionId == _sessionNum) {
            slotRef.retries++;
            slotRef.lastSentMs = millis();
            _nackSlot = slotRef;
            _retransmitCount++;
            found = true;
          }
        }
        xSemaphoreGive(_mutex);
        if (found) {
          sendBinarySlot(fd, _nackSlot, true);
        }
      }
    }
  } else if (strcmp(cmd, "ACK_CHUNK") == 0) {
    const char *sid = doc["sessionId"] | "";
    const int32_t ackSeq = doc["seq"] | -1;
    xSemaphoreTake(_mutex, portMAX_DELAY);
    if (_sessionIdStr.equals(sid) && ackSeq >= 0) {
      if (ackSeq > _ackedThroughSeq)
        _ackedThroughSeq = ackSeq;
      const uint32_t nextBase = static_cast<uint32_t>(_ackedThroughSeq + 1);
      if (nextBase > _ringBaseSeq && nextBase <= _nextWriteSeq) {
        _ringBaseSeq = nextBase;
      }
    }
    xSemaphoreGive(_mutex);
  } else if (strcmp(cmd, "RESUME_SESSION") == 0) {
    const char *sid = doc["sessionId"] | "";
    const int32_t lastSeq = doc["lastContiguousSeq"] | -1;
    xSemaphoreTake(_mutex, portMAX_DELAY);
    if (_sessionIdStr.equals(sid)) {
      _ownerFd = fd;
      const uint32_t wantFrom = static_cast<uint32_t>(lastSeq + 1);
      if (wantFrom < _ringBaseSeq) {
        _ctrl->setState(RecordingState::ERROR);
        _lastError = "Missed packets exceeded circular buffer capacity.";
        _captureActive = false;
        _ctrl->setLed(false);
        xSemaphoreGive(_mutex);
        sendStatusJson(fd, "error", _lastError.c_str());
        return;
      }
      if (wantFrom < _nextSendSeq) {
        _nextSendSeq = wantFrom;
        _retransmitCount++;
      }
      if (_captureActive && _ctrl->state() == RecordingState::RECONNECTING) {
        _ctrl->setState(RecordingState::RECORDING);
      }
      _lastClientHeartbeatMs = millis();
      xSemaphoreGive(_mutex);
      schedulePump();
      sendStatusJson(fd);
      return;
    }
    xSemaphoreGive(_mutex);
  } else if (strcmp(cmd, "STORAGE_CONFIRMED") == 0 ||
             strcmp(cmd, "FINALIZE_ACK") == 0) {
    const char *sid = doc["sessionId"] | "";
    const bool verified = doc["verified"] | true;
    xSemaphoreTake(_mutex, portMAX_DELAY);
    if (_sessionIdStr.equals(sid) &&
        _ctrl->state() == RecordingState::FINALIZING) {
      if (verified) {
        _ctrl->setState(RecordingState::COMPLETED);
        _lastError = "";
        Serial.printf("[REC] Storage confirmed for %s -> COMPLETED\n",
                      _sessionIdStr.c_str());
      } else {
        _ctrl->setState(RecordingState::ERROR);
        _lastError = "Phone reported WAV byte-count mismatch.";
      }
    }
    xSemaphoreGive(_mutex);
    sendStatusJson(fd);
  }
}

bool AudioStreamManager::startRecording(int requesterFd, String &outError,
                                        uint32_t durationSec) {
  xSemaphoreTake(_mutex, portMAX_DELAY);
  const RecordingState cur = _ctrl->state();
  if (cur == RecordingState::RECORDING || cur == RecordingState::RECONNECTING ||
      cur == RecordingState::FINALIZING) {
    xSemaphoreGive(_mutex);
    outError = "Recording already active (single recording owner enforced).";
    return false;
  }
  if (!_mic->isInitialized()) {
    xSemaphoreGive(_mutex);
    outError = _mic->lastError();
    return false;
  }
  if (_captureTaskHandle != nullptr) {
    xSemaphoreGive(_mutex);
    outError = "Capture task shutting down; retry shortly.";
    return false;
  }

  _sessionNum = esp_random();
  if (_sessionNum == 0)
    _sessionNum = 1;
  char hexBuf[16];
  snprintf(hexBuf, sizeof(hexBuf), "S%08lX",
           static_cast<unsigned long>(_sessionNum));
  _sessionIdStr = String(hexBuf);
  _stopReason = "";
  _lastError = "";
  _ringBaseSeq = 0;
  _nextSendSeq = 0;
  _nextWriteSeq = 0;
  _ackedThroughSeq = -1;
  _capturedSamples = 0;
  _targetSamples =
      (durationSec > 0 && durationSec <= MAX_RECORDING_SECONDS)
          ? (static_cast<uint64_t>(durationSec) * AUDIO_SAMPLE_RATE)
          : MAX_RECORDING_SAMPLES;
  _retransmitCount = 0;
  _sessionStartMs = millis();
  _lastClientHeartbeatMs = millis();
  _streamEndSent = false;
  _streamEndSentMs = 0;
  _finalizeStartMs = 0;
  _lastLoopPumpMs = 0;
  _limitWarningSent = false;
  _ownerFd = requesterFd;
  _stopRequested = false;
  _captureActive = true;
  _mic->resetFilter();

  _ctrl->setLed(true);
  _ctrl->setState(RecordingState::RECORDING);
  xSemaphoreGive(_mutex);

  const BaseType_t created = xTaskCreatePinnedToCore(
      &AudioStreamManager::captureTaskTrampoline, "mic_cap", 10240, this, 3,
      &_captureTaskHandle, 1);
  if (created != pdTRUE) {
    xSemaphoreTake(_mutex, portMAX_DELAY);
    _captureActive = false;
    _ctrl->setLed(false);
    _ctrl->setState(RecordingState::ERROR);
    _lastError = "Failed to start capture task.";
    xSemaphoreGive(_mutex);
    outError = _lastError;
    return false;
  }

  Serial.printf("[REC] Started session %s (LED ON, capacity %.1fs)\n",
                _sessionIdStr.c_str(), bufferCapacitySeconds());

  StaticJsonDocument<256> started;
  started["type"] = "session_started";
  started["sessionId"] = _sessionIdStr;
  started["sampleRate"] = AUDIO_SAMPLE_RATE;
  started["channels"] = AUDIO_CHANNELS;
  started["bitsPerSample"] = AUDIO_BITS_PER_SAMPLE;
  String s;
  serializeJson(started, s);
  sendSimpleMsg(requesterFd, s);
  sendStatusJson(requesterFd);
  return true;
}

bool AudioStreamManager::stopRecording(const char *reason) {
  xSemaphoreTake(_mutex, portMAX_DELAY);
  const RecordingState st = _ctrl->state();
  if (st != RecordingState::RECORDING && st != RecordingState::RECONNECTING) {
    xSemaphoreGive(_mutex);
    return false;
  }
  _stopRequested = true;
  if (_stopReason.length() == 0 && reason)
    _stopReason = reason;
  xSemaphoreGive(_mutex);
  Serial.printf("[REC] Stop requested (%s)\n", reason ? reason : "USER");
  return true;
}

void AudioStreamManager::captureTaskTrampoline(void *arg) {
  static_cast<AudioStreamManager *>(arg)->runCaptureTask();
}

void AudioStreamManager::runCaptureTask() {
  while (true) {
    xSemaphoreTake(_mutex, portMAX_DELAY);
    const bool keepGoing = _captureActive && !_stopRequested &&
                           (_capturedSamples < _targetSamples);
    const uint32_t sessNum = _sessionNum;
    xSemaphoreGive(_mutex);

    if (!keepGoing)
      break;

    MicFrameStats st;
    if (!_mic->captureBlock(_capPcmBuf, PACKET_SAMPLES, st)) {
      xSemaphoreTake(_mutex, portMAX_DELAY);
      _captureActive = false;
      _ctrl->setLed(false);
      _ctrl->setState(RecordingState::ERROR);
      _lastError = _mic->lastError();
      xSemaphoreGive(_mutex);
      schedulePump();
      break;
    }

    _latestRms = st.pcmRms;
    _latestPeak = st.pcmPeak;
    _latestMicHealth = st.health;

    xSemaphoreTake(_mutex, portMAX_DELAY);
    size_t samplesToStore = st.sampleCount;
    bool reachedLimit = false;
    if (_capturedSamples + samplesToStore >= _targetSamples) {
      samplesToStore = static_cast<size_t>(_targetSamples - _capturedSamples);
      reachedLimit = true;
      if (_stopReason.length() == 0) {
        _stopReason = (_targetSamples < MAX_RECORDING_SAMPLES)
                          ? "TIMED_TARGET_REACHED"
                          : "TIME_LIMIT_600S";
      }
    }

    const size_t used = _nextWriteSeq - _ringBaseSeq;
    if (used >= _ringCapacity) {
      // Buffer is completely full: halt cleanly and flag error rather than
      // discarding silently
      _captureActive = false;
      _ctrl->setLed(false);
      _ctrl->setState(RecordingState::ERROR);
      _lastError = "PSRAM circular buffer full while phone disconnected.";
      xSemaphoreGive(_mutex);
      Serial.println(
          "[BUF] ERROR: Circular buffer full -> recording stopped cleanly.");
      schedulePump();
      break;
    }

    if (samplesToStore > 0) {
      AudioPacketSlot &slot = _ring[_nextWriteSeq % _ringCapacity];
      slot.sessionId = sessNum;
      slot.seq = _nextWriteSeq;
      slot.sampleOffset = _capturedSamples;
      slot.payloadBytes =
          static_cast<uint16_t>(samplesToStore * AUDIO_BYTES_PER_SAMPLE);
      slot.flags = (reachedLimit || _stopRequested) ? PKT_FLAG_FINAL : 0;
      slot.lastSentMs = 0;
      slot.retries = 0;
      memcpy(slot.pcm, _capPcmBuf, slot.payloadBytes);

      _nextWriteSeq++;
      _capturedSamples += samplesToStore;
    }

    if (reachedLimit || _stopRequested) {
      _captureActive = false;
    }
    xSemaphoreGive(_mutex);

    schedulePump();
  }

  // Phase 7: Capture stopped -> turn OFF LED immediately, then transition to
  // FINALIZING to drain remaining packets
  xSemaphoreTake(_mutex, portMAX_DELAY);
  _ctrl->setLed(false);
  if (_ctrl->state() == RecordingState::RECORDING ||
      _ctrl->state() == RecordingState::RECONNECTING) {
    _ctrl->setState(RecordingState::FINALIZING);
    _finalizeStartMs = millis();
  }
  _captureTaskHandle = nullptr;
  xSemaphoreGive(_mutex);

  Serial.printf("[REC] Capture stopped & LED OFF -> FINALIZING (%u packets, "
                "%llu samples)\n",
                static_cast<unsigned int>(_nextWriteSeq),
                static_cast<unsigned long long>(_capturedSamples));
  schedulePump();
  vTaskDelete(nullptr);
}

void AudioStreamManager::schedulePump() {
  if (!_server)
    return;
  bool needQueue = false;
  xSemaphoreTake(_mutex, portMAX_DELAY);
  if (!_pumpQueued) {
    _pumpQueued = true;
    needQueue = true;
  }
  xSemaphoreGive(_mutex);
  if (needQueue) {
    if (httpd_queue_work(_server, &AudioStreamManager::httpdWorkPumpTrampoline,
                         this) != ESP_OK) {
      xSemaphoreTake(_mutex, portMAX_DELAY);
      _pumpQueued = false;
      xSemaphoreGive(_mutex);
    }
  }
}

void AudioStreamManager::httpdWorkPumpTrampoline(void *arg) {
  static_cast<AudioStreamManager *>(arg)->runHttpdPump();
}

void AudioStreamManager::runHttpdPump() {
  xSemaphoreTake(_mutex, portMAX_DELAY);
  _pumpQueued = false;
  int fd = _ownerFd;
  const RecordingState st = _ctrl->state();
  xSemaphoreGive(_mutex);

  if (fd >= 0 &&
      httpd_ws_get_fd_info(_server, fd) != HTTPD_WS_CLIENT_WEBSOCKET) {
    onClientDisconnected(fd);
    fd = -1;
  }

  bool morePending = false;

  if (fd >= 0 &&
      (st == RecordingState::RECORDING || st == RecordingState::FINALIZING)) {
    for (int burst = 0; burst < 8; burst++) {
      bool havePkt = false;
      bool isRetransmit = false;

      xSemaphoreTake(_mutex, portMAX_DELAY);
      if (_nextSendSeq < _nextWriteSeq) {
        _pumpSlot = _ring[_nextSendSeq % _ringCapacity];
        havePkt = true;
        _ring[_nextSendSeq % _ringCapacity].lastSentMs = millis();
        _nextSendSeq++;
      } else if (_ringBaseSeq < _nextSendSeq) {
        AudioPacketSlot &stalled = _ring[_ringBaseSeq % _ringCapacity];
        const uint32_t age = millis() - stalled.lastSentMs;
        if (stalled.lastSentMs > 0 && age >= RETRANSMIT_RETRY_MS &&
            stalled.retries < MAX_PACKET_RETRIES) {
          stalled.retries++;
          stalled.lastSentMs = millis();
          _pumpSlot = stalled;
          havePkt = true;
          isRetransmit = true;
          _retransmitCount++;
        }
      }
      morePending = (_nextSendSeq < _nextWriteSeq);
      xSemaphoreGive(_mutex);

      if (!havePkt)
        break;

      if (!sendBinarySlot(fd, _pumpSlot, isRetransmit)) {
        onClientDisconnected(fd);
        fd = -1;
        break;
      }
    }
  }

  // Check FINALIZING completion & send stream_end once all captured packets
  // have been sent
  if (fd >= 0) {
    bool sendEnd = false;
    xSemaphoreTake(_mutex, portMAX_DELAY);
    if (_ctrl->state() == RecordingState::FINALIZING && !_captureActive &&
        _nextSendSeq >= _nextWriteSeq && !_streamEndSent) {
      _streamEndSent = true;
      _streamEndSentMs = millis();
      sendEnd = true;
    }
    xSemaphoreGive(_mutex);

    if (sendEnd) {
      sendStreamEndJson(fd);
    }
  }

  // Periodic status broadcast & near-limit warning
  const uint32_t now = millis();
  if (fd >= 0 && (now - _lastStatusPushMs >= STATUS_PUSH_INTERVAL_MS)) {
    _lastStatusPushMs = now;
    sendStatusJson(fd);
  }

  if (morePending && fd >= 0) {
    schedulePump();
  }
}

bool AudioStreamManager::sendBinarySlot(int fd, AudioPacketSlot &slot,
                                        bool isRetransmit) {
  const uint16_t flags = slot.flags | (isRetransmit ? PKT_FLAG_RETRANSMIT : 0);

  // Pack 28-byte little-endian header: magic(4), sessionId(4), seq(4),
  // sampleOffset(8), payloadBytes(2), flags(2), crc32(4)
  auto writeU32 = [&](size_t off, uint32_t v) {
    _txFrameBuf[off + 0] = static_cast<uint8_t>(v & 0xFF);
    _txFrameBuf[off + 1] = static_cast<uint8_t>((v >> 8) & 0xFF);
    _txFrameBuf[off + 2] = static_cast<uint8_t>((v >> 16) & 0xFF);
    _txFrameBuf[off + 3] = static_cast<uint8_t>((v >> 24) & 0xFF);
  };
  auto writeU16 = [&](size_t off, uint16_t v) {
    _txFrameBuf[off + 0] = static_cast<uint8_t>(v & 0xFF);
    _txFrameBuf[off + 1] = static_cast<uint8_t>((v >> 8) & 0xFF);
  };

  writeU32(0, PKT_MAGIC);
  writeU32(4, slot.sessionId);
  writeU32(8, slot.seq);
  writeU32(12, static_cast<uint32_t>(slot.sampleOffset & 0xFFFFFFFFULL));
  writeU32(16,
           static_cast<uint32_t>((slot.sampleOffset >> 32) & 0xFFFFFFFFULL));
  writeU16(20, slot.payloadBytes);
  writeU16(22, flags);

  memcpy(_txFrameBuf + 28, slot.pcm, slot.payloadBytes);

  // CRC-32 computed across header bytes [0..23] + PCM payload
  uint32_t crc = crc32Update(0, _txFrameBuf, 24);
  crc = crc32Update(crc, _txFrameBuf + 28, slot.payloadBytes);
  writeU32(24, crc);

  httpd_ws_frame_t frame;
  memset(&frame, 0, sizeof(frame));
  frame.type = HTTPD_WS_TYPE_BINARY;
  frame.payload = _txFrameBuf;
  frame.len = 28 + slot.payloadBytes;

  return httpd_ws_send_frame_async(_server, fd, &frame) == ESP_OK;
}

void AudioStreamManager::sendSimpleMsg(int fd, const String &payload) {
  if (fd < 0 || !_server)
    return;
  if (httpd_ws_get_fd_info(_server, fd) != HTTPD_WS_CLIENT_WEBSOCKET)
    return;
  httpd_ws_frame_t frame;
  memset(&frame, 0, sizeof(frame));
  frame.type = HTTPD_WS_TYPE_TEXT;
  frame.payload =
      reinterpret_cast<uint8_t *>(const_cast<char *>(payload.c_str()));
  frame.len = payload.length();
  httpd_ws_send_frame_async(_server, fd, &frame);
}

void AudioStreamManager::sendStreamEndJson(int fd) {
  StaticJsonDocument<256> doc;
  doc["type"] = "stream_end";
  doc["sessionId"] = _sessionIdStr;
  doc["packetCount"] = _nextWriteSeq;
  doc["sampleCount"] = static_cast<uint32_t>(_capturedSamples);
  doc["expectedWavBytes"] = static_cast<uint32_t>(
      _capturedSamples * AUDIO_BYTES_PER_SAMPLE + WAV_HEADER_BYTES);
  doc["stopReason"] = _stopReason;
  String s;
  serializeJson(doc, s);
  sendSimpleMsg(fd, s);
}

void AudioStreamManager::sendStatusJson(int fd, const char *eventType,
                                        const char *extraMsg) {
  StaticJsonDocument<512> doc;
  xSemaphoreTake(_mutex, portMAX_DELAY);
  const RecordingState st = _ctrl->state();
  const uint32_t elapsed =
      (st == RecordingState::RECORDING || st == RecordingState::RECONNECTING ||
       st == RecordingState::FINALIZING)
          ? (millis() - _sessionStartMs)
          : 0;
  doc["type"] = eventType ? eventType : "status";
  if (extraMsg)
    doc["message"] = extraMsg;
  else if (_lastError.length() > 0 && st == RecordingState::ERROR)
    doc["message"] = _lastError;
  doc["state"] = DeviceControl::stateToString(st);
  doc["sessionId"] = _sessionIdStr;
  doc["micOk"] = _mic->isInitialized();
  doc["micHealth"] = MicrophoneDriver::healthToString(_latestMicHealth);
  doc["rms"] = _latestRms;
  doc["peak"] = _latestPeak;
  doc["elapsedMs"] = elapsed;
  doc["warningNearLimit"] = _limitWarningSent;
  doc["bufferSeconds"] = bufferCapacitySeconds();
  doc["unackedSlots"] = static_cast<uint32_t>(_nextWriteSeq - _ringBaseSeq);
  doc["retransmits"] = _retransmitCount;
  doc["wifiClients"] = WiFi.softAPgetStationNum();
  doc["ledOn"] = _ctrl->isLedOn();
  xSemaphoreGive(_mutex);

  String s;
  serializeJson(doc, s);
  sendSimpleMsg(fd, s);
}

void AudioStreamManager::loopTick() {
  // Check physical debounced stop button
  if (_ctrl->consumeStopButtonPressed()) {
    stopRecording("PHYSICAL_D5_BUTTON");
  }

  const uint32_t now = millis();

  // Detect stale WebSocket client when idle/recording
  xSemaphoreTake(_mutex, portMAX_DELAY);
  const int owner = _ownerFd;
  const RecordingState st = _ctrl->state();
  const uint32_t lastHb = _lastClientHeartbeatMs;
  const uint32_t finRef = _streamEndSent ? _streamEndSentMs : _finalizeStartMs;
  const bool finTimedOut = (st == RecordingState::FINALIZING && finRef > 0 &&
                            (now - finRef > FINALIZE_ACK_TIMEOUT_MS));
  if ((st == RecordingState::RECORDING || st == RecordingState::RECONNECTING) &&
      !_limitWarningSent &&
      (_capturedSamples >=
       static_cast<uint64_t>(AUDIO_SAMPLE_RATE) * WARN_RECORDING_SECONDS)) {
    _limitWarningSent = true;
    Serial.println(
        "[REC] WARNING: 9m30s elapsed (30s left before 10:00 auto-stop).");
  }
  xSemaphoreGive(_mutex);

  if (owner >= 0 && (now - lastHb > CLIENT_HEARTBEAT_TIMEOUT_MS)) {
    if (st == RecordingState::RECORDING) {
      Serial.println("[WS] Heartbeat timeout while recording -> RECONNECTING.");
      onClientDisconnected(owner);
    }
  }

  if (finTimedOut) {
    xSemaphoreTake(_mutex, portMAX_DELAY);
    _ctrl->setState(RecordingState::ERROR);
    _lastError = "Phone did not confirm IndexedDB storage within timeout.";
    xSemaphoreGive(_mutex);
    Serial.println("[REC] ERROR: Finalize acknowledgment timeout.");
  }

  // Idle microphone health refresh & rate-limited periodic pump (avoid flooding
  // httpd every 2ms!)
  if (st == RecordingState::IDLE || st == RecordingState::READY ||
      st == RecordingState::COMPLETED || st == RecordingState::ERROR) {
    static uint32_t lastIdleSampleMs = 0;
    if (now - lastIdleSampleMs >= 600 && _mic->isInitialized()) {
      lastIdleSampleMs = now;
      int16_t probe[160];
      MicFrameStats fst;
      if (_mic->captureBlock(probe, 160, fst)) {
        _latestRms = fst.pcmRms;
        _latestPeak = fst.pcmPeak;
        _latestMicHealth = fst.health;
      }
      schedulePump();
    }
  } else if ((st == RecordingState::RECORDING ||
              st == RecordingState::FINALIZING) &&
             (now - _lastLoopPumpMs >= 500)) {
    _lastLoopPumpMs = now;
    schedulePump();
  }
}

float AudioStreamManager::bufferCapacitySeconds() const {
  return (static_cast<float>(_ringCapacity) * PACKET_DURATION_MS) / 1000.0f;
}

size_t AudioStreamManager::unackedSlots() const {
  return (_nextWriteSeq >= _ringBaseSeq) ? (_nextWriteSeq - _ringBaseSeq) : 0;
}
