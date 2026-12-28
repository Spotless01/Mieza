
(() => {
  "use strict";

  // Automatically select the correct backend
  const isLocal = ["localhost", "127.0.0.1", "[::1]"]
    .includes(window.location.hostname);

  const api = isLocal
    ? "http://localhost:5000/api/web-push"
    : "https://mieza.onrender.com/api/web-push";

  const token = sessionStorage.getItem("adminToken");

  if (!token) return;

  function initAdminPush() {
    if (document.getElementById("adminPushSection")) return;

    const section = document.createElement("section");

    section.id = "adminPushSection";
    section.className = "admin-card";

    section.style.cssText = `
      padding: 24px;
      margin: 20px 0;
      border-radius: 14px;
      background: #ffffff;
      border: 1px solid #dce8e1;
      box-sizing: border-box;
      overflow-wrap: anywhere;
    `;

    section.innerHTML = `
      <h2 style="color:#086b4a;margin-bottom:8px;">
        🔔 Push Notifications
      </h2>

      <p style="color:#53665f;margin-bottom:18px;">
        Send announcements, product recommendations
        and feature updates to subscribed Mieza customers.
      </p>

      <p style="
        background:#e8f6ef;
        color:#086b4a;
        padding:10px;
        border-radius:8px;
        font-size:13px;
      ">
        Environment: ${isLocal ? "Local development" : "Live production"}
      </p>

      <form style="display:grid;gap:16px;">

        <label style="display:grid;gap:6px;">
          <strong>Notification title</strong>

          <input
            name="title"
            required
            maxlength="100"
            placeholder="Enter notification title"
            style="
              width:100%;
              padding:12px;
              border:1px solid #dce8e1;
              border-radius:8px;
              box-sizing:border-box;
              font:inherit;
            "
          >
        </label>

        <label style="display:grid;gap:6px;">
          <strong>Notification message</strong>

          <textarea
            name="body"
            required
            maxlength="300"
            rows="4"
            placeholder="Enter your notification message"
            style="
              width:100%;
              padding:12px;
              border:1px solid #dce8e1;
              border-radius:8px;
              box-sizing:border-box;
              font:inherit;
              resize:vertical;
            "
          ></textarea>
        </label>

        <label style="display:grid;gap:6px;">
          <strong>Destination page or full Mieza product link</strong>

          <input
            name="path"
            value="/index.html"
            required
            style="
              width:100%;
              padding:12px;
              border:1px solid #dce8e1;
              border-radius:8px;
              box-sizing:border-box;
              font:inherit;
            "
          >

          <small style="color:#53665f;">
            The page customers will open when they tap the notification.
            Full Mieza links and published catalogue links are supported.
          </small>
        </label>

        <label>Image URL (optional)<input name="image" type="url" placeholder="https://..." style="width:100%;padding:10px;box-sizing:border-box"></label>
        <label>Or upload an image (JPG, PNG, WebP; max 10 MB)<input name="imageFile" type="file" accept="image/jpeg,image/png,image/webp"></label>
        <img id="pushPreview" alt="Notification image preview" hidden style="max-width:100%;max-height:220px;object-fit:contain">
        <button
          type="submit"
          style="
            background:#086b4a;
            color:white;
            padding:14px;
            border:none;
            border-radius:8px;
            font:inherit;
            font-weight:600;
            cursor:pointer;
          "
        >
          Send to subscribers
        </button>

        <p
          role="status"
          aria-live="polite"
          style="font-weight:500;margin:0;"
        ></p>

      </form>
    `;

    // Place inside the existing admin dashboard
    const main = document.querySelector(".admin-main")
      || document.querySelector("main")
      || document.body;

    // Broadcast Centre owns panel visibility and scrolling; no competing tab listeners.
    const hub = document.getElementById("broadcastHub");
    section.hidden = true;
    (hub || main).append(section);

    const form = section.querySelector("form");
    const button = form.querySelector("button");
    const status = form.querySelector('[role="status"]');

    const preview = section.querySelector('#pushPreview');
    let previewUrl;
    function updatePreview() {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const file = form.elements.imageFile.files[0];
      previewUrl = file ? URL.createObjectURL(file) : null;
      const url = previewUrl || form.elements.image.value.trim();
      preview.hidden = !url;
      if (url) preview.src = url; else preview.removeAttribute('src');
    }
    form.elements.imageFile.addEventListener('change', updatePreview);
    form.elements.image.addEventListener('input', updatePreview);
    form.onsubmit = async event => {
      event.preventDefault();

      const data = Object.fromEntries(new FormData(form));

      data.title = data.title.trim();
      data.body = data.body.trim();
      data.path = data.path.trim();
      const file = form.elements.imageFile.files[0];
      delete data.imageFile;
      data.image = data.image.trim();
      if (file && file.size > 10 * 1024 * 1024) { status.textContent = "Image must be under 10 MB."; return; }
      try {
        if (!data.path || data.path.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(data.path) ||
            !(data.path.startsWith('/') || /^https:\/\//i.test(data.path))) throw Error();
        const u = new URL(data.path, location.origin);
        if (u.username || u.password || ![location.origin, 'https://miezadelivery.com', 'https://www.miezadelivery.com'].includes(u.origin)) throw Error();
        // Send the relative path unchanged so the server validates its original syntax.
        // Strip only the known Mieza origin, including hash if present.
        data.path = data.path.replace(/^https:\/\/[^/?#]+/i, '') || '/';
        if (data.path.startsWith('?') || data.path.startsWith('#')) data.path = '/' + data.path;
      } catch { status.style.color = '#b91c1c'; status.textContent = 'Use a valid Mieza link.'; return; }

      if (!data.title || !data.body) {
        status.style.color = "#b91c1c";
        status.textContent = "Enter a title and message.";
        return;
      }

      // Only allow destinations within Mieza
      if (
        !data.path.startsWith("/") ||
        data.path.startsWith("//") ||
        data.path.includes("\\")
      ) {
        status.style.color = "#b91c1c";
        status.textContent =
          "Enter a valid Mieza page path, such as /index.html.";
        return;
      }

      const confirmed = confirm(
        "Send this notification to ALL subscribed visitors?\n\n" +
        "Environment: " +
        (isLocal ? "Local development" : "Live production") +
        "\n\n" +
        "Warning: A local backend may still use the production database."
      );

      if (!confirmed) return;

      button.disabled = true;
      button.textContent = "Sending...";
      button.style.opacity = "0.6";

      status.style.color = "#53665f";
      status.textContent = "Sending notifications...";

      try {
        const currentToken = sessionStorage.getItem("adminToken");

        if (!currentToken) {
          throw new Error("Please log in again.");
        }

        if (file) {
          const upload = new FormData(); upload.append('image', file);
          const r = await fetch(api + '/image', {method:'POST', headers:{Authorization:'Bearer '+currentToken}, body:upload});
          const result = await r.json().catch(() => ({}));
          if (!r.ok || !result.image) throw Error(result.message || 'Image upload failed (HTTP '+r.status+').');
          data.image = result.image;
        }
        const response = await fetch(api + "/send", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + currentToken,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(data)
        });

        const result = await response.json().catch(() => ({}));

        if (response.status === 401) {
          throw new Error(
            "Your admin session has expired. Please log in again."
          );
        }

        if (response.status === 403) {
          throw new Error(
            "You do not have permission to send notifications."
          );
        }

        if (!response.ok) {
          const counts = Number.isInteger(result.sent) ? ` Accepted: ${result.sent}; failed: ${result.failed ?? 0}.` : "";
          throw new Error((result.message || `Push request failed (HTTP ${response.status}). Check the deployed backend and logs.`) + counts);
        }

        if (!Number.isInteger(result.sent) || !Number.isInteger(result.failed)) {
          throw new Error("Unexpected push response. Check provider logs before retrying.");
        }
        status.style.color = result.failed ? "#b91c1c" : "#086b4a";
        if (!result.sent && !result.failed) {
          status.textContent = "No eligible push subscribers were found. No notifications were sent.";
        } else {
          const f = result.failures || {};
          status.textContent = `Accepted by push services: ${result.sent} | Failed: ${result.failed}` +
            (result.failed ? ` (Expired: ${f.expired ?? "?"}; provider rejected: ${f.providerRejected ?? "?"}; unconfirmed: ${f.unconfirmed ?? "?"}). Check provider logs before retrying.` : ". Acceptance does not confirm delivery to a device.");
        }

      } catch (error) {
        status.style.color = "#b91c1c";
        status.textContent = error instanceof TypeError ? "Network request failed. The send may have reached the server; check provider logs before retrying." : error.message;

        console.error("Mieza admin push error:", error);

      } finally {
        button.disabled = false;
        button.textContent = "Send to subscribers";
        button.style.opacity = "1";
      }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAdminPush);
  } else {
    initAdminPush();
  }
})();
