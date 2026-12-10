import { lazy as reactLazy } from 'react';

// After a new deploy the old page chunks are gone, so a tab opened before it gets "Failed to fetch
// dynamically imported module" and React shows a blank page until a manual refresh. Retry once,
// then reload the page once (to pick up the new build) — guarded so it can never loop.
const KEY = 'aicardly_chunk_reload';
const reloadOnce = () => {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 30000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
};

export function lazy(factory) {
  return reactLazy(() =>
    factory().catch(
      (err) =>
        new Promise((resolve, reject) => {
          setTimeout(() => {
            factory()
              .then(resolve)
              .catch(() => {
                if (typeof window === 'undefined' || !reloadOnce()) reject(err);
                // else: the page is reloading; leave the promise pending.
              });
          }, 600);
        })
    )
  );
}

// Vite's own signal for a failed CSS/JS preload of a chunk (same cause).
export function installChunkReload() {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadOnce()) e.preventDefault();
  });
}
