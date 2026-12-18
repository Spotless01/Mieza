const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizePhone,podEligible,failed,terminal}=require("../utils/checkoutPolicy");
test("Ghanaian phone variants share one restriction identity",()=>{
 for(const phone of ["0241234567","+233241234567","233241234567","00233241234567","024 123-4567"])assert.equal(normalizePhone(phone),"+233241234567");
 for(const phone of ["123","+44241234567","",null,"02412345678"])assert.equal(normalizePhone(phone),null);
});
test("existing and non-returnable products default to advance payment",()=>{
 assert.equal(podEligible({}),false);
 assert.equal(podEligible({category:"Other",nonReturnable:true,payOnDeliveryEnabled:true}),false);
 assert.equal(podEligible({category:"Food & Beverages",nonReturnable:false,payOnDeliveryEnabled:true}),false);
 assert.equal(podEligible({category:"Electronics",nonReturnable:false,payOnDeliveryEnabled:true}),true);
 assert.equal(podEligible({category:"Electronics",nonReturnable:false,payOnDeliveryEnabled:false}),false);
});
test("failed and returned statuses are not delivered",()=>{
 assert.deepEqual(failed,["returning_to_vendor","returned_to_vendor","delivery_failed"]);
 assert.ok(terminal.includes("returned_to_vendor"));assert.ok(terminal.includes("delivery_failed"));assert.ok(!terminal.includes("returning_to_vendor"));
});
test("delivery quote signatures cannot be used as account session JWTs",()=>{
 process.env.JWT_SECRET="test-only-secret";
 const jwt=require("jsonwebtoken"),{quoteSecret}=require("../utils/checkoutPolicy");
 const token=jwt.sign({purpose:"delivery_quote",shopId:"example"},quoteSecret());
 assert.throws(()=>jwt.verify(token,process.env.JWT_SECRET));
 assert.equal(jwt.verify(token,quoteSecret()).purpose,"delivery_quote");
});
