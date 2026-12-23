// « Try the assistant » : prepared answers (no AI call, said on screen). Left: the customer's chat. Right: the owner's calendar, which decides what the chat may offer.
(function () {
  var fr = QT.fr, L = fr ? {
    title: 'Votre assistant', hint: 'Jouez le client : posez une question, puis prenez rendez-vous.', cust: 'Votre client', you: 'De votre côté', head: 'Peinture Exemple', prep: 'Réponses préparées', hi: 'Bonjour ! Je suis l’assistant de Peinture Exemple. Comment puis-je vous aider ?', ph: 'Écrivez votre question…', send: 'Envoyer',
    q: ['Peignez-vous les armoires de cuisine ?', 'Dans quel secteur travaillez-vous ?', 'Je veux un rendez-vous'], book: 'Prendre rendez-vous', cal: 'Vos disponibilités', calp: 'Touchez une case pour l’ouvrir ou la fermer. L’assistant offre seulement les cases ouvertes.', open: 'Ouvert', off: 'Fermé', days: ['Mardi', 'Mercredi', 'Jeudi'], hrs: ['10 h', '14 h', '16 h'],
    leads: 'Vos demandes', none: 'Rien encore. La demande apparaîtra ici.', a: { cab: 'Oui, on peint les armoires de cuisine. Voulez-vous qu’on passe voir les vôtres ?', area: 'On travaille à Moncton, Dieppe et Riverview. Voulez-vous qu’on passe voir votre projet ?', price: 'Le prix dépend de la surface et de l’état des murs. Le plus simple est de passer voir. Voulez-vous choisir un moment ?', hours: 'L’équipe travaille du lundi au vendredi, de 8 h à 17 h. Vous pouvez réserver une visite ici à toute heure.', hello: 'Bonjour ! Posez-moi votre question, ou réservez une visite.' },
    unk: 'Je n’ai pas cette information, et je préfère ne pas inventer. L’équipe peut vous répondre. À quel nom ?', slots: 'Voici les moments libres :', full: 'Aucun moment n’est libre cette semaine. Je peux demander à l’équipe de vous rappeler. À quel nom ?', nm: 'Parfait, je garde {s}. À quel nom ?', tel: 'Merci {n}. À quel numéro ?', telBad: 'Il me faut un numéro d’au moins 7 chiffres.', sent: 'Je vous envoie un texto pour confirmer.', sms: 'Texto (simulation)', smsT: 'Peinture Exemple : votre visite, {s}. Touchez pour confirmer.', conf: 'Confirmer', ok: 'C’est confirmé, {n}. À {s} !', cb: 'C’est noté, {n}. L’équipe vous rappelle.', wait: 'À confirmer', okp: 'Confirmé', call: 'À rappeler', sum: 'A demandé : ', only: 'Veut une visite', at: ' à ', gone: 'Ce moment vient d’être fermé. Choisissez-en un autre.', after: 'La demande est dans votre système, sans que vous ayez touché au téléphone.', see: 'Regardez de votre côté'
  } : {
    title: 'Your assistant', hint: 'Play the customer: ask a question, then book a visit.', cust: 'Your customer', you: 'Your side', head: 'Example Painting', prep: 'Prepared answers', hi: 'Hi! I’m the assistant for Example Painting. How can I help?', ph: 'Type your question…', send: 'Send',
    q: ['Do you paint kitchen cabinets?', 'What area do you cover?', 'I’d like a visit'], book: 'Book a visit', cal: 'Your open times', calp: 'Tap a box to open or close it. The assistant only offers the open ones.', open: 'Open', off: 'Closed', days: ['Tuesday', 'Wednesday', 'Thursday'], hrs: ['10:00', '2:00', '4:00'],
    leads: 'Your requests', none: 'Nothing yet. The request will show up here.', a: { cab: 'Yes, we paint kitchen cabinets. Would you like us to come take a look?', area: 'We work in Moncton, Dieppe and Riverview. Would you like us to come see your project?', price: 'It depends on the size and the condition of the walls. The easiest way is to come see it. Would you like to pick a time?', hours: 'The team works Monday to Friday, 8 to 5. You can book a visit here at any hour.', hello: 'Hi! Ask me anything, or book a visit.' },
    unk: 'I don’t have that information, and I’d rather not make it up. The team can answer you. What’s your name?', slots: 'Here are the open times:', full: 'There are no open times this week. I can ask the team to call you. What’s your name?', nm: 'Great, I’m holding {s}. What’s your name?', tel: 'Thanks, {n}. What’s your number?', telBad: 'I need a number with at least 7 digits.', sent: 'I’m sending you a text to confirm.', sms: 'Text message (simulated)', smsT: 'Example Painting: your visit, {s}. Tap to confirm.', conf: 'Confirm', ok: 'You’re confirmed, {n}. See you {s}!', cb: 'Got it, {n}. The team will call you.', wait: 'To confirm', okp: 'Confirmed', call: 'Call back', sum: 'Asked: ', only: 'Wants a visit', at: ' at ', gone: 'That time was just closed. Please pick another one.', after: 'The request is in your system, and you never touched the phone.', see: 'Look at your side'
  };
  var esc = QT.esc, $ = QT.$, typing = 0, gen = 0;
  var seed = function () { return { v: 0, m: [[0, L.hi]], step: 'ask', open: [1, 0, 1, 0, 1, 1, 1, 0, 0], slot: -1, name: '', asked: '', leads: [], sms: 0, fresh: 0 }; };
  var db = QT.store('assistant', seed, function (o) { return Array.isArray(o.m) && Array.isArray(o.leads) && Array.isArray(o.open) && o.open.length === 9; }), S = db.load();
  var label = function (i) { return L.days[i % 3].toLowerCase().replace(/^./, function (c) { return fr ? c : c.toUpperCase(); }) + L.at + L.hrs[Math.floor(i / 3)]; };
  var booked = function (i) { return S.leads.filter(function (l) { return l.slot === i; })[0]; };
  var free = function () { return S.open.map(function (o, i) { return o && !booked(i) ? i : -1; }).filter(function (i) { return i >= 0; }).sort(function (a, b) { return a % 3 - b % 3 || a - b; }); };
  function frame() {
    var m = QT.frame(L.title, 'assistant', function () { gen++; typing = 0; S = seed(); db.save(S); frame(); });
    m.innerHTML = '<div style="max-width:1180px;margin:0 auto">' + QT.hint('<span id="hint">' + L.hint + '</span>') + '</div><div class="tabs" role="tablist"><button role="tab" data-v="0">' + L.cust + '</button><button role="tab" data-v="1">' + L.you + '<b id="nb"></b></button></div><div class="two" id="two"><section class="chat"><div class="chead"><i></i>' + L.head + '<small>' + L.prep + '</small></div><div class="msgs" id="msgs" aria-live="polite"></div><div class="chips" id="chips"></div><form class="say"><input id="say" autocomplete="off" maxlength="160" aria-label="' + L.ph + '" placeholder="' + L.ph + '"><button class="btn" aria-label="' + L.send + '">' + QT.ic('send') + '</button></form></section><div class="side2" id="mine"></div></div>';
    paint();
  }
  function paint() {
    $('two').dataset.v = S.v; document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', +b.dataset.v === S.v); }); $('nb').textContent = S.fresh || ''; $('nb').style.display = S.fresh ? '' : 'none';
    $('msgs').innerHTML = S.m.map(function (x) { return x[0] === 2 ? '<div class="m sms"><small>' + QT.ic('phone') + L.sms + '</small>' + esc(x[1]) + (S.step === 'sms' ? '<button class="btn wide next" data-a="conf">' + L.conf + '</button>' : '') + '</div>' : '<div class="m' + (x[0] ? ' me' : '') + '">' + esc(x[1]) + '</div>'; }).join('') + (typing ? '<div class="m dot3"><span></span><span></span><span></span></div>' : '');
    $('chips').innerHTML = typing ? '' : S.step === 'slot' ? free().map(function (i) { return '<button data-a="slot" data-i="' + i + '">' + label(i) + '</button>'; }).join('') : S.step === 'ask' ? (S.m.length < 2 ? L.q.map(function (q, i) { return '<button data-a="q" data-i="' + i + '">' + q + '</button>'; }).join('') : '<button data-a="q" data-i="2">' + L.book + '</button>' + L.q.slice(0, 2).filter(function (q) { return !S.m.some(function (x) { return x[1] === q; }); }).map(function (q) { return '<button data-a="q" data-i="' + L.q.indexOf(q) + '">' + q + '</button>'; }).join('')) : '';
    $('mine').innerHTML = '<section class="card"><h1>' + L.cal + '</h1><p class="sub">' + L.calp + '</p><div class="cal">' + L.days.map(function (d) { return '<b>' + d + '</b>'; }).join('') + S.open.map(function (o, i) { var b = booked(i); return '<button data-a="cal" data-i="' + i + '" class="' + (b ? 'bk' : o ? '' : 'off') + '"' + (b ? ' disabled' : ' aria-pressed="' + !!o + '"') + ' aria-label="' + label(i) + '">' + L.hrs[Math.floor(i / 3)] + '<br>' + (b ? esc(b.name) : o ? L.open : L.off) + '</button>'; }).join('') + '</div></section><section class="card"><h1>' + L.leads + '</h1>' + (S.leads.length ? S.leads.map(function (l) { return '<div class="lead in"><div class="row"><strong>' + esc(l.name) + ' · ' + esc(l.tel) + '</strong><span class="pill ' + (l.slot < 0 ? 'bad' : l.ok ? 'approved' : 'request') + '">' + (l.slot < 0 ? L.call : l.ok ? L.okp : L.wait) + '</span></div><p>' + (l.slot < 0 ? '' : label(l.slot) + '. ') + esc(l.asked ? L.sum + '“' + l.asked + '”' : L.only) + '</p></div>'; }).join('') : '<p class="sub">' + L.none + '</p>') + (S.leads.some(function (l) { return l.ok || l.slot < 0; }) ? '<div class="done" style="margin-top:14px"><p>' + L.after + '</p>' + QT.cta() + '</div>' : '') + '</section>';
    $('msgs').scrollTop = 1e6; db.save(S);
  }
  function say(list, step) { typing = 1; paint(); var g = gen; setTimeout(function () { if (g !== gen) return; typing = 0; S.m = S.m.concat(list).slice(-60); S.step = step; paint(); }, 750); }
  function offer() { free().length ? say([[0, L.slots]], 'slot') : (S.slot = -1, say([[0, L.full]], 'name')); }
  function hear(t) {
    S.m.push([1, t]); var s = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), a;
    if (S.step === 'name') { S.name = t.slice(0, 40); return say([[0, L.tel.replace('{n}', S.name)]], 'tel'); }
    if (S.step === 'tel') {
      if (t.replace(/\D/g, '').length < 7) return say([[0, L.telBad]], 'tel');
      if (S.slot >= 0 && (!S.open[S.slot] || booked(S.slot))) { S.slot = -1; return say([[0, L.gone]], 'slot'); }
      S.leads.unshift({ name: S.name, tel: t.slice(0, 20), slot: S.slot, ok: 0, asked: S.asked }); S.fresh++;
      if (S.slot < 0) { S.asked = ''; $('hint').textContent = L.see; return say([[0, L.cb.replace('{n}', S.name)]], 'ask'); }
      return say([[0, L.sent], [2, L.smsT.replace('{s}', label(S.slot))]], 'sms');
    }
    if (/rendez|visit|book|appoint|dispo|passer|\brdv\b|^(oui|yes|ok|sure|yep|d.accord)\b/.test(s)) return offer();
    if (S.step !== 'sms') S.asked = t;
    if (/armoire|cabinet|cuisine|kitchen/.test(s)) a = 'cab'; else if (/secteur|ville|region|area|where|\bou\b|city|cover|moncton|dieppe/.test(s)) a = 'area'; else if (/prix|cout|combien|price|cost|much|quote|devis|soumission/.test(s)) a = 'price'; else if (/heure|ouvert|hour|open|when|quand/.test(s)) a = 'hours'; else if (/^(bonjour|salut|allo|hi|hello|hey)\b/.test(s)) a = 'hello';
    if (a === 'hello') S.asked = '';
    if (a) return say([[0, L.a[a]]], S.step === 'sms' ? 'sms' : 'ask'); S.slot = -1; say([[0, L.unk]], 'name');
  }
  document.addEventListener('submit', function (e) { e.preventDefault(); var i = $('say'), t = i.value.trim(); if (!t || typing) return; i.value = ''; hear(t); });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('.tabs button'); if (t) { S.v = +t.dataset.v; if (S.v) S.fresh = 0; return paint(); }
    var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a, i = +b.dataset.i;
    if (a === 'cal') { S.open[i] = S.open[i] ? 0 : 1; paint(); var c = document.querySelector('[data-a=cal][data-i="' + i + '"]'); if (c) c.focus({ preventScroll: true }); return; }
    if (typing) return;
    if (a === 'q') hear(L.q[i]);
    else if (a === 'slot') { S.slot = i; S.m.push([1, label(i)]); say([[0, L.nm.replace('{s}', label(i))]], 'name'); if (innerWidth > 780) $('say').focus({ preventScroll: true }); }
    else if (a === 'conf') { var l = booked(S.slot); if (l) l.ok = 1; S.fresh = 1; S.asked = ''; $('hint').textContent = L.see; say([[0, L.ok.replace('{n}', S.name).replace('{s}', label(S.slot))]], 'ask'); }
  });
  frame();
})();
