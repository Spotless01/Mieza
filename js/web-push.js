(() => {
  "use strict";

  const isLocal = ["localhost", "127.0.0.1", "[::1]"]
    .includes(window.location.hostname);

  const api = isLocal
    ? "http://localhost:5000/api/web-push"
    : "https://mieza.onrender.com/api/web-push";

  const DAY = 24 * 60 * 60 * 1000;
  const PREF = "mieza_notification_preference";
  const REMINDER = "mieza_notification_reminder";

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {}
  }

  function postpone(days) {
    save(REMINDER, Date.now() + days * DAY);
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

  function initNotifications() {
    if (document.getElementById("miezaNotificationBtn")) return;

    if (
      !window.isSecureContext ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) return;

    const cart = document.querySelector(".main-header .cart-btn");
    if (!cart) return;

    const button = document.createElement("button");

    button.id = "miezaNotificationBtn";
    button.type = "button";
    button.className = "mieza-notification-toggle";

    const actions = document.createElement("div");
    actions.className = "mieza-header-actions";

    cart.parentNode.insertBefore(actions, cart);
    actions.appendChild(button);
    actions.appendChild(cart);

    let busy = false;
    let enabled = false;
    let verified = false;
    let reminderTimer = null;
    let registrationPromise = null;

    function render() {
      const label = busy
        ? "Please wait..."
        : !verified
          ? "Check notification status"
          : enabled
            ? "Disable Notifications"
            : "Enable Notifications";

      button.disabled = busy;
      button.title = label;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-busy", String(busy));

      button.setAttribute(
        "aria-pressed",
        verified ? String(enabled) : "false"
      );

      button.classList.toggle(
        "notifications-enabled",
        verified && enabled
      );

      button.innerHTML = busy
        ? "..."
        : !verified
          ? "?"
          : enabled
            ? "&#128276;"
            : "&#128277;";
    }

    async function getRegistration() {
      if (!registrationPromise) {
        registrationPromise = (async () => {
          await navigator.serviceWorker.register(
            "/service-worker.js",
            { updateViaCache: "none" }
          );

          return navigator.serviceWorker.ready;
        })().catch(error => {
          registrationPromise = null;
          throw error;
        });
      }

      let timer;

      try {
        return await Promise.race([
          registrationPromise,
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              reject(new Error("Notification service is not ready."));
            }, 20000);
          })
        ]);
      } finally {
        clearTimeout(timer);
      }
    }

    async function request(path, options = {}) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);

      try {
        const response = await fetch(api + path, {
          ...options,
          signal: controller.signal
        });

        if (!response.ok) {
          throw new Error("Unable to complete notification request.");
        }

        return response;
      } finally {
        clearTimeout(timer);
      }
    }

    async function post(path, data) {
      return request(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(data)
      });
    }

    function closeInvitation() {
      const dialog = document.getElementById("miezaNotificationInvite");

      if (dialog) {
        dialog.close();
        dialog.remove();
      }
    }

    function showInvitation() {
      if (
        busy ||
        enabled ||
        !verified ||
        Notification.permission === "denied" ||
        document.visibilityState !== "visible" ||
        document.getElementById("miezaNotificationInvite")
      ) return;

      if (typeof HTMLDialogElement === "undefined") return;

      const dialog = document.createElement("dialog");

      dialog.id = "miezaNotificationInvite";

      dialog.style.cssText = `
        width: min(360px, calc(100% - 32px));
        box-sizing: border-box;
        border: 1px solid #dce8e1;
        border-radius: 20px;
        padding: 26px;
        background: #ffffff;
        color: #152b24;
        text-align: center;
        box-shadow: 0 16px 60px rgba(0,0,0,.2);
      `;

      dialog.setAttribute(
        "aria-labelledby",
        "miezaNotificationInviteTitle"
      );

      dialog.innerHTML = `
        <div style="font-size:44px;margin-bottom:12px">
          &#128276;
        </div>

        <h2 id="miezaNotificationInviteTitle"
            style="font-size:22px;margin:0 0 12px">
          Don't miss out on Mieza!
        </h2>

        <p style="font-size:14px;line-height:1.6;color:#53665f">
          Turn on notifications to receive exciting offers,
          discounts, giveaways and important updates from Mieza.
        </p>

        <button id="miezaInviteEnable"
          type="button"
          style="width:100%;padding:14px;border:0;
          border-radius:12px;background:#086b4a;
          color:white;font-weight:600;cursor:pointer">
          Turn On Notifications
        </button>

        <button id="miezaInviteLater"
          type="button"
          style="width:100%;padding:12px;margin-top:8px;
          border:0;background:transparent;color:#53665f;
          cursor:pointer">
          Not Now
        </button>

        <small style="display:block;color:#53665f;margin-top:10px">
          You can turn off notifications anytime.
        </small>
      `;

      document.body.appendChild(dialog);

      dialog.querySelector("#miezaInviteEnable").onclick = () => {
        closeInvitation();
        changeNotifications(true);
      };

      dialog.querySelector("#miezaInviteLater").onclick = () => {
        postpone(1);
        closeInvitation();
        scheduleReminder();
      };

      dialog.addEventListener("cancel", event => {
        event.preventDefault();
        postpone(1);
        closeInvitation();
        scheduleReminder();
      });

      dialog.showModal();
    }

    function scheduleReminder() {
      clearTimeout(reminderTimer);

      if (
        busy ||
        !verified ||
        enabled ||
        Notification.permission === "denied" ||
        document.visibilityState !== "visible"
      ) return;

      const due = Number(read(REMINDER)) || 0;

      const delay = Math.max(
        5000,
        due - Date.now()
      );

      reminderTimer = setTimeout(
        showInvitation,
        Math.min(delay, 2147483647)
      );
    }

    async function inspectSubscription() {
      const registration = await getRegistration();

      const subscription =
        await registration.pushManager.getSubscription();

      enabled =
        Notification.permission === "granted" &&
        Boolean(subscription);

      verified = true;

      if (enabled) {
        save(PREF, "enabled");
        closeInvitation();
      }

      return { registration, subscription };
    }

    async function refreshStatus() {
      if (busy) return;

      busy = true;
      render();

      try {
        await inspectSubscription();
      } catch (error) {
        verified = false;
        console.warn("Mieza notification status:", error);
      } finally {
        busy = false;
        render();
        scheduleReminder();
      }
    }

    async function changeNotifications(turnOn) {
      if (busy) return;

      busy = true;
      clearTimeout(reminderTimer);
      render();

      try {
        if (turnOn) {
          if (Notification.permission === "denied") {
            throw new Error(
              "Notifications are blocked. Please allow them " +
              "in your browser or device settings."
            );
          }

          const permission =
            Notification.permission === "granted"
              ? "granted"
              : await Notification.requestPermission();

          if (permission !== "granted") {
            postpone(1);
            throw new Error("Notification permission was not granted.");
          }

          const registration = await getRegistration();

          let subscription =
            await registration.pushManager.getSubscription();

          let newlyCreated = false;

          if (!subscription) {
            const response = await request("/key");
            const { key } = await response.json();

            if (!key) {
              throw new Error("Notifications are not configured.");
            }

            subscription =
              await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: convertKey(key)
              });

            newlyCreated = true;
          }

          try {
            await post("/subscribe", subscription.toJSON());
          } catch (error) {
            if (newlyCreated) {
              await subscription.unsubscribe().catch(() => {});
            }
            throw error;
          }

          save(PREF, "enabled");
          save(REMINDER, 0);

          enabled = true;
          verified = true;

          closeInvitation();

          alert(
            "Notifications enabled! You will now receive " +
            "important offers and updates from Mieza."
          );

        } else {
          const registration = await getRegistration();

          const subscription =
            await registration.pushManager.getSubscription();

          if (subscription) {
            const details = subscription.toJSON();

            const removed = await subscription.unsubscribe();

            if (
              !removed &&
              await registration.pushManager.getSubscription()
            ) {
              throw new Error("Unable to disable notifications.");
            }

            try {
              await post("/unsubscribe", {
                endpoint: details.endpoint,
                auth: details.keys.auth
              });
            } catch (error) {
              console.warn(
                "Browser unsubscribed; server cleanup pending:",
                error
              );
            }
          }

          save(PREF, "disabled");
          postpone(3);

          enabled = false;
          verified = true;

          closeInvitation();

          alert(
            "Mieza notifications disabled. You can turn them " +
            "on again anytime."
          );
        }

      } catch (error) {
        console.error("Mieza notification error:", error);
        postpone(1);
        alert(
          error.name === "AbortError"
            ? "Mieza is taking longer than expected. Please try again shortly."
            : error instanceof TypeError
              ? "Unable to connect to Mieza. Please check your internet connection and try again."
              : error.message || "Something went wrong. Please try again."
        );

      } finally {
        try {
          await inspectSubscription();
        } catch (error) {
          verified = false;
          console.warn(error);
        }

        busy = false;
        render();
        scheduleReminder();
      }
    }

    button.onclick = () => {
      if (busy) return;

      if (!verified) {
        refreshStatus();
        return;
      }

      changeNotifications(!enabled);
    };

    window.addEventListener("pageshow", refreshStatus);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        refreshStatus();
      } else {
        clearTimeout(reminderTimer);
      }
    });

    render();
    refreshStatus();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initNotifications);
  } else {
    initNotifications();
  }
})();
