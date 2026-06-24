import cv2
import numpy as np
import os
import sys
import time
import threading
from collections import Counter, deque
from flask import Flask, Response, jsonify, request

app = Flask(__name__)

# ================= CLASS LABELS =================
CLASSES = ['happy', 'nervous', 'sleep', 'sleepy']

# ================= GLOBAL STATES =================
interpreter = None
input_details = None
output_details = None

try:
    tflite_path = "gesture.tflite"
    if os.path.exists(tflite_path):
        try:
            from tflite_runtime.interpreter import Interpreter
            interpreter = Interpreter(model_path=tflite_path)
            print("[+] Loaded TFLite interpreter from tflite_runtime.")
        except ImportError:
            import tensorflow as tf
            interpreter = tf.lite.Interpreter(model_path=tflite_path)
            print("[+] Loaded TFLite interpreter from tensorflow.")

        interpreter.allocate_tensors()
        input_details  = interpreter.get_input_details()
        output_details = interpreter.get_output_details()
        print(f"[+] TFLite gesture model loaded: {tflite_path}")
    else:
        print(f"[!] TFLite model not found: {tflite_path}")
except Exception as e:
    print(f"[-] Failed to load TFLite model: {e}")

# ================= CONCURRENT CAMERA STREAM MANAGER =================
active_streams = {}
streams_lock   = threading.Lock()

# Pre-build offline placeholder frame once
_OFFLINE_FRAME_BYTES = None
def _build_offline_frame():
    global _OFFLINE_FRAME_BYTES
    f = np.full((480, 640, 3), (248, 250, 252), dtype=np.uint8)
    cv2.rectangle(f, (20, 20), (620, 460), (203, 213, 225), 1)
    cv2.putText(f, "CAMERA OFFLINE",            (195, 225),
                cv2.FONT_HERSHEY_SIMPLEX, 0.85, (59, 130, 246), 2, cv2.LINE_AA)
    cv2.putText(f, "No active video stream detected", (175, 265),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5,  (100, 116, 139), 1, cv2.LINE_AA)
    _, buf = cv2.imencode('.jpg', f, [cv2.IMWRITE_JPEG_QUALITY, 75])
    _OFFLINE_FRAME_BYTES = buf.tobytes()

_build_offline_frame()


class CameraStream:
    def __init__(self, ip_cam):
        self.ip_cam = ip_cam
        self.cap    = None

        # ---- Frame buffer (protected by frame_lock) ----
        self.frame_lock         = threading.Lock()
        self.latest_frame       = None   # full-res BGR for streaming
        self.latest_frame_small = None   # 128x128 RGB for inference
        self.last_frame_time    = 0.0

        # ---- Gesture state (protected by gesture_lock) ----
        # TWO separate locks: frame reads and gesture reads never block each other
        self.gesture_lock       = threading.Lock()
        self.current_gesture    = "no_hand"
        self.confidence         = 0.0
        self.prediction_history = deque(maxlen=5)

        # ---- Camera health ----
        self.camera_state    = "OFFLINE"
        self.read_history    = deque(maxlen=20)
        self.last_access_time = time.time()

        # ---- Preallocated inference buffers (no GC churn) ----
        self.small_frame_buf    = np.zeros((128, 128, 3), dtype=np.uint8)
        self.small_rgb_buf      = np.zeros((128, 128, 3), dtype=np.uint8)
        self.frame_small_copy   = np.zeros((128, 128, 3), dtype=np.uint8)
        self.inference_input    = np.zeros((1, 128, 128, 3), dtype=np.float32)

        self.running = True
        self.capture_thread   = threading.Thread(target=self._capture_loop,   daemon=True)
        self.inference_thread = threading.Thread(target=self._inference_loop, daemon=True)
        self.capture_thread.start()
        self.inference_thread.start()

    # ------------------------------------------------------------------
    def _capture_loop(self):
        print(f"[+] Capture thread started: {self.ip_cam}")
        try:
            # Parse as integer if it is a local webcam index
            cam_source = int(self.ip_cam) if str(self.ip_cam).isdigit() else self.ip_cam
            self.cap = cv2.VideoCapture(cam_source)
            if self.cap.isOpened():
                self.cap.set(cv2.CAP_PROP_FRAME_WIDTH,  640)
                self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
                self.cap.set(cv2.CAP_PROP_BUFFERSIZE,   1)
        except Exception as e:
            print(f"[-] Connection failed: {self.ip_cam}: {e}")

        while self.running:
            now = time.time()
            if now - self.last_access_time > 30:
                print(f"[*] Idle timeout — stopping: {self.ip_cam}")
                self.running = False
                break

            if self.cap is not None and self.cap.isOpened():
                try:
                    success, frame = self.cap.read()
                    if success:
                        self.read_history.append(1)
                        cv2.resize(frame, (128, 128), dst=self.small_frame_buf)
                        cv2.cvtColor(self.small_frame_buf, cv2.COLOR_BGR2RGB,
                                     dst=self.small_rgb_buf)
                        with self.frame_lock:
                            self.latest_frame = frame
                            if self.latest_frame_small is None:
                                self.latest_frame_small = np.zeros((128, 128, 3), dtype=np.uint8)
                            np.copyto(self.latest_frame_small, self.small_rgb_buf)
                            self.last_frame_time = now
                    else:
                        self.read_history.append(0)
                except Exception:
                    self.read_history.append(0)
            else:
                self.read_history.append(0)
                try:
                    if self.cap is not None:
                        self.cap.release()
                    cam_source = int(self.ip_cam) if str(self.ip_cam).isdigit() else self.ip_cam
                    self.cap = cv2.VideoCapture(cam_source)
                    if self.cap.isOpened():
                        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH,  640)
                        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
                        self.cap.set(cv2.CAP_PROP_BUFFERSIZE,   1)
                except Exception:
                    pass
                time.sleep(3.0)

            time.sleep(0.01)

        if self.cap is not None:
            self.cap.release()
            self.cap = None
        print(f"[-] Capture thread stopped: {self.ip_cam}")

    # ------------------------------------------------------------------
    def _inference_loop(self):
        print(f"[+] Inference thread started: {self.ip_cam}")
        prev_was_no_hand = True   # track transitions to clear history cleanly

        while self.running:
            t0 = time.time()

            # --- Camera health ---
            now   = time.time()
            ratio = sum(self.read_history) / len(self.read_history) \
                    if self.read_history else 0.0

            if ratio == 0.0 or (now - self.last_frame_time > 5.0):
                self.camera_state = "OFFLINE"
            elif ratio < 0.85:
                self.camera_state = "DEGRADED"
            else:
                self.camera_state = "ONLINE"

            # --- Decide gesture ---
            if self.camera_state == "OFFLINE":
                with self.gesture_lock:
                    self.current_gesture = "camera_offline"
                    self.confidence      = 0.0
                    self.prediction_history.clear()
                prev_was_no_hand = True

            elif interpreter is not None:
                # Grab a safe copy of the latest small frame
                has_frame = False
                with self.frame_lock:
                    if self.latest_frame_small is not None:
                        np.copyto(self.frame_small_copy, self.latest_frame_small)
                        has_frame = True

                if has_frame:
                    try:
                        # Normalize into inference buffer (never touch the source copy)
                        np.copyto(self.inference_input[0],
                                  self.frame_small_copy.astype(np.float32))
                        self.inference_input[0] /= 255.0

                        interpreter.set_tensor(input_details[0]['index'],
                                               self.inference_input)
                        interpreter.invoke()

                        out        = interpreter.get_tensor(output_details[0]['index'])
                        confidence = float(np.max(out))
                        raw_idx    = int(np.argmax(out))
                        raw_class  = CLASSES[raw_idx]

                        # Detect skin color to check if a hand is present (RGB source)
                        hsv = cv2.cvtColor(self.frame_small_copy, cv2.COLOR_RGB2HSV)
                        lower_skin = np.array([0, 15, 60], dtype=np.uint8)
                        upper_skin = np.array([25, 255, 255], dtype=np.uint8)
                        mask = cv2.inRange(hsv, lower_skin, upper_skin)
                        skin_pixels = np.sum(mask > 0)
                        is_hand_present = skin_pixels >= 250

                        # ---- Confidence & Presence gate ----
                        # Below 0.65 or no skin pixels -> no hand present
                        if confidence >= 0.65 and is_hand_present:
                            raw_pred = raw_class
                            # Coming back from no_hand: reset stale votes so new
                            # gesture shows immediately instead of being outvoted
                            if prev_was_no_hand:
                                with self.gesture_lock:
                                    self.prediction_history.clear()
                            prev_was_no_hand = False

                            with self.gesture_lock:
                                self.prediction_history.append(raw_pred)
                                self.current_gesture = Counter(
                                    self.prediction_history
                                ).most_common(1)[0][0]
                                self.confidence = confidence

                        else:
                            # Low confidence / no hand — clear history immediately
                            # so old votes don't keep a stale gesture alive
                            if not prev_was_no_hand:
                                with self.gesture_lock:
                                    self.prediction_history.clear()
                            prev_was_no_hand = True

                            with self.gesture_lock:
                                self.current_gesture = "no_hand"
                                self.confidence      = confidence

                    except Exception as ex:
                        print(f"[-] Inference error: {ex}")
                        with self.gesture_lock:
                            self.current_gesture = "no_hand"
                            self.confidence      = 0.0
                        prev_was_no_hand = True
                else:
                    with self.gesture_lock:
                        self.current_gesture = "no_hand"
                        self.confidence      = 0.0
                    prev_was_no_hand = True

            else:
                # No model loaded — strictly return no_hand
                with self.gesture_lock:
                    self.current_gesture = "no_hand"
                    self.confidence      = 0.0

            # 80 ms tick
            elapsed    = time.time() - t0
            sleep_time = 0.080 - elapsed
            if sleep_time > 0:
                time.sleep(sleep_time)

        print(f"[-] Inference thread stopped: {self.ip_cam}")


# ------------------------------------------------------------------
def get_camera_stream(ip_cam: str):
    ip_cam = ip_cam.strip()
    while ip_cam.endswith('+') or ip_cam.endswith(' '):
        ip_cam = ip_cam.rstrip('+').rstrip(' ')
    if not ip_cam:
        return None
    if "localhost:5000" in ip_cam or "127.0.0.1:5000" in ip_cam:
        return None
    
    # If it is a local webcam index, skip URL normalization
    if not ip_cam.isdigit():
        if not ip_cam.startswith(("http://", "https://")):
            ip_cam = "http://" + ip_cam
        path_part = ip_cam.replace("http://", "").replace("https://", "")
        if "/" not in path_part.rstrip("/"):
            ip_cam = ip_cam.rstrip("/") + "/video"

    with streams_lock:
        stream = active_streams.get(ip_cam)
        if stream is None or not stream.running:
            stream = CameraStream(ip_cam)
            active_streams[ip_cam] = stream
        else:
            stream.last_access_time = time.time()
    return stream


# ================= OVERLAY =================
_CLR_BG_GESTURE = (30,  30,  30)    # dark  — gesture detected
_CLR_BG_NOHAND  = (180, 80,  20)    # amber — no hand
_CLR_BG_OFFLINE = (0,   0,   0)     # black — camera offline
_CLR_TEXT       = (255, 255, 255)


def _draw_overlay(frame, gesture: str, confidence: float):
    h, w   = frame.shape[:2]
    bar_y  = h - 50

    if gesture == "camera_offline":
        bg    = _CLR_BG_OFFLINE
        label = "CAMERA OFFLINE"
        extra = ""
    elif gesture == "no_hand":
        bg    = _CLR_BG_NOHAND
        label = "NO HAND DETECTED"
        extra = f"   ({confidence * 100:.1f}%)"
    else:
        bg    = _CLR_BG_GESTURE
        label = gesture.upper()
        extra = f"   {confidence * 100:.1f}%"

    cv2.rectangle(frame, (0, bar_y), (w, h), bg, -1)
    cv2.putText(frame, label + extra,
                (12, h - 16),
                cv2.FONT_HERSHEY_SIMPLEX, 0.62, _CLR_TEXT, 2, cv2.LINE_AA)


# ================= FLASK ROUTES =================
@app.route('/video_feed')
def video_feed():
    ip_cam = request.args.get('ip_cam', '')
    stream = get_camera_stream(ip_cam)
    if stream is None:
        return "Invalid camera URL", 400

    def gen_frames(s):
        encode_params = [cv2.IMWRITE_JPEG_QUALITY, 80]
        while s.running:
            frame_bytes = None

            # Read frame and gesture under their respective locks
            frame = None
            with s.frame_lock:
                if s.camera_state != "OFFLINE" and s.latest_frame is not None:
                    frame = s.latest_frame.copy()

            if frame is not None:
                with s.gesture_lock:
                    gesture    = s.current_gesture
                    confidence = s.confidence

                _draw_overlay(frame, gesture, confidence)
                ok, buf = cv2.imencode('.jpg', frame, encode_params)
                if ok:
                    frame_bytes = buf.tobytes()
            else:
                frame_bytes = _OFFLINE_FRAME_BYTES

            if frame_bytes:
                yield (b'--frame\r\n'
                       b'Content-Type: image/jpeg\r\n\r\n'
                       + frame_bytes + b'\r\n')

            time.sleep(0.033)   # ~30 fps

    return Response(gen_frames(stream),
                    mimetype='multipart/x-mixed-replace; boundary=frame')


@app.route('/gesture')
def get_gesture():
    ip_cam = request.args.get('ip_cam', '')
    stream = get_camera_stream(ip_cam)
    if stream is None:
        return jsonify({"gesture": "camera_offline",
                        "camera_state": "OFFLINE",
                        "confidence": 0.0})
    with stream.gesture_lock:
        return jsonify({
            "gesture":      stream.current_gesture,
            "camera_state": stream.camera_state,
            "confidence":   round(stream.confidence, 4)
        })


@app.route('/health')
def health():
    with streams_lock:
        n_active = sum(1 for s in active_streams.values() if s.running)
    return jsonify({
        "status":         "healthy",
        "tflite_loaded":  interpreter is not None,
        "active_streams": n_active
    })


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--test':
        print("[+] Python model server packages check: OK.")
        sys.exit(0)
    print("[*] Starting gesture model server on port 5000...")
    app.run(host='0.0.0.0', port=5000, threaded=True)