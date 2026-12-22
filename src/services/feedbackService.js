// Foydalanuvchilar fikrlari, takliflari va admin javoblari servisi
// Neon PostgreSQL (/api/feedbacks va /api/song-requests) bilan sinxronlashadi

const FEEDBACK_STORAGE_KEY = 'hb_music_feedback_list_v2';
const SONG_REQUESTS_KEY = 'hb_music_song_requests_v2';
const SAVED_SONGS_KEY = 'hb_music_saved_song_ids_v2';

// 1. Fikrlar (Feedbacks) olish
export const getFeedbacks = () => {
  try {
    const raw = localStorage.getItem(FEEDBACK_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Feedbacklarni o'qishda xatolik:", e);
  }
  return [];
};

export const fetchFeedbacksFromServer = async () => {
  try {
    const res = await fetch('/api/feedbacks', { cache: 'no-store' });
    if (!res.ok) return getFeedbacks();
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return getFeedbacks();
    const data = await res.json();
    if (Array.isArray(data)) {
      localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(data));
      window.dispatchEvent(new Event('hb_feedback_updated'));
      return data;
    }
  } catch {}
  return getFeedbacks();
};

// 2. Yangi fikr / taklif yuborish
export const sendFeedback = ({ userId, userName, subject, message }) => {
  const current = getFeedbacks();
  const newFeedback = {
    id: `fb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    userId: userId || 'Mehmon',
    userName: userName || 'Foydalanuvchi',
    subject: subject?.trim() || 'Fikr va Taklif',
    message: message?.trim() || '',
    createdAt: new Date().toISOString(),
    status: 'pending',
    adminReply: null,
    repliedAt: null,
  };

  const updated = [newFeedback, ...current];
  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('hb_feedback_updated'));
  } catch (e) {
    console.error('Feedback saqlashda xatolik:', e);
  }

  fetch('/api/feedbacks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newFeedback),
  }).catch(() => {});

  return newFeedback;
};

// 3. Adminga fikrga javob qaytarish
export const replyToFeedback = (feedbackId, adminReply) => {
  const current = getFeedbacks();
  const updated = current.map((fb) => {
    if (fb.id === feedbackId) {
      return {
        ...fb,
        status: 'replied',
        adminReply: adminReply.trim(),
        repliedAt: new Date().toISOString(),
      };
    }
    return fb;
  });

  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('hb_feedback_updated'));
  } catch (e) {
    console.error('Admin javobini saqlashda xato:', e);
  }

  fetch('/api/feedbacks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reply', id: feedbackId, adminReply: adminReply.trim() }),
  }).catch(() => {});

  return true;
};

// 4. "Qaysi musiqani qo'shishimizni xohlaysiz" izohlarini olish
export const getSongRequests = () => {
  try {
    const raw = localStorage.getItem(SONG_REQUESTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Musiqa so'rovlarini o'qishda xatolik:", e);
  }
  return [];
};

// 5. Yangi musiqa taklif izohi qoldirish
export const addSongRequest = ({ userName, songTitle, artist, comment }) => {
  const current = getSongRequests();
  const newReq = {
    id: `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    userName: userName || 'Foydalanuvchi',
    songTitle: songTitle?.trim() || 'Musiqa nomi',
    artist: artist?.trim() || 'Ijrochi',
    comment: comment?.trim() || '',
    votes: 1,
    votedBy: [userName],
    status: 'pending',
    adminNote: null,
    createdAt: new Date().toISOString(),
  };

  const updated = [newReq, ...current];
  try {
    localStorage.setItem(SONG_REQUESTS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('hb_song_requests_updated'));
  } catch (e) {
    console.error("Musiqa so'rovini saqlashda xatolik:", e);
  }

  fetch('/api/song-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newReq),
  }).catch(() => {});

  return newReq;
};

// 6. Taklifga ovoz berish (Upvote)
export const toggleVoteSongRequest = (requestId, userName) => {
  const current = getSongRequests();
  const updated = current.map((item) => {
    if (item.id === requestId) {
      const voters = item.votedBy || [];
      const hasVoted = voters.includes(userName);
      const newVoters = hasVoted ? voters.filter((u) => u !== userName) : [...voters, userName];
      return {
        ...item,
        votes: Math.max(0, (item.votes || 0) + (hasVoted ? -1 : 1)),
        votedBy: newVoters,
      };
    }
    return item;
  });

  try {
    localStorage.setItem(SONG_REQUESTS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('hb_song_requests_updated'));
  } catch (e) {
    console.error('Ovoz berishda xato:', e);
  }

  fetch('/api/song-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'vote', id: requestId, voterName: userName }),
  }).catch(() => {});
};

// 7. Admin musiqa taklifiga status yoki javob berish
export const updateSongRequestStatus = (requestId, status, adminNote) => {
  const current = getSongRequests();
  const updated = current.map((item) => {
    if (item.id === requestId) {
      return {
        ...item,
        status: status || item.status,
        adminNote: adminNote !== undefined ? adminNote : item.adminNote,
      };
    }
    return item;
  });

  try {
    localStorage.setItem(SONG_REQUESTS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('hb_song_requests_updated'));
  } catch (e) {
    console.error('Musiqa taklifini yangilashda xato:', e);
  }

  fetch('/api/song-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reply', id: requestId, status, adminNote }),
  }).catch(() => {});
};

// 8. Saqlangan musiqalar
export const getSavedSongIds = () => {
  try {
    const raw = localStorage.getItem(SAVED_SONGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
};

export const toggleSaveSongId = (songId) => {
  const current = getSavedSongIds();
  const idStr = String(songId);
  const exists = current.includes(idStr);
  const updated = exists ? current.filter((id) => id !== idStr) : [...current, idStr];

  try {
    localStorage.setItem(SAVED_SONGS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('hb_saved_songs_updated'));
  } catch {}
  return !exists;
};
