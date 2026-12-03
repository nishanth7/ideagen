// Public factory site: host → project routing, robots/security headers, and server-rendered HTML.
// All project text is escaped; pages are noindex until a project passes the index gate.
import crypto from 'node:crypto';
import { RESERVED_SLUGS } from '../models/Project.js';

export const CONSENT_VERSION = 'v1';
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns an error message for an invalid slug, or null when it is usable. */
export function validateSlug(slug) {
  if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug)) {
    return 'Use 3–40 lowercase letters, numbers or hyphens, starting and ending with a letter or number.';
  }
  if (slug.includes('--')) return 'Slugs cannot contain consecutive hyphens.';
  if (RESERVED_SLUGS.includes(slug)) return `"${slug}" is reserved.`;
  return null;
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

/**
 * Classifies a Host header against the studio domain.
 * → { kind: 'studio' } | { kind: 'project', slug } | { kind: 'reserved', slug } | { kind: 'unknown' }
 */
export function resolveHost(hostHeader, domain) {
  const host = String(hostHeader || '')
    .toLowerCase()
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');
  if (!domain || !host) return { kind: 'unknown' };
  if (host === domain || host === `www.${domain}`) return { kind: 'studio' };
  if (!host.endsWith(`.${domain}`)) return { kind: 'unknown' };
  const slug = host.slice(0, -(domain.length + 1));
  if (!slug || slug.includes('.')) return { kind: 'unknown' };
  if (RESERVED_SLUGS.includes(slug)) return { kind: 'reserved', slug };
  return { kind: 'project', slug };
}

/** Robots directive for a page. Project pages are noindex unless the index gate set `indexable`. */
export function robotsDirective({ project = null, studio = false } = {}) {
  if (studio) return 'index, follow';
  return project?.indexable === true ? 'index, follow' : 'noindex, nofollow';
}

export function createNonce() {
  return crypto.randomBytes(16).toString('base64');
}

export function securityHeaders(nonce) {
  const turnstile = 'https://challenges.cloudflare.com';
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}' ${turnstile}`,
      `style-src 'self' 'nonce-${nonce}'`,
      `frame-src ${turnstile}`,
      "img-src 'self' data:",
      `connect-src 'self' ${turnstile}`,
      "form-action 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "object-src 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}

export function consentText(projectName, studioName) {
  return (
    `Email me about ${projectName}: a confirmation now, then occasional updates and early-access news from ` +
    `${studioName}. I can unsubscribe at any time.`
  );
}

// Neutral default theme (Phase 1 generates tokens from the Style Profile). Contrast checked for AA.
const BASE_CSS = `
:root{--bg:#ffffff;--surface:#f6f7f9;--text:#111827;--muted:#4b5563;--border:#d1d5db;--accent:#1d4ed8;--accent-text:#ffffff;--danger:#b91c1c;--success:#047857;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#0b0f17;--surface:#151b26;--text:#f3f4f6;--muted:#9ca3af;--border:#374151;--accent:#60a5fa;--accent-text:#0b0f17;--danger:#f87171;--success:#34d399}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:680px;margin:0 auto;padding:48px 20px}
header{font-weight:600;color:var(--muted);font-size:14px;margin-bottom:32px}
h1{font-size:clamp(28px,6vw,40px);line-height:1.15;margin:0 0 16px}
.lead{font-size:18px;color:var(--muted);margin:0 0 24px}
ul.points{padding-left:20px;margin:0 0 32px}ul.points li{margin:6px 0}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:20px}
label{display:block;font-weight:600;margin-bottom:6px}
input[type=email]{width:100%;font:inherit;padding:12px;border:1px solid var(--border);border-radius:8px;background:var(--bg);color:var(--text)}
input[type=email]:focus-visible,button:focus-visible,a:focus-visible,input[type=checkbox]:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.consent{display:flex;gap:10px;align-items:flex-start;margin:14px 0;font-size:14px;color:var(--muted)}
.consent input{margin-top:4px;width:18px;height:18px;flex:none}
.consent label{font-weight:400;margin:0}
button{font:inherit;font-weight:600;padding:12px 20px;border:0;border-radius:8px;background:var(--accent);color:var(--accent-text);cursor:pointer;min-height:44px}
button[disabled]{opacity:.6;cursor:progress}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.msg{margin-top:12px;font-weight:600}.msg.error{color:var(--danger)}.msg.ok{color:var(--success)}
.ts{margin:12px 0;min-height:65px}
.faq{margin-top:40px}.faq h2{font-size:20px}.faq h3{font-size:16px;margin:16px 0 4px}.faq p{margin:0;color:var(--muted)}
footer{margin-top:48px;padding-top:16px;border-top:1px solid var(--border);font-size:13px;color:var(--muted)}
footer a,.consent a,main a{color:var(--accent)}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;

function layout({ title, description = '', robots, nonce, body, footer, scripts = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="${escapeHtml(robots)}">
<title>${escapeHtml(title)}</title>
${description ? `<meta name="description" content="${escapeHtml(description)}">` : ''}
<style nonce="${nonce}">${BASE_CSS}</style>
</head>
<body>
<div class="wrap">
${body}
<footer>${footer}</footer>
</div>
${scripts}
</body>
</html>`;
}

function footerHtml({ studio, postalAddress }) {
  const parts = [
    `A small experiment by ${escapeHtml(studio.name)}`,
    '<a href="/privacy">Privacy</a>',
    '<a href="/terms">Terms</a>',
  ];
  if (studio.contactEmail) {
    parts.push(`<a href="mailto:${escapeHtml(studio.contactEmail)}">${escapeHtml(studio.contactEmail)}</a>`);
  }
  const address = postalAddress ? `<br>${escapeHtml(postalAddress)}` : '';
  return parts.join(' · ') + address;
}

// The single inline script: attribution capture, a pageview beacon, and the signup form.
function pageScript(nonce) {
  return `<script nonce="${nonce}">
(function(){
  var q = location.search;
  var ref = document.referrer || '';
  try { navigator.sendBeacon('/api/public/events', new Blob([JSON.stringify({type:'pageview', query:q, referrer:ref, path:location.pathname})], {type:'application/json'})); } catch (e) {}
  var form = document.getElementById('signup');
  if (!form) return;
  var msg = document.getElementById('form-msg');
  var btn = form.querySelector('button[type=submit]');
  form.addEventListener('submit', function(ev){
    ev.preventDefault();
    msg.className = 'msg'; msg.textContent = '';
    if (!form.email.value || !form.email.checkValidity()) { msg.className = 'msg error'; msg.textContent = 'Enter a valid email address.'; form.email.focus(); return; }
    if (!form.consent.checked) { msg.className = 'msg error'; msg.textContent = 'Tick the box to agree to receive emails.'; form.consent.focus(); return; }
    var tokenEl = form.querySelector('[name="cf-turnstile-response"]');
    btn.disabled = true;
    fetch('/api/public/leads', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({
      email: form.email.value, consent: form.consent.checked, website: form.website.value,
      turnstileToken: tokenEl ? tokenEl.value : '', query: q, referrer: ref
    })}).then(function(r){ return r.json().then(function(d){ return {ok:r.ok, d:d}; }); })
      .then(function(res){
        msg.className = res.ok ? 'msg ok' : 'msg error';
        msg.textContent = res.ok ? res.d.message : (res.d.error || 'Something went wrong. Please try again.');
        if (res.ok) { form.reset(); }
        else if (window.turnstile) { try { window.turnstile.reset(); } catch (e) {} }
      })
      .catch(function(){ msg.className = 'msg error'; msg.textContent = 'Network error. Please try again.'; })
      .then(function(){ btn.disabled = false; });
  });
})();
</script>`;
}

export function renderProjectPage({ project, studio, nonce, turnstileSiteKey = '', postalAddress = '' }) {
  const page = project.page || {};
  const name = project.name;
  const bullets = (page.bullets || []).filter(Boolean).slice(0, 5);
  const consent = consentText(name, studio.name);
  const turnstile = turnstileSiteKey
    ? `<div class="ts cf-turnstile" data-sitekey="${escapeHtml(turnstileSiteKey)}"></div>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer nonce="${nonce}"></script>`
    : '';

  const body = `<header>${escapeHtml(name)}</header>
<main>
<h1>${escapeHtml(page.headline || name)}</h1>
${page.subheadline ? `<p class="lead">${escapeHtml(page.subheadline)}</p>` : ''}
${bullets.length ? `<ul class="points">${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
<section class="card" aria-labelledby="signup-title">
<h2 id="signup-title" class="sr-only">Join the waitlist</h2>
<form id="signup" novalidate>
<label for="email">Work email</label>
<input id="email" name="email" type="email" autocomplete="email" required maxlength="254" aria-describedby="form-msg">
<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
<div class="consent"><input id="consent" name="consent" type="checkbox" required><label for="consent">${escapeHtml(consent)} See the <a href="/privacy">privacy policy</a>.</label></div>
${turnstile}
<button type="submit">${escapeHtml(page.ctaLabel || 'Join the waitlist')}</button>
<p id="form-msg" class="msg" role="status" aria-live="polite"></p>
<noscript><p class="msg error">Please enable JavaScript to join; it is used only for spam protection.</p></noscript>
</form>
</section>
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">Questions</h2>
<h3>Is this available today?</h3>
<p>Not yet. ${escapeHtml(name)} is being validated before it is built. Joining tells us it is worth building and gets you early access.</p>
<h3>What will you email me?</h3>
<p>A confirmation link now, then occasional progress updates. No spam, and every email has a one-click unsubscribe.</p>
</section>
</main>`;

  return layout({
    title: page.headline ? `${name}: ${page.headline}` : name,
    description: page.subheadline || '',
    robots: robotsDirective({ project }),
    nonce,
    body,
    footer: footerHtml({ studio, postalAddress }),
    scripts: pageScript(nonce),
  });
}

export function renderMessagePage({ title, message, nonce, studio, postalAddress = '', robots = 'noindex, nofollow' }) {
  const body = `<main><h1>${escapeHtml(title)}</h1><p class="lead">${escapeHtml(message)}</p></main>`;
  return layout({ title, robots, nonce, body, footer: footerHtml({ studio, postalAddress }) });
}

/** GET /unsubscribe shows a button; only the POST changes anything (link scanners must not unsubscribe people). */
export function renderUnsubscribePage({ token, projectName, nonce, studio, postalAddress = '' }) {
  const body = `<main><h1>Unsubscribe</h1>
<p class="lead">Stop all emails about ${escapeHtml(projectName)}?</p>
<form method="post" action="/unsubscribe?token=${encodeURIComponent(token)}">
<button type="submit">Unsubscribe</button>
</form></main>`;
  return layout({
    title: 'Unsubscribe',
    robots: 'noindex, nofollow',
    nonce,
    body,
    footer: footerHtml({ studio, postalAddress }),
  });
}

export function renderStudioPage({ studio, nonce, postalAddress = '' }) {
  const founder = studio.founder ? `<p>Run by ${escapeHtml(studio.founder)}.</p>` : '';
  const contact = studio.contactEmail
    ? `<p>Contact: <a href="mailto:${escapeHtml(studio.contactEmail)}">${escapeHtml(studio.contactEmail)}</a></p>`
    : '';
  const body = `<header>${escapeHtml(studio.name)}</header>
<main><h1>${escapeHtml(studio.name)}</h1><p class="lead">${escapeHtml(studio.about)}</p>${founder}
<p>Each idea gets its own small page while we find out whether people want it. Pages for ideas that do not find real demand are taken down.</p>
${contact}</main>`;
  return layout({
    title: studio.name,
    description: studio.about,
    robots: robotsDirective({ studio: true }),
    nonce,
    body,
    footer: footerHtml({ studio, postalAddress }),
  });
}

/**
 * Plain-language privacy notice shared by all studio pages. Reviewed by the founder before go-live;
 * it describes exactly what this code collects.
 */
export function renderPrivacyPage({ studio, nonce, postalAddress = '' }) {
  const contact = studio.contactEmail ? escapeHtml(studio.contactEmail) : 'the contact address in the footer';
  const body = `<main><h1>Privacy</h1>
<p>${escapeHtml(studio.name)} runs small product experiments. This notice covers every page on this domain.</p>
<h2>What we collect</h2>
<ul>
<li>Your email address, only when you submit it and tick the consent box, plus the exact consent wording you agreed to and when.</li>
<li>Where the visit came from (campaign tags in the link and the referring website's domain) and your country as reported by our network provider.</li>
<li>Anonymous page-view counts. We do not use cookies for analytics. To count unique visits we keep a one-way hash of your IP address that changes every day and cannot be turned back into the address.</li>
</ul>
<h2>How we use it</h2>
<p>To confirm your signup, send occasional updates about the product you joined, and decide whether to build it. We never sell your data or share it for advertising.</p>
<h2>Who processes it</h2>
<p>Emails are sent through Resend. Pages are served through Cloudflare, which also runs the spam check on the form.</p>
<h2>Your choices</h2>
<p>Every email has a one-click unsubscribe. To have your data deleted, or to ask what we hold, write to ${contact}.</p>
<h2>Retention</h2>
<p>We keep your email only while the product you joined is being validated or built. You can ask us to delete it at any time.</p>
</main>`;
  return layout({
    title: 'Privacy',
    robots: 'noindex, follow',
    nonce,
    body,
    footer: footerHtml({ studio, postalAddress }),
  });
}

export function renderTermsPage({ studio, nonce, postalAddress = '' }) {
  const body = `<main><h1>Terms</h1>
<p>Pages on this domain describe products that are being validated and may never be built. Joining a waitlist is free, creates no obligation for you or us, and does not purchase anything.</p>
<p>Prices shown are planned prices and may change before launch. Nothing is charged on this site.</p>
<p>Questions? Use the contact details in the footer.</p></main>`;
  return layout({
    title: 'Terms',
    robots: 'noindex, follow',
    nonce,
    body,
    footer: footerHtml({ studio, postalAddress }),
  });
}

export function robotsTxt({ indexable }) {
  // Crawlers must be allowed to fetch noindex pages, otherwise they never see the noindex directive.
  return indexable ? 'User-agent: *\nAllow: /\n' : 'User-agent: *\nAllow: /\n# Pages on this host are noindex.\n';
}
