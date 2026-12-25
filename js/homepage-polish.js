/* Homepage header behaviour. Search filtering stays in shops.js. */
(() => {
  "use strict";
  const header = document.getElementById("storefrontHeader");
  const menu = document.getElementById("navLinks");
  const toggle = document.getElementById("hamburger");
  const form = document.getElementById("marketplaceSearchForm");
  const search = document.getElementById("shopSearchInput");
  const suggestions = document.getElementById("searchSuggestions");
  if (!header || !menu || !toggle || !form || !search || !suggestions) return;
  const mobile = window.matchMedia("(max-width:1199px)");
  const isOpen = () => toggle.getAttribute("aria-expanded") === "true";
  function setOpen(open) {
    open = Boolean(open && mobile.matches);
    menu.classList.toggle("active", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    if (open) { suggestions.hidden = true; menu.scrollTop = 0; }
  }
  toggle.addEventListener("click", event => {
    setOpen(!isOpen());
    if (isOpen() && event.detail === 0) menu.querySelector("a")?.focus();
  });
  menu.addEventListener("click", event => {
    if (event.target.closest("a")) setOpen(false);
  });
  search.addEventListener("focus", () => setOpen(false));
  document.addEventListener("click", event => {
    if (!menu.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
    if (!form.contains(event.target)) suggestions.hidden = true;
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (isOpen()) { setOpen(false); toggle.focus(); }
    else if (!suggestions.hidden) { search.focus(); suggestions.hidden = true; }
  });
  mobile.addEventListener("change", () => setOpen(false));
  function updateHeight() {
    document.documentElement.style.setProperty("--mieza-header-height", Math.ceil(header.getBoundingClientRect().height) + "px");
  }
  updateHeight();
  if ("ResizeObserver" in window) new ResizeObserver(updateHeight).observe(header);
  window.addEventListener("resize", updateHeight);
})();
