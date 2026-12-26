/**
 * Theme (light/dark) and language (en/ar), stored as attributes on <html>.
 * The small script in index.html sets both before the page is drawn; this file handles changes.
 */
import { TEXTS } from './texts.js?v=8';

const root = document.documentElement;

export const text = () => TEXTS[root.lang];

function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked (private browsing). The choice then lasts until the page is closed.
  }
}

function applyLanguage() {
  root.dir = text().dir;
  document.title = text().title;
  for (const node of document.querySelectorAll('[data-label-en]')) {
    node.setAttribute('aria-label', root.lang === 'ar' ? node.dataset.labelAr : node.dataset.labelEn);
  }
}

function markPressed() {
  for (const button of document.querySelectorAll('[data-set-theme]')) {
    button.setAttribute('aria-pressed', String(button.dataset.setTheme === root.dataset.theme));
  }
  for (const button of document.querySelectorAll('[data-set-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.setLang === root.lang));
  }
}

export function initPreferences(onLanguageChange) {
  for (const button of document.querySelectorAll('[data-set-theme]')) {
    button.addEventListener('click', () => {
      root.dataset.theme = button.dataset.setTheme;
      save('cpu-practice-theme', root.dataset.theme);
      markPressed();
    });
  }
  for (const button of document.querySelectorAll('[data-set-lang]')) {
    button.addEventListener('click', () => {
      if (button.dataset.setLang === root.lang) return;
      root.lang = button.dataset.setLang;
      save('cpu-practice-lang', root.lang);
      applyLanguage();
      markPressed();
      onLanguageChange();
    });
  }
  applyLanguage();
  markPressed();
}
