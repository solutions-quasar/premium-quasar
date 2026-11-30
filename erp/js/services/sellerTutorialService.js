/**
 * Solutions Quasar ERP — Interactive Walk-Through Tutorial for External Sellers
 * Auto-launches on first login for external sellers and can be replayed anytime via the "?" button.
 */

const TUTORIAL_STEPS = [
    {
        icon: 'rocket_launch',
        color: '#DFA53A',
        badge: 'Bienvenue',
        title: 'Votre Espace Vendeur Quasar',
        desc: 'Votre objectif est simple : contacter les entreprises qui ont déjà reçu une démo web personnalisée et leur fixer un <strong>appel de découverte</strong> avec l\'équipe Quasar.',
        bullets: [
            'Accessible sur <strong>smartphone et ordinateur</strong>, synchronisé <strong>en direct</strong>.',
            'Chaque fois qu\'un prospect vous est attribué, vous recevez un <strong>SMS</strong> avec le lien direct vers sa fiche.'
        ]
    },
    {
        icon: 'view_list',
        color: '#38BDF8',
        badge: 'Organisation',
        title: 'Vos onglets de suivi',
        desc: 'Retrouvez uniquement vos prospects attribués, classés par priorité d\'action :',
        bullets: [
            '<strong>À appeler</strong> : vos nouveaux prospects à contacter en priorité.',
            '<strong>À rappeler / Sans rép.</strong> : prospects en cours de relance.',
            '<strong>📅 Calendrier</strong> : tous vos appels de relance planifiés et RDV fixés.'
        ]
    },
    {
        icon: 'call',
        color: '#4ADE80',
        badge: 'L\'appel',
        title: 'Appelez avec le script intégré',
        desc: 'Sur chaque fiche prospect, le script s\'adapte automatiquement à la langue du client (FR ou EN) :',
        bullets: [
            'Accroche : <em>« Salut, je vous ai envoyé une démo web pour [Entreprise], l\'avez-vous reçue ? »</em>',
            'Cliquez sur <strong>Appeler depuis l\'ERP</strong> (ou le bouton vert <strong>Appeler</strong> en bas sur mobile) pour lancer l\'appel directement.'
        ]
    },
    {
        icon: 'textsms',
        color: '#A78BFA',
        badge: 'Contexte & SMS',
        title: 'Historique SMS & renvoi de démo',
        desc: 'Avant d\'appeler, consultez les échanges déjà eus avec le prospect pour adapter votre discours :',
        bullets: [
            '<strong>💬 SMS</strong> (bouton en bas sur mobile, widget flottant en bas à droite sur ordinateur) : lisez l\'historique et envoyez des SMS directement au prospect.',
            '<strong>🌐 Démo</strong> : ouvrez la démo du prospect ou <strong>renvoyez-lui le lien par SMS en 1 clic</strong> s\'il ne le retrouve pas.'
        ]
    },
    {
        icon: 'event_available',
        color: '#FB923C',
        badge: 'Conversion & Relance',
        title: 'Booker le RDV ou planifier une relance',
        desc: 'À la fin de chaque appel, enregistrez le résultat directement sur la fiche :',
        bullets: [
            '<strong>Prospect intéressé → 📅 Booker</strong> : choisissez un créneau libre dans l\'agenda Quasar et confirmez le RDV découverte en 10 secondes.',
            '<strong>Pas de réponse / À rappeler</strong> : écrivez une note rapide et cliquez sur <strong>+2 h</strong> ou <strong>Demain 10h</strong> → <em>Inscrire au calendrier</em>.'
        ]
    },
    {
        icon: 'phone_in_talk',
        color: '#22D3EE',
        badge: 'Astuce Pro',
        title: 'Recevez les rappels sur votre cellulaire',
        desc: 'Lorsqu\'un de vos prospects rappelle le numéro Quasar qui lui a envoyé son SMS (Canada ou USA), l\'appel est automatiquement redirigé vers votre GSM :',
        bullets: [
            'Pendant que votre téléphone sonne, vous recevez un <strong>SMS instantané avec le nom et la fiche du prospect</strong>.',
            'Au décrochage, une annonce vocale vous indique <em>« Appel prospect Quasar : [Nom] »</em> avant de vous mettre en relation (et si vous manquez l\'appel, un SMS d\'alerte vous est envoyé).'
        ]
    }
];

function storageKey(sellerId) {
    return `quasar_seller_tutorial_done_${sellerId || 'default'}`;
}

export function shouldAutoShowSellerTutorial(me) {
    if (!me || me.isStaff) return false;
    try {
        return !localStorage.getItem(storageKey(me.sellerId));
    } catch (_) {
        return false;
    }
}

function injectTutorialStyles() {
    if (document.getElementById('sp-tut-styles')) return;
    const s = document.createElement('style');
    s.id = 'sp-tut-styles';
    s.textContent = `
    .spt-bg { position:fixed; inset:0; z-index:2800; background:rgba(5,7,11,.84); backdrop-filter:blur(7px); display:flex; align-items:center; justify-content:center; padding:14px; }
    .spt-card { width:100%; max-width:480px; background:#13171F; border:1px solid rgba(255,255,255,.13); border-radius:20px; overflow:hidden; box-shadow:0 26px 60px rgba(0,0,0,.75); display:flex; flex-direction:column; color:#E2E8F0; }
    .spt-top { padding:22px 22px 16px; display:flex; flex-direction:column; align-items:center; text-align:center; gap:10px; background:linear-gradient(180deg, rgba(223,165,58,.08), transparent); }
    .spt-ico { width:56px; height:56px; border-radius:16px; display:flex; align-items:center; justify-content:center; border:1px solid; }
    .spt-ico .material-icons { font-size:30px; }
    .spt-badge { font-size:.7rem; font-weight:800; text-transform:uppercase; letter-spacing:.06em; padding:3px 10px; border-radius:999px; background:rgba(255,255,255,.06); color:#CBD5E1; }
    .spt-title { margin:0; font-size:1.18rem; font-weight:800; color:#F8FAFC; }
    .spt-desc { margin:0; font-size:.86rem; line-height:1.5; color:#CBD5E1; }
    .spt-body { padding:0 22px 18px; display:flex; flex-direction:column; gap:8px; }
    .spt-bul { display:flex; align-items:flex-start; gap:9px; padding:10px 12px; border-radius:11px; background:#0D1017; border:1px solid rgba(255,255,255,.06); font-size:.82rem; line-height:1.45; color:#CBD5E1; }
    .spt-bul::before { content:'✓'; color:var(--gold); font-weight:800; flex-shrink:0; margin-top:1px; }
    .spt-dots { display:flex; justify-content:center; gap:6px; padding:4px 0 12px; }
    .spt-dot { width:8px; height:8px; border-radius:999px; background:rgba(255,255,255,.16); transition:all .2s; cursor:pointer; }
    .spt-dot.on { width:22px; background:var(--gold); }
    .spt-foot { padding:13px 18px; background:#0F131A; border-top:1px solid rgba(255,255,255,.08); display:flex; justify-content:space-between; align-items:center; gap:8px; }
    .spt-btn { height:38px; padding:0 14px; border-radius:10px; border:1px solid rgba(255,255,255,.12); background:#171C26; color:#E2E8F0; font:700 .82rem inherit; cursor:pointer; }
    .spt-btn.gold { background:var(--gold); color:#0A0C10; border-color:var(--gold); }
    .spt-btn.ghost { background:transparent; border-color:transparent; color:#94A3B8; font-weight:600; }
    `;
    document.head.appendChild(s);
}

export function openSellerTutorialModal(me = null) {
    injectTutorialStyles();
    const old = document.getElementById('sp-tutorial-modal');
    if (old) old.remove();

    let step = 0;
    const bg = document.createElement('div');
    bg.id = 'sp-tutorial-modal';
    bg.className = 'spt-bg';
    bg.innerHTML = `<div class="spt-card" role="dialog" aria-modal="true" aria-label="Guide de démarrage Vendeur Quasar"></div>`;

    const card = bg.querySelector('.spt-card');

    const finish = () => {
        try { localStorage.setItem(storageKey(me?.sellerId), new Date().toISOString()); } catch (_) {}
        bg.remove();
    };

    const render = () => {
        const s = TUTORIAL_STEPS[step];
        const isFirst = step === 0;
        const isLast = step === TUTORIAL_STEPS.length - 1;
        card.innerHTML = `
            <div class="spt-top">
                <div class="spt-ico" style="color:${s.color};background:${s.color}1F;border-color:${s.color}55;">
                    <span class="material-icons">${s.icon}</span>
                </div>
                <span class="spt-badge">Étape ${step + 1} / ${TUTORIAL_STEPS.length} · ${s.badge}</span>
                <h2 class="spt-title">${s.title}</h2>
                <p class="spt-desc">${s.desc}</p>
            </div>
            <div class="spt-body">
                ${s.bullets.map(b => `<div class="spt-bul"><span>${b}</span></div>`).join('')}
            </div>
            <div class="spt-dots">
                ${TUTORIAL_STEPS.map((_, i) => `<span class="spt-dot ${i === step ? 'on' : ''}" data-dot="${i}"></span>`).join('')}
            </div>
            <div class="spt-foot">
                <button type="button" class="spt-btn ghost" id="spt-skip">${isLast ? '' : 'Passer'}</button>
                <div style="display:flex;gap:8px;">
                    ${!isFirst ? `<button type="button" class="spt-btn" id="spt-prev">← Précédent</button>` : ''}
                    <button type="button" class="spt-btn gold" id="spt-next">${isLast ? 'C\'est parti ! ✓' : 'Suivant →'}</button>
                </div>
            </div>
        `;

        card.querySelector('#spt-skip')?.addEventListener('click', finish);
        card.querySelector('#spt-prev')?.addEventListener('click', () => { if (step > 0) { step--; render(); } });
        card.querySelector('#spt-next')?.addEventListener('click', () => {
            if (isLast) finish();
            else { step++; render(); }
        });
        card.querySelectorAll('[data-dot]').forEach(d => {
            d.onclick = () => { step = Number(d.dataset.dot); render(); };
        });
    };

    bg.addEventListener('click', (e) => { if (e.target === bg) finish(); });
    render();
    document.body.appendChild(bg);
}
