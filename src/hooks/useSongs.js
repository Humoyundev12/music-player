import { useState, useEffect, useCallback, useMemo } from 'react';
import { DEFAULT_COVERS } from '../services/api';
import { INITIAL_SONGS_COLLECTION } from '../data/songsData';
import {
  saveMediaToDB,
  getMediaFromDB,
  deleteMediaFromDB,
} from '../services/audioStorage';

const SONGS_LIBRARY_KEY = 'hb_music_songs_v6';
const LIKED_STORAGE_KEY = 'hb_music_liked_ids_v6';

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

  // Qo'shiqlar ro'yxati (Boshlang'ich bo'sh holatda, Admin o'zi yuklaydi)
  const [songsList, setSongsList] = useState(() => {
    try {
      const saved = localStorage.getItem(SONGS_LIBRARY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn("Musiqalarni o'qishda xatolik:", e);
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

  // Kompyuter va telefonda sahifa yangilanganda IndexedDB dan audio bloblarini qayta tiklash
  useEffect(() => {
    let isSubscribed = true;

    const restoreLocalMedia = async () => {
      let hasUpdates = false;
      const restored = await Promise.all(
        songsList.map(async (song) => {
          let updatedAudioUrl = song.audio_url;
          let updatedCoverUrl = song.cover_url;

          // Agar lokal yuklangan audio bo'lsa va IndexedDB da saqlangan bo'lsa
          if (song.hasLocalAudio) {
            try {
              const audioBlob = await getMediaFromDB(`audio_${song.id}`);
              if (audioBlob) {
                updatedAudioUrl = URL.createObjectURL(audioBlob);
                hasUpdates = true;
              }
            } catch (e) {
              console.warn("Audio blobi tiklanmadi:", e);
            }
          }

          // Agar lokal yuklangan cover rasm bo'lsa
          if (song.hasLocalCover) {
            try {
              const coverBlob = await getMediaFromDB(`cover_${song.id}`);
              if (coverBlob) {
                updatedCoverUrl = URL.createObjectURL(coverBlob);
                hasUpdates = true;
              }
            } catch (e) {
              console.warn("Cover blobi tiklanmadi:", e);
            }
          }

          return {
            ...song,
            audio_url: updatedAudioUrl,
            cover_url: updatedCoverUrl,
          };
        })
      );

      if (isSubscribed && hasUpdates) {
        setSongsList(restored);
      }
    };

    if (songsList.some((s) => s.hasLocalAudio || s.hasLocalCover)) {
      restoreLocalMedia();
    }

    return () => {
      isSubscribed = false;
    };
  }, []); // Sahifa ochilganda 1 marta IndexedDB dan tiklaydi

  // LocalStorage ga sinxronizatsiya qilish (Kompyuter va telefonda o'chmasligi uchun)
  const persistSongs = useCallback((updatedList) => {
    setSongsList(updatedList);
    try {
      // IndexedDB blob URL lar session uchun; serializable xotiraga saqlash
      const cleanList = updatedList.map((s) => ({
        ...s,
        // Blob URL lar sahifa yangilanganda tiklanadi, agar data: yoki http bo'lsa saqlanadi
        audio_url: s.hasLocalAudio && s.audio_url?.startsWith('blob:') ? '' : s.audio_url,
        cover_url: s.hasLocalCover && s.cover_url?.startsWith('blob:') ? '' : s.cover_url,
      }));
      localStorage.setItem(SONGS_LIBRARY_KEY, JSON.stringify(cleanList));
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

  // Jonli hodisalarni tinglash (Boshqa oynalar/tablar bilan sinxron)
  useEffect(() => {
    const handleSync = () => {
      try {
        const saved = localStorage.getItem(SONGS_LIBRARY_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setSongsList((prev) => {
              // Mavjud blob URL larni saqlab qolgan holda yangilash
              return parsed.map((s) => {
                const match = prev.find((p) => p.id === s.id);
                return match && match.audio_url ? match : s;
              });
            });
          }
        }
      } catch (e) {}
    };
    window.addEventListener('hb_songs_library_updated', handleSync);
    return () => window.removeEventListener('hb_songs_library_updated', handleSync);
  }, []);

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

  // Yangi musiqa qo'shish (Kompyuter va mobil telefonda 100% to'liq saqlanadi)
  const addSong = useCallback(
    async (newSongData) => {
      const songId = `song_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      let finalAudioUrl = newSongData.audio_url || '';
      let finalCoverUrl = newSongData.cover_url || DEFAULT_COVERS[0];
      let hasLocalAudio = false;
      let hasLocalCover = false;

      // 1. Agar kompyuter yoki telefondan audio fayl yuklangan bo'lsa
      if (newSongData.audioFile) {
        try {
          await saveMediaToDB(`audio_${songId}`, newSongData.audioFile);
          finalAudioUrl = URL.createObjectURL(newSongData.audioFile);
          hasLocalAudio = true;
        } catch (e) {
          console.warn("Audio faylni IndexedDB ga saqlashda xato:", e);
        }
      }

      // 2. Agar cover rasm fayli yuklangan bo'lsa
      if (newSongData.coverFile) {
        try {
          await saveMediaToDB(`cover_${songId}`, newSongData.coverFile);
          finalCoverUrl = URL.createObjectURL(newSongData.coverFile);
          hasLocalCover = true;
        } catch (e) {
          console.warn("Cover rasmni IndexedDB ga saqlashda xato:", e);
        }
      }

      const newSong = {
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
        hasLocalAudio,
        hasLocalCover,
        plays: 0,
        likes: 0,
        liked: false,
        created_at: new Date().toISOString(),
      };

      const updated = [newSong, ...songsList];
      persistSongs(updated);
      return newSong;
    },
    [songsList, persistSongs]
  );

  // Qo'shiqni o'chirish (Admin kompyuterdan yoki telefondan o'chirganda to'liq o'chadi)
  const deleteSong = useCallback(
    async (songId) => {
      const idStr = String(songId);
      const updated = songsList.filter((s) => String(s.id) !== idStr);
      persistSongs(updated);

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
        list = list.filter((s) => s.hasTranslation);
      } else {
        list = list.filter((s) => s.language === selectedLanguage);
      }
    }

    // Sevimlilar filtri
    if (showOnlyLiked) {
      list = list.filter((s) => s.liked);
    }

    // Trenddagilar filtri
    if (showOnlyTrending) {
      list = list.filter((s) => s.isTrending || Number(s.plays) >= 900 || Number(s.likes) >= 10);
      list.sort((a, b) => (Number(b.plays) || 0) - (Number(a.plays) || 0));
    }

    return list;
  }, [songsList, likedIds, searchQuery, selectedGenre, selectedLanguage, showOnlyLiked, showOnlyTrending]);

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
    reloadSongs: () => {},
  };
};

export default useSongs;
