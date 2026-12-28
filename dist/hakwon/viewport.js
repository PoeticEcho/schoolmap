(function pinAppToViewport() {
  const shell = $('appShell');
  const visual = window.visualViewport;
  let frame = 0;
  let lastHeight;
  let lastTop;

  function applyViewport() {
    frame = 0;
    // Keep native page zoom available. Leaflet handles pinching the map itself.
    const zoomed = visual && Math.abs(visual.scale - 1) > .01;
    const height = zoomed ? null : visual?.height || window.innerHeight;
    const top = zoomed ? null : Math.max(0, visual?.offsetTop || 0);
    if (height === lastHeight && top === lastTop) return;
    lastHeight = height;
    lastTop = top;

    if (height === null) {
      shell.style.removeProperty('--app-height');
      shell.style.removeProperty('--app-top');
    } else {
      shell.style.setProperty('--app-height', height+'px');
      shell.style.setProperty('--app-top', top+'px');
    }
  }

  function scheduleViewport() {
    if (!frame) frame = window.requestAnimationFrame(applyViewport);
  }

  visual?.addEventListener('resize', scheduleViewport);
  visual?.addEventListener('scroll', scheduleViewport);
  window.addEventListener('resize', scheduleViewport);
  window.addEventListener('pageshow', scheduleViewport);
  applyViewport();

  // A keyboard or browser bar can resize the map without a layout viewport resize.
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      street?.invalidateSize({debounceMoveend:true});
    }).observe(document.querySelector('.workspace'));
  }
})();
