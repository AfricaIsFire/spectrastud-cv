"""Local StudFinder scanner. Run with python -m uvicorn scanner:app."""
import os
from pathlib import Path
from collections import OrderedDict
from threading import Condition, Thread
from time import monotonic
from uuid import UUID, uuid4
import photo_batch

import cv2
import numpy as np
import requests
from fastapi import Body, FastAPI, HTTPException, Query
from fastapi.responses import RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent
SCANS = ROOT / "brick_crops"
SCANS.mkdir(exist_ok=True)
CAMERA = os.environ.get("IP_WEBCAM_URL", "").rstrip("/")
app = FastAPI()
# Keep consuming the MJPEG stream so a paused tab never builds a queue of old frames.
camera_state = Condition()
reader = None
latest = None
received = 0.0
frames = OrderedDict()


def read_stream():
    global latest, received, reader
    source = CAMERA if CAMERA.endswith("/video") else CAMERA + "/video"
    stream = cv2.VideoCapture(source, cv2.CAP_FFMPEG, [
        cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 5000, cv2.CAP_PROP_READ_TIMEOUT_MSEC, 5000
    ])
    try:
        while stream.isOpened():
            ok, frame = stream.read()
            if not ok:
                break
            with camera_state:
                latest = frame
                received = monotonic()
                camera_state.notify_all()
    finally:
        stream.release()
        with camera_state:
            latest = None
            reader = None
            camera_state.notify_all()


def capture():
    global reader
    if not CAMERA:
        raise HTTPException(503, "Set IP_WEBCAM_URL to the address shown on your phone.")
    with camera_state:
        if reader is None:
            reader = Thread(target=read_stream, daemon=True)
            reader.start()
        camera_state.wait_for(lambda: latest is not None or reader is None, timeout=6)
        if latest is None or monotonic() - received > 5:
            raise HTTPException(503, "Could not read the phone's /video stream.")
        return latest


def detect(frame, sensitivity, min_area):
    # Closed color boundaries split neighboring regions, even at similar brightness.
    scale = min(1.0, 800 / max(frame.shape[:2]))
    small = cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(cv2.bilateralFilter(small, 7, 40, 40), cv2.COLOR_BGR2LAB)
    threshold = 70 - sensitivity
    edges = np.zeros(small.shape[:2], dtype=np.uint8)
    for channel in cv2.split(lab):
        edges |= cv2.Canny(channel, threshold, threshold * 2)
    edges = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    edges = cv2.dilate(edges, np.ones((3, 3), np.uint8))
    contours, hierarchy = cv2.findContours(255 - edges, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    height, width = edges.shape
    boxes = []
    mask = np.zeros_like(edges)
    for index, contour in enumerate(contours):
        x, y, w, h = cv2.boundingRect(contour)
        if hierarchy[0, index, 3] >= 0 or x == 0 or y == 0 or x+w == width or y+h == height:
            continue
        area = cv2.contourArea(contour)
        if area < min_area * scale ** 2 or area < 0.28 * w*h:
            continue
        cv2.drawContours(mask, [contour], -1, 255, -1)
        boxes.append(tuple(round(v / scale) for v in (x, y, w, h)))
    boxes.sort(key=lambda box: (box[1], box[0]))
    mask = cv2.resize(mask, (frame.shape[1], frame.shape[0]), interpolation=cv2.INTER_NEAREST)
    marked = frame.copy()
    for number, (x, y, w, h) in enumerate(boxes, 1):
        cv2.rectangle(marked, (x, y), (x+w-1, y+h-1), (0, 255, 0), 2)
        cv2.putText(marked, str(number), (x, max(20, y-4)), cv2.FONT_HERSHEY_SIMPLEX,
                    0.65, (0, 255, 0), 2)
    return mask, boxes, marked


Sensitivity = Query(36, ge=0, le=50)
MinArea = Query(150, ge=1, le=2000)


@app.get("/api/preview")
def preview(sensitivity: int = Sensitivity, min_area: int = MinArea, mask_view: bool = False):
    frame = capture()
    mask, boxes, marked = detect(frame, sensitivity, min_area)
    token = uuid4().hex
    with camera_state:
        frames[token] = (frame, boxes, mask, marked)
        while len(frames) > 6:
            frames.popitem(last=False)
    view = mask if mask_view else marked
    return Response(cv2.imencode(".jpg", view)[1].tobytes(), media_type="image/jpeg",
                    headers={"Cache-Control": "no-store", "X-Frame-ID": token})


def identify(path):
    try:
        with path.open("rb") as photo:
            r = requests.post("https://api.brickognize.com/predict/parts/",
                              params={"top_k_items": 3},
                              files={"query_image": (path.name, photo, "image/jpeg")}, timeout=30)
        r.raise_for_status()
        return {"matches": r.json()["items"]}
    except (requests.RequestException, ValueError, KeyError):
        return {"error": "Brickognize lookup failed. The crop is saved."}


@app.post("/api/scan")
def scan(frame_id: str):
    with camera_state:
        snapshot = frames.get(frame_id)
    if snapshot is None:
        raise HTTPException(409, "Preview expired. Wait for the live feed and capture again.")
    frame, boxes, mask, marked = snapshot
    folder = SCANS / uuid4().hex
    folder.mkdir()

    def save(name, image):
        if not cv2.imwrite(str(folder / name), image):
            raise HTTPException(500, "Could not save scan image.")
        return f"/scans/{folder.name}/{name}"

    result = {"original": save("full_original.jpg", frame),
              "numbered": save("full_numbered.jpg", marked),
              "mask": save("detection_mask.png", mask), "pieces": []}
    height, width = frame.shape[:2]
    for number, (x, y, w, h) in enumerate(boxes, 1):
        crop = frame[max(0, y-12):min(height, y+h+12), max(0, x-12):min(width, x+w+12)]
        name = f"brick_{number:02d}.jpg"
        url = save(name, crop)
        result["pieces"].append({"number": number, "image": url, **identify(folder / name)})
    return result


@app.post("/api/photos")
def upload_photo(photo: bytes = Body(media_type="image/jpeg")):
    if not photo or len(photo) > 25 * 1024 * 1024:
        raise HTTPException(400, "Choose a photo smaller than 25 MB.")
    image = cv2.imdecode(np.frombuffer(photo, np.uint8), cv2.IMREAD_COLOR)
    if image is None or min(image.shape[:2]) < 16:
        raise HTTPException(400, "Could not read this photo.")
    folder = SCANS / uuid4().hex
    folder.mkdir()
    count = photo_batch.prepare(image, folder)
    return {"id": folder.name, "count": count}


@app.post("/api/photos/{scan_id}/pieces/{number}")
def identify_photo_piece(scan_id: UUID, number: int):
    path = SCANS / scan_id.hex / f"brick_{number:02d}.jpg"
    if not path.is_file():
        raise HTTPException(404, "Crop unavailable.")
    return identify(path)


@app.get("/")
def home():
    return RedirectResponse("/new_sort.html")


app.mount("/scans", StaticFiles(directory=SCANS), name="scans")
app.mount("/", StaticFiles(directory=ROOT / "temp", html=True), name="frontend")
