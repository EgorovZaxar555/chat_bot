const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const validator = require('validator');
require('dotenv').config();

// Конфигурация
const BOT_TOKEN = process.env.BOT_TOKEN || '8363825846:AAFJN2ovpRTwlfORfzFYexpii-zEUj1d15o';
const YANDEX_FORM_URL = 'https://forms.yandex.ru/u/68e4873090fa7b1ea7fd66d3/';
const ADMIN_IDS = process.env.ADMIN_IDS ? process.env.ADMIN_IDS.split(',').map(Number) : [];

// ID полей Яндекс Формы (нужно получить из инспектора)
const YF_FIELDS = {
  name: 'entry.9008959065370268',
  age: 'entry.96199',
  city: 'entry.9008959062102720',
  phone: 'entry.9008959062204064',
  email: 'entry.9008959062238656',
  tracks: 'entry.9008959062398640',
  format: 'entry.9008959065060628',
  source: 'entry.9008959065150900',
  detail: 'entry.9008959065231916',
  consent: 'entry.9008959065179340'
};

// Опции для клавиатур
const TRACK_OPTIONS = [
  "Информатика и вычислительная техника",
  "Ядерная энергетика и теплофизика",
  "Химическая технология",
  "Материаловедение",
  "Экономика/менеджмент",
  "Гуманитарные направления",
  "Ещё не определился(ась)"
];

const FORMAT_OPTIONS = ["Очная", "Очно-заочная", "Заочная"];
const SOURCE_OPTIONS = ["Выставка", "Профориентация в школе", "Ярмарка/День карьеры", "Другое"];

// Создание бота
const bot = new TelegramBot(BOT_TOKEN, { polling: true });

// Хранилище состояний пользователей
const userStates = new Map();

class UserState {
  constructor(chatId) {
    this.chatId = chatId;
    this.step = 'start';
    this.data = {
      name: '',
      age: '',
      city: '',
      phone: '',
      email: '',
      tracks: [],
      studyFormat: '',
      source: '',
      detail: '',
      consent: false
    };
  }
}

// Вспомогательные функции
function createKeyboard(options, columns = 2, addBack = true) {
  const keyboard = [];
  for (let i = 0; i < options.length; i += columns) {
    keyboard.push(options.slice(i, i + columns));
  }
  if (addBack) {
    keyboard.push(['◀ Назад']);
  }
  return {
    keyboard: keyboard,
    resize_keyboard: true
  };
}

function removeKeyboard() {
  return {
    remove_keyboard: true
  };
}

function normalizePhone(phone) {
  // Удаляем все нецифровые символы кроме +
  const cleaned = phone.replace(/[^\d+]/g, '');
  
  // Если номер начинается с 8, заменяем на +7
  if (cleaned.startsWith('8')) {
    return '+7' + cleaned.slice(1);
  }
  
  // Если номер без кода страны, добавляем +7
  if (cleaned.length === 10) {
    return '+7' + cleaned;
  }
  
  return cleaned;
}

function validateEmail(email) {
  return validator.isEmail(email);
}

function validatePhone(phone) {
  const normalized = normalizePhone(phone);
  return validator.isMobilePhone(normalized, 'ru-RU');
}

// Функция отправки данных в Яндекс Форму
async function submitToYandexForm(userData) {
  try {
    const formData = new URLSearchParams();
    
    // Заполняем текстовые поля
    formData.append(YF_FIELDS.name, userData.name);
    formData.append(YF_FIELDS.age, userData.age);
    formData.append(YF_FIELDS.city, userData.city);
    formData.append(YF_FIELDS.phone, userData.phone);
    formData.append(YF_FIELDS.email, userData.email);
    formData.append(YF_FIELDS.detail, userData.detail);
    
    // Множественный выбор (направления)
    userData.tracks.forEach(track => {
      formData.append(YF_FIELDS.tracks, track);
    });
    
    // Одиночный выбор (формат обучения)
    formData.append(YF_FIELDS.format, userData.studyFormat);
    
    // Одиночный выбор (источник)
    formData.append(YF_FIELDS.source, userData.source);
    
    // Согласие
    formData.append(YF_FIELDS.consent, userData.consent ? 'Да' : 'Нет');
    
    const response = await axios.post(YANDEX_FORM_URL, formData, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    return response.status === 200;
  } catch (error) {
    console.error('Ошибка отправки в Яндекс Форму:', error);
    return false;
  }
}

// Обработчики бота

// Команда /start
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const userState = new UserState(chatId);
  userStates.set(chatId, userState);
  
  const welcomeText = `👋 <b>Добро пожаловать!</b>

Я - бот Северского технологического института НИЯУ МИФИ.
Помогу вам оставить контакты для связи с приёмной комиссией.

Начнём? Напишите, пожалуйста, ваше <b>ФИО</b> (как в документе).`;
  
  bot.sendMessage(chatId, welcomeText, {
    parse_mode: 'HTML',
    reply_markup: removeKeyboard()
  });
  
  userState.step = 'name';
});

// Обработка сообщений по шагам
bot.on('message', (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  const userState = userStates.get(chatId);
  
  if (!userState) return;
  
  switch (userState.step) {
    case 'name':
      handleNameStep(msg, userState);
      break;
    case 'age':
      handleAgeStep(msg, userState);
      break;
    case 'city':
      handleCityStep(msg, userState);
      break;
    case 'phone':
      handlePhoneStep(msg, userState);
      break;
    case 'email':
      handleEmailStep(msg, userState);
      break;
    case 'tracks':
      handleTracksStep(msg, userState);
      break;
    case 'studyFormat':
      handleStudyFormatStep(msg, userState);
      break;
    case 'source':
      handleSourceStep(msg, userState);
      break;
    case 'detail':
      handleDetailStep(msg, userState);
      break;
    case 'consent':
      handleConsentStep(msg, userState);
      break;
  }
});

// Шаг 1: ФИО
function handleNameStep(msg, userState) {
  const name = msg.text.trim();
  
  if (name.split(' ').length < 2) {
    bot.sendMessage(userState.chatId, '❌ Укажите, пожалуйста, фамилию и имя (можно отчество).');
    return;
  }
  
  userState.data.name = name;
  userState.step = 'age';
  
  bot.sendMessage(userState.chatId, '✅ Отлично! Теперь укажите, пожалуйста, <b>возраст</b> или <b>класс/курс</b>.\n\n<i>Например: 17 лет / 11 класс / 2 курс</i>', {
    parse_mode: 'HTML'
  });
}

// Шаг 2: Возраст
function handleAgeStep(msg, userState) {
  userState.data.age = msg.text.trim();
  userState.step = 'city';
  
  bot.sendMessage(userState.chatId, '📍 Укажите, пожалуйста, <b>город/населённый пункт</b>, где вы живёте.', {
    parse_mode: 'HTML'
  });
}

// Шаг 3: Город
function handleCityStep(msg, userState) {
  userState.data.city = msg.text.trim();
  userState.step = 'phone';
  
  bot.sendMessage(userState.chatId, '📞 Оставьте, пожалуйста, <b>номер телефона</b> для связи.\n\n<i>Можно в любом формате: +7 999 123-45-67 или 89991234567</i>', {
    parse_mode: 'HTML'
  });
}

// Шаг 4: Телефон
function handlePhoneStep(msg, userState) {
  if (!validatePhone(msg.text)) {
    bot.sendMessage(userState.chatId, '❌ Не похоже на валидный номер телефона. Попробуйте ввести ещё раз.\n\n<i>Пример: +7 999 123-45-67</i>', {
      parse_mode: 'HTML'
    });
    return;
  }
  
  userState.data.phone = normalizePhone(msg.text);
  userState.step = 'email';
  
  bot.sendMessage(userState.chatId, '📧 Укажите, пожалуйста, <b>email</b> для связи.', {
    parse_mode: 'HTML'
  });
}

// Шаг 5: Email
function handleEmailStep(msg, userState) {
  if (!validateEmail(msg.text)) {
    bot.sendMessage(userState.chatId, '❌ Не похоже на корректный email. Попробуйте ещё раз.\n\n<i>Пример: ivanov@mail.ru</i>', {
      parse_mode: 'HTML'
    });
    return;
  }
  
  userState.data.email = msg.text.trim();
  userState.step = 'tracks';
  
  const keyboard = createKeyboard(TRACK_OPTIONS, 1);
  
  bot.sendMessage(userState.chatId, '🎯 <b>Выберите интересующие направления подготовки</b>\n\nМожно выбрать несколько вариантов (по одному за раз).\nКогда закончите — напишите <b>«Готово»</b>.', {
    parse_mode: 'HTML',
    reply_markup: keyboard
  });
}

// Шаг 6: Направления подготовки
function handleTracksStep(msg, userState) {
  const text = msg.text.trim();
  
  if (text === '◀ Назад') {
    userState.step = 'email';
    bot.sendMessage(userState.chatId, '↩️ Вернёмся к email. Введите корректный адрес:', {
      reply_markup: removeKeyboard()
    });
    return;
  }
  
  if (text.toLowerCase() === 'готово') {
    if (userState.data.tracks.length === 0) {
      bot.sendMessage(userState.chatId, '❌ Нужно выбрать хотя бы одно направление или указать «Ещё не определился(ась)».');
      return;
    }
    
    userState.step = 'studyFormat';
    const keyboard = createKeyboard(FORMAT_OPTIONS, 2);
    
    bot.sendMessage(userState.chatId, '📚 Выберите предпочтительный <b>формат обучения</b>:', {
      parse_mode: 'HTML',
      reply_markup: keyboard
    });
    return;
  }
  
  if (!TRACK_OPTIONS.includes(text)) {
    bot.sendMessage(userState.chatId, '❌ Пожалуйста, выберите вариант с клавиатуры или напишите «Готово».');
    return;
  }
  
  if (!userState.data.tracks.includes(text)) {
    userState.data.tracks.push(text);
    
    const remaining = TRACK_OPTIONS.filter(opt => !userState.data.tracks.includes(opt));
    if (remaining.length > 0) {
      bot.sendMessage(userState.chatId, `✅ <b>Добавлено:</b> ${text}\n\nМожно выбрать ещё или напишите <b>«Готово»</b>.`, {
        parse_mode: 'HTML'
      });
    } else {
      bot.sendMessage(userState.chatId, `✅ <b>Добавлено:</b> ${text}\n\nВы выбрали все направления. Напишите <b>«Готово»</b>.`, {
        parse_mode: 'HTML'
      });
    }
  } else {
    bot.sendMessage(userState.chatId, 'ℹ️ Эта опция уже выбрана. Напишите <b>«Готово»</b>, если закончили.', {
      parse_mode: 'HTML'
    });
  }
}

// Шаг 7: Формат обучения
function handleStudyFormatStep(msg, userState) {
  if (!FORMAT_OPTIONS.includes(msg.text)) {
    bot.sendMessage(userState.chatId, '❌ Пожалуйста, выберите формат обучения с клавиатуры.');
    return;
  }
  
  userState.data.studyFormat = msg.text;
  userState.step = 'source';
  
  const keyboard = createKeyboard(SOURCE_OPTIONS, 2);
  
  bot.sendMessage(userState.chatId, '🤝 <b>Где мы с вами познакомились?</b>\n\nВыберите источник:', {
    parse_mode: 'HTML',
    reply_markup: keyboard
  });
}

// Шаг 8: Источник
function handleSourceStep(msg, userState) {
  if (!SOURCE_OPTIONS.includes(msg.text)) {
    bot.sendMessage(userState.chatId, '❌ Пожалуйста, выберите вариант с клавиатуры.');
    return;
  }
  
  userState.data.source = msg.text;
  userState.step = 'detail';
  
  bot.sendMessage(userState.chatId, '📝 <b>Уточните, пожалуйста, название события/школы/города</b>\n\n<i>Например: Выставка "Образование и карьера" в Томске, Школа №15 г. Северска, и т.д.</i>', {
    parse_mode: 'HTML',
    reply_markup: removeKeyboard()
  });
}

// Шаг 9: Детали источника
function handleDetailStep(msg, userState) {
  userState.data.detail = msg.text.trim();
  userState.step = 'consent';
  
  const keyboard = {
    keyboard: [
      ['✅ Да, согласен(а)', '❌ Нет'],
      ['◀ Назад']
    ],
    resize_keyboard: true
  };
  
  const consentText = `📋 <b>СОГЛАСИЕ НА ОБРАБОТКУ ПЕРСОНАЛЬНЫХ ДАННЫХ</b>

Подтвердите, пожалуйста, согласие на обработку ваших персональных данных 
<b>Северский технологический институт НИЯУ МИФИ</b> в целях обратной связи 
и информирования об образовательных программах.

С условиями и сроками обработки ознакомлен(а). 
Для связи указан email: <b>priem_sti@mephi.ru</b>

Вы даёте согласие на хранение и использование указанных контактов 
в соответствии с Политикой обработки ПДн.`;
  
  bot.sendMessage(userState.chatId, consentText, {
    parse_mode: 'HTML',
    reply_markup: keyboard
  });
}

// Шаг 10: Согласие
async function handleConsentStep(msg, userState) {
  if (msg.text === '◀ Назад') {
    userState.step = 'source';
    const keyboard = createKeyboard(SOURCE_OPTIONS, 2);
    
    bot.sendMessage(userState.chatId, '↩️ Выберите источник контакта заново:', {
      reply_markup: keyboard
    });
    return;
  }
  
  if (msg.text !== '✅ Да, согласен(а)') {
    bot.sendMessage(userState.chatId, '❌ <b>Без согласия мы не можем сохранить ваши контакты.</b>\n\nЕсли передумаете — начните заново командой /start', {
      parse_mode: 'HTML',
      reply_markup: removeKeyboard()
    });
    userStates.delete(userState.chatId);
    return;
  }
  
  userState.data.consent = true;
  
  // Отправляем данные в Яндекс Форму
  const success = await submitToYandexForm(userState.data);
  
  if (success) {
    const successText = `🎉 <b>ПОЗДРАВЛЯЕМ!</b>

Все ваши данные успешно сохранены в системе Северского технологического института НИЯУ МИФИ.

<b>Что дальше?</b>
• Специалисты приёмной комиссии свяжутся с вами в ближайшее время
• Вы получите информацию о поступлении и образовательных программах
• По всем вопросам обращайтесь: priem_sti@mephi.ru

<i>Желаем успехов в поступлении! 🎓</i>`;
    
    bot.sendMessage(userState.chatId, successText, {
      parse_mode: 'HTML',
      reply_markup: removeKeyboard()
    });
    
    // Уведомление админам
    notifyAdmins(userState.data);
    
  } else {
    bot.sendMessage(userState.chatId, '❌ Произошла ошибка при сохранении данных. Пожалуйста, попробуйте позже или свяжитесь с нами напрямую: priem_sti@mephi.ru', {
      reply_markup: removeKeyboard()
    });
  }
  
  userStates.delete(userState.chatId);
}

// Уведомление администраторов
function notifyAdmins(userData) {
  const adminText = `🆕 <b>НОВАЯ ЗАЯВКА ОТ АБИТУРИЕНТА</b>

👤 <b>ФИО:</b> ${userData.name}
📞 <b>Телефон:</b> ${userData.phone}
📧 <b>Email:</b> ${userData.email}
🏙️ <b>Город:</b> ${userData.city}
🎯 <b>Направления:</b> ${userData.tracks.join(', ')}
📚 <b>Формат:</b> ${userData.studyFormat}
📍 <b>Источник:</b> ${userData.source} — ${userData.detail}`;
  
  ADMIN_IDS.forEach(adminId => {
    bot.sendMessage(adminId, adminText, { parse_mode: 'HTML' })
      .catch(err => console.error(`Не удалось отправить уведомление админу ${adminId}:`, err));
  });
}

// Обработка ошибок
bot.on('polling_error', (error) => {
  console.error('Polling error:', error);
});

bot.on('webhook_error', (error) => {
  console.error('Webhook error:', error);
});

// Запуск бота
console.log('🤖 Бот STI MEPHI запущен и работает...');
console.log('Бот будет работать круглосуточно');

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('🛑 Остановка бота...');
  bot.stopPolling();
  process.exit();
});

process.on('SIGTERM', () => {
  console.log('🛑 Остановка бота...');
  bot.stopPolling();
  process.exit();
});