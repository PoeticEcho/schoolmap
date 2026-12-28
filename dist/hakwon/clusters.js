const nearestAtPoint=new Map(apartmentPlaces.map((apt,i)=>[apt.slice(-2).join(','),nearestByApartment[i]]));
const directions=['북','북동','동','남동','남','남서','서','북서'];
function nearestCluster(apt){
  const [index,meters]=nearestAtPoint.get(apt.slice(-2).join(','));
  return {hub:H.get(clusterIds[index]),meters};
}
function edgeDistance(meters){
  return meters===0?'내부 0m':fmt(meters)+'m';
}
const apartmentClusterIndex = new Map();
for (const hub of D.hubs) {
  for (const row of D.maps[hub.id].a) {
    const point = row.slice(-2).join(',');
    if (!apartmentClusterIndex.has(point)) apartmentClusterIndex.set(point, []);
    apartmentClusterIndex.get(point).push({hub, meters:row[2]});
  }
}
for (const links of apartmentClusterIndex.values()) {
  links.sort((a,b)=>a.meters-b.meters || a.hub.nat-b.hub.nat);
}

function apartmentClusters(apt, preferredId) {
  const nearest = nearestCluster(apt);
  const links = [...(apartmentClusterIndex.get(apt.slice(-2).join(',')) || [])];
  if (!links.some(link=>link.hub.id===nearest.hub.id)) links.push(nearest);
  const preferred = links.findIndex(link=>link.hub.id===preferredId);
  if (preferred > 0) links.unshift(links.splice(preferred,1)[0]);
  return links;
}

function apartmentClusterName(hub, links) {
  const [name, road] = hub.name.split(' · ');
  const siblings = links.filter(link=>link.hub.name.split(' · ')[0]===name);
  if (siblings.length < 2) return hub.name;
  const main = siblings.reduce((a,b)=>a.hub.n>=b.hub.n?a:b);
  return main.hub.id===hub.id ? name : road || hub.name;
}

function walkingDistance(meters) {
  return meters>1000 ? (Math.floor(meters/100)/10).toFixed(1)+'km' : fmt(Math.floor(meters/10)*10)+'m';
}

function apartmentApproval(apt) {
  return apt.length===6 ? '<small class="apartment-approval">'+E(apt[3].date)+' 사용승인 · '+E(apt[3].type)+' · K-apt</small>' : '';
}

function schoolDistribution(school){
  const counts=Array(8).fill(0),perHub=new Map();
  const bins=schoolSectors[school.id]||[];
  const limit=distance===300?1:distance===500?2:3;
  for(const bin of bins.slice(0,limit)){
    for(const [id,sector,count] of bin){
      counts[sector]+=count;
      perHub.set(clusterIds[id],(perHub.get(clusterIds[id])||0)+count);
    }
  }
  const total=counts.reduce((sum,n)=>sum+n,0);
  const sectors=directions.map((name,i)=>({name,count:counts[i]})).filter(d=>d.count).sort((a,b)=>b.count-a.count);
  const bars=sectors.map(d=>'<li><span>'+d.name+'쪽</span><i style="--share:'+d.count/sectors[0].count*100+'%"></i><b>'+fmt(d.count)+'곳</b></li>').join('');
  const range=distance===1000?'1km':distance+'m';
  const summary=total?'학교 '+range+' 안 · 학원가에 속한 학원 '+fmt(total)+'곳':'학교 '+range+' 안에서 학원가에 속한 학원이 확인되지 않았습니다.';
  return {perHub,total,html:'<div class="school-distribution"><h3>방향별 학원 분포</h3><p class="dim">'+summary+'</p>'+(bars?'<ul>'+bars+'</ul>':'')+'</div>'};
}
