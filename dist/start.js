const compactLayout = matchMedia('(max-width: 900px)');
const isCompact = () => compactLayout.matches;
function setRanking(open) {
  $('ranking').hidden = !open;
  $('rankToggle').setAttribute('aria-expanded', String(open));
}
$('rankToggle').onclick = () => {
  const open = $('ranking').hidden;
  setRanking(open);
  if (open) $('ranking').scrollIntoView({block: 'nearest'});
};
compactLayout.addEventListener('change', () => setRanking(!isCompact()));
setRanking(!isCompact());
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
