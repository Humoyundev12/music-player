import { useState, useEffect, useRef, useCallback } from 'react';
import { playSongApi, resolveMediaUrl } from '../services/api';
import { getMediaFromDB } from '../services/audioStorage';

const getReadableAudioError = (audio, rawSrc, err) => {
  if (err?.name === 'NotAllowedError') {
    return "Brauzer avtomatik ijroni blokladi — Play tugmasini bosing";
  }
  if (!rawSrc) {
    return "Bu qo'shiqda audio fayl biriktirilmagan. Admin paneldan qayta yuklang.";
  }
  if (rawSrc.startsWith('blob:')) {
    return "Audio fayl (blob) muddati tugagan. Qo'shiqni qayta yuklang.";
  }
  const code = audio?.error?.code;
  if (code === 2) {
    return "Tarmoq xatoligi: audio faylni yuklab bo'lmadi";
  }
  if (code === 3) {
    return "Audio fayl buzilgan yoki o'qib bo'lmadi";
  }
  if (code === 4) {
    return "Audio fayl topilmadi (404) yoki format qo'llab-quvvatlanmaydi";
  }
  return "Audio faylni ijro etib bo'lmadi. Fayl manzilini tekshiring.";
};

export const usePlayer = () => {
  const audioRef = useRef(null);
  const currentSongRef = useRef(null);
  const [currentSong, setCurrentSong] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [isLoop, setIsLoop] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [audioError, setAudioError] = useState(null);

  useEffect(() => {
    currentSongRef.current = currentSong;
  }, [currentSong]);

  // Audio obyektini inicializatsiya qilish
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = 0.8;
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };

    const handleLoadedMetadata = () => {
      setDuration(audio.duration || 0);
      setAudioError(null);
    };

    const handleCanPlay = () => {
      setAudioError(null);
    };

    const handleEnded = () => {
      if (audio.loop) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        setIsPlaying(false);
      }
    };

    const handleError = (e) => {
      console.warn("Audio ijrosida xatolik:", e, audio.error, audio.src);
      const song = currentSongRef.current;
      const rawSrc = song?.audio_url || audio.getAttribute('src') || '';
      setAudioError(getReadableAudioError(audio, rawSrc));
      setIsPlaying(false);
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      audio.pause();
      audio.src = '';
    };
  }, []);

  // Loop o'zgarishi
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isLoop;
    }
  }, [isLoop]);

  // IndexedDB dan audio faylni tiklash yordamchisi (agar server/blob ishlamasa)
  const resolvePlayableUrl = useCallback(async (song) => {
    let url = resolveMediaUrl(song?.audio_url, 'audio');
    if (song?.id && (!url || url.startsWith('blob:') || song.hasLocalAudio)) {
      try {
        const blob = await getMediaFromDB(`audio_${song.id}`);
        if (blob) {
          url = URL.createObjectURL(blob);
        }
      } catch {
        // ignore IndexedDB errors
      }
    }
    return url;
  }, []);

  // Qo'shiqni ijro etish yoki to'xtatish
  const playSong = useCallback(
    async (song) => {
      if (!song) return;
      const audio = audioRef.current;
      if (!audio) return;

      setAudioError(null);

      // Agar o'sha qo'shiq bo'lsa va xatosiz bo'lsa, play/pause qilamiz
      const hasPreviousError = !!audio.error || !audio.getAttribute('src') || !!audioError;
      if (currentSong?.id === song.id && !hasPreviousError) {
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          try {
            await audio.play();
            setIsPlaying(true);
          } catch (err) {
            console.warn("Audio play xatosi:", err);
            setAudioError(getReadableAudioError(audio, song.audio_url, err));
            setIsPlaying(false);
          }
        }
        return;
      }

      // Yangi qo'shiq tanlansa yoki oldingi xatodan qayta yuklansa
      setCurrentSong(song);
      setCurrentTime(0);
      setDuration(0);

      const audioUrl = await resolvePlayableUrl(song);
      if (!audioUrl) {
        audio.removeAttribute('src');
        setAudioError("Bu qo'shiqda audio fayl mavjud emas. Admin paneldan qayta yuklang.");
        setIsPlaying(false);
        return;
      }

      audio.src = audioUrl;
      audio.currentTime = 0;
      audio.load();

      try {
        await audio.play();
        setIsPlaying(true);
        setAudioError(null);
        playSongApi(song.id);
      } catch (err) {
        // Agar server URL xato bersa va IndexedDB da nusxasi bo'lsa urinib ko'rish
        if (song?.id && !audioUrl.startsWith('blob:')) {
          try {
            const blob = await getMediaFromDB(`audio_${song.id}`);
            if (blob) {
              const localUrl = URL.createObjectURL(blob);
              audio.src = localUrl;
              audio.load();
              await audio.play();
              setIsPlaying(true);
              setAudioError(null);
              return;
            }
          } catch {}
        }
        console.warn("Yangi qo'shiq play xatosi:", err);
        setAudioError(getReadableAudioError(audio, audioUrl, err));
        setIsPlaying(false);
      }
    },
    [currentSong, isPlaying, audioError, resolvePlayableUrl]
  );

  // Play / Pause almashtirish
  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    // Agar audio elementda oldingi xato bo'lsa yoki src bo'sh bo'lsa, qayta yuklash
    if (audio.error || !audio.getAttribute('src') || audio.networkState === 3 || audioError) {
      const audioUrl = await resolvePlayableUrl(currentSong);
      if (!audioUrl) {
        setAudioError("Bu qo'shiqda audio fayl topilmadi.");
        return;
      }
      audio.src = audioUrl;
      audio.load();
    }

    try {
      await audio.play();
      setIsPlaying(true);
      setAudioError(null);
    } catch (err) {
      console.warn("Audio play xatosi:", err);
      setAudioError(getReadableAudioError(audio, currentSong.audio_url, err));
      setIsPlaying(false);
    }
  }, [currentSong, isPlaying, audioError, resolvePlayableUrl]);

  // Vaqtni o'zgartirish (Seek)
  const seek = useCallback((timeInSeconds) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = timeInSeconds;
    setCurrentTime(timeInSeconds);
  }, []);

  // Ovozni sozlash
  const setVolume = useCallback((val) => {
    const audio = audioRef.current;
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    if (audio) {
      audio.volume = clamped;
    }
    if (clamped > 0 && isMuted) {
      setIsMuted(false);
      if (audio) audio.muted = false;
    }
  }, [isMuted]);

  // Ovozni o'chirish / yoqish
  const toggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const newMuteState = !isMuted;
    setIsMuted(newMuteState);
    audio.muted = newMuteState;
  }, [isMuted]);

  // Loop ni yoqish/o'chirish
  const toggleLoop = useCallback(() => {
    setIsLoop((prev) => !prev);
  }, []);

  // Shuffle ni yoqish/o'chirish
  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  // Keyingi qo'shiq
  const nextSong = useCallback(
    (songsList = []) => {
      if (!songsList || songsList.length === 0) return;
      if (!currentSong) {
        playSong(songsList[0]);
        return;
      }

      if (isShuffle) {
        const remaining = songsList.filter((s) => s.id !== currentSong.id);
        if (remaining.length > 0) {
          const randomIndex = Math.floor(Math.random() * remaining.length);
          playSong(remaining[randomIndex]);
          return;
        }
      }

      const currentIndex = songsList.findIndex((s) => s.id === currentSong.id);
      const nextIndex = (currentIndex + 1) % songsList.length;
      playSong(songsList[nextIndex]);
    },
    [currentSong, isShuffle, playSong]
  );

  // Oldingi qo'shiq
  const prevSong = useCallback(
    (songsList = []) => {
      if (!songsList || songsList.length === 0) return;
      if (!currentSong) {
        playSong(songsList[0]);
        return;
      }

      const currentIndex = songsList.findIndex((s) => s.id === currentSong.id);
      const prevIndex = (currentIndex - 1 + songsList.length) % songsList.length;
      playSong(songsList[prevIndex]);
    },
    [currentSong, playSong]
  );

  return {
    currentSong,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isLoop,
    isShuffle,
    audioError,
    playSong,
    togglePlay,
    seek,
    setVolume,
    toggleMute,
    toggleLoop,
    toggleShuffle,
    nextSong,
    prevSong,
  };
};

export default usePlayer;
