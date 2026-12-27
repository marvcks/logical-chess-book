(() => {
  const key = "chessbook.showCoordinates";
  const toggle = document.getElementById("toggle-coordinates");

  function showCoordinates(enabled) {
    toggle.checked = enabled;
    document.body.classList.toggle("hide-board-coordinates", !enabled);
  }

  function restore() {
    try {
      showCoordinates(localStorage.getItem(key) !== "false");
    } catch {
      // The checkbox still works when browser storage is unavailable.
      showCoordinates(toggle.checked);
    }
  }

  restore();
  toggle.addEventListener("change", () => {
    showCoordinates(toggle.checked);
    try {
      localStorage.setItem(key, String(toggle.checked));
    } catch {}
  });
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) restore();
  });
})();
