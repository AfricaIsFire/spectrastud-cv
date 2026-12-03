/*
  Drew McCoy
  details.js: the Delete Batch button on the batch details page.
  Needs sample-batches.js and batch-data.js loaded first (it uses deleteBatch).
*/

const deleteButton = document.getElementById("deleteBatch");   // the Delete Batch button in the HTML

deleteButton.addEventListener("click", async () => {
  const id = Number(deleteButton.dataset.batchId);          // the batch number is stored on the button as data-batch-id (text, so Number() turns it into a number)

  // confirm() shows a box with OK and Cancel. It returns true for OK and false for Cancel, so Cancel stops here.
  if (!window.confirm(`Delete Batch ${id}? This cannot be undone.`)) return;

  try {
    await deleteBatch(id);                                  // asks the data layer to delete it
    window.location.href = "batches.html";                  // this batch's page no longer makes sense, so go back to the list
  } catch (error) {
    console.error(error);                                   // for now, just log it
  }
});
