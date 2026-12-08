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

const serializeForCompare = (list) =>
  list
    .map((s) =>
      [
        s.id,
        s.title,
        s.artist,
        s.genre,
        s.language,
        s.audio_url,
        s.cover_url,
        s.plays || 0,
        s.likes || 0,
        !!s.isTrending,
        s.lyrics?.length || 0,
      ].join('::')
    )
    .join('|');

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
    return INITIAL_SONGS_COLLECTION;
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
    const fetchJsonList = async (url) => {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json') && !url.endsWith('.json')) {
        // Ba'zan SPA fallback index.html qaytarishi mumkin
        const text = await res.text();
        if (!text.trim().startsWith('[') && !text.trim().startsWith('{')) return null;
        return JSON.parse(text);
      }
      return res.json();
    };

    try {
      let serverSongs = null;
      let isStaticFallback = false;
      try {
        serverSongs = await fetchJsonList('/api/songs');
      } catch {
        serverSongs = null;
      }

      // Fallback: statik build uchun /data/songs.json
      if (!Array.isArray(serverSongs)) {
        try {
          serverSongs = await fetchJsonList('/data/songs.json');
          isStaticFallback = true;
        } catch {
          serverSongs = null;
        }
      }

      if (Array.isArray(serverSongs)) {
        setSongsList((prev) => {
          const localOnly = isStaticFallback
            ? prev.filter((s) => s.isLocalOnly && !serverSongs.some((sv) => String(sv.id) === String(s.id)))
            : [];
          const merged = [...localOnly, ...serverSongs];
          if (serializeForCompare(prev) !== serializeForCompare(merged) || prev.length !== merged.length) {
            try {
              const safe = merged.map((s) => ({
                ...s,
                audio_url: s.hasLocalAudio && s.audio_url?.startsWith('blob:') ? '' : s.audio_url,
                cover_url: s.hasLocalCover && s.cover_url?.startsWith('blob:') ? '' : s.cover_url,
              }));
              localStorage.setItem(SONGS_LIBRARY_KEY, JSON.stringify(safe));
            } catch {}
            return merged;
          }
          return prev;
        });
      }
    } catch (err) {
      // Offline yoki tarmoq xatosi bo'lsa lokal holat qoladi
    }
  }, []);

  // Sahifa yuklanganda, telefon/tabga qaytganda va har 2.5 soniyada serverdan yangi qo'shiqlarni olish
  useEffect(() => {
    syncWithServer();

    const interval = setInterval(() => {
      syncWithServer();
    }, 2500);

    const handleFocus = () => syncWithServer();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncWithServer();
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('hb_songs_library_updated', syncWithServer);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('hb_songs_library_updated', syncWithServer);
    };
  }, [syncWithServer]);

  // LocalStorage ga sinxronizatsiya (functional state update bilan, katta dataURL larni xavfsiz tozalab)
  const persistSongs = useCallback((updaterOrList) => {
    setSongsList((prev) => {
      const next = typeof updaterOrList === 'function' ? updaterOrList(prev) : updaterOrList;
      try {
        const safeForStorage = next.map((s) => ({
          ...s,
          audio_url: s.hasLocalAudio && s.audio_url?.startsWith('blob:') ? '' : s.audio_url,
          cover_url: s.hasLocalCover && s.cover_url?.startsWith('blob:') ? '' : s.cover_url,
        }));
        localStorage.setItem(SONGS_LIBRARY_KEY, JSON.stringify(safeForStorage));
        window.dispatchEvent(new Event('hb_songs_library_updated'));
      } catch (e) {
        console.error("Musiqalarni saqlashda xato:", e);
      }
      return next;
    });
  }, []);

  // IndexedDB da saqlangan lokal fayllarni qayta tiklash
  useEffect(() => {
    let active = true;
    const restoreLocalMedia = async () => {
      const needsRestore = songsList.some((s) => (s.hasLocalAudio && !s.audio_url) || (s.hasLocalCover && !s.cover_url));
      if (!needsRestore) return;

      const updated = await Promise.all(
        songsList.map(async (song) => {
          let audioUrl = song.audio_url;
          let coverUrl = song.cover_url;
          if (song.hasLocalAudio && (!audioUrl || audioUrl.startsWith('blob:'))) {
            const blob = await getMediaFromDB(`audio_${song.id}`);
            if (blob) audioUrl = URL.createObjectURL(blob);
          }
          if (song.hasLocalCover && (!coverUrl || coverUrl.startsWith('blob:'))) {
            const blob = await getMediaFromDB(`cover_${song.id}`);
            if (blob) coverUrl = URL.createObjectURL(blob);
          }
          return { ...song, audio_url: audioUrl, cover_url: coverUrl };
        })
      );

      if (active) {
        setSongsList(updated);
      }
    };
    restoreLocalMedia();
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

      persistSongs((prev) =>
        prev.map((s) => {
          if (String(s.id) === idStr) {
            const currentLikes = Number(s.likes) || 0;
            return {
              ...s,
              liked: !isCurrentlyLiked,
              likes: isCurrentlyLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1,
            };
          }
          return s;
        })
      );
    },
    [likedIds, persistSongs]
  );

  // Yangi musiqa qo'shish (Kompyuterdan yuklansa server orqali telefonda va barcha foydalanuvchilarda ko'rinadi)
  const addSong = useCallback(
    async (newSongData) => {
      const songId = `song_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      let finalAudioUrl = newSongData.audio_url || '';
      let finalCoverUrl = newSongData.cover_url || DEFAULT_COVERS[0];
      let hasLocalAudio = false;
      let hasLocalCover = false;

      if (newSongData.audioFile) {
        try {
          await saveMediaToDB(`audio_${songId}`, newSongData.audioFile);
          hasLocalAudio = true;
          if (!finalAudioUrl) {
            finalAudioUrl = await readFileAsDataURL(newSongData.audioFile);
          }
        } catch (e) {
          console.warn("Audio faylni IndexedDB ga saqlashda xato:", e);
        }
      }

      if (newSongData.coverFile) {
        try {
          await saveMediaToDB(`cover_${songId}`, newSongData.coverFile);
          hasLocalCover = true;
          if (!finalCoverUrl) {
            finalCoverUrl = await readFileAsDataURL(newSongData.coverFile);
          }
        } catch (e) {
          console.warn("Cover rasmni IndexedDB ga saqlashda xato:", e);
        }
      }

      const songPayload = {
        id: songId,
        title: newSongData.title?.trim() || "Nomsiz tarona",
        artist: newSongData.artist?.trim() || "Noma'lum ijrochi",
        genre: newSongData.genre || 'Pop',
        language: newSongData.language || 'uz',
        hasTranslation: !!newSongData.hasTranslation,
        isTrending: !!newSongData.isTrending,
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
            persistSongs((prev) => [
              serverSavedSong,
              ...prev.filter((s) => String(s.id) !== String(serverSavedSong.id)),
            ]);
            await syncWithServer();
            return serverSavedSong;
          }
        }
      } catch (err) {
        console.warn("Serverga saqlashda xato, lokal saqlanmoqda:", err);
      }

      // Agar server ulanmasa (statik hosting / offline), katta base64 o'rniga IndexedDB blob ishlatish
      const localFallbackSong = {
        ...songPayload,
        isLocalOnly: true,
        hasLocalAudio: hasLocalAudio || !!newSongData.audioFile,
        hasLocalCover: hasLocalCover || !!newSongData.coverFile,
        audio_url: newSongData.audioFile ? URL.createObjectURL(newSongData.audioFile) : finalAudioUrl,
        cover_url: newSongData.coverFile ? URL.createObjectURL(newSongData.coverFile) : finalCoverUrl,
      };
      persistSongs((prev) => [localFallbackSong, ...prev]);
      return localFallbackSong;
    },
    [persistSongs, syncWithServer]
  );

  // Qo'shiqni o'chirish (Serverdan va barcha qurilmalardan to'liq o'chadi)
  const deleteSong = useCallback(
    async (songId) => {
      const idStr = String(songId);
      persistSongs((prev) => prev.filter((s) => String(s.id) !== idStr));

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
    [persistSongs]
  );

  // Barcha musiqalarga like holatini biriktirish
  const songsWithLikes = useMemo(
    () =>
      songsList.map((s) => ({
        ...s,
        liked: likedIds.includes(String(s.id)) || !!s.liked,
      })),
    [songsList, likedIds]
  );

  // Filtrlangan qo'shiqlar
  const filteredSongs = useMemo(() => {
    let list = songsWithLikes;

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
    songsWithLikes,
    searchQuery,
    selectedGenre,
    selectedLanguage,
    showOnlyLiked,
    showOnlyTrending,
  ]);

  return {
    songs: songsWithLikes,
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
