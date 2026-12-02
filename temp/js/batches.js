/*
  Drew McCoy
  batches.js: the Batches page. Shows EVERY batch (no limit) in the same cards as the dashboard, with search,
  sorting and delete.
  Needs batch-data.js loaded first (it provides the data, renderBatchList and setupViewDetails).
*/


/* ==========================================================
   GROUP 1: WHAT THE USER HAS ASKED FOR
   ========================================================== */

let allBatches = [];                                        // every batch, as last loaded from getBatches()
const view = {                                              // the search and sort choices, kept in one place
  query: "",                                                // text typed in the search box
  sortKey: "batch",                                         // which column to sort by: "batch", "pieces", "value" or "date"
  descending: true                                          // true = biggest/newest first
};


/* ==========================================================
   GROUP 2: SEARCH AND SORT
   ========================================================== */

// Everything a user could type to find a batch, as one lowercase line: "batch 137 31 $1.96 12/1/2026"
function searchText(batch) {
  return `batch ${batch.id} ${batch.pieces} ${formatValue(batch.value)} ${formatDate(batch.date)}`.toLowerCase();
}

// Compares two batches by the chosen column. A negative result means "a first", positive means "b first".
function compareBatches(a, b, key) {
  if (key === "pieces") return a.pieces - b.pieces || a.id - b.id;                  // "||" is the tie-breaker: equal pieces fall back to batch number
  if (key === "value")  return a.value - b.value || a.id - b.id;
  if (key === "date")   return a.date.localeCompare(b.date) || a.id - b.id;         // YYYY-MM-DD text sorts in date order
  return a.id - b.id;                                                               // "batch"
}

function visibleBatches() {
  const query = view.query.trim().toLowerCase();            // ignore capital letters and stray spaces
  const matches = allBatches.filter((batch) => !query || searchText(batch).includes(query));  // keeps a batch if the box is empty or its text contains the query
  const direction = view.descending ? -1 : 1;               // -1 flips the order
  return matches.sort((a, b) => direction * compareBatches(a, b, view.sortKey));
}


/* ==========================================================
   GROUP 3: SHOW THE LIST
   ========================================================== */

function render() {
  const list = document.getElementById("batchhist-body");   // the scrolling box in batches.html
  const emptyMessage = allBatches.length === 0 ? "No Batches Yet!" : "No Matching Batches!";
  renderBatchList(list, visibleBatches(), emptyMessage);    // batch-data.js builds the cards; there is no limit here
}


/* ==========================================================
   GROUP 4: CONTROLS
   ========================================================== */

function setupControls() {
  const search = document.getElementById("batchSearch");
  const sort = document.getElementById("batchSort");
  const direction = document.getElementById("batchSortDir");
  const list = document.getElementById("batchhist-body");

  search.addEventListener("input", () => {                  // runs on every keystroke
    view.query = search.value;
    render();
  });

  sort.addEventListener("change", () => {                   // runs when a different column is picked
    view.sortKey = sort.value;
    render();
  });

  direction.addEventListener("click", () => {               // flips between biggest-first and smallest-first
    view.descending = !view.descending;
    direction.textContent = view.descending ? "↓" : "↑";   // down arrow = biggest first, up arrow = smallest first
    direction.setAttribute("aria-label", view.descending ? "Sort direction: high to low" : "Sort direction: low to high");
    render();
  });

  // Delete buttons: one listener on the list, same idea as View Details.
  list.addEventListener("click", async (event) => {
    const button = event.target.closest(".delete-btn");     // finds the delete button that was clicked (or null)
    if (!button) return;                                    // clicked somewhere else, so do nothing

    const id = Number(button.dataset.batchId);              // dataset values are text; the data uses numbers
    if (!window.confirm(`Delete Batch ${id}? This cannot be undone.`)) return;  // the user can back out

    try {
      await deleteBatch(id);                                // asks the data layer to delete it
      allBatches = await getBatches();                      // loads the list again so it matches the data
      render();
    } catch (error) {
      console.error(error);                                 // for now, just log it
    }
  });

  setupViewDetails(list);                                   // turns on the View Details buttons
}


/* ==========================================================
   GROUP 5: START-UP
   Runs once when the page loads.
   ========================================================== */

async function start() {
  setupControls();
  try {
    allBatches = await getBatches();                        // waits for the data (instant now, a server trip later)
  } catch (error) {
    console.error(error);                                   // for now, just log it
  }
  render();
}

start();
