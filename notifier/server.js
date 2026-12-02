const http = require('http');

const { ensureFirebaseAdmin } = require('./firebase-admin');
const {
  getMidtransConfig,
  handleCreateTransaction,
  handleMidtransWebhook,
} = require('./midtrans');

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Payload terlalu besar.'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });

    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Format JSON tidak valid.'));
      }
    });

    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload));
}

function createBackendServer({ db, auth, config = getMidtransConfig() }) {
  return http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const urlPath = (req.url || '/').split('?')[0];

    if (method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    if (method === 'GET' && urlPath === '/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'siprak-midtrans-backend',
        environment: config.isProduction ? 'production' : 'sandbox',
        midtransConfigured: Boolean(config.serverKey),
      });
      return;
    }

    if (method === 'POST' && urlPath === '/api/midtrans/create-transaction') {
      try {
        const body = await readJsonBody(req);
        const result = await handleCreateTransaction({
          db,
          auth,
          authorizationHeader: req.headers.authorization,
          body,
          config,
        });
        sendJson(res, result.status, result.body);
      } catch (error) {
        sendJson(res, 400, {
          ok: false,
          reason: error instanceof Error ? error.message : 'Bad Request',
        });
      }
      return;
    }

    if (method === 'POST' && urlPath === '/api/midtrans/webhook') {
      try {
        const body = await readJsonBody(req);
        const result = await handleMidtransWebhook({
          db,
          body,
          config,
        });
        sendJson(res, result.status, result.body);
      } catch (error) {
        sendJson(res, 400, {
          ok: false,
          reason: error instanceof Error ? error.message : 'Bad Request',
        });
      }
      return;
    }

    sendJson(res, 404, { ok: false, reason: 'Endpoint tidak ditemukan.' });
  });
}

function startBackendServer(port = Number(process.env.PORT || 4000)) {
  const admin = ensureFirebaseAdmin();
  const db = admin.firestore();
  const auth = admin.auth();
  const config = getMidtransConfig();

  const server = createBackendServer({ db, auth, config });
  server.listen(port, () => {
    console.log(
      `[SIPRAK BACKEND] Listening on port ${port} (Midtrans ${
        config.isProduction ? 'PRODUCTION' : 'SANDBOX'
      }, configured=${Boolean(config.serverKey)})`,
    );
  });

  return server;
}

if (require.main === module) {
  startBackendServer();
}

module.exports = {
  createBackendServer,
  startBackendServer,
};
