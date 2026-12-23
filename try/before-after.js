// « Before and after » : the visitor really types the client's details three times, then does the same job in three clicks.
(function () {
  var fr = QT.fr, L = fr ? {
    title: 'Avant et après', who: 'Marc Gagnon', tel: '555-0178', job: 'Terrasse arrière', msg: 'Bonjour ! Combien pour une nouvelle terrasse ?', name: 'Nom', phone: 'Téléphone', old: 'À l’ancienne', now: 'Avec tout relié', docs: ['Cahier', 'Devis', 'Facture'], nd: ['Fiche client', 'Devis', 'Facture'],
    oh: ['Recopiez le nom et le téléphone de Marc dans votre cahier.', 'Il faut faire le devis. Recopiez-les encore.', 'Travail terminé. Encore une fois, pour la facture.'], nh: ['La même demande, reliée à votre système. La fiche est déjà remplie.', 'Le devis est rempli lui aussi. Il reste à l’envoyer.', 'Le devis est accepté. Un clic et la facture est prête.'],
    save: 'Enregistrer', auto: 'Tapez pour moi', bad: 'Ça ne correspond pas à la demande', act: ['Créer le devis', 'Envoyer le devis', 'Créer la facture'], typed: 'caractères tapés', clicks: '3 clics', inn: 'en', sec: 's', end: 'Même client. Même travail.', endp: 'Et c’était pour une seule demande. Combien en recevez-vous par semaine ?', again: 'Refaire', filled: 'Rempli tout seul', total: 'Total', mid: 'Voilà pour l’ancienne façon. Maintenant, la même demande.'
  } : {
    title: 'Before and after', who: 'James Carter', tel: '555-0178', job: 'Back deck', msg: 'Hi! What would a new back deck cost?', name: 'Name', phone: 'Phone', old: 'The old way', now: 'With everything connected', docs: ['Notebook', 'Quote', 'Invoice'], nd: ['Client file', 'Quote', 'Invoice'],
    oh: ['Copy James’s name and phone into your notebook.', 'Time for the quote. Copy them again.', 'Job done. Once more, for the invoice.'], nh: ['The same request, linked to your system. The file is already filled in.', 'The quote is filled in too. All that’s left is to send it.', 'The quote is accepted. One click and the invoice is ready.'],
    save: 'Save', auto: 'Type it for me', bad: 'That doesn’t match the request', act: ['Create the quote', 'Send the quote', 'Create the invoice'], typed: 'characters typed', clicks: '3 clicks', inn: 'in', sec: 's', end: 'Same client. Same job.', endp: 'And that was just one request. How many do you get each week?', again: 'Do it again', filled: 'Filled in for you', total: 'Total', mid: 'That was the old way. Now, the same request.'
  };
  var esc = QT.esc, seed = function () { return { s: 0, keys: 0, auto: false, t0: 0, t1: 0, t2: 0 }; };
  var db = QT.store('before-after', seed, function (o) { return o.s >= 0 && o.s <= 6 && o.keys >= 0; }), S = db.load(), main, busy = false;
  var norm = function (s) { return s.toLowerCase().replace(/[^a-z0-9]/g, ''); };
  function steps(names, k, old) { return '<ol class="dots' + (old ? ' old' : '') + '">' + names.map(function (n, i) { return '<li class="' + (i < k ? 'ok' : i === k ? 'cur' : '') + '">' + (i < k ? QT.ic('check') : '') + n + '</li>'; }).join('') + '</ol>'; }
  function draw() {
    busy = false; main = QT.frame(L.title, 'before-after', function () { S = seed(); db.save(S); draw(); });
    var h = '<div class="ba">', k = S.s;
    if (k < 6) h += '<div class="src"><span class="av">' + L.who[0] + '</span><span><strong>' + L.who + '</strong> · ' + L.tel + '<br><span class="sub">“' + L.msg + '”</span></span></div>';
    if (k < 3) h += '<div class="head"><h1>' + L.old + '</h1><span class="red"><strong id="kc">' + S.keys + '</strong> ' + L.typed + '</span></div>' + steps(L.docs, k, 1) + QT.hint(L.oh[k]) +
      '<form class="card in" novalidate><div class="kind" style="margin-bottom:14px">' + L.docs[k].toUpperCase() + '</div><div class="pair"><label>' + L.name + '<input name="n" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="40"></label><label style="margin:0">' + L.phone + '<input name="p" autocomplete="off" inputmode="tel" maxlength="20"></label></div><div class="act"><button type="button" class="ghost" data-a="auto">' + L.auto + '</button><button class="btn">' + L.save + '</button></div></form>';
    else if (k < 6) h += (k === 3 ? '<p class="sub" style="margin-bottom:10px">' + L.mid + '</p>' : '') + '<div class="head"><h1>' + L.now + '</h1><span class="grn"><strong>0</strong> ' + L.typed + '</span></div>' + steps(L.nd, k - 3) + QT.hint(L.nh[k - 3]) +
      '<section class="card in"><div class="row" style="margin-bottom:14px"><span class="kind">' + (k === 3 ? L.nd[0] : L.nd[1]).toUpperCase() + '</span><span class="pill approved">' + L.filled + '</span></div><div class="pair"><div><span class="sub">' + L.name + '</span><br><strong>' + L.who + '</strong></div><div><span class="sub">' + L.phone + '</span><br><strong>' + L.tel + '</strong></div></div><div class="tot"><span>' + L.job + '</span><span>' + (k > 3 ? QT.money(2750) : '') + '</span></div><div class="act"><button class="btn next" data-a="next">' + L.act[k - 3] + '</button></div></section>';
    else {
      var a = Math.round((S.t1 - S.t0) / 1000), b = Math.max(1, Math.round((S.t2 - S.t1) / 1000)), tm = !S.auto && a > 0 && a < 900 && b < 900;
      h += '<div class="in" style="text-align:center"><h1 style="font-size:28px">' + L.end + '</h1><div class="vs"><div class="card"><strong>' + L.old + '</strong><div class="big red">' + S.keys + '</div><span class="sub">' + L.typed + (tm ? '<br>' + L.inn + ' ' + a + ' ' + L.sec : '') + '</span></div><div class="card"><strong>' + L.now + '</strong><div class="big grn">0</div><span class="sub">' + L.typed + '<br>' + L.clicks + (tm ? ' ' + L.inn + ' ' + b + ' ' + L.sec : '') + '</span></div></div><p>' + L.endp + '</p><div class="act" style="justify-content:center"><button class="ghost" data-a="again">' + L.again + '</button><span>' + QT.cta() + '</span></div></div>';
    }
    main.innerHTML = h + '</div>'; main.scrollTop = 0;
  }
  function go() { S.s++; if (S.s === 3) S.t1 = Date.now(); if (S.s === 6) S.t2 = Date.now(); db.save(S); draw(); if (S.s < 3 && S.s && innerWidth > 780) { var i = main.querySelector('input'); if (i) i.focus({ preventScroll: true }); } }
  function key(n) { if (!S.t0) S.t0 = Date.now(); S.keys += n; QT.$('kc').textContent = S.keys; }
  document.addEventListener('input', function (e) { if (busy || !e.target.form) return; if (!/^delete/.test(e.inputType || '')) key(e.data ? e.data.length : 1); e.target.classList.remove('bad'); });
  document.addEventListener('submit', function (e) {
    e.preventDefault(); if (busy) return; var f = e.target.elements, ok = true;
    [[f.n, L.who], [f.p, L.tel]].forEach(function (x) { if (norm(x[0].value) !== norm(x[1])) { x[0].classList.add('bad'); if (ok) x[0].focus(); ok = false; } }); ok ? go() : QT.toast(L.bad);
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b || busy) return; var a = b.dataset.a;
    if (a === 'next') go(); else if (a === 'again') { S = seed(); db.save(S); draw(); }
    else if (a === 'auto') {
      busy = S.auto = true; b.disabled = true; var f = main.querySelector('form').elements, q = [[f.n, L.who], [f.p, L.tel]], step = S.s, form = f.n.form; f.n.value = f.p.value = '';
      (function tick() { if (!form.isConnected || S.s !== step) return; var x = q[0]; if (!x) return setTimeout(function () { if (form.isConnected) go(); }, 350); x[0].value = x[1].slice(0, x[0].value.length + 1); key(1); if (x[0].value === x[1]) q.shift(); setTimeout(tick, 45); })();
    }
  });
  draw();
})();
