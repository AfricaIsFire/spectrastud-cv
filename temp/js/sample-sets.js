/*
  Drew McCoy
  sample-sets.js: PLACEHOLDER DATA. Hardcoded sample sets so the dashboard's Saved Sets popups show what a user will see.
  A "set" is an official LEGO set the user wants to complete. (Custom builds, "MOCs", are left out until there is a way
  to import their parts data.) The Sets tab will list ALL of a user's sets; the dashboard only shows the ones saved to it.
  The names, set numbers and piece counts are the real ones from LEGO; the resale values are rough estimates of what a
  new, sealed copy sells for on secondary marketplaces.

  WHEN THE BACKEND IS READY: delete this file, delete its <script> tag from each page, and change getDashboardSets()
  and removeSetFromDashboard() in set-data.js to ask the server instead.

  Each set has these fields:
    id            = unique number the code uses to tell sets apart
    name          = what the card shows as the title
    setNumber     = the official LEGO set number (text, so a number like "0123" would keep its zero)
    piecesOwned   = how many of the needed pieces are in the user's inventory
    piecesNeeded  = how many pieces the whole build needs (the official piece count)
    resaleValue   = estimated resell value in dollars
    image         = path to a picture of the finished build, or null for the placeholder picture. If the file is not
                    there yet, the card falls back to the placeholder on its own. Name each picture after its set number.
    onDashboard   = true if the user saved it to the dashboard. A user can save at most 3 (MAX_DASHBOARD_SETS in set-data.js)
*/

// a list ("array") of set objects; [ ] holds the list, { } holds one set
const sampleSets = [
  { id: 1, name: "The Batman\u2122 Batmobile\u2122", setNumber: "76332", piecesOwned: 330,  piecesNeeded: 330,  resaleValue: 25.22,  image: "assets/images/batman_batmobile.png", onDashboard: true  },
  { id: 2, name: "Adventures in Bikini Bottom",      setNumber: "3827",  piecesOwned: 256,  piecesNeeded: 579,  resaleValue: 226.14, image: "assets/images/spongebob_set.png",  onDashboard: true  },
  { id: 3, name: "Millennium Falcon\u2122",           setNumber: "75375", piecesOwned: 480,  piecesNeeded: 921,  resaleValue: 64.99,  image: "assets/images/falcon_set.png", onDashboard: true  },
  { id: 4, name: "Bonsai Tree",                      setNumber: "10281", piecesOwned: 300,  piecesNeeded: 878,  resaleValue: 38.00,  image: "assets/images/bonsai_set.png", onDashboard: false },  // not saved to the dashboard, so only the Sets tab will show it
  { id: 5, name: "Galaxy Explorer",                  setNumber: "10497", piecesOwned: 1254, piecesNeeded: 1254, resaleValue: 119.00, image: "assets/images/galaxy_explorer.png", onDashboard: false }
];
