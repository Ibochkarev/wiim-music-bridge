import { computed, ref, watch } from 'vue';
import { Theme } from '../types/enums';

const STORAGE_KEY = 'wmb.theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const systemDark = ref(media.matches);
const mode = ref<Theme>(
  localStorage.getItem(STORAGE_KEY) === Theme.Light || localStorage.getItem(STORAGE_KEY) === Theme.Dark
    ? (localStorage.getItem(STORAGE_KEY) as Theme)
    : Theme.System
);

const resolved = computed(() => (mode.value === Theme.System ? (systemDark.value ? Theme.Dark : Theme.Light) : mode.value));

/** Applies the resolved theme to the document root. */
function apply() {
  document.documentElement.dataset.theme = resolved.value;
}

media.addEventListener('change', (e) => {
  systemDark.value = e.matches;
});

watch(
  [mode, resolved],
  () => {
    localStorage.setItem(STORAGE_KEY, mode.value);
    apply();
  },
  { immediate: true }
);

/**
 * Shared theme state (system / light / dark) persisted in localStorage.
 * @returns {{ mode: import('vue').Ref<Theme>, resolved: import('vue').ComputedRef<Theme>, setTheme: (theme: Theme) => void }}
 */
export function useTheme() {
  return {
    mode,
    resolved,
    setTheme(theme: Theme) {
      mode.value = theme;
    },
  };
}
