import { useState, useEffect, useCallback, useMemo } from 'react';
import { DEFAULT_COVERS } from '../services/api';
import { INITIAL_SONGS_COLLECTION } from '../data/songsData';
import {
  saveMediaToDB,
  getMediaFromDB,
  deleteMediaFromDB,
  readFileAsDataURL,
} from '../services/audioStorage';

const SONGS_LIBRARY_KEY = 'hb_music_songs_v7';
const LIKED_STORAGE_KEY = 'hb_music_liked_ids_v7';

export const useSongs = () => {
  const [genres, setGenres] = useState([
    'All',
    'Pop',
    'Rock',
    'Electronic',
    'Hip-Hop',
    'Lo-Fi',
    'Ethno',
    'Chill',
    'Folk',
    'Klassik',
  ]);

  // Qo'shiqlar ro'yxati (Kompyuter va telefon o'rtasida umumiy server orqali sinxronlashadi)
  const [songsList, setSongsList] = useState(() => {
    try {
      const saved = localStorage.getItem(SONGS_LIBRARY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn("Lokal musiqalarni o'qishda xatolik:", e);
    }
    return INITIAL_SONGS_COLLECTION; // []
  });

  const [likedIds, setLikedIds] = useState(() => {
    try {
      const saved = localStorage.getItem(LIKED_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Qidiruv va filtrlar
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [showOnlyLiked, setShowOnlyLiked] = useState(false);
  const [showOnlyTrending, setShowOnlyTrending] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('All');

  // Server (kompyuter) bilan telefon o'rtasida musiqalarni sinxronlashtirish
  const syncWithServer = useCallback(async () => {
    try {
      const res = await fetch('/api/songs', { cache: 'no-store' });
      if (res.ok) {
        const serverSongs = await res.json();
        if (Array.isArray(serverSongs)) {
          setSongsList((prev) => {
            // Agar serverdagi ro'yxat farq qilsa yangilash
            const prevStr = prev.map((s) => s.id + (s.audio_url || '')).join('|');
            const newStr = serverSongs.map((s) => s.id + (s.audio_url || '')).join('|');
            if (prevStr !== newStr || prev.length !== serverSongs.length) {
              try {
                localStorage.setItem(SONGS_LIBRARY_KEY, JSON.stringify(serverSongs));
              } catch {}
              return serverSongs;
            }
            return prev;
          });
        }
      }
    } catch (err) {
      // Offline yoki tarmoq xatosi bo'lsa lokal holat qoladi
    }
  }, []);

  // Sahifa yuklanganda va davriy (har 3 soniyada) serverdan yangi qo'shiqlarni olish
  useEffect(() => {
    syncWithServer();

    const interval = setInterval(() => {
      syncWithServer();
    }, 3500);

    const handleFocus = () => syncWithServer();
    window.addEventListener('focus', handleFocus);
    window.addEventListener('hb_songs_library_updated', syncWithServer);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('hb_songs_library_updated', syncWithServer);
    };
  }, [syncWithServer]);

  // LocalStorage ga sinxronizatsiya
  const persistSongs = useCallback((updatedList) => {
    setSongsList(updatedList);
    try {
      localStorage.setItem(SONGS_LIBRARY_KEY, JSON.stringify(updatedList));
      window.dispatchEvent(new Event('hb_songs_library_updated'));
    } catch (e) {
      console.error("Musiqalarni saqlashda xato:", e);
    }
  }, []);

  // Liked IDs saqlash
  useEffect(() => {
    try {
      localStorage.setItem(LIKED_STORAGE_KEY, JSON.stringify(likedIds));
    } catch (e) {}
  }, [likedIds]);

  // Janrlar ro'yxatini dinamik yangilash
  useEffect(() => {
    const all = new Set([
      'All',
      'Pop',
      'Rock',
      'Electronic',
      'Hip-Hop',
      'Lo-Fi',
      'Ethno',
      'Chill',
      'Folk',
      'Klassik',
    ]);
    songsList.forEach((s) => {
      if (s.genre) all.add(s.genre);
    });
    setGenres(Array.from(all));
  }, [songsList]);

  // Like bosish
  const toggleLike = useCallback(
    (songId) => {
      const idStr = String(songId);
      const isCurrentlyLiked = likedIds.includes(idStr);

      const nextLikedIds = isCurrentlyLiked
        ? likedIds.filter((id) => id !== idStr)
        : [...likedIds, idStr];
      setLikedIds(nextLikedIds);

      const updated = songsList.map((s) => {
        if (String(s.id) === idStr) {
          const currentLikes = Number(s.likes) || 0;
          return {
            ...s,
            liked: !isCurrentlyLiked,
            likes: isCurrentlyLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1,
          };
        }
        return s;
      });

      persistSongs(updated);
    },
    [likedIds, songsList, persistSongs]
  );

  // Yangi musiqa qo'shish (Kompyuterdan yuklansa server orqali telefonda ham ko'rinadi)
  const addSong = useCallback(
    async (newSongData) => {
      const songId = `song_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      // ✅ AddSongModal allaqachon /api/upload orqali yuklagan — to'g'ridan URL ishlatiladi
      let finalAudioUrl = newSongData.audio_url || '';
      let finalCoverUrl = newSongData.cover_url || DEFAULT_COVERS[0];

      // Agar hali ham fayl kelsa (fallback): base64 ga o'girish
      if (newSongData.audioFile) {
        try {
          await saveMediaToDB(`audio_${songId}`, newSongData.audioFile);
          const base64Audio = await readFileAsDataURL(newSongData.audioFile);
          finalAudioUrl = base64Audio;
        } catch (e) {
          console.warn("Audio faylni o'qishda xato:", e);
        }
      }

      // Cover fayl fallback
      if (newSongData.coverFile) {
        try {
          await saveMediaToDB(`cover_${songId}`, newSongData.coverFile);
          const base64Cover = await readFileAsDataURL(newSongData.coverFile);
          finalCoverUrl = base64Cover;
        } catch (e) {
          console.warn("Cover rasmni o'qishda xato:", e);
        }
      }

      const songPayload = {
        id: songId,
        title: newSongData.title?.trim() || "Nomsiz tarona",
        artist: newSongData.artist?.trim() || "Noma'lum ijrochi",
        genre: newSongData.genre || 'Pop',
        language: newSongData.language || 'uz',
        hasTranslation: !!newSongData.hasTranslation,
        lyrics: newSongData.lyrics || [],
        summary: newSongData.summary?.trim() || '',
        audio_url: finalAudioUrl,
        cover_url: finalCoverUrl,
        plays: 0,
        likes: 0,
        liked: false,
        created_at: new Date().toISOString(),
      };

      // Serverga (kompyuter serveriga) yuborish
      try {
        const response = await fetch('/api/songs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(songPayload),
        });

        if (response.ok) {
          const resData = await response.json();
          if (resData.success && resData.song) {
            const serverSavedSong = resData.song;
            const updated = [serverSavedSong, ...songsList.filter((s) => s.id !== songId)];
            persistSongs(updated);
            return serverSavedSong;
          }
        }
      } catch (err) {
        console.warn("Serverga saqlashda xato, lokal saqlanmoqda:", err);
      }

      // Agar server ulanmasa, lokal saqlash
      const updated = [songPayload, ...songsList];
      persistSongs(updated);
      return songPayload;
    },
    [songsList, persistSongs]
  );

  // Qo'shiqni o'chirish (Serverdan va barcha qurilmalardan to'liq o'chadi)
  const deleteSong = useCallback(
    async (songId) => {
      const idStr = String(songId);
      const updated = songsList.filter((s) => String(s.id) !== idStr);
      persistSongs(updated);

      try {
        await fetch('/api/songs', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: idStr }),
        });
      } catch (e) {}

      // IndexedDB dan ham o'chirish
      await deleteMediaFromDB(`audio_${idStr}`);
      await deleteMediaFromDB(`cover_${idStr}`);
    },
    [songsList, persistSongs]
  );

  // Filtrlangan qo'shiqlar
  const filteredSongs = useMemo(() => {
    let list = songsList.map((s) => ({
      ...s,
      liked: likedIds.includes(String(s.id)) || !!s.liked,
    }));

    // Qidiruv
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (s) =>
          s.title?.toLowerCase().includes(q) ||
          s.artist?.toLowerCase().includes(q) ||
          s.genre?.toLowerCase().includes(q)
      );
    }

    // Janr filtri
    if (selectedGenre !== 'All') {
      list = list.filter((s) => s.genre?.toLowerCase() === selectedGenre.toLowerCase());
    }

    // Til filtri
    if (selectedLanguage !== 'All') {
      if (selectedLanguage === 'hasTranslation') {
        list = list.filter((s) => s.hasTranslation || (s.language && s.language !== 'uz'));
      } else {
        list = list.filter((s) => s.language === selectedLanguage);
      }
    }

    // Sevimlilar
    if (showOnlyLiked) {
      list = list.filter((s) => s.liked);
    }

    // Trenddagi
    if (showOnlyTrending) {
      list = list.filter((s) => s.isTrending || Number(s.plays) >= 900);
    }

    return list;
  }, [
    songsList,
    likedIds,
    searchQuery,
    selectedGenre,
    selectedLanguage,
    showOnlyLiked,
    showOnlyTrending,
  ]);

  return {
    songs: songsList,
    filteredSongs,
    genres,
    loading,
    error,
    searchQuery,
    setSearchQuery,
    selectedGenre,
    setSelectedGenre,
    selectedLanguage,
    setSelectedLanguage,
    showOnlyLiked,
    setShowOnlyLiked,
    showOnlyTrending,
    setShowOnlyTrending,
    likedCount: likedIds.length,
    toggleLike,
    addSong,
    deleteSong,
    reloadSongs: syncWithServer,
  };
};

export default useSongs;
