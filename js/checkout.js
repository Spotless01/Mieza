// ======================================
// MIEZA — DIRECT VENDOR PAYMENT CHECKOUT
// ======================================

const API_URL =
  "https://mieza.onrender.com/api";

window.shopDeliveryFees = {};
window.shopDeliveryQuoteTokens = {};
window.shopDeliveryQuoteExpiries = {};
window.deliveryQuoteLocationKey = null;
window.shopDeliveryCommissions = {};
window.shopRiderEarnings = {};
window.shopPaymentDetails = {};

document.addEventListener("DOMContentLoaded", () => {

  const form =
    document.getElementById("checkout-form");

  const btn =
    document.getElementById("placeOrderBtn");

  const success =
    document.getElementById("order-success");

  const section =
    document.getElementById("checkout-section");

  const locationBtn =
    document.getElementById("getCustomerLocation");

  if (!form) return;
  const timing = document.getElementById('paymentTiming');
  let podEnabled = false, verificationToken="", verifiedPhone="", restricted=false, verificationExpiry=0;
  const eligibility=new Map(), phoneInput=document.getElementById("checkoutPhone"), verificationMessage=document.getElementById("verificationMessage");
  const phoneValid=()=>!!verificationToken&&verifiedPhone===phoneInput.value.trim()&&Date.now()<verificationExpiry;
  function clearVerification(){verificationToken="";verifiedPhone="";restricted=false;verificationExpiry=0;verificationMessage.textContent="Verify this phone number before checkout.";syncPaymentTiming();}
  phoneInput.addEventListener("input",clearVerification);
  async function verifyRequest(path,body,button){
    button.disabled=true;verificationMessage.textContent="Please wait…";
    try{const r=await fetch(API_URL+"/checkout-verification/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.message);return d;}catch(e){verificationMessage.textContent=e.message||"Verification failed. Try again.";}finally{button.disabled=false;}
  }
  document.getElementById("sendCheckoutCode").onclick=async function(){clearVerification();const d=await verifyRequest("send-code",{phone:phoneInput.value},this);if(d)verificationMessage.textContent=d.message;};
  document.getElementById("verifyCheckoutCode").onclick=async function(){const phone=phoneInput.value.trim();const d=await verifyRequest("verify-code",{phone,code:document.getElementById("checkoutCode").value},this);if(!d||phone!==phoneInput.value.trim())return;verificationToken=d.token;verifiedPhone=phone;restricted=d.restricted;verificationExpiry=Date.now()+d.expiresIn*1000;verificationMessage.textContent="Phone verified."+(restricted?" Pay on Delivery is restricted. You can still pay now.":"");syncPaymentTiming();};
  form.addEventListener("input",event=>{if(!["customerTerms","podConsent","confirmOrder","marketingSmsConsent"].includes(event.target.id))document.getElementById("confirmOrder").checked=false;});

  function syncPaymentTiming() {
    const cart = getCheckoutCart();
    const productEligible=cart.length&&cart.every(item=>eligibility.get(item.shopId+":"+(item.id||item._id))===true);
    const momoEligible=cart.length&&cart.every(item=>window.shopPaymentDetails[item.shopId]?.paymentMethod==='vendor_direct_momo');
    const eligible=podEnabled&&productEligible&&momoEligible&&!restricted&&phoneValid();
    document.getElementById("podAvailability").textContent=!podEnabled?"Pay on Delivery is currently unavailable.":restricted?"Pay on Delivery is restricted for this phone. Contact Mieza support.":!phoneValid()?"Verify your phone to check Pay on Delivery availability.":!productEligible?"One or more products require advance payment.":!momoEligible?"Pay on Delivery is only available with eligible MoMo vendors.":"Pay on Delivery is available for this cart.";
    timing.options[1].disabled = !eligible;
    if (!eligible) timing.value = 'now';
    const pod = timing.value === 'delivery';
    document.getElementById("podConsentRow").hidden=!pod;
    document.getElementById("podConsent").required=pod;
    if(!pod)document.getElementById("podConsent").checked=false;
    form.querySelector('.vendor-payment-section').style.display=phoneValid()?'':'none';

    form.querySelector('.payment-confirmation-check').style.display = pod || !phoneValid() ? 'none' : ''; 
    form.querySelectorAll('.vendor-transaction-input').forEach(input => {input.required = !pod && phoneValid(); input.disabled = pod || !phoneValid();});
    form.querySelectorAll('.vendor-payment-amount').forEach(el=>{if(el.firstChild)el.firstChild.textContent = pod ? 'Pay vendor on delivery: ' : 'Pay vendor now: ';});
    btn.textContent = pod ? 'Place Order — Pay on Delivery' : 'Place order';
  }
  timing.addEventListener('change',syncPaymentTiming);
  syncPaymentTiming();
  fetch(API_URL+'/config/payment-options').then(r=>r.json()).then(d=>{podEnabled=d.payOnDelivery===true;syncPaymentTiming();}).catch(()=>{});

  // =====================================
  // CUSTOMER LOCATION
  // =====================================

  if (locationBtn) {

    locationBtn.addEventListener("click", () => {

      if (!navigator.geolocation) {
        alert("Geolocation is not supported on this device.");
        return;
      }

      locationBtn.disabled = true;
      locationBtn.textContent = "Waiting for GPS...";

      const watchId =
        navigator.geolocation.watchPosition(

          async position => {

            const accuracy =
              position.coords.accuracy;

            if (accuracy > 200) {
              locationBtn.textContent =
                `Waiting for better GPS (${Math.round(accuracy)}m)...`;
              return;
            }

            if (accuracy > 50) {
              locationBtn.textContent =
                `Improving GPS (${Math.round(accuracy)}m)...`;
              return;
            }

            navigator.geolocation.clearWatch(watchId);

            const latitude =
              position.coords.latitude;

            const longitude =
              position.coords.longitude;

            document.getElementById("latitude").value =
              latitude;

            document.getElementById("longitude").value =
              longitude;

            document.getElementById("location").value =
              "Fetching address...";

            try {

              const response =
                await fetch(
                  `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`,
                  {
                    headers: {
                      Accept: "application/json"
                    }
                  }
                );

              const data =
                await response.json();

              document.getElementById("location").value =
                data?.display_name ||
                `${latitude}, ${longitude}`;

            } catch (err) {

              console.log(
                "Reverse geocoding failed:",
                err
              );

              document.getElementById("location").value =
                `${latitude}, ${longitude}`;
            }

            document.getElementById(
              "locationStatus"
            ).textContent =
              "";

            locationBtn.disabled = false;
            locationBtn.textContent =
              "Delivery Location Captured ✓";

            btn.disabled = true;
            locationBtn.disabled = true;
            try {
              await calculateDeliveryFees(latitude, longitude);
              await loadVendorPaymentDetails();
            } catch(err) {
              window.deliveryQuoteKey = null;
              updateSummary();
              document.getElementById('locationStatus').textContent = err.message || 'Unable to calculate delivery fee. Try again.';
            } finally { btn.disabled = false; locationBtn.disabled = false; }

          },

          error => {

            console.log(error);

            locationBtn.disabled = false;

            locationBtn.textContent =
              "📍 Set delivery location";

            alert(
              "Unable to retrieve your delivery location."
            );

          },

          {
            enableHighAccuracy: true,
            timeout: 30000,
            maximumAge: 0
          }

        );

    });

  }

  // =====================================
  // CALCULATE DELIVERY FEES
  // =====================================

  async function calculateDeliveryFees(
    latitude,
    longitude
  ) {

    const cart =
      getCheckoutCart();

    const uniqueShops =
      [...new Set(
        cart.map(item => item.shopId)
      )];

    window.shopDeliveryFees = {};
    window.shopDeliveryQuoteTokens = {};
    window.shopDeliveryQuoteExpiries = {};
    window.deliveryQuoteLocationKey = null;
    window.shopDeliveryCommissions = {};
    window.shopRiderEarnings = {};

    let totalDeliveryFee = 0;
    window.deliveryQuoteKey = null;
    updateSummary();

    for (const shopId of uniqueShops) {

      const res =
        await fetch(
          `${API_URL}/delivery/calculate`,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json"
            },

            body: JSON.stringify({
              shopId,
              customerLatitude: latitude,
              customerLongitude: longitude
            })
          }
        );

      const data =
        await res.json();

      if (!res.ok) {
        throw new Error(
          data.message ||
          "Failed to calculate delivery fee"
        );
      }

      const quoteExpiry = Number(data.quoteExpiresAt);
      if (typeof data.quoteToken !== "string" || !data.quoteToken.trim() || !Number.isFinite(quoteExpiry) || quoteExpiry <= Date.now()) {
        throw new Error("Mieza could not secure your delivery quote. Please try calculating your delivery fee again.");
      }
      window.shopDeliveryQuoteTokens[shopId] = data.quoteToken;
      window.shopDeliveryQuoteExpiries[shopId] = quoteExpiry;
      window.shopDeliveryFees[shopId] =
        Number(data.deliveryFee || 0);

      window.shopDeliveryCommissions[shopId] =
        Number(data.deliveryCommission || 0);

      window.shopRiderEarnings[shopId] =
        Number(data.riderEarnings || 0);

      totalDeliveryFee +=
        Number(data.deliveryFee || 0);


    }

    window.calculatedDeliveryFee =
      totalDeliveryFee;

    window.deliveryQuoteKey = JSON.stringify(cart);
    window.deliveryQuoteLocationKey = `${Number(latitude)}:${Number(longitude)}`;
    updateSummary();
  }

  // =====================================
  // LOAD VENDOR PAYMENT DETAILS
  // =====================================

  async function loadVendorPaymentDetails() {

  const cart =
    getCheckoutCart();

  const uniqueShopIds =
    [...new Set(
      cart.map(item => item.shopId)
    )];

  const paymentContainer =
    document.getElementById(
      "vendorPaymentDetails"
    );

  if (!paymentContainer) return;

  paymentContainer.innerHTML =
    "<p>Loading vendor payment details...</p>";

  window.shopPaymentDetails = {};
  eligibility.clear();
  syncPaymentTiming();

  try {

    paymentContainer.innerHTML = "";

    for (const shopId of uniqueShopIds) {

      const res =
        await fetch(
          `${API_URL}/shops/${shopId}/payment-details`
        );

      let shop;

      try {
        shop = await res.json();
      } catch (err) {
        throw new Error(
          "The server returned an invalid response."
        );
      }

      if (!res.ok) {
        throw new Error(
          shop.message ||
          "Unable to load vendor payment details"
        );
      }

      const items =
        cart.filter(
          item => item.shopId === shopId
        );

      for (const item of items) {
        const check = await fetch(`${API_URL}/marketplace/products/${encodeURIComponent(item.id || item._id)}?shopId=${encodeURIComponent(shopId)}`, {cache:"no-store"});
        if (!check.ok) throw new Error("A product is unavailable. Please update your cart.");
        const current = await check.json();
        eligibility.set(item.shopId+":"+(item.id||item._id),current.product.payOnDeliveryEnabled===true&&current.product.nonReturnable===false&&!/food|beverage|restaurant|prepared meal|catering/i.test(current.product.category||""));
        const base = Number(current.product.price);
        const amount = Number(item.price);
        if (!Number.isFinite(amount) || amount > 1000000 || Math.abs(amount*100-Math.round(amount*100)) > 1e-6 || (item.customPrice ? !current.product.customPriceEnabled || amount < base : amount !== base)) throw new Error("Product pricing changed. Remove the item and add it again before paying.");
        if (current.product.inStock === false || !(current.shop.openingHours?.days ?? [0,1,2,3,4,5,6]).includes(new Date().getUTCDay())) throw new Error("A product or vendor is unavailable today. Please update your cart before paying.");
      }
      const shopSubtotal =
        calculateCartSubtotal(items);

      const paymentMethod =
        shop.payoutMethod === "bank"
          ? "vendor_direct_bank"
          : "vendor_direct_momo";

      const paymentReference =
        createPaymentReference(shopId);

      window.shopPaymentDetails[shopId] = {
        paymentMethod,
        paymentReference
      };

      const block =
        document.createElement("div");

      block.className =
        "vendor-payment-card";

      if (shop.payoutMethod === "bank") {

        block.innerHTML = `
          <h4>${escapeHtml(shop.shopName)}</h4>

          <div class="vendor-payment-amount">
            Pay vendor now:
            <strong>
              ₵${formatMoney(shopSubtotal)}
            </strong>
          </div>

          <p>
            <strong>Payment method:</strong>
            Bank transfer
          </p>

          <p>
            <strong>Bank:</strong>
            ${escapeHtml(shop.bankName)}
          </p>

          <p>
            <strong>Account name:</strong>
            ${escapeHtml(shop.accountName)}
          </p>

          <p>
            <strong>Account number:</strong>
            ${escapeHtml(shop.accountNumber)}
          </p>

          <p class="payment-reference">
            <strong>Use this reference:</strong>
            ${escapeHtml(paymentReference)}
          </p>

          <label for="transaction-${shopId}">
            Bank transaction ID
          </label>

          <input
            type="text"
            id="transaction-${shopId}"
            class="vendor-transaction-input"
            data-shop-id="${shopId}"
            data-payment-reference="${escapeHtml(paymentReference)}"
            placeholder="Enter bank transaction ID"
            autocomplete="off"
            required
          >
        `;

      } else {

        block.innerHTML = `
          <h4>${escapeHtml(shop.shopName)}</h4>

          <div class="vendor-payment-amount">
            Pay vendor now:
            <strong>
              ₵${formatMoney(shopSubtotal)}
            </strong>
          </div>

          <p>
            <strong>Payment method:</strong>
            Mobile Money
          </p>

          <p>
            <strong>Network:</strong>
            ${escapeHtml(shop.momoNetwork)}
          </p>

          <p>
            <strong>MoMo account name:</strong>
            ${escapeHtml(shop.momoName)}
          </p>

          <p>
            <strong>MoMo number:</strong>
            ${escapeHtml(shop.momoNumber)}
          </p>

          <p class="payment-reference">
            <strong>Use this reference:</strong>
            ${escapeHtml(paymentReference)}
          </p>
          <label for="transaction-${shopId}">Mobile Money transaction ID</label>
          <input type="text" id="transaction-${shopId}" class="vendor-transaction-input" data-shop-id="${shopId}" placeholder="Enter MoMo transaction ID" autocomplete="off" required>
        `;

      }

      paymentContainer.appendChild(block);
      syncPaymentTiming();
    }

  } catch (err) {

    console.log(
      "Vendor payment details error:",
      err
    );

    window.shopPaymentDetails = {};
    syncPaymentTiming();
    paymentContainer.innerHTML = `
      <div class="payment-load-error">
        <strong>Payment details unavailable</strong>
        <p>
          ${escapeHtml(err.message)}
        </p>
        <p>
          Please contact Mieza support or try again later.
        </p>
      </div>
    `;

  }

}

  // =====================================
  // SUBMIT ORDERS
  // =====================================

  form.addEventListener("submit", async event => {

    event.preventDefault();

    const cart =
      getCheckoutCart();

    if (!cart.length) {
      alert("Your cart is empty.");
      return;
    }

    const latitude =
      document.getElementById("latitude").value;

    const longitude =
      document.getElementById("longitude").value;

    if (!latitude || !longitude) {
      alert(
        "Please capture your exact delivery location first."
      );
      return;
    }

    const quoteShopIds = [...new Set(cart.map(item => String(item.shopId)))];
    const currentLocationKey = `${Number(latitude)}:${Number(longitude)}`;
    const quoteNeedsRefresh =
      window.deliveryQuoteKey !== JSON.stringify(cart) ||
      window.deliveryQuoteLocationKey !== currentLocationKey ||
      !cart.every(item => Number.isFinite(window.shopDeliveryFees[item.shopId])) ||
      !quoteShopIds.every(shopId =>
        typeof window.shopDeliveryQuoteTokens?.[shopId] === "string" &&
        window.shopDeliveryQuoteTokens[shopId].length > 20 &&
        Number(window.shopDeliveryQuoteExpiries?.[shopId]) > Date.now() + 30000
      );

    if (quoteNeedsRefresh) {
      const previousButtonText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Refreshing delivery fee...";
      try {
        await calculateDeliveryFees(Number(latitude), Number(longitude));
        await loadVendorPaymentDetails();
        updateSummary();
        alert("Your delivery fee has been refreshed. Please review the updated delivery fee and order total, then submit your order again.");
      } catch (quoteError) {
        alert(quoteError.message || "We could not refresh your delivery fee. Please try again.");
      } finally {
        btn.disabled = false;
        syncPaymentTiming();
      }
      return;
    }
    if(!phoneValid()){alert("Verify your phone using the SMS code first.");return;}
    if(!document.getElementById("customerTerms").checked||!document.getElementById("confirmOrder").checked){alert("Accept the customer terms and confirm your order.");return;}
    const pod = document.getElementById("paymentTiming")?.value === "delivery";
    if(pod&&(restricted||!document.getElementById("podConsent").checked||cart.some(item=>eligibility.get(item.shopId+":"+(item.id||item._id))!==true))){alert("This cart is not eligible for Pay on Delivery or you have not accepted its terms.");return;}
    if (pod && !podEnabled) {alert("Pay on delivery is unavailable.");return;}
    if (pod && cart.some(item => window.shopPaymentDetails?.[item.shopId]?.paymentMethod !== "vendor_direct_momo")) {alert("Pay on delivery requires MoMo for every vendor.");return;}
    if (
      !pod && !document.getElementById(
        "confirmVendorPayment"
      )?.checked
    ) {
      alert(
        "Please confirm that you have paid the vendor."
      );
      return;
    }

    const transactionInputs =
      document.querySelectorAll(
        ".vendor-transaction-input"
      );

    if (!cart.every(item => window.shopPaymentDetails?.[item.shopId])) { alert("Vendor payment details are not ready."); return; }

    for (const input of transactionInputs) {
      if (pod) continue;
      if (!input.value.trim()) {
        alert(
          "Please enter the transaction ID for every vendor payment."
        );
        input.focus();
        return;
      }
    }

    btn.disabled = true;
    btn.textContent =
      "Submitting order...";

    const marketingOptIn = document.getElementById("marketingSmsConsent")?.checked === true;
    const marketingPhone = phoneInput.value.trim();
    const marketingToken = verificationToken;
    let marketingResult = "";
    const submittedShops=[];
    const createdOrderIds=[];
    try {

      const formData =
        new FormData(form);

      const groupedByShop = {};

      cart.forEach(item => {

        if (!groupedByShop[item.shopId]) {
          groupedByShop[item.shopId] = [];
        }

        groupedByShop[item.shopId].push(item);
      });



      for (
        const [shopId, items]
        of Object.entries(groupedByShop)
      ) {

        const shopSubtotal =
          calculateCartSubtotal(items);

        const shopDeliveryFee =
          Number(
            window.shopDeliveryFees?.[shopId] || 0
          );

        const transactionInput =
          document.getElementById(
            `transaction-${shopId}`
          );

        const transactionId =
          transactionInput?.value.trim();

        const paymentMethod =
          window.shopPaymentDetails?.[shopId]
            ?.paymentMethod ||
          "vendor_direct_momo";

          const paymentInstructionReference =
  window.shopPaymentDetails?.[shopId]
    ?.paymentReference || "";

        const orderRes =
          await fetch(
            `${API_URL}/orders`,
            {
              method: "POST",

              headers: {
                "Content-Type":
                  "application/json"
              },

              body: JSON.stringify({

                customerName:
                  formData.get("name"),

                customerPhone:
                  formData.get("phone"),

                customerEmail:
                  formData.get("email"),

                customerAddress:
                  formData.get("location"),

                customerLatitude:
                  Number(latitude),

                customerLongitude:
                  Number(longitude),

                customerNotes:
                  formData.get("notes") || "",

                shopId,

                subtotal:
                  shopSubtotal,

                deliveryFee:
                  shopDeliveryFee,
                deliveryQuoteToken:window.shopDeliveryQuoteTokens[shopId],

                totalAmount:
                  shopSubtotal + shopDeliveryFee,

                verificationToken,termsVersion:"2026-12-18",customerTermsAccepted:true,orderConfirmed:true,podTermsAccepted:pod&&document.getElementById("podConsent").checked,
                payOnDelivery: pod,
                paymentMethod,

                paymentReference:
                  transactionId,

                  paymentInstructionReference,

                paymentStatus:
                  "awaiting_vendor_confirmation",

                deliveryPaymentMethod:
                  "cash_to_rider",

                deliveryFeeCollected:
                  false,

                status:
                  "awaiting_vendor_confirmation",

                settlementStatus:
                  "pending",

                items:
                  items.map(item => ({
                    productId:
                      item.id || item._id,

                    name:
                      item.name,

                    price:
                      Number(item.price),
                    customPrice: item.customPrice === true,

                    image:
                      item.image,

                    quantity:
                      Number(item.qty)
                  }))
              })
            }
          );

        const orderData =
          await orderRes.json();

        if (!orderRes.ok) {
          throw new Error(
            orderData.message ||
            "Failed to create order"
          );
        }

        createdOrderIds.push(orderData._id);
        window.MiezaOrderAccess?.remember(orderData._id,orderData.accessToken);
        submittedShops.push(shopId);
        // Optional marketing preference is independent of order success.
        if (marketingOptIn && submittedShops.length === 1) {
          try {
            const response = await fetch(API_URL + "/sms-preferences/preference", {
              method: "POST", headers: {"Content-Type":"application/json"},
              body: JSON.stringify({phone:marketingPhone,verificationToken:marketingToken,subscribe:true,consentVersion:"2026-12-23",source:"checkout"}),
              signal: AbortSignal.timeout(8000)
            });
            const preference = await response.json();
            if (!response.ok || preference.subscribed !== true) throw new Error("Preference not saved");
            marketingResult = "Subscribed to Mieza promotional SMS.";
          } catch {
            marketingResult = "Your order is unaffected. Your optional SMS preference could not be saved. Use SMS preferences to subscribe.";
          }
        }
      }

      localStorage.removeItem("miezaCart");
      window.deliveryQuoteKey = null;
      renderCartItems();
      updateAllCartCounts();
      document.querySelector(".checkout-container").hidden = true;

      localStorage.setItem(
        "lastOrderId",
        createdOrderIds[
          createdOrderIds.length - 1
        ]
      );

      localStorage.setItem(
        "lastOrderIds",
        JSON.stringify(createdOrderIds)
      );

      form.reset();

      section.classList.add("hidden");

      success.classList.remove("hidden");

      success.querySelector("h2").textContent =
        "Order Submitted 🎉";

      success.querySelector("p").innerHTML = `
        ${pod ? "Pay the vendor by MoMo when the rider arrives." : "Your payment details have been sent to the vendor for confirmation."}
        <br><br>
        ${pod ? "The vendor can prepare your order before payment." : "The vendor will begin processing your order after confirming receipt."}
        <br><br>
        <strong>Delivery fee:</strong>
        Pay the rider when your order arrives.
      `;

      const marketingStatus = document.getElementById("smsConsentResult");
      if (marketingStatus) {
        marketingStatus.hidden = !marketingResult;
        marketingStatus.textContent = marketingResult;
      }
      const refs=document.getElementById("successReferences");refs.replaceChildren();
      for(const id of createdOrderIds){const a=document.createElement("a");a.href="track-order.html?orderId="+encodeURIComponent(id);a.textContent="Track order "+id;a.style.display="block";refs.appendChild(a);}
      success.scrollIntoView({behavior:"smooth",block:"start"});

      updateAllCartCounts();

    } catch (err) {

      console.log(err);

      if(submittedShops.length){
        localStorage.setItem("miezaCart",JSON.stringify(cart.filter(item=>!submittedShops.includes(item.shopId))));
        localStorage.setItem("lastOrderIds",JSON.stringify(createdOrderIds));localStorage.setItem("lastOrderId",createdOrderIds.at(-1));window.deliveryQuoteKey=null;renderCartItems();updateAllCartCounts();section.classList.add("hidden");
        alert("Some orders were submitted: "+createdOrderIds.join(", ")+". Only unsubmitted items remain in your cart. "+err.message);
      }else alert(err.message||"Failed to submit your order.");

    } finally {

      btn.disabled = false;

      syncPaymentTiming();
    }

  });

});

// =====================================
// HELPERS
// =====================================

function getCheckoutCart() {
  return JSON.parse(
    localStorage.getItem("miezaCart")
  ) || [];
}

function calculateCartSubtotal(cart) {
  return cart.reduce(
    (sum, item) =>
      sum +
      Number(item.price) *
      Number(item.qty),
    0
  );
}

function formatMoney(value) {
  return Number(value || 0).toFixed(2);
}

function createPaymentReference(shopId) {
  return `MZ-${shopId.slice(-4).toUpperCase()}-${Date.now()
    .toString()
    .slice(-6)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}