"use strict";
function number(value){
  if(typeof value==="number")return value;
  if(typeof value==="string"&&/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim()))return Number(value);
  return NaN;
}
function coordinates(latitude,longitude){
  const lat=number(latitude),lng=number(longitude);
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||(lat===0&&lng===0))return null;
  return {lat,lng};
}
module.exports={coordinates};
