// IndexedDB va DataURL yordamida audio va cover fayllarini brauzerda to'liq saqlash
// Kompyuterda ham, telefonda ham fayllar sahifa yangilansa yoki browser yopilsa ham yo'qolmaydi

const DB_NAME = 'hb_music_media_db_v5';
const DB_VERSION = 1;
const STORE_NAME = 'media_store';

const openDB = () => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error("IndexedDB mavjud emas"));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

// Faylni IndexedDB ga saqlash
export const saveMediaToDB = async (key, fileOrBlob) => {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(fileOrBlob, key);

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn("IndexedDB ga saqlashda ogohlantirish:", err);
    return false;
  }
};

// Faylni IndexedDB dan olish
export const getMediaFromDB = async (key) => {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(key);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn("IndexedDB dan olishda ogohlantirish:", err);
    return null;
  }
};

// Faylni IndexedDB dan o'chirish
export const deleteMediaFromDB = async (key) => {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.delete(key);

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn("IndexedDB dan o'chirishda ogohlantirish:", err);
    return false;
  }
};

// Blob yoki File ni DataURL (Base64) ga o'girish yordamchisi
export const readFileAsDataURL = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Faylni o'qishda xatolik"));
    reader.readAsDataURL(file);
  });
};
