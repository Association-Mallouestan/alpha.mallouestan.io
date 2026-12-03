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
      ? completed + ' sur ' + total + ' ressources'
      : 'Préparation des ressources';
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
      message.textContent = 'La préparation prend plus de temps que prévu. Vous pouvez continuer à naviguer.';
      hideLoader(1800);
    }, 60000);
  }

  function onProgress(event) {
    var detail = event.detail;
    if (!detail || !detail.initialSetup) return;
    showLoader();
    updateProgress(detail);
    if (detail.failed > 0) {
      message.textContent = 'Enregistrement des ressources. Certaines devront peut-être être chargées à nouveau.';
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
      ? 'Le site est prêt. Certaines ressources seront chargées à la demande.'
      : 'Tout est prêt. Le site va s’actualiser pour passer en mode hors ligne.';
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
      ? 'La préparation est terminée. Quelques ressources seront chargées à la demande.'
      : 'Tout est prêt. Actualisation du site avant votre visite.';
  }

  function onError() {
    if (loader.hidden) return;
    setupComplete = true;
    window.clearTimeout(setupTimer);
    message.textContent = 'La préparation hors ligne a échoué. Vous pouvez continuer à naviguer.';
    hideLoader(1800);
  }

  window.addEventListener(eventPrefix + 'registered', onRegistered);
  window.addEventListener(eventPrefix + 'progress', onProgress);
  window.addEventListener(eventPrefix + 'complete', onComplete);
  window.addEventListener(eventPrefix + 'ready', onReady);
  window.addEventListener(eventPrefix + 'error', onError);
}());
