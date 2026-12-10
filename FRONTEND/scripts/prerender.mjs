// Runs after `vite build`: renders the public pages to HTML (src/entry-server.jsx) and puts each
// inside <div id="root">, so phones see the page without waiting for the JavaScript, and search
// engines and AI crawlers (which often don't run JavaScript) read the full text, headings and FAQs.
//   - homepage: into dist/index.html
//   - other public pages (PAGES): dist/_pre/<name>.html, a full copy of index.html with that page
//     inside; og.php serves it for that path (and falls back to index.html with an empty root).
// The block sits between <!-- home:start --> and <!-- home:end -->; og.php swaps it for an empty
// root on pages without their own copy, and an inline script empties it for visitors who chose the
// dark theme (the prerender is the default light theme).
import { readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import Beasties from 'beasties'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = fileURLToPath(new URL('../node_modules/.prerender', import.meta.url))
const dist = fileURLToPath(new URL('../dist', import.meta.url))

// Public pages drawn ahead of time (must also be in public/seo-pages.json).
export const PAGES = [
  '/features', '/pricing', '/ai-digital-card', '/ai-digital-business-card', '/ai-smart-nfc-card', '/smart-digital-contactless-card', '/nfc-digital-contactless-card', '/digital-business-card-tagore-garden', '/digital-business-card-west-delhi',
  '/about-us', '/contact-us', '/faqs', '/invites', '/register',
  '/privacy-policy', '/terms-conditions', '/refund-policy', '/shipping-policy', '/cancellation-policy',
  '/data-processing-addendum', '/ai-data-privacy',
]

await build({
  root,
  logLevel: 'warn',
  ssr: { noExternal: true },
  build: { ssr: 'src/entry-server.jsx', outDir, emptyOutDir: true, rolldownOptions: { output: { codeSplitting: false } } },
})
const { renderPage } = await import(pathToFileURL(`${outDir}/entry-server.js`).href)

const indexPath = `${dist}/index.html`
const index = readFileSync(indexPath, 'utf8')
const EMPTY = '<div id="root"></div>'
if (!index.includes(EMPTY)) throw new Error('prerender: <div id="root"></div> not found in dist/index.html')

const beasties = new Beasties({
  path: dist,
  publicPath: '/',
  preload: 'media',
  noscriptFallback: true,
  pruneSource: false,
  reduceInlineStyles: false,
  mergeStylesheets: true,
  keyframes: 'critical',
  inlineFonts: false,
  preloadFonts: false,
  logLevel: 'warn',
})
const appCss = /<link rel="stylesheet" (?:crossorigin )?href="(\/assets\/index-[^"]+\.css)"[^>]*media="print"[^>]*>/
let fontFaces = null

// One page: its HTML inside the root, then critical CSS (the rules the page uses go inline in
// <head>, and the full stylesheet loads without holding up the first paint).
async function withPage(path, html) {
  if (!html.includes('<h1')) throw new Error(`prerender: ${path} has no <h1>; not writing it`)
  const keepOrClear =
    "<script>(function(){var t;try{t=localStorage.getItem('aicardly-theme-choice')}catch(e){}" +
    `if(location.pathname.replace(/\/$/,'')!==${JSON.stringify(path === '/' ? '' : path)}||t==='dark'){document.getElementById('root').innerHTML=''}})()</script>`
  let page = index.replace(EMPTY, () => `<!-- home:start --><div id="root">${html}</div>${keepOrClear}<!-- home:end -->`)
  page = await beasties.process(page)
  if (!appCss.test(page)) throw new Error(`prerender: ${path}: critical CSS step did not defer the app stylesheet`)
  // The site's own fonts (@font-face) go inline too, so the first paint already uses them.
  if (fontFaces === null) {
    const cssFile = page.match(appCss)[1]
    fontFaces = (readFileSync(`${dist}${cssFile}`, 'utf8').match(/@font-face\{[^}]*\}/g) || []).join('')
    if (!fontFaces.includes('Inter')) throw new Error('prerender: @font-face rules not found in the app stylesheet')
  }
  page = page.replace('<style>', () => `<style>${fontFaces}`)
  return page.replace(appCss, (tag) => tag.replace('<link ', '<link data-app-css '))
}

const home = await renderPage('/')
writeFileSync(indexPath, await withPage('/', home))
console.log(`prerender: homepage ${Math.round(home.length / 1024)} KB of HTML added to dist/index.html`)

mkdirSync(`${dist}/_pre`, { recursive: true })
for (const path of PAGES) {
  const html = await renderPage(path)
  writeFileSync(`${dist}/_pre/${path.slice(1)}.html`, await withPage(path, html))
}
console.log(`prerender: ${PAGES.length} more pages in dist/_pre/`)
rmSync(outDir, { recursive: true, force: true })
