import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// .env faylini o'qish (Vite config yoki Node server yuklanishidan oldin ham ishlashi uchun)
function loadEnvFile() {
  try {
    const envPath = path.join(rootDir, '.env');
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('.env oqishda xatolik:', err.message);
  }
}

loadEnvFile();

// Agar hosting muhitida DATABASE_URL berilmagan bo'lsa, default Neon ulanishini tekshirish
const connectionString =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.NEON_DATABASE_URL ||
  '';

let pool = null;
if (connectionString) {
  // pg v8/libpq SSL ogohlantirishini oldini olish uchun sslmode moslash
  pool = new Pool({
    connectionString,
    ssl: {
      rejectUnauthorized: false,
    },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });

  pool.on('error', (err) => {
    console.error('PostgreSQL pool xatosi:', err.message);
  });
}

let initPromise = null;

export function isDbConfigured() {
  return !!pool;
}

export async function query(text, params = []) {
  if (!pool) {
    throw new Error('DATABASE_URL sozlanmagan');
  }
  await ensureDbInitialized();
  return pool.query(text, params);
}

export async function ensureDbInitialized() {
  if (!pool) return false;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      // 1. Foydalanuvchilar jadvali
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          username TEXT UNIQUE NOT NULL,
          password TEXT NOT NULL,
          phone TEXT UNIQUE,
          email TEXT,
          role TEXT NOT NULL DEFAULT 'user',
          name TEXT NOT NULL,
          display_name TEXT,
          avatar TEXT,
          title TEXT DEFAULT 'Foydalanuvchi',
          bio TEXT DEFAULT '',
          birth_year TEXT,
          followers INTEGER DEFAULT 0,
          following INTEGER DEFAULT 0,
          posts_count INTEGER DEFAULT 0,
          highlights JSONB DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // 2. SMS OTP kodlari jadvali
      await pool.query(`
        CREATE TABLE IF NOT EXISTS otp_codes (
          id SERIAL PRIMARY KEY,
          phone TEXT NOT NULL,
          code TEXT NOT NULL,
          purpose TEXT NOT NULL DEFAULT 'register',
          name TEXT,
          attempts INTEGER DEFAULT 0,
          verified BOOLEAN DEFAULT FALSE,
          delivery_status TEXT DEFAULT 'pending',
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_otp_phone_created ON otp_codes (phone, created_at DESC);
      `);

      // 3. Media fayllar jadvali (Audio MP3 va Cover rasmlar barcha qurilmalar uchun bazada saqlanadi)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS media_files (
          id TEXT PRIMARY KEY,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          data BYTEA NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // 4. Qo'shiqlar jadvali
      await pool.query(`
        CREATE TABLE IF NOT EXISTS songs (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          artist TEXT NOT NULL,
          genre TEXT DEFAULT 'Pop',
          language TEXT DEFAULT 'uz',
          has_translation BOOLEAN DEFAULT FALSE,
          is_trending BOOLEAN DEFAULT FALSE,
          lyrics JSONB DEFAULT '[]'::jsonb,
          summary TEXT DEFAULT '',
          audio_url TEXT NOT NULL,
          cover_url TEXT,
          plays INTEGER DEFAULT 0,
          likes INTEGER DEFAULT 0,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // 5. Qo'shiq takliflari jadvali
      await pool.query(`
        CREATE TABLE IF NOT EXISTS song_requests (
          id TEXT PRIMARY KEY,
          user_name TEXT,
          song_title TEXT NOT NULL,
          artist TEXT,
          comment TEXT,
          votes INTEGER DEFAULT 0,
          voters JSONB DEFAULT '[]'::jsonb,
          status TEXT DEFAULT 'pending',
          admin_note TEXT DEFAULT '',
          admin_replied_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // 6. Foydalanuvchi fikrlari va admin javoblari jadvali
      await pool.query(`
        CREATE TABLE IF NOT EXISTS feedbacks (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          user_name TEXT NOT NULL,
          subject TEXT,
          message TEXT NOT NULL,
          status TEXT DEFAULT 'pending',
          admin_reply TEXT,
          replied_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // 7. Faoliyat monitoring jurnali
      await pool.query(`
        CREATE TABLE IF NOT EXISTS activities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          user_name TEXT NOT NULL,
          role TEXT DEFAULT 'user',
          details TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // 8. Standart Admin va Foydalanuvchilarni bazaga joylash
      await pool.query(`
        INSERT INTO users (username, password, role, name, display_name, avatar, title, bio, followers, following, posts_count, highlights)
        VALUES
          (
            'Humoyun',
            'Humoyun12',
            'admin',
            'Humoyun Biymirzayev',
            'biymirzayev.012',
            'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80',
            'Bosh Administrator',
            '🎵 Musiqa olami admini • HB Music Pro • (@moxirvich_7)2',
            94,
            44,
            12,
            '[{"id":"hl-1","title":"Futbol","emoji":"⚽"},{"id":"hl-2","title":"543","emoji":"🔥"},{"id":"hl-3","title":"Sertifikat","emoji":"🎓"}]'::jsonb
          ),
          (
            'Muhammad',
            'Muhammad02',
            'user',
            'Muhammad',
            'muhammad_02',
            'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=400&auto=format&fit=crop&q=80',
            'Foydalanuvchi',
            'Sevgan musiqalarimni tinglayman 🎧 • HB Music a''zosi',
            120,
            75,
            4,
            '[{"id":"hl-1","title":"Top Hits","emoji":"🎧"},{"id":"hl-2","title":"Mening playlistim","emoji":"✨"}]'::jsonb
          )
        ON CONFLICT (username) DO NOTHING;
      `);

      // 9. Agar songs jadvali bo'sh bo'lsa, public/data/songs.json dan import qilish
      const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM songs');
      if (countRows[0]?.cnt === 0) {
        const songsFile = path.join(rootDir, 'public/data/songs.json');
        if (fs.existsSync(songsFile)) {
          try {
            const localSongs = JSON.parse(fs.readFileSync(songsFile, 'utf-8') || '[]');
            for (const s of localSongs) {
              await pool.query(
                `INSERT INTO songs (id, title, artist, genre, language, has_translation, is_trending, lyrics, summary, audio_url, cover_url, plays, likes, created_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14)
                 ON CONFLICT (id) DO NOTHING`,
                [
                  String(s.id),
                  s.title || 'Nomsiz tarona',
                  s.artist || "Noma'lum",
                  s.genre || 'Pop',
                  s.language || 'uz',
                  !!s.hasTranslation,
                  !!s.isTrending,
                  JSON.stringify(s.lyrics || []),
                  s.summary || '',
                  s.audio_url || '',
                  s.cover_url || '',
                  Number(s.plays) || 0,
                  Number(s.likes) || 0,
                  s.created_at || new Date().toISOString(),
                ]
              );
            }
          } catch (seedErr) {
            console.warn('Initial songs import xatosi:', seedErr.message);
          }
        }
      }

      // 10. Agar public/uploads ichida fayllar bo'lsa va media_files da yo'q bo'lsa, bazaga ham nusxalash (bulutli serverlarda ham ishlashi uchun)
      const uploadsDir = path.join(rootDir, 'public/uploads');
      if (fs.existsSync(uploadsDir)) {
        try {
          const files = fs.readdirSync(uploadsDir);
          for (const fname of files) {
            const fpath = path.join(uploadsDir, fname);
            if (!fs.statSync(fpath).isFile()) continue;
            const ext = path.extname(fname).toLowerCase();
            const mime =
              ext === '.mp3'
                ? 'audio/mpeg'
                : ext === '.wav'
                ? 'audio/wav'
                : ext === '.m4a'
                ? 'audio/mp4'
                : ext === '.ogg'
                ? 'audio/ogg'
                : ext === '.png'
                ? 'image/png'
                : ext === '.webp'
                ? 'image/webp'
                : 'image/jpeg';
            const existsRes = await pool.query('SELECT id FROM media_files WHERE id = $1', [fname]);
            if (existsRes.rows.length === 0) {
              const buf = fs.readFileSync(fpath);
              await pool.query(
                'INSERT INTO media_files (id, mime_type, size_bytes, data) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
                [fname, mime, buf.length, buf]
              );
            }
          }
        } catch (uploadSeedErr) {
          console.warn('Uploads sync xatosi:', uploadSeedErr.message);
        }
      }

      return true;
    } catch (err) {
      console.error('❌ Neon PostgreSQL init xatosi:', err.message);
      initPromise = null;
      throw err;
    }
  })();

  return initPromise;
}

export function mapSongRow(row) {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    genre: row.genre,
    language: row.language,
    hasTranslation: !!row.has_translation,
    isTrending: !!row.is_trending,
    lyrics: Array.isArray(row.lyrics) ? row.lyrics : [],
    summary: row.summary || '',
    audio_url: row.audio_url,
    cover_url: row.cover_url,
    plays: Number(row.plays) || 0,
    likes: Number(row.likes) || 0,
    liked: false,
    created_at: row.created_at,
  };
}

export function mapUserRow(row) {
  return {
    id: row.id,
    username: row.username,
    phone: row.phone,
    email: row.email,
    role: row.role,
    name: row.name,
    displayName: row.display_name || row.username,
    avatar:
      row.avatar ||
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80',
    title: row.title || (row.role === 'admin' ? 'Bosh Administrator' : 'Foydalanuvchi'),
    bio: row.bio || '',
    birthYear: row.birth_year || '',
    followers: Number(row.followers) || 0,
    following: Number(row.following) || 0,
    postsCount: Number(row.posts_count) || 0,
    highlights: Array.isArray(row.highlights) ? row.highlights : [],
    createdAt: row.created_at,
  };
}
