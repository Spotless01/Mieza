const API_URL =
  "https://mieza.onrender.com/api";

const token =
  sessionStorage.getItem(
    "adminToken"
  );

const adminUser =
  JSON.parse(
    sessionStorage.getItem(
      "adminUser"
    ) || "null"
  );

if (
  !token ||
  !adminUser
) {
  clearAdminSession();

  window.location.replace(
    "admin-login.html"
  );
}



const form =
  document.getElementById(
    "changeAdminPasswordForm"
  );

const button =
  document.getElementById(
    "changePasswordBtn"
  );

form.addEventListener(
  "submit",
  changeAdminPassword
);

async function changeAdminPassword(
  event
) {

  event.preventDefault();

  const currentPassword =
    document.getElementById(
      "currentPassword"
    ).value;

  const newPassword =
    document.getElementById(
      "newPassword"
    ).value;

  const confirmPassword =
    document.getElementById(
      "confirmPassword"
    ).value;

  if (
    !currentPassword ||
    !newPassword ||
    !confirmPassword
  ) {
    alert(
      "Please complete all password fields."
    );

    return;
  }

  if (
    newPassword !==
    confirmPassword
  ) {
    alert(
      "The new passwords do not match."
    );

    return;
  }

  if (
    newPassword.length < 12
  ) {
    alert(
      "Your new password must contain at least 12 characters."
    );

    return;
  }

  button.disabled = true;

  button.textContent =
    "Changing Password...";

  try {

    const res =
      await fetch(
        `${API_URL}/admin-auth/change-password`,
        {
          method: "PUT",

          headers: {
            "Content-Type":
              "application/json",

            Authorization:
              `Bearer ${token}`
          },

          body: JSON.stringify({
            currentPassword,
            newPassword,
            confirmPassword
          })
        }
      );

    const data =
      await res.json();

    if (!res.ok) {

      alert(
        data.message ||
        "Unable to change password"
      );

      return;
    }

    sessionStorage.setItem(
      "adminToken",
      data.cookieSession ? "cookie-session" : data.token
    );

    sessionStorage.setItem(
      "adminUser",
      JSON.stringify(
        data.admin
      )
    );

    alert(
      "Password changed successfully."
    );

    window.location.replace(
      data.admin.mfaRequired&&!data.admin.mfaEnabled?"admin-security.html":data.admin.role==="support"?"admin-support.html":"admin-dashboard.html"
    );

  } catch (err) {

    console.log(
      "Password change error:",
      err
    );

    alert(
      "Unable to change password. Please try again."
    );

  } finally {

    button.disabled = false;

    button.textContent =
      "Change Password";

  }

}

function clearAdminSession() {

  sessionStorage.removeItem(
    "adminToken"
  );

  sessionStorage.removeItem(
    "adminUser"
  );

}

async function logoutAdmin() {
  const oldToken=sessionStorage.getItem("adminToken");
  if(oldToken){
    try{
      const res=await fetch("https://mieza.onrender.com/api/admin-auth/logout",{method:"POST",headers:{Authorization:"Bearer "+oldToken},signal:AbortSignal.timeout(8000)});
      if(!res.ok&&res.status!==401&&res.status!==403)throw Error("Sign-out failed");
    }catch{
      alert("Sign-out could not be confirmed. Reconnect and try again; your server session may still be active.");
      return;
    }
  }
  localStorage.removeItem("miezaAdminAlerts");
  sessionStorage.removeItem("adminToken");sessionStorage.removeItem("adminUser");
  window.location.replace("admin-login.html");
}