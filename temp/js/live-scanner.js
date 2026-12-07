(() => {
  const el = id => document.getElementById(id);
  const panel = el("live-scanner");
  const status = el("scanner-status");
  const preview = el("camera-preview");
  const results = el("scan-results");
  let busy = false;
  let displayedFrame = null;
  let lastUrl;

  function settings() {
    return new URLSearchParams({
      sensitivity: el("sensitivity").value,
      min_area: el("min-area").value
    });
  }

  async function request(path, method = "GET") {
    const response = await fetch(path, { method });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.detail || "Open New Sort through the local scanner server.");
    }
    return response;
  }

  async function refresh() {
    if (panel.open && panel.getClientRects().length && !busy && !document.hidden) {
      try {
        const query = settings();
        query.set("mask_view", el("mask-view").checked);
        const response = await request("/api/preview?" + query);
        const blob = await response.blob();
        if (!blob.type.startsWith("image/")) throw new Error("Open New Sort through the local scanner server.");
        if (busy) { setTimeout(refresh, 150); return; }
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = URL.createObjectURL(blob);
        el("camera-message").hidden = true;
        displayedFrame = null;
        preview.src = lastUrl;
        await preview.decode();
        displayedFrame = response.headers.get("X-Frame-ID");
        el("scan").disabled = busy || !displayedFrame;
        preview.hidden = false;
        preview.alt = "Live camera preview";
      } catch (error) {
        displayedFrame = null;
        el("scan").disabled = true;
        preview.hidden = true;
        el("camera-message").hidden = false;
        el("camera-message").textContent = error.message;
      }
    }
    setTimeout(refresh, 150);
  }

  function image(parent, url, label, width) {
    const figure = document.createElement("figure");
    const img = document.createElement("img");
    img.src = url;
    img.alt = label;
    img.width = width;
    img.className = "img-fluid rounded";
    const caption = document.createElement("figcaption");
    caption.textContent = label;
    figure.append(img, caption);
    parent.append(figure);
  }

  function showResults(data) {
    results.replaceChildren();
    image(results, data.numbered, "Numbered scan", 720);
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Original photo and detection mask";
    details.append(summary);
    image(details, data.original, "Original photo", 720);
    image(details, data.mask, "Detection mask", 720);
    results.append(details);
    for (const piece of data.pieces) {
      image(results, piece.image, "Brick " + piece.number, 160);
      const list = document.createElement("ul");
      for (const match of piece.matches || []) {
        const item = document.createElement("li");
        item.textContent = match.id + " · " + match.name + " · score " + match.score.toFixed(2);
        list.append(item);
      }
      if (!list.children.length) list.textContent = piece.error || "No catalog matches.";
      results.append(list);
    }
  }

  async function scan() {
    if (busy || !displayedFrame) return;
    busy = true;
    el("scan").disabled = true;
    status.textContent = "Identifying the regions in this frame…";
    try {
      const response = await request("/api/scan?frame_id=" + displayedFrame, "POST");
      const data = await response.json();
      showResults(data);
      status.textContent = data.pieces.length + " candidate regions captured.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      el("scan").disabled = !displayedFrame;
    }
  }

  el("scan").onclick = scan;
  document.addEventListener("keydown", event => {
    if (event.code !== "Space" || !panel.open || !panel.getClientRects().length ||
        event.target.closest("input, textarea, select, summary, button, [contenteditable=true]")) return;
    event.preventDefault();
    if (!event.repeat) scan();
  });
  if (new URLSearchParams(location.search).get("scanner") === "1") {
    document.getElementById("start-sorting").click();
    panel.open = true;
  }
  refresh();
})();
