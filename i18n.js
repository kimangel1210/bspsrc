// Language (1.12.3): Korean or English. A Korean browser starts in Korean, everyone else in English; a choice made
// with the language button is kept. Text in index.html carries its English in data-en (innerHTML), data-en-ph
// (placeholder), data-en-aria, data-en-title and data-en-href; text built in code uses L('한국어', 'English').
const KEY = 'spawnpoint.lang';
function pick() {
  try { const v = new URLSearchParams(location.search).get('lang'); if (v === 'ko' || v === 'en') return v; } catch {}
  try { const v = localStorage.getItem(KEY); if (v === 'ko' || v === 'en') return v; } catch {}
  const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
  return /^ko\b/i.test(langs[0] || '') ? 'ko' : 'en';
}
export const LANG = pick();
export const EN = LANG === 'en';
export const L = (ko, en) => (EN ? en : ko);
export function saveLang(lang) { try { localStorage.setItem(KEY, lang); } catch {} }
export function setLang(lang) {
  saveLang(lang);
  const u = new URL(location.href); u.searchParams.delete('lang');
  u.hash = ''; // with a # in the address, going to the same address only scrolls and the page is not loaded again
  let kept = null;
  try { kept = localStorage.getItem(KEY); } catch {}
  if (kept !== lang) u.searchParams.set('lang', lang); // storage blocked: the address carries the choice
  if (u.href === location.href) location.reload(); else location.replace(u.href);
}
export function applyStatic(root = document) {
  document.documentElement.lang = LANG;
  document.documentElement.classList.toggle('en', EN);
  if (!EN) return;
  for (const el of root.querySelectorAll('[data-en]')) el.innerHTML = el.dataset.en;
  for (const el of root.querySelectorAll('[data-en-ph]')) el.placeholder = el.dataset.enPh;
  for (const el of root.querySelectorAll('[data-en-aria]')) el.setAttribute('aria-label', el.dataset.enAria);
  for (const el of root.querySelectorAll('[data-en-title]')) el.title = el.dataset.enTitle;
  for (const el of root.querySelectorAll('[data-en-href]')) el.setAttribute('href', el.dataset.enHref);
}
