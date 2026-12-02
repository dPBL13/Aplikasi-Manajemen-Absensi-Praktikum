const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

let initialized = false;

/**
 * Inisialisasi Firebase Admin SDK satu kali untuk Node.js backend (`notifier/`).
 * Mendukung:
 * 1. Environment variable `FIREBASE_SERVICE_ACCOUNT_JSON` (string JSON atau base64) untuk cloud hosting.
 * 2. File lokal `notifier/serviceAccountKey.json` (gitignored).
 */
function ensureFirebaseAdmin() {
  if (initialized || admin.apps.length > 0) {
    initialized = true;
    return admin;
  }

  let serviceAccount = null;

  const envJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (envJson && envJson.trim()) {
    const trimmed = envJson.trim();
    try {
      const decoded = trimmed.startsWith('{')
        ? trimmed
        : Buffer.from(trimmed, 'base64').toString('utf8');
      serviceAccount = JSON.parse(decoded);
    } catch (error) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT_JSON tidak valid: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  } else {
    const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
      ? path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
      : path.resolve(__dirname, 'serviceAccountKey.json');

    if (!fs.existsSync(keyPath)) {
      throw new Error(
        'Kredensial Firebase Admin tidak ditemukan. Sediakan notifier/serviceAccountKey.json atau env FIREBASE_SERVICE_ACCOUNT_JSON.',
      );
    }

    serviceAccount = require(keyPath);
  }

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });

  initialized = true;
  return admin;
}

module.exports = {
  ensureFirebaseAdmin,
  admin,
};
