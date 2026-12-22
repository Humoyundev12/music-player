import axios from 'axios';

// Same-origin API (Vite dev/preview, Node server va Vercel Serverless bilan bir xil domen)
const RAW_URL = import.meta.env.VITE_CUSTOM_API_URL || '';
export const API_BASE_URL = RAW_URL.replace(/\/+$/, '');

// Axios instansiyasi
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
  },
});

// Chiroyli default cover rasmlar (agar backend cover mavjud bo'lmasa yoki xato bersa)
export const DEFAULT_COVERS = [
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1487180144351-b8472da7d491?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=600&auto=format&fit=crop&q=80',
];

// Media URL ni to'g'irlash (/api/media/..., /uploads/..., /data/... joriy domendan olinadi)
export const resolveMediaUrl = (url, fallbackType = 'audio', id = 0) => {
  if (!url) {
    if (fallbackType === 'cover') {
      const idx = Math.abs(Number(id) || 0) % DEFAULT_COVERS.length;
      return DEFAULT_COVERS[idx];
    }
    return '';
  }

  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('blob:') ||
    url.startsWith('data:')
  ) {
    return url;
  }

  const cleanPath = url.startsWith('/') ? url : `/${url}`;
  if (
    cleanPath.startsWith('/api/') ||
    cleanPath.startsWith('/uploads/') ||
    cleanPath.startsWith('/data/') ||
    cleanPath === '/logo.png'
  ) {
    return `${API_BASE_URL}${cleanPath}`;
  }

  return `${API_BASE_URL}${cleanPath}`;
};

// Ma'lumotlar bazasi holatini tekshirish
export const checkDbHealthApi = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/api/health`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, db: 'unreachable' };
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return { ok: false, db: 'static_only' };
    return await res.json();
  } catch {
    return { ok: false, db: 'offline' };
  }
};

// Qo'shiqlarni olish
export const fetchSongsApi = async () => {
  const response = await apiClient.get('/api/songs');
  return response.data;
};

// Janrlarni olish
export const fetchGenresApi = async () => {
  try {
    const response = await apiClient.get('/api/genres');
    return response.data;
  } catch {
    return ['Pop', 'Lo-Fi', 'Electronic', 'Rock', 'Jazz', 'Ethno', 'Chill'];
  }
};

// Qo'shiqni tinglash sonini oshirish
export const playSongApi = async (songId) => {
  try {
    const response = await apiClient.post(`/api/songs/${encodeURIComponent(songId)}/play`);
    return response.data;
  } catch (error) {
    console.warn('Play api xatoligi:', error?.message);
    return null;
  }
};

// Like bosish
export const toggleLikeApi = async (songId, liked = true) => {
  const response = await apiClient.post(`/api/songs/${encodeURIComponent(songId)}/like`, { liked });
  return response.data;
};

// Yangi qo'shiq qo'shish
export const addSongApi = async (songData) => {
  const response = await apiClient.post('/api/songs', songData);
  return response.data;
};

export default apiClient;
