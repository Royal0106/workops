import axios, { AxiosError } from 'axios';

/**
 * All requests go to the same origin under /api. The JWT lives in an HTTP-only cookie that
 * the browser attaches automatically; JavaScript never sees or stores the token.
 */
export const api = axios.create({ baseURL: '/api', withCredentials: true, timeout: 15000 });

export const UNAUTHORIZED_EVENT = 'workops:unauthorized';

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const url = error.config?.url ?? '';
    if (error.response?.status === 401 && !url.includes('/auth/')) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(error);
  },
);

/** Human-readable message from an API error (the backend never returns internal details). */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) return 'Cannot reach the server. Check your connection.';
    const message = (error.response.data as { message?: string | string[] } | undefined)?.message;
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string') return message;
  }
  return fallback;
}

/** Drops undefined/empty values so they are not sent as query parameters. */
export const cleanParams = (params: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
