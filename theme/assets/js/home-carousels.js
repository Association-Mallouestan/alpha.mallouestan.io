(() => {
  const carousels = document.querySelectorAll("[data-home-carousel]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  for (const carousel of carousels) {
    const track = carousel.querySelector("[data-carousel-track]");
    const controls = carousel.querySelector(".home-carousel-controls");
    const previous = carousel.querySelector("[data-carousel-prev]");
    const next = carousel.querySelector("[data-carousel-next]");
    const cards = [...(track?.querySelectorAll(".post-card") || [])];

    if (!track || !controls || !previous || !next || cards.length < 2) continue;

    const updateControls = () => {
      const maxScroll = track.scrollWidth - track.clientWidth;
      const canScroll = maxScroll > 1;
      controls.hidden = !canScroll;
      previous.disabled = !canScroll || track.scrollLeft <= 1;
      next.disabled = !canScroll || track.scrollLeft >= maxScroll - 1;
    };

    const move = (direction) => {
      const trackLeft = track.getBoundingClientRect().left;
      const cardPositions = cards.map((card) =>
        card.getBoundingClientRect().left - trackLeft + track.scrollLeft
      );
      const currentIndex = cardPositions.reduce((closest, position, index) =>
        Math.abs(position - track.scrollLeft) < Math.abs(cardPositions[closest] - track.scrollLeft)
          ? index
          : closest, 0);
      const targetIndex = Math.max(0, Math.min(cards.length - 1, currentIndex + direction));

      track.scrollTo({
        left: cardPositions[targetIndex],
        behavior: reducedMotion.matches ? "auto" : "smooth",
      });
    };

    previous.addEventListener("click", () => move(-1));
    next.addEventListener("click", () => move(1));
    track.addEventListener("scroll", updateControls, { passive: true });
    window.addEventListener("resize", updateControls);
    updateControls();
  }
})();
