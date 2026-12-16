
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
    button.className = "mieza-notification-toggle";

    function setButtonState(enabled, busy = false) {
      const label = busy
        ? "Please wait..."
        : enabled
          ? "Disable Notifications"
          : "Enable Notifications";

      button.title = label;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(enabled));

      button.classList.toggle("notifications-enabled", enabled);

      button.innerHTML = busy
        ? "..."
        : enabled
          ? "&#128276;"
          : "&#128277;";
    }

    setButtonState(false);

    const cart = document.querySelector(".main-header .cart-btn");

    if (!cart) return;

    const actions = document.createElement("div");
    actions.className = "mieza-header-actions";

    cart.parentNode.insertBefore(actions, cart);
    actions.appendChild(button);
    actions.appendChild(cart);

    // Check browser compatibility
    if (
      !window.isSecureContext ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      button.disabled = true;
      button.hidden = true;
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

      setButtonState(Boolean(subscription));
    }

    button.onclick = async () => {
      button.disabled = true;
      setButtonState(button.classList.contains("notifications-enabled"), true);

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
          setButtonState(false);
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
