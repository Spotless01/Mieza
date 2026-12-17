/* Mieza Admin Settings progressive accordion layout.
   Keeps every existing input ID and saveSettings() integration intact. */
(function () {
  function enhanceSettingsSections() {
    const sections = document.querySelectorAll(".settings-card > .settings-section");
    sections.forEach((section, index) => {
      if (section.dataset.miezaAccordion === "ready") return;
      const heading = section.querySelector(":scope > .section-title");
      if (!heading) return;

      const details = document.createElement("details");
      details.className = "mieza-settings-accordion";
      details.open = index === 0;
      const summary = document.createElement("summary");
      summary.className = "mieza-settings-summary";

      const title = document.createElement("span");
      title.textContent = heading.textContent.trim();
      const icon = document.createElement("span");
      icon.className = "mieza-settings-chevron";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "⌄";
      summary.append(title, icon);

      const content = document.createElement("div");
      content.className = "mieza-settings-content";
      Array.from(section.children).forEach(child => {
        if (child !== heading) content.appendChild(child);
      });
      details.append(summary, content);
      section.replaceWith(details);
      section.dataset.miezaAccordion = "ready";
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", enhanceSettingsSections);
  } else {
    enhanceSettingsSections();
  }
})();