import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ta from './locales/ta.json';

const STORAGE_KEY = 'ubi_ui_language';

function getInitialLanguage(): 'en' | 'ta' {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'ta' ? 'ta' : 'en';
  } catch {
    return 'en';
  }
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ta: { translation: ta },
  },
  lng: getInitialLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export function setUiLanguage(lang: 'en' | 'ta'): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* ignore storage errors */
  }
  document.documentElement.lang = lang;
  void i18n.changeLanguage(lang);
}

export default i18n;
