import React, { useState, useEffect } from 'react';
import {
  FaShieldAlt,
  FaPlus,
  FaCommentDots,
  FaCrown,
  FaMobileAlt,
  FaCopy,
  FaCheck,
} from 'react-icons/fa';
import { getFeedbacks } from '../services/feedbackService';

const AdminTopBar = ({
  onOpenAddModal,
  onOpenAdminPanel,
  onOpenFeedbacks,
}) => {
  const [feedbacks, setFeedbacks] = useState([]);
  const [lanUrls, setLanUrls] = useState([]);
  const [showMobileInfo, setShowMobileInfo] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState('');

  const refreshCounts = () => {
    setFeedbacks(getFeedbacks());
  };

  useEffect(() => {
    refreshCounts();
    window.addEventListener('hb_feedback_updated', refreshCounts);

    fetch('/api/server-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.urls)) {
          setLanUrls(data.urls);
        }
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('hb_feedback_updated', refreshCounts);
    };
  }, []);

  const handleCopy = (url) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(''), 2000);
  };

  const pendingFeedbacks = feedbacks.filter((f) => f.status === 'pending');

  return (
    <div className="mb-6 p-3 sm:p-4 rounded-2xl sm:rounded-3xl bg-slate-900/90 border border-amber-500/30 shadow-xl shadow-amber-500/5 text-slate-100 select-none">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        
        {/* Chap: Admin Sarlavhasi */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-600 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/25 shrink-0">
            <FaCrown className="text-base text-slate-950" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-white tracking-wide">
              Admin Boshqaruv Markazi
            </h2>
            <p className="text-[11px] text-slate-400">
              Qo'shilgan musiqalar barcha foydalanuvchilar va mobil telefonlarda darhol ko'rinadi
            </p>
          </div>
        </div>

        {/* O'ng: Asosiy Amallar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Yangi Musiqa Qo'shish */}
          <button
            onClick={onOpenAddModal}
            className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black text-xs shadow-md shadow-orange-500/20 active:scale-95 transition-all flex items-center gap-1.5"
          >
            <FaPlus className="text-xs" />
            <span>+ Yangi musiqa</span>
          </button>

          {/* Telefonda ochish havolasi */}
          {lanUrls.length > 0 && (
            <button
              onClick={() => setShowMobileInfo((prev) => !prev)}
              className={`px-3 py-2 sm:py-2.5 rounded-xl border font-bold text-xs active:scale-95 transition-all flex items-center gap-1.5 ${
                showMobileInfo
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                  : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-700'
              }`}
              title="Mobil telefonda ochish manzili"
            >
              <FaMobileAlt className="text-xs text-emerald-400" />
              <span>Telefonda ochish</span>
            </button>
          )}

          {/* Fikrlar & Javoblar */}
          <button
            onClick={onOpenFeedbacks}
            className="px-3 py-2 sm:py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-xs active:scale-95 transition-all flex items-center gap-1.5"
            title="Fikrlar va savollarga javob qaytarish"
          >
            <FaCommentDots className="text-xs text-amber-400" />
            <span>Fikrlar</span>
            {pendingFeedbacks.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            )}
          </button>

          {/* Boshqaruv paneli */}
          <button
            onClick={onOpenAdminPanel}
            className="px-3 py-2 sm:py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs active:scale-95 transition-all flex items-center gap-1.5"
            title="Admin boshqaruv paneli"
          >
            <FaShieldAlt className="text-xs text-amber-500" />
            <span>Boshqaruv</span>
          </button>
        </div>

      </div>

      {/* Mobil telefonda ochish uchun tarmoq manzillari */}
      {showMobileInfo && lanUrls.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="text-slate-300">
            📱 Telefon va kompyuter bitta Wi-Fi da bo'lsa, telefoningiz brauzeriga shu manzilni oching:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {lanUrls.map((url) => (
              <button
                key={url}
                onClick={() => handleCopy(url)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-emerald-300 font-mono font-bold hover:bg-emerald-950/40 transition-all"
              >
                <span>{url}</span>
                {copiedUrl === url ? (
                  <FaCheck className="text-emerald-400 text-[10px]" />
                ) : (
                  <FaCopy className="text-slate-400 text-[10px]" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTopBar;
