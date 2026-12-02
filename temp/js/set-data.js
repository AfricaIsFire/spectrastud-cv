/*
  Drew McCoy
  set-data.js: the data functions and helpers for sets. dashboard.js and sets.js both use them.
  Load sample-sets.js first, then this file, then the page's own script (the order of the <script> tags matters).
*/


/* ==========================================================
   GROUP 1: SETTINGS AND WHERE THE DATA COMES FROM
   ========================================================== */

const MAX_DASHBOARD_SETS = 3;                               // a user can save at most this many sets to the dashboard

// The picture used when a set has no image of its own.
const SET_IMAGE_PLACEHOLDER = "assets/images/set-placeholder.svg";

// Changes the user makes are remembered for as long as this browser tab stays open (sessionStorage), the same way
// deleted batches are. Closing the tab brings everything back, which makes the demo easy to reset.
// WHEN THE BACKEND IS READY: the server remembers all of this, so this whole block goes away.
const DASHBOARD_CHOICES_KEY = "studfinder.dashboardSetChoices";   // { "2": false, "4": true }: sets the user took off or put on the dashboard
const DELETED_SETS_KEY = "studfinder.deletedSetIds";              // [5, 7]: sets the user removed from their Sets entirely

function loadFromTab(key, emptyValue) {
  try {
    return JSON.parse(sessionStorage.getItem(key)) || emptyValue;  // what was saved, or the empty value if nothing was
  } catch (error) {
    return emptyValue;                                      // storage is blocked or unreadable: act as if nothing was saved
  }
}

function saveToTab(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // storage is blocked: the change still works on this page, it just won't carry over to the next one
  }
}

const dashboardChoices = loadFromTab(DASHBOARD_CHOICES_KEY, {});     // an object: set id -> true (put on) or false (taken off)
const deletedSetIds = new Set(loadFromTab(DELETED_SETS_KEY, []));    // a Set is a list that holds each id only once and finds ids quickly


/* ==========================================================
   GROUP 2: GETTING AND CHANGING THE DATA
   Async for the same reason as getBatches(): a real server request takes time.
   ========================================================== */

// Every set the user owns (the Sets tab shows all of these). Each one carries its current onDashboard answer.
async function getSets() {
  return sampleSets
    .filter((set) => !deletedSetIds.has(set.id))            // minus any the user removed this session
    .map((set) => ({
      ...set,                                               // a copy of the set...
      onDashboard: set.id in dashboardChoices ? dashboardChoices[set.id] : set.onDashboard  // ...with the user's choice laid over the sample data
    }));
  // WHEN THE BACKEND IS READY, replace the lines above with something like:
  //   const response = await fetch("/api/sets");
  //   if (!response.ok) throw new Error("Could not load sets");
  //   return response.json();
}

// Only the sets saved to the dashboard, and never more than 3.
async function getDashboardSets() {
  const sets = await getSets();
  return sets.filter((set) => set.onDashboard).slice(0, MAX_DASHBOARD_SETS);
  // WHEN THE BACKEND IS READY, replace the lines above with something like:
  //   const response = await fetch("/api/sets?onDashboard=true");
  //   if (!response.ok) throw new Error("Could not load sets");
  //   return response.json();
}

// Takes a set OFF the dashboard. The set itself is not deleted; it stays in the user's Sets tab.
async function removeSetFromDashboard(id) {
  dashboardChoices[id] = false;                             // remembers it for the rest of this page...
  saveToTab(DASHBOARD_CHOICES_KEY, dashboardChoices);            // ...and for the next pages this tab opens
  // WHEN THE BACKEND IS READY, replace the lines above with something like:
  //   const response = await fetch(`/api/sets/${id}`, { method: "PATCH", body: JSON.stringify({ onDashboard: false }) });
  //   if (!response.ok) throw new Error("Could not remove set from the dashboard");
}

// Puts a set ON the dashboard. Returns true if it worked, or false if the dashboard already holds 3 sets.
async function addSetToDashboard(id) {
  const current = await getDashboardSets();
  if (current.length >= MAX_DASHBOARD_SETS) return false;   // full: the caller tells the user
  dashboardChoices[id] = true;
  saveToTab(DASHBOARD_CHOICES_KEY, dashboardChoices);
  return true;
  // WHEN THE BACKEND IS READY, the server should enforce the limit of 3 too, and answer with an error when it is full.
}

// Removes a set from the user's Sets entirely (and so from the dashboard too).
async function deleteSet(id) {
  deletedSetIds.add(id);
  saveToTab(DELETED_SETS_KEY, [...deletedSetIds]);
  // WHEN THE BACKEND IS READY, replace the lines above with something like:
  //   const response = await fetch(`/api/sets/${id}`, { method: "DELETE" });
  //   if (!response.ok) throw new Error("Could not remove set");
}


/* ==========================================================
   GROUP 3: FORMATTING HELPERS
   ========================================================== */

// How complete a set is, as a number from 0 to 100. A set that needs 0 pieces counts as 0% instead of dividing by zero.
function percentComplete(set) {
  if (set.piecesNeeded === 0) return 0;
  return (set.piecesOwned / set.piecesNeeded) * 100;
}

// 100 becomes "100%", 44.2141... becomes "44.21%": whole numbers have no decimals, everything else gets two.
function formatPercent(percent) {
  return Number.isInteger(percent) ? `${percent}%` : `${percent.toFixed(2)}%`;
}


/* ==========================================================
   GROUP 4: BUILD THE SET CARDS
   One function builds the cards, so every page that shows sets can look the same.
   ========================================================== */

// Shows whether a set is saved to the dashboard on the Sets tab's bookmark button: yellow and filled when it is,
// an outline when it is not. aria-pressed is what the CSS reads, and what screen readers announce.
function setBookmarkState(button, setName, saved) {
  button.setAttribute("aria-pressed", String(saved));
  const text = saved ? `Remove ${setName} from the dashboard` : `Save ${setName} to the dashboard`;
  button.setAttribute("aria-label", text);
  button.title = saved ? "Saved to dashboard (click to remove)" : "Save to dashboard";
}

// list = the box to fill. sets = the sets to show. emptyMessage = what to say when there are none.
function renderSetCards(list, sets, emptyMessage) {
  const template = document.getElementById("set-card-template");  // the card blueprint in the page's HTML

  list.replaceChildren();                                   // empties the box first, so calling this again never duplicates cards

  if (sets.length === 0) {                                  // nothing to show
    const empty = document.createElement("p");              // makes a new <p> element in memory
    empty.className = "sets-empty";                         // the class styles.css uses to center and dim it
    empty.textContent = emptyMessage;                       // the message
    list.append(empty);                                     // puts it in the box
    return;                                                 // stops here; there are no cards to build
  }

  sets.forEach((set) => {                                   // runs the block below once per set
    const card = template.content.firstElementChild.cloneNode(true);  // a fresh copy of the blueprint (true = copy everything inside it too)
    const percent = percentComplete(set);

    // textContent puts in plain text and never runs it as HTML, so a set name can never run as code.
    const name = card.querySelector(".set-name");
    name.textContent = set.name;
    name.title = set.name;                                  // long names get cut short on the card; hovering shows the whole name

    card.querySelector(".set-pieces").textContent = `${set.piecesOwned}/${set.piecesNeeded} Pieces`;  // "330/330 Pieces" (owned / needed)
    card.querySelector(".set-id").textContent = `Set ID: #${set.setNumber}`;                           // "Set ID: #76332"
    card.querySelector(".set-resale").textContent = `Estimated Resale Value: ${formatValue(set.resaleValue)}`;  // formatValue comes from batch-data.js
    const percentText = card.querySelector(".set-percent");
    percentText.textContent = formatPercent(percent);                                                  // "44.21%"
    percentText.title = "Complete";                                                                    // hovering says what the number means

    // The picture of the finished build. If the file is missing (or the set has no image yet), the placeholder
    // takes its place. onerror is cleared first so a missing placeholder can never loop.
    const picture = card.querySelector(".set-img");
    picture.onerror = () => { picture.onerror = null; picture.src = SET_IMAGE_PLACEHOLDER; };
    picture.src = set.image || SET_IMAGE_PLACEHOLDER;

    const bar = card.querySelector(".set-progress");        // the progress bar's track
    bar.setAttribute("aria-valuenow", percent.toFixed(2));  // screen readers announce the same number
    bar.querySelector(".set-progress-fill").style.width = `${percent}%`;  // the colored part grows to match

    // A card has a different top-corner button depending on the page. The dashboard's has a "remove from dashboard"
    // button; the Sets tab's has a bookmark you can click and a red "remove set" button. Each is filled in only if
    // this card has it, so one function builds both kinds of card.
    const remove = card.querySelector(".set-remove");
    if (remove) {
      remove.dataset.setId = set.id;                        // stored on the button so a click knows which set it belongs to
      remove.setAttribute("aria-label", `Remove ${set.name} from the dashboard`);  // screen readers say which set
    }

    const bookmark = card.querySelector(".set-bookmark-btn");
    if (bookmark) {
      bookmark.dataset.setId = set.id;
      setBookmarkState(bookmark, set.name, set.onDashboard);
    }

    const del = card.querySelector(".set-delete");
    if (del) {
      del.dataset.setId = set.id;
      del.setAttribute("aria-label", `Remove ${set.name} from your sets`);
    }

    card.querySelector(".set-details-btn").dataset.setId = set.id;  // same, for when this button gets a page to open

    list.append(card);                                      // adds the finished card to the box
  });
}
