const subwayIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14M8 21l2-3m6 3-2-3"/><path d="M8 14h2m4 0h2"/></svg>';
const stationKey = value => normalize(value).replace(/\([^)]*\)/g,'').replace(/역$/,'');
let activeStation = null;
let showSubway = true;
function attachStationExits(station) {
  const additional=subwayOsmExits[station.id]||[];
  const official=station.exits.filter(([n,lon,lat])=>!additional.some(([label,x,y])=>
    label.includes('-')&&label.replaceAll('-','')===n&&Math.hypot(lon-x,lat-y)<.0006));
  station.exits=[...official,...additional].sort(([a],[b])=>a.localeCompare(b,'ko',{numeric:true}));
}
for(const station of subwayStations)attachStationExits(station);
const stationIndex = subwayStations.map(station=>({
  station, names:[...new Set([station.name,...station.aliases].map(stationKey))],
  region:normalize(station.region)
}));

function stationMatches(query) {
  const exitMatch=query.match(/^(.+?)(?:역)?(?:([0-9]+(?:-[0-9]+)?)번?(?:출구)|([0-9]+(?:-[0-9]+)?)번)$/);
  const number=exitMatch?.[2]||exitMatch?.[3];
  const term=stationKey(exitMatch?.[1]||query);
  if(!term)return [];
  return stationIndex.flatMap(({station,names,region})=>{
    const exit=number?station.exits.find(([n])=>n===number):null;
    if(number&&!exit)return [];
    const score=names.includes(term)||names.some(name=>region&&region+name===term)?0:names.some(name=>name.startsWith(term))?1:
      names.some(name=>name.includes(term))?2:9;
    if(score===9)return [];
    return [{place:station,name:station.name+(exit?' '+number+'번 출구':''),area:stationArea(station),
      type:'지하철역',icon:subwayIcon,score,exit}];
  }).sort((a,b)=>a.score-b.score||a.name.localeCompare(b.name,'ko')||a.area.localeCompare(b.area,'ko'));
}

function stationArea(station){
  return [station.region,...station.lines].filter(Boolean).join(' · ');
}

function selectStation(station,exit) {
  activeStation={...station,selectedExit:exit||null};
  activeSchool=null;
  exploring=false;
  clearTimeout(searchTimer);
  hidePlaces();
  searchBox.value=station.name+(exit?' '+exit[0]+'번 출구':'');
  render();
  setRanking(false);
  searchBox.blur();
}

function subwayLegend(){
  return '<label><input id="showRail" type="checkbox" '+(showSubway?'checked':'')+'><i class="legend-rail"></i>지하철</label>';
}

function stationMarker(station,selected=false){
  const name=station.name;
  return L.marker([station.lat,station.lon],{
    title:name,alt:name,zIndexOffset:selected?500:100,
    icon:L.divIcon({className:'rail-pin'+(selected?' rail-selected':''),html:subwayIcon,iconSize:[24,24],iconAnchor:[12,12]})
  }).bindTooltip(E(name)).on('click',()=>{if(!selected)selectStation(station);});
}

function exitMarker(station, exit) {
  const [number,lon,lat]=exit;
  const label=station.name+' '+number+'번 출구';
  return L.marker([lat,lon],{
    title:label,alt:label,zIndexOffset:250,
    icon:L.divIcon({className:'exit-pin',html:E(number),iconSize:[22,22],iconAnchor:[11,11]})
  }).bindTooltip(E(label),{direction:'top'});
}

function mountSubway(m,selected=null){
  const layer=L.layerGroup().addTo(m);
  function draw(){
    layer.clearLayers();
    const zoom=m.getZoom();
    if(!showSubway||zoom<13)return;
    const bounds=m.getBounds();
    for(const station of subwayStations){
      if(station.id===selected?.id)continue;
      if(bounds.contains([station.lat,station.lon]))stationMarker(station).addTo(layer);
      if(zoom>=16){
        for(const exit of station.exits){
          if(bounds.contains([exit[2],exit[1]]))exitMarker(station,exit)
            .on('click',()=>selectStation(station,exit)).addTo(layer);
        }
      }
    }
  }
  m.on('moveend', draw);
  const checkbox=$('showRail');
  if(checkbox)checkbox.onchange=()=>{showSubway=checkbox.checked;draw();};
  draw();
}

function hubEdgeDistance(point,polygons){
  if(inside(point,polygons))return 0;
  const [lon,lat]=point;
  const kx=111195*Math.cos(lat*Math.PI/180),ky=111195;
  let shortest=Infinity;
  for(const polygon of polygons)for(const ring of polygon){
    for(let i=1;i<ring.length;i++){
      const x=(ring[i-1][0]-lon)*kx,y=(ring[i-1][1]-lat)*ky;
      const dx=(ring[i][0]-ring[i-1][0])*kx,dy=(ring[i][1]-ring[i-1][1])*ky;
      const squared=dx*dx+dy*dy;
      const t=squared?Math.max(0,Math.min(1,-(x*dx+y*dy)/squared)):0;
      shortest=Math.min(shortest,Math.hypot(x+t*dx,y+t*dy));
    }
  }
  return Math.ceil(shortest);
}

function stationHubs(station){
  const origin=[station.lon,station.lat];
  const points=station.exits.map(([number,lon,lat])=>({number,point:[lon,lat]}));
  points.push({number:null,point:origin});
  const bounds=L.latLngBounds(points.map(({point})=>latLng(point)));
  const lonPad=1000/(111195*Math.cos(bounds.getNorth()*Math.PI/180));
  const nearby=L.latLngBounds([
    [bounds.getSouth()-.0091,bounds.getWest()-lonPad],
    [bounds.getNorth()+.0091,bounds.getEast()+lonPad]
  ]);
  return hubBounds.filter(h=>nearby.intersects(h.bounds)).flatMap(({place:hub})=>{
    const polygons=D.maps[hub.id].b;
    const candidates=points.map(({number,point})=>({number,meters:hubEdgeDistance(point,polygons)}));
    const closest=candidates.reduce((a,b)=>a.meters<=b.meters?a:b);
    return closest.meters<=1000?[{hub,...closest}]:[];
  }).sort((a,b)=>a.meters-b.meters||a.hub.nat-b.hub.nat);
}

function showStation(){
  const station=activeStation;
  const hubs=stationHubs(station);
  const exitList=station.exits.length?station.exits.map(([n],i)=>
    '<button type="button" data-station-exit="'+i+'">'+E(n)+'번 출구</button>').join(''):
    '<span class="dim">공개 자료에서 출구 좌표를 확인할 수 없습니다.</span>';
  const related=hubs.map(({hub,number,meters})=>
    '<button type="button" class="station-hub" data-station-hub="'+E(hub.id)+'"><b>'+E(hub.name)+'</b><small>'+
      (number?E(number)+'번 출구':'역 중심')+' · '+(meters?fmt(meters)+'m':'학원가 안')+'</small></button>'
  ).join('');
  $('detail').innerHTML='<div id="street" aria-label="지하철역과 인근 학원가 지도"></div><small id="tileNote" class="tileNote"></small>'+
    '<section id="selectionInfo" class="selection-hud is-collapsed station-card" aria-hidden="true">'+
    '<div class="panelhead"><h2>'+E(station.name)+'</h2><div class="dim">'+E(stationArea(station))+'</div></div>'+
    '<div class="station-exits" aria-label="지하철 출구">'+exitList+'</div>'+
    '<h3>인근 학원가 · 직선 1km 이내</h3><div class="station-hubs">'+
    (related||'<p class="dim">이 범위에 표시할 학원가가 없습니다.</p>')+'</div></section>'+
    '<div class="analysis-dock hud-surface"><div class="bottom-bar">'+mapZoomButtons()+'</div></div>';
  syncSelection('subway/'+station.id);
  setInfo(true);
  const m=street=L.map('street',{zoomSnap:.25,maxZoom:19,scrollWheelZoom:true,zoomControl:false});
  addStreetTiles(m);
  setLegendContent('<div class="maplegend">'+subwayLegend()+'<span><i class="legend-hub"></i>학원가 경계</span></div>');
  const center=[station.lat,station.lon],bounds=L.latLngBounds([center]);
  stationMarker(station,true).addTo(m);
  const markers=station.exits.map(exit=>{
    bounds.extend([exit[2],exit[1]]);
    return exitMarker(station,exit).addTo(m);
  });
  for(const {hub} of hubs){
    const cloud=addHubBoundary(m,hub,{fillOpacity:.25}).on('click',()=>openExplorerHub(hub));
    bounds.extend(cloud.getBounds());
  }
  const openExit=index=>{
    if(!markers[index])return;
    m.setView(markers[index].getLatLng(),Math.max(17,m.getZoom()));
    markers[index].openTooltip();
  };
  fitMapBounds(m,bounds,17,25);
  mountSubway(m,station);
  $('detail').querySelectorAll('[data-station-exit]').forEach(button=>{
    button.onclick=()=>openExit(Number(button.dataset.stationExit));
  });
  $('detail').querySelectorAll('[data-station-hub]').forEach(button=>{
    button.onclick=()=>openExplorerHub(H.get(button.dataset.stationHub));
  });
  if(station.selectedExit)openExit(station.exits.indexOf(station.selectedExit));
}
