// Small curated directory of public area/landmark centres; not delivery pins.
// Add further records only after verifying the public location on the ground.
// Source attribution: GeoNames (CC BY, https://www.geonames.org/about.html)
// and OpenStreetMap contributors (ODbL, https://www.openstreetmap.org/copyright).
// Coordinates are rounded and are only used to position the interactive map.
"use strict";
const PLACES=[
 {label:"Kyekyewere, near Obuasi, Adansi North, Ashanti Region, Ghana",lat:6.2424,lng:-1.66897,
  source:"https://www.geonames.org/11779770/kyekyewere.html",
  corroboration:"https://mapcarta.com/35905218"},
 {label:"Len Clay Stadium, Obuasi, Ashanti Region, Ghana",lat:6.20907,lng:-1.67785,
  source:"https://www.openstreetmap.org/way/665922963",
  corroboration:"https://mapcarta.com/W665922963"}
];
function findPublicPlaces(query,near){
 const words=query.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(w=>w.length>=2&&w!=="ghana");
 if(!words.length)return [];
 return PLACES.filter(p=>words.every(w=>p.label.toLowerCase().includes(w)))
  .sort((a,b)=>near?Math.hypot(a.lat-near.lat,a.lng-near.lng)-Math.hypot(b.lat-near.lat,b.lng-near.lng):0)
  .slice(0,5).map(({label,lat,lng})=>({label,lat,lng,kind:"landmark"}));
}
module.exports={findPublicPlaces};
