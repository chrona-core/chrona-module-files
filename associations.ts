import type { FileHandler, FileOpening, FilePreferences } from '@chrona/web-ui';

type Mode = 'edit' | 'preview';
export const ref = (handler: FileHandler) => `${handler.module}/${handler.id}`;

export function directory(handlers: FileHandler[], catalog: FileOpening['catalog']) {
  const pages = new Map(handlers.map(handler => [ref(handler), handler]));
  return catalog.map(entry => ({ ...entry, handler: pages.get(entry.ref) }));
}

export function association(preferences: FilePreferences, mode: Mode, ext: string, legacy: string) {
  const prefix = `${ext}=`;
  const entries = preferences[mode] ?? [];
  const matches = entries.filter(item => item.startsWith(prefix));
  const configured = matches.length > 1 ? 'builtin' : matches[0]?.slice(prefix.length);
  return {
    saved: configured ?? legacy,
    configured,
    conflict: matches.length > 1,
    change: (target: string) => ({ [mode]: [...entries.filter(item => !item.startsWith(prefix)), prefix + target] }),
  };
}
