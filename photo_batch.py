import cv2
import numpy as np

BACKGROUND_THRESHOLD = 24
MIN_AREA_FRACTION = 0.0002
MAX_BOX_FRACTION = 0.15  # For overview photos of several loose pieces.


def detect(photo):
    h, w = photo.shape[:2]
    scale = min(1, 1000 / max(h, w))
    small = cv2.resize(photo, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(cv2.GaussianBlur(small, (5, 5), 0), cv2.COLOR_BGR2LAB).astype(np.float32)
    rows, cols = lab.shape[:2]
    # On a sparsely covered desk, neighborhood medians follow broad highlights
    # while discarding small parts. Downsampling makes the wide filter cheap.
    coarse = cv2.resize(lab, (max(1, cols // 5), max(1, rows // 5)),
                        interpolation=cv2.INTER_AREA).astype(np.uint8)
    window = max(5, round(min(rows, cols) * 0.16 / 5) | 1)
    local_desk = cv2.medianBlur(coarse, window)
    background = cv2.resize(local_desk, (cols, rows), interpolation=cv2.INTER_LINEAR)
    delta = lab - background
    distance = .35 * delta[:, :, 0]**2 + delta[:, :, 1]**2 + delta[:, :, 2]**2
    mask = np.uint8(distance >= BACKGROUND_THRESHOLD**2) * 255
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for contour in contours:
        if cv2.contourArea(contour) >= rows * cols * MIN_AREA_FRACTION:
            x, y, bw, bh = cv2.boundingRect(contour)
            if bw * bh > MAX_BOX_FRACTION * rows * cols:
                continue
            boxes.append((round(x*w/cols), round(y*h/rows),
                          round((x+bw)*w/cols), round((y+bh)*h/rows)))
    return sorted(boxes, key=lambda box: (box[1], box[0])), mask


def prepare(photo, folder):
    boxes, mask = detect(photo)
    numbered = photo.copy()
    height, width = photo.shape[:2]
    enhancer = cv2.createCLAHE(clipLimit=2, tileGridSize=(4, 4))
    for number, (x, y, right, bottom) in enumerate(boxes, 1):
        pad = max(4, round(.06 * max(right-x, bottom-y)))
        crop = photo[max(0,y-pad):min(height,bottom+pad), max(0,x-pad):min(width,right+pad)]
        light, a, b = cv2.split(cv2.cvtColor(crop, cv2.COLOR_BGR2LAB))
        light = cv2.addWeighted(light, .6, enhancer.apply(light), .4, 0)
        save(folder / f"brick_{number:02d}.jpg", cv2.cvtColor(cv2.merge((light,a,b)), cv2.COLOR_LAB2BGR))
        cv2.rectangle(numbered, (x,y), (right-1,bottom-1), (0,255,0), 3)
        cv2.putText(numbered, str(number), (x,max(25,y-6)), cv2.FONT_HERSHEY_SIMPLEX,
                    .9, (0,180,0), 2)
    save(folder / "original.jpg", photo)
    save(folder / "numbered.jpg", numbered)
    save(folder / "mask.png", mask)
    return len(boxes)


def save(path, image):
    if not cv2.imwrite(str(path), image):
        raise OSError(f"Could not save {path}")
