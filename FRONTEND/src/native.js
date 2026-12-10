// Everything the Android / iOS app (Capacitor) needs on top of the website. In a normal browser
// this file does nothing. It makes the web code behave like a native app:
//  - status bar icons + the area behind them follow the app's light / dark theme
//  - Android back button goes back a page (and closes the app on a home screen)
//  - outside links open in an in-app browser (or the right app: WhatsApp, maps, …)
//  - downloads (QR code, contact .vcf, CSV, invoices) go to the native share / save sheet
//  - navigator.share works on Android too (the WebView has no Web Share)
import { Capacitor, SystemBars, SystemBarsStyle, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';

// Small native helper in this project (android/…/AppChromePlugin.java, ios/App/App/AppDelegate.swift):
// paints the strip behind the status bar / home indicator.
const AppChrome = registerPlugin('AppChrome');

const isNative = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform();

// Pages where "back" means "leave the app".
const HOME_PATHS = ['/', '/dashboard', '/login', '/register'];

// Hosts that should open in their own app (when installed) rather than an in-app browser tab.
const APP_HOSTS = /(^|\.)(wa\.me|whatsapp\.com|instagram\.com|facebook\.com|fb\.com|linkedin\.com|twitter\.com|x\.com|youtube\.com|youtu\.be|t\.me|telegram\.me|maps\.google\.com|maps\.app\.goo\.gl|goo\.gl|play\.google\.com|apps\.apple\.com|calendly\.com)$/i;

function isAppUrl(u) {
  return u.origin === window.location.origin;
}

// Move inside the app without reloading it (React Router listens to popstate).
function navigateInApp(path) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
}

export async function openExternal(href) {
  let u;
  try {
    u = new URL(href, window.location.href);
  } catch {
    return;
  }
  if (isAppUrl(u)) return navigateInApp(u.pathname + u.search + u.hash);
  if (!/^https?:$/.test(u.protocol) || APP_HOSTS.test(u.hostname)) {
    // tel:, mailto:, upi:, whatsapp:, and app-link hosts: the system hands these to the right app.
    window.location.href = u.href;
    return;
  }
  try {
    await Browser.open({ url: u.href, presentationStyle: 'popover' });
  } catch {
    window.location.href = u.href;
  }
}

// ---- downloads -> native share / save sheet ----------------------------------------------
// Blob URLs are often revoked right after a.click(), so keep the Blob behind each one.
const blobs = new Map();

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function saveAndShare(blob, filename, title) {
  const name = (filename || 'aicardly-file').replace(/[\\/:*?"<>|]+/g, '-');
  const { uri } = await Filesystem.writeFile({
    path: name,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
  });
  await Share.share({ title: title || name, files: [uri], dialogTitle: 'Save or share' });
}

async function handleDownload(href, filename) {
  try {
    let blob = blobs.get(href);
    if (!blob) blob = await (await fetch(href)).blob();
    await saveAndShare(blob, filename);
  } catch (err) {
    if (!/cancel/i.test(String(err?.message || err))) console.warn('Download failed', err);
  }
}

// Returns true when the click was handled natively.
function routeAnchor(a) {
  const href = a.getAttribute('href');
  if (!href || href.startsWith('#') || href.startsWith('javascript:')) return false;
  if (a.hasAttribute('download') && /^(blob|data):/.test(a.href)) {
    handleDownload(a.href, a.getAttribute('download'));
    return true;
  }
  let u;
  try {
    u = new URL(a.href, window.location.href);
  } catch {
    return false;
  }
  if (isAppUrl(u)) {
    // Same-app link opened "in a new tab": stay in the app instead.
    if (a.target && a.target !== '_self') {
      navigateInApp(u.pathname + u.search + u.hash);
      return true;
    }
    return false; // normal in-app link: React Router / the WebView handles it
  }
  openExternal(u.href);
  return true;
}

function installLinks() {
  const origCreate = URL.createObjectURL.bind(URL);
  const origRevoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (obj) => {
    const url = origCreate(obj);
    if (obj instanceof Blob) blobs.set(url, obj);
    return url;
  };
  // Keep the Blob a little longer than the page does, so a download started just before still works.
  URL.revokeObjectURL = (url) => {
    setTimeout(() => {
      blobs.delete(url);
      origRevoke(url);
    }, 60000);
  };

  // Links the user taps.
  document.addEventListener(
    'click',
    (e) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = e.target?.closest?.('a[href]');
      if (!a) return;
      if (routeAnchor(a)) e.preventDefault();
    },
    true,
  );

  // Links the code clicks itself (often not even added to the page).
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function click() {
    if (!this.isConnected && this.href && routeAnchor(this)) return;
    return origClick.call(this);
  };

  // window.open(): the WebView has no tabs / windows.
  window.open = (url) => {
    if (url) openExternal(String(url));
    return null;
  };
}

// ---- navigator.share on Android -------------------------------------------------------------
function installShare() {
  if (platform !== 'android' && navigator.share) return;
  const share = async ({ title, text, url, files } = {}) => {
    if (files?.length) {
      const uris = [];
      for (const f of files) {
        const { uri } = await Filesystem.writeFile({
          path: (f.name || 'file').replace(/[\\/:*?"<>|]+/g, '-'),
          data: await blobToBase64(f),
          directory: Directory.Cache,
        });
        uris.push(uri);
      }
      return Share.share({ title, text: [text, url].filter(Boolean).join('\n'), files: uris });
    }
    return Share.share({ title, text, url });
  };
  try {
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  } catch {
    /* read-only on this WebView */
  }
}

// ---- status bar follows the app theme -------------------------------------------------------
function installTheme() {
  const root = document.documentElement;
  let last = '';
  const apply = () => {
    const dark = root.classList.contains('dark');
    const key = dark ? 'dark' : 'light';
    if (key === last) return;
    last = key;
    // setStyle repaints the Android bar backdrop, so the colour goes on after it.
    // Same colours as --surface-bg in src/index.css.
    SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
      .catch(() => {})
      .then(() => AppChrome.setBackground({ color: dark ? '#0a0a0f' : '#fbfaf8' }))
      .catch(() => {});
  };
  apply();
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['class'] });
}

// ---- Android back button --------------------------------------------------------------------
function installBack() {
  const goBack = () => {
    if (HOME_PATHS.includes(window.location.pathname) || window.history.length <= 1) App.exitApp();
    else window.history.back();
  };
  // Only popups that are actually on screen (some panels stay in the page while closed, moved
  // off-screen or hidden).
  const onScreen = (el) => {
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 1 && r.bottom > 1 && r.left < window.innerWidth - 1 && r.top < window.innerHeight - 1;
  };
  const visibleDialogs = () => [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].filter(onScreen);
  const dialogs = () => visibleDialogs().length;
  // The dimmed full-screen backdrop behind an open menu / popup (side menu, section picker, most
  // modals): tapping it closes what is open, so "back" does the same.
  const openBackdrop = () => {
    const W = window.innerWidth, H = window.innerHeight;
    const all = [...document.querySelectorAll('div[class*="inset-0"][class*="bg-black"], div[class*="inset-0"][class*="backdrop-blur"]')];
    return all.reverse().find((el) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 || cs.pointerEvents === 'none') return false;
      if (!/fixed|absolute/.test(cs.position)) return false;
      const r = el.getBoundingClientRect();
      return r.width >= W * 0.9 && r.height >= H * 0.9;
    });
  };
  const pressEscape = () => {
    const esc = { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true };
    // Bubbles up to document and window, where the popups listen.
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', esc));
  };
  // The popup's own close button (an X / "Close" / "Cancel"), as a last resort.
  const closeButtonIn = (root) =>
    [...root.querySelectorAll('button, [role="button"]')].find((b) => {
      const label = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.innerText || ''}`.trim();
      return /^(close|cancel|×|✕|x)$/i.test(label) || /\b(close|cancel)\b/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '');
    });
  const later = (fn) => setTimeout(fn, 150);
  App.addListener('backButton', () => {
    // 1. Something is open over the page (menu, popup, sheet): close it, never leave the page.
    const backdrop = openBackdrop();
    if (backdrop) {
      backdrop.click();
      return later(() => {
        if (!backdrop.isConnected || backdrop !== openBackdrop()) return;
        pressEscape();
        later(() => {
          if (!backdrop.isConnected || backdrop !== openBackdrop()) return;
          const btn = closeButtonIn(backdrop.parentElement || backdrop);
          if (btn) btn.click();
          else goBack();
        });
      });
    }
    const before = dialogs();
    if (!before) return goBack();
    pressEscape();
    later(() => {
      if (dialogs() < before) return;
      const box = visibleDialogs().pop();
      const btn = box && closeButtonIn(box);
      if (btn) btn.click();
      else goBack();
    });
  });
}

// ---- links into the app (aicardly.com/... opened from WhatsApp etc., if set up) --------------
function installDeepLinks() {
  App.addListener('appUrlOpen', ({ url }) => {
    try {
      const u = new URL(url);
      if (/(^|\.)aicardly\.com$/i.test(u.hostname)) navigateInApp(u.pathname + u.search + u.hash);
    } catch {
      /* not a URL we know */
    }
  });
}

export function initNativeApp() {
  if (!isNative) return;
  const root = document.documentElement;
  root.classList.add('cap-native', `cap-${platform}`);
  installLinks();
  installShare();
  installTheme();
  installBack();
  installDeepLinks();
  // The splash stays until the first screen has drawn.
  requestAnimationFrame(() => setTimeout(() => SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {}), 150));
}
