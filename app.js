'use strict';
const $ = id => document.getElementById(id);
const app = $('app'), toc = $('toc'), bar = $('progress');
let library = [], current = null, timer = 0, visit = 0;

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

async function load(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(path + ' ' + res.status);
  return res.json();
}

/* المظهر وحجم الخط */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  $('theme').setAttribute('aria-pressed', String(t === 'dark'));
}
setTheme(store.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('theme').onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(t); store.set('theme', t);
};
let size = store.get('size') || 1.3;
function setSize(s) {
  const here = current && position();
  size = Math.min(2, Math.max(1.05, s));
  document.documentElement.style.setProperty('--size', size + 'rem');
  store.set('size', size);
  if (here) goTo(here);
}
setSize(size);
$('smaller').onclick = () => setSize(size - .125);
$('bigger').onclick = () => setSize(size + .125);

/* موضع القراءة: أول عنصر ظاهر تحت الشريط ونسبة ما مر منه */
function position() {
  const top = document.querySelector('.bar').offsetHeight + 20;
  for (const n of app.querySelectorAll('[data-pos]')) {
    const box = n.getBoundingClientRect();
    if (box.bottom > top) return { p: n.dataset.pos, f: Math.max(0, (top - box.top) / box.height) };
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
function progress() {
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.firstElementChild.style.width = (max > 0 ? Math.min(100, scrollY / max * 100) : 0) + '%';
}
addEventListener('scroll', () => {
  if (!current) return;
  progress(); clearTimeout(timer); timer = setTimeout(save, 250);
}, { passive: true });
addEventListener('pagehide', save);

$('toc-open').onclick = () => toc.showModal();
$('toc-close').onclick = () => toc.close();

function readerTools(on) {
  for (const id of ['toc-open', 'smaller', 'bigger']) $(id).hidden = !on;
  bar.hidden = !on;
}

function showLibrary() {
  document.title = 'رائد المستقبل | عِش الحكاية';
  const cards = library.map(s => el('article', { class: 'card' },
    el('img', { src: s.cover, alt: s.coverAlt || '' }),
    el('div', {},
      el('h2', {}, s.title),
      el('p', { class: 'muted' }, s.subtitle),
      s.status ? el('span', { class: 'badge' }, s.status) : null,
      el('div', { class: 'actions' }, ...s.levels.map(l => el('a',
        { class: 'btn', href: `#/${s.id}/${l.key}` },
        (store.get(`pos:${s.id}/${l.key}`) ? 'تابع: ' : '') + l.label))))));
  app.replaceChildren(
    el('div', { class: 'hero' }, el('h1', {}, 'عِش الحكاية'), el('p', {}, 'سِيَرُ الصالحين، تُقرأ كأنك هناك')),
    el('div', { class: 'grid' }, ...cards));
}

function figure(img) {
  return el('figure', {},
    el('img', { src: img.src, alt: img.alt || '', loading: 'lazy', width: 800, height: 500 }),
    img.caption ? el('figcaption', {}, img.caption) : null);
}

function showStory(meta, level, data) {
  document.title = `${meta.title} | ${level.label}`;
  const sections = data.chapters.map(c => el('section', {},
    el('h2', { 'data-pos': c.id }, c.title),
    c.image ? figure(c.image) : null,
    ...(c.paragraphs.length
      ? c.paragraphs.map((t, i) => el('p', { 'data-pos': `${c.id}:${i}` }, t))
      : [el('p', { class: 'pending' }, 'هذا الفصل قيد الكتابة.')])));

  const sources = (data.sources || []).map(s => el('li', {},
    s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title) : el('strong', {}, s.title),
    ' ', el('span', { class: 'badge' }, s.grade),
    s.note ? el('div', { class: 'muted' }, s.note) : null));

  app.replaceChildren(el('article', { class: 'reader' },
    el('div', { class: 'title' }, el('h1', {}, meta.title), el('p', { class: 'muted' }, `${meta.subtitle} · ${level.label}`)),
    el('div', { class: 'story' }, ...sections),
    sources.length ? el('aside', { class: 'sources' }, el('h3', {}, 'المراجع ودرجة الثبوت'), el('ul', {}, ...sources)) : null));

  $('toc-list').replaceChildren(...data.chapters.map(c => {
    const b = el('button', { type: 'button' }, c.title);
    b.onclick = () => { toc.close(); goTo({ p: c.id }); };
    return el('li', {}, b);
  }));
}

async function route() {
  save();
  current = null;
  const me = ++visit;
  if (toc.open) toc.close();
  readerTools(false);
  const [, id, key] = location.hash.split('/');
  const meta = library.find(s => s.id === id);
  const level = meta && meta.levels.find(l => l.key === key);
  if (!level) { showLibrary(); scrollTo(0, 0); return; }
  app.replaceChildren(el('p', { class: 'note' }, 'جارٍ فتح القصة…'));
  try {
    const data = await load(level.file);
    await document.fonts.ready;
    if (me !== visit) return;
    showStory(meta, level, data);
    readerTools(true);
    scrollTo(0, 0);
    const saved = store.get(`pos:${id}/${key}`);
    if (saved) goTo(saved);
    current = `${id}/${key}`;
    progress();
  } catch (e) {
    console.error(e);
    if (me === visit) app.replaceChildren(el('p', { class: 'note' }, 'تعذّر فتح القصة. حدّث الصفحة بعد قليل.'));
  }
}

(async () => {
  try {
    library = (await load('stories/library.json')).stories;
    history.scrollRestoration = 'manual';
    addEventListener('hashchange', route);
    route();
  } catch (e) {
    console.error(e);
    app.replaceChildren(el('p', { class: 'note' }, 'تعذّر تحميل المكتبة. حدّث الصفحة بعد قليل.'));
  }
})();
