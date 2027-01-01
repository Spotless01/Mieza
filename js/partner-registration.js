(() => {
 const steps=[...document.querySelectorAll('.registration-step')]; if(steps.length!==4)return;
 const $=id=>document.getElementById(id), shop=document.body.classList.contains('shop-registration');
 const prev=$('registrationPrevious'), next=$('registrationNext'), error=$('registrationError'), pay=$('payAndRegisterBtn'); let current=0;
 const show=(i,focus=true)=>{current=i;steps.forEach((s,j)=>s.hidden=j!==i);prev.hidden=i===0;next.hidden=i===3;$('registrationProgress').value=i+1;$('registrationStepStatus').textContent=`Step ${i+1} of 4 — ${steps[i].querySelector('h2').textContent}`;error.hidden=true;if(focus){steps[i].querySelector('h2').focus();window.scrollTo({top:0,behavior:'smooth'});}};
 const fail=(id,msg)=>({id,msg});
 const required=(ids)=>{for(const id of ids){const el=$(id);if(!el.value.trim()||!el.checkValidity())return fail(id,`Please enter valid ${document.querySelector(`label[for="${id}"]`)?.textContent.trim().toLowerCase()||id}.`);}return null;};
 const photos=(id,max)=>{const files=[...($(id)?.files||[])];return files.length>max||files.some(f=>f.size>5*1024*1024)?fail(id,`Choose up to ${max} photo(s), no more than 5MB each.`):null;};
 function validate(i){
  if(i===0)return required(shop?['shopName','ownerName','email','phone','password']:['fullName','phone','email','password']);
  if(i===1){if(shop){if(!$('shop-register-form').miezaLocationReady?.()||!$('latitude').value||!$('longitude').value||!$('shopLocation').value||$('shopLocation').value==='Fetching shop address...')return fail('getShopLocation','Confirm your shop location before continuing.');return null;}return required(['nationalIdNumber'])||photos('profilePhoto',1)||(!$('getRideDriverLocation').miezaLocationReady?.()||!$('latitude').value||!$('longitude').value||!$('currentLocation').value?fail('getRideDriverLocation','Confirm your current location before continuing.'):null);}
  if(i===2){if(shop)return required(['openingTime','closingTime'])||(!document.querySelector('[name=openingDay]:checked')?fail(null,'Select at least one operating day.'):null);return $('vehicleType').value==='bicycle'?null:required(['vehicleBrand','vehicleModel','vehicleColor','plateNumber','driverLicenseNumber'])||photos('vehiclePhotos',5);}
  return required($('payoutMethod').value==='momo'?['momoNumber','momoName','momoNetwork']:['bankName','accountName','accountNumber'])||(!$('agreeTerms').checked?fail('agreeTerms','Please read and accept the Terms & Conditions.'):null);
 }
 function report(i,result){show(i,false);error.textContent=result.msg;error.hidden=false;const el=result.id?$(result.id):null;if(el&&!el.disabled)el.focus();else steps[i].querySelector('h2').focus();error.scrollIntoView({block:'nearest'});}
 next.addEventListener('click',()=>{const result=validate(current);if(result)report(current,result);else show(current+1);});prev.addEventListener('click',()=>{if(!pay.disabled)show(current-1);});
 pay.addEventListener('click',e=>{for(let i=0;i<4;i++){const result=validate(i);if(result){e.preventDefault();e.stopImmediatePropagation();report(i,result);return;}}},true);
 const form=document.querySelector('#shop-register-form');if(form)form.noValidate=true;
 form?.addEventListener('submit',e=>{e.preventDefault();if(current<3)next.click();else pay.click();});
 document.querySelector('.password-toggle').addEventListener('click',e=>{const input=$('password'),visible=input.type==='password';input.type=visible?'text':'password';e.currentTarget.textContent=visible?'Hide password':'Show password';e.currentTarget.setAttribute('aria-pressed',String(visible));});
 for(const id of ['shopThumbnailFile','profilePhoto','vehiclePhotos']){const el=$(id);if(!el)continue;const preview=document.createElement('div');preview.className='registration-preview';el.after(preview);let urls=[];el.addEventListener('change',()=>{urls.forEach(URL.revokeObjectURL);urls=[];preview.replaceChildren();for(const file of [...el.files].slice(0,5)){if(!file.type.startsWith('image/'))continue;const img=document.createElement('img');img.alt='Selected photo preview';img.src=URL.createObjectURL(file);urls.push(img.src);preview.append(img);}});}
 const modal=$('termsModal');document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.classList.contains('show')){$('closeTerms').click();$('viewTerms').focus();}});
 document.querySelector('.registration-progress').hidden=false;document.querySelector('.registration-nav').hidden=false;show(0,false);
})();
