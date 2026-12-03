/*
  Drew McCoy
  batch-data.js: the data functions and the helpers that dashboard.js, batches.js and details.js all use.
  Load sample-batches.js first, then this file, then the page's own script (the order of the <script> tags matters).
*/


/* ==========================================================
   GROUP 1: WHERE THE DATA COMES FROM
   For now it comes from sampleBatches in sample-batches.js, which must be loaded BEFORE this file.
   Order in each page: sample-batches.js, then batch-data.js, then the page's own script.
   ========================================================== */

// Deleted batches are remembered for as long as this browser tab stays open (sessionStorage), so a batch deleted
// on one page stays gone on the next. Closing the tab brings every batch back, which makes the demo easy to reset.
// WHEN THE BACKEND IS READY: the server remembers deletions, so this whole block goes away.
const DELETED_KEY = "studfinder.deletedBatchIds";

function loadDeletedIds() {
  try {
    return JSON.parse(sessionStorage.getItem(DELETED_KEY)) || [];  // the saved list of ids, or an empty list if nothing was saved
  } catch (error) {
    return [];                                              // storage is blocked or unreadable: act as if nothing was deleted
  }
}

const deletedIds = new Set(loadDeletedIds());               // a Set is a list that holds each id only once and finds ids quickly


/* ==========================================================
   GROUP 2: GETTING AND CHANGING THE DATA
   The pages only ever call these functions, so they never need to know where the data comes from.
   They are "async" (they hand back a promise) because a real server request takes time; the sample list is
   returned the same way, so the code that uses them will not change when the backend arrives.
   ========================================================== */

async function getBatches() {
  return sampleBatches.filter((batch) => !deletedIds.has(batch.id));  // every batch that has not been deleted
  // WHEN THE BACKEND IS READY, replace the line above with something like:
  //   const response = await fetch("/api/batches");
  //   if (!response.ok) throw new Error("Could not load batches");
  //   return response.json();
}

async function deleteBatch(id) {
  deletedIds.add(id);                                       // remembers it for the rest of this page...
  try {
    sessionStorage.setItem(DELETED_KEY, JSON.stringify([...deletedIds]));  // ...and for the next pages this tab opens
  } catch (error) {
    // storage is blocked: the delete still works on this page, it just won't carry over to the next one
  }
  // WHEN THE BACKEND IS READY, replace the lines above with something like:
  //   const response = await fetch(`/api/batches/${id}`, { method: "DELETE" });
  //   if (!response.ok) throw new Error("Could not delete batch");
}

// Where a batch's details page lives. One page per batch for now: batch137_details.html.
// WHEN THE BACKEND IS READY: this likely becomes one shared page that reads the id, e.g. `details.html?id=${id}`.
function detailsUrl(id) {
  return `batch${id}_details.html`;
}


/* ==========================================================
   GROUP 3: FORMATTING HELPERS
   Turn raw data into the text the user sees.
   ========================================================== */

// Built once and reused. Intl.NumberFormat adds the $ sign, thousands commas, and always two decimals: 4215.5 becomes "$4,215.50"
const moneyFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function formatValue(value) {                               // takes a number such as 1.96
  return moneyFormat.format(value);                         // returns the display text such as "$1.96"
}

function formatDate(isoDate) {                              // takes a date text such as "2027-10-09"
  const [year, month, day] = isoDate.split("-");            // splits at the dashes into three pieces: "2027", "10", "09"
  // Number() drops leading zeros so "09" becomes 9, matching the "10/9/2027" style. We split the text on purpose instead
  // of using new Date(): Date can shift a day backwards depending on the viewer's time zone.
  return `${Number(month)}/${Number(day)}/${year}`;         // backticks with ${ } paste values into text, giving "10/9/2027"
}


/* ==========================================================
   GROUP 4: BUILD THE BATCH LIST
   One function builds the cards for BOTH pages, so the dashboard and the Batches page always look identical.
   ========================================================== */

// list = the scrolling box to fill. batches = the batches to show, already sorted and trimmed by the page.
// emptyMessage = what to say when there is nothing to show.
function renderBatchList(list, batches, emptyMessage) {
  const template = document.getElementById("batch-card-template");  // the card blueprint in the page's HTML

  list.replaceChildren();                                   // empties the list first, so calling this again never duplicates cards

  if (batches.length === 0) {                               // nothing to show
    const empty = document.createElement("p");              // makes a new <p> element in memory
    empty.className = "batch-empty";                        // gives it the class styles.css uses to center and dim it
    empty.textContent = emptyMessage;                       // the message
    list.append(empty);                                     // puts it in the list
    return;                                                 // stops here; there are no cards to build
  }

  batches.forEach((batch) => {                              // runs the block below once per batch
    const card = template.content.firstElementChild.cloneNode(true);  // makes a fresh copy of the blueprint card (true = copy everything inside it too)

    // textContent puts in plain text and never runs it as HTML. That matters once real user data arrives:
    // a batch name containing "<" or a script tag shows up as harmless text instead of being run.
    card.querySelector(".batch-num").textContent = `Batch ${batch.id}`;        // "Batch 137"
    card.querySelector(".batch-pieces").textContent = batch.pieces;            // "31"
    card.querySelector(".batch-value").textContent = formatValue(batch.value); // "$1.96"
    card.querySelector(".batch-date").textContent = formatDate(batch.date);    // "10/9/2027"

    // Stores the batch id on the buttons as data-batch-id, so a click can tell which batch it belongs to.
    card.querySelector(".details-btn").dataset.batchId = batch.id;

    const deleteButton = card.querySelector(".delete-btn"); // only the Batches page's blueprint has this button; on the dashboard this is null
    if (deleteButton) {
      deleteButton.dataset.batchId = batch.id;
      deleteButton.setAttribute("aria-label", `Delete batch ${batch.id}`);     // screen readers say which batch
    }

    list.append(card);                                      // adds the finished card to the bottom of the list
  });
}

// Turns on the View Details buttons for a list. Both pages use it.
function setupViewDetails(list) {
  // Event delegation: ONE listener on the list covers every View Details button, including cards added later.
  // A click anywhere inside the list bubbles up to here, and we check what was actually clicked.
  list.addEventListener("click", (event) => {
    const button = event.target.closest(".details-btn");    // finds the View Details button that was clicked (or null if the click was elsewhere)
    if (!button) return;                                    // clicked somewhere else in the list, so do nothing

    // The batch id was stored on the button when the card was built. Setting location.href opens that page,
    // the same as clicking a link.
    window.location.href = detailsUrl(button.dataset.batchId);
  });
}
