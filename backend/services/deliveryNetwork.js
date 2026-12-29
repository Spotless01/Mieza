"use strict";
const crypto=require("node:crypto");
const SERVICES=Object.freeze(["food","parcel","intercity"]);
const MODES=Object.freeze(["manual","api_pending"]);
const PREFERENCES=Object.freeze(["cost","speed"]);
const BUILTINS=Object.freeze([
  Object.freeze({id:"dawurobo",name:"Dawurobo",mode:"dawurobo_sandbox"}),
  Object.freeze({id:"mieza-riders",name:"Mieza Riders",mode:"internal"})
]);
const MAX_ROUTES=30, MAX_PROVIDERS=200, MAX_ATTEMPTS=5;
class NetworkError extends Error{
  constructor(code,message,status=400){super(message);this.code=code;this.status=status;}
}
const invalid=()=>new NetworkError("INVALID_INPUT","Invalid or unsupported planning input.");
const conflict=()=>new NetworkError("STALE_REVISION","This record changed. Refresh and try again.",409);
const notFound=()=>new NetworkError("NOT_FOUND","Planning record not found.",404);
function exact(v,keys){
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype||
     Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))throw invalid();
  return v;
}
function nameText(v,max=60){
  if(typeof v!=="string"||v.length>max*2)throw invalid();
  const s=v.normalize("NFKC").trim().replace(/\s+/gu," ");
  if(s.length<2||s.length>max||!/^\p{L}[\p{L}\p{M}\d .&'’-]*$/u.test(s))throw invalid();
  return s;
}
const key=s=>s.toLowerCase();
const idFor=name=>"p-"+crypto.createHash("sha256").update(key(name)).digest("hex").slice(0,32);
const providerId=id=>typeof id==="string"&&/^(?:p-[a-f0-9]{32}|dawurobo|mieza-riders)$/.test(id);
const trialId=id=>typeof id==="string"&&/^trial-[a-f0-9]{32}$/.test(id);
const requestId=id=>typeof id==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
function revision(v){if(!Number.isSafeInteger(v)||v<0||v>1000000000)throw invalid();return v;}
function route(v){
  exact(v,["origin","destination","service","feePesewas","etaMin","etaMax"]);
  const origin=nameText(v.origin),destination=nameText(v.destination);
  if(!SERVICES.includes(v.service)||(v.service==="intercity")!==(key(origin)!==key(destination)))throw invalid();
  const fee=v.feePesewas, min=v.etaMin,max=v.etaMax;
  if(fee!==null&&(!Number.isSafeInteger(fee)||fee<0||fee>1000000))throw invalid();
  if(!((min===null&&max===null)||(Number.isSafeInteger(min)&&Number.isSafeInteger(max)&&min>=1&&max>=min&&max<=43200)))throw invalid();
  return {origin,destination,service:v.service,feePesewas:fee,etaMin:min,etaMax:max};
}
function routeKey(v){return [key(v.origin),key(v.destination),v.service].join(":")}
function configuration(v){
  exact(v,["mode","planningEnabled","routes"]);
  if(typeof v.planningEnabled!=="boolean"||!Array.isArray(v.routes)||v.routes.length>MAX_ROUTES)throw invalid();
  if(![...MODES,...BUILTINS.map(b=>b.mode)].includes(v.mode))throw invalid();
  const routes=v.routes.map(route);
  if(new Set(routes.map(routeKey)).size!==routes.length||v.planningEnabled&&!routes.length)throw invalid();
  return {mode:v.mode,planningEnabled:v.planningEnabled,routes};
}
function createInput(v){
  exact(v,["name","mode","planningEnabled","routes"]);
  const name=nameText(v.name,80),c=configuration({mode:v.mode,planningEnabled:v.planningEnabled,routes:v.routes});
  if(!MODES.includes(c.mode)||BUILTINS.some(b=>key(b.name)===key(name))||c.planningEnabled)throw invalid();
  return {id:idFor(name),name,...c};
}
function updateInput(id,v){
  if(!providerId(id))throw invalid();
  exact(v,["revision","mode","planningEnabled","routes"]);
  const c=configuration({mode:v.mode,planningEnabled:v.planningEnabled,routes:v.routes});
  const builtin=BUILTINS.find(b=>b.id===id);
  if(builtin?c.mode!==builtin.mode:!MODES.includes(c.mode))throw invalid();
  return {revision:revision(v.revision),...c};
}
function profile(raw){
  const builtin=BUILTINS.find(b=>b.id===String(raw._id||raw.id));
  const id=String(raw._id||raw.id);
  if(!providerId(id))throw invalid();
  const name=builtin?.name||nameText(raw.name,80);
  if(!builtin&&idFor(name)!==id)throw invalid();
  const c=configuration({mode:raw.mode,planningEnabled:raw.planningEnabled,routes:(raw.routes||[]).map(r=>({origin:r.origin,destination:r.destination,service:r.service,feePesewas:r.feePesewas??null,etaMin:r.etaMin??null,etaMax:r.etaMax??null}))});
  if(builtin?c.mode!==builtin.mode:!MODES.includes(c.mode))throw invalid();
  return {id,name,builtin:!!builtin,revision:revision(raw.revision),...c,updatedAt:raw.updatedAt||null,liveDispatch:false};
}
function profiles(rows){
  const result=rows.map(profile);
  for(const b of BUILTINS)if(!result.some(p=>p.id===b.id))result.push({...b,builtin:true,revision:0,planningEnabled:false,routes:[],updatedAt:null,liveDispatch:false});
  return result.sort((a,b)=>Number(b.builtin)-Number(a.builtin)||a.name.localeCompare(b.name));
}
function query(v){
  exact(v,["origin","destination","service","preference"]);
  const r=route({origin:v.origin,destination:v.destination,service:v.service,feePesewas:null,etaMin:null,etaMax:null});
  if(!PREFERENCES.includes(v.preference))throw invalid();
  return {origin:r.origin,destination:r.destination,service:r.service,preference:v.preference};
}
function candidateSummary(p,r){
  return {partnerId:p.id,name:p.name,mode:p.mode,profileRevision:p.revision,feePesewas:r.feePesewas,etaMin:r.etaMin,etaMax:r.etaMax};
}
function compare(a,b,pref){
  return (pref==="cost"?a.feePesewas-b.feePesewas||a.etaMax-b.etaMax:a.etaMax-b.etaMax||a.feePesewas-b.feePesewas)||a.partnerId.localeCompare(b.partnerId);
}
function rank(list,q,excluded=[]){
  const candidates=[],incomplete=[];
  for(const p of list){
    if(!p.planningEnabled||excluded.includes(p.id))continue;
    const r=p.routes.find(r=>routeKey(r)===routeKey(q));
    if(!r)continue;
    const c=candidateSummary(p,r);
    if(c.feePesewas===null||c.etaMin===null||c.etaMax===null)incomplete.push(c);
    else candidates.push(c);
  }
  candidates.sort((a,b)=>compare(a,b,q.preference));
  return {candidates,incomplete,recommended:candidates[0]?.partnerId||null,liveDispatch:false,source:"operator_planning_estimates"};
}
function choose(result,selection){
  if(selection!=="recommended"&&!providerId(selection))throw invalid();
  const id=selection==="recommended"?result.recommended:selection;
  const c=result.candidates.find(c=>c.partnerId===id);
  if(!c)throw new NetworkError("NO_ELIGIBLE_PARTNER","No enabled partner with complete estimates matches this route.",409);
  return c;
}
function trialCreate(v){
  exact(v,["requestId","route","selection"]);
  if(!requestId(v.requestId)||(v.selection!=="recommended"&&!providerId(v.selection)))throw invalid();
  const q=query(v.route);
  const fingerprint=crypto.createHash("sha256").update(JSON.stringify({route:q,selection:v.selection})).digest("hex");
  return {id:"trial-"+v.requestId.replace(/-/g,""),route:q,selection:v.selection,fingerprint};
}
function trialAction(v){
  exact(v,["revision","action","selection"]);
  if(!["success","failed","cancel","fallback"].includes(v.action))throw invalid();
  if(v.action==="fallback"?(v.selection!=="recommended"&&!providerId(v.selection)):v.selection!==null)throw invalid();
  return {revision:revision(v.revision),action:v.action,selection:v.selection};
}
function trialSummary(d){
  return {id:String(d._id||d.id),revision:d.revision,route:{origin:d.route.origin,destination:d.route.destination,service:d.route.service,preference:d.route.preference},
    state:d.state,attempts:d.attempts.map(a=>({partnerId:a.partnerId,name:a.name,mode:a.mode,profileRevision:a.profileRevision,feePesewas:a.feePesewas,etaMin:a.etaMin,etaMax:a.etaMax,outcome:a.outcome,startedAt:a.startedAt,endedAt:a.endedAt||null})),
    createdAt:d.createdAt||null,updatedAt:d.updatedAt||null,liveDispatch:false,simulationOnly:true};
}
function nextAttempt(c,now){return {...c,outcome:"pending",startedAt:now,endedAt:null};}
function transition(d,a,list,now){
  if(d.revision!==a.revision)throw conflict();
  const attempts=d.attempts.map(x=>({...x})),last=attempts.at(-1);
  if(a.action==="fallback"){
    if(d.state!=="failed"||last?.outcome!=="failed"||attempts.length>=MAX_ATTEMPTS)throw new NetworkError("FALLBACK_NOT_ALLOWED","Fallback requires a failed trial and an unused eligible partner.",409);
    const chosen=choose(rank(list,d.route,attempts.map(a=>a.partnerId)),a.selection);
    attempts.push(nextAttempt(chosen,now));return {state:"pending",attempts};
  }
  if(d.state!=="pending"||last?.outcome!=="pending")throw new NetworkError("TRIAL_TERMINAL","Record an outcome only for a pending simulation.",409);
  last.outcome=a.action==="cancel"?"cancelled":a.action;
  last.endedAt=now;
  return {state:last.outcome,attempts};
}
function metrics(trials){
  const by=new Map();
  for(const t of trials)for(const a of t.attempts){
    const row=by.get(a.partnerId)||{partnerId:a.partnerId,name:a.name,attempts:0,success:0,failed:0,cancelled:0,pending:0};
    if(!["success","failed","cancelled","pending"].includes(a.outcome))continue;
    row.attempts++;row[a.outcome]++;by.set(a.partnerId,row);
  }
  return [...by.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
module.exports={NetworkError,invalid,conflict,notFound,BUILTINS,SERVICES,MODES,PREFERENCES,MAX_ROUTES,MAX_PROVIDERS,MAX_ATTEMPTS,providerId,trialId,createInput,updateInput,profiles,profile,query,rank,choose,trialCreate,trialAction,trialSummary,nextAttempt,transition,metrics};
