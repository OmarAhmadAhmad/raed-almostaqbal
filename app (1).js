'use strict';

const main = document.getElementById('main');
const progress = document.getElementById('progress');
const themeBtn = document.getElementById('theme');
const fontDown = document.getElementById('font-down');
const fontUp = document.getElementById('font-up');

let stories = [];
let current = null; // مفتاح القصة المفتوحة: "id/level"
let saveTimer = 0;

/* التخزين: قد يكون ممنوعًا في التصفح الخاص */
const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem('raed:' + key)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem('raed:' + key, JSON.stringify(value)); } catch { /* نتجاهل */ }
  }
};

/* إنشاء عنصر بنص آمن (دون innerHTML) */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/* الوضع الليلي */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.setAttribute('aria-pressed', String(theme === 'dark'));
}
setTheme(store.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
  store.set('theme', next);
});

/* حجم الخط */
let fontSize = store.get('font') || 1.25;
function setFont(size) {
  const anchor = current ? findPosition() : null;
  fontSize = Math.min(1.9, Math.max(1, size));
  document.documentElement.style.setProperty('--reader-size', fontSize + 'rem');
  store.set('font', fontSize);
  if (anchor) goTo(anchor);
}
setFont(fontSize);
fontDown.addEventListener('click', () => setFont(fontSize - 0.125));
fontUp.addEventListener('click', () => setFont(fontSize + 0.125));

/* موضع القراءة: أول عنصر ظاهر تحت الشريط العلوي، ونسبة ما قُرئ منه */
function findPosition() {
  const top = document.querySelector('.topbar').offsetHeight + 16;
  for (const node of main.querySelectorAll('[data-pos]')) {
    const box = node.getBoundingClientRect();
    if (box.bottom > top) {
      return { pos: node.dataset.pos, part: Math.max(0, (top - box.top) / box.height) };
    }
  }
  return null;
}

function goTo({ pos, part = 0 }) {
  const node = main.querySelector(`[data-pos="${CSS.escape(pos)}"]`);
  if (!node) return;
  node.scrollIntoView();
  if (part > 0) window.scrollBy(0, part * node.getBoundingClientRect().height);
}

function savePosition() {
  clearTimeout(saveTimer);
  if (!current) return;
  const position = findPosition();
  if (position) store.set('pos:' + current, position);
}

function updateProgress() {
  const max = document.documentElement.scrollHeight - innerHeight;
  progress.firstElementChild.style.width = (max > 0 ? Math.min(100, (scrollY / max) * 100) : 0) + '%';
}

addEventListener('scroll', () => {
  if (!current) return;
  updateProgress();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(savePosition, 250);
}, { passive: true });
addEventListener('pagehide', savePosition);

/* صفحة المكتبة */
function renderLibrary() {
  document.title = 'رائد المستقبل | عِش الحكاية';
  const cards = stories.map(story => {
    const links = Object.entries(story.levels).map(([key, level]) => {
      const saved = store.get(`pos:${story.id}/${key}`);
      const text = (saved ? 'تابع القراءة: ' : '') + level.label;
      return el('a', { class: 'btn', href: `#/${story.id}/${key}` }, text);
    });
    return el('article', { class: 'card' },
      el('h2', {}, story.title),
      el('p', { class: 'muted' }, story.subtitle),
      el('div', { class: 'levels' }, ...links));
  });
  main.replaceChildren(el('h1', {}, 'المكتبة'), ...cards);
}

/* صفحة القارئ: كل الفصول متصلة */
function renderChapter(chapter) {
  const section = el('section', {}, el('h2', { 'data-pos': chapter.id }, chapter.title));
  if (chapter.image) {
    section.append(el('figure', {},
      el('img', { src: chapter.image.src, alt: chapter.image.alt || '', loading: 'lazy' })));
  }
  if (chapter.paragraphs.length === 0) {
    section.append(el('p', { class: 'pending' }, 'هذا الفصل قيد الكتابة.'));
  }
  chapter.paragraphs.forEach((text, i) => {
    section.append(el('p', { 'data-pos': `${chapter.id}:${i}` }, text));
  });
  return section;
}

function renderSources(sources) {
  const items = sources.map(source => el('li', {},
    el('a', { href: source.url, target: '_blank', rel: 'noopener' }, source.title),
    el('span', { class: 'muted' }, ` (${source.grade})`)));
  return el('details', { class: 'sources' }, el('summary', {}, 'المراجع ودرجة الثبوت'), el('ul', {}, ...items));
}

function renderReader(story, levelKey) {
  const level = story.levels[levelKey];
  document.title = `${story.title} | ${level.label}`;

  const tocItems = level.chapters.map(chapter => {
    const button = el('button', { type: 'button' }, chapter.title);
    button.addEventListener('click', () => goTo({ pos: chapter.id }));
    return el('li', {}, button);
  });

  main.replaceChildren(
    el('h1', {}, story.title),
    el('p', { class: 'muted' }, level.label),
    el('details', { class: 'toc' }, el('summary', {}, 'الفصول'), el('ol', {}, ...tocItems)),
    el('div', { class: 'story' }, ...level.chapters.map(renderChapter)),
    renderSources(story.sources || []));
}

/* التنقل: #/ للمكتبة و #/id/level للقارئ */
function route() {
  savePosition();
  current = null;
  const [, id, levelKey] = location.hash.split('/');
  const story = stories.find(s => s.id === id);
  const reading = Boolean(story && Object.hasOwn(story.levels, levelKey));

  fontDown.hidden = fontUp.hidden = progress.hidden = !reading;

  if (!reading) {
    renderLibrary();
    scrollTo(0, 0);
    return;
  }

  renderReader(story, levelKey);
  scrollTo(0, 0);
  const key = `${id}/${levelKey}`;
  const saved = store.get('pos:' + key);
  document.fonts.ready.then(() => {
    if (location.hash !== `#/${key}`) return;
    if (saved) goTo(saved);
    current = key;
    updateProgress();
  });
}

/* رابط التخطي ينقل التركيز دون تغيير عنوان الصفحة */
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});

async function start() {
  try {
    const response = await fetch('stories.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(response.status);
    stories = (await response.json()).stories;
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    addEventListener('hashchange', route);
    route();
  } catch (error) {
    console.error(error);
    main.replaceChildren(el('p', { class: 'notice' }, 'تعذّر تحميل القصص. حدّث الصفحة بعد قليل.'));
  }
}

start();
