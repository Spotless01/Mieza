// Read-only catalogue audit. Explicit --live uses only public GET /api/shops and
// /api/services; no Merchant Center account, provider write, DB or credentials.
import {normalizeCatalogue,getJSON} from "./build.mjs";
import SEO from "../js/seo.js";
import {pathToFileURL} from "node:url";
export function auditMerchantReadiness(rawShops){
 const {shops}=normalizeCatalogue(rawShops,[]);
 const report={products:0,fixedPriceMarkup:0,flexiblePrice:0,missingOrInvalidOffer:0,missingPhoto:0,missingDescription:0,missingBrand:0,missingBarcode:0};
 for(const shop of shops)for(const p of shop.products){
  report.products++;
  const m=SEO.productMeta(shop,p,SEO.productPath(shop._id,p._id)).schema;
  if(m["@type"]==="Product"&&m.offers)report.fixedPriceMarkup++;
  else if(p.customPriceEnabled)report.flexiblePrice++;
  else report.missingOrInvalidOffer++;
  if(!SEO.image(p.image)&&!(p.images||[]).some(SEO.image))report.missingPhoto++;
  if(!p.description)report.missingDescription++;
  if(!p.brand)report.missingBrand++;
  if(!p.gtin)report.missingBarcode++;
 }
 return report;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]!=="--live"){console.log("Usage: node seo/merchant-readiness.mjs --live (public GET requests only)");process.exitCode=1;}
 else try{
  const report=auditMerchantReadiness(await getJSON("/api/shops"));
  console.table(report);
  console.log("Markup readiness only, not Google approval. Brand/barcode can be legitimately absent. Delivery, return conditions, product policy and country/channel eligibility must be verified separately.");
 }catch(e){console.error("Catalogue audit could not complete:",e.message);process.exitCode=1;}
}
