let analysisTab = '';
let selectionKey = null;
let infoVisible = false;
let autoShowInfo = true;
let infoTimer;

function renderInfo() {
  const panel = $('selectionInfo');
  const visible = !!panel && infoVisible;
  const toggle = $('infoToggle');
  toggle.disabled = !panel;
  toggle.setAttribute('aria-pressed', String(visible));
  if (!panel) return;
  panel.classList.toggle('is-collapsed', !visible);
  panel.setAttribute('aria-hidden', String(!visible));
}

function setInfo(visible) {
  clearTimeout(infoTimer);
  infoVisible = visible;
  renderInfo();
  if (visible) infoTimer = setTimeout(() => setInfo(false), 30000);
}

function syncSelection(key) {
  if (selectionKey !== key) {
    selectionKey = key;
    setAnalysis('');
    setInfo(!!key && autoShowInfo);
  } else {
    renderInfo();
  }
}

function setLegend(open) {
  $('legendPanel').hidden = !open;
  $('legendToggle').setAttribute('aria-expanded', String(open));
}

function setLegendContent(content) {
  $('legendItems').innerHTML = content;
}

function mapZoomButtons() {
  return '<div class="map-zoom" role="group" aria-label="지도 확대·축소">'+
    '<button type="button" data-zoom="1" aria-label="지도 확대">+</button>'+
    '<button type="button" data-zoom="-1" aria-label="지도 축소">−</button></div>';
}

function setRanking(open) {
  const panel = $('ranking');
  const toggle = $('rankToggle');
  if (panel.hidden === !open) return;
  const restoreFocus = panel.contains(document.activeElement);
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  if (open) {
    setLegend(false);
    $('rankClose').focus({preventScroll:true});
  } else if (restoreFocus) {
    toggle.focus({preventScroll:true});
  }
}

$('rankToggle').onclick = () => setRanking($('ranking').hidden);
$('rankClose').onclick = () => setRanking(false);
$('legendToggle').onclick = () => {
  const open = $('legendPanel').hidden;
  if (open) setRanking(false);
  setLegend(open);
};
$('infoToggle').onclick = () => {
  autoShowInfo = !infoVisible;
  setLegend(false);
  setInfo(autoShowInfo);
};
$('methodToggle').onclick = () => $('method').showModal();

document.querySelector('.workspace').addEventListener('pointerdown', event => {
  if (!event.target.closest('#legendPanel')) setLegend(false);
});

function setAnalysis(tab) {
  analysisTab = tab;
  if (tab && infoVisible) setInfo(false);
  document.querySelectorAll('[data-analysis]').forEach(button => {
    const active = button.dataset.analysis === tab;
    button.setAttribute('aria-expanded', String(active));
    $(button.getAttribute('aria-controls')).hidden = !active;
  });
}

$('detail').addEventListener('click', event => {
  const zoomButton = event.target.closest('button[data-zoom]');
  if (zoomButton && street) {
    street.setZoom(street.getZoom() + Number(zoomButton.dataset.zoom));
    return;
  }
  const rangeButton = event.target.closest('button[data-range]');
  if (rangeButton) {
    distance = Number(rangeButton.dataset.range);
    detail();
    document.querySelector('[data-range="'+distance+'"]')?.focus({preventScroll:true});
    return;
  }
  const panelButton = event.target.closest('button[data-analysis]');
  if (panelButton) setAnalysis(analysisTab === panelButton.dataset.analysis ? '' : panelButton.dataset.analysis);
  if (event.target.closest('[data-close-analysis]')) {
    document.querySelector('button[data-analysis="'+analysisTab+'"]')?.focus({preventScroll:true});
    setAnalysis('');
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || $('method').open || !$('placeResults').hidden) return;
  if (!$('ranking').hidden) setRanking(false);
  else if (!$('legendPanel').hidden) {
    setLegend(false);
    $('legendToggle').focus({preventScroll:true});
  } else if (analysisTab) {
    document.querySelector('button[data-analysis="'+analysisTab+'"]')?.focus({preventScroll:true});
    setAnalysis('');
  }
});

// Leave room for floating controls while fitting a new selection or route.
function fitMapBounds(map, bounds, maxZoom=17, margin=18) {
  const size = map.getSize();
  const streetRect = map.getContainer().getBoundingClientRect();
  const info = document.querySelector('.selection-hud[aria-hidden="false"]')?.getBoundingClientRect();
  const top = info ? Math.max(0, info.bottom - streetRect.top) : 0;
  const sheet = document.querySelector('.analysis-dock')?.getBoundingClientRect();
  const bottom = sheet ? Math.max(0, streetRect.bottom-sheet.top) : 0;
  map.fitBounds(bounds, {
    maxZoom,
    paddingTopLeft:[margin, Math.min(size.y*.31,top)+margin],
    paddingBottomRight:[margin, Math.min(size.y*.45,bottom)+margin],
  });
}

function mountContextMap() {
  $('detail').insertAdjacentHTML('afterbegin','<div id="street" aria-label="배경 지도"></div><small id="tileNote" class="tileNote"></small>'+
    '<div class="analysis-dock hud-surface"><div class="bottom-bar">'+mapZoomButtons()+'</div></div>');
  setLegendContent('');
  const map = street = L.map('street',{zoomSnap:.25,scrollWheelZoom:true,zoomControl:false});
  addStreetTiles(map);
  map.setView([36.1,127.8],7);
}
