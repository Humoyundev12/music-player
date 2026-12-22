// Foydalanuvchilar harakatlari, arizalar va email xabarlarini boshqarish xizmati
// Neon PostgreSQL (/api/activities) bilan real-vaqtda sinxronlashadi

const ACTIVITIES_KEY = 'music_app_activities_v3';
const REQUESTS_KEY = 'music_app_access_requests_v3';
const EMAILS_KEY = 'music_app_sent_emails_v3';
const CUSTOM_USERS_KEY = 'music_app_registered_users_v3';

export const getStoredActivities = () => {
  try {
    const raw = localStorage.getItem(ACTIVITIES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const fetchActivitiesFromServer = async () => {
  try {
    const res = await fetch('/api/activities', { cache: 'no-store' });
    if (!res.ok) return getStoredActivities();
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return getStoredActivities();
    const rows = await res.json();
    if (Array.isArray(rows)) {
      localStorage.setItem(ACTIVITIES_KEY, JSON.stringify(rows));
      window.dispatchEvent(new CustomEvent('music_app_activity_update'));
      return rows;
    }
  } catch {
    // offline fallback
  }
  return getStoredActivities();
};

export const logActivity = (type, user, details, role = 'user') => {
  const userName = typeof user === 'string' ? user : user?.name || user?.username || 'Mehmon';
  const userRole = (typeof user === 'object' && user?.role) || role;

  const newAct = {
    id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type,
    user: userName,
    role: userRole,
    details,
    timestamp: new Date().toISOString(),
  };

  try {
    const current = getStoredActivities();
    const updated = [newAct, ...current].slice(0, 200);
    localStorage.setItem(ACTIVITIES_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('music_app_activity_update', { detail: newAct }));
  } catch (e) {
    console.warn('Faoliyatni lokal qayd etishda xato:', e);
  }

  // Neon DB ga yuborish (boshqa qurilmalardagi Admin ko'rishi uchun)
  fetch('/api/activities', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, user: userName, details, role: userRole }),
  }).catch(() => {});

  return [newAct, ...getStoredActivities().filter((a) => a.id !== newAct.id)];
};

export const clearStoredActivities = async () => {
  localStorage.setItem(ACTIVITIES_KEY, JSON.stringify([]));
  window.dispatchEvent(new CustomEvent('music_app_activity_update'));
  try {
    await fetch('/api/activities', { method: 'DELETE' });
  } catch {}
};

// ============= ARIZALAR (REQUESTS) =============
export const getStoredRequests = () => {
  try {
    const raw = localStorage.getItem(REQUESTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const saveAccessRequest = (requestData) => {
  const current = getStoredRequests();
  const newReq = {
    id: `req_${Date.now()}`,
    firstName: requestData.firstName.trim(),
    lastName: requestData.lastName.trim(),
    birthYear: requestData.birthYear.trim(),
    email: requestData.email.trim().toLowerCase(),
    note: requestData.note || '',
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  const updated = [newReq, ...current];
  localStorage.setItem(REQUESTS_KEY, JSON.stringify(updated));
  logActivity(
    'REQUEST_SUBMITTED',
    `${newReq.firstName} ${newReq.lastName}`,
    `${newReq.email} orqali tizimga kirish uchun ariza yubordi`
  );
  window.dispatchEvent(new CustomEvent('music_app_requests_update'));
  return newReq;
};

// ============= YUBORILGAN EMAILLAR =============
export const getStoredEmails = () => {
  try {
    const raw = localStorage.getItem(EMAILS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const sendCredentialsEmail = ({ to, firstName, lastName, login, password }) => {
  const current = getStoredEmails();
  const newEmail = {
    id: `email_${Date.now()}`,
    to,
    subject: "HB Music tizimiga kirish ma'lumotlaringiz (Login & Parol)",
    firstName,
    lastName,
    login,
    password,
    sentAt: new Date().toISOString(),
    status: 'Yuborildi (Muvaffaqiyatli)',
  };
  const updated = [newEmail, ...current];
  localStorage.setItem(EMAILS_KEY, JSON.stringify(updated));
  logActivity('EMAIL_SENT', 'Admin (Humoyun)', `${to} manziliga login: "${login}" va parol yuborildi`, 'admin');
  window.dispatchEvent(new CustomEvent('music_app_emails_update', { detail: newEmail }));
  return newEmail;
};

// ============= FOYDALANUVCHILAR RO'YXATI =============
export const getCustomUsers = () => {
  try {
    const raw = localStorage.getItem(CUSTOM_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const saveCustomUser = (userData) => {
  const current = getCustomUsers();
  const existingIdx = current.findIndex(
    (u) =>
      u.username?.toLowerCase() === userData.username?.toLowerCase() ||
      (u.email && userData.email && u.email.toLowerCase() === userData.email.toLowerCase())
  );
  let updated;
  if (existingIdx >= 0) {
    updated = [...current];
    updated[existingIdx] = { ...updated[existingIdx], ...userData };
  } else {
    updated = [...current, userData];
  }
  localStorage.setItem(CUSTOM_USERS_KEY, JSON.stringify(updated));
  window.dispatchEvent(new CustomEvent('music_app_users_update'));
  return updated;
};
