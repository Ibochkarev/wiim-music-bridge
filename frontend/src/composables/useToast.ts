import { reactive } from 'vue';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const toasts = reactive<Toast[]>([]);
let nextId = 1;

/**
 * Removes a toast by id.
 * @param {number} id
 */
export function dismissToast(id: number): void {
  const index = toasts.findIndex((t) => t.id === id);
  if (index !== -1) toasts.splice(index, 1);
}

/**
 * Shows a toast and dismisses it after a timeout.
 * @param {ToastKind} kind
 * @param {string} message
 * @param {number} [timeoutMs]
 */
function push(kind: ToastKind, message: string, timeoutMs = 4000): void {
  const id = nextId++;
  toasts.push({ id, kind, message });
  window.setTimeout(() => dismissToast(id), timeoutMs);
}

/**
 * Toast notifications shared across the app.
 * @returns {{ toasts: Toast[], dismiss: (id: number) => void, success: (m: string) => void, error: (m: string) => void, warning: (m: string) => void, info: (m: string) => void }}
 */
export function useToast() {
  return {
    toasts,
    dismiss: dismissToast,
    success: (message: string) => push('success', message),
    // Errors stay longer: they often follow a slow request.
    error: (message: string) => push('error', message, 8000),
    warning: (message: string) => push('warning', message),
    info: (message: string) => push('info', message),
  };
}
