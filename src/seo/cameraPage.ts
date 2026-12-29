/** /cameras: browsable VTrans traffic camera gallery with highway filters, search & time-lapse */
import type { TrafficCamera } from '../services/cameraApi';
import { groupCameraSites, type CameraSite } from '../utils/cameraSites';
import { nearestTown } from '../utils/geo';
import { DEFAULT_API } from './data';
import { esc, renderPage } from './page';
import { cameraRegionPath, CAMERA_REGIONS, type CameraRegion } from './cameraRegions';
import { updatedLine } from './roadPages';

export interface CameraPageData {
  /** null: the VTrans camera feed is down */
  cameras: TrafficCamera[] | null;
  /** Optional highway filter from ?road=I-89 */
  road?: string | null | undefined;
  /** Only this part of the state (/cameras/<region>) */
  region?: CameraRegion | undefined;
  /** Public API origin used for camera snapshot & history URLs */
  api?: string | undefined;
  fetchedAt: Date;
}

const OTHER_ROAD = 'Other roads';

function normalizeRoad(roadway: string | null | undefined): string {
  const clean = roadway?.trim().toUpperCase() ?? '';
  return clean || OTHER_ROAD;
}

/** Sort highways naturally: Interstates first (I-89, I-91), then US, then VT, then Other. */
export function sortRoadways(roads: Iterable<string>): string[] {
  const rank = (r: string): [number, number, string] => {
    if (r === OTHER_ROAD) return [9, 9999, r];
    const m = /^(I|US|VT)-?(\d+)/.exec(r);
    if (!m) return [4, 9999, r];
    const group = m[1] === 'I' ? 0 : m[1] === 'US' ? 1 : 2;
    return [group, parseInt(m[2]!, 10), r];
  };
  return [...new Set(roads)].sort((a, b) => {
    const [ga, na, sa] = rank(a);
    const [gb, nb, sb] = rank(b);
    return ga - gb || na - nb || sa.localeCompare(sb);
  });
}

function cameraMapUrl(camera: TrafficCamera): string {
  return `/?map=12/${camera.lat.toFixed(4)}/${camera.lng.toFixed(4)}&layers=cameras&sel=camera:${encodeURIComponent(camera.id)}`;
}

function renderSiteCard(site: CameraSite, api: string): string {
  const cam = site.primary;
  const town = nearestTown(cam.lat, cam.lng);
  const metaParts = [
    cam.roadway,
    town ? town.name : null,
    site.views.length > 1 ? `${site.views.length} views` : null,
    cam.frozen ? '⚠️ Feed appears frozen' : null,
  ].filter(Boolean);
  const imgUrl = `${api}/api/cameras/${encodeURIComponent(cam.id)}/snapshot.jpg`;
  const mapUrl = cameraMapUrl(cam);
  const searchKey =
    `${cam.name} ${cam.roadway ?? ''} ${town?.name ?? ''} ${town?.county ?? ''}`.toLowerCase();
  return `<article class="cam-card" data-cam-search="${esc(searchKey)}">
<a href="${esc(mapUrl)}" class="cam-card-link">
<img src="${esc(imgUrl)}" data-cam-src="${esc(imgUrl)}" alt="${cam.frozen ? 'Possibly stale' : 'Live'} VTrans camera at ${esc(cam.name)}" loading="lazy" width="320" height="180">
<div class="cam-card-body">
<strong class="cam-card-name">${esc(cam.name)}</strong>
${metaParts.length ? `<span class="small">${esc(metaParts.join(' · '))}</span>` : ''}
</div>
</a>
<div class="cam-card-actions">
<button type="button" class="cam-tl-btn" data-tl-id="${esc(cam.id)}" data-tl-name="${esc(cam.name)}" data-tl-map="${esc(mapUrl)}">Time-lapse</button>
<a class="cam-map-btn" href="${esc(mapUrl)}">On map</a>
</div>
</article>`;
}

/** Progressive-enhancement script: instant search, refresh/auto-refresh, and time-lapse lightbox. */
function buildGalleryScript(api: string): string {
  const safeApi = JSON.stringify(api).replace(/</g, '\\u003c');
  return `(function(){
var API=${safeApi};
var search=document.getElementById('cam-search');
var countEl=document.getElementById('cam-filter-count');
var cards=[].slice.call(document.querySelectorAll('.cam-card'));
var sections=[].slice.call(document.querySelectorAll('.cam-road-section'));
if(search){
  search.addEventListener('input',function(){
    var q=search.value.trim().toLowerCase();
    var shown=0;
    cards.forEach(function(c){
      var hit=!q||(c.getAttribute('data-cam-search')||'').indexOf(q)!==-1;
      c.hidden=!hit;
      if(hit)shown++;
    });
    sections.forEach(function(sec){
      var any=sec.querySelector('.cam-card:not([hidden])');
      sec.hidden=!any;
    });
    if(countEl)countEl.textContent=q?(shown+' matching camera'+(shown===1?'':'s')):'';
  });
}
function refreshImages(){
  var ts=Date.now();
  document.querySelectorAll('.cam-card img[data-cam-src]').forEach(function(img){
    var base=img.getAttribute('data-cam-src');
    if(base)img.setAttribute('src',base+'?t='+ts);
  });
}
var refreshBtn=document.getElementById('cam-refresh-btn');
if(refreshBtn)refreshBtn.addEventListener('click',refreshImages);
var autoBtn=document.getElementById('cam-auto-btn');
var autoTimer=null;
if(autoBtn){
  autoBtn.addEventListener('click',function(){
    var on=autoBtn.getAttribute('aria-pressed')==='true';
    if(on){
      clearInterval(autoTimer);autoTimer=null;
      autoBtn.setAttribute('aria-pressed','false');
      autoBtn.textContent='Auto-refresh: Off';
    }else{
      autoTimer=setInterval(function(){if(!document.hidden)refreshImages();},120000);
      autoBtn.setAttribute('aria-pressed','true');
      autoBtn.textContent='Auto-refresh: On';
    }
  });
}
var dlg=document.getElementById('cam-tl-dialog');
if(!dlg||!dlg.showModal)return;
var tlTitle=document.getElementById('cam-tl-title');
var tlImg=document.getElementById('cam-tl-img');
var tlSlider=document.getElementById('cam-tl-slider');
var tlPlay=document.getElementById('cam-tl-play');
var tlTime=document.getElementById('cam-tl-time');
var tlNote=document.getElementById('cam-tl-note');
var tlMap=document.getElementById('cam-tl-map');
var tlClose=document.getElementById('cam-tl-close');
var tlControls=document.getElementById('cam-tl-controls');
var frames=[];var camId='';var idx=0;var playTimer=null;
function fmt(iso){
  try{return new Date(iso).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'});}
  catch(e){return '';}
}
function stopPlay(){
  if(playTimer){clearInterval(playTimer);playTimer=null;}
  if(tlPlay)tlPlay.textContent='Play';
}
function showFrame(i){
  idx=Math.max(0,Math.min(i,frames.length-1));
  var f=frames[idx];
  if(!f)return;
  tlImg.src=API+'/api/cameras/'+encodeURIComponent(camId)+'/history/'+encodeURIComponent(f.frameId)+'.jpg';
  tlSlider.value=String(idx);
  tlTime.textContent=fmt(f.takenAt)+' ('+(idx+1)+' / '+frames.length+')';
}
function openTimelapse(id,name,mapUrl){
  stopPlay();
  camId=id;frames=[];idx=0;
  tlTitle.textContent=name;
  tlMap.setAttribute('href',mapUrl);
  tlImg.src=API+'/api/cameras/'+encodeURIComponent(id)+'/snapshot.jpg?t='+Date.now();
  tlTime.textContent='Loading history…';
  tlNote.textContent='';
  tlControls.hidden=true;
  dlg.showModal();
  fetch(API+'/api/cameras/'+encodeURIComponent(id)+'/history')
    .then(function(r){return r.ok?r.json():{frames:[]};})
    .then(function(data){
      frames=Array.isArray(data.frames)?data.frames:[];
      if(frames.length>=2){
        tlSlider.min='0';tlSlider.max=String(frames.length-1);
        tlControls.hidden=false;
        frames.forEach(function(f){var p=new Image();p.src=API+'/api/cameras/'+encodeURIComponent(id)+'/history/'+encodeURIComponent(f.frameId)+'.jpg';});
        showFrame(frames.length-1);
      }else{
        tlTime.textContent=frames[0]?('Latest frame: '+fmt(frames[0].takenAt)):'Live snapshot';
        tlNote.textContent='Time-lapse frames accumulate automatically every 15 minutes (up to 2 hours).';
      }
    })
    .catch(function(){tlTime.textContent='Live snapshot';});
}
if(tlSlider)tlSlider.addEventListener('input',function(){stopPlay();showFrame(Number(tlSlider.value));});
if(tlPlay)tlPlay.addEventListener('click',function(){
  if(playTimer){stopPlay();return;}
  if(frames.length<2)return;
  if(idx>=frames.length-1)showFrame(0);
  tlPlay.textContent='Pause';
  playTimer=setInterval(function(){showFrame(idx>=frames.length-1?0:idx+1);},800);
});
if(tlClose)tlClose.addEventListener('click',function(){stopPlay();dlg.close();});
dlg.addEventListener('close',stopPlay);
dlg.addEventListener('click',function(e){if(e.target===dlg){stopPlay();dlg.close();}});
document.querySelectorAll('.cam-tl-btn').forEach(function(btn){
  btn.addEventListener('click',function(){
    openTimelapse(btn.getAttribute('data-tl-id')||'',btn.getAttribute('data-tl-name')||'',btn.getAttribute('data-tl-map')||'/');
  });
});
})();`;
}

export function renderCamerasPage(data: CameraPageData): string {
  const api = data.api ?? DEFAULT_API;
  const { region } = data;
  const inRegion = (site: CameraSite): boolean => {
    if (!region) return true;
    const county = nearestTown(site.primary.lat, site.primary.lng)?.county;
    return county !== undefined && region.counties.includes(county);
  };
  const sites = groupCameraSites(data.cameras ?? []).filter(inRegion);
  const onlineSites = sites.filter((s) => s.primary.online);
  const offlineSites = sites.filter((s) => !s.primary.online);

  const byRoad = new Map<string, CameraSite[]>();
  for (const site of onlineSites) {
    const road = normalizeRoad(site.primary.roadway);
    byRoad.set(road, [...(byRoad.get(road) ?? []), site]);
  }
  const roadways = sortRoadways(byRoad.keys());

  const requestedRoad = data.road ? normalizeRoad(data.road) : null;
  const activeRoad = requestedRoad && byRoad.has(requestedRoad) ? requestedRoad : null;

  const toolbar =
    onlineSites.length > 0
      ? `<div class="cam-toolbar">
<input type="search" id="cam-search" class="cam-search-input" placeholder="Filter by road, town, or exit…" aria-label="Filter cameras">
<button type="button" id="cam-refresh-btn" class="theme-btn">Refresh</button>
<button type="button" id="cam-auto-btn" class="theme-btn" aria-pressed="false">Auto-refresh: Off</button>
</div>
<p id="cam-filter-count" class="small" role="status" aria-live="polite"></p>`
      : '';

  const filterBar =
    roadways.length > 1 && !region
      ? `<nav class="filter-pills" aria-label="Filter cameras by highway">
<a href="/cameras"${activeRoad === null ? ' aria-current="true"' : ''}>All (${onlineSites.length})</a>
${roadways
  .map((road) => {
    const count = byRoad.get(road)?.length ?? 0;
    const isCurrent = activeRoad === road;
    return `<a href="/cameras?road=${encodeURIComponent(road)}"${isCurrent ? ' aria-current="true"' : ''}>${esc(road)} (${count})</a>`;
  })
  .join('')}
</nav>`
      : '';

  let content: string;
  if (data.cameras === null) {
    content = `<p>The VTrans traffic camera list isn't answering right now. Try again in a few minutes, or open the live map.</p>`;
  } else if (onlineSites.length === 0) {
    content = `<p>No VTrans traffic cameras are reporting online right now.</p>`;
  } else {
    const visibleRoads = activeRoad ? [activeRoad] : roadways;
    const sections = visibleRoads
      .map((road) => {
        const roadSites = (byRoad.get(road) ?? []).sort((a, b) =>
          a.primary.name.localeCompare(b.primary.name),
        );
        return `<section class="cam-road-section">
<h2>${esc(road)} <span class="small">(${roadSites.length} ${roadSites.length === 1 ? 'location' : 'locations'})</span></h2>
<div class="cam-grid">${roadSites.map((site) => renderSiteCard(site, api)).join('')}</div>
</section>`;
      })
      .join('\n');

    const offlineSection =
      !activeRoad && offlineSites.length > 0
        ? `<h2>Currently offline (${offlineSites.length})</h2>
<p class="small">${esc(offlineSites.map((s) => s.primary.name).join(' · '))}</p>`
        : '';

    const dialog = `<dialog id="cam-tl-dialog" class="cam-tl-dialog" aria-labelledby="cam-tl-title">
<div class="cam-tl-head"><strong id="cam-tl-title"></strong><button type="button" id="cam-tl-close" class="theme-btn" aria-label="Close time-lapse">Close</button></div>
<img id="cam-tl-img" class="cam-tl-img" alt="Camera time-lapse frame">
<div id="cam-tl-controls" class="cam-tl-controls" hidden>
<button type="button" id="cam-tl-play" class="theme-btn">Play</button>
<input type="range" id="cam-tl-slider" min="0" max="0" value="0" aria-label="Time-lapse frame">
</div>
<div class="cam-tl-foot"><span id="cam-tl-time" class="small"></span><a id="cam-tl-map" href="/">Open on live map</a></div>
<p id="cam-tl-note" class="small"></p>
</dialog>
<script>${buildGalleryScript(api)}</script>`;

    content = `${toolbar}${filterBar}${sections}${offlineSection}${dialog}`;
  }

  const regionNav = `<nav class="filter-pills" aria-label="Cameras by region">
<a href="/cameras"${region ? '' : ' aria-current="true"'}>All Vermont</a>
${CAMERA_REGIONS.map(
  (x) =>
    `<a href="${cameraRegionPath(x)}"${x === region ? ' aria-current="true"' : ''}>${esc(x.name)}</a>`,
).join('')}
</nav>`;

  const countLine =
    data.cameras === null
      ? `Live VTrans highway cameras across ${region?.name ?? 'Vermont'}.`
      : region
        ? `${onlineSites.length} live VTrans camera locations online in ${region.name}: ${region.places}.`
        : activeRoad
          ? `Showing ${byRoad.get(activeRoad)?.length ?? 0} live VTrans camera locations along ${activeRoad}.`
          : `${onlineSites.length} live VTrans camera locations online across Vermont (${data.cameras.length} total feeds).`;

  if (region) {
    return renderPage({
      title: `${region.name} webcams: live road and weather cameras | VT LiveView`,
      description: `Live ${region.name} webcams on the roads around ${region.places}. See current weather and road conditions, with time-lapse, from VTrans cameras.`,
      path: cameraRegionPath(region),
      crumbs: [
        { name: 'Traffic cameras', path: '/cameras' },
        { name: region.name, path: cameraRegionPath(region) },
      ],
      body: `<h1>${esc(region.name)} webcams, live</h1>
${updatedLine(data.fetchedAt)}
<p>${esc(countLine)} See the weather and the road surface now, or play a time-lapse of recent pictures.</p>
<a class="cta" href="/#layers=cameras,roadwx">Open cameras on the live map</a>
${regionNav}
${content}
<h2>More ${esc(region.name)} conditions</h2>
<ul><li><a href="/roads">Road conditions</a>: accidents, closures and pavement temperatures</li><li><a href="/#layers=ski">Ski areas on the live map</a>, with mountain webcams where the resort has one</li><li><a href="/towns">Town weather</a></li></ul>`,
      updated: data.fetchedAt,
    });
  }

  const body = `<h1>Vermont live traffic cameras${activeRoad ? `: ${esc(activeRoad)}` : ''}</h1>
${updatedLine(data.fetchedAt)}
<p>${esc(countLine)} Click any camera to view its live feed and time-lapse, or open it on the map alongside road temperatures and alerts.</p>
<a class="cta" href="/#layers=cameras,roadwx">Open cameras on the live map</a>
${regionNav}
${content}`;

  return renderPage({
    title: activeRoad
      ? `${activeRoad} Vermont live traffic cameras | VT LiveView`
      : 'Vermont live traffic cameras (VTrans) | VT LiveView',
    description:
      onlineSites.length > 0
        ? `Browse ${onlineSites.length} live VTrans traffic camera locations with time-lapse playback across I-89, I-91, US-4, US-7 and Vermont mountain passes.`
        : 'Live VTrans traffic cameras along Vermont interstates, highways and mountain passes.',
    path: '/cameras',
    crumbs: [{ name: 'Traffic cameras', path: '/cameras' }],
    body,
    updated: data.fetchedAt,
  });
}

export function renderCamerasNotFound(): string {
  return renderPage({
    title: 'Camera page not found | VT LiveView',
    description: 'That camera page does not exist.',
    path: '/cameras',
    crumbs: [{ name: 'Traffic cameras', path: '/cameras' }],
    body: `<h1>We don't have a camera page for that area</h1><ul><li><a href="/cameras">All Vermont cameras</a></li>${CAMERA_REGIONS.map(
      (r) => `<li><a href="${cameraRegionPath(r)}">${esc(r.name)}</a></li>`,
    ).join('')}</ul>`,
    updated: new Date(),
    noindex: true,
  });
}
