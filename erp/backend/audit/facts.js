/** Turns collected data into facts with proof, and scores computed by code from measured facts only. */
const { factList, urlKind } = require('./util');

function buildFacts({ kind, place, listings = [], placeError, site, speed, serp, indexed, web }) {
    const { list, add } = factList();
    const ok = site?.state === 'ok';
    if (kind === 'site') {
        for (const s of ['mobile', 'desktop']) {
            const p = speed?.[s], o = { source: 'Google PageSpeed Insights', evidence: p?.error ? `Mesure impossible : ${p.error}` : p?.testedUrl }, where = s === 'mobile' ? 'mobile' : 'ordinateur';
            for (const [c, l] of [['performance', 'Performance'], ['accessibility', 'Accessibilité'], ['best-practices', 'Bonnes pratiques'], ['seo', 'SEO technique']]) add(`speed.${s}.${c}`, 'technical', `${l} (${where}${c === 'performance' ? ', simulation' : ''})`, p?.scores?.[c], c === 'performance' ? { ...o, status: 'estimated', source: 'Google PageSpeed, simulation réseau lent : à ne pas citer', good: null } : { ...o, good: p?.scores?.[c] >= 90 });
            for (const [m, l] of [['fcp', 'FCP'], ['lcp', 'LCP'], ['tbt', 'TBT'], ['cls', 'CLS'], ['si', 'Speed Index']]) add(`speed.${s}.${m}`, 'technical', `${l} (${where}, simulation)`, p?.metrics?.[m]?.text, { ...o, status: 'estimated', source: 'Google PageSpeed, simulation réseau lent : à ne pas citer', good: null });
        }
        const fd = speed?.mobile?.field, fo = { source: 'Visiteurs réels (Chrome), 28 jours', evidence: fd ? (fd.scope === 'page' ? 'cette page, mobile' : 'tout le site, mobile') : 'Pas assez de visites pour que Google publie une mesure' };
        add('speed.real.lcp', 'technical', 'Affichage réel (75 % des visites)', fd?.lcpMs ? `${(fd.lcpMs / 1000).toFixed(1)} s` : null, { ...fo, good: fd?.lcpMs <= 2500 });
        add('speed.real.inp', 'technical', 'Réactivité réelle', fd?.inpMs ? `${fd.inpMs} ms` : null, { ...fo, good: fd?.inpMs <= 200 });
        add('speed.real.cls', 'technical', 'Stabilité réelle', fd?.cls ?? null, { ...fo, good: fd?.cls <= 0.1 });
        const n = site?.pagesRead || 0, s = site?.seo || {}, h = site?.home || {}, src = site?.finalUrl || '';
        add('site.state', 'technical', 'Lecture du site', site?.state, { source: 'Navigateur Quasar', evidence: site?.reason || src });
        // Anything read on the site is unavailable when the site was not read
        const A = (id, sec, l, v, o = {}) => add(id, sec, l, ok ? v : null, { source: 'Navigateur Quasar', evidence: src, ...o });
        A('site.https', 'technical', 'HTTPS', site?.https, { good: site?.https });
        A('seo.title', 'seo', 'Titre de l’accueil', h.title || '(vide)', { evidence: `${(h.title || '').length} caractères`, good: (h.title || '').length >= 15 });
        A('seo.description', 'seo', 'Meta description de l’accueil', h.description || '(vide)', { good: !!h.description });
        A('seo.h1', 'seo', 'H1 de l’accueil', (h.h1 || []).join(' | ') || '(aucun)', { good: (h.h1 || []).length === 1 });
        A('seo.pages', 'seo', 'Pages lues', n, { evidence: site?.partial ? 'Lecture partielle (25 pages max)' : 'Toutes les pages trouvées par les liens' });
        for (const [k, l] of [['noTitle', 'Pages sans titre'], ['noDescription', 'Pages sans meta description'], ['noH1', 'Pages sans H1'], ['thin', 'Pages de moins de 150 mots'], ['noindex', 'Pages en noindex']]) A(`seo.${k}`, 'seo', l, s[k], { evidence: `${s[k]} sur ${n} pages lues`, good: s[k] === 0 });
        A('seo.duplicates', 'seo', 'Titres en double', s.duplicateTitles?.length, { evidence: (s.duplicateTitles || []).slice(0, 3).map(d => `${d.title} ×${d.count}`).join(' ; '), good: !s.duplicateTitles?.length });
        A('seo.alt', 'seo', 'Images sans texte alternatif', s.imgsNoAlt, { evidence: `${s.imgsNoAlt} sur ${s.imgs}`, good: !s.imgsNoAlt });
        A('seo.sitemap', 'seo', 'Sitemap trouvé', s.sitemapKnown ? !!s.sitemap : null, { evidence: s.sitemap?.url || 'robots.txt, /sitemap.xml, /sitemap_index.xml', good: !!s.sitemap });
        A('seo.robots', 'seo', 'robots.txt', s.robots === null ? null : s.robotsBlocksAll ? 'bloque tout le site' : s.robots ? 'présent' : 'absent', { good: !s.robotsBlocksAll });
        A('seo.schema', 'seo', 'Données structurées', (s.schema || []).join(', ') || '(aucune)', { good: (s.schema || []).length > 0 });
        A('seo.broken', 'seo', 'Liens internes vers une page 404', site?.broken?.length, { evidence: (site?.broken || []).slice(0, 3).join(' ; '), good: !site?.broken?.length });
        add('seo.indexed', 'seo', 'Présent dans l’index Google', indexed || (serp?.keywords || []).some(k => k.position) || null, { source: 'Google via Serper', evidence: 'Une absence dans site: ne prouve rien : non confirmé', good: true });
        const m = site?.mobile && !site.mobile.error ? site.mobile : null;
        const M = (id, l, v, o = {}) => add(id, 'mobile', l, m ? v : null, { source: 'Chromium, écran 390×844', evidence: src, ...o });
        M('mobile.viewport', 'Adapté au mobile (viewport)', h.viewport, { good: h.viewport });
        M('mobile.overflow', 'Défilement horizontal', m?.overflow, { evidence: m ? `${m.scrollWidth} px pour un écran de ${m.width} px` : '', good: m && !m.overflow });
        M('mobile.smallTaps', 'Boutons trop petits (< 24 px)', m?.smallTaps, { evidence: m ? `${m.smallTaps} sur ${m.taps}` : '', good: m && m.smallTaps <= m.taps * 0.1 });
        M('mobile.tiny', 'Textes sous 12 px', m?.tinyTexts, { evidence: m ? `${m.tinyTexts} sur ${m.texts}` : '', good: m && m.tinyTexts <= m.texts * 0.05 });
        M('mobile.tel', 'Téléphone cliquable (accueil)', m?.tel, { good: m?.tel });
        M('mobile.cta', 'Bouton d’action au premier écran', m ? m.ctaFirstScreen.length > 0 : null, { evidence: (m?.ctaFirstScreen || []).map(c => c.label).filter(Boolean).join(' ; '), good: m ? m.ctaFirstScreen.length > 0 : null });
        M('mobile.popup', 'Fenêtre qui couvre le premier écran', m?.popup, { good: m && !m.popup });
        const b = site?.booking || {};
        A('conv.booking', 'conversion', 'Réservation', { online: 'en ligne', link: b.external ? 'lien de réservation vers un autre site' : 'bouton de réservation, système non confirmé', form: 'demande par formulaire', not_found: 'non trouvée dans les pages lues' }[b.state], { status: b.state === 'online' ? 'measured' : 'observed', evidence: [b.platform, b.text, b.page].filter(Boolean).join(' · ') || `${n} pages lues`, good: b.state === 'online' ? true : b.state === 'not_found' && !site?.partial ? false : null });
        A('conv.bookingClicks', 'conversion', 'Clics jusqu’à la réservation', b.state && b.state !== 'not_found' ? b.depth : null, { evidence: b.page });
        A('conv.form', 'conversion', 'Formulaire de contact', site?.contactForm ? `${site.contactForm.fields} champs, à ${site.contactForm.depth} clic(s)` : 'non trouvé dans les pages lues', { status: 'observed', evidence: site?.contactForm?.page || `${n} pages lues`, good: site?.contactForm ? true : null });
        A('conv.chat', 'conversion', 'Chat ou assistant', site?.chat || (m?.floating ? 'bouton flottant non identifié (à vérifier)' : 'non détecté'), { status: 'observed', good: site?.chat ? true : null });
        A('conv.proof', 'conversion', 'Témoignages ou avis sur le site', site?.testimonials ? 'oui' : 'non trouvés dans les pages lues', { status: 'observed', good: site?.testimonials ? true : null });
        A('track.tools', 'analytics', 'Outils de suivi détectés', (site?.tracking || []).join(', ') || 'aucun détecté', { status: 'observed', good: site?.tracking?.length ? true : null });
        A('content.copyright', 'content', 'Année affichée au bas du site', h.copyright, { status: 'observed' });
    }
    (serp?.keywords || []).forEach((k, i) => {
        const id = `kw.${i + 1}`;
        const seenAt = (k.reads || []).map(x => x ?? 'absent').join(', ');
        add(id, 'keywords', `« ${k.keyword} »`, (k.position && k.stable === false ? `variable : ${seenAt}` : k.position) ?? (kind !== 'site' ? 'sans site web' : k.complete ? `hors des ${k.depth} premiers résultats` : null), { source: `Google via Serper, ${k.location}`, evidence: k.error || [seenAt && `${k.reads.length} lectures : ${seenAt}`, k.url].filter(Boolean).join(' · '), good: k.position ? (k.stable === false ? null : k.position <= 3) : k.complete ? false : null });
        add(`${id}.maps`, 'local', `Google Maps « ${k.keyword} »`, k.maps.position ?? (!k.maps.error && k.maps.checked >= 15 ? `hors des ${k.maps.checked} premiers` : null), { source: `Google Maps via Serper, ${k.location}`, evidence: k.maps.error || `${k.maps.checked} fiches lues`, good: k.maps.position ? k.maps.position <= 3 : null });
    });
    if (!serp?.keywords?.length) add('kw.none', 'keywords', 'Positions Google', null, { evidence: serp?.error || 'Aucune recherche fiable trouvée pour ce métier' });
    (serp?.competitors || []).forEach((c, i) => add(`comp.${i + 1}`, 'competitors', `Concurrent ${i + 1}`, c.host, { source: 'Google via Serper', evidence: c.positions.map(p => `${p.keyword} : ${p.pos}`).join(' ; ') }));
    const G = (id, l, v, good = null) => add(id, 'local', l, place ? v : null, { source: 'Google Places', evidence: place?.mapsUrl || placeError || 'Fiche non retrouvée', good });
    if (listings.length > 1) add('gbp.duplicate', 'local', 'Fiches Google au même nom', listings.length, { status: 'observed', source: 'Google Places', evidence: listings.map(p => `${p.name}, ${p.address} (${p.reviews} avis)`).join(' ; ') });
    G('gbp.rating', 'Note Google', place?.rating, place?.rating ? place.rating >= 4.5 : null);
    G('gbp.reviews', 'Nombre d’avis', place?.reviews);
    G('gbp.website', 'Site relié à la fiche', place?.website ? (urlKind(place.website).kind === 'site' ? true : `non : ${urlKind(place.website).platform}`) : false, urlKind(place?.website).kind === 'site');
    G('gbp.hours', 'Heures d’ouverture', place?.hours, place?.hours);
    G('gbp.status', 'État de la fiche', place?.status);
    (web?.facts || []).forEach((f, i) => add(`web.${i + 1}`, 'context', 'Contexte', f.text, { status: 'web', source: f.url, evidence: f.quote }));
    if (web?.decisionMaker) add('web.dm', 'context', 'Décideur possible', `${web.decisionMaker.name} (${web.decisionMaker.role})`, { status: 'web', source: web.decisionMaker.url });
    (web?.profiles || []).forEach((p, i) => add(`web.profile.${i + 1}`, 'local', `Profil ${p.name}`, p.url, { status: 'web', source: p.url }));
    return list;
}

/** Averages of what was measured; a category with too little data has no score (null), never a zero. */
function scores(facts) {
    const v = (id) => facts.find(x => x.id === id && x.status !== 'unavailable') || null;
    const yes = (id, w = 1) => { const f = v(id); return f && typeof f.good === 'boolean' ? [f.good ? 100 : 0, w] : null; };
    const num = (id, w = 1) => { const f = v(id); return f && typeof f.value === 'number' ? [f.value, w] : null; };
    const share = (id) => { const f = v(id), t = v('seo.pages'); return f && t?.value ? [Math.max(0, 100 - 100 * f.value / t.value), 1] : null; };
    // A position that moves too much between reads is shown, never scored
    const pos = (id) => { const f = v(id); return f && !String(f.value).startsWith('variable') ? [typeof f.value === 'number' ? (f.value <= 3 ? 100 : f.value <= 10 ? 70 : f.value <= 20 ? 35 : 15) : 0, 1] : null; };
    const site = v('site.state')?.value === 'ok', rating = v('gbp.rating')?.value;
    const mix = (parts, min) => { const p = parts.filter(Boolean); return p.length < min ? null : Math.round(p.reduce((s, [x, w]) => s + x * w, 0) / p.reduce((s, [, w]) => s + w, 0)); };
    return { // conversion and design are qualitative: rated in the report, never mixed with measured scores
        // Speed = real visitors only; a slow-network simulation says nothing about what their customers live
        technical: v('speed.real.lcp') ? (() => { const s = parseFloat(v('speed.real.lcp').value); return Math.round(s <= 2.5 ? 100 : s <= 4 ? 100 - (s - 2.5) / 1.5 * 50 : Math.max(0, 50 - (s - 4) * 12.5)); })() : null,
        seo: site ? mix([num('speed.mobile.seo', 2), yes('seo.title'), yes('seo.description'), yes('seo.h1'), yes('seo.sitemap'), yes('seo.schema'), yes('seo.robots', 2), share('seo.noDescription'), share('seo.noH1')], 5) : null,
        keywords: v('site.state') ? mix([pos('kw.1'), pos('kw.2'), pos('kw.3')], 2) : null,
        local: [pos('kw.1.maps'), pos('kw.2.maps'), pos('kw.3.maps')].filter(Boolean).length < 2 ? null : mix([typeof rating === 'number' ? [Math.max(0, Math.min(100, (rating - 3) * 50)), 2] : null, yes('gbp.website'), yes('gbp.hours'), pos('kw.1.maps'), pos('kw.2.maps'), pos('kw.3.maps')], 3),
        mobile: site ? mix([yes('mobile.viewport', 2), yes('mobile.overflow', 2), yes('mobile.smallTaps'), yes('mobile.tiny'), yes('mobile.tel', 2), yes('mobile.cta', 2), yes('mobile.popup')], 4) : null
    };
}
module.exports = { buildFacts, scores };
