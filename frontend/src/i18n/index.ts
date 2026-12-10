import { ref } from 'vue';
import { Language } from '../types/enums';
import en, { type MessageKey } from './en';
import ru from './ru';

const STORAGE_KEY = 'wmb.locale';

function initialLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === Language.En || saved === Language.Ru) return saved;
  return navigator.language.toLowerCase().startsWith('ru') ? Language.Ru : Language.En;
}

const locale = ref<Language>(initialLanguage());
const messages = { en, ru } as const;

export function t(key: MessageKey): string {
  return messages[locale.value][key] ?? en[key] ?? key;
}

export function setLanguage(lang: Language): void {
  locale.value = lang;
  localStorage.setItem(STORAGE_KEY, lang);
  document.documentElement.lang = lang;
}

export function useI18n() {
  return { locale, t, setLanguage };
}

document.documentElement.lang = locale.value;
