/**
 * Documentation intégrée du module Campagnes clients (accessible via le bouton "?").
 * Fenêtre modale app-native avec navigation par sections pour comprendre tout le cycle de vie du module.
 */

const DOC_SECTIONS = [
    {
        id: 'overview',
        title: 'Vue d\'ensemble',
        subtitle: 'Comprendre le cycle de vie complet d\'une campagne',
        html: `
            <p class="cdoc-lead">Le module <strong>Campagnes clients</strong> permet de vendre la prospection comme un service clé en main : Quasar trouve des entreprises ciblées, les qualifie, envoie des courriels depuis la boîte du client, traite les réponses avec l'Agent IA et réserve les appels découverte directement dans le calendrier du client.</p>
            <div class="cdoc-callout info">
                <strong>Isolation totale des données</strong>
                Les campagnes clients sont stockées dans une collection dédiée (<code>campaigns/*</code>), totalement séparée des leads internes Quasar, des séquences SMS et des audits.
            </div>
            <h4>Le cycle de vie en 6 étapes</h4>
            <ol class="cdoc-steps">
                <li><strong>Configuration & Connexions</strong> — Associez le projet client (Google Agenda) et connectez sa boîte d'envoi (Gmail ou SMTP/IMAP), son identité et son adresse postale.</li>
                <li><strong>Ciblage & Recherche</strong> — Définissez les villes, secteurs, avis Google et critères de qualification. Lancez la recherche manuellement ou activez la recherche automatique.</li>
                <li><strong>Qualification automatique</strong> — Quasar analyse le site web de chaque entreprise trouvée, extrait son courriel et lui attribue un score (0 à 100) selon vos signaux positifs et négatifs.</li>
                <li><strong>Approbation</strong> — En <em>Mode manuel</em>, vous validez les prospects qualifiés avant tout envoi. En <em>Mode automatique</em>, ils passent directement en file d'envoi.</li>
                <li><strong>Séquence & Relances</strong> — Les courriels personnalisés (avec accroche IA optionnelle) partent au compte-gouttes dans la fenêtre horaire choisie, avec relances automatiques dans le même fil.</li>
                <li><strong>Réponses, Agent IA & RDV</strong> — Dès qu'un prospect répond, la séquence s'arrête. L'Agent IA prépare une réponse (ou répond seul) et propose les créneaux libres du client pour réserver l'appel.</li>
            </ol>
            <div class="cdoc-callout">
                <strong>Moteur automatique (toutes les 2 minutes)</strong>
                Lorsqu'une campagne est <strong>Active</strong>, le serveur exécute automatiquement : lecture des réponses → envoi des courriels prévus (dans la fenêtre horaire) → qualification des nouveaux leads → recherche automatique si le réservoir est bas.
            </div>`
    },
    {
        id: 'prereqs',
        title: 'Avant d\'activer',
        subtitle: 'Tous les prérequis vérifiés dans l\'encadré jaune',
        html: `
            <p class="cdoc-lead">Une campagne reste en <strong>Brouillon</strong> tant que les éléments obligatoires (techniques et légaux) ne sont pas configurés. Chaque ligne de l'encadré jaune vous emmène directement au réglage correspondant.</p>
            <div class="cdoc-grid">
                <div class="cdoc-box">
                    <h5>1. Boîte courriel d'envoi</h5>
                    <p>Deux options dans <strong>Réglages → Boîte courriel d'envoi</strong> :</p>
                    <ul>
                        <li><strong>Gmail / Google Workspace</strong> : sélectionnez une boîte déjà connectée dans <em>Messagerie client</em> pour le projet sélectionné.</li>
                        <li><strong>SMTP / IMAP (ex. Namecheap, cPanel, autre)</strong> : saisissez l'adresse et le mot de passe (stocké chiffré) puis cliquez sur <em>Tester et connecter la boîte</em>. Les envois sont copiés dans « Éléments envoyés » et les réponses sont lues via IMAP.</li>
                    </ul>
                </div>
                <div class="cdoc-box">
                    <h5>2. Conformité légale (CAN-SPAM / LCAP)</h5>
                    <p>Pour rester conforme aux lois anti-pourriel au Canada et aux États-Unis :</p>
                    <ul>
                        <li>Le <strong>Nom de l'expéditeur</strong> et l'<strong>Adresse postale</strong> sont obligatoires.</li>
                        <li>Un <strong>lien de désinscription sécurisé</strong> est ajouté automatiquement en bas de chaque courriel. Tout prospect désinscrit ou en rebond est placé dans la liste de suppression permanente.</li>
                    </ul>
                </div>
                <div class="cdoc-box">
                    <h5>3. Réservation des appels</h5>
                    <ul>
                        <li><strong>Page Quasar → Google Agenda</strong> : liez un <em>Projet client</em> dont le Google Agenda est connecté (portail → Agenda) et vérifiez le <em>slug</em> (<code>/book/…</code>).</li>
                        <li><strong>Lien externe</strong> : collez simplement une URL <code>https://</code> (ex. Calendly) si vous n'utilisez pas la page Quasar.</li>
                    </ul>
                </div>
                <div class="cdoc-box">
                    <h5>4. Ciblage & Séquence</h5>
                    <ul>
                        <li>Au moins une <strong>ville</strong> et un <strong>secteur</strong> dans l'onglet <em>Ciblage</em>.</li>
                        <li>Au moins un <strong>courriel avec objet</strong> dans l'onglet <em>Séquence</em>.</li>
                    </ul>
                </div>
            </div>`
    },
    {
        id: 'targeting',
        title: 'Ciblage & Qualification',
        subtitle: 'Comment Quasar trouve et note les prospects',
        html: `
            <p class="cdoc-lead">L'onglet <strong>Ciblage</strong> contrôle à la fois la découverte d'entreprises (Google Places) et le filtrage intelligent de leurs sites web.</p>
            <h4>Rotation Ville × Secteur</h4>
            <p>Indiquez une entrée par ligne (ex. <code>Pittsburgh, PA</code> pour les États-Unis ou <code>Montréal, QC</code> pour le Canada). À chaque passage, Quasar avance automatiquement à la combinaison suivante <em>ville × secteur</em> afin de ne jamais refaire la même recherche en boucle.</p>
            <h4>Filtres & Scoring (0 à 100)</h4>
            <ul>
                <li><strong>Avis Google min. / max.</strong> : permet d'écarter les très petites structures (trop peu d'avis) et les grandes chaînes nationales (trop d'avis).</li>
                <li><strong>Signaux positifs</strong> : mots-clés détectés sur le site web qui augmentent le score (ex. <code>careers</code>, <code>we're hiring</code>).</li>
                <li><strong>Signaux négatifs</strong> : mots-clés qui pénalisent ou disqualifient l'entreprise (ex. <code>hr department</code> si le client vend des services RH).</li>
                <li><strong>Score minimum</strong> : les entreprises sous ce seuil passent en statut <em>Écarté</em>. Si aucun courriel n'est trouvé et que le courriel est obligatoire, elles passent en <em>Sans courriel</em> (vous pouvez leur en ajouter un manuellement dans <em>Prospects</em>).</li>
            </ul>
            <h4>Recherche automatique vs manuelle</h4>
            <p>Depuis <strong>Aperçu</strong>, les boutons <em>Chercher maintenant</em> et <em>Qualifier</em> déclenchent un passage immédiat. En activant la <strong>Recherche automatique</strong> (dans <em>Ciblage</em>), Quasar relance une recherche toutes les <code>X heures</code> uniquement si le nombre de prospects en attente descend sous votre seuil cible (<code>poolTarget</code>).</p>`
    },
    {
        id: 'outreach',
        title: 'Prospects & Séquence',
        subtitle: 'Modes d\'envoi, rythme, variables et relances',
        html: `
            <p class="cdoc-lead">Contrôlez précisément qui est contacté, à quel rythme et avec quel message.</p>
            <h4>Mode manuel vs Mode automatique</h4>
            <div class="cdoc-grid">
                <div class="cdoc-box">
                    <h5>Mode manuel (recommandé au démarrage)</h5>
                    <p>Les prospects qualifiés attendent dans <strong>Prospects → Qualifié</strong>. Vous pouvez prévisualiser leurs courriels, les approuver un par un (ou en lot via <em>Approuver tous les qualifiés</em>) ou les ignorer. Rien ne part sans votre feu vert.</p>
                </div>
                <div class="cdoc-box">
                    <h5>Mode automatique</h5>
                    <p>Dès qu'un prospect atteint le score minimum avec un courriel valide, il est automatiquement approuvé et entre dans la file d'envoi selon votre plafond journalier.</p>
                </div>
            </div>
            <h4>Séquence & Variables dynamiques</h4>
            <p>Vous pouvez créer jusqu'à <strong>6 étapes</strong> (1 premier contact + jusqu'à 5 relances espacées en jours). Laissez l'<strong>Objet vide</strong> sur une relance pour qu'elle parte dans le même fil de discussion (<code>Re:</code>).</p>
            <div class="cdoc-vars-list">
                <code>{{greeting}}</code> <code>{{first_name}}</code> <code>{{company}}</code> <code>{{city}}</code> <code>{{industry}}</code>
                <code>{{icebreaker}}</code> <code>{{booking_link}}</code> <code>{{sender_name}}</code> <code>{{sender_title}}</code> <code>{{sender_company}}</code>
            </div>
            <p class="cdoc-note"><strong>Phrase d'accroche IA (<code>{{icebreaker}}</code>) :</strong> lorsqu'elle est cochée, l'IA rédige une première phrase personnalisée à partir du contenu réel du site web du prospect.</p>
            <h4>Bonnes pratiques de délivrabilité</h4>
            <ul>
                <li>Pour une boîte neuve, commencez avec un <strong>plafond quotidien de 10 à 20 courriels/jour</strong> avant d'augmenter progressivement.</li>
                <li>Utilisez <strong>Courriel test</strong> (dans <em>Aperçu</em>) pour vérifier le rendu exact et la délivrabilité avant d'activer.</li>
                <li><strong>Envoyer 1 maintenant</strong> permet d'expédier immédiatement un seul prospect approuvé sans attendre la fenêtre horaire.</li>
            </ul>`
    },
    {
        id: 'agent',
        title: 'Agent IA',
        subtitle: 'Qualification des réponses et prise de RDV autonome',
        html: `
            <p class="cdoc-lead">L'onglet <strong>Agent IA</strong> gère automatiquement les prospects qui répondent à vos courriels de prospection.</p>
            <h4>Comment il fonctionne</h4>
            <ol class="cdoc-steps">
                <li>Toutes les 2 minutes, Quasar vérifie la boîte de réception du client (Gmail ou IMAP).</li>
                <li>Lorsqu'un prospect répond, sa séquence est immédiatement mise en pause (statut <em>A répondu</em>).</li>
                <li>L'Agent IA analyse son intention : <strong>Veut un RDV</strong>, <strong>Question</strong>, <strong>Plus tard</strong>, <strong>Pas intéressé</strong> ou <strong>À traiter par un humain</strong>.</li>
                <li>Si le Google Agenda du client est connecté, l'agent consulte les vrais créneaux libres et peut proposer ou réserver un créneau précis.</li>
            </ol>
            <h4>Brouillons vs Automatique</h4>
            <ul>
                <li><strong>Mode Brouillons</strong> : l'agent prépare la réponse dans <em>Brouillons à approuver</em>. Vous pouvez modifier le texte, cocher/décocher la réservation du créneau, puis cliquer sur <em>Envoyer</em>, <em>Refaire</em> ou <em>Ignorer</em>.</li>
                <li><strong>Mode Automatique</strong> : l'agent envoie seul les réponses simples et sûres, et place les cas sensibles ou ambigus en brouillon pour validation humaine.</li>
            </ul>
            <h4>Base de connaissances & Bac à sable</h4>
            <p>Remplissez le champ <strong>Documentation pour l'agent</strong> (services, fourchettes de prix, zone, FAQ, limites). L'agent ne s'appuie que sur ce texte — si une question sort du cadre, il propose d'en discuter pendant l'appel. Testez toujours son comportement en bas de page avec <strong>Voir ce qu'il répondrait</strong> (aucun courriel n'est envoyé).</p>`
    },
    {
        id: 'booking',
        title: 'RDV, Portail & Webhook',
        subtitle: 'Réservation, suivi client, intégration ERP et exports',
        html: `
            <p class="cdoc-lead">Tout ce qui se passe une fois qu'un prospect clique sur le lien de réservation ou répond.</p>
            <h4>Page de réservation (<code>/book/&lt;slug&gt;</code>)</h4>
            <ul>
                <li>Affiche les disponibilités hebdomadaires définies dans <strong>Réglages → Réservation</strong>, en retirant automatiquement les créneaux déjà occupés dans le Google Agenda du client.</li>
                <li>Respecte le préavis minimum, la durée, le tampon entre appels et le plafond de RDV par jour.</li>
                <li>À la confirmation : crée l'événement dans Google Agenda (avec lien <strong>Google Meet</strong> si sélectionné), notifie le client et l'équipe Quasar, et apparaît dans l'onglet <strong>RDV</strong>.</li>
            </ul>
            <h4>Assistant IA de configuration</h4>
            <p>Le bouton <strong>Assistant</strong> (en haut à droite) ouvre un copilote conversationnel capable de configurer la campagne avec vous : ajuster le ciblage, rédiger ou réécrire les courriels de séquence et affiner le prompt de l'Agent IA.</p>
            <h4>Pont Webhook vers l'ERP du client (optionnel)</h4>
            <p>Dans <strong>Réglages → Pont vers l'ERP du client</strong>, activez un webhook <code>https://</code> pour transmettre en temps réel les réponses et les RDV réservés au CRM/ERP externe du client. Chaque requête est signée en <code>HMAC-SHA256</code> via l'en-tête <code>X-Quasar-Signature</code> (secret consultable et régénérable sur place).</p>
            <h4>Activité & Export CSV</h4>
            <p>L'onglet <strong>Activité</strong> trace chronologiquement chaque recherche, envoi, clic sur le lien de réservation, réponse, rebond et erreur. Vous pouvez exporter à tout moment la liste complète des prospects en <strong>CSV</strong> (Excel / Google Sheets) depuis l'onglet <strong>Aperçu</strong>.</p>`
    }
];

function injectDocStyles() {
    if (document.getElementById('cdoc-styles')) return;
    const s = document.createElement('style');
    s.id = 'cdoc-styles';
    s.textContent = `
    .cdoc-bg { position:fixed; inset:0; background:rgba(5,7,11,.78); backdrop-filter:blur(6px); z-index:2200; display:flex; align-items:center; justify-content:center; padding:18px; animation:cdocFade .16s ease-out; }
    @keyframes cdocFade { from { opacity:0; } to { opacity:1; } }
    .cdoc-shell { background:#12151C; border:1px solid rgba(255,255,255,.11); border-radius:18px; width:100%; max-width:940px; height:min(84vh, 720px); display:grid; grid-template-columns:230px minmax(0,1fr); overflow:hidden; box-shadow:0 24px 80px rgba(0,0,0,.6); }
    .cdoc-nav { background:#0D1016; border-right:1px solid rgba(255,255,255,.07); padding:18px 12px; display:flex; flex-direction:column; gap:4px; overflow-y:auto; }
    .cdoc-brand { padding:4px 10px 14px; border-bottom:1px solid rgba(255,255,255,.07); margin-bottom:8px; }
    .cdoc-brand span { display:block; font-size:.7rem; text-transform:uppercase; letter-spacing:.08em; color:var(--gold); font-weight:700; }
    .cdoc-brand strong { display:block; font-size:.98rem; color:#fff; margin-top:2px; }
    .cdoc-item { display:flex; align-items:center; gap:8px; width:100%; text-align:left; background:transparent; border:1px solid transparent; color:#94A3B8; padding:9px 11px; border-radius:10px; font:600 .82rem/1.3 inherit; cursor:pointer; transition:all .15s; text-transform:none; }
    .cdoc-item:hover { background:rgba(255,255,255,.04); color:#E2E8F0; }
    .cdoc-item.on { background:rgba(223,165,58,.12); border-color:rgba(223,165,58,.32); color:var(--gold); }
    .cdoc-num { display:inline-flex; align-items:center; justify-content:center; width:20px; height:20px; border-radius:6px; background:rgba(255,255,255,.06); font-size:.72rem; flex-shrink:0; }
    .cdoc-item.on .cdoc-num { background:var(--gold); color:#0A0C10; }
    .cdoc-main { display:flex; flex-direction:column; min-height:0; }
    .cdoc-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:18px 22px 14px; border-bottom:1px solid rgba(255,255,255,.07); }
    .cdoc-head h2 { margin:0; font-size:1.18rem; color:#fff; letter-spacing:-.01em; }
    .cdoc-head p { margin:3px 0 0; font-size:.82rem; color:#94A3B8; }
    .cdoc-close { width:34px; height:34px; border-radius:9px; border:1px solid rgba(255,255,255,.1); background:#181C24; color:#CBD5E1; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; transition:border-color .15s, color .15s; }
    .cdoc-close:hover { border-color:rgba(223,165,58,.5); color:#fff; }
    .cdoc-content { padding:20px 24px 26px; overflow-y:auto; font-size:.87rem; line-height:1.6; color:#CBD5E1; }
    .cdoc-lead { margin:0 0 16px; color:#E2E8F0; font-size:.92rem; }
    .cdoc-content h4 { margin:18px 0 8px; font-size:.84rem; text-transform:uppercase; letter-spacing:.06em; color:var(--gold); }
    .cdoc-content h5 { margin:0 0 6px; font-size:.9rem; color:#fff; }
    .cdoc-content p { margin:0 0 10px; }
    .cdoc-content ul { margin:6px 0 12px; padding-left:18px; }
    .cdoc-content li { margin-bottom:6px; }
    .cdoc-content code { background:rgba(255,255,255,.07); color:var(--gold); padding:1px 6px; border-radius:5px; font-size:.8rem; }
    .cdoc-steps { margin:8px 0 16px; padding-left:20px; }
    .cdoc-steps li { margin-bottom:9px; }
    .cdoc-callout { background:rgba(223,165,58,.08); border:1px solid rgba(223,165,58,.28); border-radius:12px; padding:12px 14px; margin:12px 0 16px; font-size:.84rem; color:#FDE68A; }
    .cdoc-callout strong { display:block; color:var(--gold); margin-bottom:3px; font-size:.8rem; text-transform:uppercase; letter-spacing:.04em; }
    .cdoc-callout.info { background:rgba(96,165,250,.08); border-color:rgba(96,165,250,.28); color:#DBEAFE; }
    .cdoc-callout.info strong { color:#93C5FD; }
    .cdoc-grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin:10px 0 14px; }
    .cdoc-box { background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.07); border-radius:12px; padding:13px 14px; }
    .cdoc-box p { font-size:.83rem; margin-bottom:6px; }
    .cdoc-box ul { margin:4px 0 0; font-size:.82rem; }
    .cdoc-vars-list { display:flex; flex-wrap:wrap; gap:6px; margin:8px 0 12px; }
    .cdoc-note { font-size:.83rem; color:#94A3B8; background:rgba(255,255,255,.03); border-left:3px solid var(--gold); padding:9px 12px; border-radius:0 8px 8px 0; }
    .cdoc-foot { display:flex; justify-content:space-between; align-items:center; padding:12px 22px; border-top:1px solid rgba(255,255,255,.07); background:#0F1218; }
    @media (max-width: 780px) {
        .cdoc-shell { grid-template-columns:1fr; height:90vh; }
        .cdoc-nav { flex-direction:row; overflow-x:auto; border-right:none; border-bottom:1px solid rgba(255,255,255,.07); padding:10px; gap:6px; }
        .cdoc-brand { display:none; }
        .cdoc-item { width:auto; flex-shrink:0; padding:7px 10px; }
        .cdoc-grid { grid-template-columns:1fr; }
        .cdoc-content { padding:16px; }
    }`;
    document.head.appendChild(s);
}

export function openCampaignDocs(initialSection = 'overview') {
    injectDocStyles();
    let activeId = DOC_SECTIONS.some(s => s.id === initialSection) ? initialSection : 'overview';

    const bg = document.createElement('div');
    bg.className = 'cdoc-bg';
    bg.innerHTML = `<div class="cdoc-shell" role="dialog" aria-modal="true" aria-label="Documentation du module Campagnes clients">
        <aside class="cdoc-nav">
            <div class="cdoc-brand"><span>Documentation</span><strong>Campagnes clients</strong></div>
            ${DOC_SECTIONS.map((s, idx) => `<button type="button" class="cdoc-item" data-sec="${s.id}"><span class="cdoc-num">${idx + 1}</span><span>${s.title}</span></button>`).join('')}
        </aside>
        <div class="cdoc-main">
            <div class="cdoc-head">
                <div><h2 id="cdoc-title"></h2><p id="cdoc-sub"></p></div>
                <button type="button" class="cdoc-close" data-close aria-label="Fermer">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
            </div>
            <div class="cdoc-content" id="cdoc-body"></div>
            <div class="cdoc-foot">
                <button type="button" class="cmp-btn sm" id="cdoc-prev">← Précédent</button>
                <span class="cmp-hint" id="cdoc-page"></span>
                <button type="button" class="cmp-btn sm primary" id="cdoc-next">Suivant →</button>
            </div>
        </div>
    </div>`;

    const renderSection = (id) => {
        activeId = id;
        const idx = DOC_SECTIONS.findIndex(s => s.id === id);
        const sec = DOC_SECTIONS[idx];
        bg.querySelectorAll('[data-sec]').forEach(b => b.classList.toggle('on', b.dataset.sec === id));
        bg.querySelector('#cdoc-title').textContent = sec.title;
        bg.querySelector('#cdoc-sub').textContent = sec.subtitle;
        const bodyEl = bg.querySelector('#cdoc-body');
        bodyEl.innerHTML = sec.html;
        bodyEl.scrollTop = 0;
        bg.querySelector('#cdoc-page').textContent = `${idx + 1} / ${DOC_SECTIONS.length}`;
        const prevBtn = bg.querySelector('#cdoc-prev');
        const nextBtn = bg.querySelector('#cdoc-next');
        prevBtn.style.visibility = idx > 0 ? 'visible' : 'hidden';
        nextBtn.textContent = idx < DOC_SECTIONS.length - 1 ? 'Suivant →' : 'Fermer';
    };

    bg.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => renderSection(b.dataset.sec));
    bg.querySelector('#cdoc-prev').onclick = () => {
        const idx = DOC_SECTIONS.findIndex(s => s.id === activeId);
        if (idx > 0) renderSection(DOC_SECTIONS[idx - 1].id);
    };
    bg.querySelector('#cdoc-next').onclick = () => {
        const idx = DOC_SECTIONS.findIndex(s => s.id === activeId);
        if (idx < DOC_SECTIONS.length - 1) renderSection(DOC_SECTIONS[idx + 1].id);
        else bg.remove();
    };
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
    const onKey = (e) => { if (e.key === 'Escape' && document.body.lastElementChild === bg) bg.remove(); };
    document.addEventListener('keydown', onKey);
    new MutationObserver((_, o) => { if (!bg.isConnected) { document.removeEventListener('keydown', onKey); o.disconnect(); } }).observe(document.body, { childList: true });

    renderSection(activeId);
    document.body.appendChild(bg);
}
