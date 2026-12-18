// O'zbekiston telefon raqamlarini qat'iy tekshirish va real SMS Gateway (Eskiz.uz / Twilio) xizmati

// O'zbekiston mobil operatorlarining rasmiy kodlari:
// 90, 91 = Beeline
// 93, 94, 50 = Ucell
// 95, 99, 77 = Uzmobile (Uztelecom)
// 97, 88 = Mobiuz
// 98 = Perfectum
// 33 = Humans
// 20 = OQ
export const VALID_UZ_OPERATOR_CODES = new Set([
  '20',
  '33',
  '50',
  '55',
  '77',
  '88',
  '90',
  '91',
  '93',
  '94',
  '95',
  '97',
  '98',
  '99',
]);

// Soxta / test raqamlar (masalan: 0000000, 1111111, 1234567, 7654321)
const DUMMY_SUBSCRIBER_PATTERNS = [
  /^(\d)\1{6}$/, // 7 ta bir xil raqam: 0000000, 1111111, ..., 9999999
  /^0123456$/,
  /^1234567$/,
  /^2345678$/,
  /^3456789$/,
  /^9876543$/,
  /^8765432$/,
  /^7654321$/,
  /^6543210$/,
];

export function validateUzbekPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  let local9 = '';

  if (digits.length === 9) {
    local9 = digits;
  } else if (digits.length === 12 && digits.startsWith('998')) {
    local9 = digits.slice(3);
  } else {
    return {
      valid: false,
      error: "Telefon raqami +998 va 9 ta raqamdan iborat bo'lishi kerak (masalan: 90 345 67 89).",
    };
  }

  const operatorCode = local9.slice(0, 2);
  const subscriber = local9.slice(2);

  if (!VALID_UZ_OPERATOR_CODES.has(operatorCode)) {
    return {
      valid: false,
      error: `"+998 ${operatorCode}" — O'zbekistonda bunday mobil operator kodi mavjud emas! Mavjud kodlar: 90, 91, 93, 94, 95, 97, 98, 99, 88, 77, 50, 33, 20.`,
    };
  }

  if (DUMMY_SUBSCRIBER_PATTERNS.some((re) => re.test(subscriber))) {
    return {
      valid: false,
      error: "Iltimos, soxta raqam emas, o'zingizning haqiqiy ishlaydigan telefon raqamingizni kiriting!",
    };
  }

  // Operator nomini aniqlash
  let operatorName = 'Mobil operator';
  if (['90', '91'].includes(operatorCode)) operatorName = 'Beeline';
  else if (['93', '94', '50'].includes(operatorCode)) operatorName = 'Ucell';
  else if (['95', '99', '77'].includes(operatorCode)) operatorName = 'Uzmobile';
  else if (['97', '88'].includes(operatorCode)) operatorName = 'Mobiuz';
  else if (operatorCode === '98') operatorName = 'Perfectum';
  else if (operatorCode === '33') operatorName = 'Humans';
  else if (operatorCode === '20') operatorName = 'OQ';

  return {
    valid: true,
    phone: `+998${local9}`,
    digits12: `998${local9}`,
    operatorCode,
    operatorName,
  };
}

let cachedEskizToken = null;
let cachedEskizTokenExp = 0;

async function getEskizToken(email, password) {
  if (cachedEskizToken && Date.now() < cachedEskizTokenExp) {
    return cachedEskizToken;
  }

  const form = new URLSearchParams();
  form.append('email', email);
  form.append('password', password);

  const res = await fetch('https://notify.eskiz.uz/api/auth/login', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Eskiz login xatosi (${res.status}): ${text}`);
  }

  const data = await res.json();
  const token = data?.data?.token;
  if (!token) {
    throw new Error('Eskiz token olinmadi');
  }

  cachedEskizToken = token;
  cachedEskizTokenExp = Date.now() + 20 * 24 * 60 * 60 * 1000; // ~20 kun
  return token;
}

export function isRealSmsConfigured() {
  const hasEskiz = !!(process.env.ESKIZ_EMAIL && process.env.ESKIZ_PASSWORD);
  const hasTwilio = !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE_NUMBER
  );
  return { hasEskiz, hasTwilio, configured: hasEskiz || hasTwilio };
}

// Haqiqiy SMS yuborish (Eskiz.uz yoki Twilio orqali)
export async function sendRealSms({ phone, digits12, code }) {
  const messageText = `HB Music Pro tasdiqlash kodingiz: ${code}. Kod 2 daqiqa amal qiladi.`;
  const { hasEskiz, hasTwilio } = isRealSmsConfigured();

  // 1. Eskiz.uz (O'zbekiston uchun asosiy SMS Gateway)
  if (hasEskiz) {
    const token = await getEskizToken(process.env.ESKIZ_EMAIL, process.env.ESKIZ_PASSWORD);
    const form = new URLSearchParams();
    form.append('mobile_phone', digits12);
    form.append('message', messageText);
    form.append('from', process.env.ESKIZ_FROM || '4546');

    const res = await fetch('https://notify.eskiz.uz/api/message/sms/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || `Eskiz SMS yuborishda xato (${res.status})`);
    }
    return { delivered: true, provider: 'eskiz', details: data };
  }

  // 2. Twilio (Xalqaro SMS Gateway)
  if (hasTwilio) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const auth = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_PHONE_NUMBER;
    const form = new URLSearchParams();
    form.append('To', phone);
    form.append('From', from);
    form.append('Body', messageText);

    const basicAuth = Buffer.from(`${sid}:${auth}`).toString('base64');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || `Twilio SMS xatosi (${res.status})`);
    }
    return { delivered: true, provider: 'twilio', details: data };
  }

  // 3. SMS provayder ulanmagan
  return {
    delivered: false,
    provider: 'none',
  };
}
