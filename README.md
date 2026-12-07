# SpectraStud CV && StudFinder Web App
CSC 4610/15 Software Engineering Capstone Project

See the [synthetic data README](synthetic_data/README.md) for Blender setup and rendering.

## Live scanner on Windows

Start IP Webcam Pro on the phone. Connect the phone and PC to the same Wi-Fi
and open the phone's HTTP address followed by /video in the PC browser.
In Command Prompt, from the repository root, run the following commands.
Replace the example address with the current one shown on the phone.

```bat
python -m pip install -r requirements-scanner.txt
set "IP_WEBCAM_URL=http://10.143.137.82:8080"
python -m uvicorn scanner:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000/ to see the scanner controls. Point the phone at the pile and adjust sensitivity and minimum area until the numbered boxes cover visible pieces. Click the preview and press Space (or use Capture pile). Each capture saves the displayed frame, marked photo, mask, and crops under brick_crops, then queries Brickognize per crop. Similar colors, stud details, clutter, and occlusion can cause merged, split, or extra detections.

## Capture a photo with the browser camera

Run `python -m pip install -r requirements-scanner.txt` and
`python -m uvicorn scanner:app --host 127.0.0.1 --port 8000` from this folder.
Open http://127.0.0.1:8000/ and select **Upload a live photo**. Allow camera
access, take a still, then retake or upload it. StudFinder detects regions
with the batch-photo detector and shows the top Brickognize match per crop.
Use localhost on the laptop or HTTPS for a hosted camera page.
