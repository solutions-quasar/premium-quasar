/**
 * Shared Demo Viewing History Renderer (FR / EN)
 * Reuses the exact timeline & "Appareils du prospect" presentation from Web Demos (#demos)
 * inside both Web Demos and the External Seller Portal (#seller).
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round(s || 0) % 60).padStart(2, '0')}`;
const DEV_ICON = { mobile: 'smartphone', tablet: 'tablet', desktop: 'computer' };

export function renderDemoHistoryHtml(items = [], { singleDemo = false, isEn = false, clickableLead = false } = {}) {
    const L = (fr, en) => (isEn ? en : fr);
    if (!items.length) {
        return `<div class="text-muted" style="text-align:center;padding:24px;font-size:.86rem;">${L('Aucun visionnage ou envoi enregistré pour le moment.', 'No views or sends recorded yet.')}</div>`;
    }

    const devName = (d) => ({ mobile: L('téléphone', 'phone'), tablet: L('tablette', 'tablet'), desktop: L('ordinateur', 'computer') }[d] || '');
    const via = (i) => i.via === 'sms' ? L('lien du SMS', 'SMS link')
        : i.via === 'email' ? L('lien du courriel', 'email link')
        : i.via === 'link' ? L('lien envoyé', 'sent link')
        : L('lien direct', 'direct link');
    const loc = isEn ? 'en-CA' : 'fr-CA';
    const time = (iso) => new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
    const day = (iso) => new Date(iso).toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' });

    // Name devices ("Appareil A, B...") in chronological order of first visit per demo
    const letters = {};
    const devKey = (i) => i.vid || null;
    for (const i of [...items].reverse()) {
        if (i.type !== 'visit' || !devKey(i)) continue;
        const m = (letters[i.demoId] ||= {});
        if (!m[devKey(i)]) {
            m[devKey(i)] = `${L('Appareil', 'Device')} ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Object.keys(m).length] || Object.keys(m).length + 1}`;
        }
    }
    const devLetter = (i) => devKey(i) ? (letters[i.demoId] || {})[devKey(i)] : '';

    const visitMeta = (i) => [
        devLetter(i) ? `<b style="color:var(--gold);font-weight:600">${esc(devLetter(i))}</b>` : '',
        esc(i.deviceLabel || devName(i.device)),
        i.geo ? esc(i.geo) : '',
        esc(via(i)),
        i.ref ? `${L('venu de', 'from')} ${esc(i.ref)}` : ''
    ].filter(Boolean).join(' · ');

    let html = '';
    if (singleDemo) {
        const g = new Map();
        for (const i of items) {
            if (i.type !== 'visit' || !devKey(i)) continue;
            const x = g.get(devKey(i)) || { name: devLetter(i), label: i.deviceLabel || devName(i.device), device: i.device, geo: i.geo, n: 0, secs: 0, best: 0, last: i.at };
            x.n++;
            x.secs += (i.seconds || 0) + (i.watched || 0);
            x.best = Math.max(x.best, i.pct || 0);
            if (!x.geo && i.geo) x.geo = i.geo;
            if (i.at > x.last) x.last = i.at;
            g.set(devKey(i), x);
        }
        if (g.size) {
            const rows = [...g.values()].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<div style="display:flex;gap:10px;align-items:center;padding:7px 10px;border:1px solid var(--border,#2d3139);border-radius:8px;margin-bottom:6px;font-size:.82rem;">
                <span class="material-icons" style="color:var(--gold);font-size:20px;">${DEV_ICON[x.device] || 'devices'}</span>
                <div style="flex:1;min-width:0;"><b>${esc(x.name)}</b> · ${esc(x.label)}${x.geo ? ` · ${esc(x.geo)}` : ''}
                <div class="text-muted" style="font-size:.74rem;">${x.n} ${L('visite(s)', 'visit(s)')}${x.secs ? ` · ${mmss(x.secs)} ${L('au total', 'in total')}` : ''}${x.best ? ` · ${L('vidéo vue à', 'video watched to')} ${x.best} %` : ''} · ${L('dernière', 'last')} ${esc(day(x.last))} ${esc(time(x.last))}</div></div></div>`).join('');
            html += `<div style="font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text-muted);margin:2px 0 6px;">${L('Appareils du prospect', 'Prospect devices')}</div>${rows}`;
            if (g.size > 1) {
                html += `<div style="font-size:.76rem;color:var(--gold);margin-bottom:6px;">${L('Plusieurs appareils : la démo a peut-être été montrée ou transférée à quelqu’un d’autre.', 'Several devices: the demo may have been shown or forwarded to someone else.')}</div>`;
            }
        }
    }

    let curDay = '';
    for (const i of items) {
        const dd = day(i.at);
        if (dd !== curDay) {
            curDay = dd;
            html += `<div style="font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--gold);margin:14px 0 2px;">${esc(dd)}</div>`;
        }
        const who = singleDemo ? '' : `<b>${esc(i.demo?.name || i.business_name || '')}</b> · `;
        let icon, color, text, extra = '';
        if (i.type === 'send') {
            icon = i.channel === 'sms' ? 'sms' : 'mail';
            color = i.ok ? 'var(--gold)' : '#fca5a5';
            text = `${who}${i.ok ? (i.what === 'site' ? L('Lien de la démo envoyé par', 'Demo link sent by') : L('Vidéo envoyée par', 'Video sent by')) : L('Échec de l’envoi par', 'Failed to send by')} ${i.channel === 'sms' ? 'SMS' : L('courriel', 'email')} ${L('à', 'to')} ${esc(i.to || '')}`;
            extra = i.ok ? (i.by ? esc(i.by) : '') : esc(i.error || '');
        } else if (i.kind === 'site') {
            icon = 'language';
            color = '#93c5fd';
            text = `${who}${L('A visité le site démo', 'Visited the demo site')}${i.seconds ? ` · ${mmss(i.seconds)}` : ''}${i.depth ? ` · ${L('défilé', 'scrolled')} ${i.depth} %` : ''}`;
            extra = visitMeta(i);
        } else {
            icon = i.ended ? 'task_alt' : i.played ? 'play_circle' : 'visibility';
            color = i.ended || i.pct >= 75 ? '#3ecf8e' : '#cbd5e1';
            text = `${who}${!i.played ? L('A ouvert la vidéo sans la lancer', 'Opened the video without playing it') : i.ended ? L('A regardé la vidéo jusqu’au bout', 'Watched the video to the end') : `${L('A regardé', 'Watched')} ${mmss(i.watched)}${i.duration ? ` ${L('sur', 'of')} ${mmss(i.duration)} · ${L('jusqu’à', 'up to')} ${i.pct} %` : ''}`}`;
            extra = visitMeta(i);
        }
        const cta = i.cta ? `<span style="display:inline-flex;align-items:center;gap:3px;font-size:.7rem;font-weight:700;padding:1px 7px;border-radius:999px;margin-left:6px;color:#f0c468;border:1px solid rgba(223,165,58,.45);background:rgba(223,165,58,.12);"><span class="material-icons" style="font-size:12px;">touch_app</span>${L('Clic « Réserver »', '“Book” clicked')}</span>` : '';
        const clickAttr = clickableLead && i.leadId ? `data-vh-open="${esc(i.leadId)}" style="display:flex;gap:10px;align-items:flex-start;padding:9px 6px;border-bottom:1px solid var(--border,#2d3139);cursor:pointer;border-radius:6px;"` : `style="display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-bottom:1px solid var(--border,#2d3139);"`;
        html += `<div ${clickAttr}>
            <span class="material-icons" style="color:${color};font-size:19px;margin-top:1px;flex-shrink:0;">${icon}</span>
            <div style="flex:1;min-width:0;">
                <div style="font-size:.86rem;line-height:1.45;color:#F8FAFC;">${text}${cta}</div>
                ${extra ? `<div class="text-muted" style="font-size:.74rem;margin-top:2px;display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${i.device ? `<span class="material-icons" style="font-size:13px;">${DEV_ICON[i.device] || 'devices'}</span>` : ''}${extra}</div>` : ''}
            </div>
            <span class="text-muted" style="font-size:.75rem;white-space:nowrap;">${time(i.at)}</span>
        </div>`;
    }
    return html;
}
