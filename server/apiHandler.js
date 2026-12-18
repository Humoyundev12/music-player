import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  isDbConfigured,
  ensureDbInitialized,
  query,
  mapSongRow,
  mapUserRow,
} from './db.js';
import {
  validateUzbekPhone,
  sendRealSms,
  isRealSmsConfigured,
} from './smsService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.resolve(rootDir, 'public/data');
const uploadsDir = path.resolve(rootDir, 'public/uploads');
const distDir = path.resolve(rootDir, 'dist');
const songsFile = path.resolve(dataDir, 'songs.json');
const requestsFile = path.resolve(dataDir, 'requests.json');

const MIME_TYPES = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.webm': 'audio/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.json': 'application/json',
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body || '{}');
    }
    if (Buffer.isBuffer(req.body)) {
      return JSON.parse(req.body.toString('utf-8') || '{}');
    }
    return req.body;
  }

  const raw = await new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });

  if (!raw || !raw.trim()) return {};
  return JSON.parse(raw);
}

function readLocalJson(file) {
  try {
    if (!fs.existsSync(file)) return [];
    return JSON.parse(fs.readFileSync(file, 'utf-8') || '[]');
  } catch {
    return [];
  }
}

function writeLocalJson(file, data) {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    const text = JSON.stringify(data, null, 2);
    fs.writeFileSync(file, text, 'utf-8');
    if (fs.existsSync(distDir)) {
      const rel = path.relative(path.resolve(rootDir, 'public'), file);
      const target = path.join(distDir, rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, text, 'utf-8');
    }
  } catch {
    // Serverless / read-only filesystem da xato bermasligi uchun
  }
}

function parseDataUrl(dataUrl, fallbackPrefix = 'media', fallbackExt = '.mp3') {
  const parts = String(dataUrl).split(';base64,');
  if (parts.length < 2) return null;
  const mime = parts[0].replace('data:', '').toLowerCase() || 'application/octet-stream';
  let ext = fallbackExt;
  if (mime.includes('audio/mp3') || mime.includes('audio/mpeg')) ext = '.mp3';
  else if (mime.includes('audio/wav')) ext = '.wav';
  else if (mime.includes('audio/ogg')) ext = '.ogg';
  else if (mime.includes('audio/m4a') || mime.includes('audio/mp4') || mime.includes('audio/x-m4a')) ext = '.m4a';
  else if (mime.includes('audio/aac')) ext = '.aac';
  else if (mime.includes('audio/flac')) ext = '.flac';
  else if (mime.includes('image/jpeg') || mime.includes('image/jpg')) ext = '.jpg';
  else if (mime.includes('image/png')) ext = '.png';
  else if (mime.includes('image/webp')) ext = '.webp';
  else if (mime.includes('image/gif')) ext = '.gif';

  const buffer = Buffer.from(parts[1], 'base64');
  const id = `${fallbackPrefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}${ext}`;
  return { id, mime, buffer };
}

async function saveMediaAnywhere(dataUrl, prefix = 'media', fallbackExt = '.mp3') {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  if (!dataUrl.startsWith('data:')) return dataUrl;

  const parsed = parseDataUrl(dataUrl, prefix, fallbackExt);
  if (!parsed) return dataUrl;

  // 1. Neon PostgreSQL bazasiga saqlash (barcha qurilmalar va domenlar uchun!)
  if (isDbConfigured()) {
    await query(
      'INSERT INTO media_files (id, mime_type, size_bytes, data) VALUES ($1, $2, $3, $4)',
      [parsed.id, parsed.mime, parsed.buffer.length, parsed.buffer]
    );
    return `/api/media/${parsed.id}`;
  }

  // 2. Lokal disk fallback (faqat DB yo'q bo'lsa)
  try {
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, parsed.id), parsed.buffer);
    return `/uploads/${parsed.id}`;
  } catch {
    return dataUrl;
  }
}

function serveBufferWithRange(req, res, buffer, mimeType) {
  const total = buffer.length;
  res.setHeader('Content-Type', mimeType || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

  const range = req.headers.range;
  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match && match[1] ? parseInt(match[1], 10) : 0;
    const end = match && match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
    if (start >= total || start > end) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', end - start + 1);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(buffer.subarray(start, end + 1));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', total);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(buffer);
}

function serveDiskFileWithRange(req, res, filePath) {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400');

  const range = req.headers.range;
  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match && match[1] ? parseInt(match[1], 10) : 0;
    const end = match && match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
    if (start >= total || start > end) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', end - start + 1);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', total);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function getLanUrls(req) {
  const hostHeader = req.headers.host || 'localhost:5173';
  const portPart = hostHeader.includes(':') ? hostHeader.split(':')[1] : '';
  const interfaces = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(portPart ? `http://${iface.address}:${portPart}` : `http://${iface.address}`);
      }
    }
  }
  return urls;
}

async function logDbActivity(type, userName, details, role = 'user') {
  if (!isDbConfigured()) return;
  try {
    const id = `act_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    await query(
      'INSERT INTO activities (id, type, user_name, role, details) VALUES ($1, $2, $3, $4, $5)',
      [id, type, userName || 'Mehmon', role, details || '']
    );
  } catch {
    // non-blocking
  }
}

export async function handleApiRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  // Faqat bizning API va media yo'llarini ushlash
  const isHandledRoute =
    pathname.startsWith('/api/') ||
    pathname.startsWith('/uploads/') ||
    pathname === '/data/songs.json';

  if (!isHandledRoute) {
    return false;
  }

  try {
    // 1. Bazani va jadvallarni tekshirish (/api/health)
    if (pathname === '/api/health' && req.method === 'GET') {
      if (!isDbConfigured()) {
        sendJson(res, 200, {
          ok: true,
          db: 'not_configured',
          smsConfigured: isRealSmsConfigured().configured,
        });
        return true;
      }
      await ensureDbInitialized();
      const [songsRes, usersRes] = await Promise.all([
        query('SELECT COUNT(*)::int AS cnt FROM songs'),
        query('SELECT COUNT(*)::int AS cnt FROM users'),
      ]);
      sendJson(res, 200, {
        ok: true,
        db: 'connected',
        songsCount: songsRes.rows[0]?.cnt || 0,
        usersCount: usersRes.rows[0]?.cnt || 0,
        smsConfigured: isRealSmsConfigured().configured,
      });
      return true;
    }

    // 2. Server LAN manzili
    if (pathname === '/api/server-info' && req.method === 'GET') {
      sendJson(res, 200, { urls: getLanUrls(req) });
      return true;
    }

    // 3. Media fayllarini uzatish (/api/media/:id va /uploads/:id)
    if (
      (pathname.startsWith('/api/media/') || pathname.startsWith('/uploads/')) &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      const mediaId = pathname.replace(/^\/api\/media\//, '').replace(/^\/uploads\//, '');
      const safeId = path.basename(mediaId);

      // Avval Neon DB dan qidirish
      if (isDbConfigured()) {
        const { rows } = await query(
          'SELECT mime_type, data FROM media_files WHERE id = $1',
          [safeId]
        );
        if (rows.length > 0 && rows[0].data) {
          serveBufferWithRange(req, res, rows[0].data, rows[0].mime_type);
          return true;
        }
      }

      // Diskdagi fallback
      const diskPath = path.join(uploadsDir, safeId);
      if (fs.existsSync(diskPath) && fs.statSync(diskPath).isFile()) {
        serveDiskFileWithRange(req, res, diskPath);
        return true;
      }

      res.statusCode = 404;
      res.end('Media not found');
      return true;
    }

    // 4. POST /api/upload - Audio yoki cover rasmni Neon DB ga yuklash
    if (pathname === '/api/upload' && req.method === 'POST') {
      const { data, type } = await readJsonBody(req);
      if (!data || typeof data !== 'string') {
        sendJson(res, 400, { success: false, error: 'Fayl maʼlumoti topilmadi' });
        return true;
      }
      const prefix = type === 'image' ? 'cover' : 'audio';
      const fallbackExt = type === 'image' ? '.jpg' : '.mp3';
      const fileUrl = await saveMediaAnywhere(data, prefix, fallbackExt);
      sendJson(res, 200, { success: true, url: fileUrl });
      return true;
    }

    // 5. GET /api/songs (va /data/songs.json) - Barcha qo'shiqlarni bazadan olish
    if ((pathname === '/api/songs' || pathname === '/data/songs.json') && req.method === 'GET') {
      if (isDbConfigured()) {
        const { rows } = await query('SELECT * FROM songs ORDER BY created_at DESC');
        sendJson(res, 200, rows.map(mapSongRow));
        return true;
      }
      sendJson(res, 200, readLocalJson(songsFile));
      return true;
    }

    // 6. POST /api/songs - Yangi qo'shiqni Neon DB ga saqlash (Barcha qurilmalarda darhol ko'rinadi)
    if (pathname === '/api/songs' && req.method === 'POST') {
      const newSong = await readJsonBody(req);
      const songId = String(newSong.id || `song_${Date.now()}_${Math.floor(Math.random() * 1000)}`);

      let audioUrl = newSong.audio_url || '';
      let coverUrl = newSong.cover_url || '';

      if (audioUrl.startsWith('data:')) {
        audioUrl = await saveMediaAnywhere(audioUrl, 'audio', '.mp3');
      }
      if (coverUrl.startsWith('data:')) {
        coverUrl = await saveMediaAnywhere(coverUrl, 'cover', '.jpg');
      }

      if (isDbConfigured()) {
        const { rows } = await query(
          `INSERT INTO songs (
            id, title, artist, genre, language, has_translation, is_trending,
            lyrics, summary, audio_url, cover_url, plays, likes, created_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title,
            artist = EXCLUDED.artist,
            genre = EXCLUDED.genre,
            language = EXCLUDED.language,
            has_translation = EXCLUDED.has_translation,
            is_trending = EXCLUDED.is_trending,
            lyrics = EXCLUDED.lyrics,
            summary = EXCLUDED.summary,
            audio_url = EXCLUDED.audio_url,
            cover_url = EXCLUDED.cover_url
          RETURNING *`,
          [
            songId,
            newSong.title?.trim() || 'Nomsiz tarona',
            newSong.artist?.trim() || "Noma'lum ijrochi",
            newSong.genre || 'Pop',
            newSong.language || 'uz',
            !!newSong.hasTranslation,
            !!newSong.isTrending,
            JSON.stringify(newSong.lyrics || []),
            newSong.summary?.trim() || '',
            audioUrl,
            coverUrl,
            Number(newSong.plays) || 0,
            Number(newSong.likes) || 0,
            newSong.created_at || new Date().toISOString(),
          ]
        );
        const savedSong = mapSongRow(rows[0]);
        const countRes = await query('SELECT COUNT(*)::int AS cnt FROM songs');
        sendJson(res, 200, { success: true, song: savedSong, total: countRes.rows[0]?.cnt || 1 });
        return true;
      }

      // Lokal JSON fallback
      const songs = readLocalJson(songsFile);
      const songObj = {
        ...newSong,
        id: songId,
        audio_url: audioUrl,
        cover_url: coverUrl,
      };
      const idx = songs.findIndex((s) => String(s.id) === songId);
      if (idx >= 0) songs[idx] = { ...songs[idx], ...songObj };
      else songs.unshift(songObj);
      writeLocalJson(songsFile, songs);
      sendJson(res, 200, { success: true, song: songObj, total: songs.length });
      return true;
    }

    // 7. DELETE /api/songs - Qo'shiqni bazadan o'chirish
    if (pathname === '/api/songs' && req.method === 'DELETE') {
      const body = await readJsonBody(req);
      const songId = String(body.id || url.searchParams.get('id') || '');

      if (isDbConfigured()) {
        const existing = await query('SELECT audio_url, cover_url FROM songs WHERE id = $1', [songId]);
        await query('DELETE FROM songs WHERE id = $1', [songId]);
        // Media fayllarini ham tozalash
        for (const row of existing.rows) {
          for (const mediaUrl of [row.audio_url, row.cover_url]) {
            if (mediaUrl && mediaUrl.startsWith('/api/media/')) {
              const mId = mediaUrl.replace('/api/media/', '');
              await query('DELETE FROM media_files WHERE id = $1', [mId]).catch(() => {});
            }
          }
        }
        const countRes = await query('SELECT COUNT(*)::int AS cnt FROM songs');
        sendJson(res, 200, { success: true, deletedId: songId, total: countRes.rows[0]?.cnt || 0 });
        return true;
      }

      let songs = readLocalJson(songsFile);
      songs = songs.filter((s) => String(s.id) !== songId);
      writeLocalJson(songsFile, songs);
      sendJson(res, 200, { success: true, deletedId: songId, total: songs.length });
      return true;
    }

    // 8. POST /api/songs/:id/play va /api/songs/:id/like
    const playMatch = pathname.match(/^\/api\/songs\/([^/]+)\/play$/);
    if (playMatch && req.method === 'POST') {
      const songId = decodeURIComponent(playMatch[1]);
      if (isDbConfigured()) {
        const { rows } = await query(
          'UPDATE songs SET plays = plays + 1 WHERE id = $1 RETURNING plays',
          [songId]
        );
        sendJson(res, 200, { success: true, plays: rows[0]?.plays || 0 });
        return true;
      }
      sendJson(res, 200, { success: true });
      return true;
    }

    const likeMatch = pathname.match(/^\/api\/songs\/([^/]+)\/like$/);
    if (likeMatch && req.method === 'POST') {
      const songId = decodeURIComponent(likeMatch[1]);
      const body = await readJsonBody(req).catch(() => ({}));
      const delta = body.liked === false ? -1 : 1;
      if (isDbConfigured()) {
        const { rows } = await query(
          'UPDATE songs SET likes = GREATEST(0, likes + $1) WHERE id = $2 RETURNING likes',
          [delta, songId]
        );
        sendJson(res, 200, { success: true, likes: rows[0]?.likes || 0 });
        return true;
      }
      sendJson(res, 200, { success: true });
      return true;
    }

    // 9. AUTH: POST /api/auth/login (Neon DB users jadvalidan tekshirish)
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const { username, password } = await readJsonBody(req);
      const u = String(username || '').trim();
      const p = String(password || '').trim();

      if (!u || !p) {
        sendJson(res, 400, { success: false, message: 'Login va parolni kiriting!' });
        return true;
      }

      if (isDbConfigured()) {
        const { rows } = await query(
          `SELECT * FROM users
           WHERE (LOWER(username) = LOWER($1) OR phone = $1)
             AND password = $2
           LIMIT 1`,
          [u, p]
        );
        if (rows.length === 0) {
          sendJson(res, 401, {
            success: false,
            message: "Login yoki parol noto'g'ri!",
          });
          return true;
        }
        const user = mapUserRow(rows[0]);
        await logDbActivity('LOGIN', user.name || user.username, `Tizimga kirdi (${user.role})`, user.role);
        sendJson(res, 200, { success: true, user });
        return true;
      }

      sendJson(res, 503, { success: false, message: 'Baza ulanmagan' });
      return true;
    }

    // 10. AUTH: POST /api/auth/send-otp (Faqat haqiqiy O'zbekiston raqami + Real SMS + Neon DB)
    if (pathname === '/api/auth/send-otp' && req.method === 'POST') {
      const { phone, name } = await readJsonBody(req);
      const check = validateUzbekPhone(phone);
      if (!check.valid) {
        sendJson(res, 400, { success: false, message: check.error });
        return true;
      }

      if (!String(name || '').trim()) {
        sendJson(res, 400, { success: false, message: 'Iltimos, ismingizni kiriting!' });
        return true;
      }

      // Raqam avval ro'yxatdan o'tganmi tekshirish
      if (isDbConfigured()) {
        const existing = await query('SELECT id FROM users WHERE phone = $1 OR username = $1', [
          check.phone,
        ]);
        if (existing.rows.length > 0) {
          sendJson(res, 409, {
            success: false,
            message: "Bu telefon raqami allaqachon ro'yxatdan o'tgan! Tizimga kirish bo'limidan kiring.",
          });
          return true;
        }
      }

      // 60 soniyalik spam cheklovi
      if (isDbConfigured()) {
        const recent = await query(
          `SELECT created_at FROM otp_codes
           WHERE phone = $1 AND created_at > NOW() - INTERVAL '45 seconds'
           ORDER BY created_at DESC LIMIT 1`,
          [check.phone]
        );
        if (recent.rows.length > 0) {
          sendJson(res, 429, {
            success: false,
            message: 'Iltimos, qayta SMS so‘rashdan oldin 45 soniya kuting.',
          });
          return true;
        }
      }

      const smsStatus = isRealSmsConfigured();
      if (!smsStatus.configured) {
        sendJson(res, 503, {
          success: false,
          code: 'SMS_NOT_CONFIGURED',
          message:
            "Haqiqiy SMS yuborish xizmati (Eskiz.uz yoki Twilio) hali sozlanmagan! Sohta kod yuborish o'chirildi. SMS yuborish uchun serverga ESKIZ_EMAIL va ESKIZ_PASSWORD kiriting.",
        });
        return true;
      }

      const otpCode = String(crypto.randomInt(100000, 999999));

      try {
        const smsRes = await sendRealSms({
          phone: check.phone,
          digits12: check.digits12,
          code: otpCode,
        });

        if (isDbConfigured()) {
          await query(
            `INSERT INTO otp_codes (phone, code, purpose, name, delivery_status, expires_at)
             VALUES ($1, $2, 'register', $3, $4, NOW() + INTERVAL '2 minutes')`,
            [check.phone, otpCode, String(name).trim(), smsRes.provider || 'sent']
          );
        }

        sendJson(res, 200, {
          success: true,
          phone: check.phone,
          operator: check.operatorName,
          message: `Tasdiqlash kodi ${check.phone} (${check.operatorName}) raqamiga SMS orqali yuborildi.`,
        });
        return true;
      } catch (smsErr) {
        if (isDbConfigured()) {
          await query(
            `INSERT INTO otp_codes (phone, code, purpose, name, delivery_status, expires_at)
             VALUES ($1, $2, 'register', $3, $4, NOW())`,
            [check.phone, 'FAILED', String(name).trim(), `error: ${smsErr.message}`]
          ).catch(() => {});
        }
        sendJson(res, 400, {
          success: false,
          message: `SMS yuborib bo'lmadi: ${smsErr.message}. Raqam haqiqiy va faol ekanligini tekshiring.`,
        });
        return true;
      }
    }

    // 11. AUTH: POST /api/auth/verify-otp
    if (pathname === '/api/auth/verify-otp' && req.method === 'POST') {
      const { phone, code, password } = await readJsonBody(req);
      const check = validateUzbekPhone(phone);
      if (!check.valid) {
        sendJson(res, 400, { success: false, message: check.error });
        return true;
      }

      if (!isDbConfigured()) {
        sendJson(res, 503, { success: false, message: 'Baza ulanmagan' });
        return true;
      }

      const { rows } = await query(
        `SELECT * FROM otp_codes
         WHERE phone = $1 AND verified = FALSE
         ORDER BY created_at DESC LIMIT 1`,
        [check.phone]
      );

      if (rows.length === 0) {
        sendJson(res, 400, {
          success: false,
          message: 'SMS kodi topilmadi. Qaytadan kod yuboring.',
        });
        return true;
      }

      const otpRow = rows[0];
      if (new Date(otpRow.expires_at).getTime() < Date.now()) {
        sendJson(res, 400, {
          success: false,
          message: 'SMS kodining amal qilish muddati tugadi. Qayta yuboring.',
        });
        return true;
      }

      if (otpRow.attempts >= 5) {
        sendJson(res, 429, {
          success: false,
          message: "Juda ko'p noto'g'ri urinish! Qayta SMS so'rang.",
        });
        return true;
      }

      if (String(otpRow.code) !== String(code || '').trim()) {
        await query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [otpRow.id]);
        sendJson(res, 400, {
          success: false,
          message: "SMS kodi noto'g'ri. Qaytadan tekshirib kiriting.",
        });
        return true;
      }

      await query('UPDATE otp_codes SET verified = TRUE WHERE id = $1', [otpRow.id]);

      const userPassword = String(password || `hb_${Date.now()}`).trim();
      const userName = otpRow.name || check.phone;
      const inserted = await query(
        `INSERT INTO users (username, password, phone, role, name, display_name, bio)
         VALUES ($1, $2, $3, 'user', $4, $5, 'Musiqa ixlosmandi • HB Music a''zosi')
         ON CONFLICT (username) DO UPDATE SET name = EXCLUDED.name
         RETURNING *`,
        [check.phone, userPassword, check.phone, userName, userName]
      );

      const user = mapUserRow(inserted.rows[0]);
      await logDbActivity('REGISTER', user.name, `Yangi foydalanuvchi ro'yxatdan o'tdi (${check.phone})`, 'user');
      sendJson(res, 200, { success: true, user });
      return true;
    }

    // 12. AUTH: POST /api/auth/register (Login va parol bilan ro'yxatdan o'tish va bazada saqlash)
    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const { username, password, name, phone, email } = await readJsonBody(req);
      const u = String(username || '').trim();
      const p = String(password || '').trim();
      const n = String(name || u).trim();

      if (!u || !p) {
        sendJson(res, 400, { success: false, message: "Login va parolni to'liq kiriting!" });
        return true;
      }
      if (p.length < 4) {
        sendJson(res, 400, { success: false, message: "Parol kamida 4 ta belgidan iborat bo'lsin!" });
        return true;
      }

      if (phone) {
        const check = validateUzbekPhone(phone);
        if (!check.valid) {
          sendJson(res, 400, { success: false, message: check.error });
          return true;
        }
      }

      if (isDbConfigured()) {
        const exists = await query(
          'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR ($2::text IS NOT NULL AND phone = $2)',
          [u, phone ? validateUzbekPhone(phone).phone || null : null]
        );
        if (exists.rows.length > 0) {
          sendJson(res, 409, {
            success: false,
            message: 'Bu login yoki telefon raqam band! Boshqa login kiriting.',
          });
          return true;
        }

        const formattedPhone = phone ? validateUzbekPhone(phone).phone : null;
        const { rows } = await query(
          `INSERT INTO users (username, password, phone, email, role, name, display_name, bio)
           VALUES ($1, $2, $3, $4, 'user', $5, $6, 'Musiqa ixlosmandi • HB Music a''zosi')
           RETURNING *`,
          [u, p, formattedPhone, email || null, n, u]
        );
        const user = mapUserRow(rows[0]);
        await logDbActivity('REGISTER', user.name, `Yangi hisob yaratdi: @${user.username}`, 'user');
        sendJson(res, 200, { success: true, user });
        return true;
      }

      sendJson(res, 503, { success: false, message: 'Baza ulanmagan' });
      return true;
    }

    // 13. GET /api/users - Barcha ro'yxatdan o'tgan foydalanuvchilar (Admin barcha qurilmadagi foydalanuvchilarni ko'rishi uchun!)
    if (pathname === '/api/users' && req.method === 'GET') {
      if (isDbConfigured()) {
        const { rows } = await query('SELECT * FROM users ORDER BY created_at DESC');
        sendJson(res, 200, rows.map(mapUserRow));
        return true;
      }
      sendJson(res, 200, []);
      return true;
    }

    // 14. PUT /api/users/profile - Profilni bazada yangilash (avatar, ism, bio)
    if (pathname === '/api/users/profile' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      if (!username) {
        sendJson(res, 400, { success: false, message: 'Username ko‘rsatilmagan' });
        return true;
      }

      let avatarUrl = body.avatar;
      if (avatarUrl && avatarUrl.startsWith('data:')) {
        avatarUrl = await saveMediaAnywhere(avatarUrl, 'avatar', '.jpg');
      }

      if (isDbConfigured()) {
        const { rows } = await query(
          `UPDATE users SET
             name = COALESCE($2, name),
             display_name = COALESCE($3, display_name),
             bio = COALESCE($4, bio),
             avatar = COALESCE($5, avatar),
             highlights = COALESCE($6::jsonb, highlights)
           WHERE LOWER(username) = LOWER($1)
           RETURNING *`,
          [
            username,
            body.name ?? null,
            body.displayName ?? null,
            body.bio ?? null,
            avatarUrl ?? null,
            body.highlights ? JSON.stringify(body.highlights) : null,
          ]
        );
        if (rows.length > 0) {
          const updated = mapUserRow(rows[0]);
          await logDbActivity('PROFILE_EDIT', updated.name, 'Profil maʼlumotlarini yangiladi', updated.role);
          sendJson(res, 200, { success: true, user: updated });
          return true;
        }
      }
      sendJson(res, 404, { success: false, message: 'Foydalanuvchi topilmadi' });
      return true;
    }

    // 15. ACTIVITIES: GET/POST/DELETE /api/activities (Mobil va kompyuter foydalanuvchilari monitoringi)
    if (pathname === '/api/activities') {
      if (req.method === 'GET') {
        if (isDbConfigured()) {
          const { rows } = await query(
            'SELECT id, type, user_name AS user, role, details, created_at AS timestamp FROM activities ORDER BY created_at DESC LIMIT 200'
          );
          sendJson(res, 200, rows);
          return true;
        }
        sendJson(res, 200, []);
        return true;
      }

      if (req.method === 'POST') {
        const { type, user, details, role } = await readJsonBody(req);
        await logDbActivity(type || 'EVENT', user || 'Mehmon', details || '', role || 'user');
        sendJson(res, 200, { success: true });
        return true;
      }

      if (req.method === 'DELETE') {
        if (isDbConfigured()) {
          await query('DELETE FROM activities');
        }
        sendJson(res, 200, { success: true });
        return true;
      }
    }

    // 16. SONG REQUESTS: GET/POST /api/song-requests
    if (pathname === '/api/song-requests') {
      if (req.method === 'GET') {
        if (isDbConfigured()) {
          const { rows } = await query('SELECT * FROM song_requests ORDER BY created_at DESC');
          const mapped = rows.map((r) => ({
            id: r.id,
            userName: r.user_name,
            songTitle: r.song_title,
            artist: r.artist,
            comment: r.comment,
            votes: Number(r.votes) || 0,
            votedBy: Array.isArray(r.voters) ? r.voters : [],
            voters: Array.isArray(r.voters) ? r.voters : [],
            status: r.status || 'pending',
            adminNote: r.admin_note || null,
            adminRepliedAt: r.admin_replied_at,
            createdAt: r.created_at,
          }));
          sendJson(res, 200, mapped);
          return true;
        }
        sendJson(res, 200, readLocalJson(requestsFile));
        return true;
      }

      if (req.method === 'POST') {
        const reqData = await readJsonBody(req);
        if (isDbConfigured()) {
          if (reqData.action === 'vote') {
            const { rows } = await query('SELECT * FROM song_requests WHERE id = $1', [String(reqData.id)]);
            if (rows.length > 0) {
              const voters = Array.isArray(rows[0].voters) ? rows[0].voters : [];
              const voter = reqData.voterName || 'user';
              const hasVoted = voters.includes(voter);
              const nextVoters = hasVoted ? voters.filter((v) => v !== voter) : [...voters, voter];
              await query('UPDATE song_requests SET votes = $1, voters = $2::jsonb WHERE id = $3', [
                nextVoters.length,
                JSON.stringify(nextVoters),
                String(reqData.id),
              ]);
            }
          } else if (reqData.action === 'reply') {
            await query(
              'UPDATE song_requests SET status = $1, admin_note = $2, admin_replied_at = NOW() WHERE id = $3',
              [reqData.status || 'completed', reqData.adminNote || '', String(reqData.id)]
            );
          } else {
            const reqId = String(reqData.id || `req_${Date.now()}`);
            const voters = Array.isArray(reqData.votedBy) ? reqData.votedBy : [reqData.userName || 'Foydalanuvchi'];
            await query(
              `INSERT INTO song_requests (id, user_name, song_title, artist, comment, votes, voters, status)
               VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'pending')`,
              [
                reqId,
                reqData.userName || 'Foydalanuvchi',
                reqData.songTitle || 'Musiqa',
                reqData.artist || "Noma'lum",
                reqData.comment || '',
                voters.length,
                JSON.stringify(voters),
              ]
            );
          }
          const { rows } = await query('SELECT * FROM song_requests ORDER BY created_at DESC');
          sendJson(res, 200, { success: true, requests: rows });
          return true;
        }
      }
    }

    // 17. FEEDBACKS: GET/POST /api/feedbacks
    if (pathname === '/api/feedbacks') {
      if (req.method === 'GET') {
        if (isDbConfigured()) {
          const { rows } = await query('SELECT * FROM feedbacks ORDER BY created_at DESC');
          const mapped = rows.map((f) => ({
            id: f.id,
            userId: f.user_id,
            userName: f.user_name,
            subject: f.subject,
            message: f.message,
            status: f.status,
            adminReply: f.admin_reply,
            repliedAt: f.replied_at,
            createdAt: f.created_at,
          }));
          sendJson(res, 200, mapped);
          return true;
        }
        sendJson(res, 200, []);
        return true;
      }

      if (req.method === 'POST') {
        const fbData = await readJsonBody(req);
        if (isDbConfigured()) {
          if (fbData.action === 'reply') {
            await query(
              `UPDATE feedbacks SET status = 'replied', admin_reply = $1, replied_at = NOW() WHERE id = $2`,
              [fbData.adminReply || '', String(fbData.id)]
            );
          } else {
            const fbId = String(fbData.id || `fb_${Date.now()}`);
            await query(
              `INSERT INTO feedbacks (id, user_id, user_name, subject, message, status)
               VALUES ($1, $2, $3, $4, $5, 'pending')`,
              [
                fbId,
                fbData.userId || 'user',
                fbData.userName || 'Foydalanuvchi',
                fbData.subject || 'Fikr va Taklif',
                fbData.message || '',
              ]
            );
          }
          sendJson(res, 200, { success: true });
          return true;
        }
      }
    }

    sendJson(res, 404, { success: false, error: 'API endpoint topilmadi' });
    return true;
  } catch (err) {
    console.error(`API xatosi (${pathname}):`, err);
    sendJson(res, 500, { success: false, error: err.message });
    return true;
  }
}
