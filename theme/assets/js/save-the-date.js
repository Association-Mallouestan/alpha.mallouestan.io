(() => {
    const sections = document.querySelectorAll('[data-save-date]');
    if (!sections.length) return;

    const updateCountdown = (el) => {
      const badge = el.querySelector('[data-countdown]');
      if (!badge) return;

      const start = new Date(el.dataset.startIso);
      const end = el.dataset.endIso ? new Date(el.dataset.endIso) : new Date(start.getTime() + 3600000);
      if (Number.isNaN(start.getTime())) return;

      const now = new Date();
      const diffMs = start.getTime() - now.getTime();
      badge.classList.remove('is-live', 'is-past');

      if (now >= start && now <= end) {
        badge.textContent = 'Happening now';
        badge.classList.add('is-live');
      } else if (now > end) {
        badge.textContent = 'Past event';
        badge.classList.add('is-past');
      } else {
        const totalMins = Math.max(1, Math.ceil(diffMs / 60000));
        const days = Math.floor(totalMins / 1440);
        const hours = Math.floor((totalMins % 1440) / 60);
        const mins = totalMins % 60;

        if (days > 1) {
          badge.textContent = `In ${days} days`;
        } else if (days === 1) {
          badge.textContent = 'Tomorrow';
        } else if (hours >= 1) {
          badge.textContent = `In ${hours}h ${mins}m`;
        } else {
          badge.textContent = `In ${mins}m`;
        }
      }

      badge.hidden = false;
    };

    const observer = ('IntersectionObserver' in window)
      ? new IntersectionObserver((entries, obs) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-animated');
              obs.unobserve(entry.target);
            }
          });
        }, { threshold: 0.25 })
      : null;

    sections.forEach((section) => {
      if (section.dataset.saveDateReady) return;
      section.dataset.saveDateReady = 'true';

      updateCountdown(section);
      window.setInterval(() => updateCountdown(section), 60000);

      if (observer) {
        observer.observe(section);
      } else {
        section.classList.add('is-animated');
      }
    });
  })();