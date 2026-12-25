import { useSyncExternalStore } from 'react';

const read = () => window.location.hash.replace(/^#\/?/, '');
const subscribe = (l: () => void) => {
  window.addEventListener('hashchange', l);
  return () => window.removeEventListener('hashchange', l);
};

/** Indirizzi con # perché GitHub Pages non sa reindirizzare le pagine interne. */
export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, read).split('/').map(decodeURIComponent);
}
