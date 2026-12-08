(() => {
    document.querySelectorAll('[data-tabs]').forEach((container) => {
    if (container.dataset.tabsReady) return;
    container.dataset.tabsReady = 'true';

    const triggers = Array.from(container.querySelectorAll('[role="tab"]'));
    const panels = Array.from(container.querySelectorAll('[role="tabpanel"]'));

    const activateTab = (nextTab, shouldFocus = false) => {
      triggers.forEach((tab) => {
        const isSelected = tab === nextTab;
        tab.setAttribute('aria-selected', String(isSelected));
        tab.tabIndex = isSelected ? 0 : -1;
      });

      panels.forEach((panel) => {
        panel.hidden = panel.id !== nextTab.getAttribute('aria-controls');
      });

      if (shouldFocus) nextTab.focus();
    };

    triggers.forEach((tab, index) => {
      tab.addEventListener('click', () => activateTab(tab));

      tab.addEventListener('keydown', (event) => {
        let targetIndex = null;
        if (event.key === 'ArrowRight') targetIndex = (index + 1) % triggers.length;
        if (event.key === 'ArrowLeft') targetIndex = (index - 1 + triggers.length) % triggers.length;
        if (event.key === 'Home') targetIndex = 0;
        if (event.key === 'End') targetIndex = triggers.length - 1;

        if (targetIndex !== null) {
          event.preventDefault();
          activateTab(triggers[targetIndex], true);
        }
      });
    });
  });
})();