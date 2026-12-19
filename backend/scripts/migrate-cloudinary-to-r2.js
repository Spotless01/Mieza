/*
 * Run from backend. Never commit or share the backup directory.
 * Commands: backup, copy, apply, audit, smoke
 * No deletion from Cloudinary is performed by this tool.
 */
require("dotenv").config();
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { MongoClient, BSON } = require("mongodb");
const r2 = require("../config/r2");

const args = process.argv.slice(2);
const command = args[0];
const option = name => args.find(a => a.startsWith(name + "="))?.slice(name.length + 1);
const root = path.resolve(option("--dir") || path.join("..", "..", "mieza-cloudinary-backup"));
const includeProfiles = args.includes("--include-profile-photos");
const sha = data => createHash("sha256").update(data).digest("hex");
const manifestPath = path.join(root, "manifest.json");
const maxBytes = 100 * 1024 * 1024;
const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
const contentExtensions = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "image/gif": "gif", "image/avif": "avif", "video/mp4": "mp4",
  "video/webm": "webm", "video/ogg": "ogv",
};

function sourceUrl(value, name = cloudName) {
  if (typeof value !== "string" || !name || value.length > 8192) return null;
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.host !== "res.cloudinary.com" ||
        url.username || url.password || url.pathname.split("/")[1] !== name) return null;
    return url;
  } catch { return null; }
}
function isPublicDelivery(url) {
  // Explicitly exclude private/authenticated/fetch delivery and signed URLs.
  return /^\/(?:[^/]+)\/(?:image|video|raw)\/upload\//.test(url.pathname) &&
    !/\/s--[^/]+--\//.test(url.pathname) && (!url.search || [...url.searchParams.keys()].every(k => k === "_a"));
}
function category(collection, field) {
  const p = field.replace(/\.\d+(?=\.|$)/g, ".*");
  if ((collection === "shops" && /^(thumbnail|products\.\*\.(image|images\.\*))$/.test(p)) ||
      (collection === "products" && /^(image|images\.\*)$/.test(p)) ||
      (collection === "services" && p === "image") ||
      (collection === "orders" && p === "items.*.image") ||
      (collection === "notifications" && p === "image")) return "marketplace";
  if (["riders", "ridedrivers", "customers"].includes(collection) &&
      /^(profilePhoto|vehiclePhotos\.\*)$/.test(p)) return "profile";
  return "review";
}
function selected(entry) {
  return entry.categories.includes("marketplace") ||
    (includeProfiles && entry.categories.includes("profile"));
}
function canReplace(collection, field) {
  const c = category(collection, field);
  return c === "marketplace" || (includeProfiles && c === "profile");
}
function walk(value, prefix, visit) {
  if (typeof value === "string") { visit(value, prefix); return; }
  if (Array.isArray(value)) { value.forEach((v,i) => walk(v, prefix ? prefix + "." + i : String(i), visit)); return; }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [k,v] of Object.entries(value)) {
      // Field paths with literal dots or dollar prefixes cannot safely be used in Mongo updates.
      if (k.includes(".") || k.startsWith("$")) continue;
      walk(v, prefix ? prefix + "." + k : k, visit);
    }
  }
}

async function scan(db) {
  const entries = new Map(), refs = [];
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (name.startsWith("system.")) continue;
    // Cursor avoids loading the entire production DB into memory.
    for await (const doc of db.collection(name).find({}).batchSize(100)) {
      walk(doc, "", (value, field) => {
        const u = sourceUrl(value);
        if (!u) return;
        const c = category(name, field);
        if (!entries.has(value)) entries.set(value, { source: value, categories: [], references: 0 });
        const entry = entries.get(value);
        if (!entry.categories.includes(c)) entry.categories.push(c);
        entry.references++;
        refs.push({ collection: name, id: doc._id, field, source: value, category: c });
      });
    }
  }
  return { entries, refs };
}
async function atomicJSON(file, obj) {
  const tmp = file + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
  await fs.rename(tmp, file);
}
async function readManifest() {
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  if (manifest.version !== 1 || manifest.cloudName !== cloudName) throw new Error("Backup belongs to another Cloudinary account.");
  return manifest;
}
function assetPath(source) { return path.join(root, "files", sha(source) + ".bin"); }
async function download(url, cap = maxBytes) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(120000) });
  if (!response.ok || !response.body) throw new Error("HTTP " + response.status);
  const length = Number(response.headers.get("content-length"));
  if (length > cap) { await response.body.cancel(); throw new Error("File exceeds backup size limit."); }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > cap) throw new Error("File exceeds backup size limit.");
    chunks.push(Buffer.from(chunk));
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw new Error("Received an empty file.");
  return { bytes, mime: (response.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase() };
}
async function verifiedLocal(entry) {
  if (!entry.sha256 || !entry.mime) throw new Error("No verified local backup.");
  const bytes = await fs.readFile(assetPath(entry.source));
  if (bytes.length !== entry.bytes || sha(bytes) !== entry.sha256) throw new Error("Local backup does not match manifest.");
  return bytes;
}

async function listPublicOriginals(entries) {
  const cloudinary = require("../config/cloudinary");
  if (!process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) throw new Error("Cloudinary API credentials missing.");
  const report = [];
  for (const type of ["upload", "private", "authenticated"]) {
    for (const resource_type of ["image", "video", "raw"]) {
      let next_cursor;
      do {
        const page = await cloudinary.api.resources({ resource_type, type, max_results: 500, ...(next_cursor ? { next_cursor } : {}) });
        for (const asset of page.resources || []) {
          if (type !== "upload") {
            // Inventory only: privileged assets must be exported and kept privately.
            report.push({ publicId: asset.public_id, resourceType: resource_type, type });
            continue;
          }
          const url = asset.secure_url;
          if (!sourceUrl(url)) { report.push({ publicId: asset.public_id, resourceType: resource_type, type, reason: "Unexpected delivery URL" }); continue; }
          if (!entries.has(url)) entries.set(url, { source: url, categories: ["archive-only"], references: 0 });
        }
        next_cursor = page.next_cursor;
      } while (next_cursor);
    }
  }
  return report;
}
async function backup(db) {
  const { entries } = await scan(db);
  let previous = null;
  try { previous = await readManifest(); } catch (err) { if (err.code !== "ENOENT") throw err; }
  if (previous && previous.database !== db.databaseName) throw new Error("Backup belongs to a different database. Choose another --dir.");
  const old = new Map((previous?.entries || []).map(e => [e.source, e]));
  // Preserve older backup entries, even if the record was subsequently removed.
  for (const e of old.values()) if (!entries.has(e.source)) entries.set(e.source, { ...e, categories: ["archive-only"], references: 0 });
  let archiveWarning = null, privateAssets = [];
  if (!args.includes("--db-only")) {
    try { privateAssets = await listPublicOriginals(entries); }
    catch (err) { archiveWarning = "Cloudinary inventory incomplete: " + (err.http_code || err.name || "error"); }
  } else archiveWarning = "Cloudinary account inventory skipped (--db-only).";
  const manifest = { version: 1, database: db.databaseName, cloudName, updatedAt: new Date().toISOString(), archiveWarning, privateAssets, entries: [...entries.values()].map(e => ({ ...old.get(e.source), ...e })) };
  // Save progress after each item. A failed run can be resumed.
  await atomicJSON(manifestPath, manifest);
  for (const entry of manifest.entries) {
    try {
      try { await verifiedLocal(entry); } catch {
        const parsed = sourceUrl(entry.source);
        if (!parsed || !isPublicDelivery(parsed)) throw new Error("Not an unsigned public Cloudinary delivery URL; export manually.");
        parsed.protocol = "https:";
        const { bytes, mime } = await download(parsed.href);
        await fs.writeFile(assetPath(entry.source), bytes, { mode: 0o600 });
        entry.bytes = bytes.length; entry.sha256 = sha(bytes); entry.mime = mime;
      }
      delete entry.backupError;
    } catch (err) { entry.backupError = err.message || "Backup failed"; }
    await atomicJSON(manifestPath, manifest);
  }
  const failed = manifest.entries.filter(e => e.backupError).length;
  console.log("Database:", db.databaseName, "| Unique URLs:", manifest.entries.length, "| Locally backed up:", manifest.entries.length-failed, "| Failed:", failed);
  if (archiveWarning) console.warn(archiveWarning);
  if (privateAssets.length) console.warn(privateAssets.length + " private/authenticated assets need a separate private export.");
  console.log("Backup size (GB):", (manifest.entries.filter(e => !e.backupError).reduce((n,e) => n + e.bytes, 0) / 1e9).toFixed(3));
  console.log("Manifest:", manifestPath);
  if (failed || archiveWarning || privateAssets.length) process.exitCode = 2;
}
async function verifyRemote(entry) {
  const expected = r2.publicUrlFor(entry.key);
  if (entry.destination !== expected) throw new Error("Unexpected destination URL.");
  const remote = await download(expected, entry.bytes);
  if (remote.mime !== entry.mime || sha(remote.bytes) !== entry.sha256) throw new Error("Public R2 object does not match local backup.");
}
async function copy() {
  const manifest = await readManifest();
  r2.getR2Config();
  const targets = manifest.entries.filter(selected);
  const limitGB = Number(option("--max-gb") || 8);
  if (!Number.isFinite(limitGB) || limitGB <= 0) throw new Error("Invalid --max-gb.");
  const total = targets.reduce((sum,e) => sum + (e.bytes || 0), 0);
  console.log("Selected backup size (GB):", (total / 1e9).toFixed(3));
  if (total > limitGB * 1e9) throw new Error("Copy exceeds the safety threshold. Check R2 usage and billing before increasing --max-gb.");
  let failures = 0;
  for (const entry of targets) {
    try {
      const source = sourceUrl(entry.source);
      if (!source || !isPublicDelivery(source)) throw new Error("This URL is not unsigned public media.");
      // Do not publish if this same URL also occurs in unknown fields.
      if (entry.categories.includes("review")) throw new Error("URL also appears in an unrecognized field; manual review required.");
      const ext = contentExtensions[entry.mime];
      if (!ext) throw new Error("Unsupported public media type.");
      const bytes = await verifiedLocal(entry);
      // Include the content digest: an already-cached URL is never reused for different bytes.
      entry.key = `migration/${sha(entry.source)}-${entry.sha256}.${ext}`;
      entry.destination = r2.publicUrlFor(entry.key);
      try { await verifyRemote(entry); } catch {
        await r2.putObject(entry.key, bytes, entry.mime);
        await verifyRemote(entry);
      }
      entry.verified = true; delete entry.copyError;
    } catch (err) {
      entry.verified = false; entry.copyError = err.message || "Copy failed"; failures++;
    }
    await atomicJSON(manifestPath, manifest);
  }
  console.log("Selected:", targets.length, "| Verified:", targets.length-failures, "| Failed:", failures);
  if (failures) process.exitCode = 2;
}

async function apply(db) {
  const manifest = await readManifest();
  if (manifest.database !== db.databaseName || option("--confirm-db") !== db.databaseName)
    throw new Error("Database confirmation mismatch; no records updated.");
  const map = new Map(manifest.entries.map(e => [e.source,e]));
  // Fresh scan catches images added after backup; refuse a partial switch.
  const { refs, entries } = await scan(db);
  const targets = refs.filter(r => canReplace(r.collection,r.field));
  const unique = [...new Set(targets.map(r => r.source))];
  for (const src of unique) {
    const e = map.get(src);
    if (!e?.verified || !selected(e) || entries.get(src)?.categories.includes("review") || !sourceUrl(src) || !isPublicDelivery(sourceUrl(src))) throw new Error("Unverified or newly added media detected. Run backup and copy again. No updates made.");
    await verifiedLocal(e); await verifyRemote(e);
  }
  // Save exact pre-change fields before writing, with BSON IDs preserved.
  // Each run creates a new journal so retries never overwrite the original.
  const journal = path.join(root, "apply-" + Date.now() + ".json");
  await atomicJSON(journal, { database: db.databaseName, changes: targets.map(ref => ({
    ...ref, id: BSON.EJSON.serialize(ref.id), destination: map.get(ref.source).destination,
  })) });
  console.log("Pre-change URL journal:", journal);
  let changed = 0, conflicts = 0;
  for (const ref of targets) {
    const e = map.get(ref.source);
    // Only replace the original value, never overwrite a concurrent user edit.
    const result = await db.collection(ref.collection).updateOne(
      { _id: ref.id, [ref.field]: ref.source },
      { $set: { [ref.field]: e.destination } }
    );
    if (result.modifiedCount) changed++; else conflicts++;
  }
  console.log("URL fields updated:", changed, "| Concurrent changes/skips:", conflicts);
  if (conflicts) process.exitCode = 2;
}
async function audit(db) {
  const { entries, refs } = await scan(db);
  const counts = {};
  for (const ref of refs) counts[ref.category] = (counts[ref.category] || 0) + 1;
  console.log("Database:", db.databaseName, "| Remaining Cloudinary URLs:", entries.size, "| Field counts:", counts);
  if (refs.length) process.exitCode = 2;
}
async function smoke() {
  const sharp = require("sharp");
  const { optimizeImage } = require("../services/mediaStorage");
  const src = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#086b4a" } }).png().toBuffer();
  const bytes = await optimizeImage(src);
  const key = "integration-tests/" + randomUUID() + ".webp";
  let uploaded = false;
  try {
    const destination = await r2.putObject(key, bytes, "image/webp");
    uploaded = true;
    await verifyRemote({ key, destination, sha256: sha(bytes), bytes: bytes.length, mime: "image/webp" });
    console.log("R2 API upload and public image retrieval verified.");
  } finally {
    if (uploaded) await r2.deleteObject(key);
  }
}

async function main() {
  if (!["backup","copy","apply","audit","smoke"].includes(command)) {
    throw new Error("Use backup, copy, apply, audit or smoke.");
  }
  if (command === "smoke") return smoke();
  if (!cloudName) throw new Error("CLOUDINARY_CLOUD_NAME is missing.");
  await fs.mkdir(path.join(root, "files"), { recursive: true, mode: 0o700 });
  if (command === "copy") return copy();
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is missing.");
  const client = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  try {
    await client.connect();
    const db = client.db();
    console.log("Connected to database:", db.databaseName);
    if (command === "backup") await backup(db);
    if (command === "apply") await apply(db);
    if (command === "audit") await audit(db);
  } finally { await client.close(); }
}
if (require.main === module) main().catch(err => {
  // No stack traces, environment values, URLs or database credentials in console output.
  console.error("Migration stopped:", err.message?.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, "[database URI hidden]") || err.name);
  process.exitCode = 1;
});
module.exports = { sourceUrl, isPublicDelivery, category, walk };
