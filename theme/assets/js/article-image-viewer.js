(() => {
  const viewer = document.querySelector("[data-image-viewer]");
  const viewerImage = viewer?.querySelector("[data-image-viewer-image]");
  const closeButton = viewer?.querySelector("[data-image-viewer-close]");
  const articleImages = document.querySelectorAll(".article-content img:not(a img)");

  if (!viewer || !viewerImage || !closeButton || articleImages.length === 0) return;

  for (const image of articleImages) {
    image.tabIndex = 0;
    image.setAttribute("role", "button");
    image.setAttribute("aria-haspopup", "dialog");
    image.setAttribute("aria-label", image.alt ? `Agrandir : ${image.alt}` : "Agrandir la photo");

    const openViewer = () => {
      image.focus({ preventScroll: true });
      viewerImage.src = image.currentSrc || image.src;
      if (image.classList.contains("svg-image")) {
        viewer.classList.add("svg");
      } else {
        viewer.classList.remove("svg");
      }
      viewerImage.alt = image.alt;
      viewer.showModal();
      closeButton.focus();
    };

    image.addEventListener("click", openViewer);
    image.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openViewer();
    });
  }

  closeButton.addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", (event) => {
    if (event.target === viewer) viewer.close();
  });
  viewer.addEventListener("close", () => {
    viewerImage.removeAttribute("src");
    viewerImage.alt = "";
  });
})();
