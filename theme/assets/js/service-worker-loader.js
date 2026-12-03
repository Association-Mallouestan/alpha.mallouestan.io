(function() {
  "use strict";

  var eventPrefix = 'mallouestan:service-worker:';
  var loader = document.getElementById('precache-loader');
  if (!loader) return;

  var message = document.getElementById('precache-message');
  var progress = document.getElementById('precache-progress');
  var progressFill = document.getElementById('precache-progress-fill');
  var count = document.getElementById('precache-count');
  var percent = document.getElementById('precache-percent');
  var dismissTimer = null;
  var hideTimer = null;
  var setupTimer = null;
  var setupComplete = false;

  function showLoader() {
    window.clearTimeout(dismissTimer);
    if (!loader.hidden) return;

    loader.hidden = false;
    loader.setAttribute('aria-hidden', 'false');
    window.requestAnimationFrame(function() {
      loader.classList.add('is-visible');
    });
  }

  function updateProgress(detail) {
    var total = Math.max(Number(detail.total) || 0, 0);
    var completed = Math.min(Math.max(Number(detail.completed) || 0, 0), total);
    var value = total ? Math.round((completed / total) * 100) : 100;

    progress.setAttribute('aria-valuenow', String(value));
    progressFill.style.transform = 'scaleX(' + value / 100 + ')';
    count.textContent = total
      ? completed + ' of ' + total + ' resources'
      : 'Preparing resources';
    percent.textContent = value + '%';
  }

  function hideLoader(delay) {
    window.clearTimeout(dismissTimer);
    window.clearTimeout(hideTimer);
    dismissTimer = window.setTimeout(function() {
      loader.classList.remove('is-visible');
      loader.setAttribute('aria-hidden', 'true');
      hideTimer = window.setTimeout(function() {
        loader.hidden = true;
      }, 450);
    }, delay);
  }

  function onRegistered(event) {
    if (!event.detail || !event.detail.initialSetup) return;
    showLoader();
    window.clearTimeout(setupTimer);
    setupTimer = window.setTimeout(function() {
      if (setupComplete) return;
      message.textContent = 'Setup is taking longer than expected. You can continue browsing online.';
      hideLoader(1800);
    }, 60000);
  }

  function onProgress(event) {
    var detail = event.detail;
    if (!detail || !detail.initialSetup) return;
    showLoader();
    updateProgress(detail);
    if (detail.failed > 0) {
      message.textContent = 'Saving your reading list. A few resources may need another try.';
    }
  }

  function onComplete(event) {
    var detail = event.detail;
    if (!detail || !detail.initialSetup) return;
    setupComplete = true;
    window.clearTimeout(setupTimer);
    showLoader();
    updateProgress(detail);
    message.textContent = detail.failed > 0
      ? 'Your reading space is ready. Some resources will load when needed.'
      : 'Everything is ready. Refreshing once to bring you into your cached site.';
  }

  function onReady(event) {
    var detail = event.detail || {};
    if (!detail.initialSetup) return;
    setupComplete = true;
    window.clearTimeout(setupTimer);
    showLoader();
    progress.setAttribute('aria-valuenow', '100');
    progressFill.style.transform = 'scaleX(1)';
    percent.textContent = '100%';
    message.textContent = detail.failed > 0
      ? 'Setup is complete. Refreshing now; a few resources will load when needed.'
      : 'All set. Refreshing into your ready-to-read site.';
  }

  function onError() {
    if (loader.hidden) return;
    setupComplete = true;
    window.clearTimeout(setupTimer);
    message.textContent = 'Offline setup could not finish. You can keep browsing online.';
    hideLoader(1800);
  }

  window.addEventListener(eventPrefix + 'registered', onRegistered);
  window.addEventListener(eventPrefix + 'progress', onProgress);
  window.addEventListener(eventPrefix + 'complete', onComplete);
  window.addEventListener(eventPrefix + 'ready', onReady);
  window.addEventListener(eventPrefix + 'error', onError);
}());
