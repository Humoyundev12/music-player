import React, { useState, useRef, useEffect } from 'react';
import {
  FaTimes,
  FaMusic,
  FaCheck,
  FaExclamationCircle,
  FaLanguage,
  FaCrown,
  FaShieldAlt,
  FaUpload,
  FaLink,
  FaMicrophone,
  FaStop,
  FaImage,
  FaPlay,
  FaPause,
  FaFileAudio,
  FaDesktop,
  FaMobileAlt,
  FaFire,
} from 'react-icons/fa';
import { DEFAULT_COVERS } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { useTranslate } from '../../hooks/useTranslate';

const SAMPLE_AUDIOS = [
  { label: 'SoundHelix 1 (Rok/Elektron)', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3' },
  { label: 'SoundHelix 2 (Gitara/Retro)', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3' },
  { label: 'SoundHelix 3 (Pop/Sokin)', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3' },
  { label: 'SoundHelix 4 (Zamonaviy)', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3' },
];

const GENRE_OPTIONS = ['Pop', 'Rock', 'Electronic', 'Hip-Hop', 'Lo-Fi', 'Ethno', 'Chill', 'Folk', 'Klassik'];

const AddSongModal = ({ isOpen, onClose, onAddSong }) => {
  const { isAdmin } = useAuth();
  const { t } = useTranslate();

  // Asosiy ma'lumotlar
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [genre, setGenre] = useState('Pop');
  const [language, setLanguage] = useState('uz'); // 'ru', 'en', 'uz', 'es'
  const [isTrending, setIsTrending] = useState(false);
  const [summary, setSummary] = useState('');
  const [originalLyrics, setOriginalLyrics] = useState('');
  const [uzbekTranslation, setUzbekTranslation] = useState('');

  // Audio manbasi: 'file' (kompyuter / telefondan) | 'url' (havola) | 'record' (mikrofon)
  const [audioSourceType, setAudioSourceType] = useState('file');
  const [audioFile, setAudioFile] = useState(null);
  const [audioFilePreview, setAudioFilePreview] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);

  // Rasm manbasi: 'gallery' (tayyor) | 'file' (kompyuter / rasm fayli) | 'url' (havola)
  const [coverSourceType, setCoverSourceType] = useState('gallery');
  const [coverFile, setCoverFile] = useState(null);
  const [coverFilePreview, setCoverFilePreview] = useState('');
  const [coverUrl, setCoverUrl] = useState(DEFAULT_COVERS[0]);
  const [isDraggingCover, setIsDraggingCover] = useState(false);

  // Mikrofon yozuvi (Voice Recording)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);

  // Yuklanish va xabarlar
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState(false);

  // Fayl input ref
  const audioInputRef = useRef(null);
  const coverInputRef = useRef(null);

  // Komponent yopilganda tozalash
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (audioFilePreview && audioFilePreview.startsWith('blob:')) {
        URL.revokeObjectURL(audioFilePreview);
      }
      if (coverFilePreview && coverFilePreview.startsWith('blob:')) {
        URL.revokeObjectURL(coverFilePreview);
      }
    };
  }, [audioFilePreview, coverFilePreview]);

  // ESC tugmasi bilan yopish
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  if (!isAdmin) return null;

  // Faylni tekshirish va ma'lumotlarni avtomatik to'ldirish
  const processAudioFile = (file) => {
    if (!file) return;

    if (!file.type.startsWith('audio/') && !file.name.match(/\.(mp3|wav|ogg|m4a|aac|flac)$/i)) {
      setErrorMsg("Iltimos, haqiqiy audio fayl (MP3, WAV, M4A, OGG, FLAC) tanlang!");
      return;
    }

    setErrorMsg('');
    setAudioFile(file);
    const previewUrl = URL.createObjectURL(file);
    setAudioFilePreview(previewUrl);

    // Fayl nomidan ijrochi va qo'shiq nomini avtomatik aniqlash
    // Masalan: "Shohruh - Sensiz.mp3" yoki "Eminem - Mockingbird.mp3"
    const cleanName = file.name.replace(/\.[^/.]+$/, '');
    if (cleanName.includes('-')) {
      const parts = cleanName.split('-');
      if (!artist.trim()) setArtist(parts[0].trim());
      if (!title.trim()) setTitle(parts.slice(1).join('-').trim());
    } else if (cleanName.includes('—')) {
      const parts = cleanName.split('—');
      if (!artist.trim()) setArtist(parts[0].trim());
      if (!title.trim()) setTitle(parts.slice(1).join('—').trim());
    } else if (!title.trim()) {
      setTitle(cleanName.trim());
    }
  };

  const processCoverFile = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg("Iltimos, rasm fayli (JPG, PNG, WEBP) tanlang!");
      return;
    }
    setErrorMsg('');
    setCoverFile(file);
    const previewUrl = URL.createObjectURL(file);
    setCoverFilePreview(previewUrl);
  };

  // Drag & Drop hodisalari (Kompyuter / Desktop uchun maxsus)
  const handleAudioDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingAudio(true);
  };

  const handleAudioDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingAudio(false);
  };

  const handleAudioDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingAudio(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      processAudioFile(droppedFile);
    }
  };

  const handleCoverDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingCover(true);
  };

  const handleCoverDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingCover(false);
  };

  const handleCoverDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingCover(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      processCoverFile(droppedFile);
    }
  };

  // Mikrofondan ovoz yozish
  const startRecording = async () => {
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/mp3' });
        const recordedFile = new File([audioBlob], `yozuv_${Date.now()}.mp3`, { type: 'audio/mp3' });
        setAudioFile(recordedFile);
        const url = URL.createObjectURL(audioBlob);
        setAudioFilePreview(url);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      setErrorMsg("Mikrofonga ruxsat berilmadi yoki ulanishda xato: " + err.message);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    }
  };

  // Base64 ga o'girish yordamchi funksiya
  const fileToBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !artist.trim()) {
      setErrorMsg("Iltimos, qo'shiq nomi va ijrochisini kiriting!");
      return;
    }

    // Audio tekshirish
    if (audioSourceType === 'file' && !audioFile) {
      setErrorMsg("Iltimos, kompyuter yoki telefoningizdan audio fayl tanlang!");
      return;
    }
    if (audioSourceType === 'url' && !audioUrl.trim()) {
      setErrorMsg("Iltimos, audio havola (URL) kiriting!");
      return;
    }
    if (
      audioSourceType === 'url' &&
      /(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|t\.me)\b/i.test(audioUrl)
    ) {
      setErrorMsg(
        "YouTube, Instagram, TikTok yoki Telegram sahifa havolasi to'g'ridan-to'g'ri ijro etilmaydi! Iltimos, .mp3/.m4a fayl yuklang yoki to'g'ridan-to'g'ri audio fayl havolasini kiriting."
      );
      return;
    }
    if (audioSourceType === 'record' && !audioFile) {
      setErrorMsg("Iltimos, mikrofondan ovoz yozib oling!");
      return;
    }

    setLoading(true);
    setErrorMsg('');

    // Matn va tarjima qatorlari
    const origLines = originalLyrics.split('\n').map((l) => l.trim()).filter(Boolean);
    const uzbLines = uzbekTranslation.split('\n').map((l) => l.trim()).filter(Boolean);

    const pairedLyrics = [];
    const maxLen = Math.max(origLines.length, uzbLines.length);
    for (let i = 0; i < maxLen; i++) {
      pairedLyrics.push({
        original: origLines[i] || uzbLines[i] || '',
        translation: uzbLines[i] || origLines[i] || '',
      });
    }

    try {
      let finalAudio = audioUrl.trim();
      let finalCover = coverUrl.trim();
      let fallbackAudioFile = null;
      let fallbackCoverFile = null;

      // ✅ Audio fayl bo'lsa: avval serverga yuklash, keyin URL olish
      if ((audioSourceType === 'file' || audioSourceType === 'record') && audioFile) {
        const audioBase64 = await fileToBase64(audioFile);
        try {
          const uploadRes = await fetch('/api/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: audioFile.name, data: audioBase64, type: 'audio' }),
          });
          if (uploadRes.ok) {
            const { url } = await uploadRes.json();
            finalAudio = url; // "/uploads/audio_xxx.mp3" — kompyuter va telefonda ishlaydigan URL
          } else {
            finalAudio = audioBase64;
            fallbackAudioFile = audioFile;
          }
        } catch {
          finalAudio = audioBase64;
          fallbackAudioFile = audioFile;
        }
      }

      // ✅ Cover rasm fayli bo'lsa: avval serverga yuklash
      if (coverSourceType === 'file' && coverFile) {
        const coverBase64 = await fileToBase64(coverFile);
        try {
          const uploadRes = await fetch('/api/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: coverFile.name, data: coverBase64, type: 'image' }),
          });
          if (uploadRes.ok) {
            const { url } = await uploadRes.json();
            finalCover = url; // "/uploads/cover_xxx.jpg"
          } else {
            finalCover = coverBase64;
            fallbackCoverFile = coverFile;
          }
        } catch {
          finalCover = coverBase64;
          fallbackCoverFile = coverFile;
        }
      }

      await onAddSong({
        title: title.trim(),
        artist: artist.trim(),
        genre: genre || 'Pop',
        language: language,
        hasTranslation: language !== 'uz' && pairedLyrics.length > 0,
        isTrending,
        lyrics: pairedLyrics,
        summary: summary.trim(),
        audio_url: finalAudio,
        cover_url: finalCover || DEFAULT_COVERS[0],
        audioFile: fallbackAudioFile,
        coverFile: fallbackCoverFile,
      });

      setSuccessMsg(true);
      setTimeout(() => {
        setSuccessMsg(false);
        onClose();
        // Formani tozalash
        setTitle('');
        setArtist('');
        setIsTrending(false);
        setAudioUrl('');
        setAudioFile(null);
        setAudioFilePreview('');
        setCoverFile(null);
        setCoverFilePreview('');
        setOriginalLyrics('');
        setUzbekTranslation('');
        setSummary('');
      }, 700);
    } catch (err) {
      setErrorMsg("Qo'shiqni qo'shishda xatolik: " + (err.message || ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-2xl bg-[#0b1120] text-slate-100 rounded-3xl shadow-2xl border border-amber-500/30 overflow-hidden flex flex-col max-h-[92vh] transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Yuqori Ambient Yoritish */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-36 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Sarlavhasi */}
        <div className="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-slate-800/80 bg-slate-900/60 relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-lg shadow-amber-500/25 shrink-0">
              <FaMusic className="text-lg text-amber-100" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">
                  Yangi Musiqa Qo'shish
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1 uppercase tracking-wider">
                  <FaShieldAlt className="text-[9px]" /> Admin
                </span>
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                <span className="flex items-center gap-1"><FaDesktop className="text-[10px] text-amber-400" /> Kompyuter</span>
                <span>•</span>
                <span className="flex items-center gap-1"><FaMobileAlt className="text-[10px] text-amber-400" /> Telefon</span>
                <span>to'liq qo'llab-quvvatlanadi</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2.5 rounded-2xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <FaTimes />
          </button>
        </div>

        {/* Modal Formasi */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-5 overflow-y-auto flex-1 text-xs no-scrollbar relative z-10">
          
          {errorMsg && (
            <div className="flex items-center gap-2.5 p-3.5 text-rose-300 bg-rose-950/40 rounded-2xl border border-rose-900/60 animate-shake">
              <FaExclamationCircle className="shrink-0 text-base text-rose-400" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2.5 p-3.5 text-emerald-300 bg-emerald-950/40 rounded-2xl border border-emerald-900/60 animate-in fade-in">
              <FaCheck className="shrink-0 text-base text-emerald-400" />
              <span className="font-bold">Musiqa muvaffaqiyatli kutubxonaga qo'shildi!</span>
            </div>
          )}

          {/* 1. AUDIO MANBASI BO'LIMI */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white flex items-center gap-2 text-xs">
                <FaFileAudio className="text-amber-400 text-sm" />
                <span>Audio fayl tanlash yoki yuklash:</span>
              </span>
              <span className="text-[10px] text-amber-400/90 font-mono">
                IndexedDB & High-Speed Audio
              </span>
            </div>

            {/* Manba tablari */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAudioSourceType('file')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold transition-all ${
                  audioSourceType === 'file'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-500/20'
                    : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 border border-slate-700/60'
                }`}
              >
                <FaUpload className="text-[11px]" />
                <span>Fayl yuklash</span>
              </button>

              <button
                type="button"
                onClick={() => setAudioSourceType('url')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold transition-all ${
                  audioSourceType === 'url'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-500/20'
                    : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 border border-slate-700/60'
                }`}
              >
                <FaLink className="text-[11px]" />
                <span>Havola (URL)</span>
              </button>

              <button
                type="button"
                onClick={() => setAudioSourceType('record')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold transition-all ${
                  audioSourceType === 'record'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-500/20'
                    : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 border border-slate-700/60'
                }`}
              >
                <FaMicrophone className="text-[11px]" />
                <span>Ovoz yozish</span>
              </button>
            </div>

            {/* 1A. Kompyuter va telefondan fayl yuklash (Drag & Drop qo'shilgan) */}
            {audioSourceType === 'file' && (
              <div className="space-y-3">
                <input
                  type="file"
                  ref={audioInputRef}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) processAudioFile(file);
                  }}
                  accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
                  className="hidden"
                />

                <div
                  onClick={() => audioInputRef.current?.click()}
                  onDragOver={handleAudioDragOver}
                  onDragLeave={handleAudioDragLeave}
                  onDrop={handleAudioDrop}
                  className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-all duration-300 ${
                    isDraggingAudio
                      ? 'border-amber-400 bg-amber-500/10 scale-[1.01] shadow-lg shadow-amber-500/20'
                      : audioFile
                      ? 'border-amber-500/50 bg-amber-500/5 hover:bg-amber-500/10'
                      : 'border-slate-700 hover:border-amber-500/60 hover:bg-slate-800/60'
                  }`}
                >
                  <div className="w-12 h-12 mx-auto mb-2 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
                    <FaUpload className="text-xl" />
                  </div>
                  <p className="font-bold text-white text-sm">
                    {audioFile ? audioFile.name : "Audio faylni bu yerga tashlang yoki tanlash uchun bosing"}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {audioFile
                      ? `Hajmi: ${(audioFile.size / (1024 * 1024)).toFixed(2)} MB • O'zgartirish uchun yana bosing`
                      : "Kompyuterdan drag & drop (tashlash) yoki telefondan tanlash • MP3, WAV, M4A, FLAC"}
                  </p>
                </div>

                {/* Jonli Audio Preview */}
                {audioFilePreview && (
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-amber-400">🎧</span>
                      <span className="font-semibold text-slate-300 text-xs truncate">
                        Fayl tinglab ko'rish:
                      </span>
                    </div>
                    <audio controls src={audioFilePreview} className="h-8 max-w-[220px]" />
                  </div>
                )}
              </div>
            )}

            {/* 1B. Havola (URL) */}
            {audioSourceType === 'url' && (
              <div className="space-y-2.5">
                <input
                  type="url"
                  placeholder="https://example.com/audio.mp3"
                  value={audioUrl}
                  onChange={(e) => setAudioUrl(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-slate-950/70 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition-all font-mono text-xs"
                />
                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="text-[10px] text-slate-400 font-semibold">Namuna:</span>
                  {SAMPLE_AUDIOS.map((s, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => setAudioUrl(s.url)}
                      className="px-2.5 py-1 text-[10px] rounded-lg bg-slate-800 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-slate-700 transition-colors"
                    >
                      ⚡ {s.label}
                    </button>
                  ))}
                </div>

                {/* Havoladagi audioni tinglab ko'rish */}
                {audioUrl && (
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 mt-2">
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-amber-400">🔗</span>
                      <span className="font-semibold text-slate-300 text-xs truncate">
                        Havoladagi audio preview:
                      </span>
                    </div>
                    <audio controls src={audioUrl} className="h-8 max-w-[220px]" />
                  </div>
                )}
              </div>
            )}

            {/* 1C. Ovoz yozish */}
            {audioSourceType === 'record' && (
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-center space-y-3">
                <p className="font-medium text-slate-300 text-xs">
                  Mikrofon orqali yangi trek yoki jonli ovozni to'g'ridan-to'g'ri yozib oling:
                </p>

                <div className="flex items-center justify-center gap-3">
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-2 shadow-lg shadow-rose-600/30 active:scale-95 transition-all"
                    >
                      <FaMicrophone className="text-xs" />
                      <span>Yozishni boshlash</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-2 animate-pulse active:scale-95 transition-all"
                    >
                      <FaStop className="text-xs" />
                      <span>Yozishni to'xtatish ({recordingSeconds}s)</span>
                    </button>
                  )}
                </div>

                {audioFilePreview && (
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3 mt-3">
                    <span className="text-emerald-400 font-semibold text-xs">
                      ✓ Ovoz yozib olindi ({recordingSeconds} soniya)
                    </span>
                    <audio controls src={audioFilePreview} className="h-8 max-w-[200px]" />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. QO'SHIQ NOMI VA IJROCHISI */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-slate-300 font-bold mb-1.5">
                Qo'shiq nomi <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Masalan: Sensiz, Bo'laveradi, Blinding Lights"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">
                Ijrochi (Artist) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Masalan: Shohruh (Rap), Xurshid Rasulov"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition-all"
              />
            </div>
          </div>

          {/* 3. JANR VA TIL TANLASH */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Musiqa Janri</label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-white focus:outline-none focus:border-amber-500 transition-all cursor-pointer"
              >
                {GENRE_OPTIONS.map((g) => (
                  <option key={g} value={g} className="bg-slate-900 text-white">
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Asl ijro tili</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-white focus:outline-none focus:border-amber-500 transition-all cursor-pointer"
              >
                <option value="uz" className="bg-slate-900 text-white">🇺🇿 O'zbek tili</option>
                <option value="ru" className="bg-slate-900 text-white">🇷🇺 Rus tili (Tarjima bilan)</option>
                <option value="en" className="bg-slate-900 text-white">🇬🇧 Ingliz tili (Tarjima bilan)</option>
                <option value="es" className="bg-slate-900 text-white">🇪🇸 Ispan tili (Tarjima bilan)</option>
              </select>
            </div>
          </div>

          {/* 3B. Trenddagi qo'shiq sifatida belgilash */}
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-orange-500/10 border border-orange-500/30 cursor-pointer hover:bg-orange-500/15 transition-all select-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-orange-500 to-rose-600 text-white flex items-center justify-center shrink-0">
                <FaFire className="text-xs" />
              </div>
              <div>
                <span className="block font-bold text-white text-xs">
                  Trenddagi qo'shiq (Top Hits) sifatida chiqarish
                </span>
                <span className="block text-[10px] text-slate-400">
                  Yoqilsa, qo'shiq yuqoridagi "Trenddagi Eng Sara Qo'shiqlar" bo'limida ham ko'rinadi
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={isTrending}
              onChange={(e) => setIsTrending(e.target.checked)}
              className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
            />
          </label>

          {/* 4. COVER RASMI (ALBUM ART) */}
          <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
            <span className="font-bold text-white flex items-center gap-2 text-xs">
              <FaImage className="text-amber-400" />
              <span>Cover (Albom rasmi) tanlash:</span>
            </span>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCoverSourceType('gallery')}
                className={`py-2 px-3 rounded-xl font-bold transition-all ${
                  coverSourceType === 'gallery'
                    ? 'bg-amber-500 text-slate-950 font-extrabold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-750'
                }`}
              >
                Galereya
              </button>
              <button
                type="button"
                onClick={() => setCoverSourceType('file')}
                className={`py-2 px-3 rounded-xl font-bold transition-all ${
                  coverSourceType === 'file'
                    ? 'bg-amber-500 text-slate-950 font-extrabold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-750'
                }`}
              >
                Rasm yuklash
              </button>
              <button
                type="button"
                onClick={() => setCoverSourceType('url')}
                className={`py-2 px-3 rounded-xl font-bold transition-all ${
                  coverSourceType === 'url'
                    ? 'bg-amber-500 text-slate-950 font-extrabold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-750'
                }`}
              >
                Havola (URL)
              </button>
            </div>

            {coverSourceType === 'gallery' && (
              <div className="grid grid-cols-6 gap-2">
                {DEFAULT_COVERS.slice(0, 6).map((c, idx) => (
                  <div
                    key={idx}
                    onClick={() => setCoverUrl(c)}
                    className={`aspect-square rounded-xl overflow-hidden cursor-pointer border-2 transition-all ${
                      coverUrl === c ? 'border-amber-400 scale-105 shadow-md shadow-amber-500/30' : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={c} alt="cover" className="w-full h-full object-cover" />
                  </div>
                ))}
              </div>
            )}

            {coverSourceType === 'file' && (
              <div>
                <input
                  type="file"
                  ref={coverInputRef}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) processCoverFile(file);
                  }}
                  accept="image/*"
                  className="hidden"
                />
                <div
                  onClick={() => coverInputRef.current?.click()}
                  onDragOver={handleCoverDragOver}
                  onDragLeave={handleCoverDragLeave}
                  onDrop={handleCoverDrop}
                  className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-all ${
                    isDraggingCover
                      ? 'border-amber-400 bg-amber-500/10'
                      : 'border-slate-700 hover:border-amber-500/60 hover:bg-slate-800/60'
                  }`}
                >
                  <p className="font-bold text-slate-200">
                    {coverFile ? coverFile.name : "Rasm faylini tashlang yoki tanlash uchun bosing"}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">JPG, PNG, WEBP formatlar</p>
                </div>
              </div>
            )}

            {coverSourceType === 'url' && (
              <input
                type="url"
                placeholder="https://images.unsplash.com/photo-..."
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 text-xs"
              />
            )}
          </div>

          {/* 5. MATN VA O'ZBEKCHA TARJIMA */}
          <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-300 flex items-center gap-1.5 text-xs">
                <FaLanguage className="text-base" />
                <span>Qo'shiq Matni va O'zbekcha Ma'no Tarjimasi:</span>
              </span>
              <span className="text-[10px] text-amber-400/80">Qatorma-qator mos keladi</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-medium mb-1">
                  Asl qo'shiq matni (Original Lyrics):
                </label>
                <textarea
                  rows={4}
                  placeholder="Original tildagi matn..."
                  value={originalLyrics}
                  onChange={(e) => setOriginalLyrics(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950/80 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block text-amber-400 font-medium mb-1">
                  O'zbekcha tarjimasi (O'zbekcha ma'nosi):
                </label>
                <textarea
                  rows={4}
                  placeholder="O'zbek tilidagi qatorma-qator tarjimasi..."
                  value={uzbekTranslation}
                  onChange={(e) => setUzbekTranslation(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950/80 border border-slate-700/80 text-amber-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono text-[11px]"
                />
              </div>
            </div>
          </div>

          {/* Tugmalar */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition-all"
            >
              Bekor qilish
            </button>

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white font-bold shadow-lg shadow-amber-500/25 active:scale-95 transition-all flex items-center gap-2"
            >
              {loading ? (
                <span>Saqlanmoqda...</span>
              ) : (
                <>
                  <FaCheck className="text-xs" />
                  <span>Kutubxonaga Qo'shish</span>
                </>
              )}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};

export default AddSongModal;
