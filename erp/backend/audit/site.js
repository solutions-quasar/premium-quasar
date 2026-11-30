/**
 * Reads the website in a real browser (so JavaScript sites count): up to 25 pages, phone and computer screenshots,
 * mobile usability, booking, forms, tracking. Only looks: no form is filled, no button is pressed.
 */
const fs = require('fs');
const axios = require('axios');
const { hostOf, sameSite, hostStatus, urlKind, phone10, str } = require('./util');

const MAX_PAGES = 25, BUDGET = 150000;
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
// Hosts (and a few paths) of online booking systems. Compared to the host + path, never to the whole page.
const BOOK_HOST = /(^|[./])(calendly\.com|acuityscheduling\.com|as\.me|booksy\.com|fresha\.com|gorendezvous\.(com|ca)|janeapp\.com|jane\.app|setmore\.com|simplybook\.(it|me)|vagaro\.com|mindbodyonline\.com|mindbody\.io|zenoti\.com|joinblvd\.com|boulevard\.io|glossgenius\.com|styleseat\.com|schedulicity\.com|gettimely\.com|booxi\.(com|ca)|mangomint\.com|phorest\.com|cliniko\.com|noterro\.com|youcanbook\.me|cal\.com|aestheticrecord\.com|aesthetic-record\.com|patientnow\.com|nexhealth\.com|zocdoc\.com|localmed\.com|opentable\.(com|ca)|resy\.com|housecallpro\.com|getjobber\.com|clienthub\.getjobber\.com|tidycal\.com|meetings\.hubspot\.com|calendar\.app\.google|clientsecure\.me|joinmoxie\.com|withmoxie\.com|flexbook\.me|opencare\.com|modento\.io|dentrixascend\.com|yocale\.com)([/?:]|$)|squareup\.com\/appointments|square\.site\/book|outlook\.office365\.com\/(owa\/calendar|book)|\/widget\/booking(s)?\//i;
const BOOK_TEXT = /\b(book(ing)?( now| online| an? (appointment|visit|consult\w*|session|treatment))?|schedule( now| online| an? (appointment|visit|consult\w*|session))|make an appointment|reserve now|request an appointment|prendre (un )?rendez-vous|prise de rendez-vous|rendez-vous en ligne)\b|r[ée]server( en ligne| maintenant| un)|^r[ée]server$/i;
const CHAT = /client\.crisp\.chat|widget\.intercom\.io|js\.driftt\.com|code\.tidio|static\.zdassets\.com|livechatinc\.com|chatra\.io|embed\.tawk\.to|js\.usemessages\.com|vapi\.ai|elevenlabs\.io\/convai|connect\.podium\.com|birdeye\.com\/(embed|widget)|widgets\.leadconnectorhq\.com|beta\.leadconnectorhq\.com\/loader|smith\.ai|static\.olark\.com|freshchat\.com|weavehelp|manychat\.com|parastorage\.com\/services\/chat-worker/i;
const TRACK = { 'Google Analytics 4': /gtag\/js\?id=G-|["']G-[A-Z0-9]{8,12}["']/, 'Google Tag Manager': /googletagmanager\.com\/gtm\.js|["']GTM-[A-Z0-9]{4,9}["']/, 'Google Ads': /gtag\/js\?id=AW-|["']AW-\d{6,}/, 'Meta Pixel': /connect\.facebook\.net\/[^"'\s]*fbevents|fbq\(\s*["']init/, 'Microsoft Clarity': /clarity\.ms\/tag/, 'Hotjar': /static\.hotjar\.com/, 'TikTok Pixel': /analytics\.tiktok\.com/, 'CallRail': /callrail\.com/ };
const BLOCKED = /just a moment|attention required|checking your browser|verify(ing)? (that )?you are (a )?human|access denied|captcha|request unsuccessful|pardon our interruption|security check/i;
const bookText = (s) => s.length <= 45 && !s.includes('?') && BOOK_TEXT.test(s);
const bookUrl = (u) => { try { const x = new URL(u); return BOOK_HOST.test(x.hostname + x.pathname); } catch (_) { return false; } };

async function launch() {
    const { chromium } = require('playwright-core');
    const local = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
    if (local && !process.env.K_SERVICE) return chromium.launch({ executablePath: local, headless: true, args: ['--hide-scrollbars'] });
    const sc = require('@sparticuz/chromium');
    return chromium.launch({ executablePath: await sc.executablePath(), headless: true, args: [...sc.args, '--hide-scrollbars'] });
}
async function context(browser, opts, { light = false } = {}) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: false, ...opts });
    await ctx.route('**/*', async (route) => {
        try {
            const r = route.request();
            if (light && ['image', 'media', 'font'].includes(r.resourceType())) return await route.abort();
            // Embedded content must stay on the public web too
            if (/^https?:/.test(r.url()) && await hostStatus(r.url()) === 'private') return await route.abort();
            await route.continue();
        } catch (_) { /* page closed */ }
    });
    return ctx;
}

// Runs in the page
function extract() {
    const t = (s) => (s || '').replace(/\s+/g, ' ').trim();
    const meta = (n) => t(document.querySelector(`meta[name="${n}" i],meta[property="${n}" i]`)?.content);
    const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; };
    const types = [];
    const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v['@type']) types.push(...[].concat(v['@type'])); Object.values(v).forEach(walk); } };
    document.querySelectorAll('script[type="application/ld+json"]').forEach(s => { try { walk(JSON.parse(s.textContent)); } catch (_) { } });
    const text = t(document.body?.innerText);
    return {
        url: location.href, title: t(document.title), description: meta('description'), robots: meta('robots'), canonical: document.querySelector('link[rel=canonical]')?.href || '', lang: document.documentElement.lang || '',
        viewport: !!meta('viewport'), og: !!meta('og:title'), generator: meta('generator'), schema: [...new Set(types.map(String))].slice(0, 20),
        h1: [...document.querySelectorAll('h1')].map(h => t(h.innerText || h.textContent).slice(0, 160)).filter(Boolean).slice(0, 6), h2: [...document.querySelectorAll('h2')].map(h => t(h.innerText || h.textContent).slice(0, 160)).filter(Boolean).slice(0, 15),
        words: text ? text.split(' ').length : 0, text: text.slice(0, 6000), digits: text.replace(/\D/g, '').slice(0, 20000), proof: /testimonial|what our (clients|patients|customers)|t[ée]moignage|avis (de nos )?(clients|google)|google reviews|patient reviews|client reviews/i.test(text),
        imgs: document.images.length, imgsNoAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length,
        links: [...document.querySelectorAll('a[href]')].slice(0, 600).map(a => ({ href: a.href, text: t(a.innerText || a.getAttribute('aria-label')).slice(0, 80) })),
        buttons: [...document.querySelectorAll('button,[role=button]')].slice(0, 100).map(b => t(b.innerText || b.getAttribute('aria-label')).slice(0, 80)).filter(Boolean),
        frames: [...document.querySelectorAll('iframe')].map(f => f.src || f.dataset.src || '').filter(Boolean), scripts: [...document.scripts].map(s => s.src).filter(Boolean),
        inline: [...document.scripts].filter(s => !s.src && s.type !== 'application/ld+json').map(s => s.textContent).join('\n').slice(0, 200000),
        forms: [...document.forms].map(f => ({ fields: [...f.elements].filter(e => /INPUT|TEXTAREA|SELECT/.test(e.tagName) && !/hidden|submit|button/.test(e.type) && vis(e)).length, contact: !!f.querySelector('input[type=email],input[type=tel],textarea,input[name*=mail i],input[name*=phone i]'), date: !!f.querySelector('input[type=date],input[type=datetime-local],input[name*=date i],input[placeholder*=date i]') })).filter(f => f.fields),
        copyright: (text.match(/(?:©|copyright)[^0-9]{0,20}(?:(?:19|20)\d\d\s*[-–]\s*)?((?:19|20)\d\d)/i) || [])[1] || ''
    };
}
function mobileProbe() {
    const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && +c.opacity !== 0; };
    const W = innerWidth, H = innerHeight;
    const label = (e) => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    // Links inside sentences are not tap targets: only buttons, and links laid out as blocks
    const taps = [...document.querySelectorAll('a[href],button,[role=button],input:not([type=hidden]),select')].filter(vis).filter(e => e.tagName !== 'A' || getComputedStyle(e).display !== 'inline');
    const small = taps.filter(e => { const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; });
    const texts = [...document.querySelectorAll('p,li,td,label')].filter(e => vis(e) && (e.innerText || '').trim().length > 20).slice(0, 300);
    const tiny = texts.filter(e => parseFloat(getComputedStyle(e).fontSize) < 12);
    const inFirst = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < H && r.left < W && r.right > 0; };
    const tels = [...document.querySelectorAll('a[href^="tel:"]')];
    const cta = [...document.querySelectorAll('a[href],button,[role=button]')].filter(e => vis(e) && inFirst(e) && /book|schedul|appointment|contact|call|quote|estimate|free|rendez|r[ée]serv|appel|soumission|consult/i.test(label(e) + ' ' + (e.getAttribute('href') || '').slice(0, 60)));
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height), label: label(e) }; };
    let fix = document.elementFromPoint(W / 2, H / 2), covered = false;
    while (fix && fix !== document.body) { if (getComputedStyle(fix).position === 'fixed') { const r = fix.getBoundingClientRect(); covered = r.width * r.height > W * H * 0.3 && +getComputedStyle(fix).zIndex > 0; break; } fix = fix.parentElement; }
    // A round button floating in a bottom corner: often a chat, whoever made it
    const floating = [...document.querySelectorAll('body *')].some(e => { if (getComputedStyle(e).position !== 'fixed' || !vis(e)) return false; const r = e.getBoundingClientRect(); return r.width >= 36 && r.width <= 260 && r.height >= 36 && r.height <= 260 && r.bottom > H - 160 && r.bottom <= H + 10 && (r.right > W - 40 || r.left < 40) && r.top > H * 0.5; });
    // A page without a viewport tag is laid out at 980 px: the overflow test would say nothing
    return { width: W, scrollWidth: document.documentElement.scrollWidth, overflow: document.documentElement.scrollWidth > W + 4 && getComputedStyle(document.documentElement).overflowX !== 'hidden' && getComputedStyle(document.body).overflowX !== 'hidden', taps: taps.length, smallTaps: small.length, smallBoxes: small.slice(0, 6).map(box), texts: texts.length, tinyTexts: tiny.length, tel: tels.length > 0, telFirstScreen: tels.some(e => vis(e) && inFirst(e)), ctaFirstScreen: cta.slice(0, 4).map(box), popup: covered, floating };
}

async function open(page, url, timeout = 30000) {
    const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
    await page.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => { });
    return r;
}
const clean = (u) => { try { const x = new URL(u); x.hash = ''; [...x.searchParams.keys()].filter(k => /^(utm_|fbclid|gclid)/.test(k)).forEach(k => x.searchParams.delete(k)); return x.href.replace(/\/$/, ''); } catch (_) { return ''; } };
const crawlable = (u, root) => /^https?:/.test(u) && hostOf(u) === hostOf(root) && !/\.(pdf|jpe?g|png|webp|gif|svg|zip|mp4|docx?|xml|css|js)(\?|$)/i.test(u) && !/wp-admin|wp-login|\/cart|\/checkout|logout|\/feed\/?$|add-to-cart|wp-json|cdn-cgi/i.test(u);

async function text(url) {
    try {
        let u = url;
        for (let i = 0; i < 4; i++) {
            if (await hostStatus(u) !== 'ok') return null;
            const r = await axios.get(u, { timeout: 10000, maxRedirects: 0, maxContentLength: 3e6, responseType: 'text', validateStatus: () => true, headers: { 'User-Agent': UA } });
            if (r.status >= 300 && r.status < 400 && r.headers.location) { u = new URL(r.headers.location, u).href; continue; }
            return { status: r.status, body: String(r.data || ''), url: u };
        }
    } catch (_) { /* unknown */ }
    return null;
}
/** robots.txt: does the "*" group close the whole site? */
function blocksAll(body) {
    let star = false, inAgents = false, blocked = false;
    for (const raw of String(body).split(/\r?\n/)) {
        const m = raw.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
        if (!m) continue;
        const k = m[1].toLowerCase();
        if (k === 'user-agent') { if (!inAgents) star = false; inAgents = true; if (m[2] === '*') star = true; }
        else { inAgents = false; if (star && k === 'disallow' && m[2] === '/') blocked = true; if (star && k === 'allow' && m[2] === '/') return false; }
    }
    return blocked;
}

/** Booking over the pages read. state: online | form | link | not_found (only meaningful when the site was really read) */
function bookingOf(pages) {
    const found = [];
    for (const p of pages) {
        for (const u of p.frames) if (bookUrl(u)) found.push({ state: 'online', how: 'embedded', platform: hostOf(u), page: p.url, depth: p.depth });
        for (const l of p.links) if (/^https?:/.test(l.href) && bookUrl(l.href)) found.push({ state: 'online', how: 'link', platform: hostOf(l.href), page: p.url, text: l.text, depth: p.depth + 1 });
        for (const u of p.scripts) if (bookUrl(u)) found.push({ state: 'online', how: 'script', platform: hostOf(u), page: p.url, depth: p.depth });
        for (const f of p.forms) if (f.date && f.contact) found.push({ state: 'form', page: p.url, depth: p.depth });
        for (const l of p.links) if (/^https?:/.test(l.href) && !bookUrl(l.href) && bookText(l.text)) found.push({ state: 'link', platform: hostOf(l.href), page: p.url, text: l.text, href: l.href, external: !sameSite(l.href, p.url), depth: p.depth + 1 });
        for (const b of p.buttons) if (bookText(b)) found.push({ state: 'link', page: p.url, text: b, depth: p.depth });
    }
    const rankOf = { online: 0, form: 1, link: 2 };
    found.sort((a, b) => rankOf[a.state] - rankOf[b.state] || (a.how === 'script') - (b.how === 'script') || a.depth - b.depth);
    return found[0] ? { ...found[0], evidence: found.slice(0, 5) } : { state: 'not_found', evidence: [] };
}

/** Full reading of a site. Returns { state: 'ok' | 'blocked' | 'unreachable' | 'redirected' | 'not_found', ... }. */
async function readSite(url, { lead = {} } = {}) {
    const t0 = Date.now();
    const start = clean(/^https?:/i.test(url) ? url : `https://${url}`) || String(url);
    const hs = await hostStatus(start);
    if (hs === 'private') return { state: 'unreachable', reason: 'adresse non publique' };
    if (hs === 'notfound') return { state: 'not_found', reason: 'domaine introuvable (DNS)' };
    // Server Chromium runs as a single process: closing one context kills the whole browser. So one browser per stage.
    const browsers = [];
    const fresh = async () => { const b = await launch(); browsers.push(b); return b; };
    const done = async (b) => { await b.close().catch(() => { }); };
    try {
        const browser = await fresh();
        const ctx = await context(browser, { viewport: { width: 1366, height: 850 }, userAgent: UA });
        const page = await ctx.newPage();
        const requests = []; // what the page really loads: chats and trackers added by scripts
        page.on('request', r => { if (requests.length < 1500) requests.push(r.url()); });
        let res = null, tried = '';
        for (const u of start.startsWith('https:') ? [start, start.replace(/^https:/, 'http:')] : [start]) {
            try { res = await open(page, u); if (res) break; } catch (e) { tried = /NAME_NOT_RESOLVED/.test(e.message) ? 'le domaine ne répond pas (DNS)' : str(String(e.message).split('\n')[0], 160); }
        }
        if (!res) return { state: 'unreachable', reason: tried };
        const status = res.status();
        const home = await page.evaluate(extract);
        home.depth = 0;
        if ([401, 403, 405, 429, 503].includes(status) || (home.words < 120 && BLOCKED.test(`${home.title} ${home.text}`))) return { state: 'blocked', reason: `HTTP ${status} ${home.title}`.trim(), status };
        if (status >= 400) return { state: 'unreachable', reason: `HTTP ${status}`, status };
        if (urlKind(home.url).kind !== 'site') return { state: 'redirected', reason: `redirige vers ${hostOf(home.url)}`, finalUrl: home.url };
        // Can the page be shown inside the ERP preview?
        const hd = res.headers(), xfo = String(hd['x-frame-options'] || ''), fa = (String(hd['content-security-policy'] || '').match(/frame-ancestors([^;]*)/i) || [])[1];
        const frameable = fa !== undefined ? /(^|\s)(\*|https:)(\s|$)/.test(fa) : !/deny|sameorigin/i.test(xfo);
        const desktopShot = await page.screenshot({ type: 'jpeg', quality: 70 }).catch(() => null);
        const root = home.url;
        await done(browser);
        // The page as sent by the server: call tracking replaces the phone number on screen
        const raw = await text(root);

        // robots.txt, sitemap
        const origin = new URL(root).origin;
        const robots = await text(`${origin}/robots.txt`);
        const known = (r) => !!r && [200, 404, 410].includes(r.status); // a 429 or a 403 tells nothing
        const robotsOk = robots?.status === 200 && !/<html/i.test(robots.body);
        const declared = robotsOk ? (robots.body.match(/^\s*sitemap:\s*(\S+)/im) || [])[1] : '';
        let sitemap = null, smUnknown = !known(robots);
        for (const u of [declared, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/wp-sitemap.xml`].filter(Boolean)) {
            if (!/^https?:/.test(u)) continue;
            const sm = await text(u);
            if (!known(sm)) smUnknown = true;
            if (sm?.status === 200 && /<(urlset|sitemapindex)/i.test(sm.body)) { sitemap = { url: u, entries: (sm.body.match(/<loc>/gi) || []).length, index: /<sitemapindex/i.test(sm.body) }; break; }
        }

        // Phone
        let mobile = null, mobileShot = null;
        try {
            const mb = await fresh();
            const mctx = await context(mb, { viewport: { width: 390, height: 844 }, userAgent: UA_PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
            const mp = await mctx.newPage();
            const mr = await open(mp, root);
            if (mr && mr.status() < 400) { await mp.waitForTimeout(1200); mobile = await mp.evaluate(mobileProbe); mobileShot = await mp.screenshot({ type: 'jpeg', quality: 70 }).catch(() => null); }
            await done(mb);
        } catch (e) { mobile = { error: str(e.message, 160) }; }

        // Other pages, breadth first (contact, booking and service pages first)
        let lctx = null;
        try { lctx = await context(await fresh(), { viewport: { width: 1366, height: 850 }, userAgent: UA }, { light: true }); } catch (e) { console.warn('[Audit] pages:', e.message); }
        const pages = [home], seen = new Set([clean(root), clean(start)]), broken = [], failed = [];
        const prio = (u, t) => (/contact|book|appoint|schedul|rendez|reserv/i.test(u + t) ? 0 : /service|treat|soin|about|propos|pric|tarif/i.test(u + t) ? 1 : 2);
        const queue = [];
        const push = (p) => { for (const l of p.links) { const u = clean(l.href); if (u && crawlable(u, root) && !seen.has(u)) { seen.add(u); queue.push({ u, depth: p.depth + 1, pr: prio(u, l.text) }); } } queue.sort((a, b) => a.depth - b.depth || a.pr - b.pr); };
        push(home);
        let dead = !lctx; // the home page is kept even when the other pages cannot be read
        const late = () => dead || Date.now() - t0 > BUDGET;
        const worker = async () => {
            const wp = await lctx.newPage().catch(() => null);
            if (!wp) { dead = true; return; }
            while (!late() && pages.length < MAX_PAGES && queue.length) {
                const n = queue.shift();
                try {
                    const r = await wp.goto(n.u, { waitUntil: 'domcontentloaded', timeout: 15000 });
                    if (!r) { failed.push(n.u); continue; }
                    if ([404, 410].includes(r.status())) { broken.push(n.u); continue; }
                    if (r.status() >= 400) { failed.push(n.u); continue; }
                    if (!sameSite(wp.url(), root)) continue;
                    await wp.waitForTimeout(600);
                    const x = await wp.evaluate(extract);
                    if (pages.some(p => clean(p.url) === clean(x.url))) continue;
                    x.depth = n.depth;
                    if (pages.length < MAX_PAGES) { pages.push(x); push(x); }
                } catch (e) { failed.push(n.u); if (/has been closed|crash/i.test(e.message)) { dead = true; break; } }
            }
            await wp.close().catch(() => { });
        };
        // Waves: a worker that meets an empty queue stops, while another may still add links
        while (queue.length && pages.length < MAX_PAGES && !late()) await Promise.all([worker(), worker(), worker()]);

        const hay = requests.join('\n') + '\n' + pages.map(p => [...p.scripts, ...p.frames].join('\n') + '\n' + p.inline).join('\n');
        const tracking = Object.entries(TRACK).filter(([, re]) => re.test(hay)).map(([n]) => n);
        const contact = pages.filter(p => p.forms.some(f => f.contact)).sort((a, b) => a.depth - b.depth)[0];
        const titles = {}; pages.forEach(p => { (titles[p.title] ||= []).push(p.url); });
        const tel = phone10(lead.phone);
        const slim = (p) => ({ url: p.url, depth: p.depth, title: p.title, description: p.description, h1: p.h1, words: p.words, schema: p.schema, noindex: /noindex/i.test(p.robots), internalLinks: new Set(p.links.filter(l => sameSite(l.href, root)).map(l => clean(l.href))).size });
        const count = (f) => pages.filter(f).length;
        return {
            state: 'ok', finalUrl: root, status, frameable, https: root.startsWith('https:'), home: { ...slim(home), h2: home.h2, text: home.text, viewport: home.viewport, og: home.og, lang: home.lang, canonical: home.canonical, generator: home.generator, copyright: home.copyright },
            pages: pages.map(slim), pagesRead: pages.length, pagesKnown: seen.size, partial: queue.length > 0 || failed.length > 0, broken: broken.slice(0, 15), failed: failed.slice(0, 15),
            seo: { noTitle: count(p => !p.title), noDescription: count(p => !p.description), noH1: count(p => !p.h1.length), manyH1: count(p => p.h1.length > 1), duplicateTitles: Object.entries(titles).filter(([t, u]) => t && u.length > 1).map(([title, urls]) => ({ title, count: urls.length })), thin: count(p => p.words < 150), noindex: count(p => /noindex/i.test(p.robots)), imgs: pages.reduce((n, p) => n + p.imgs, 0), imgsNoAlt: pages.reduce((n, p) => n + p.imgsNoAlt, 0), schema: [...new Set(pages.flatMap(p => p.schema))], robots: known(robots) ? robotsOk : null, robotsBlocksAll: robotsOk && blocksAll(robots.body), sitemap, sitemapKnown: !!sitemap || !smUnknown },
            mobile, booking: bookingOf(pages), contactForm: contact ? { page: contact.url, depth: contact.depth, fields: Math.min(...contact.forms.filter(f => f.contact).map(f => f.fields)) } : null,
            chat: (hay.match(CHAT) || [])[0] || '', tracking, testimonials: pages.some(p => p.proof || /testimonial|\/reviews?|temoignage|\/avis/i.test(p.url)),
            phoneMatches: tel ? (String(raw?.body || '').match(/\(?\d{3}\)?[\s.\-]{0,2}\d{3}[\s.\-]?\d{4}/g) || []).some(x => phone10(x) === tel) || pages.some(p => p.digits.includes(tel) || p.links.some(l => l.href.startsWith('tel:') && phone10(l.href) === tel)) : null,
            shots: { desktop: desktopShot, mobile: mobileShot }, ms: Date.now() - t0
        };
    } finally { for (const b of browsers) await done(b); }
}
module.exports = { readSite, bookingOf, blocksAll };
