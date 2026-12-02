/*
  Drew McCoy
  dashboard.js: fills the dashboard's Batch History list (the 5 most recent batches) and its Saved Sets cards (up to 3).
  Needs batch-data.js and set-data.js loaded first (they provide the data functions and the card builders).
*/


/* ==========================================================
   GROUP 1: SETTINGS
   ========================================================== */

const BATCH_HISTORY_LIMIT = 5;                              // the dashboard shows at most this many of the most recent batches (3 are in view at a time; the rest scroll. That 3 is --cards-in-view in styles.css)


/* ==========================================================
   GROUP 2: SHOW THE RECENT BATCHES
   ========================================================== */

function renderBatchHistory(batches) {                      // takes any list of batches, sample or real
  const list = document.getElementById("batchhist-body");   // the scrolling box in dashboard.html

  // Newest first. localeCompare compares the YYYY-MM-DD text; because that format puts the biggest unit first, text order
  // equals date order. "b compared to a" (not a to b) flips it to newest-first. "||" is the tie-breaker: when two batches
  // share a date, the higher batch number goes first.
  const newestFirst = [...batches].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);  // [...batches] sorts a copy and leaves the original list alone

  const recent = newestFirst.slice(0, BATCH_HISTORY_LIMIT); // keeps only the first 5 after sorting

  renderBatchList(list, recent, "No Recent Batches!");          // batch-data.js builds the cards
}


/* ==========================================================
   GROUP 3: SHOW THE SAVED SETS
   ========================================================== */

async function showSavedSets() {
  const list = document.getElementById("sets-body");        // the black box in dashboard.html
  const sets = await getDashboardSets();                    // at most 3, and none that were removed from the dashboard
  renderSetCards(list, sets, "No Saved Sets!");             // set-data.js builds the cards
}

function setupSetButtons() {
  const list = document.getElementById("sets-body");

  // Event delegation, same as the batch buttons: ONE listener on the box covers every card, even ones built later.
  list.addEventListener("click", async (event) => {
    const button = event.target.closest(".set-remove");     // finds the x that was clicked (or null if the click was elsewhere)
    if (!button) return;                                    // clicked somewhere else in the box, so do nothing

    const card = button.closest(".set-card");
    const name = card.querySelector(".set-name").textContent;
    if (!window.confirm(`Remove "${name}" from your dashboard? It will stay in your Sets.`)) return;  // the user can back out

    try {
      await removeSetFromDashboard(Number(button.dataset.setId));  // dataset values are text; the data uses numbers
      await showSavedSets();                                // rebuilds the cards from the data
    } catch (error) {
      console.error(error);                                 // for now, just log it
    }
  });

  // LATER: the "Set Details" buttons (.set-details-btn) will open the set's details page. They do nothing yet.
}


/* ==========================================================
   GROUP 4: START-UP
   Runs once when the page loads.
   ========================================================== */

async function start() {
  try {
    const batches = await getBatches();                     // waits for the data (instant now, a server trip later)
    renderBatchHistory(batches);                            // builds the batch cards
  } catch (error) {
    console.error(error);                                   // for now, just log it; a friendly on-screen message can come later
  }
  setupViewDetails(document.getElementById("batchhist-body"));  // turns on the View Details buttons

  try {
    await showSavedSets();                                  // builds the set cards
  } catch (error) {
    console.error(error);
  }
  setupSetButtons();                                        // turns on the remove buttons
}

start();
