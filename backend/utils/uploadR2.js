const fs = require("fs");
const path = require("path");
const {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");

const ACCESS_KEY = process.env.R2_ACCESS_KEY || process.env.R2_ACCESS_KEY_ID || "";
const SECRET_KEY = process.env.R2_SECRET_KEY || process.env.R2_SECRET_ACCESS_KEY || "";
const ENDPOINT = process.env.R2_ENDPOINT || "";
const BUCKET = process.env.R2_BUCKET || "";
const PUBLIC_URL = (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, "");

function isR2Configured() {
  if (!ENDPOINT || !ACCESS_KEY || !SECRET_KEY || !BUCKET || !PUBLIC_URL) return false;
  if (
    ENDPOINT.includes("xxxxxxxxxx") ||
    ACCESS_KEY.includes("sua_access_key") ||
    SECRET_KEY.includes("sua_secret_key") ||
    PUBLIC_URL.includes("seu-dominio-publico")
  ) {
    return false;
  }
  return true;
}

const r2 = isR2Configured()
  ? new S3Client({
      region: "auto",
      endpoint: ENDPOINT,
      credentials: {
        accessKeyId: ACCESS_KEY,
        secretAccessKey: SECRET_KEY,
      },
    })
  : null;

const LOCAL_UPLOAD_DIR = path.join(__dirname, "../../public/uploads/midia");

function sanitizeFilename(filename) {
  const base = path.basename(filename || "arquivo");
  return base.replace(/[^a-zA-Z0-9._-]/g, "_");
}

/* =========================
   UPLOAD (R2 ou Disco Local na VPS)
========================= */
async function uploadToR2(buffer, filename, mimetype) {
  const safeName = `${Date.now()}-${Math.random().toString(36).slice(2)}-${sanitizeFilename(filename)}`;

  if (r2) {
    const key = `midia/${safeName}`;
    try {
      const command = new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: buffer,
        ContentType: mimetype,
      });

      await r2.send(command);
      return `${PUBLIC_URL}/${key}`;
    } catch (error) {
      console.error("Erro fatal no Upload R2:", error);
      throw error;
    }
  }

  // Fallback para disco local (persistente na VPS)
  fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
  const destPath = path.join(LOCAL_UPLOAD_DIR, safeName);
  await fs.promises.writeFile(destPath, buffer);
  return `/uploads/midia/${safeName}`;
}

/* =========================
   DELETE (BLINDADO)
========================= */
async function deleteFromR2(url) {
  try {
    if (!url) return;

    if (url.startsWith("/uploads/midia/")) {
      const fileName = path.basename(url);
      const localPath = path.join(LOCAL_UPLOAD_DIR, fileName);
      if (fs.existsSync(localPath)) {
        await fs.promises.unlink(localPath);
        console.log("Sucesso: Apagado do disco local:", fileName);
      }
      return;
    }

    if (!r2) return;

    const pathName = new URL(url).pathname;
    const key = decodeURIComponent(pathName.replace(/^\/+/, ""));

    console.log(`Tentando apagar do R2: ${key}`);

    await r2.send(
      new DeleteObjectCommand({
        Bucket: BUCKET,
        Key: key,
      })
    );
    console.log("Sucesso: Apagado do R2");
  } catch (err) {
    console.error("Aviso: Falha ao apagar mídia (pode já ter sido apagada):", err.message);
  }
}

module.exports = {
  uploadToR2,
  deleteFromR2,
};
