// Public catalogue projection. Legacy products written before stock was introduced
// use the same default as Shop.productSchema and checkout (available unless false).
const validGtin = value => {
  if (typeof value !== "string" || !/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value) || /^0+$/.test(value)) return false;
  const body = value.slice(0,-1);
  const sum = [...body].reverse().reduce((n,d,i)=>n+Number(d)*(i%2===0?3:1),0);
  return (10-sum%10)%10===Number(value.slice(-1));
};
const validBrand = value => typeof value === "string" && value.length <= 100 && !/[\x00-\x1f\x7f<>]/.test(value);
function identifiers(body) {
  const out = {};
  for (const key of ["brand","gtin"]) {
    if (!Object.hasOwn(body,key)) continue;
    const value=body[key];
    if(typeof value!=="string" || value.length>120) throw Error("Invalid product "+key);
    const clean=value.trim();
    if(clean && !(key==="brand"?validBrand(clean):validGtin(clean))) throw Error(key==="brand"?"Enter a valid brand (up to 100 characters).":"Enter a valid GTIN barcode (8, 12, 13 or 14 digits, including its check digit), or leave it blank.");
    out[key]=clean;
  }
  return out;
}
function publicProduct(p) {
  // No arbitrary document fields, private notes, credentials or internal data.
  const out={_id:String(p._id)};
  for(const key of ["name","description","category","subcategory","image","thumbnail"]) if(typeof p[key]==="string") out[key]=p[key];
  if(typeof p.price==="number" && Number.isFinite(p.price)) out.price=p.price;
  out.images=Array.isArray(p.images)?p.images.filter(v=>typeof v==="string"):[];
  out.inStock=p.inStock===undefined || p.inStock===true;
  out.customPriceEnabled=p.customPriceEnabled===true;
  out.nonReturnable=p.nonReturnable!==false;
  out.payOnDeliveryEnabled=p.payOnDeliveryEnabled===true;
  if(validBrand(p.brand)&&p.brand.trim()) out.brand=p.brand.trim();
  if(validGtin(p.gtin)) out.gtin=p.gtin;
  return out;
}
function publicShop(s) {
  return {_id:String(s._id),shopName:s.shopName,thumbnail:s.thumbnail||"",shopLocation:s.shopLocation||"",openingHours:s.openingHours||null,
    latitude:s.latitude,longitude:s.longitude,country:"GH",currency:"GHS",products:(s.products||[]).map(publicProduct)};
}
module.exports={validGtin,validBrand,identifiers,publicProduct,publicShop};
