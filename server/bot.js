import {
  addDebt,
  clearDebts,
  deleteDebt,
  getDebtStats,
  initStorage,
  listDebts,
} from './botStorage.js';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('❌ TELEGRAM_BOT_TOKEN .env faylida topilmadi!');
  process.exit(1);
}

const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

const BTN_ADD = "➕ Qarz qo'shish";
const BTN_LIST = "📋 Qarzdorlarni ko'rish";
const BTN_DELETE = "🗑 Qarzdorni o'chirish";
const BTN_TOTAL = "📊 Jami qarzlar";
const BTN_CANCEL = '❌ Bekor qilish';
const BTN_SKIP = "⏭ O'tkazib yuborish";

const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: BTN_ADD }, { text: BTN_LIST }],
    [{ text: BTN_DELETE }, { text: BTN_TOTAL }],
  ],
  resize_keyboard: true,
};

const CANCEL_KEYBOARD = {
  keyboard: [[{ text: BTN_CANCEL }]],
  resize_keyboard: true,
};

const NOTE_KEYBOARD = {
  keyboard: [[{ text: BTN_SKIP }], [{ text: BTN_CANCEL }]],
  resize_keyboard: true,
};

// Per-user conversation state for multi-step debt creation
const userSessions = new Map();

let running = true;
let updateOffset = 0;

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatMoney(amount) {
  const num = Math.round(Number(amount) || 0);
  return `${num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so'm`;
}

function formatDate(value) {
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  } catch {
    return '';
  }
}

function parseAmount(raw) {
  const cleaned = String(raw || '').replace(/[\s,_']/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

async function callTelegram(method, payload = {}, timeoutMs = 15000) {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json();
  if (!data.ok) {
    const err = new Error(`Telegram API xatosi (${method}): ${data.description || res.status}`);
    err.code = data.error_code;
    throw err;
  }
  return data.result;
}

async function sendMessage(chatId, text, replyMarkup = MAIN_KEYBOARD) {
  return callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: replyMarkup,
  });
}

function getWelcomeText() {
  return [
    'Salom, bizning botimizga xush kelibsiz! 📒',
    '<b>Bu sizning shaxsiy Qarz Daftaringiz.</b>',
    '',
    "🔒 Ma'lumotlaringiz faqat o'zingizga ko'rinadi va himoyalangan.",
    '',
    `• ➕ <b>Qarz qo'shish</b> — yangi qarz yozish`,
    `• 📋 <b>Qarzdorlarni ko'rish</b> — ro'yxatni ochish`,
    `• 🗑 <b>Qarzdorni o'chirish</b> — qarzni o'chirish`,
    `• 📊 <b>Jami qarzlar</b> — umumiy hisob`,
    '',
    'Boshlash uchun pastdagi tugmalardan birini bosing 👇',
  ].join('\n');
}

async function handleStart(chatId) {
  userSessions.delete(chatId);
  await sendMessage(chatId, getWelcomeText(), MAIN_KEYBOARD);
}

async function handleListDebts(chatId, ownerId) {
  userSessions.delete(chatId);
  const debts = await listDebts(ownerId);

  if (debts.length === 0) {
    await sendMessage(
      chatId,
      "📭 <b>Hozircha qarzlar ro'yxati bo'sh.</b>\n\nYangi qarz qo'shish uchun <b>➕ Qarz qo'shish</b> tugmasini bosing.",
      MAIN_KEYBOARD
    );
    return;
  }

  let total = 0;
  const lines = ["📋 <b>Qarzdorlar ro'yxati:</b>", ''];
  debts.forEach((item, index) => {
    total += item.amount;
    const dateStr = formatDate(item.createdAt);
    const notePart = item.note ? `\n   📝 <i>${escapeHtml(item.note)}</i>` : '';
    const datePart = dateStr ? ` • ${dateStr}` : '';
    lines.push(
      `${index + 1}. <b>${escapeHtml(item.debtorName)}</b> — <code>${formatMoney(item.amount)}</code>${datePart}${notePart}`
    );
  });

  lines.push('');
  lines.push(`📊 <b>Jami summa:</b> <code>${formatMoney(total)}</code> (${debts.length} ta yozuv)`);

  await sendMessage(chatId, lines.join('\n'), MAIN_KEYBOARD);
}

async function buildDeletePayload(ownerId) {
  const debts = await listDebts(ownerId);
  if (debts.length === 0) {
    return {
      text: "📭 <b>O'chirish uchun qarzlar topilmadi.</b>",
      replyMarkup: MAIN_KEYBOARD,
      isEmpty: true,
    };
  }

  const inlineKeyboard = debts.slice(0, 20).map((item, idx) => [
    {
      text: `🗑 ${idx + 1}. ${item.debtorName} — ${formatMoney(item.amount)}`,
      callback_data: `del:${item.id}`,
    },
  ]);

  if (debts.length > 1) {
    inlineKeyboard.push([{ text: "⚠️ Barchasini o'chirish", callback_data: 'del_all_ask' }]);
  }
  inlineKeyboard.push([{ text: '⬅️ Yopish', callback_data: 'close_del' }]);

  return {
    text: "🗑 <b>Qaysi qarzni o'chirmoqchisiz?</b>\nPastdan kerakli qarzdorni tanlang:",
    replyMarkup: { inline_keyboard: inlineKeyboard },
    isEmpty: false,
  };
}

async function handleDeleteMenu(chatId, ownerId) {
  userSessions.delete(chatId);
  const payload = await buildDeletePayload(ownerId);
  await sendMessage(chatId, payload.text, payload.replyMarkup);
}

async function handleTotalDebts(chatId, ownerId) {
  userSessions.delete(chatId);
  const stats = await getDebtStats(ownerId);

  if (stats.count === 0) {
    await sendMessage(
      chatId,
      "📊 <b>Jami qarzlar:</b> <code>0 so'm</code>\n\nHozircha hech qanday qarz yozilmagan.",
      MAIN_KEYBOARD
    );
    return;
  }

  const text = [
    '📊 <b>Umumiy hisob:</b>',
    '',
    `👥 Qarzdorlar soni: <b>${stats.uniqueDebtors} ta</b>`,
    `📝 Qarz yozuvlari: <b>${stats.count} ta</b>`,
    `💰 Jami qarz summasi: <b><code>${formatMoney(stats.totalAmount)}</code></b>`,
  ].join('\n');

  await sendMessage(chatId, text, MAIN_KEYBOARD);
}

async function handleAddStart(chatId) {
  userSessions.set(chatId, { step: 'awaiting_name' });
  await sendMessage(
    chatId,
    "➕ <b>Yangi qarz qo'shish</b>\n\n👤 Qarzdorning ismini kiriting:",
    CANCEL_KEYBOARD
  );
}

async function handleSessionInput(chatId, ownerId, text) {
  const session = userSessions.get(chatId);
  if (!session) return false;

  if (text === BTN_CANCEL || text === '/cancel') {
    userSessions.delete(chatId);
    await sendMessage(chatId, '❌ Amal bekor qilindi.', MAIN_KEYBOARD);
    return true;
  }

  if (session.step === 'awaiting_name') {
    const cleanName = text.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      await sendMessage(
        chatId,
        "⚠️ Iltimos, qarzdor ismini to'g'ri kiriting (kamida 2 ta belgi):",
        CANCEL_KEYBOARD
      );
      return true;
    }

    session.debtorName = cleanName;
    session.step = 'awaiting_amount';
    await sendMessage(
      chatId,
      `👤 Qarzdor: <b>${escapeHtml(cleanName)}</b>\n\n💵 Qarz summasini kiriting (so'mda, masalan: <code>150000</code>):`,
      CANCEL_KEYBOARD
    );
    return true;
  }

  if (session.step === 'awaiting_amount') {
    const amount = parseAmount(text);
    if (!amount) {
      await sendMessage(
        chatId,
        "⚠️ Summani faqat musbat son ko'rinishida kiriting (masalan: <code>150000</code>):",
        CANCEL_KEYBOARD
      );
      return true;
    }

    session.amount = amount;
    session.step = 'awaiting_note';
    await sendMessage(
      chatId,
      `💵 Summa: <code>${formatMoney(amount)}</code>\n\n📝 Izoh kiriting (ixtiyoriy, yoki <b>${BTN_SKIP}</b> tugmasini bosing):`,
      NOTE_KEYBOARD
    );
    return true;
  }

  if (session.step === 'awaiting_note') {
    const note = text === BTN_SKIP ? '' : text.trim().slice(0, 200);
    const saved = await addDebt(ownerId, {
      debtorName: session.debtorName,
      amount: session.amount,
      note,
    });
    userSessions.delete(chatId);

    const lines = [
      "✅ <b>Qarz muvaffaqiyatli saqlandi!</b>",
      '',
      `👤 Qarzdor: <b>${escapeHtml(saved.debtorName)}</b>`,
      `💵 Summa: <code>${formatMoney(saved.amount)}</code>`,
    ];
    if (saved.note) {
      lines.push(`📝 Izoh: <i>${escapeHtml(saved.note)}</i>`);
    }

    await sendMessage(chatId, lines.join('\n'), MAIN_KEYBOARD);
    return true;
  }

  return false;
}

async function handleMessage(message) {
  if (!message || !message.chat || typeof message.text !== 'string') return;

  const chatId = message.chat.id;
  const ownerId = message.from?.id ?? chatId;
  const text = message.text.trim();

  if (text.startsWith('/start')) {
    await handleStart(chatId);
    return;
  }

  if (text === BTN_ADD) {
    await handleAddStart(chatId);
    return;
  }

  if (text === BTN_LIST) {
    await handleListDebts(chatId, ownerId);
    return;
  }

  if (text === BTN_DELETE) {
    await handleDeleteMenu(chatId, ownerId);
    return;
  }

  if (text === BTN_TOTAL) {
    await handleTotalDebts(chatId, ownerId);
    return;
  }

  const handledBySession = await handleSessionInput(chatId, ownerId, text);
  if (handledBySession) return;

  await sendMessage(
    chatId,
    "👇 Quyidagi tugmalardan birini tanlang yoki /start buyrug'ini yuboring.",
    MAIN_KEYBOARD
  );
}

async function handleCallbackQuery(callbackQuery) {
  const id = callbackQuery.id;
  const data = callbackQuery.data || '';
  const msg = callbackQuery.message;
  const chatId = msg?.chat?.id;
  const messageId = msg?.message_id;
  const ownerId = callbackQuery.from?.id ?? chatId;

  if (!chatId || !messageId) {
    await callTelegram('answerCallbackQuery', { callback_query_id: id });
    return;
  }

  if (data === 'close_del') {
    await callTelegram('answerCallbackQuery', { callback_query_id: id });
    await callTelegram('deleteMessage', { chat_id: chatId, message_id: messageId }).catch(() => {});
    return;
  }

  if (data === 'del_all_ask') {
    await callTelegram('answerCallbackQuery', { callback_query_id: id });
    await callTelegram('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: "⚠️ <b>Rostdan ham barcha qarzlarni o'chirmoqchimisiz?</b>",
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Ha, barchasini o'chirish", callback_data: 'del_all_confirm' },
            { text: '❌ Bekor qilish', callback_data: 'del_back' },
          ],
        ],
      },
    });
    return;
  }

  if (data === 'del_back') {
    await callTelegram('answerCallbackQuery', { callback_query_id: id });
    const payload = await buildDeletePayload(ownerId);
    await callTelegram('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: payload.text,
      parse_mode: 'HTML',
      reply_markup: payload.isEmpty ? undefined : payload.replyMarkup,
    });
    return;
  }

  if (data === 'del_all_confirm') {
    const count = await clearDebts(ownerId);
    await callTelegram('answerCallbackQuery', {
      callback_query_id: id,
      text: `${count} ta qarz o'chirildi`,
    });
    await callTelegram('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: `🗑 <b>Barcha qarzlar o'chirildi</b> (${count} ta yozuv).`,
      parse_mode: 'HTML',
    });
    return;
  }

  if (data.startsWith('del:')) {
    const debtId = Number(data.slice(4));
    const removed = await deleteDebt(ownerId, debtId);

    if (!removed) {
      await callTelegram('answerCallbackQuery', {
        callback_query_id: id,
        text: "Bu qarz allaqachon o'chirilgan.",
        show_alert: true,
      });
    } else {
      await callTelegram('answerCallbackQuery', {
        callback_query_id: id,
        text: `${removed.debtorName} o'chirildi ✅`,
      });
    }

    const payload = await buildDeletePayload(ownerId);
    const header = removed
      ? `✅ <b>${escapeHtml(removed.debtorName)}</b> (${formatMoney(removed.amount)}) o'chirildi.\n\n`
      : '';

    await callTelegram('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: `${header}${payload.text}`,
      parse_mode: 'HTML',
      reply_markup: payload.isEmpty ? undefined : payload.replyMarkup,
    });
  }
}

async function pollUpdates() {
  while (running) {
    try {
      const updates = await callTelegram(
        'getUpdates',
        {
          offset: updateOffset,
          timeout: 30,
          allowed_updates: ['message', 'callback_query'],
        },
        40000
      );

      for (const update of updates) {
        updateOffset = update.update_id + 1;
        try {
          if (update.message) {
            await handleMessage(update.message);
          } else if (update.callback_query) {
            await handleCallbackQuery(update.callback_query);
          }
        } catch (err) {
          console.error('Update qayta ishlashda xato:', err.message);
        }
      }
    } catch (err) {
      if (!running) break;
      console.error('Polling xatosi:', err.message);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

async function main() {
  await initStorage();

  while (running) {
    try {
      const me = await callTelegram('getMe');
      await callTelegram('deleteWebhook', { drop_pending_updates: false });
      await callTelegram('setMyCommands', {
        commands: [
          { command: 'start', description: 'Botni ishga tushirish / Bosh menyu' },
          { command: 'cancel', description: 'Joriy amalni bekor qilish' },
        ],
      });

      console.log(`🤖 Bot ishga tushdi: @${me.username} (${me.first_name})`);
      await pollUpdates();
      break;
    } catch (err) {
      if (err.code === 401 || err.code === 404) {
        throw err;
      }
      console.error('Telegram API ulanish xatosi (5 soniyadan keyin qayta uriniladi):', err.cause?.code || err.message);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

function shutdown(signal) {
  console.log(`\n🛑 ${signal} qabul qilindi, bot to'xtatilmoqda...`);
  running = false;
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main().catch((err) => {
  console.error('❌ Bot ishga tushmadi:', err);
  process.exit(1);
});
