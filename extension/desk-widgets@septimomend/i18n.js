// Widget language. Ukrainian is the source text everywhere (it is also what the LOE schedule
// logic, shared with the iPhone widget, produces); English is a phrase table applied on render.
// No gi:// imports: used by the extension, the Node service (notifications) and the tests.

export const LANGS = { uk: 'Українська', en: 'English' };

let current = 'uk';
export function setLang(lang) { current = Object.prototype.hasOwnProperty.call(LANGS, lang) ? lang : 'uk'; }
export function getLang() { return current; }

const EN = {
  // power widget
  'СВІТЛО ПОВЕРНЕТЬСЯ ЧЕРЕЗ': 'POWER BACK IN',
  'ДО ВІДКЛЮЧЕННЯ': 'OUTAGE IN',
  'ЗА ГРАФІКОМ НЕМАЄ, АЛЕ ЖИВЛЕННЯ Є': 'SCHEDULED OFF, BUT POWER IS ON',
  'ЖИВЛЕННЯ НЕМАЄ ПОЗА ГРАФІКОМ': 'NO POWER OUTSIDE THE SCHEDULE',
  'НЕМАЄ (ПОЗА ГРАФІКОМ)': 'OFF (UNSCHEDULED)',
  'ВІДКЛЮЧЕНО ВРУЧНУ': 'UNPLUGGED BY HAND',
  'СВІТЛА НЕМАЄ': 'NO POWER',
  'СВІТЛО Є': 'POWER ON',
  'ФАКТ НЕВІДОМИЙ': 'FACT UNKNOWN',
  'СЕРВІС НЕ ПРАЦЮЄ': 'SERVICE DOWN',
  'НЕМАЄ ДАНИХ': 'NO DATA',
  'ДАНІ ВІД': 'DATA FROM',
  'ОБЕРІТЬ ГРУПУ': 'PICK A GROUP',
  '(МОЖЕ ЗМІНИТИСЯ)': '(MAY CHANGE)',
  'ЗАЛИШИЛОСЬ ДО': 'REMAINING UNTIL',
  'ТРИВАЛІСТЬ': 'DURATION',
  'ДАЛІ: відключень у графіку немає': 'NEXT: no more outages scheduled',
  'ДАЛІ:': 'NEXT:',
  'ОСТАННІ ВІДКЛЮЧЕННЯ (ФАКТ)': 'RECENT OUTAGES (FACT)',
  'графік ще не опубліковано': 'schedule not published yet',
  'ще не опубліковано': 'not published yet',
  'до кінця графіка відключень немає': 'no more outages in the schedule',
  'відключень не заплановано': 'no outages planned',
  'немає зв’язку · перевірте сайт': 'offline · check the website',
  'немає зв’язку — перевірте сайт': 'offline — check the website',
  '— перевірте сайт': '— check the website',
  'для гр.': 'for gr.',
  'Клацніть ⚡ у верхній панелі → Група': 'Click ⚡ in the top bar → Group',
  'Відкрийте скрипт у Scriptable або вкажіть параметр віджета': 'Pick a group in the ⚡ menu',
  'станом на': 'as of',
  'поза графіком': 'unscheduled',
  'СЬОГОДНІ': 'TODAY',
  'ЗАВТРА': 'TOMORROW',
  'ФАКТ': 'FACT',
  'ГР.': 'GR.',
  '· НЕМАЄ': '· OFF',
  'немає': 'none',
  'ще': 'more',
  'завтра': 'tomorrow',
  'год': 'h',
  'хв': 'min',
  'д': 'd',
  'ГБ': 'GB',
  'лиш.': 'left',
  'ТЯГНІТЬ МИШЕЮ · ПОДВІЙНИЙ КЛІК — ГОТОВО': 'DRAG WITH THE MOUSE · DOUBLE-CLICK — DONE',
  // notifications (service)
  'Світло зникло': 'Power lost',
  'Світло повернулось': 'Power is back',
  'За графіком без світла': 'Scheduled outage',
  'За графіком до': 'Scheduled until',
  'За графіком. Наступних відключень у графіку немає.': 'Per schedule. No more outages scheduled.',
  'За графіком.': 'Per schedule.',
  'Наступне відключення:': 'Next outage:',
  'Без світла до': 'No power until',
  'Без світла': 'Without power for',
  '— відключення за графіком': '— scheduled outage',
  '— відключення о': '— outage at',
  '— світло має з’явитися': '— power should be back',
  'Через': 'In',
  'Гр.': 'Gr.',
  'до': 'until',
  // system, Firefox, terminal
  'БАТАРЕЯ': 'BATTERY',
  'ПРОЦЕСОР': 'CPU',
  'ДИСК': 'DISK',
  'від мережі': 'on AC',
  'заряджається': 'charging',
  'від батареї': 'on battery',
  'СИСТЕМА': 'SYSTEM',
  'ПОТОКІВ': 'THREADS',
  'ПРОФІЛІ · ВІДКРИТО': 'PROFILES · OPEN',
  '● відкрито': '● open',
  'профілів не знайдено': 'no profiles found',
  'немає даних від сервісу': 'no data from the service',
  'Відкрити термінал': 'Open terminal',
  'Відкрити poweron.loe.lviv.ua ↗': 'Open poweron.loe.lviv.ua ↗',
  'Відкрити': 'Open',
  'ТЕРМІНАЛ': 'TERMINAL',
  'Термінал': 'Terminal',
  'Не знайдено жодного термінала': 'No terminal found',
  // devices
  'ПРИСТРОЇ': 'DEVICES',
  'Пристрої': 'Devices',
  'пристроїв не знайдено': 'no devices found',
  'відключено': 'disconnected',
  'тому': 'ago',
  // menus
  'Світло має з’явитися': 'Power should be back',
  'Світло': 'Power',
  'Годинник: часові пояси': 'Clock: time zones',
  'Годинник': 'Clock',
  'Календар': 'Calendar',
  'Система': 'System',
  'Віджети': 'Widgets',
  '· сховано': '· hidden',
  'Показувати': 'Show',
  'Позиція:': 'Position:',
  'справа зверху': 'top right',
  'зліва зверху': 'top left',
  'справа знизу': 'bottom right',
  'зліва знизу': 'bottom left',
  'Розмір:': 'Size:',
  'Колір фону': 'Background colour',
  'Стиль:': 'Style:',
  'Креслення': 'Blueprint',
  'Рідке скло': 'Liquid glass',
  'Без рамки': 'Frameless',
  'Монітори:': 'Monitors:',
  'Монітор': 'Monitor',
  'монітор': 'monitor',
  '(основний)': '(primary)',
  'Основний': 'Primary',
  'відключений монітор': 'disconnected monitor',
  'основний': 'primary',
  'Усі': 'All',
  'усі': 'all',
  'Режим переміщення': 'Move mode',
  'Прозора верхня панель': 'Transparent top bar',
  'Кнопка «Згорнути всі вікна»': '«Show desktop» button',
  'Згорнути всі вікна': 'Show desktop',
  'Непрозора панель над розгорнутим вікном': 'Opaque top bar over a maximized window',
  'Група:': 'Group:',
  'не обрано': 'not set',
  'Сповіщення': 'Notifications',
  'За 15 хв до відключення': '15 min before an outage',
  'Початок відключення': 'Outage starts',
  'Факт: зникло / повернулось': 'Fact: lost / back',
  'Факт:': 'Fact:',
  'Сьогодні:': 'Today:',
  'Завтра:': 'Tomorrow:',
  'Це я відключив зарядку': 'I unplugged the charger myself',
  'Мова': 'Language',
};

const CYR = /[Ѐ-ӿ]/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// longest phrase first; a phrase only matches as whole words (no letter right before or after)
const RULES = Object.keys(EN).sort((a, b) => b.length - a.length)
  .map(k => [new RegExp(`(?<!\\p{L})${esc(k)}(?!\\p{L})`, 'gu'), EN[k]]);

export function tr(text, lang = current) {
  if (lang !== 'en' || typeof text !== 'string' || !CYR.test(text)) return text;
  let out = text;
  for (const [re, en] of RULES) {
    if (!CYR.test(out)) break;
    out = out.replace(re, en);
  }
  return out;
}
