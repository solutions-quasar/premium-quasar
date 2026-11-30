// Réglages IA → Lead Hunter: read-only tracking of the Auto-Pilot cycles (past, running, upcoming).
// Data: GET /api/hunter/cycles (hunter_cycles documents + forecast from the settings).
import { auth } from '../firebase-config.js';

const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1')
    ? 'http://localhost:5000'
    : '';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COUNTRY = { CA: 'Canada', US: 'USA' };

let state = { limit: 20, timer: null, containerId: null, data: null };

function fmtTime(iso, withDate = true) {
    if (!iso) return '—';
    const d = new Date(iso);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    const time = d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
    if (!withDate || sameDay) return sameDay && withDate ? `Aujourd'hui ${time}` : time;
    return `${d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })} ${time}`;
}

function fmtDuration(ms) {
    if (!ms && ms !== 0) return '—';
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

function fmtRelative(iso) {
    const diff = Date.parse(iso) - Date.now();
    const min = Math.round(Math.abs(diff) / 60000);
    const txt = min < 1 ? "moins d'1 min" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
    return diff >= 0 ? `dans ${txt}` : `il y a ${txt}`;
}

function targetLabel({ industry, cities, city, regions, region, regionName, countries, country } = {}) {
    const cityList = cities?.length ? cities : (city ? [city] : []);
    const regionList = regions?.length ? regions : (region ? [region] : []);
    const countryList = countries?.length ? countries : (country ? [country] : []);
    const parts = [];
    if (industry) parts.push(`<span style="color:#F8FAFC; font-weight:600;">${esc(industry)}</span>`);
    if (cityList.length) parts.push(esc(cityList.length > 2 ? `${cityList.slice(0, 2).join(', ')} +${cityList.length - 2}` : cityList.join(', ')));
    if (regionName) parts.push(esc(regionName));
    else if (regionList.length) parts.push(esc(regionList.map(r => r === 'CA_US' ? 'CA' : r).join(', ')));
    if (countryList.length) parts.push(esc(countryList.map(c => COUNTRY[c] || c).join(' / ')));
    return parts.join(' <span style="color:#475569;">·</span> ') || '<span style="color:#64748B;">—</span>';
}

const badge = (text, color, bg) => `<span style="display:inline-flex; align-items:center; gap:4px; font-size:0.68rem; font-weight:700; letter-spacing:0.3px; text-transform:uppercase; padding:2px 8px; border-radius:999px; color:${color}; background:${bg}; border:1px solid ${color}33; white-space:nowrap;">${text}</span>`;

function statusBadge(c) {
    if (c.status === 'running') return badge('En cours', '#38BDF8', 'rgba(56,189,248,0.1)');
    if (c.status === 'error') return badge(c.added ? 'Erreur (partiel)' : 'Erreur', '#F87171', 'rgba(248,113,113,0.1)');
    return badge('Réussi', '#10B981', 'rgba(16,185,129,0.1)');
}

const sectionTitle = (text, extra = '') => `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin:18px 0 8px;">
        <div style="font-size:0.72rem; text-transform:uppercase; font-weight:700; letter-spacing:0.6px; color:#94A3B8;">${text}</div>
        ${extra}
    </div>`;

function renderCurrent(c) {
    if (!c) {
        return `<div style="font-size:0.8rem; color:#64748B; padding:10px 14px; background:rgba(255,255,255,0.02); border:1px dashed rgba(255,255,255,0.07); border-radius:8px;">Aucun cycle en cours.</div>`;
    }
    const searches = c.searches || [];
    const last = searches[searches.length - 1];
    return `
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:14px; padding:12px 14px; background:rgba(56,189,248,0.06); border:1px solid rgba(56,189,248,0.25); border-radius:10px;">
            <span class="hunter-cycle-pulse" style="width:10px; height:10px; border-radius:50%; background:#38BDF8; box-shadow:0 0 0 0 rgba(56,189,248,0.6); animation:hunterCyclePulse 1.6s infinite;"></span>
            <div style="flex:1; min-width:220px;">
                <div style="font-size:0.86rem; font-weight:700; color:#F8FAFC;">
                    ${c.trigger === 'manual' ? 'Cycle manuel' : 'Cycle automatique'} démarré à ${esc(fmtTime(c.startedAt, false))}
                    <span style="font-weight:500; color:#94A3B8;">• depuis ${esc(fmtDuration(Date.now() - Date.parse(c.startedAt)))}</span>
                </div>
                <div style="font-size:0.76rem; color:#94A3B8; margin-top:3px;">
                    ${c.phase === 'audit' ? 'Audits IA des leads trouvés' : 'Recherches Google Places'} •
                    ${searches.length} recherche(s) • ${Number(c.added) || 0} / ${Number(c.quota) || '—'} leads ajoutés
                    ${last ? ` • dernière cible : ${targetLabel(last)}` : ''}
                </div>
            </div>
        </div>`;
}

function renderUpcoming(up) {
    if (!up || !up.active) {
        return `<div style="font-size:0.8rem; color:#F59E0B; padding:10px 14px; background:rgba(245,158,11,0.06); border:1px solid rgba(245,158,11,0.2); border-radius:8px;">Recherche en pause : aucun cycle automatique prévu. Activez « Recherche Activée » puis enregistrez.</div>`;
    }
    const rows = up.cycles.map((c, i) => `
        <div style="display:grid; grid-template-columns:150px 110px 1fr auto; gap:12px; align-items:center; padding:9px 14px; ${i ? 'border-top:1px solid rgba(255,255,255,0.04);' : ''}">
            <div>
                <div style="font-size:0.84rem; font-weight:700; color:${i === 0 ? 'var(--gold)' : '#E2E8F0'};">${esc(fmtTime(c.at))}</div>
                <div style="font-size:0.7rem; color:#64748B;">${esc(fmtRelative(c.at))}</div>
            </div>
            <div style="font-size:0.78rem; color:#CBD5E1;">≤ ${Number(c.quota)} leads</div>
            <div style="font-size:0.78rem; color:#94A3B8; min-width:0;">${targetLabel(c)}</div>
            <div style="display:flex; gap:6px; justify-content:flex-end;">
                ${c.waitsForNewDay ? badge('Après plafond du jour', '#F59E0B', 'rgba(245,158,11,0.08)') : ''}
                ${c.estimated ? badge('Estimé', '#94A3B8', 'rgba(148,163,184,0.08)') : badge('Prochain', '#DFA53A', 'rgba(223,165,58,0.1)')}
            </div>
        </div>`).join('');

    const freq = up.frequencyMinutes;
    const freqTxt = freq < 60 ? `${freq} min` : `${freq / 60} h`;
    const note = up.effectiveIntervalMinutes && up.effectiveIntervalMinutes > freq
        ? `Fréquence réglée : ${freqTxt}. Intervalle réel ≈ ${up.effectiveIntervalMinutes} min : le worker passe toutes les ${up.tickMinutes} min et lance un cycle quand « fréquence − 1 min » s'est écoulée depuis la fin de la dernière recherche.`
        : `Fréquence réglée : ${freqTxt} (le worker vérifie toutes les ${up.tickMinutes} min).`;

    return `
        <div style="background:#0D1015; border:1px solid rgba(255,255,255,0.06); border-radius:10px; overflow:hidden;">${rows}</div>
        <div style="font-size:0.72rem; color:#64748B; margin-top:8px; line-height:1.5;">
            ${esc(note)} Au-delà du prochain, l'heure et la cible sont estimées (quota rempli à chaque cycle, ~${up.avgSearchesPerCycle} recherche(s) par cycle dans la rotation).
        </div>`;
}

function renderPast(list) {
    if (!list.length) {
        return `<div style="font-size:0.8rem; color:#64748B; padding:10px 14px; background:rgba(255,255,255,0.02); border:1px dashed rgba(255,255,255,0.07); border-radius:8px;">Aucun cycle enregistré pour l'instant. L'historique commence avec le prochain cycle.</div>`;
    }
    const th = (t, align = 'left') => `<th style="text-align:${align}; font-size:0.68rem; text-transform:uppercase; letter-spacing:0.4px; font-weight:700; color:#64748B; padding:8px 10px; border-bottom:1px solid rgba(255,255,255,0.06); white-space:nowrap;">${t}</th>`;
    const num = (v) => `<td style="text-align:right; padding:8px 10px; font-variant-numeric:tabular-nums; color:#CBD5E1;">${Number(v) || 0}</td>`;
    const rows = list.map(c => {
        const searchesTitle = (c.searches || []).map(s => `${s.query || ''} : ${s.found || 0} trouvés, ${s.qualified || 0} qualifiés, ${s.added || 0} ajoutés${s.error ? ` (erreur : ${s.error})` : ''}`).join('\n');
        return `
        <tr style="border-bottom:1px solid rgba(255,255,255,0.04);" title="${esc(searchesTitle)}">
            <td style="padding:8px 10px; white-space:nowrap; color:#E2E8F0;">${esc(fmtTime(c.startedAt))}</td>
            <td style="padding:8px 10px; white-space:nowrap; color:#94A3B8;">${c.trigger === 'manual' ? 'Manuel' : 'Auto'}</td>
            <td style="padding:8px 10px; white-space:nowrap; color:#94A3B8;">${esc(fmtDuration(c.durationMs))}</td>
            <td style="padding:8px 10px;">${statusBadge(c)}</td>
            ${num(c.found)}${num(c.qualified)}
            <td style="text-align:right; padding:8px 10px; font-variant-numeric:tabular-nums; font-weight:700; color:${c.added ? 'var(--gold)' : '#64748B'};">${Number(c.added) || 0}</td>
            <td style="padding:8px 10px; color:#94A3B8; min-width:220px;">
                ${targetLabel({ industry: (c.industries || []).join(', '), cities: c.cities, regions: c.regions, countries: c.countries })}
                ${c.error ? `<div style="color:#F87171; font-size:0.72rem; margin-top:3px;">${esc(c.error)}</div>` : ''}
                ${!c.error && c.stopReason ? `<div style="color:#F59E0B; font-size:0.72rem; margin-top:3px;">${esc(c.stopReason)}</div>` : ''}
            </td>
        </tr>`;
    }).join('');
    return `
        <div style="background:#0D1015; border:1px solid rgba(255,255,255,0.06); border-radius:10px; overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
                <thead><tr>${th('Date et heure')}${th('Type')}${th('Durée')}${th('Statut')}${th('Trouvés', 'right')}${th('Qualifiés', 'right')}${th('Ajoutés', 'right')}${th('Cible (profession · ville · région · pays)')}</tr></thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
        <div style="font-size:0.72rem; color:#64748B; margin-top:8px;">Trouvés : établissements lus sur Google Places • Qualifiés : passent les filtres (avis, site web) • Ajoutés : nouveaux leads (hors doublons). Survolez une ligne pour le détail des recherches.</div>`;
}

function render() {
    const box = document.getElementById(state.containerId);
    if (!box) return stop();
    const d = state.data;
    const up = d?.upcoming;
    const today = up?.active && up.dailyTarget ? `${up.huntedToday} / ${up.dailyTarget} leads aujourd'hui` : (up?.active ? `${up.huntedToday} leads aujourd'hui` : '');

    box.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; align-items:center; gap:10px;">
                <span class="material-icons" style="color:var(--gold); font-size:20px;">history</span>
                <div>
                    <div style="font-size:0.88rem; font-weight:700; color:#F8FAFC;">Suivi des cycles</div>
                    <div style="font-size:0.75rem; color:#64748B;">Historique, cycle en cours et prochains cycles prévus (lecture seule)</div>
                </div>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
                ${today ? `<span class="lead-pill-subtle" style="font-size:0.74rem;">${esc(today)}</span>` : ''}
                <button type="button" class="lead-action-btn" onclick="window.refreshHunterCycles()" style="padding:6px 12px; font-size:0.78rem; display:inline-flex; align-items:center; gap:6px;">
                    <span class="material-icons" style="font-size:15px;">refresh</span> Actualiser
                </button>
            </div>
        </div>
        ${d?.error ? `<div style="color:#F87171; font-size:0.8rem; margin-top:12px;">Impossible de charger les cycles : ${esc(d.error)}</div>` : !d ? `<div style="color:#64748B; font-size:0.8rem; margin-top:12px;">Chargement…</div>` : `
            ${sectionTitle('En cours')}
            ${renderCurrent(d.current)}
            ${sectionTitle('Prochains cycles')}
            ${renderUpcoming(up)}
            ${sectionTitle(`Cycles passés (${(d.past || []).length} derniers)`, `
                <select onchange="window.setHunterCyclesLimit(this.value)" style="background:#090B0F; border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:4px 8px; font-size:0.74rem; color:#CBD5E1;">
                    ${[20, 50].map(n => `<option value="${n}" ${state.limit === n ? 'selected' : ''}>${n} derniers</option>`).join('')}
                </select>`)}
            ${renderPast(d.past || [])}
        `}`;
}

async function load() {
    try {
        const token = await auth.currentUser?.getIdToken() || localStorage.getItem('authToken');
        const resp = await fetch(`${API_BASE}/api/hunter/cycles?limit=${state.limit}`, { headers: { Authorization: `Bearer ${token}` } });
        const data = await resp.json();
        if (!resp.ok || data.success === false) throw new Error(data.error || `Erreur ${resp.status}`);
        state.data = data;
    } catch (e) {
        state.data = { error: e.message };
    }
    render();
    schedule();
}

function stop() {
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
}

// Refresh: every 10 s while a cycle runs, else every 60 s; stops when the tab is left
function schedule() {
    stop();
    if (!document.getElementById(state.containerId)) return;
    state.timer = setTimeout(() => {
        if (document.hidden) return schedule();
        load();
    }, state.data?.current ? 10000 : 60000);
}

export function mountHunterCyclesView(containerId) {
    state.containerId = containerId;
    state.data = null;
    render();
    load();
}

window.refreshHunterCycles = () => load();
window.setHunterCyclesLimit = (n) => { state.limit = parseInt(n, 10) === 50 ? 50 : 20; load(); };

if (!document.getElementById('hunter-cycles-style')) {
    const st = document.createElement('style');
    st.id = 'hunter-cycles-style';
    st.textContent = '@keyframes hunterCyclePulse{0%{box-shadow:0 0 0 0 rgba(56,189,248,.6)}70%{box-shadow:0 0 0 8px rgba(56,189,248,0)}100%{box-shadow:0 0 0 0 rgba(56,189,248,0)}}';
    document.head.appendChild(st);
}
