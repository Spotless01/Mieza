const { S3Client, PutObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");

let client;
function getR2Config() {
  const required = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME", "R2_PUBLIC_URL"];
  const missing = required.filter(key => !process.env[key]?.trim());
  if (missing.length) throw new Error("Missing R2 configuration: " + missing.join(", "));
  const account = process.env.R2_ACCOUNT_ID.trim();
  if (!/^[0-9a-f]{32}$/i.test(account)) throw new Error("R2_ACCOUNT_ID must be the Cloudflare account ID.");
  const url = new URL(process.env.R2_PUBLIC_URL.trim());
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("R2_PUBLIC_URL must be an HTTPS origin with no path.");
  }
  return { account, bucket: process.env.R2_BUCKET_NAME.trim(), publicUrl: url.origin };
}

function getR2Client() {
  if (!client) {
    const { account } = getR2Config();
    client = new S3Client({
      region: "auto",
      endpoint: `https://${account}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID.trim(),
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY.trim(),
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      maxAttempts: 3,
    });
  }
  return client;
}

function publicUrlFor(key) {
  return getR2Config().publicUrl + "/" + key.split("/").map(encodeURIComponent).join("/");
}

async function putObject(key, body, contentType) {
  const { bucket } = getR2Config();
  await getR2Client().send(new PutObjectCommand({
    Bucket: bucket, Key: key, Body: body, ContentType: contentType,
    CacheControl: "public, max-age=31536000, immutable",
  }), { abortSignal: AbortSignal.timeout(120000) });
  return publicUrlFor(key);
}

async function deleteObject(key) {
  await getR2Client().send(new DeleteObjectCommand({ Bucket: getR2Config().bucket, Key: key }),
    { abortSignal: AbortSignal.timeout(30000) });
}

module.exports = { getR2Config, getR2Client, publicUrlFor, putObject, deleteObject };
