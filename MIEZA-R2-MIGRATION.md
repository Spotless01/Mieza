# Mieza media migration — December 18, 2026

Patch for mieza(20261218-191553).zip. Extract its contents into your existing
Mieza project root (the folder containing backend, js, index.html). Allow
replacement of the listed backend source files. Keep your original project
and database as a backup. No .env, .git, credentials, node_modules or unrelated
marketplace changes are included.

## Stage 1 — backup urgently, without changing the live site

1. In PowerShell, go to your existing Mieza project.
2. Extract this patch into that folder. Confirm backend/config/r2.js exists.
3. In backend/.env (local computer only), keep the existing MONGO_URI and
   CLOUDINARY_* settings. Confirm MONGO_URI points to the actual production
   database (not mieza_ride_test). Do not send or commit .env.
4. Use Node 22 or 24. Run:

       cd backend
       npm ci
       node --test tests/*.test.js
       node scripts/migrate-cloudinary-to-r2.js backup

This reads MongoDB and lists Cloudinary assets, downloads public originals and
referenced public versions, saves SHA-256 digests and MIME types, and keeps a
manifest in the mieza-cloudinary-backup folder BESIDE your Mieza project
(not inside Git). It does not change the live site, MongoDB or Cloudinary.
Run while Cloudinary still serves files. A nonzero exit code may indicate
incomplete backups: review the output/manifest, do not proceed to apply.
If the Cloudinary Admin API is restricted, backup --db-only still attempts
referenced public URLs but does not inventory the entire account.
Back up your MongoDB database too before any future apply step (Atlas
backup/export or mongodump). Keep backup files private, including on Windows.

## Stage 2 — verify R2 credentials (after reviewing backup)

Add these values to the LOCAL backend/.env as well as Render Environment:

    R2_ACCOUNT_ID=<your actual 32-character account ID>
    R2_ACCESS_KEY_ID=<your R2 Access Key ID>
    R2_SECRET_ACCESS_KEY=<your R2 Secret Access Key>
    R2_BUCKET_NAME=mieza-media
    R2_PUBLIC_URL=https://media.miezadelivery.com

Use the exact names. Do not paste the token value in place of the secret.
Do not remove CLOUDINARY_* credentials. Leave MEDIA_STORAGE_PROVIDER unset or
cloudinary at this stage. Test:

    node scripts/migrate-cloudinary-to-r2.js smoke

Smoke creates a tiny image in R2, retrieves and hash-checks its public HTTPS
URL, then deletes the test object. A cached URL may persist until cache expiry;
the test image is deliberately non-sensitive. No DB writes.

## Stage 3 — enable new R2 uploads

After the backup and R2 smoke test are successful, commit only the patch source
files (and optionally this guide); never .env, the backup folder or node_modules.
Deploy the updated backend to Render with the five R2 variables and
MEDIA_STORAGE_PROVIDER=r2. Existing URLs still point to Cloudinary. Products,
shops, services, notification uploads and ordinary rider/vehicle photos use
the same upload response shape; future JPEG/PNG/WebP uploads are validated,
resized to at most 1600 x 1600, converted to WebP and stripped of metadata.
File-size and image-pixel limits are enforced. Do not upload ID scans,
confidential documents or private customer photos into this public bucket.
Existing public rider profile and vehicle photos have the same public URL
access as before; add private storage separately for confidential material.
If new-upload testing fails, set MEDIA_STORAGE_PROVIDER=cloudinary and
redeploy while Cloudinary is still working. Changing provider does not rewrite
existing URLs or migrate files.

## Stage 4 — copy and verify existing media (no DB writes yet)

Re-run backup to catch any Cloudinary uploads made since the previous run.
Then, in backend:

    node scripts/migrate-cloudinary-to-r2.js backup
    node scripts/migrate-cloudinary-to-r2.js copy

Copy uploads the exact backed-up bytes for recognized public marketplace image
fields (shop thumbnails, product images, service images, order image snapshots,
notification image fields if present). It uses deterministic unique keys and
checks each new public URL's bytes, SHA-256 and content type. Existing
Cloudinary URLs remain untouched. Profile/vehicle photos are excluded by
default: review the images for confidential content and only then use
copy --include-profile-photos and the matching flag on apply.

Copy defaults to an 8 GB maximum selected-media size as a precaution; this is
NOT an R2 spending cap and does not include other bucket contents/requests.
Check storage usage/pricing before increasing the threshold. Archive-only
assets stay locally backed up. Unknown fields, signed URLs, private assets,
unsupported media types, failed downloads and files >100 MB require manual
review/export; the tool will not expose them publicly. Previously delivered
push notifications, cached data and third-party URLs are not rewritten.
Embedded URLs inside HTML or strings containing other text are not scanned.

## Stage 5 — apply only after review and backup

Run node scripts/migrate-cloudinary-to-r2.js audit to check the actual database
name and remaining Cloudinary URL count. A nonzero exit is expected before
migration. Confirm the latest backup and copy results, no unexpected errors,
and that the live backend has stopped creating new Cloudinary uploads.
Confirm a recent database backup first. For the production DB named mieza:

    node scripts/migrate-cloudinary-to-r2.js apply --confirm-db=mieza
    node scripts/migrate-cloudinary-to-r2.js audit

Replace mieza with the verified database name if different. If explicitly
approved in Stage 4, add --include-profile-photos to apply too.

Apply first verifies every selected currently referenced new URL against its
local backup and refuses to write if there is a newly added or unverified URL.
It records a private pre-change URL journal in the backup folder. It updates
only the exact old media fields with compare-and-set; concurrent edits are
skipped. A crash can leave a partial migration: rerun backup/copy/apply after
review. Cloudinary is never deleted. Product IDs, titles, descriptions, prices,
users and orders are not intentionally modified beyond their media URL fields.
There is no automatic DB rollback; the journal and DB backup are retained for
recovery. Verify live products, vendor shops, checkout, uploads, services,
notifications and rider profile/vehicle photos before considering removal of
Cloudinary. Do not delete Cloudinary assets or keys until all remaining
references have been reviewed and the new system is verified.

## Testing and limitations

The 18 existing tests plus 6 additional tests passed locally (Node 24). The
R2 upload result and cleanup were exercised using a mocked R2 client. Real
production MongoDB, Cloudinary and R2 credentials were deliberately not used.
Run the smoke test and backup on your own computer. No production migration
or deployment has been performed. Existing public upload routes are not a
hard billing limit; use Cloudflare budget alerts and monitor usage. Lazy
loading/frontend changes and automatic orphan cleanup are intentionally
excluded to avoid unrelated regressions and accidental deletion of shared images.
