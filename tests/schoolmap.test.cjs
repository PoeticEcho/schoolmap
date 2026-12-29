const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>readFileSync(path.join(__dirname,'../dist',file),'utf8');

// Run each page's actual classic scripts in document order. Stub the DOM,
// Leaflet rendering and timers; the ranking, search and data are real.
function load(file,search='') {
  const html=read(file);
  const noop=()=>{};
  const elements=new Map();
  function node(id){
    if(!elements.has(id))elements.set(id,{value:'',options:[],style:{setProperty:noop},
      addEventListener:noop,setAttribute:noop,removeAttribute:noop,contains:()=>false,
      querySelectorAll:()=>[],focus:noop,blur:noop,classList:{toggle:noop}});
    return elements.get(id);
  }
  const ctx=vm.createContext({
    URLSearchParams,location:{search,assign(url){this.url=url;}},
    document:{getElementById:node,querySelector:node,querySelectorAll:()=>[],addEventListener:noop},
    window:{addEventListener:noop,innerHeight:800},setTimeout:noop,clearTimeout:noop,
    matchMedia:()=>({matches:false,addEventListener:noop}),
    L:{latLngBounds:()=>({extend:noop,getSouth:()=>33,getNorth:()=>39,getWest:()=>124,getEast:()=>132,intersects:()=>true}),
      latLng:()=>({distanceTo:()=>500})}
  });
  const run=code=>vm.runInContext(code,ctx);
  for(const [,attrs,inline] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)){
    const src=attrs.match(/src="([^"]+)"/)?.[1];
    const code=src?read(src):inline;
    if(src?.startsWith('vendor/'))continue;
    if(src==='start.js'||code.trim().startsWith('updateCities();')){
      run('mountMap=()=>{};showSchool=()=>{};');
      if(file==='hakwon.html')run('showStation=()=>{};');
    }
    new vm.Script(code,{filename:src||file}).runInContext(ctx);
  }
  return run;
}
const main=load('index.html','?rank=12');
const map=load('hakwon.html','?station=S2702-0233');
test('All hub ranges, schools and apartment links resolve',()=>{
  const data=map('D');
  assert.equal(data.hubs.length,464);
  for(const hub of data.hubs){
    assert.ok(data.maps[hub.id].b.length);
    const ranges=JSON.parse(read('ranges/'+hub.id+'.json'));
    for(const r of [300,500,1000])assert.ok(ranges[r].coordinates.length);
  }
  assert.equal(map('schoolPlaces.length'),12004);
  assert.equal(map('apartmentPlaces.length'),20784);
  assert.ok(map('schoolPlaces.every(s=>s.hubs.every(([id])=>H.has(id)))'));
  assert.ok(map('apartmentPlaces.every(a=>nearestCluster(a).hub)'));
});
test('Original rank links, Korean school names, apartments and station search',()=>{
  assert.equal(main('H.get(key).nat'),12);
  assert.ok(main("findPlaces('범어초').some(e=>e.type==='school')"));
  assert.ok(main("findPlaces('범어자이').some(e=>e.type==='apartment')"));
  assert.equal(main("findPlaces('범어역')[0].type"),'station');
  main("chooseSearchResult(findPlaces('범어역')[0])");
  assert.equal(main('location.url'),'hakwon.html?station=S2702-0233');
});
test('Hub and school selections survive navigation in both directions',()=>{
  const link=main("$('walkMap').href");
  const second=load('hakwon.html',link.slice(link.indexOf('?')));
  assert.equal(second('key'),main('key'));
  assert.equal(second("$('schoolMap').href"),'./?hub='+main('key'));
  const id=main('schoolPlaces[0].id');
  assert.equal(load('index.html','?school='+id)("$('walkMap').href"),'hakwon.html?school='+id);
  assert.equal(load('hakwon.html','?school='+id)("$('schoolMap').href"),'./?school='+id);
});
test('Stations, supplemental exits and Korean exit queries',()=>{
  assert.equal(map('activeStation.name'),'범어역');
  assert.equal(map('subwayStations.length'),944);
  assert.ok(map('new Set(subwayStations.map(s=>s.id)).size===subwayStations.length'));
  assert.ok(map('Object.keys(subwayOsmExits).every(id=>subwayStations.some(s=>s.id===id))'));
  assert.ok(map('subwayStations.every(s=>s.exits.every(([n,x,y])=>n && x>123 && x<133 && y>32 && y<40))'));
  assert.equal(map("stationMatches(normalize('범어역 1번 출구'))[0].exit[0]"),'1');
  assert.equal(map("stationMatches('범어역999번출구').length"),0);
  assert.ok(map('stationHubs(activeStation).some(r=>r.meters<=1000 && r.hub.parts.includes("대구 수성구 범어동"))'));
});
test('Curve entry, distance thresholds and invalid station fallback',()=>{
  const square=[[[[0,0],[1,0],[1,1],[0,1],[0,0]]]];
  const entry=map('firstEntry')([[-1,0.5],[2,0.5]],square);
  assert.equal(JSON.stringify(entry.at(-1)),'[0,0.5]');
  assert.equal(map('hubEdgeDistance')([0.5,0.5],square),0);
  assert.equal(map('walkingDistance(999)'),'990m');
  assert.equal(map('walkingDistance(1199)'),'1.1km');
  assert.ok(load('hakwon.html','?station=invalid')('featured.some(h=>h.id===key)'));
});

test('Ranking and place details share one overlay without losing the selected hub', () => {
  const run = load('index.html', '?rank=1');
  const link = run("$('walkMap').href");
  run("$('rankToggle').onclick()");
  assert.equal(run("$('detail').hidden && !$('ranking').hidden"), true);
  run("$('detailToggle').onclick()");
  assert.equal(run("!$('detail').hidden && $('ranking').hidden"), true);
  run("$('detailToggle').onclick()");
  assert.equal(run("$('detail').hidden && $('ranking').hidden"), true);
  assert.equal(run("$('walkMap').href"), link);
});
