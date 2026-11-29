import React, { useState, useEffect, useRef } from 'react';
import {
  FaLock,
  FaUser,
  FaEye,
  FaEyeSlash,
  FaArrowRight,
  FaCheckCircle,
  FaExclamationCircle,
  FaPhone,
  FaShieldAlt,
} from 'react-icons/fa';
import { useAuth } from '../hooks/useAuth';

// --- OTP Simulatsiya (haqiqiy SMS gateway o'rniga) ---
// Ishlab chiqish rejimida OTP konsol va alertda ko'rsatiladi
const otpSessions = {}; // { phone: { code, expiresAt, name } }

function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function sendOtpToPhone(phone, name) {
  const code = generateOtp();
  const expiresAt = Date.now() + 2 * 60 * 1000; // 2 daqiqa
  otpSessions[phone] = { code, expiresAt, name };

  // Dev rejimida ko'rsatish (haqiqiy loyihada Eskiz.uz / Twilio API ishlatiladi)
  console.log(`📱 SMS OTP → ${phone}: ${code} (2 daqiqa amal qiladi)`);
  setTimeout(() => {
    alert(`📱 Simulatsiya — SMS kodi:\n\nTelefon: ${phone}\nKod: ${code}\n\n(Haqiqiy loyihada bu kod telefoningizga keladi)`);
  }, 300);

  return { success: true };
}

function verifyOtp(phone, enteredCode) {
  const session = otpSessions[phone];
  if (!session) return { success: false, message: "SMS kodi topilmadi. Qayta yuboring." };
  if (Date.now() > session.expiresAt) {
    delete otpSessions[phone];
    return { success: false, message: "SMS kodining vaqti tugadi. Qayta yuboring." };
  }
  if (session.code !== enteredCode.trim()) {
    return { success: false, message: "SMS kodi noto'g'ri. Qaytadan kiriting." };
  }
  const name = session.name;
  delete otpSessions[phone];
  return { success: true, name };
}

// Uzbek telefon raqami validatsiyasi
function validatePhone(raw) {
  const digits = raw.replace(/\D/g, '');
  // +998XXXXXXXXX yoki 998XXXXXXXXX yoki 9XXXXXXXX
  if (digits.length === 9) return '+998' + digits;
  if (digits.length === 12 && digits.startsWith('998')) return '+' + digits;
  if (digits.length === 13 && digits.startsWith('998')) return '+' + digits.slice(1);
  return null;
}

const LoginScreen = () => {
  const { login, registerUser } = useAuth();

  const [mode, setMode] = useState('login'); // 'login' | 'register'

  // Login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register OTP fields
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regStep, setRegStep] = useState(1); // 1: ma'lumot kirish, 2: OTP tasdiqlash
  const [otpCode, setOtpCode] = useState(['', '', '', '', '', '']);
  const [otpTimer, setOtpTimer] = useState(0); // sekundlar
  const otpInputRefs = useRef([]);
  const timerRef = useRef(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [logoImgError, setLogoImgError] = useState(false);

  // Timer
  useEffect(() => {
    if (otpTimer > 0) {
      timerRef.current = setTimeout(() => setOtpTimer((t) => t - 1), 1000);
    }
    return () => clearTimeout(timerRef.current);
  }, [otpTimer]);

  // Reset on mode switch
  const switchMode = (m) => {
    setMode(m);
    setErrorMsg('');
    setSuccessMsg('');
    setRegStep(1);
    setOtpCode(['', '', '', '', '', '']);
    setOtpTimer(0);
  };

  // ── LOGIN ──
  const handleLoginSubmit = (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!username.trim() || !password.trim()) {
      setErrorMsg('Iltimos, login va parolni kiriting!');
      return;
    }
    setLoading(true);
    setTimeout(() => {
      const res = login(username, password);
      if (res.success) {
        setSuccessMsg(`Xush kelibsiz, ${res.user.name}!`);
      } else {
        setErrorMsg(res.message || "Login yoki parol noto'g'ri!");
        setLoading(false);
      }
    }, 350);
  };

  // ── REGISTER step 1: SMS yuborish ──
  const handleSendOtp = (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!regName.trim()) {
      setErrorMsg('Iltimos, ismingizni kiriting!');
      return;
    }
    const formatted = validatePhone(regPhone);
    if (!formatted) {
      setErrorMsg("Telefon raqam noto'g'ri! Masalan: 901234567");
      return;
    }
    setLoading(true);
    setTimeout(() => {
      sendOtpToPhone(formatted, regName.trim());
      setRegPhone(formatted);
      setRegStep(2);
      setOtpTimer(120);
      setOtpCode(['', '', '', '', '', '']);
      setLoading(false);
      setTimeout(() => otpInputRefs.current[0]?.focus(), 100);
    }, 500);
  };

  // ── OTP input handler ──
  const handleOtpChange = (index, value) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...otpCode];
    next[index] = digit;
    setOtpCode(next);
    if (digit && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpCode[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      setOtpCode(pasted.split(''));
      e.preventDefault();
    }
  };

  // ── REGISTER step 2: OTP tasdiqlash ──
  const handleVerifyOtp = (e) => {
    e.preventDefault();
    setErrorMsg('');
    const entered = otpCode.join('');
    if (entered.length < 6) {
      setErrorMsg("Iltimos, 6 ta raqamli kodni to'liq kiriting!");
      return;
    }
    setLoading(true);
    setTimeout(() => {
      const result = verifyOtp(regPhone, entered);
      if (result.success) {
        // Auto-ro'yxatdan o'tish
        const res = registerUser({
          username: regPhone,
          password: `hb_${Date.now()}`,
          name: result.name,
          phone: regPhone,
        });
        if (res.success) {
          setSuccessMsg(`Xush kelibsiz, ${result.name}! Hisobingiz muvaffaqiyatli yaratildi.`);
        } else {
          setErrorMsg(res.message || "Ro'yxatdan o'tishda xatolik yuz berdi!");
          setLoading(false);
        }
      } else {
        setErrorMsg(result.message);
        setLoading(false);
      }
    }, 400);
  };

  // Qayta SMS yuborish
  const handleResendOtp = () => {
    setErrorMsg('');
    setOtpCode(['', '', '', '', '', '']);
    sendOtpToPhone(regPhone, regName);
    setOtpTimer(120);
    setTimeout(() => otpInputRefs.current[0]?.focus(), 100);
  };

  const timerStr = otpTimer > 0
    ? `${String(Math.floor(otpTimer / 60)).padStart(2, '0')}:${String(otpTimer % 60).padStart(2, '0')}`
    : null;

  return (
    <div className="min-h-screen w-full bg-[#080c14] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden select-none">
      {/* Background ambient */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-gradient-to-tr from-amber-600/15 via-orange-600/10 to-indigo-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-amber-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">

        {/* Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-gradient-to-br from-amber-500 via-orange-600 to-amber-700 p-0.5 shadow-2xl shadow-amber-500/25 mb-4 ring-1 ring-white/20">
            <div className="w-full h-full bg-[#0b0f19] rounded-[22px] flex items-center justify-center overflow-hidden font-black text-amber-500 text-2xl tracking-tighter">
              {!logoImgError ? (
                <img
                  src="/logo.png"
                  alt="HB"
                  onError={() => setLogoImgError(true)}
                  className="w-12 h-12 object-cover rounded-xl"
                />
              ) : (
                <span>HB</span>
              )}
            </div>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center justify-center gap-2">
            <span>HB Music</span>
            <span className="text-xs px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/30 uppercase tracking-widest font-bold">
              Pro
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xs mx-auto">
            Professional audio platformasi. Tinglashni boshlash uchun tizimga kiring.
          </p>
        </div>

        {/* Card */}
        <div className="bg-[#0f172a]/85 backdrop-blur-2xl border border-slate-800/80 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-black/60 relative">

          {/* Tabs */}
          <div className="flex p-1 bg-slate-900/90 rounded-2xl border border-slate-800 mb-6">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                mode === 'login'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-lg'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Tizimga kirish
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-lg'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Yangi hisob
            </button>
          </div>

          {/* Error */}
          {errorMsg && (
            <div className="mb-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5">
              <FaExclamationCircle className="shrink-0 text-sm text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Success */}
          {successMsg && (
            <div className="mb-4 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2.5">
              <FaCheckCircle className="shrink-0 text-sm text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* ══ LOGIN FORM ══ */}
          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <FaUser className="text-amber-500 text-[10px]" />
                  <span>Foydalanuvchi nomi (Login)</span>
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  placeholder="Login kiriting..."
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-900/90 border border-slate-700/70 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <FaLock className="text-amber-500 text-[10px]" />
                  <span>Maxfiy parol</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Parolni kiriting..."
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-4 pr-11 py-3 rounded-2xl bg-slate-900/90 border border-slate-700/70 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors p-1"
                  >
                    {showPassword ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-700 text-white text-xs font-black tracking-wide shadow-lg shadow-orange-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Tizimga kirish</span>
                    <FaArrowRight className="text-[11px]" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* ══ REGISTER FORM ══ */}
          {mode === 'register' && (
            <>
              {/* Step 1: Ism + Telefon */}
              {regStep === 1 && (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <FaUser className="text-amber-500 text-[10px]" />
                      <span>To'liq ismingiz</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Masalan: Sardor Aliyev"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      className="w-full px-4 py-3 rounded-2xl bg-slate-900/90 border border-slate-700/70 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <FaPhone className="text-amber-500 text-[10px]" />
                      <span>Telefon raqam</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold select-none">
                        +998
                      </span>
                      <input
                        type="tel"
                        placeholder="90 123 45 67"
                        value={regPhone.replace(/^\+998/, '')}
                        onChange={(e) => setRegPhone(e.target.value.replace(/\D/g, '').slice(0, 9))}
                        className="w-full pl-14 pr-4 py-3 rounded-2xl bg-slate-900/90 border border-slate-700/70 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all tracking-widest"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 pl-1">Masalan: 90 123 45 67 (9 ta raqam)</p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-700 text-white text-xs font-black tracking-wide shadow-lg shadow-orange-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
                  >
                    {loading ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <FaPhone className="text-[11px]" />
                        <span>SMS kod yuborish</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Step 2: OTP tasdiqlash */}
              {regStep === 2 && (
                <form onSubmit={handleVerifyOtp} className="space-y-5">
                  {/* Izoh */}
                  <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-center">
                    <FaShieldAlt className="text-blue-400 text-2xl mx-auto mb-2" />
                    <p className="text-xs text-slate-300 font-semibold">
                      SMS kod yuborildi:
                    </p>
                    <p className="text-sm text-amber-400 font-black mt-0.5">{regPhone}</p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      6 ta raqamli kodni kiriting
                    </p>
                  </div>

                  {/* 6 ta OTP input */}
                  <div className="flex justify-center gap-2" onPaste={handleOtpPaste}>
                    {otpCode.map((digit, i) => (
                      <input
                        key={i}
                        ref={(el) => (otpInputRefs.current[i] = el)}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleOtpChange(i, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(i, e)}
                        className={`w-11 h-13 sm:w-12 sm:h-14 text-center text-lg font-black rounded-xl border-2 bg-slate-900 text-white transition-all focus:outline-none ${
                          digit
                            ? 'border-amber-500 bg-amber-500/10 shadow-md shadow-amber-500/20'
                            : 'border-slate-700 focus:border-amber-500'
                        }`}
                        style={{ height: '3.25rem' }}
                      />
                    ))}
                  </div>

                  {/* Timer */}
                  <div className="text-center">
                    {timerStr ? (
                      <p className="text-xs text-slate-400">
                        Kod amal qilish muddati:{' '}
                        <span className="text-amber-400 font-black">{timerStr}</span>
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={handleResendOtp}
                        className="text-xs text-amber-400 hover:text-amber-300 font-bold underline underline-offset-2"
                      >
                        Kodni qayta yuborish
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otpCode.join('').length < 6}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-700 text-white text-xs font-black tracking-wide shadow-lg shadow-orange-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <FaCheckCircle className="text-[11px]" />
                        <span>Tasdiqlash va kirish</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => { setRegStep(1); setErrorMsg(''); setOtpTimer(0); }}
                    className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    ← Orqaga qaytish
                  </button>
                </form>
              )}
            </>
          )}

        </div>

        <p className="text-center text-[11px] text-slate-500 mt-6 font-medium">
          HB Music Pro © 2026. Barcha huquqlar himoyalangan.
        </p>

      </div>
    </div>
  );
};

export default LoginScreen;
