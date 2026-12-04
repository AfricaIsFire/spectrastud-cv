// Brickognize's parts endpoint accepts query_image as a multipart upload.
// API schema: https://api.brickognize.com/openapi.json
const BRICKOGNIZE_PARTS_URL = "https://api.brickognize.com/predict/parts/?top_k_items=1";
const PHOTO_SORT_TIMEOUT_MS = 45000;

function setupPhotoSort() {
  const startButton = document.getElementById("start-sorting");
  const modePanel = startButton.closest(".sort-panel");
  const previewPanel = document.getElementById("sort-photo-preview");
  const uploadStep = document.getElementById("sort-photo-upload");
  const loadingStep = document.getElementById("sort-photo-loading");
  const resultStep = document.getElementById("sort-photo-result");
  const steps = [uploadStep, loadingStep, resultStep];

  const form = document.getElementById("sort-photo-form");
  const photoInput = document.getElementById("sort-photo-file");
  const uploadError = document.getElementById("sort-photo-error");
  const emptyResult = document.getElementById("sort-photo-empty");
  const matchCard = document.getElementById("sort-photo-match");
  const thumbnail = document.getElementById("sort-photo-thumbnail");
  let activeRequest = null;

  // Only the current screen is visible or reachable by keyboard.
  function showStep(step, focusTarget = step?.querySelector("h1") ?? startButton) {
    modePanel.hidden = step !== null;
    previewPanel.hidden = step === null;
    for (const screen of steps) {
      screen.hidden = screen !== step;
    }
    focusTarget.focus();
  }

  function openUpload() {
    form.reset();
    uploadError.textContent = "";
    showStep(uploadStep);
  }

  function showUploadError(message) {
    showStep(uploadStep, photoInput);
    uploadError.textContent = message;
  }

  function showResult(match) {
    matchCard.hidden = !match;
    emptyResult.hidden = Boolean(match);
    if (match) {
      document.getElementById("sort-photo-name").textContent = match.name;
      document.getElementById("sort-photo-number").textContent = match.id;
      document.getElementById("sort-photo-score").textContent = `${Math.round(match.score * 100)}%`;

      thumbnail.hidden = typeof match.img_url !== "string" || !match.img_url.startsWith("https://");
      if (!thumbnail.hidden) thumbnail.src = match.img_url;
    }
    showStep(resultStep);
  }

  // Take over Start Sorting before the original demo message handler runs.
  startButton.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    openUpload();
  }, { capture: true });

  document.getElementById("sort-photo-again").addEventListener("click", openUpload);
  for (const button of previewPanel.querySelectorAll("[data-sort-photo-back]")) {
    button.addEventListener("click", () => {
      form.reset();
      showStep(null);
    });
  }

  photoInput.addEventListener("change", () => { uploadError.textContent = ""; });
  thumbnail.addEventListener("error", () => { thumbnail.hidden = true; });

  document.getElementById("sort-photo-cancel").addEventListener("click", () => {
    const request = activeRequest;
    activeRequest = null;
    request?.abort();
    showStep(uploadStep);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (activeRequest) return;

    const photo = photoInput.files[0];
    if (!photo?.size || (photo.type && !photo.type.startsWith("image/"))) {
      showUploadError("Choose an image file, such as a JPEG or PNG.");
      return;
    }

    // FormData uses the input name from the form and lets the browser add the multipart boundary.
    const body = new FormData(form);
    const request = new AbortController();
    activeRequest = request;
    uploadError.textContent = "";
    showStep(loadingStep);
    const timeout = window.setTimeout(() => request.abort(), PHOTO_SORT_TIMEOUT_MS);

    try {
      const response = await fetch(BRICKOGNIZE_PARTS_URL, { method: "POST", body, signal: request.signal });
      if (activeRequest !== request) return; // a canceled request might finish after another photo is submitted

      if (!response.ok) {
        showUploadError(`Brickognize returned error ${response.status}. Try again or choose a different photo.`);
        return;
      }

      const { items } = await response.json();
      if (activeRequest !== request) return;
      if (!Array.isArray(items)) throw new Error("Missing Brickognize results");
      showResult(items[0]);
    } catch {
      if (activeRequest !== request) return;
      const message = request.signal.aborted
        ? "Brickognize took too long to respond. Try again."
        : "Could not get a result from Brickognize. Check your connection and try again.";
      showUploadError(message);
    } finally {
      window.clearTimeout(timeout);
      if (activeRequest === request) activeRequest = null;
    }
  });
}

setupPhotoSort();
