import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Kompyuter va telefon o'rtasida barcha musiqalar, rasmlar va fikrlarni real-vaqtda sinxronizatsiya qiluvchi server plagini
function serverStoragePlugin() {
  const dataDir = path.resolve(__dirname, 'public/data');
  const uploadsDir = path.resolve(__dirname, 'public/uploads');
  const songsFile = path.resolve(dataDir, 'songs.json');
  const requestsFile = path.resolve(dataDir, 'requests.json');
  const feedbacksFile = path.resolve(dataDir, 'feedbacks.json');

  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  if (!fs.existsSync(songsFile)) fs.writeFileSync(songsFile, JSON.stringify([], null, 2));
  if (!fs.existsSync(requestsFile)) fs.writeFileSync(requestsFile, JSON.stringify([], null, 2));
  if (!fs.existsSync(feedbacksFile)) fs.writeFileSync(feedbacksFile, JSON.stringify([], null, 2));

  const readJson = (file) => {
    try {
      if (!fs.existsSync(file)) return [];
      const content = fs.readFileSync(file, 'utf-8');
      return JSON.parse(content || '[]');
    } catch {
      return [];
    }
  };

  const writeJson = (file, data) => {
    try {
      fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    } catch (e) {
      console.error('Faylga yozishda xato:', e);
    }
  };

  // Base64 ma'lumotni diskdagi haqiqiy faylga saqlab, statik URL qaytarish
  const saveBase64Media = (base64Data, prefix = 'media', ext = '.mp3') => {
    if (!base64Data || typeof base64Data !== 'string') return '';
    if (!base64Data.startsWith('data:')) return base64Data; // allaqachon URL

    try {
      const parts = base64Data.split(';base64,');
      if (parts.length < 2) return base64Data;

      const mime = parts[0].replace('data:', '');
      let detectedExt = ext;
      if (mime.includes('audio/mp3') || mime.includes('audio/mpeg')) detectedExt = '.mp3';
      else if (mime.includes('audio/wav')) detectedExt = '.wav';
      else if (mime.includes('audio/ogg')) detectedExt = '.ogg';
      else if (mime.includes('audio/m4a') || mime.includes('audio/mp4') || mime.includes('audio/x-m4a')) detectedExt = '.m4a';
      else if (mime.includes('image/jpeg') || mime.includes('image/jpg')) detectedExt = '.jpg';
      else if (mime.includes('image/png')) detectedExt = '.png';
      else if (mime.includes('image/webp')) detectedExt = '.webp';

      const fileName = `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}${detectedExt}`;
      const filePath = path.join(uploadsDir, fileName);
      const buffer = Buffer.from(parts[1], 'base64');
      fs.writeFileSync(filePath, buffer);
      return `/uploads/${fileName}`;
    } catch (err) {
      console.error('Base64 saqlashda xato:', err);
      return base64Data;
    }
  };

  return {
    name: 'server-storage-sync-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
        const pathname = url.pathname;

        // CORS sarlavhalari (Mobil va kompyuter uchun)
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        // 1. GET /api/songs - Barcha qurilmalarga musiqalarni yuborish
        if (pathname === '/api/songs' && req.method === 'GET') {
          const songs = readJson(songsFile);
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(JSON.stringify(songs));
          return;
        }

        // 2. POST /api/songs - Yangi musiqa qo'shish (Kompyuterdan qo'shilsa telefonda darhol chiqadi)
        if (pathname === '/api/songs' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const newSong = JSON.parse(body || '{}');
              const songs = readJson(songsFile);

              // Audio base64 bo'lsa server fayliga o'girish
              if (newSong.audio_url && newSong.audio_url.startsWith('data:')) {
                newSong.audio_url = saveBase64Media(newSong.audio_url, 'audio', '.mp3');
              }
              // Cover base64 bo'lsa server fayliga o'girish
              if (newSong.cover_url && newSong.cover_url.startsWith('data:')) {
                newSong.cover_url = saveBase64Media(newSong.cover_url, 'cover', '.jpg');
              }

              // ID tekshirish
              if (!newSong.id) {
                newSong.id = `song_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
              }

              // Ro'yxatga qo'shish
              const existingIndex = songs.findIndex((s) => String(s.id) === String(newSong.id));
              if (existingIndex >= 0) {
                songs[existingIndex] = { ...songs[existingIndex], ...newSong };
              } else {
                songs.unshift(newSong);
              }

              writeJson(songsFile, songs);

              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, song: newSong, total: songs.length }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        // 3. DELETE /api/songs - Qo'shiqni o'chirish
        if (pathname === '/api/songs' && req.method === 'DELETE') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const { id } = JSON.parse(body || '{}');
              const songId = id || url.searchParams.get('id');
              let songs = readJson(songsFile);
              songs = songs.filter((s) => String(s.id) !== String(songId));
              writeJson(songsFile, songs);

              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, deletedId: songId, total: songs.length }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        // 4. POST /api/upload - Audio yoki rasm faylini serverga yuklash
        if (pathname === '/api/upload' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const { name, data, type } = JSON.parse(body || '{}');
              const prefix = type === 'image' ? 'cover' : 'audio';
              const fileUrl = saveBase64Media(data, prefix);

              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, url: fileUrl }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        // 5. GET /api/song-requests - Qo'shiq takliflari
        if (pathname === '/api/song-requests' && req.method === 'GET') {
          const reqs = readJson(requestsFile);
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(JSON.stringify(reqs));
          return;
        }

        // 6. POST /api/song-requests - Yangi qo'shiq taklifi yoki ovoz berish
        if (pathname === '/api/song-requests' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const reqData = JSON.parse(body || '{}');
              let reqs = readJson(requestsFile);

              if (reqData.action === 'vote') {
                reqs = reqs.map((r) => {
                  if (String(r.id) === String(reqData.id)) {
                    const voter = reqData.voterName || 'user';
                    const hasVoted = r.voters?.includes(voter);
                    const newVoters = hasVoted
                      ? (r.voters || []).filter((v) => v !== voter)
                      : [...(r.voters || []), voter];
                    return { ...r, votes: newVoters.length, voters: newVoters };
                  }
                  return r;
                });
              } else if (reqData.action === 'reply') {
                reqs = reqs.map((r) => {
                  if (String(r.id) === String(reqData.id)) {
                    return {
                      ...r,
                      status: reqData.status || 'completed',
                      adminNote: reqData.adminNote || '',
                      adminRepliedAt: new Date().toISOString(),
                    };
                  }
                  return r;
                });
              } else {
                reqs.unshift(reqData);
              }

              writeJson(requestsFile, reqs);
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, requests: reqs }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  server: {
    host: true, // 0.0.0.0 barcha tarmoq interfeyslariga ulanadi (telefon, planshet, kompyuter)
    port: 5173,
  },
  plugins: [
    react(),
    tailwindcss(),
    serverStoragePlugin(),
  ],
});
