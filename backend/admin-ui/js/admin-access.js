// Remove pre-upgrade persistent administrator credentials; sign in again.
localStorage.removeItem("adminToken");localStorage.removeItem("adminUser");
const ADMIN_API_URL =
  "https://mieza.onrender.com/api";

async function verifyAdminAccess(
  allowedRoles = [
    "owner",
    "cofounder",
    "staff"
  ]
) {

  const token =
    sessionStorage.getItem(
      "adminToken"
    );

  if (!token) {

    clearAdminSession();

    window.location.href =
      "admin-login.html";

    return null;
  }

  try {

    const res =
      await fetch(
        `${ADMIN_API_URL}/admin-auth/me`,
        {
          headers: {
            Authorization:
              `Bearer ${token}`
          }
        }
      );

    const data =
      await res.json();

    if (
      !res.ok ||
      !data.admin
    ) {

      clearAdminSession();

      window.location.href =
        "admin-login.html";

      return null;
    }

    const admin =
      data.admin;

    sessionStorage.setItem(
      "adminUser",
      JSON.stringify(admin)
    );

    const isPasswordChangePage =
  window.location.pathname
    .endsWith(
      "change-admin-password.html"
    );

if (
  admin.mustChangePassword === true &&
  !isPasswordChangePage
) {

  window.location.replace(
    "change-admin-password.html"
  );

  return null;
}

    const currentPage = window.location.pathname.split("/").pop().toLowerCase();
    if(admin.mfaRequired && !admin.mfaEnabled && currentPage!=="admin-security.html" && currentPage!=="change-admin-password.html"){
      window.location.replace("admin-security.html");return null;
    }
    if(admin.role==="support"&&!["admin-support.html","admin-security.html","change-admin-password.html"].includes(currentPage)){
      window.location.replace("admin-support.html");return null;
    }
    const ownerOnlyPages = new Set([
      "admin-settings.html",
      "admin-users.html",
      "admin-settlements.html",
      "admin-analytics.html",
      "admin-seo.html"
    ]);

    if (ownerOnlyPages.has(currentPage) && admin.role !== "owner") {
      alert("This section is available to the founder only.");
      window.location.replace("admin-dashboard.html");
      return null;
    }

    if (
      !allowedRoles.includes(
        admin.role
      )
    ) {

      alert(
        "You do not have permission to access this page."
      );

      window.location.href =
        "admin-dashboard.html";

      return null;
    }

    return admin;

  } catch (err) {

    console.log(
      "Admin access verification failed:",
      err
    );

    alert(
      "Unable to verify your admin account. Please log in again."
    );

    clearAdminSession();

    window.location.href =
      "admin-login.html";

    return null;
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


// ===================================
// PREVENT LOGGED-OUT ADMIN PAGE RESTORE
// ===================================

window.addEventListener(
  "pageshow",
  event => {

    const token =
      sessionStorage.getItem(
        "adminToken"
      );

    const isAdminProtectedPage =
      !window.location.pathname
        .endsWith("admin-login.html");

    if (
      isAdminProtectedPage &&
      !token
    ) {
      window.location.replace(
        "admin-login.html"
      );
    }

  }
);