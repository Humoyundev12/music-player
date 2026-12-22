import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './apiHandler.js';
import { ensureDbInitialized, isDbConfigured } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.resolve(rootDir, 'dist');
const publicDir = path.resolve(rootDir, 'public');

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
};

function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', STATIC_MIME[ext] || 'application/octet-stream');
  if (ext === '.html') {
    res.setHeader('Cache-Control', 'no-cache');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const handled = await handleApiRequest(req, res);
    if (handled) return;

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);
    const safeRel = path.normalize(pathname.replace(/^\/+/, '')).replace(/^(\.\.(\/|\\|$))+/, '');

    // 1. dist/ dan statik fayl qidirish
    const distFile = path.join(distDir, safeRel);
    if (safeRel && fs.existsSync(distFile) && fs.statSync(distFile).isFile()) {
      serveStaticFile(res, distFile);
      return;
    }

    // 2. public/ dan statik fayl qidirish
    const publicFile = path.join(publicDir, safeRel);
    if (safeRel && fs.existsSync(publicFile) && fs.statSync(publicFile).isFile()) {
      serveStaticFile(res, publicFile);
      return;
    }

    // 3. SPA fallback -> dist/index.html
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      serveStaticFile(res, indexHtml);
      return;
    }

    res.statusCode = 404;
    res.end('dist/index.html topilmadi. Avval "npm run build" bajaring.');
  } catch (err) {
    console.error('Server xatosi:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end('Internal Server Error');
    }
  }
});

const PORT = Number(process.env.PORT) || 3000;

if (isDbConfigured()) {
  ensureDbInitialized().catch((err) => {
    console.error('DB boshlashda xatolik:', err.message);
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 HB Music Server ishga tushdi: http://0.0.0.0:${PORT}`);
});
