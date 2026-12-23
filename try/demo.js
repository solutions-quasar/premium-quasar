// Shared helpers of the small demos. Nothing is ever sent: state stays in localStorage so the new tab opens where the visitor was.
window.QT = (function () {
  var q = new URLSearchParams(location.search), fr = q.get('lang') === 'fr', embed = q.get('embed') === '1', lang = fr ? 'fr' : 'en', timer;
  var P = {
    redo: '<path d="M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5"/>', bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.700V16h8v-1.300A7 7 0 0 0 12 2z"/>', check: '<path d="M20 6L9 17l-5-5"/>', user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>', bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.700 21a2 2 0 0 1-3.400 0"/>', mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>', phone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>'
  };
  var T = {
    fr: fr, embed: embed, lang: lang, $: function (i) { return document.getElementById(i); },
    ic: function (n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + P[n] + '</svg>'; },
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); },
    num: function (n, d) { return new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { maximumFractionDigits: d == null ? 1 : d }).format(n); },
    money: function (n) { return new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n); },
    toast: function (t) { var e = T.$('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(timer); timer = setTimeout(function () { e.classList.remove('on'); }, 2200); },
    hint: function (t) { return '<div class="hint">' + T.ic('bulb') + '<span>' + t + '</span></div>'; },
    cta: function (label) { return '<a class="btn" target="_top" href="/rdv?lang=' + lang + '">' + (label || (fr ? 'Réserver un appel' : 'Book a call')) + '</a>'; },
    store: function (key, seed, ok) {
      key = 'quasar-try-' + key + '-' + lang;
      return { load: function () { try { var o = JSON.parse(localStorage.getItem(key)); if (o && ok(o)) return o; } catch (e) { } return seed(); }, save: function (o) { try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) { } } };
    },
    // Draws the frame once: header + <main>. onReset is called by « Start over ».
    frame: function (title, slug, onReset) {
      document.documentElement.lang = lang; document.title = title + ' | Solutions Quasar';
      T.$('app').innerHTML = '<header class="top"><img src="/img/logo.webp" alt=""><strong>' + title + '</strong><span class="tag">' + (fr ? 'Démo : rien n’est envoyé' : 'Demo: nothing is sent') + '</span><button class="ghost" id="reset" aria-label="' + (fr ? 'Recommencer' : 'Start over') + '">' + T.ic('redo') + (innerWidth > 520 ? (fr ? 'Recommencer' : 'Start over') : '') + '</button>' +
        (embed ? '' : '<a class="ghost" href="' + (fr ? '/fr/gagner-du-temps.html' : '/save-time.html') + '#try-' + slug + '">' + (innerWidth > 520 ? (fr ? 'Retour au site' : 'Back to the site') : 'Site') + '</a>') + '</header><main id="main" tabindex="-1"></main>';
      T.$('reset').addEventListener('click', onReset); return T.$('main');
    }
  };
  return T;
})();
