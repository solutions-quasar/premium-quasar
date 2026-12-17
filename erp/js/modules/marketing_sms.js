/**
 * Marketing › SMS conversation videos ("Conversation SMS"): a customer texts a business, Q (the Quasar assistant) answers.
 * A video spec with style 'sms':
 *   { format, accent, style: 'sms', theme: 'light' | 'dark', contact: 'Bright Smile Dental', scenes: [scene…] }
 *   scene = { sms: 'intro', title, sub }          the hook over the chat (sub = the time shown above the first message)
 *         | { sms: 'in', text }                   a customer's text (right, blue)
 *         | { sms: 'out', text }                  the business's answer, written by Q (left, grey; "typing…" first)
 *         | { sms: 'end', title, chip }           the ending: what to remember + the site
 * Labelled "Example conversation" on screen: it is a sample, never presented as a real customer.
 * Everything stays inside the Reels safe zone. Pure functions of (spec, t), like marketing_render.js.
 *   drawSms(ctx, spec, t, { brand, lang })   smsAudio(spec) → { cues, beds }   starterSms(lang)
 */
import { drawCharacter } from './marketing_cast.js?v=3';
import { sceneSeconds, videoSize } from './marketing_render.js?v=10';

const FONT = "'Inter', system-ui, sans-serif";
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - Math.pow(1 - clamp(k), 3);
export const TYPING = .95;   // "typing…" shown before each answer

const L10N = {
    fr: { sample: 'EXEMPLE DE CONVERSATION', by: 'Répond : Q, l\'assistant · 24/7', today: 'Aujourd\'hui', you: 'Client' },
    en: { sample: 'EXAMPLE CONVERSATION', by: 'Answered by Q, the assistant · 24/7', today: 'Today', you: 'Customer' },
    es: { sample: 'CONVERSACIÓN DE EJEMPLO', by: 'Responde Q, el asistente · 24/7', today: 'Hoy', you: 'Cliente' }
};
const THEME = {
    light: { bg: '#f2f2f7', head: '#ffffff', line: '#d1d5db', name: '#111827', sub: '#6b7280', inBg: '#0a84ff', inText: '#ffffff', outBg: '#e5e5ea', outText: '#111827', dim: 'rgba(242,242,247,.86)', big: '#111827' },
    dark: { bg: '#000000', head: '#16171b', line: '#2a2c33', name: '#ffffff', sub: '#9ca3af', inBg: '#0a84ff', inText: '#ffffff', outBg: '#26262b', outText: '#f3f4f6', dim: 'rgba(0,0,0,.82)', big: '#ffffff' }
};

function wrap(ctx, text, maxW) {
    const out = [];
    for (const para of String(text || '').split('\n')) {
        let cur = '';
        for (const w of para.split(/\s+/).filter(Boolean)) {
            const next = cur ? `${cur} ${w}` : w;
            if (ctx.measureText(next).width > maxW && cur) { out.push(cur); cur = w; } else cur = next;
        }
        out.push(cur);
    }
    return out.filter((l, i, a) => l || (i > 0 && i < a.length - 1));
}

function sceneAt(spec, t) {
    const list = spec?.scenes || [];
    let start = 0;
    for (let i = 0; i < list.length; i++) {
        const d = sceneSeconds(list[i]);
        if (t < start + d || i === list.length - 1) return { i, u: Math.max(0, t - start), d };
        start += d;
    }
    return { i: 0, u: 0, d: 1 };
}

function bubble(ctx, b, x, y, th) {
    const r = 22, { w, h } = b, out = b.from === 'out';
    ctx.fillStyle = out ? th.outBg : th.inBg;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
    // the little tail at the bottom corner
    ctx.beginPath();
    if (out) { ctx.moveTo(x + 4, y + h - 18); ctx.quadraticCurveTo(x + 2, y + h, x - 9, y + h + 1); ctx.quadraticCurveTo(x + 10, y + h + 2, x + 20, y + h - 6); }
    else { ctx.moveTo(x + w - 4, y + h - 18); ctx.quadraticCurveTo(x + w - 2, y + h, x + w + 9, y + h + 1); ctx.quadraticCurveTo(x + w - 10, y + h + 2, x + w - 20, y + h - 6); }
    ctx.fill();
    if (b.lines) {
        ctx.fillStyle = out ? th.outText : th.inText; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        b.lines.forEach((l, i) => ctx.fillText(l, x + 17, y + 15 + 14 + i * 29));
    } else {   // typing dots
        for (let i = 0; i < 3; i++) { const a = .35 + .65 * Math.max(0, Math.sin(b.t * 9 - i * .9)); ctx.fillStyle = `rgba(142,142,147,${a})`; ctx.beginPath(); ctx.arc(x + 24 + i * 17, y + h / 2 - a * 3, 6, 0, 7); ctx.fill(); }
    }
}

export function drawSms(ctx, spec, t, { brand, lang } = {}) {
    const { W, H } = videoSize(spec), Lk = W / 540, w = 540, h = H / Lk, vertical = H > W;
    const th = THEME[spec?.theme === 'dark' ? 'dark' : 'light'], tx = L10N[lang] || L10N.en;
    const accent = /^#[0-9a-f]{6}$/i.test(spec?.accent || '') ? spec.accent : '#dfa53a';
    const scenes = spec?.scenes || [], { i: cur, u } = sceneAt(spec, t);
    const TOP = vertical ? h * .14 : h * .04, BOT = vertical ? h * .65 : h * .96;
    ctx.save(); ctx.clearRect(0, 0, W, H); ctx.scale(Lk, Lk);
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, w, h);
    // header: the business, answered by Q
    const hy = TOP, hh = 74;
    ctx.fillStyle = th.head; ctx.fillRect(0, 0, w, hy + hh);
    ctx.fillStyle = th.line; ctx.fillRect(0, hy + hh, w, 1.5);
    ctx.save(); ctx.beginPath(); ctx.arc(62, hy + 37, 26, 0, 7); ctx.fillStyle = accent; ctx.fill(); ctx.clip();
    drawCharacter(ctx, 'q', { x: 62, y: hy + 37 + 52, scale: .27, t, mood: 'happy' }); ctx.restore();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    let fs = 23; do { ctx.font = `700 ${fs}px ${FONT}`; fs--; } while (ctx.measureText(spec?.contact || brand?.name || 'Solutions Quasar').width > w - 130 && fs > 14);
    ctx.fillStyle = th.name; ctx.fillText(spec?.contact || brand?.name || 'Solutions Quasar', 100, hy + 26);
    ctx.font = `500 15px ${FONT}`; ctx.fillStyle = th.sub; ctx.fillText(tx.by, 100, hy + 51);
    ctx.font = `700 12px ${FONT}`; ctx.fillStyle = th.sub; ctx.textAlign = 'center'; ctx.fillText(tx.sample, w / 2, hy + hh + 16);
    // the messages shown so far (the current one pops in, the others slide up)
    const intro = scenes.find(s => s.sms === 'intro');
    ctx.font = `500 23px ${FONT}`;
    const maxW = w * .68, items = [];
    scenes.forEach((s, i) => {
        if (i > cur || (s.sms !== 'in' && s.sms !== 'out')) return;
        const now = i === cur;
        if (s.sms === 'out' && now && u < TYPING) { items.push({ from: 'out', typing: true, w: 92, h: 50, k: ease(u / .2), t }); return; }
        const lines = wrap(ctx, s.text, maxW - 34);
        const bw = Math.max(...lines.map(l => ctx.measureText(l).width), 20) + 34;
        items.push({ from: s.sms, lines, w: bw, h: lines.length * 29 + 30, k: now ? ease((u - (s.sms === 'out' ? TYPING : .12)) / .28) : 1 });
    });
    const gap = 14, area = { top: hy + hh + 30, bottom: BOT - 10 };
    ctx.save(); ctx.beginPath(); ctx.rect(0, area.top, w, area.bottom - area.top); ctx.clip();
    let y = area.bottom;
    const last = items[items.length - 1];
    if (last && last.k < 1) y += (1 - last.k) * (last.h + gap);   // everything slides up as the new one arrives
    const placed = [];
    for (let j = items.length - 1; j >= 0; j--) { const b = items[j]; y -= b.h; placed.push([b, y]); y -= gap; }
    if (intro?.sub && placed.length) {
        const topY = placed[placed.length - 1][1] - 30;
        if (topY > area.top) { ctx.font = `600 14px ${FONT}`; ctx.fillStyle = th.sub; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(`${tx.today} ${intro.sub}`, w / 2, topY); }
    }
    ctx.font = `500 23px ${FONT}`;
    for (const [b, by] of placed) {
        const x = b.from === 'out' ? 30 : w - 30 - b.w;
        ctx.save();
        if (b.k < 1) { const ox = b.from === 'out' ? x : x + b.w, oy = by + b.h; ctx.translate(ox, oy); ctx.scale(.6 + .4 * b.k, .6 + .4 * b.k); ctx.translate(-ox, -oy); ctx.globalAlpha = clamp(b.k * 1.4); }
        bubble(ctx, b, x, by, th);
        ctx.restore();
    }
    ctx.restore();
    // intro and ending: big text over the dimmed chat
    const sc = scenes[cur] || {};
    if (sc.sms === 'intro' || sc.sms === 'end') {
        const k = sc.sms === 'intro' ? 1 - ease((u - (sceneSeconds(sc) - .35)) / .35) : ease(u / .35);
        ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = th.dim; ctx.fillRect(0, 0, w, h);
        const lines = String(sc.title || '').split('\n').filter(Boolean);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = th.big;
        const mid = sc.sms === 'end' ? TOP + 90 : (TOP + BOT) / 2 - (lines.length - 1) * 26;
        lines.forEach((l, j) => { let f = 44; do { ctx.font = `800 ${f}px ${FONT}`; f -= 2; } while (ctx.measureText(l).width > w - 60 && f > 22); ctx.fillText(l, w / 2, mid + j * 54 + (1 - k) * 12); });
        if (sc.sms === 'intro' && sc.sub) { ctx.font = `700 20px ${FONT}`; ctx.fillStyle = accent; ctx.fillText(sc.sub.toUpperCase(), w / 2, mid - 56); }
        if (sc.sms === 'end') {
            if (sc.chip) {
                const ck = ease((u - .5) / .35), cy = mid + lines.length * 54 + 10;
                ctx.globalAlpha = k * ck; let f = 26; do { ctx.font = `700 ${f}px ${FONT}`; f--; } while (ctx.measureText(sc.chip).width > w - 120 && f > 14);
                const cw = ctx.measureText(sc.chip).width + 48; ctx.fillStyle = accent; ctx.beginPath(); ctx.roundRect(w / 2 - cw / 2, cy - 26, cw, 52, 26); ctx.fill();
                ctx.fillStyle = '#0d0f12'; ctx.fillText(sc.chip, w / 2, cy + 1);
                ctx.globalAlpha = k;
            }
            drawCharacter(ctx, 'q', { x: w / 2, y: BOT - 8, scale: .55 * clamp((BOT - TOP) / 490, .5, 1), t, mood: 'proud', pose: u > .6 ? 'cheer' : 'wave' });
        }
        ctx.restore();
    }
    ctx.restore();
    if (cur > 0 && sc.sms === 'end' && u < .15) { ctx.save(); ctx.globalAlpha = (1 - u / .15) * .6; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}

/** Sounds of an SMS video: "sent" whoosh for the customer, typing ticks then a "received" ding for Q, a soft bed. */
export function smsAudio(spec) {
    const cues = [], beds = [];
    let s = 0;
    (spec?.scenes || []).forEach((sc) => {
        const d = sceneSeconds(sc);
        if (sc.sms === 'in') { cues.push({ t: s + .1, sfx: 'whoosh', dur: .18, gain: .22 }, { t: s + .16, sfx: 'pop', pitch: 1.5, gain: .14 }); }
        if (sc.sms === 'out') { for (let x = .15; x < TYPING - .1; x += .16) cues.push({ t: s + x, sfx: 'tick', gain: .045 }); cues.push({ t: s + TYPING, sfx: 'ding', note: 88, gain: .13 }, { t: s + TYPING + .09, sfx: 'ding', note: 93, gain: .08 }); }
        if (sc.sms === 'end') cues.push({ t: s + .3, sfx: 'sting' });
        s += d;
    });
    if (s > 1) beds.push([0, s, 'chill']);
    return { cues, beds };
}

const STARTERS = {
    fr: { contact: 'Plomberie Leblanc', scenes: [
        { sms: 'intro', title: '23 h 42.\nUn client écrit au plombier.', sub: '23 h 42' },
        { sms: 'in', text: 'Bonsoir, avez-vous quelqu\'un ce soir ? Mon chauffe-eau coule.' },
        { sms: 'out', text: 'Bonsoir ! Désolé pour le dégât. Fermez la valve d\'eau froide au-dessus du chauffe-eau, ça arrête la fuite.' },
        { sms: 'out', text: 'Je peux vous réserver le premier rendez-vous demain à 8 h. Ça vous va ?' },
        { sms: 'in', text: 'Oui parfait, merci !' },
        { sms: 'out', text: 'C\'est réservé ✅ Vous recevrez un rappel ce soir et demain matin.' },
        { sms: 'end', title: 'Chaque texto a sa réponse.\nMême à 23 h.', chip: 'Solutions Quasar · solutionsquasar.ca' }] },
    en: { contact: 'Leblanc Plumbing', scenes: [
        { sms: 'intro', title: '11:42 p.m.\nA customer texts a plumber.', sub: '11:42 p.m.' },
        { sms: 'in', text: 'Hi, is anyone available tonight? My water heater is leaking.' },
        { sms: 'out', text: 'Hi! Sorry about that. Close the cold water valve above the heater, it stops the leak.' },
        { sms: 'out', text: 'I can book you the first visit tomorrow at 8 a.m. Does that work?' },
        { sms: 'in', text: 'Yes perfect, thank you!' },
        { sms: 'out', text: 'You\'re booked ✅ You\'ll get a reminder tonight and tomorrow morning.' },
        { sms: 'end', title: 'Every text answered.\nEven at 11 p.m.', chip: 'Solutions Quasar · solutionsquasar.ca' }] },
    es: { contact: 'Leblanc Plumbing', scenes: [
        { sms: 'intro', title: '11:42 p.m.\nUn cliente le escribe al plomero.', sub: '11:42 p.m.' },
        { sms: 'in', text: 'Hola, ¿hay alguien disponible esta noche? Mi calentador de agua gotea.' },
        { sms: 'out', text: '¡Hola! Lo siento. Cierre la válvula de agua fría encima del calentador, eso detiene la fuga.' },
        { sms: 'out', text: 'Puedo reservarle la primera visita mañana a las 8 a.m. ¿Le parece bien?' },
        { sms: 'in', text: '¡Sí, perfecto, gracias!' },
        { sms: 'out', text: 'Listo ✅ Recibirá un recordatorio esta noche y mañana temprano.' },
        { sms: 'end', title: 'Cada mensaje tiene respuesta.\nIncluso a las 11 p.m.', chip: 'Solutions Quasar · solutionsquasar.ca' }] }
};
// An owner texts Solutions Quasar: the "I can build my site with AI" objection
const QUASAR = {
    fr: { contact: 'Solutions Quasar', scenes: [
        { sms: 'intro', title: 'Un plombier nous écrit :\n« Je peux faire mon site avec l\'IA. »', sub: '19 h 06' },
        { sms: 'in', text: 'Honnêtement, pourquoi je vous paierais ? Je peux faire mon site tout seul avec l\'IA.' },
        { sms: 'out', text: 'Vous avez raison, l\'IA fait un beau site en une soirée ! 👍' },
        { sms: 'out', text: 'Ce qu\'on ajoute : on s\'occupe de tout, vous êtes trouvé sur Google dans votre ville, et un agent répond à vos appels et textos 24/7 et prend les rendez-vous.' },
        { sms: 'in', text: 'Même quand je suis sur un chantier ?' },
        { sms: 'out', text: 'Surtout là. Voulez-vous que je vous montre ce que ça donnerait pour votre entreprise ? 15 minutes, quand ça vous va.' },
        { sms: 'in', text: 'OK, jeudi midi.' },
        { sms: 'end', title: 'Le site, c\'est le début.\nCe qui compte : les appels.', chip: 'Solutions Quasar · solutionsquasar.ca' }] },
    en: { contact: 'Solutions Quasar', scenes: [
        { sms: 'intro', title: 'A plumber texts us:\n"I can build my site with AI."', sub: '7:06 p.m.' },
        { sms: 'in', text: 'Honestly, why would I pay you? I can build my own site with AI.' },
        { sms: 'out', text: 'You\'re right, AI can build a nice site in one evening! 👍' },
        { sms: 'out', text: 'What we add: we handle everything, you get found on Google in your town, and an agent answers your calls and texts 24/7 and books the jobs.' },
        { sms: 'in', text: 'Even when I\'m on a job site?' },
        { sms: 'out', text: 'Especially then. Want me to show you what it would look like for your business? 15 minutes, whenever suits you.' },
        { sms: 'in', text: 'OK, Thursday at noon.' },
        { sms: 'end', title: 'The site is the start.\nThe calls are what count.', chip: 'Solutions Quasar · solutionsquasar.ca' }] },
    es: { contact: 'Solutions Quasar', scenes: [
        { sms: 'intro', title: 'Un plomero nos escribe:\n"Puedo hacer mi sitio con IA."', sub: '7:06 p.m.' },
        { sms: 'in', text: 'Sinceramente, ¿por qué le pagaría? Puedo hacer mi propio sitio con IA.' },
        { sms: 'out', text: '¡Tiene razón, la IA hace un buen sitio en una noche! 👍' },
        { sms: 'out', text: 'Lo que agregamos: nos encargamos de todo, lo encuentran en Google en su ciudad, y un agente responde sus llamadas y mensajes 24/7 y agenda los trabajos.' },
        { sms: 'in', text: '¿Incluso cuando estoy en una obra?' },
        { sms: 'out', text: 'Sobre todo ahí. ¿Quiere que le muestre cómo se vería para su negocio? 15 minutos, cuando le convenga.' },
        { sms: 'in', text: 'OK, el jueves al mediodía.' },
        { sms: 'end', title: 'El sitio es el comienzo.\nLo que cuenta son las llamadas.', chip: 'Solutions Quasar · solutionsquasar.ca' }] }
};
/** A first conversation to start from in the Studio (no AI): audience 'client' (a customer texts a business) or 'quasar' (an owner texts Quasar). */
export function starterSms(lang = 'fr', audience = 'client') { const set = audience === 'quasar' ? QUASAR : STARTERS; return JSON.parse(JSON.stringify(set[lang] || set.en)); }
