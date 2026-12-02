/*
  Drew McCoy
  sets.js: the Sets tab. Shows ALL of the user's sets in a two-column grid that grows downward.
  The bookmark on each card saves it to (or takes it off) the dashboard; the red x removes the set entirely.
  The data functions it calls live in set-data.js.
*/

const setList = document.getElementById("sets-library");    // the black box in sets.html


/* ==========================================================
   GROUP 1: SHOW THE SETS
   ========================================================== */

async function showSets() {
  const sets = await getSets();                             // every set the user owns
  const scrolled = setList.scrollTop;                       // where the list was scrolled to...
  renderSetCards(setList, sets, "No Sets Yet!");            // set-data.js builds the cards (and empties the box first)
  setList.scrollTop = scrolled;                             // ...so a change does not throw the user back to the top
}


/* ==========================================================
   GROUP 2: THE BUTTONS ON THE CARDS
   One listener on the box covers every card, even ones built later (event delegation, same as the batch buttons).
   ========================================================== */

function setupSetButtons() {
  setList.addEventListener("click", async (event) => {
    const bookmark = event.target.closest(".set-bookmark-btn");
    const del = event.target.closest(".set-delete");

    if (bookmark) {
      const id = Number(bookmark.dataset.setId);            // dataset values are text; the data uses numbers
      const name = bookmark.closest(".set-card").querySelector(".set-name").textContent;
      const isSaved = bookmark.getAttribute("aria-pressed") === "true";

      if (isSaved) {
        await removeSetFromDashboard(id);
        setBookmarkState(bookmark, name, false);            // flips just this button; no need to rebuild the list
      } else if (await addSetToDashboard(id)) {
        setBookmarkState(bookmark, name, true);
      } else {                                              // addSetToDashboard answered false: the dashboard is full
        alert(`Your dashboard can hold ${MAX_DASHBOARD_SETS} sets. Remove one from the dashboard first.`);
      }
      return;
    }

    if (del) {
      const id = Number(del.dataset.setId);
      const name = del.closest(".set-card").querySelector(".set-name").textContent;
      if (!confirm(`Remove "${name}" from your sets? This cannot be undone.`)) return;  // the user changed their mind

      await deleteSet(id);
      await showSets();                                     // rebuilds the list without that set
    }
  });
}


/* ==========================================================
   GROUP 3: START
   ========================================================== */

setupSetButtons();
showSets();
