// Interactive demo « One hub » (save-time page, pillar 1). Runs entirely in the browser: nothing is ever sent.
// One job object goes from request to paid invoice, so details are entered once. State is kept in localStorage so the
// visitor finds their work when opening the demo in a new tab. ?lang=fr, ?embed=1 (inside the page's iframe).
(function () {
  var q = new URLSearchParams(location.search), fr = q.get('lang') === 'fr', embed = q.get('embed') === '1', KEY = 'quasar-try-hub-' + (fr ? 'fr' : 'en');
  var L = fr ? {
    title: 'Essayez le logiciel | Solutions Quasar', brand: 'Votre entreprise', demo: 'Démo : rien n’est envoyé', reset: 'Recommencer', full: 'Ouvrir en grand', site: 'Retour au site',
    nav: ['Aujourd’hui', 'Demandes', 'Devis', 'Factures', 'Clients'], stages: ['Demande', 'Devis', 'Approuvé', 'Facture', 'Payé'],
    st: { request: 'Nouvelle demande', draft: 'Devis à envoyer', sent: 'Devis envoyé', approved: 'Approuvé', invoiced: 'Facture envoyée', paid: 'Payé' },
    kinds: ['DEMANDE', 'DEVIS', 'FACTURE'], paid: 'PAYÉ', newReq: 'Nouvelle demande', stats: ['À traiter', 'À recevoir', 'Reçu'], all: 'Tous les dossiers', back: 'Retour',
    name: 'Nom', phone: 'Téléphone', job: 'Projet', price: 'Montant', desc: 'Description', add: '+ Ajouter une ligne', del: 'Retirer la ligne', total: 'Total', tax: 'avant taxes', log: 'Historique', none: 'Rien ici pour l’instant.', cancel: 'Annuler', create: 'Créer la demande', close: 'Fermer',
    act: { request: 'Créer le devis', draft: 'Envoyer le devis', sent: 'Voir ce que le client voit', approved: 'Transformer en facture', invoiced: 'Noter le paiement' },
    hint: { list: 'Ouvrez la demande de Sarah pour commencer.', other: 'Ouvrez un dossier, ou créez votre propre demande.', request: 'Créez le devis : le nom, le téléphone et le projet suivent tout seuls.', draft: 'Changez un prix si vous voulez, puis envoyez le devis.', sent: 'Mettez-vous à la place du client et approuvez le devis.', approved: 'Un clic : le devis devient la facture.', invoiced: 'Le client a payé ? Notez-le ici.', paid: 'Terminé : une seule saisie, de la demande au paiement.' },
    logs: { request: 'Demande reçue', draft: 'Devis créé', sent: 'Devis envoyé', approved: 'Devis approuvé en ligne', invoiced: 'Facture créée et envoyée', paid: 'Paiement reçu' },
    toast: { draft: 'Devis créé, rien à retaper', sent: 'Devis envoyé (simulation)', approved: 'Devis approuvé', invoiced: 'La facture est prête', paid: 'Paiement noté', reset: 'La démo est remise à zéro' },
    yours: 'Votre devis', signL: 'Écrivez votre nom pour signer', approve: 'Approuver le devis', later: 'Pas maintenant', needSign: 'Écrivez un nom pour signer', needName: 'Ajoutez un nom', needPrice: 'Ajoutez au moins un montant',
    doneT: 'Vous n’avez rien retapé.', doneP: 'On bâtit le vôtre autour de vos étapes à vous.', cta: 'Réserver un appel', again: 'Essayer avec une nouvelle demande', msgDef: 'Bonjour ! J’aimerais un devis pour ce projet : ',
    seed: [['Sarah Miller', '555-0142', 'Peinture de la cuisine', 'Bonjour ! Est-ce que je pourrais avoir un devis pour ma cuisine ?'], ['Marc Gagnon', '555-0178', 'Terrasse arrière'], ['Julie Roy', '555-0113', 'Salle de bain']],
    lines: ['Murs et plafond', 'Armoires', 'Peinture et matériel'], work: 'Main-d’œuvre', mat: 'Matériel', url: '/fr/gagner-du-temps.html'
  } : {
    title: 'Try the hub | Solutions Quasar', brand: 'Your business', demo: 'Demo: nothing is sent', reset: 'Start over', full: 'Open full size', site: 'Back to the site',
    nav: ['Today', 'Requests', 'Quotes', 'Invoices', 'Clients'], stages: ['Request', 'Quote', 'Approved', 'Invoice', 'Paid'],
    st: { request: 'New request', draft: 'Quote to send', sent: 'Quote sent', approved: 'Approved', invoiced: 'Invoice sent', paid: 'Paid' },
    kinds: ['REQUEST', 'QUOTE', 'INVOICE'], paid: 'PAID', newReq: 'New request', stats: ['To handle', 'To collect', 'Received'], all: 'All jobs', back: 'Back',
    name: 'Name', phone: 'Phone', job: 'Project', price: 'Amount', desc: 'Description', add: '+ Add a line', del: 'Remove line', total: 'Total', tax: 'before tax', log: 'History', none: 'Nothing here yet.', cancel: 'Cancel', create: 'Create request', close: 'Close',
    act: { request: 'Create the quote', draft: 'Send the quote', sent: 'See what the client sees', approved: 'Turn it into an invoice', invoiced: 'Record the payment' },
    hint: { list: 'Open Sarah’s request to start.', other: 'Open a job, or create your own request.', request: 'Create the quote: name, phone and project come along on their own.', draft: 'Change a price if you like, then send the quote.', sent: 'Step into the client’s shoes and approve the quote.', approved: 'One click: the quote becomes the invoice.', invoiced: 'Has the client paid? Record it here.', paid: 'Done: entered once, from request to payment.' },
    logs: { request: 'Request received', draft: 'Quote created', sent: 'Quote sent', approved: 'Quote approved online', invoiced: 'Invoice created and sent', paid: 'Payment received' },
    toast: { draft: 'Quote created, nothing to retype', sent: 'Quote sent (simulated)', approved: 'Quote approved', invoiced: 'The invoice is ready', paid: 'Payment recorded', reset: 'The demo is back to the start' },
    yours: 'Your quote', signL: 'Type your name to sign', approve: 'Approve the quote', later: 'Not now', needSign: 'Type a name to sign', needName: 'Add a name', needPrice: 'Add at least one amount',
    doneT: 'You retyped nothing.', doneP: 'We build yours around your own steps.', cta: 'Book a call', again: 'Try it with a new request', msgDef: 'Hi! I’d like a quote for this project: ',
    seed: [['Sarah Miller', '555-0142', 'Kitchen painting', 'Hi! Could I get a quote for my kitchen?'], ['James Carter', '555-0178', 'Back deck'], ['Lena Brooks', '555-0113', 'Bathroom']],
    lines: ['Walls and ceiling', 'Cabinets', 'Paint and supplies'], work: 'Labour', mat: 'Materials', url: '/save-time.html'
  };
  var ORDER = ['request', 'draft', 'sent', 'approved', 'invoiced', 'paid'], STEP = { request: 0, draft: 1, sent: 1, approved: 2, invoiced: 3, paid: 4 };
  var P = {
    home: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>', in: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v7H2v-7z"/>', file: '<path d="M14 2H6v20h12V6z"/><path d="M14 2v4h4M9 13h6M9 17h6"/>', cash: '<path d="M12 2v20M17 6H9.500a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6"/>', users: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8M22 21v-2a5 5 0 0 0-3-4.500"/>',
    check: '<path d="M20 6L9 17l-5-5"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>', back: '<path d="M19 12H5M12 19l-7-7 7-7"/>', open: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>', redo: '<path d="M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5"/>', bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.700V16h8v-1.300A7 7 0 0 0 12 2z"/>'
  };
  var ic = function (n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + P[n] + '</svg>'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var money = function (n) { return new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n); };
  var $ = function (id) { return document.getElementById(id); };
  var sum = function (j) { return j.items.reduce(function (a, i) { return a + (+i.p || 0); }, 0); };

  function seed() {
    var s = L.seed, mk = function (n, stage, items) { return { id: n + 1, name: s[n][0], phone: s[n][1], job: s[n][2], msg: s[n][3] || L.msgDef + s[n][2].toLowerCase() + '.', stage: stage, items: items, sign: '' }; };
    return { next: 4, view: 0, open: 0, jobs: [mk(0, 'request', []), mk(1, 'sent', [{ d: L.work, p: 1800 }, { d: L.mat, p: 950 }]), mk(2, 'request', [])] };
  }
  var valid = function (o) { return o && Array.isArray(o.jobs) && o.jobs.every(function (j) { return j && ORDER.indexOf(j.stage) >= 0 && Array.isArray(j.items); }); };
  function load() { try { var o = JSON.parse(localStorage.getItem(KEY)); if (valid(o)) return o; } catch (e) { } return seed(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
  var S = load(), scan = false, timer, opener;
  var cur = function () { return S.jobs.filter(function (j) { return j.id === S.open; })[0]; };
  function toast(t) { var e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(timer); timer = setTimeout(function () { e.classList.remove('on'); }, 2200); }

  var FILT = [null, ['request'], ['draft', 'sent', 'approved'], ['invoiced', 'paid'], null];
  var inView = function (v) { return S.jobs.filter(function (j) { return !FILT[v] || FILT[v].indexOf(j.stage) >= 0; }); };
  function row(j) {
    var hot = j.id === 1 && j.stage === 'request';
    return '<button class="item' + (hot ? ' hot' : '') + '" data-a="open" data-id="' + j.id + '"><span class="av">' + esc((j.name[0] || '?').toUpperCase()) + '</span><span><strong>' + esc(j.name) + '</strong><small>' + esc(S.view === 4 ? j.phone + ' · ' + j.job : j.job) + '</small></span><span class="amt">' + (sum(j) ? money(sum(j)) : '') + '</span><span class="pill ' + j.stage + '">' + L.st[j.stage] + '</span></button>';
  }
  function hint(t) { return '<div class="hint">' + ic('bulb') + '<span>' + t + '</span></div>'; }
  function listView() {
    var js = inView(S.view), first = S.jobs.some(function (j) { return j.id === 1 && j.stage === 'request'; });
    var by = function (f) { return S.jobs.filter(f); }, tot = function (st) { return by(function (j) { return j.stage === st; }).reduce(function (a, j) { return a + sum(j); }, 0); };
    return hint(first && S.view < 2 ? L.hint.list : L.hint.other) + '<div class="head"><h1>' + L.nav[S.view] + '</h1><button class="ghost" data-a="new">+ ' + L.newReq + '</button></div>' +
      (S.view ? '' : '<div class="stats"><div class="stat"><span>' + L.stats[0] + '</span><strong>' + by(function (j) { return /request|draft|approved/.test(j.stage); }).length + '</strong></div><div class="stat"><span>' + L.stats[1] + '</span><strong>' + money(tot('invoiced')) + '</strong></div><div class="stat g"><span>' + L.stats[2] + '</span><strong>' + money(tot('paid')) + '</strong></div></div><h2>' + L.all + '</h2>') +
      '<div class="list">' + (js.map(row).join('') || '<div class="empty">' + L.none + '</div>') + '</div>';
  }
  function jobView(j) {
    var n = ORDER.indexOf(j.stage), k = STEP[j.stage], edit = j.stage === 'draft', kind = n === 0 ? 0 : n < 4 ? 1 : 2, body;
    if (!n) body = '<div class="msg">“' + esc(j.msg) + '”</div>';
    else body = (edit ? j.items.map(function (i, x) { return '<div class="ln"><input data-i="' + x + '" data-f="d" maxlength="60" aria-label="' + L.desc + '" placeholder="' + L.desc + '" value="' + esc(i.d) + '"><input data-i="' + x + '" data-f="p" type="number" min="0" max="999999" step="any" inputmode="decimal" aria-label="' + L.price + '" placeholder="0" value="' + esc(i.p) + '"><button data-a="del" data-i="' + x + '" aria-label="' + L.del + '">' + ic('x') + '</button></div>'; }).join('') + '<button class="add" data-a="add">' + L.add + '</button>'
      : j.items.map(function (i) { return '<div class="rd"><span>' + esc(i.d) + '</span><span class="amt">' + money(+i.p || 0) + '</span></div>'; }).join('')) +
      '<div class="tot"><span>' + L.total + ' <small>' + L.tax + '</small></span><span id="tot">' + money(sum(j)) + '</span></div>' +
      (j.sign ? '<div class="sig"><span class="ink">' + esc(j.sign) + '</span><span class="pill approved">' + L.st.approved + '</span></div>' : '');
    var side = j.stage === 'paid' ? '<div class="done"><strong>' + L.doneT + '</strong><p>' + L.doneP + '</p><a class="btn wide" target="_top" href="/rdv?lang=' + (fr ? 'fr' : 'en') + '">' + L.cta + '</a></div><button class="ghost" style="justify-content:center;white-space:normal" data-a="new">' + L.again + '</button>'
      : '<button class="btn wide next" data-a="next">' + L.act[j.stage] + '</button>';
    return '<button class="back" data-a="back">' + ic('back') + L.back + '</button>' + hint(L.hint[j.stage]) +
      '<ol class="steps">' + L.stages.map(function (t, i) { return '<li class="' + (i <= k ? 'on' : '') + '"' + (i === k ? ' aria-current="step"' : '') + '><i>' + (i <= k ? ic('check') : '') + '</i>' + t + '</li>'; }).join('') + '</ol>' +
      '<div class="job"><section class="doc' + (scan ? ' scan' : '') + '"><div class="dochead"><span class="kind">' + L.kinds[kind] + '</span>' + (j.stage === 'paid' ? '<span class="stamp">' + L.paid + '</span>' : n ? '<small>#' + (1040 + j.id) + '</small>' : '') + '</div>' +
      '<div class="fields">' + [['name', L.name, 40], ['phone', L.phone, 24], ['job', L.job, 60]].map(function (f) { return '<label>' + f[1] + '<input data-k="' + f[0] + '" maxlength="' + f[2] + '" autocomplete="off" value="' + esc(j[f[0]]) + '"></label>'; }).join('') + '</div>' + body + '</section>' +
      '<aside class="side">' + side + '<div class="logbox"><h2>' + L.log + '</h2><ul class="log">' + ORDER.slice(0, n + 1).map(function (s) { return '<li>' + L.logs[s] + '</li>'; }).join('') + '</ul></div></aside></div>';
  }
  function draw(focusMain) {
    var j = cur(), icons = ['home', 'in', 'file', 'cash', 'users'];
    $('app').innerHTML = '<header class="top"><img src="/img/logo.webp" alt=""><strong>' + L.brand + '</strong><span class="tag">' + L.demo + '</span><button class="ghost" data-a="reset" aria-label="' + L.reset + '">' + ic('redo') + (innerWidth > 520 ? L.reset : '') + '</button>' +
      (embed ? '' : '<a class="ghost" href="' + L.url + '#try-hub">' + (innerWidth > 520 ? L.site : 'Site') + '</a>') + '</header>' +
      '<nav>' + L.nav.map(function (t, i) { var c = i && i < 4 ? inView(i).filter(function (x) { return x.stage !== 'paid'; }).length : 0; return '<button data-a="nav" data-v="' + i + '"' + (i === S.view ? ' aria-current="page"' : '') + '>' + ic(icons[i]) + t + (c ? '<b>' + c + '</b>' : '') + '</button>'; }).join('') + '</nav>' +
      '<main tabindex="-1">' + (j ? jobView(j) : listView()) + '</main>';
    scan = false;
    if (focusMain) document.querySelector('main').focus({ preventScroll: true });
  }
  function go(j, stage) { j.stage = stage; S.view = stage === 'draft' || stage === 'sent' || stage === 'approved' ? 2 : stage === 'request' ? 1 : 3; scan = stage === 'draft' || stage === 'invoiced'; save(); draw(true); toast(L.toast[stage]); }
  function closeLayer() { $('layer').innerHTML = ''; $('app').inert = false; if (opener) { var b = document.querySelector('[data-a="' + opener + '"]'); if (b) b.focus({ preventScroll: true }); } opener = null; }
  function layer(html, from) { opener = from; $('layer').innerHTML = html; $('app').inert = true; var i = $('layer').querySelector('input'); if (i) i.focus({ preventScroll: true }); }

  function next(j) {
    if (j.stage === 'request') { if (!j.items.length) j.items = j.id === 1 ? [{ d: L.lines[0], p: 850 }, { d: L.lines[1], p: 600 }, { d: L.lines[2], p: 250 }] : [{ d: L.work, p: 900 }, { d: L.mat, p: 350 }]; go(j, 'draft'); }
    else if (j.stage === 'draft') { j.items = j.items.filter(function (i) { return i.d || +i.p; }); if (!(sum(j) > 0)) { if (!j.items.length) j.items = [{ d: '', p: '' }]; draw(); return toast(L.needPrice); } go(j, 'sent'); }
    else if (j.stage === 'sent') layer('<form class="phone" data-form="sign" role="dialog" aria-modal="true" aria-label="' + L.yours + '" novalidate><div><p>' + L.yours + ' · ' + esc(j.job) + '</p><div class="big">' + money(sum(j)) + '</div>' + j.items.map(function (i) { return '<div class="rd"><span>' + esc(i.d) + '</span><span class="amt">' + money(+i.p || 0) + '</span></div>'; }).join('') + '<label>' + L.signL + '<input name="sign" maxlength="40" autocomplete="off" value="' + esc(j.name) + '"></label><button class="btn go wide">' + L.approve + '</button><button type="button" class="ghost" data-a="close">' + L.later + '</button></div></form>', 'next');
    else if (j.stage === 'approved') go(j, 'invoiced');
    else if (j.stage === 'invoiced') go(j, 'paid');
  }
  document.addEventListener('click', function (e) {
    if (e.target === $('layer')) return closeLayer();
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.dataset.a, j = cur();
    if (a === 'nav') { S.view = +b.dataset.v; S.open = 0; save(); draw(true); }
    else if (a === 'open') { S.open = +b.dataset.id; save(); draw(true); }
    else if (a === 'back') { S.open = 0; save(); draw(true); }
    else if (a === 'next' && j) next(j);
    else if (a === 'add' && j) { j.items.push({ d: '', p: '' }); save(); draw(); var l = document.querySelectorAll('.ln'); l[l.length - 1].querySelector('input').focus(); }
    else if (a === 'del' && j) { j.items.splice(+b.dataset.i, 1); save(); draw(true); }
    else if (a === 'close') closeLayer();
    else if (a === 'reset') { S = seed(); save(); draw(true); toast(L.toast.reset); }
    else if (a === 'new') layer('<form class="modal" data-form="new" role="dialog" aria-modal="true" aria-label="' + L.newReq + '" novalidate><h1>' + L.newReq + '</h1><label>' + L.name + '<input name="name" maxlength="40" autocomplete="off"></label><label>' + L.phone + '<input name="phone" maxlength="24" autocomplete="off" placeholder="555-0100"></label><label>' + L.job + '<input name="job" maxlength="60" autocomplete="off"></label><div class="act"><button type="button" class="ghost" data-a="close">' + L.cancel + '</button><button class="btn">' + L.create + '</button></div></form>', 'new');
  });
  document.addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target, j = cur(), v = function (n) { return f.elements[n].value.trim(); };
    if (f.dataset.form === 'sign' && j) { if (!v('sign')) return toast(L.needSign); j.sign = v('sign'); opener = null; closeLayer(); go(j, 'approved'); }
    if (f.dataset.form === 'new') { if (!v('name')) { f.elements.name.focus(); return toast(L.needName); } var job = v('job') || '—', id = S.next++; S.jobs.unshift({ id: id, name: v('name'), phone: v('phone') || '555-0100', job: job, msg: L.msgDef + job + '.', stage: 'request', items: [], sign: '' }); S.open = id; S.view = 1; save(); opener = null; closeLayer(); draw(true); }
  });
  // Typing updates the job without redrawing, so the cursor never jumps
  document.addEventListener('input', function (e) {
    var t = e.target, j = cur(); if (!j) return;
    if (t.dataset.k) { j[t.dataset.k] = t.value; save(); }
    else if (t.dataset.f) { j.items[+t.dataset.i][t.dataset.f] = t.dataset.f === 'p' ? Math.max(0, Math.min(999999, +t.value || 0)) || '' : t.value; $('tot').textContent = money(sum(j)); save(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('layer').innerHTML) closeLayer(); });
  // The demo open in the page and in the new tab stay in step
  addEventListener('storage', function (e) { if (e.key !== KEY) return; S = load(); $('layer').innerHTML = ''; $('app').inert = false; draw(); });

  document.documentElement.lang = fr ? 'fr' : 'en'; document.title = L.title;
  draw();
})();
