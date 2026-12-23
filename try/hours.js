// « Where your hours go » : the visitor's own numbers only, no promised savings. 1 square = 1 hour of a 40 h week.
(function () {
  var fr = QT.fr, L = fr ? {
    title: 'Où partent vos heures', hint: 'C’est un exemple. Glissez les barres pour décrire votre vraie semaine.', h: 'Une semaine chez vous', per: 'h', wk: 'par semaine en tâches répétitives', yr: 'Sur 48 semaines, ça fait', hrs: 'heures', rate: 'Valeur d’une heure', worth: 'Ce temps vaut', py: 'par année', busy: 'Tâches répétitives', real: 'Votre vrai travail', days: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'],
    zero: 'Glissez une barre pour commencer.', leak: 'Commencez par ici', see: 'Voir comment', tasks: ['Retaper les mêmes infos', 'Rappeler les gens manqués', 'Préparer devis et factures', 'Vérifier qui a payé', 'Répondre aux mêmes questions'],
    fix: ['Un formulaire relié à votre système remplit la fiche du client tout seul.', 'Un assistant sur votre site prend la demande pendant que vous travaillez.', 'La demande devient le devis, puis la facture, sans rien retaper.', 'Chaque facture montre si elle est payée, au même endroit que vos clients.', 'Un assistant répond à partir de l’information que vous avez approuvée.']
  } : {
    title: 'Where your hours go', hint: 'This is an example. Drag the bars to match your real week.', h: 'Your week', per: 'h', wk: 'a week on repetitive work', yr: 'Over 48 weeks, that’s', hrs: 'hours', rate: 'What an hour is worth', worth: 'That time is worth', py: 'a year', busy: 'Repetitive work', real: 'Your real work', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    zero: 'Drag a bar to start.', leak: 'Start here', see: 'See how', tasks: ['Retyping the same details', 'Calling back people you missed', 'Preparing quotes and invoices', 'Checking who has paid', 'Answering the same questions'],
    fix: ['A form linked to your system fills in the client’s file on its own.', 'An assistant on your website takes the request while you work.', 'The request becomes the quote, then the invoice, with nothing to retype.', 'Every invoice shows whether it’s paid, right next to your clients.', 'An assistant answers with the information you approved.']
  };
  var TO = ['connected', 'assistant', 'hub', 'hub', 'assistant'], $ = QT.$, num = QT.num;
  var db = QT.store('hours', function () { return { v: [2, 1.5, 3, 1, 1.5], r: 60 }; }, function (o) { return Array.isArray(o.v) && o.v.length === 5 && o.v.every(function (n) { return n >= 0 && n <= 8; }) && o.r >= 0; }), S = db.load();
  function draw() {
    var m = QT.frame(L.title, 'hours', function () { localStorage.removeItem('quasar-try-hours-' + QT.lang); S = db.load(); draw(); });
    m.innerHTML = '<div class="two" data-v="2"><section class="card">' + QT.hint(L.hint) + '<div class="mt" aria-hidden="true"><strong class="red" id="mt"></strong> ' + L.wk + '</div>' + L.tasks.map(function (t, i) { return '<div class="sl"><div class="row"><label for="s' + i + '">' + t + '</label><output id="o' + i + '" for="s' + i + '"></output></div><input id="s' + i + '" data-i="' + i + '" type="range" min="0" max="8" step="0.5" value="' + S.v[i] + '"></div>'; }).join('') + '</section>' +
      '<section class="card"><div><span class="big red" id="tot"></span></div><p class="sub">' + L.wk + '</p><div class="week" aria-hidden="true">' + L.days.map(function (d) { return '<b>' + d + '</b>'; }).join('') + Array(41).join('<i></i>') + '</div><div class="key"><span><i></i>' + L.busy + '</span><span><i></i>' + L.real + '</span></div>' +
      '<div class="money"><label>' + L.rate + ' ($)<input id="rate" type="number" min="0" max="9999" inputmode="decimal" value="' + S.r + '"></label><p>' + L.yr + ' <strong id="yr"></strong><br>' + L.worth + ' <strong class="gld" id="worth"></strong> ' + L.py + '</p></div><div class="leak" id="leak"></div></section></div>';
    paint();
  }
  function paint() {
    var tot = S.v.reduce(function (a, b) { return a + b; }, 0), top = S.v.indexOf(Math.max.apply(0, S.v)), cells = document.querySelectorAll('.week i');
    S.v.forEach(function (v, i) { $('o' + i).textContent = num(v) + ' ' + L.per; $('s' + i).style.setProperty('--p', v / 8 * 100 + '%'); });
    $('mt').textContent = $('tot').textContent = num(tot) + ' ' + L.per; $('yr').textContent = num(tot * 48, 0) + ' ' + L.hrs; $('worth').textContent = QT.money(tot * 48 * S.r);
    // fill day by day, top to bottom, like the video
    cells.forEach(function (c, n) { var order = (n % 5) * 8 + Math.floor(n / 5); c.style.setProperty('--f', Math.max(0, Math.min(1, tot - order)) * 100 + '%'); });
    $('leak').innerHTML = tot ? '<strong class="gld">' + L.leak + ' : '.replace(' :', fr ? ' :' : ':') + L.tasks[top] + '</strong><p class="sub">' + L.fix[top] + '</p><div class="act"><a class="ghost" target="_top" href="' + (fr ? '/fr/gagner-du-temps.html' : '/save-time.html') + '#try-' + TO[top] + '">' + L.see + '</a>' + QT.cta() + '</div>' : L.zero;
  }
  document.addEventListener('input', function (e) {
    if (e.target.dataset.i) S.v[+e.target.dataset.i] = +e.target.value; else if (e.target.id === 'rate') S.r = Math.max(0, Math.min(9999, +e.target.value || 0)); else return;
    db.save(S); paint();
  });
  draw();
})();
