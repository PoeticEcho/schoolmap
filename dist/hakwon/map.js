let street, routeLayers, pending, serial=0, lastQuery=0;
const remembered=new Map();
const latLng=p=>[p[1],p[0]];
function clearMap(){
  serial++;if(pending)pending.abort();pending=null;
  if(street){lastView={center:street.getCenter(),zoom:street.getZoom()};street.remove();street=null;}
}
function metricCards(metrics) {
  return '<dl class="metrics">'+metrics.map(([label,value,unit])=>
    '<div><dt>'+E(label)+'</dt><dd>'+E(value)+(unit?'<span>'+E(unit)+'</span>':'')+'</dd></div>'
  ).join('')+'</dl>';
}

function map(g, analysis='', context='') {
  const records=g.records||D.maps[g.id];
  const apartments=records.a.filter(r=>r[2]<=distance);
  const schools=records.s.filter(r=>r[2]<=distance);
  const rangeButtons=[300,500,1000].map(m=>
    '<button type="button" data-range="'+m+'" class="'+(m===distance?'active':'')+'" aria-pressed="'+(m===distance)+'">'+(m===1000?'1km':m+'m')+'</button>'
  ).join('');
  const apartmentRows=apartments.map((r,i)=>{
    const measure=g.records?'학교 '+fmt(r[2])+'m · 학원가 '+edgeDistance(nearestCluster(r).meters):edgeDistance(r[2]);
    return '<button type="button" data-apt="'+i+'"><span><b>'+E(r[0])+'</b>'+
      (r.length===6?' <span class="newapt">2026 승인</span>':'')+
      (r[1]?'<small>'+fmt(r[1])+'세대</small>':'')+'</span><small>'+measure+'</small></button>';
  }).join('');
  const schoolRows=schools.map(r=>
    '<div>'+E(r[0])+' <small>'+E(r[1])+' · '+fmt(r[2])+'m</small></div>'
  ).join('');
  const tab = (id,label,count) => '<button type="button" data-analysis="'+id+'" aria-controls="analysis-'+id+
    '" aria-expanded="'+(analysisTab===id)+'">'+label+' <b>'+fmt(count)+'</b></button>';
  const panel = (id, content) => '<section id="analysis-'+id+'" class="analysis-panel" '+(analysisTab===id?'':'hidden')+'>'+
    '<button type="button" class="panel-close" data-close-analysis aria-label="상세 패널 닫기">×</button>'+content+'</section>';
  return '<div id="street" aria-label="도로 지도와 학원가"></div>'+
    '<small id="tileNote" class="tileNote"></small>'+
    '<div class="analysis-dock hud-surface">'+panel('apartments',
      '<h3>주변 아파트</h3><p class="dim list-order">'+(g.records?'학원가 가까운 순':'선택 학원가까지 직선거리 순')+'</p>'+
      '<div id="routeCard" class="route-card" aria-live="polite">단지를 선택하면 가까운 학원가와 '+(g.records?'학교':'학원가')+'까지의 도보 경로를 확인할 수 있습니다.</div>'+
      '<div class="near" aria-label="아파트 목록">'+(apartmentRows||'<p class="dim">이 범위에 표시할 아파트가 없습니다.</p>')+'</div>')+
    panel('schools',(analysis||'<h3>주변 학교</h3>')+
      '<details class="nearby-schools" '+(g.records?'':'open')+'><summary>초·중·고 목록 <small>'+fmt(schools.length)+'곳</small></summary>'+
      '<div class="near">'+(schoolRows||'<p class="dim">이 범위에 표시할 학교가 없습니다.</p>')+'</div></details>'+context)+
    '<div class="bottom-bar">'+mapZoomButtons()+
      '<div class="toggles" role="group" aria-label="'+(g.records?'학교 중심 직선 반경':'학원가 경계까지 직선거리')+'">'+
      '<span class="distance-label">직선거리</span>'+rangeButtons+'</div>'+
      '<div class="analysis-buttons" aria-label="주변 정보">'+tab('apartments','주변 아파트',apartments.length)+
      tab('schools','주변 학교',schools.length)+'</div></div></div>';

}
function addStreetTiles(m){
 const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap">지도 수정</a>'}).addTo(m);
 tiles.on('tileerror',()=>{if(street===m)$('tileNote').textContent='일부 배경지도 타일을 불러오지 못했습니다.'});
}
function schoolMarker(ll,name,school){
   const marker=L.marker(ll,{
     title:name,icon:L.divIcon({className:'school-point',html:'▲',iconSize:[16,16],iconAnchor:[8,8]})
   }).bindTooltip(E(name));
   if(school){
     marker.on('add',()=>marker.getElement().setAttribute('aria-label',school.name+' 중심 지도 열기'));
     marker.on('click',()=>selectPlace(school));
   }
   return marker;
}
function addHubBoundary(m, hub, style = {}) {
 return L.geoJSON({type:'MultiPolygon',coordinates:D.maps[hub.id].b},{
   style:{color:'#77378e',weight:2,fillOpacity:.18,...style}
 }).bindTooltip(E(hub.name)).addTo(m);
}
function mountMap(g){
 const data=g.records||D.maps[g.id], m=street=L.map('street',{scrollWheelZoom:true,zoomSnap:0.25,zoomControl:false});
 addStreetTiles(m);
 const core=g.records?schoolRings(m,g):L.geoJSON({type:'MultiPolygon',coordinates:data.b},{style:{color:'#77378e',weight:2,fillOpacity:.12},interactive:false}).addTo(m);
 const apt=L.layerGroup().addTo(m),schools=L.layerGroup().addTo(m);routeLayers=L.layerGroup().addTo(m);
 const a=data.a.filter(r=>r[2]<=distance);
 const fit=core.getBounds(), markers=[];
 function point(i){selectApt(g,a[i],i,markers);}
 a.forEach((r,i)=>{let ll=latLng(r.slice(-2));fit.extend(ll);
 const marker=L.circleMarker(ll,{radius:6,color:'white',weight:1.6,fillColor:'#176c7c',fillOpacity:.92}).bindTooltip(E(r[0])).on('click',()=>point(i)).addTo(apt);markers.push(marker);});
 data.s.filter(r=>r[2]<=distance).forEach(r=>{
   const [lon,lat]=r.slice(-2), ll=[lat,lon];
   const school=schoolsByPoint.get(campusKey(r[0],r[1],lon,lat));
   fit.extend(ll);
   const marker=schoolMarker(ll,r[0],school);
   marker.addTo(schools);
 });
 fitMapBounds(m,fit);let touched=false;m.on('movestart',()=>touched=true);
 if(!g.records)fetch('ranges/'+g.id+'.json').then(r=>r.json()).then(shape=>{if(street!==m)return;const band=L.geoJSON(shape[distance],{style:{color:'#327ab1',weight:2,dashArray:'6 4',fillColor:'#3496dd',fillOpacity:.16},interactive:false}).addTo(m).bringToBack();if(!touched)fitMapBounds(m,band.getBounds())}).catch(()=>{if(street===m)$('tileNote').textContent='거리별 경계를 불러올 수 없습니다.'});
 const range=distance===1000?'1km':distance+'m';
 setLegendContent('<div class="maplegend">'+
   '<label><input id="showA" type="checkbox" checked><i class="legend-apt"></i>아파트</label>'+
   '<label><input id="showS" type="checkbox" checked><i class="legend-school"></i>학교</label>'+
   '<span><i class="legend-hub"></i>학원가 경계</span>'+
   '<span><i class="legend-range"></i>직선 '+range+' 이내</span>'+subwayLegend()+'</div>');
 $('showA').onchange=e=>e.target.checked?apt.addTo(m):m.removeLayer(apt);
 $('showS').onchange=e=>e.target.checked?schools.addTo(m):m.removeLayer(schools);
 document.querySelectorAll('[data-apt]').forEach((el,i)=>el.onclick=()=>point(i));
 mountSubway(m);
}
function inside(p,rings){
 const test=ring=>{let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes}return yes};
 return rings.some(poly=>test(poly[0])&&!poly.slice(1).some(test));
}
function firstEntry(path,poly){
 const out=[path[0]],cross=(x,y,u,v)=>x*v-y*u;
 if(inside(path[0],poly))return out;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],dx=b[0]-a[0],dy=b[1]-a[1];let best=Infinity;
  for(const part of poly)for(const ring of part)for(let j=1;j<ring.length;j++){
   const c=ring[j-1],d=ring[j],ex=d[0]-c[0],ey=d[1]-c[1],den=cross(dx,dy,ex,ey);if(Math.abs(den)<1e-17)continue;
   const t=cross(c[0]-a[0],c[1]-a[1],ex,ey)/den,u=cross(c[0]-a[0],c[1]-a[1],dx,dy)/den;
   if(t>=0&&t<=1&&u>=0&&u<=1)best=Math.min(best,t);
  }
  if(isFinite(best)){out.push([a[0]+best*dx,a[1]+best*dy]);return out}out.push(b);
 }return null;
}
const routeColors = ['#00669c', '#77378e', '#147451'];
async function getWalkingPath(start, destination, ctrl) {
 const cacheKey=destination.id+'/'+start.join(',');
 if(remembered.has(cacheKey))return remembered.get(cacheKey);
 const delay=Math.max(0,1100-(Date.now()-lastQuery));
 if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
 if(ctrl.signal.aborted)throw new Error('Aborted');
 lastQuery=Date.now();
 const request=new AbortController();
 const cancel=()=>request.abort();
 ctrl.signal.addEventListener('abort',cancel,{once:true});
 const timeout=setTimeout(cancel,12000);
 try{
   const url='https://routing.openstreetmap.de/routed-foot/route/v1/foot/'+start.join(',')+';'+
     [destination.lo,destination.la].join(',')+'?overview=full&geometries=geojson&radiuses=100;150';
   const res=await fetch(url,{signal:request.signal});
   if(!res.ok)throw new Error('Walking route unavailable');
   const data=await res.json();
   const coordinates=data.routes?.[0]?.geometry?.coordinates;
   if(data.code!=='Ok'||!coordinates?.length)throw new Error('Walking route unavailable');
   const path=destination.records?coordinates:firstEntry(coordinates,D.maps[destination.id].b);
   if(!path || path.length < 2)throw new Error('Route did not reach the boundary');
   remembered.set(cacheKey,path);
   return path;
 }finally{
   clearTimeout(timeout);
   ctrl.signal.removeEventListener('abort',cancel);
 }
}

async function selectApt(g,r,index,markers){
 setAnalysis('apartments');
 const m=street,token=++serial;
 pending?.abort();
 const ctrl=pending=new AbortController(), start=r.slice(-2), ll=latLng(start);
 const links=apartmentClusters(r,g.records?null:g.id);
 const rows=links.map(({hub,meters},i)=>({
   destination:hub, meters, label:apartmentClusterName(hub,links), color:routeColors[i%routeColors.length]
 }));
 const schoolRow=g.records?{destination:g,meters:r[2],label:g.name,color:'#455868'}:null;
 const routes=schoolRow?[...rows,schoolRow]:rows;
 const card=$('routeCard');
 const bounds=L.latLngBounds([ll]);
 routeLayers.clearLayers();
 document.querySelectorAll('[data-apt]').forEach((el,i)=>el.classList.toggle('selected',i===index));
 for(const row of rows){
   const boundary=addHubBoundary(routeLayers,row.destination,{color:row.color,weight:2.5,fillOpacity:.14});
   bounds.extend(boundary.getBounds());
 }
 if(schoolRow)bounds.extend([g.la,g.lo]);
 L.circleMarker(ll,{color:'#194651',weight:3,radius:10,fill:false,interactive:false}).addTo(routeLayers);
 markers[index]?.openTooltip();

 function rowContent({label,meters,length,status,color}){
   const walking=length!==undefined?'도보 '+Math.ceil(length/75)+'분, '+walkingDistance(length):status||'도보 조회 중';
   return '<div class="apartment-route"><span class="route-key" style="--route-color:'+color+'"></span>'+
     '<b>'+E(label)+' · '+fmt(meters)+'m</b> <span>('+walking+')</span></div>';
 }
 function renderRoutes(){
   card.innerHTML='<strong>'+E(r[0])+'</strong><div class="nearest-cluster">'+
     '<small>학원가별 직선거리 · 예상 도보</small>'+rows.map(rowContent).join('')+'</div>'+
     (schoolRow?'<div class="school-walking"><small>학교까지</small>'+rowContent(schoolRow)+'</div>':'')+
     apartmentApproval(r)+(routes.some(row=>row.status)?'<button type="button" class="retry">다시 조회</button>':'');
   const retry=card.querySelector('.retry');
   if(retry)retry.onclick=()=>selectApt(g,r,index,markers);
 }
 for(const row of routes)if(row.meters===0)row.length=0;
 renderRoutes();
 fitMapBounds(m,bounds,17,30);

 for(const row of routes){
   if(row.length===0)continue;
   try{
     const path=await getWalkingPath(start,row.destination,ctrl);
     if(token!==serial)return;
     const points=path.map(latLng);
     row.length=points.slice(1).reduce((n,v,i)=>n+m.distance(v,points[i]),0);
     if(points.length>1){
       L.polyline(points,{color:'#fff',weight:7,interactive:false}).addTo(routeLayers);
       L.polyline(points,{color:row.color,weight:3.5,interactive:false}).addTo(routeLayers);
     }
     if(m.distance(ll,points[0])>2)L.polyline([ll,points[0]],{color:'#455868',weight:2,dashArray:'3 5',interactive:false}).addTo(routeLayers);
     L.circleMarker(points.at(-1),{radius:5,color:'white',fillColor:row.color,fillOpacity:1})
       .bindTooltip(E(row.label)+' 도착').addTo(routeLayers);
   }catch{
     if(token!==serial)return;
     row.status='도보 경로 확인 불가';
   }
   renderRoutes();
 }
 if(pending===ctrl)pending=null;
}
