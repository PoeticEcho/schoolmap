const compactLayout = matchMedia('(max-width: 900px)');
const isCompact = () => compactLayout.matches;
function setDetail(open) {
  if (open) setRanking(false);
  $('detail').hidden = !open;
  $('detailToggle').setAttribute('aria-expanded', String(open));
  $('detailAction').textContent = open ? '접기' : '상세 보기';
}
function setRanking(open) {
  if (open) setDetail(false);
  $('ranking').hidden = !open;
  $('rankToggle').setAttribute('aria-expanded', String(open));
}
$('rankToggle').onclick = () => setRanking($('ranking').hidden);
$('detailToggle').onclick = () => setDetail($('detail').hidden);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !$('searchPopover').hidden || event.target === $('search')) return;
  if (!$('ranking').hidden) {
    setRanking(false);
    $('rankToggle').focus();
  } else if (!$('detail').hidden) {
    setDetail(false);
    $('detailToggle').focus();
  }
});
function resetPanels() {
  setRanking(false);
  setDetail(!isCompact());
}
compactLayout.addEventListener('change', resetPanels);
resetPanels();
if (typeof MutationObserver !== 'undefined') {
  new MutationObserver(() => {
    $('placeTitle').textContent = $('detail').querySelector('h2')?.textContent || '선택 지역';
  }).observe($('detail'), {childList:true, subtree:true});
}
updateCities();

function randomFeatured(except) {
  const pool = featured.filter(hub => hub.id !== except);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : featured[0];
}
function initialHub() {
  const params = new URLSearchParams(location.search);
  const requested = H.get(params.get('hub'));
  if (requested) return requested;
  const rank = params.get('rank');
  if (rank && /^\d+$/.test(rank)) {
    const hub = nationwideHubs.find(candidate => candidate.nat === Number(rank));
    if (hub) return hub;
  }
  return randomFeatured();
}
$('randomHub').onclick = () => openExplorerHub(randomFeatured(key));
const schoolId = new URLSearchParams(location.search).get('school');
const requestedSchool = schoolId && schoolPlaces.find(s => s.id === schoolId);
if (requestedSchool) selectPlace('school', requestedSchool);
else openExplorerHub(initialHub());
