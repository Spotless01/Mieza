
(() => {
  "use strict";

  // Automatically select local or production backend
  const isLocal = ["localhost", "127.0.0.1", "[::1]"]
    .includes(window.location.hostname);

  const api = isLocal
    ? "http://localhost:5000/api/web-push"
    : "https://mieza.onrender.com/api/web-push";

  function initNotifications() {
    if (document.getElementById("miezaNotificationBtn")) return;

    const button = document.createElement("button");

    button.id = "miezaNotificationBtn";
    button.type = "button";
    button.textContent = "🔔 Enable Notifications";

    // Match Mieza's existing theme
    button.style.cssText = `
      position: fixed;
      bottom: 90px;
      right: 18px;
      z-index: 9999;
      background: #086b4a;
      color: #ffffff;
      border: none;
      border-radius: 30px;
      padding: 12px 18px;
      font-size: 13px;
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
      box-shadow: 0 4px 16px rgba(0,0,0,0.18);
      max-width: calc(100vw - 36px);
    `;

    document.body.appendChild(button);

    // Check browser compatibility
    if (
      !window.isSecureContext ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      button.disabled = true;
      button.textContent = "Notifications unavailable";
      console.warn("Mieza: Web Push is not supported.");
      return;
    }

    function getRegistration() {
      return Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => {
          setTimeout(() => {
            reject(new Error("Service worker is not ready."));
          }, 10000);
        })
      ]);
    }

    function convertKey(key) {
      const base64 = key
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(Math.ceil(key.length / 4) * 4, "=");

      return Uint8Array.from(
        atob(base64),
        character => character.charCodeAt(0)
      );
    }

    async function updateButton() {
      const registration = await getRegistration();

      const subscription =
        await registration.pushManager.getSubscription();

      button.textContent = subscription
        ? "🔕 Disable Notifications"
        : "🔔 Enable Notifications";
    }

    button.onclick = async () => {
      button.disabled = true;
      button.textContent = "Please wait...";

      try {
        const registration = await getRegistration();

        const existing =
          await registration.pushManager.getSubscription();

        // Disable notifications
        if (existing) {
          const response = await fetch(api + "/unsubscribe", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              endpoint: existing.endpoint,
              auth: existing.toJSON().keys.auth
            })
          });

          if (!response.ok) {
            throw new Error("Unable to remove subscription.");
          }

          await existing.unsubscribe();

          alert("Mieza notifications disabled.");
          return;
        }

        // Request customer permission
        const permission = await Notification.requestPermission();

        if (permission !== "granted") {
          throw new Error(
            "Please allow notifications in your browser settings."
          );
        }

        // Retrieve public VAPID key
        const keyResponse = await fetch(api + "/key");

        if (!keyResponse.ok) {
          throw new Error("Unable to connect to notification server.");
        }

        const { key } = await keyResponse.json();

        if (!key) {
          throw new Error("Notifications are not configured yet.");
        }

        // Create browser subscription
        const subscription =
          await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: convertKey(key)
          });

        try {
          const response = await fetch(api + "/subscribe", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify(subscription)
          });

          if (!response.ok) {
            throw new Error("Unable to save notification subscription.");
          }
        } catch (error) {
          await subscription.unsubscribe();
          throw error;
        }

        alert(
          "Notifications enabled! You can now receive updates from Mieza."
        );

      } catch (error) {
        console.error("Mieza notification error:", error);
        alert(error.message);
      } finally {
        button.disabled = false;

        try {
          await updateButton();
        } catch (error) {
          button.textContent = "🔔 Enable Notifications";
          console.error(error);
        }
      }
    };

    updateButton().catch(error => {
      console.warn("Mieza notification setup:", error.message);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initNotifications
    );
  } else {
    initNotifications();
  }
})();
