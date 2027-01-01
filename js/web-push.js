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
    let retryTimer = null;
    let repairNeeded = false;
    let lastSyncedEndpoint = null;
    let lastSync = 0;

    function wantsNotifications() {
      return read(PREF) === "enabled";
    }

    function scheduleRepair() {
      clearTimeout(retryTimer);
      if (wantsNotifications() &&
          Notification.permission === "granted" &&
          document.visibilityState === "visible") {
        retryTimer = setTimeout(refreshStatus, 60000);
      }
    }

    async function ensureSubscription(registration, subscription) {
      if (!subscription) {
        const response = await request("/key");
        const { key } = await response.json();
        if (!key) throw new Error("Notifications are not configured.");
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertKey(key)
        });
      }
      if (subscription.endpoint !== lastSyncedEndpoint || Date.now() - lastSync > 300000 || repairNeeded) {
        await post("/subscribe", subscription.toJSON());
        lastSyncedEndpoint = subscription.endpoint;
        lastSync = Date.now();
        window.dispatchEvent(new Event("mieza-push-changed"));
      }
      return subscription;
    }

    function render() {
      const label = busy
        ? "Please wait..."
        : !verified
          ? "Check notification status"
          : wantsNotifications() && (!enabled || repairNeeded)
            ? "Notifications pending — click to turn off"
            : enabled
            ? "Disable Notifications"
            : "Enable Notifications";

      button.disabled = busy;
      button.title = label;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-busy", String(busy));

      button.setAttribute(
        "aria-pressed",
        String(wantsNotifications() && Notification.permission === "granted")
      );

      button.classList.toggle(
        "notifications-enabled",
        wantsNotifications() && Notification.permission === "granted"
      );

      button.innerHTML = wantsNotifications() && Notification.permission === "granted" ? "&#128276;" : busy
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
        wantsNotifications() ||
        !verified ||
        Notification.permission === "denied" ||
        document.visibilityState !== "visible" ||
        document.getElementById("miezaNotificationInvite")
      ) return;

      if (typeof HTMLDialogElement === "undefined") return;

      if (Number(read(REMINDER)) > Date.now()) { scheduleReminder(); return; }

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
          discounts, giveaways support replies and important updates from Mieza.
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
        wantsNotifications() ||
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

      let subscription = await registration.pushManager.getSubscription();
      const preference = read(PREF);

      // Explicit opt-out always wins over a surviving browser subscription.
      if (preference === "disabled") {
        enabled = false;
        verified = true;
        if (subscription) {
          const details = subscription.toJSON();
          await subscription.unsubscribe();
          await post("/unsubscribe", {
            endpoint: details.endpoint, auth: details.keys.auth
          }).catch(() => {});
        }
        return { registration, subscription: null };
      }

      if (Notification.permission === "granted" &&
          (preference === "enabled" || subscription)) {
        save(PREF, "enabled");
        closeInvitation();
        enabled = Boolean(subscription);
        verified = true;
        try {
          subscription = await ensureSubscription(registration, subscription);
          enabled = true;
          repairNeeded = false;
        } catch (error) {
          repairNeeded = true;
          console.warn("Mieza notification repair pending:", error.name);
          scheduleRepair();
        }
      } else {
        enabled = false;
        verified = true;
        repairNeeded = false;
      }
      return { registration, subscription };
    }

    async function refreshStatus() {
      if (busy) return;
      clearTimeout(retryTimer);
      busy = true;
      render();
      try {
        await inspectSubscription();
      } catch (error) {
        verified = false;
        console.warn("Mieza notification status:", error);
        scheduleRepair();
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

          save(PREF, "enabled");
          const registration = await getRegistration();

          // Persist consent before network work; a temporary failure must
          // not erase the user's choice or destroy a valid subscription.
          save(PREF, "enabled");
          closeInvitation();
          await ensureSubscription(
            registration, await registration.pushManager.getSubscription()
          );
          repairNeeded = false;
          save(REMINDER, 0);

          enabled = true;
          verified = true;

          closeInvitation();

          alert(
            "Notifications enabled! You will now receive " +
            "important offers, support replies and updates from Mieza."
          );

        } else {
          save(PREF, "disabled");
          window.dispatchEvent(new Event("mieza-push-changed"));
          postpone(3);
          clearTimeout(retryTimer);
          repairNeeded = false;
          lastSyncedEndpoint = null;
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
        if (wantsNotifications() && (!enabled || repairNeeded || !verified)) scheduleRepair();
      }
    }

    button.onclick = () => {
      if (busy) return;

      if (!verified && !wantsNotifications()) {
        refreshStatus();
        return;
      }

      changeNotifications(Notification.permission !== "granted" ? true : !(enabled || wantsNotifications()));
    };

    setInterval(() => { if(document.visibilityState === "visible" && wantsNotifications()) refreshStatus(); }, 60000);
    window.addEventListener("pageshow", refreshStatus);
    window.addEventListener("online", refreshStatus);
    window.addEventListener("storage", event => {
      if (event.key === PREF) refreshStatus();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        refreshStatus();
      } else {
        clearTimeout(reminderTimer);
        clearTimeout(retryTimer);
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
