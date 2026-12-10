<?php
// Serves index.html for every page of the React site with that page's own <head> already in
// the HTML: canonical, title, description, robots and Open Graph / Twitter tags. So "view
// source", SEO audit tools, search engines and link-preview bots all see the right tags without
// running JavaScript. (React keeps them in sync while you browse: src/components/Seo.jsx.)
//
//   - public pages: title/description from seo-pages.json, canonical https://aicardly.com/<path>
//   - card pages (/<username>, old /c/<username>): canonical /<username>; the card's own title,
//     description and share image come from the Node backend (bots wait for it; people get the
//     cached copy if there is one, so a visit is never slowed down)
//   - dashboard/admin pages: noindex, no canonical
//   - unknown pages and card links that don't exist: HTTP 404 + noindex (the app shows its
//     branded 404 page). For people, a card the cache hasn't seen yet is looked up after the
//     page is sent, so the next visit gets the right status without slowing this one down.
// The tags replace the block between <!-- seo:start --> and <!-- seo:end --> in index.html.
// If anything fails, index.html is served unchanged.

const BACKEND = 'https://backend-nine-omega-26.vercel.app';

$index = @file_get_contents(__DIR__ . '/index.html');
if ($index === false) {
  http_response_code(500);
  exit;
}
header('Content-Type: text/html; charset=utf-8');
// Same as index.html: always fresh, so a new upload is picked up at once. The homepage is the same
// for everyone, so a CDN may keep it for 10 minutes (faster for visitors far from the server);
// browsers still check it every time.
$reqPath = rtrim(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/', '/');
header(($reqPath === '' || $reqPath === '/index.html')
  ? 'Cache-Control: public, max-age=0, s-maxage=600, must-revalidate'
  : 'Cache-Control: no-cache, must-revalidate');

$isBot = (bool) preg_match('/bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|linkedin|telegram|discord|pinterest|skypeuripreview|embedly|iframely|vkshare|snapchat|lighthouse|screaming frog|ahrefs|semrush|inspectiontool/i', $_SERVER['HTTP_USER_AGENT'] ?? '');

$seo = json_decode(@file_get_contents(__DIR__ . '/seo-pages.json') ?: '{}', true) ?: [];
$site = rtrim($seo['site'] ?? 'https://aicardly.com', '/');
$pages = $seo['pages'] ?? [];

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = rtrim($path, '/');
if ($path === '' || $path === '/index.html') $path = '/';

function e($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }

function tags($title, $desc, $url, $site, $type = 'website') {
  $img = $site . '/og-image.jpg';
  $alt = 'Aicardly – AI digital business card for modern professionals';
  return implode("\n    ", [
    '<title>' . e($title) . '</title>',
    '<meta name="description" content="' . e($desc) . '" />',
    '<meta name="robots" content="index, follow, max-image-preview:large" />',
    '<link rel="canonical" href="' . e($url) . '" />',
    '<link rel="alternate" hreflang="en-IN" href="' . e($url) . '" />',
    '<link rel="alternate" hreflang="x-default" href="' . e($url) . '" />',
    '<meta property="og:type" content="' . e($type) . '" />',
    '<meta property="og:site_name" content="Aicardly" />',
    '<meta property="og:locale" content="en_IN" />',
    '<meta property="og:url" content="' . e($url) . '" />',
    '<meta property="og:title" content="' . e($title) . '" />',
    '<meta property="og:description" content="' . e($desc) . '" />',
    '<meta property="og:image" content="' . e($img) . '" />',
    '<meta property="og:image:secure_url" content="' . e($img) . '" />',
    '<meta property="og:image:type" content="image/jpeg" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="' . e($alt) . '" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:title" content="' . e($title) . '" />',
    '<meta name="twitter:description" content="' . e($desc) . '" />',
    '<meta name="twitter:image" content="' . e($img) . '" />',
    '<meta name="twitter:image:alt" content="' . e($alt) . '" />',
  ]);
}

function noindex($title) {
  return '<title>' . e($title) . "</title>\n    " . '<meta name="robots" content="noindex, follow" />';
}

// Card tags from the backend, cached on disk for 10 minutes. Without $wait, only the cache is
// used (null on a miss), so people opening a card never wait for the backend.
// For a card ($kind ''), $body gets the card drawn on the server (HTML, '' if none), so it shows
// before the app's JavaScript has loaded.
// $wait: true = wait for the backend (bots, and the refresh after a response), 'short' = wait at
// most 1.5 s (people opening a card the cache doesn't have: the server-drawn card shows far sooner
// than the app could draw it), false = cache only.
// A cached card younger than 10 minutes is used as it is. An older one (up to 7 days) is still
// served at once, and $GLOBALS['staleCard'] asks for a refresh after the page has been sent; the
// app redraws the card from fresh data anyway, so a stale copy only shows for a moment.
function fetch_card($username, $wait, $kind = '', &$body = null) {
  $body = '';
  $cacheFile = sys_get_temp_dir() . '/aicardly-og-' . ($kind ? $kind . '-' : '') . $username . '.json';
  $age = is_file($cacheFile) ? time() - filemtime($cacheFile) : PHP_INT_MAX;
  if ($age < 7 * 86400 && ($age < 600 || $wait !== true)) {
    $cached = json_decode(@file_get_contents($cacheFile), true);
    if (is_array($cached) && isset($cached['status'])) {
      if ($age >= 600) $GLOBALS['staleCard'] = [$username, $kind];
      $body = (string) ($cached['body'] ?? '');
      return $cached['status'] === 404 ? 404 : $cached['head'];
    }
  }
  if (!$wait) return null;
  $url = BACKEND . '/api/og/' . ($kind ? $kind . '/' : '') . rawurlencode($username) . ($kind ? '' : '?body=1');
  $resp = false;
  $status = 0;
  $short = $wait === 'short';
  if (function_exists('curl_init')) {
    $ch = curl_init($url);
    curl_setopt_array($ch, $short
      ? [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT_MS => 1500, CURLOPT_CONNECTTIMEOUT_MS => 800, CURLOPT_FOLLOWLOCATION => true, CURLOPT_NOSIGNAL => true]
      : [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_FOLLOWLOCATION => true]);
    $resp = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
  } elseif (ini_get('allow_url_fopen')) {
    $ctx = stream_context_create(['http' => ['timeout' => $short ? 1.5 : 10, 'ignore_errors' => true]]);
    $resp = @file_get_contents($url, false, $ctx);
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) $status = (int) $m[1];
  }
  if ($status === 404) {
    @file_put_contents($cacheFile, json_encode(['status' => 404]));
    return 404;
  }
  if ($status !== 200 || !$resp) return null;
  $data = json_decode($resp, true);
  if (!is_array($data) || empty($data['head'])) return null;
  $body = is_string($data['body'] ?? null) ? $data['body'] : '';
  @file_put_contents($cacheFile, json_encode(['status' => 200, 'head' => $data['head'], 'body' => $body]));
  return $data['head'];
}

$head = null;
$warmCard = null;
$cardBody = '';
$isPrivate = false;
foreach (($seo['privatePrefixes'] ?? []) as $p) {
  if ($path === $p || strpos($path, $p . '/') === 0) $isPrivate = true;
}

if ($isPrivate) {
  $head = noindex('Dashboard | Aicardly');
} elseif (isset($pages[$path])) {
  $pg = $pages[$path];
  $head = !empty($pg['noindex'])
    ? noindex($pg['title'])
    : tags($pg['title'], $pg['description'], $site . ($path === '/' ? '/' : $path), $site);
  // The page's structured data (Organization, WebPage, BreadcrumbList, FAQPage, ...). The
  // homepage's is already in index.html (vite.config.js, between the schema:home markers).
  foreach (($path === '/' ? [] : ($pg['jsonld'] ?? [])) as $ld) {
    // "<" escaped so text inside the JSON can never close the script tag.
    $head .= "\n    " . '<script type="application/ld+json">' . str_replace('<', '\u003c', json_encode($ld, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)) . '</script>';
  }
} elseif (preg_match('#^/invite/([A-Za-z0-9-]{3,50})$#', $path, $m)) {
  // Wedding invitation: the couple's names, date and photo for WhatsApp / social previews.
  $inv = fetch_card(strtolower($m[1]), $isBot, 'invite');
  if ($inv === 404) {
    http_response_code(404);
    $head = noindex('Invitation not found | Aicardly');
  } elseif ($inv !== null) {
    $head = $inv;
  } else {
    $head = tags('You are invited! | Aicardly', 'You are invited! Tap to see the details, venue and RSVP.', $site . '/invite/' . strtolower($m[1]), $site);
  }
} elseif (preg_match('#^/(?:wedding|invites)/([a-z0-9-]{3,60})$#', $path, $m)) {
  // A Digital Invite design (template preview).
  $head = tags('Digital Invitation Design | Aicardly', 'Preview this invitation design and make yours free on Aicardly: names, programme, venue map, photos, music, RSVP and an AI host.', $site . $path, $site);
} elseif ($path === '/wedding-preview') {
  $head = noindex('Invitation preview | Aicardly');
} elseif (preg_match('#^/(?:c/)?([A-Za-z0-9-]{3,30})$#', $path, $m)) {
  $card = fetch_card(strtolower($m[1]), $isBot ? true : 'short', '', $cardBody);
  if ($card === null && !$isBot) $warmCard = strtolower($m[1]);
  if ($card === 404) {
    http_response_code(404);
    $head = noindex('Card not found | Aicardly');
  } elseif ($card !== null) {
    $head = $card;
  } else {
    // Backend unreachable: generic card tags, but still this card's own canonical.
    $head = tags('Digital Business Card | Aicardly', 'View this digital business card on Aicardly: save the contact, see their work and chat with their AI assistant.', $site . '/' . strtolower($m[1]), $site, 'profile');
  }
} else {
  http_response_code(404);
  $head = noindex('Page not found | Aicardly');
}

// Public pages drawn at build time (scripts/prerender.mjs): that page's own copy of index.html, with
// its text already inside the root (search engines and AI crawlers read it without JavaScript).
$usePre = false;
if (!$isPrivate && $path !== '/' && isset($pages[$path]) && empty($pages[$path]['noindex']) && preg_match('#^/[a-z0-9-]+$#', $path)) {
  $pre = @file_get_contents(__DIR__ . '/_pre' . $path . '.html');
  if ($pre !== false && strpos($pre, '<!-- seo:start') !== false) {
    $index = $pre;
    $usePre = true;
  }
}

if ($head !== null) {
  // Callback, so "$" or "\" in page text is never read as a regex back-reference.
  $index = preg_replace_callback('/<!-- seo:start.*?<!-- seo:end -->/s', function () use ($head) {
    return "<!-- seo:start -->\n    " . $head . "\n    <!-- seo:end -->";
  }, $index, 1);
}
// Homepage structured data (Organization, WebSite, SoftwareApplication, FAQPage, BreadcrumbList)
// belongs to the homepage only; the FAQ it marks up is shown there.
if ($path !== '/') {
  $index = preg_replace('/\s*<!-- schema:home:start -->.*?<!-- schema:home:end -->/s', '', $index, 1);
  // The prerendered homepage markup (scripts/prerender.mjs) is only for "/"; other pages start
  // from an empty root unless they have their own copy ($usePre).
  if (!$usePre) $index = preg_replace('/<!-- home:start -->.*?<!-- home:end -->/s', '<div id="root"></div>', $index, 1);
}
// A card drawn on the server: shown at once over the (still empty) app, which removes it once it has
// drawn the same card itself (src/pages/PublicVcard.jsx). Plus the card stylesheet it needs.
if ($cardBody !== '' && http_response_code() === 200 && preg_match('/<!-- card-css:(\/assets\/[A-Za-z0-9_.-]+\.css) -->/', $index, $cssm)) {
  // Inline (no extra request before the card can show); a link if the file can't be read.
  $cardCss = @file_get_contents(__DIR__ . $cssm[1]);
  $cssTag = ($cardCss !== false && strlen($cardCss) < 60000 && stripos($cardCss, '</style') === false)
    ? '<style>' . $cardCss . '</style>'
    : '<link rel="stylesheet" href="' . e($cssm[1]) . '" />';
  $index = str_replace('</head>', $cssTag . "\n  </head>", $index);
  $pos = strpos($index, '<div id="root"></div>');
  if ($pos !== false) {
    // A tap on a button of this copy before the app is ready is remembered (where in the card it
    // was) and replayed on the app's own copy (PublicVcard.jsx). Plain links work as they are.
    $tap = '<script>(function(){var s=document.getElementById("ssr-card");if(!s)return;s.addEventListener("click",function(e){'
      . 'var el=e.target.closest(`button,[role=button],[role=link],a[href^="#"],a:not([href]),input,textarea,select`);var w=s.querySelector(".wc-root");if(!el||!w||!w.contains(el))return;'
      . 'e.preventDefault();var p=[],n=el;while(n&&n!==w){p.unshift([].indexOf.call(n.parentNode.children,n));n=n.parentNode;}window.__ssrTap=p;},true);})();</script>';
    $index = substr_replace($index, '<div id="root"></div><div id="ssr-card" style="position:absolute;top:0;left:0;width:100%;z-index:50">' . $cardBody . '</div>' . $tap, $pos, strlen('<div id="root"></div>'));
  }
}
echo $index;

// Fill the card cache after the response has gone out (see the note at the top), or refresh a
// cached copy older than 10 minutes that this response used.
if ((!empty($warmCard) || !empty($GLOBALS['staleCard'])) && function_exists('fastcgi_finish_request')) {
  fastcgi_finish_request();
  if (!empty($warmCard)) fetch_card($warmCard, true);
  else fetch_card($GLOBALS['staleCard'][0], true, $GLOBALS['staleCard'][1]);
}
