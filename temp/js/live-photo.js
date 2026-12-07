(() => {
const el = id => document.getElementById(id);
const video = el("video");
const canvas = el("still");
let stream;
let generation = 0;

const panel = el("live-identification");
let opener;
let uploads;
for (const button of document.querySelectorAll("[data-live-photo]")) {
  button.onclick = () => {
    opener = button;
    opener.closest(".sort-panel").hidden = true;
    panel.hidden = false;
    panel.querySelector("h1").focus();
  };
}

el("leave-identification").onclick = () => {
  generation++;
  uploads?.abort();
  stopCamera();
  controls("idle");
  el("status").textContent = "";
  el("result").hidden = true;
  panel.hidden = true;
  opener.closest(".sort-panel").hidden = false;
  opener.focus();
};
if (location.hash === "#live-photo") document.querySelector("[data-live-photo]").click();

function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
}

function controls(state) {
  for (const [id, states] of Object.entries({
    open: ["idle"], take: ["live"], retake: ["review"], upload: ["review"],
    cancel: ["opening", "live", "review"], video: ["live"], still: ["review", "uploading"]
  })) el(id).hidden = !states.includes(state);
}

async function openCamera() {
  const request = ++generation;
  controls("opening");
  el("status").textContent = "Opening camera…";
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Error("Open this page using localhost or HTTPS to use the camera.");
    const camera = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    if (request !== generation) {
      camera.getTracks().forEach(track => track.stop());
      return;
    }
    stream = camera;
    video.srcObject = camera;
    await video.play();
    if (request !== generation) return;
    el("result").hidden = true;
    controls("live");
    el("status").textContent = "";
  } catch (error) {
    if (request !== generation) return;
    stopCamera();
    controls("idle");
    el("status").textContent = error.name === "NotAllowedError" ? "Allow camera access in your browser and try again." : error.message;
  }
}

el("open").onclick = el("retake").onclick = openCamera;
el("cancel").onclick = () => {
  generation++;
  stopCamera();
  controls("idle");
  el("status").textContent = "";
};
window.addEventListener("pagehide", () => { generation++; stopCamera(); });
el("take").onclick = () => {
  if (!video.videoWidth) return;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  stopCamera();
  controls("review");
};

async function post(url, options = {}) {
  const response = await fetch(url, { method: "POST", ...options });
  if (!response.ok) throw Error("Request failed (" + response.status + ").");
  return response.json();
}

el("upload").onclick = async () => {
  const request = ++generation;
  uploads = new AbortController();
  const signal = uploads.signal;
  controls("uploading");
  el("status").textContent = "Detecting pieces…";
  try {
    const photo = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.95));
    if (!photo) throw Error("Could not encode the captured photo.");
    const { id, count } = await post("/api/photos", { headers: { "Content-Type": "image/jpeg" }, body: photo, signal });
    if (generation !== request) return;
    const folder = "/scans/" + id + "/";
    el("numbered").src = folder + "numbered.jpg";
    el("pieces").replaceChildren();
    el("result").hidden = false;
    canvas.hidden = true;
    for (let n = 1; n <= count; n++) {
      el("status").textContent = "Identifying region " + n + " of " + count + "…";
      const card = document.createElement("article");
      card.className = "sort-mode-card p-3";
      const heading = document.createElement("h3");
      heading.className = "h6";
      heading.textContent = "Region " + n;
      const image = document.createElement("img");
      image.src = folder + "brick_" + String(n).padStart(2, "0") + ".jpg";
      image.alt = "Crop for region " + n;
      const label = document.createElement("p");
      label.className = "mt-2 mb-0";
      card.append(heading, image, label);
      el("pieces").append(card);
      try {
        const result = await post("/api/photos/" + id + "/pieces/" + n, { signal });
        if (generation !== request) return;
        const best = result.matches?.[0];
        label.textContent = best ? best.name + " · ID " + best.id + " · score " + best.score.toFixed(2) : result.error || "No catalog match.";
      } catch (error) {
        if (generation !== request) return;
        label.textContent = error.message;
      }
    }
    el("status").textContent = count ? "Finished checking " + count + " regions." : "No regions detected. Try a closer photo with separated pieces.";
    controls("idle");
  } catch (error) {
    if (generation !== request) return;
    el("status").textContent = error.message;
    controls("review");
  }
};

})();
