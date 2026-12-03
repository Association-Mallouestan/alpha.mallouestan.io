const playlist = document.querySelector("[data-folder-playlist]");

if (playlist) {
  const buttons = [...playlist.querySelectorAll("[data-folder-tab]")];
  const panels = [...playlist.querySelectorAll("[data-folder-panel]")];
  const storageKey = playlist.dataset.storageKey;

  const selectFolder = (slug, persist = false) => {
    playlist.classList.add("has-active-folder");
    for (const button of buttons) {
      button.setAttribute("aria-selected", String(button.dataset.folderTab === slug));
    }
    for (const panel of panels) {
      panel.hidden = panel.dataset.folderPanel !== slug;
    }
    if (persist && storageKey) {
      try {
        localStorage.setItem(storageKey, slug);
      } catch (error) {
        console.warn("Could not save the selected course folder.", error);
      }
    }
  };

  for (const [index, button] of buttons.entries()) {
    button.addEventListener("click", () => selectFolder(button.dataset.folderTab, true));
    button.addEventListener("keydown", (event) => {
      let nextIndex;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % buttons.length;
      if (event.key === "ArrowLeft") nextIndex = (index - 1 + buttons.length) % buttons.length;
      if (event.key === "Home") nextIndex = 0;
      if (event.key === "End") nextIndex = buttons.length - 1;
      if (nextIndex === undefined) return;

      event.preventDefault();
      buttons[nextIndex].focus();
      selectFolder(buttons[nextIndex].dataset.folderTab, true);
    });
  }

  if (buttons.length) {
    let rememberedFolder;
    try {
      rememberedFolder = storageKey ? localStorage.getItem(storageKey) : null;
    } catch (error) {
      console.warn("Could not read the remembered course folder.", error);
      rememberedFolder = null;
    }
    const initialFolder = buttons.some((button) => button.dataset.folderTab === rememberedFolder)
      ? rememberedFolder
      : buttons[0].dataset.folderTab;
    selectFolder(initialFolder);
  }
}
