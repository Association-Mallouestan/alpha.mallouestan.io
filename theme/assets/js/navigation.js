(() => {
  const menu = document.getElementById("primary-navigation");
  const toggle = document.querySelector("[data-menu-toggle]");
  const backdrop = document.querySelector("[data-menu-backdrop]");
  if (!menu || !toggle || !backdrop) return;

  const mobileViewport = window.matchMedia("(max-width: 860px)");

  document.documentElement.classList.add("has-mobile-navigation");

  const setOpen = (open, focusMenu = false) => {
    const expanded = mobileViewport.matches && open;
    menu.classList.toggle("is-open", expanded);
    menu.setAttribute("aria-hidden", String(mobileViewport.matches && !expanded));
    menu.inert = mobileViewport.matches && !expanded;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label", expanded ? "Fermer le menu" : "Ouvrir le menu");
    backdrop.hidden = !expanded;
    document.body.classList.toggle("menu-open", expanded);
    if (expanded && focusMenu) menu.querySelector("a, summary")?.focus();
    if (!expanded && focusMenu) toggle.focus();
  };

  const syncNavigation = () => {
    toggle.hidden = !mobileViewport.matches;
    setOpen(toggle.getAttribute("aria-expanded") === "true");
  };

  toggle.addEventListener("click", () => {
    setOpen(toggle.getAttribute("aria-expanded") !== "true", true);
  });

  menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || toggle.hidden) return;
    setOpen(false, true);
  });

  backdrop.addEventListener("click", () => setOpen(false, true));
  mobileViewport.addEventListener("change", syncNavigation);
  syncNavigation();
})();
