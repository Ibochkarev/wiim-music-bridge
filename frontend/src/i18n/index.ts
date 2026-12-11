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

/**
 * Translates a key for the current locale.
 * @param {MessageKey} key
 * @param {Record<string, string|number>} [params] values for {placeholders}
 * @returns {string}
 */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let text = messages[locale.value][key] ?? en[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

/**
 * Count-aware label: picks one/few/many (Russian) or one/many (English).
 * @param {MessageKey} key base key with One/Few/Many variants
 * @param {number} count
 * @returns {string}
 */
export function tPlural(key: MessageKey, count: number): string {
  const rule = new Intl.PluralRules(locale.value).select(count);
  const suffix = rule === 'one' ? 'One' : rule === 'few' ? 'Few' : 'Many';
  return t(`${key}${suffix}` as MessageKey, { count: new Intl.NumberFormat(locale.value).format(count) });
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
