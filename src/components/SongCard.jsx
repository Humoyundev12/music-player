import React, { useState, useEffect } from 'react';
import {
  FaPlay,
  FaPause,
  FaHeart,
  FaRegHeart,
  FaRegComment,
  FaHeadphones,
  FaLanguage,
  FaTrashAlt,
  FaFire,
  FaDownload,
} from 'react-icons/fa';
import { resolveMediaUrl, DEFAULT_COVERS } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useTranslate } from '../hooks/useTranslate';

const SongCard = ({
  song,
  isPlayingCurrent,
  isCurrent,
  onPlay,
  onToggleLike,
  onOpenComment,
  onOpenLyrics,
  onDeleteSong,
  commentCount = 0,
}) => {
  const [imageError, setImageError] = useState(false);
  const { isAdmin } = useAuth();
  const { t } = useTranslate();

  useEffect(() => {
    setImageError(false);
  }, [song.id, song.cover_url]);

  const fallbackIndex = Math.abs(Number(song.id) || 0) % DEFAULT_COVERS.length;
  const coverUrl = imageError
    ? DEFAULT_COVERS[fallbackIndex]
    : resolveMediaUrl(song.cover_url, 'cover', song.id);

  const isForeign = song.language && song.language !== 'uz';

  const handleDownload = async (e) => {
    e.stopPropagation();
    const resolvedAudio = resolveMediaUrl(song.audio_url, 'audio');
    if (!resolvedAudio) return;

    // Agar Data URL bo'lsa
    if (resolvedAudio.startsWith('data:')) {
      const link = document.createElement('a');
      link.href = resolvedAudio;
      link.download = `${song.title} - ${song.artist}.mp3`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    // Blob yoki tashqi/mahalliy havola
    try {
      const response = await fetch(resolvedAudio);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${song.title} - ${song.artist}.mp3`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch {
      window.open(resolvedAudio, '_blank');
    }
  };

  return (
    <div
      onClick={() => onPlay(song)}
      className={`luxury-card group relative flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 p-3 sm:p-4 rounded-2xl sm:rounded-3xl transition-all duration-300 border cursor-pointer select-none overflow-hidden ${
        isCurrent
          ? 'bg-gradient-to-r from-amber-950/30 via-slate-900 to-amber-950/20 border-amber-500/60 shadow-xl shadow-amber-500/10 ring-1 ring-amber-500/30'
          : 'bg-slate-900/70 border-slate-800/90 hover:bg-slate-850 hover:border-slate-700/80 hover:shadow-xl hover:shadow-black/40'
      }`}
    >
      {/* Orqa fon nur effekti (Active bo'lganda) */}
      {isCurrent && (
        <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />
      )}

      {/* Yuqori / Asosiy qism: Cover + Matn (Mobilda to'liq kenglikda) */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        {/* Chap qism: Cover rasm & Equalizer & Vinyl effekti */}
        <div className="relative flex items-center shrink-0">
          
          {/* Vinyl plastinka (Ijro etilayotganda rasmdan qisman tashqariga aylanib chiqadi) */}
          <div
            className={`hidden sm:block absolute -right-3 w-14 h-14 rounded-full bg-slate-950 border border-slate-700 shadow-lg pointer-events-none transition-all duration-500 ${
              isPlayingCurrent
                ? 'opacity-90 translate-x-3 animate-vinyl'
                : 'opacity-0 translate-x-0'
            }`}
            style={{
              backgroundImage: 'radial-gradient(circle, #1e293b 20%, #020617 21%, #0f172a 40%, #020617 41%, #1e293b 60%, #020617 61%)'
            }}
          >
            <div className="absolute inset-0 m-auto w-4 h-4 rounded-full bg-amber-500 border border-amber-300 shadow-inner" />
          </div>

          {/* Asosiy Cover Rasm */}
          <div className="relative z-10 w-14 h-14 sm:w-20 sm:h-20 shrink-0 rounded-2xl overflow-hidden shadow-md ring-1 ring-white/10 bg-slate-800">
            <img
              src={coverUrl}
              alt={song.title}
              onError={() => setImageError(true)}
              className={`w-full h-full object-cover transition-transform duration-500 ${
                isPlayingCurrent ? 'scale-105' : 'group-hover:scale-105'
              }`}
              loading="lazy"
            />

            {/* Equalizer animatsiyasi (5 ta fluid bar) */}
            {isPlayingCurrent ? (
              <div className="absolute inset-0 bg-black/65 backdrop-blur-[1.5px] flex items-end justify-center pb-3 gap-1">
                <span className="w-1 bg-gradient-to-t from-amber-500 to-amber-300 rounded-full animate-eq-1" />
                <span className="w-1 bg-gradient-to-t from-orange-500 to-amber-400 rounded-full animate-eq-2" />
                <span className="w-1 bg-gradient-to-t from-amber-400 to-yellow-200 rounded-full animate-eq-3" />
                <span className="w-1 bg-gradient-to-t from-orange-500 to-amber-400 rounded-full animate-eq-4" />
                <span className="w-1 bg-gradient-to-t from-amber-500 to-amber-300 rounded-full animate-eq-5" />
              </div>
            ) : (
              <div className="absolute inset-0 bg-black/20 group-hover:bg-black/50 transition-colors flex items-center justify-center">
                <div className="w-8 h-8 rounded-full bg-white/95 text-slate-900 flex items-center justify-center shadow-md transform group-hover:scale-110 active:scale-95 transition-all opacity-0 group-hover:opacity-100">
                  <FaPlay className="text-[11px] ml-0.5 text-amber-600" />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* O'rta qism: Qo'shiq nomi, ijrochi va teglar */}
        <div className="flex-1 min-w-0 pr-1">
          <div className="flex items-center gap-1.5 mb-0.5">
            <h3 className={`font-bold text-sm sm:text-base truncate transition-colors ${
              isCurrent ? 'text-amber-400' : 'text-white group-hover:text-amber-300'
            }`}>
              {song.title}
            </h3>

            {/* Til nishoni */}
            {song.language && (
              <span className="px-1.5 py-0.2 text-[9px] font-bold rounded bg-slate-800 text-slate-300 shrink-0 border border-slate-700/80">
                {song.language === 'ru' ? 'RU' : song.language === 'en' ? 'EN' : song.language === 'es' ? 'ES' : 'UZ'}
              </span>
            )}
          </div>

          <p className="text-xs text-slate-400 truncate font-medium mb-1.5">
            {song.artist}
          </p>

          {/* Teglar qatori */}
          <div className="flex flex-wrap items-center gap-1.5">
            {isForeign && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                <FaLanguage className="text-[10px]" />
                <span>Tarjimasi bor</span>
              </span>
            )}

            {song.genre && (
              <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded-md bg-slate-800/90 text-slate-300 border border-slate-700">
                {song.genre}
              </span>
            )}

            {(song.isTrending || Number(song.plays) >= 900) && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-orange-500 to-rose-600 text-white text-[9px] font-extrabold shadow-sm animate-pulse">
                <FaFire className="text-[9px] text-amber-200" />
                <span>Trend</span>
              </span>
            )}

            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium">
              <FaHeadphones className="text-[9px]" />
              {song.plays || 0}
            </span>
          </div>
        </div>
      </div>

      {/* O'ng / Pastki tomondagi amallar */}
      <div
        className="flex items-center justify-end sm:justify-start gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t border-slate-800/70 sm:border-t-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Matn va Tarjima tugmasi */}
        {song.lyrics && song.lyrics.length > 0 && (
          <button
            onClick={() => onOpenLyrics && onOpenLyrics(song)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
              isForeign
                ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 shadow-sm active:scale-95'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 active:scale-95'
            }`}
            title="Qo'shiq matni va o'zbekcha tarjimasi"
          >
            <FaLanguage className="text-xs sm:text-sm text-amber-400" />
            <span className="hidden md:inline">{isForeign ? "Tarjimasi" : "Matni"}</span>
          </button>
        )}

        {/* Musiqani saqlash / yuklab olish tugmasi (Kompyuter va telefonda) */}
        <button
          onClick={handleDownload}
          className="p-2 sm:p-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition-all active:scale-90"
          title="Musiqani saqlash / yuklab olish (MP3)"
        >
          <FaDownload className="text-xs sm:text-sm" />
        </button>

        {/* Like tugmasi */}
        <button
          onClick={() => onToggleLike(song.id)}
          className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95 ${
            song.liked
              ? 'text-rose-500 bg-rose-500/10'
              : 'text-slate-400 hover:text-rose-500 hover:bg-slate-800'
          }`}
          title={song.liked ? "Yoqtirilganlardan o'chirish" : "Yoqtirish (Like)"}
        >
          {song.liked ? (
            <FaHeart className="text-xs sm:text-sm text-rose-500" />
          ) : (
            <FaRegHeart className="text-xs sm:text-sm" />
          )}
          <span className="text-[11px] font-medium">{song.likes || 0}</span>
        </button>

        {/* Izohlar */}
        <button
          onClick={() => onOpenComment(song)}
          className="flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition-all active:scale-95"
          title="Izohlar"
        >
          <FaRegComment className="text-xs" />
          {commentCount > 0 && <span className="text-[11px] font-medium">{commentCount}</span>}
        </button>

        {/* Admin o'chirish tugmasi (faqat admin bo'lsa) */}
        {isAdmin && onDeleteSong && (
          <button
            onClick={() => {
              if (window.confirm(`Haqiqatan ham "${song.title}" qo'shig'ini o'chirmoqchimisiz?`)) {
                onDeleteSong(song.id);
              }
            }}
            className="p-2 sm:p-2.5 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 transition-all text-xs active:scale-90"
            title="Qo'shiqni o'chirish (Admin)"
          >
            <FaTrashAlt />
          </button>
        )}

        {/* Play / Pause asosiy tugmasi */}
        <button
          onClick={() => onPlay(song)}
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all shadow-md active:scale-95 ${
            isPlayingCurrent
              ? 'bg-gradient-to-tr from-amber-500 via-orange-500 to-amber-600 text-slate-950 font-bold shadow-amber-500/30 ring-2 ring-amber-400/60 animate-glow-ring'
              : 'bg-slate-800 hover:bg-amber-500 text-slate-200 hover:text-slate-950'
          }`}
          title={isPlayingCurrent ? 'Pauza' : 'Ijro etish'}
        >
          {isPlayingCurrent ? <FaPause className="text-xs" /> : <FaPlay className="text-xs ml-0.5" />}
        </button>
      </div>
    </div>
  );
};

export default SongCard;
