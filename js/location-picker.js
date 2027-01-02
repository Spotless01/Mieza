/* GPS capture is bounded and manual confirmation never substitutes a guessed location. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  if(root)root.MiezaLocation=api;
})(typeof window==="undefined"?null:window,function(){
  "use strict";
  const valid=(lat,lng)=>typeof lat==="number"&&typeof lng==="number"&&Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&!(lat===0&&lng===0);
  function parse(value){
    if(typeof value!=="string"||!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim()))return NaN;
    return Number(value);
  }
  function point(position){
    const c=position?.coords;
    if(!c||!valid(c.latitude,c.longitude)||!Number.isFinite(c.accuracy)||c.accuracy<0)return null;
    return {lat:c.latitude,lng:c.longitude,accuracy:c.accuracy};
  }
  // Some browsers never call the geolocation callback when the app is
  // backgrounded. Each attempt has its own hard deadline and ignores late fixes.
  function getFix(geo,options,clock=globalThis){
    return new Promise(resolve=>{
      let settled=false;
      const finish=result=>{if(settled)return;settled=true;clock.clearTimeout(timer);resolve(result);};
      const timer=clock.setTimeout(()=>finish({code:3}),options.timeout+500);
      try{geo.getCurrentPosition(p=>finish({fix:point(p)}),e=>finish({code:e?.code}),options);}
      catch{finish({code:2});}
    });
  }
  // Prefer a precise GPS reading, but do not reject a usable phone location
  // merely because its estimated uncertainty is above 50 metres.
  const PREFERRED_ACCURACY_METRES=50;
  const USABLE_ACCURACY_METRES=200;
  const REFINEMENT_TIMEOUT_MS=24000;
  const USABLE_GRACE_MS=6000;
  function refine(geo,seed,{active,progress,clock}){
    return new Promise(resolve=>{
      let best=seed,settled=false,watchId,graceTimer,deadline,oneShotStarted=false;
      const options={enableHighAccuracy:true,timeout:REFINEMENT_TIMEOUT_MS,maximumAge:0};
      const watch=typeof geo.watchPosition==="function"?geo.watchPosition.bind(geo):null;
      const stopWatch=typeof geo.clearWatch==="function"?geo.clearWatch.bind(geo):null;
      function clearWatch(){
        if(watchId===undefined)return;
        try{stopWatch(watchId);}catch{}
        watchId=undefined;
      }
      function finish(result){
        if(settled)return;
        settled=true;clock.clearTimeout(deadline);clock.clearTimeout(graceTimer);clearWatch();
        if(!active())resolve({reason:"cancelled"});
        else if(result)resolve(result);
        else if(best&&best.accuracy<=USABLE_ACCURACY_METRES)resolve({fix:best});
        else resolve({reason:best?"approximate":"unavailable",hint:best||undefined});
      }
      function grace(){
        if(!settled&&best&&best.accuracy<=USABLE_ACCURACY_METRES&&graceTimer===undefined)
          graceTimer=clock.setTimeout(()=>finish(),USABLE_GRACE_MS);
      }
      function receive(position){
        if(settled)return;
        if(!active()){finish({reason:"cancelled"});return;}
        const fix=point(position);
        if(fix&&(!best||fix.accuracy<best.accuracy)){
          best=fix;
          if(best.accuracy<=PREFERRED_ACCURACY_METRES){finish();return;}
          progress("Improving location accuracy…");
        }
        grace();
      }
      // A one-shot high-accuracy request is also available on browsers where
      // watchPosition is missing, throws, or reports a transient error.
      function oneShot(keepWatching){
        if(settled||oneShotStarted)return;
        oneShotStarted=true;
        try{
          geo.getCurrentPosition(p=>{
            receive(p);
            if(!keepWatching&&!settled)finish();
          },e=>{
            if(settled)return;
            if(e?.code===1)finish({reason:"denied"});
            else if(!keepWatching)finish();
          },options);
        }catch{if(!keepWatching)finish();}
      }
      deadline=clock.setTimeout(()=>finish(),REFINEMENT_TIMEOUT_MS);
      if(!active()){finish({reason:"cancelled"});return;}
      grace();
      if(watch&&stopWatch){
        try{
          // Keep listening for improved fixes; a coarse first callback is
          // not a final result. Some browsers deliver callbacks synchronously.
          const id=watch(receive,e=>{
            if(settled)return;
            if(!active()){finish({reason:"cancelled"});return;}
            if(e?.code===1){finish({reason:"denied"});return;}
            // POSITION_UNAVAILABLE/TIMEOUT may be transient. Try a single
            // snapshot too, without discarding later watch improvements.
            oneShot(true);
          },options);
          watchId=id;
          if(settled)clearWatch();
        }catch{oneShot(false);}
      }else oneShot(false);
    });
  }
  async function capture(geo,{active=()=>true,progress=()=>{},clock=globalThis}={}){
    if(!geo||typeof geo.getCurrentPosition!=="function")return {reason:"unsupported"};
    if(!active())return {reason:"cancelled"};
    progress("Finding your location…");
    const first=await getFix(geo,{enableHighAccuracy:false,timeout:8000,maximumAge:0},clock);
    if(!active())return {reason:"cancelled"};
    if(first.code===1)return {reason:"denied"};
    if(first.fix&&first.fix.accuracy<=PREFERRED_ACCURACY_METRES)return {fix:first.fix};
    progress("Improving location accuracy…");
    return refine(geo,first.fix||null,{active,progress,clock});
  }
  let leafletPromise,managedLeaflet=false;
  function loadLeaflet(){
    if(window.L?.map&&!managedLeaflet)return Promise.resolve(window.L);
    if(leafletPromise)return leafletPromise;
    managedLeaflet=true;
    leafletPromise=new Promise((resolve,reject)=>{
      const css=document.createElement("link"),script=document.createElement("script");
      css.rel="stylesheet";css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      css.integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";css.crossOrigin="anonymous";
      script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";script.crossOrigin="anonymous";
      let settled=false,cssReady=false,jsReady=false;
      const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);if(ok)resolve(window.L);else{css.remove();script.remove();reject(Error("Map could not load"));}};
      const check=()=>{if(cssReady&&jsReady)finish(!!window.L?.map);};
      const timer=setTimeout(()=>finish(false),12000);
      css.onload=()=>{cssReady=true;check();};script.onload=()=>{jsReady=true;check();};
      css.onerror=script.onerror=()=>finish(false);
      document.head.append(css,script);
    }).catch(e=>{leafletPromise=null;throw e;});
    return leafletPromise;
  }
  const API="https://mieza.onrender.com/api/config/";
  const ghanaPoint=(lat,lng)=>valid(lat,lng)&&lat>=4.5&&lat<=11.3&&lng>=-3.35&&lng<=1.25;
  function mapStart(anchor,hint){
    if(anchor&&ghanaPoint(anchor.lat,anchor.lng))return {center:[anchor.lat,anchor.lng],zoom:16};
    if(hint&&ghanaPoint(hint.lat,hint.lng)){
      return {center:[hint.lat,hint.lng],zoom:Math.max(7,Math.min(15,Math.round(16-Math.log2(Math.max(1,hint.accuracy/200)))))};
    }
    return {center:[7.95,-1.02],zoom:7};
  }
  function shorterSearches(query){
    const parts=query.trim().split(/[\s,]+/).filter(p=>p&&p.toLowerCase()!=="ghana");
    if(parts.length<2)return [];
    return [...new Set([parts.slice(0,-1).join(" "),parts.at(-1)])].filter(p=>p.length>=2&&p!==query);
  }
  function cleanLabel(value){return typeof value==="string"?value.replace(/[<>\x00-\x1f\x7f]/g," ").trim().slice(0,220):"";}
  async function lookup(kind,body,controller,timeout){
    let timer;
    try{
      const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("Lookup timed out"));},timeout);});
      const request=fetch(API+kind,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:controller.signal,credentials:"omit",redirect:"error",cache:"no-store"})
        .then(async r=>{if(!r.ok)throw Error(r.status===429?"Place search is busy. Try again in a moment or use the map.":"Place lookup unavailable. Try again or use the map.");return r.json();});
      return await Promise.race([request,deadline]);
    }finally{clearTimeout(timer);}
  }
  function mount({button,address,status,latitude,longitude,onReset=()=>{},onCommit=async()=>{},locked=()=>false}){
    const original=button.textContent.trim();
    const panel=document.createElement("div");
    panel.className="mieza-location-picker";
    panel.innerHTML='<button type="button" class="location-manual-toggle" aria-expanded="false" hidden>Choose location manually</button><div class="location-manual" hidden><p>Search for your area or a nearby landmark. Choose a result, drag or pinch the map to find your exact spot, then tap and confirm.</p><label>Search town, area or landmark<input type="search" class="location-search-input" maxlength="100" autocomplete="off" placeholder="e.g. Kyekyewere, Obuasi"></label><button type="button" class="location-search-button">Search</button><p class="location-search-status" role="status"></p><div class="location-search-results" aria-label="Places found"></div><div class="location-search-alternatives" aria-label="Try a shorter search"></div><div class="location-map" hidden aria-label="Location map"></div><p class="location-map-status" role="status"></p><button type="button" class="location-open-map" hidden>Retry map</button><button type="button" class="location-confirm" disabled>Confirm location</button><button type="button" class="location-cancel">Cancel</button><p class="location-privacy">Place search uses OpenStreetMap, <a href="https://www.geonames.org/about.html" target="_blank" rel="noopener noreferrer">GeoNames</a> and public Mieza shops. Search for public places, not personal details.</p></div>';
    status.setAttribute("role","status");status.setAttribute("aria-live","polite");status.after(panel);
    const $=s=>panel.querySelector(s),manual=$(".location-manual"),toggle=$(".location-manual-toggle"),openMap=$(".location-open-map"),mapNode=$(".location-map"),mapStatus=$(".location-map-status"),searchInput=$(".location-search-input"),searchButton=$(".location-search-button"),searchStatus=$(".location-search-status"),results=$(".location-search-results"),alternatives=$(".location-search-alternatives"),confirm=$(".location-confirm"),cancel=$(".location-cancel");
    let generation=0,working=false,committing=false,selected=false,hint=null,map=null,marker=null,chosenPoint=null,searchAnchor=null,searchController=null,searchVersion=0,tilesReady=false,mapVersion=0,mapTimer,resizeObserver;
    function clearPin(){
      chosenPoint=null;confirm.disabled=true;
      if(marker&&map)map.removeLayer(marker);
      marker=null;
    }
    function clearSearch(){
      ++searchVersion;searchController?.abort();searchController=null;
      searchButton.disabled=false;results.replaceChildren();alternatives.replaceChildren();searchStatus.textContent="";
    }
    function teardownMap(){
      ++mapVersion;clearTimeout(mapTimer);resizeObserver?.disconnect();resizeObserver=null;clearPin();
      if(map)map.remove();map=null;tilesReady=false;mapNode.hidden=true;
      openMap.hidden=true;openMap.disabled=false;mapStatus.textContent="";
    }
    function reset(){selected=false;latitude.value=longitude.value=address.value="";onReset();}
    function hideManual(){
      manual.hidden=true;toggle.setAttribute("aria-expanded","false");clearSearch();teardownMap();
      searchInput.value="";searchAnchor=null;
    }
    function setWorking(value){working=value;button.disabled=value;button.textContent=value?"Finding location…":original;toggle.disabled=value;}
    async function commit(lat,lng,source,accuracy){
      if(!valid(lat,lng)||committing||locked())return;
      const nearby=searchAnchor&&Math.abs(lat-searchAnchor.lat)<.025&&Math.abs(lng-searchAnchor.lng)<.025?cleanLabel(searchAnchor.label.replace(/^Nearby shop: /,"")):"";
      const epoch=++generation;committing=true;setWorking(true);hideManual();toggle.hidden=true;
      latitude.value=String(lat);longitude.value=String(lng);
      address.value=nearby?"Near "+nearby:"Location selected";
      // Reverse lookup is optional; delivery/registration uses the exact point,
      // not a guessed address. Send only a rounded area for the label.
      status.textContent="Location selected. Preparing address and delivery details…";
      try{
        try{
          const response=await lookup("location-label",{latitude:Number(lat.toFixed(3)),longitude:Number(lng.toFixed(3))},new AbortController(),6000);
          const name=cleanLabel(response?.label);
          if(epoch===generation&&name)address.value="Near "+name;
        }catch{}
        if(epoch!==generation)return;
        selected=true;
        status.textContent=source==="gps"?"":"Location confirmed.";
        await onCommit(lat,lng);
      }catch(e){status.textContent=e?.message||"Location saved, but the request failed. Please try again.";}
      finally{if(epoch===generation){committing=false;setWorking(false);button.textContent="Change location";}}
    }
    button.addEventListener("click",async()=>{
      if(working||locked())return;
      const epoch=++generation;reset();hideManual();toggle.hidden=true;hint=null;setWorking(true);
      const result=await capture(navigator.geolocation,{active:()=>epoch===generation,progress:m=>{status.textContent=m;button.textContent=m;}});
      if(epoch!==generation)return;
      setWorking(false);
      if(result.fix){await commit(result.fix.lat,result.fix.lng,"gps",result.fix.accuracy);return;}
      hint=result.hint||null;
      status.textContent=result.reason==="denied"?"Location permission is blocked. On iPhone, check Settings → Privacy & Security → Location Services and your browser permission. Then try again or choose manually.":result.reason==="unsupported"?"GPS is not available in this browser. Choose your location manually.":result.reason==="approximate"?"GPS could only find an approximate area (estimated accuracy: "+(hint.accuracy>=10000?"10 km or more":Math.ceil(hint.accuracy)+" m")+"). Try outside or enable precise location, or choose your exact point on the map.":"Could not get a GPS fix. Try again outdoors, or choose your location manually.";
      toggle.hidden=false;
    });
    async function openLocationMap(){
      if(manual.hidden||locked()||map)return;
      const epoch=generation,version=++mapVersion;openMap.hidden=true;openMap.disabled=true;mapStatus.textContent="Loading map…";
      try{
        const L=await loadLeaflet();if(epoch!==generation||version!==mapVersion||manual.hidden)return;
        mapNode.hidden=false;
        const initial=mapStart(searchAnchor,hint);
        map=L.map(mapNode,{scrollWheelZoom:false,zoomControl:true,minZoom:6,maxZoom:19,maxBounds:[[4.1,-3.8],[11.7,1.8]],maxBoundsViscosity:.8}).setView(initial.center,initial.zoom);
        const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
        const current=()=>version===mapVersion&&epoch===generation&&!manual.hidden;
        let loaded=0,failed=0;
        function unavailable(){
          if(!current()||tilesReady)return;
          confirm.disabled=true;
          mapStatus.textContent="Map images could not load. Check your internet connection, then tap Retry map. You can also try GPS again.";
          openMap.hidden=false;openMap.disabled=false;
        }
        function loading(){
          if(!current())return;
          tilesReady=false;loaded=failed=0;confirm.disabled=true;
          mapStatus.textContent="Loading map images…";openMap.hidden=true;
          clearTimeout(mapTimer);mapTimer=setTimeout(unavailable,15000);
        }
        tiles.on("loading",loading);
        tiles.on("tileload",()=>{if(current())loaded++;});
        tiles.on("tileerror",()=>{if(current()){failed++;tilesReady=false;confirm.disabled=true;unavailable();}});
        // A single successfully loaded tile is not enough: wait for the whole
        // current tile batch, and never confirm against a failed image grid.
        tiles.on("load",()=>{
          if(!current())return;
          clearTimeout(mapTimer);
          if(!loaded||failed){tilesReady=false;unavailable();return;}
          tilesReady=true;openMap.hidden=true;confirm.disabled=!chosenPoint;
          mapStatus.textContent=chosenPoint?"Point selected. Check the pin, then confirm below.":"Drag the map or pinch to zoom. Tap your exact location.";
        });
        loading();tiles.addTo(map);
        map.on("click",e=>{
          if(!current()||locked())return;
          if(!tilesReady){mapStatus.textContent="Wait for the map images to load, or retry the map.";return;}
          if(map.getZoom()<15){mapStatus.textContent="Zoom in further before choosing your exact point.";return;}
          const {lat,lng}=e.latlng;if(!ghanaPoint(lat,lng)){mapStatus.textContent="Choose a point in Ghana.";return;}
          chosenPoint={lat,lng};
          if(marker)marker.setLatLng(e.latlng);else marker=L.circleMarker(e.latlng,{radius:9,color:"#086b4a",weight:3,fillColor:"#086b4a",fillOpacity:.85,interactive:false}).addTo(map);
          confirm.disabled=false;mapStatus.textContent="Point selected. Check the pin, then confirm below.";
        });
        const resize=()=>{if(current()&&map)map.invalidateSize({pan:false,debounceMoveend:true});};
        resize();
        // Registration steps and mobile keyboards can change the map's size
        // after opening. Recalculate Leaflet geometry instead of showing a
        // stretched or stale tile grid.
        if(typeof requestAnimationFrame==="function")requestAnimationFrame(resize);
        if(typeof ResizeObserver==="function"){resizeObserver=new ResizeObserver(resize);resizeObserver.observe(mapNode);}

      }catch{if(epoch===generation&&!manual.hidden&&version===mapVersion){teardownMap();openMap.hidden=false;mapStatus.textContent="Map unavailable. Retry the map or GPS.";}}
      finally{if(epoch===generation)openMap.disabled=false;}
    }
    toggle.addEventListener("click",()=>{
      if(toggle.hidden||working||locked())return;
      if(!manual.hidden){++generation;hideManual();return;}
      ++generation;reset();manual.hidden=false;toggle.setAttribute("aria-expanded","true");
      status.textContent="Choose your exact location on the map.";void openLocationMap();
    });
    cancel.addEventListener("click",()=>{if(locked())return;++generation;hideManual();status.textContent="No location selected. Try GPS again or choose manually.";});
    openMap.addEventListener("click",()=>{if(manual.hidden||locked())return;teardownMap();void openLocationMap();});
    async function search(){
      if(manual.hidden||locked())return;
      const query=searchInput.value.trim();
      clearSearch();clearPin();
      if(query.length<2||query.length>100||!/[\p{L}]/u.test(query)||/[<>\x00-\x1f\x7f]/.test(query)){searchStatus.textContent="Enter a town, area or nearby landmark.";return;}
      const serial=searchVersion,epoch=generation,controller=new AbortController();searchController=controller;
      const current=()=>epoch===generation&&serial===searchVersion&&!manual.hidden;
      searchButton.disabled=true;searchStatus.textContent="Searching for places…";
      try{
        const body={query};
        if(searchAnchor&&ghanaPoint(searchAnchor.lat,searchAnchor.lng))body.near={lat:Number(searchAnchor.lat.toFixed(2)),lng:Number(searchAnchor.lng.toFixed(2))};
        const data=await lookup("location-search",body,controller,75000);
        if(!current())return;
        const places=Array.isArray(data?.results)?data.results.slice(0,8).filter(p=>p&&ghanaPoint(p.lat,p.lng)&&cleanLabel(p.label)):[];
        searchStatus.textContent=places.length?"Choose a place or nearby shop to zoom the map.":"No matching places. Try the area name alone, or a nearby town. Then find your exact spot on the map.";
        if(data?.limited&&places.length)searchStatus.textContent="Online map search is limited. These local landmarks can help you find your exact spot.";
        if(!places.length){
          for(const variant of shorterSearches(query)){
            const option=document.createElement("button");option.type="button";option.className="location-shorter-search";option.textContent='Search for “'+variant+'”';
            option.addEventListener("click",()=>{if(current()&&!locked()){searchInput.value=variant;void search();}});
            alternatives.append(option);
          }
        }
        for(const p of places){
          const item=document.createElement("button");item.type="button";item.className="location-search-result";item.textContent=cleanLabel(p.label);
          item.addEventListener("click",()=>{
            if(!current()||locked())return;
            clearSearch();clearPin();searchAnchor={lat:p.lat,lng:p.lng,label:cleanLabel(p.label)};
            searchInput.value=searchAnchor.label.slice(0,100);
            searchInput.blur?.();
            if(map){map.setView([p.lat,p.lng],16);map.invalidateSize({pan:false});if(tilesReady)mapStatus.textContent="Tap your exact location on the map, then confirm.";}
            else void openLocationMap();
            mapNode.scrollIntoView?.({block:"nearest",behavior:"smooth"});
          });results.append(item);
        }
      }catch(e){if(current())searchStatus.textContent=e?.message||"Search unavailable. Try again or use the map.";}
      finally{if(current()){searchButton.disabled=false;searchController=null;}}
    }
    searchButton.addEventListener("click",search);
    searchInput.addEventListener("input",()=>{clearSearch();clearPin();});
    searchInput.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();e.stopPropagation();void search();}});
    confirm.addEventListener("click",async()=>{
      if(manual.hidden||locked()||!chosenPoint||!tilesReady)return;
      await commit(chosenPoint.lat,chosenPoint.lng,"manual");
    });
    return {ready:()=>selected&&!working&&manual.hidden,busy:()=>working||!manual.hidden};
  }
  return {valid,parse,point,capture,mount,mapStart,shorterSearches,PREFERRED_ACCURACY_METRES,USABLE_ACCURACY_METRES};
});
