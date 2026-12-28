"use strict";
window.MIEZA_ADMIN_ISOLATED=true;
localStorage.removeItem("adminToken");localStorage.removeItem("adminUser");
// Only a non-secret marker is added; the browser attaches the host-only cookie.
if(!location.pathname.endsWith("admin-login.html"))sessionStorage.setItem("adminToken","cookie-session");
