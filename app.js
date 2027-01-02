'use strict';
const $ = id => document.getElementById(id);
const app = $('app'), tocBtn = $('toc-btn'), bar = $('progress');
const LABELS = { primary: 'ابتدائي', secondary: 'ثانوي' };
let stories = [], current = null, timer = 0, visit = 0;

/* التخزين قد يكون ممنوعًا في التصفح الخاص */
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('raed:' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('raed:' + k, JSON.stringify(v)); } catch { /* تجاهل */ } }
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children.filter(Boolean));
  return node;
}

/* المظهر وحجم الخط */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  $('theme').textContent = t === 'dark' ? 'نهاري' : 'ليلي';
}
setTheme(store.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('theme').onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(t); store.set('theme', t);
};
let size = store.get('size') || 1.35;
function setSize(s) {
  const here = current && position();
  size = Math.min(2, Math.max(1.1, s));
  document.documentElement.style.setProperty('--size', size + 'rem');
  store.set('size', size);
  if (here) goTo(here);
}
setSize(size);
$('smaller').onclick = () => setSize(size - .125);
$('bigger').onclick = () => setSize(size + .125);

/* موضع القراءة: أول عنصر ظاهر تحت الشريط ونسبة ما مر منه */
const edge = () => document.querySelector('.bar').offsetHeight + 24;
function position() {
  for (const n of app.querySelectorAll('[data-pos]')) {
    const box = n.getBoundingClientRect();
    if (box.bottom > edge()) return { p: n.dataset.pos, f: Math.max(0, (edge() - box.top) / box.height) };
  }
  return null;
}
function goTo({ p, f = 0 }) {
  const n = app.querySelector(`[data-pos="${CSS.escape(p)}"]`);
  if (!n) return;
  n.scrollIntoView();
  if (f > 0) scrollBy(0, f * n.getBoundingClientRect().height);
}
function save() {
  clearTimeout(timer);
  const here = current && position();
  if (here) store.set('pos:' + current, here);
}
function track() {
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.firstElementChild.style.width = (max > 0 ? Math.min(100, scrollY / max * 100) : 0) + '%';
  let active = null;
  for (const s of app.querySelectorAll('.story section')) {
    if (!active || s.getBoundingClientRect().top <= edge() + 40) active = s.dataset.id;
  }
  for (const b of app.querySelectorAll('.toc button')) {
    if (b.dataset.id === active) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
}
addEventListener('scroll', () => {
  if (!current) return;
  track(); clearTimeout(timer); timer = setTimeout(save, 250);
}, { passive: true });
addEventListener('pagehide', save);

/* الفهرس على الشاشات الصغيرة */
function openToc(open) {
  const panel = $('toc');
  if (!panel) return;
  panel.classList.toggle('open', open);
  tocBtn.setAttribute('aria-expanded', String(open));
}
tocBtn.onclick = () => openToc(!$('toc').classList.contains('open'));
addEventListener('keydown', e => { if (e.key === 'Escape') openToc(false); });
addEventListener('click', e => { if (!e.target.closest('#toc, #toc-btn')) openToc(false); });

function readerTools(on) {
  for (const id of ['toc-btn', 'smaller', 'bigger']) $(id).hidden = !on;
  bar.hidden = !on;
}

const levelsOf = s => Object.keys(LABELS).filter(k => s.levels?.[k]?.chapters?.length);

function card(story) {
  const cover = el('div', { class: 'cover' });
  if (story.cover) {
    const img = el('img', { src: story.cover, alt: story.coverAlt || '', loading: 'lazy' });
    img.onerror = () => cover.replaceChildren(story.title);
    cover.append(img);
  } else cover.append(story.title);
  const keys = levelsOf(story);
  return el('article', { class: 'card' }, cover,
    el('div', { class: 'card-body' },
      el('div', { class: 'badges' }, ...keys.map(k => el('span', { class: k === 'secondary' ? 'badge warm' : 'badge' }, LABELS[k]))),
      el('h2', {}, story.title),
      el('p', { class: 'summary' }, story.summary || ''),
      el('div', { class: 'actions' }, ...keys.map(k => el('a', { class: 'btn', href: `#/${story.id}/${k}` },
        (store.get(`pos:${story.id}/${k}`) ? 'تابع ' : 'افتح ') + LABELS[k])))));
}

function showLibrary() {
  document.title = 'رائد المستقبل | عِش الحكاية';
  app.replaceChildren(el('div', { class: 'wrap' },
    el('div', { class: 'intro' }, el('h1', {}, 'المكتبة'), el('p', {}, 'سِيَرٌ تُقرأ حكاياتٍ، بمستويين للطلاب.')),
    stories.length
      ? el('div', { class: 'grid' }, ...stories.map(card))
      : el('p', { class: 'note' }, 'لا توجد قصص بعد.')));
}

function showStory(story, key) {
  const level = story.levels[key];
  document.title = `${story.title} | ${LABELS[key]}`;

  const sections = level.chapters.map(c => el('section', { 'data-id': c.id },
    el('h2', { 'data-pos': c.id }, c.title),
    c.image ? el('figure', {},
      el('img', { src: c.image.src, alt: c.image.alt || '', width: 800, height: 500, loading: 'lazy' }),
      c.image.caption ? el('figcaption', {}, c.image.caption) : null) : null,
    ...(c.paragraphs || []).map((t, i) => el('p', { 'data-pos': `${c.id}:${i}` }, t))));

  const items = level.chapters.map(c => {
    const b = el('button', { type: 'button', 'data-id': c.id }, c.title);
    b.onclick = () => { openToc(false); goTo({ p: c.id }); };
    return el('li', {}, b);
  });

  const sources = (level.sources || story.sources || []).map(s => el('li', {},
    /^https?:/.test(s.url || '') ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title) : el('strong', {}, s.title),
    ' ', s.grade ? el('span', { class: 'badge warm' }, s.grade) : null,
    s.note ? el('div', { class: 'muted' }, s.note) : null));

  app.replaceChildren(el('div', { class: 'layout' },
    el('nav', { class: 'toc', id: 'toc', 'aria-label': 'فهرس الفصول' }, el('h2', {}, 'الفهرس'), el('ol', {}, ...items)),
    el('article', { class: 'reader' },
      el('header', { class: 'title' },
        el('span', { class: 'badge' }, LABELS[key]),
        el('h1', {}, story.title),
        el('p', { class: 'muted' }, story.subtitle || '')),
      el('div', { class: 'story' }, ...sections),
      sources.length ? el('aside', { class: 'sources' }, el('h2', {}, 'المراجع ودرجة الثبوت'), el('ul', {}, ...sources)) : null)));
}

async function route() {
  save();
  current = null;
  const me = ++visit;
  openToc(false);
  const [, id, key] = location.hash.split('/');
  const story = stories.find(s => s.id === id);
  if (!story || !levelsOf(story).includes(key)) { readerTools(false); showLibrary(); scrollTo(0, 0); return; }
  showStory(story, key);
  readerTools(true);
  scrollTo(0, 0);
  await document.fonts.ready;
  if (me !== visit) return;
  const saved = store.get(`pos:${id}/${key}`);
  if (saved) goTo(saved);
  current = `${id}/${key}`;
  track();
}

(async () => {
  try {
    const res = await fetch('stories.json', { cache: 'no-cache' });
    if (res.status !== 404) {
      if (!res.ok) throw new Error(res.status);
      stories = (await res.json()).stories || [];
    }
    history.scrollRestoration = 'manual';
    addEventListener('hashchange', route);
    route();
  } catch (e) {
    console.error(e);
    app.replaceChildren(el('p', { class: 'note' }, 'تعذّر تحميل المكتبة. حدّث الصفحة بعد قليل.'));
  }
})();
