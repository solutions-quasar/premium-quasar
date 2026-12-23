// Industry landing pages: start each animated scene (.im-scene) when it scrolls into view, pause it when it leaves.
// im-play = has started (build animations play once); im-on = visible now (looping animations run only then).
(function () {
  var scenes = document.querySelectorAll('[data-im]');
  if (!scenes.length || !('IntersectionObserver' in window)) return;
  // Reduced motion is handled in styles.css (the scenes keep colour and fade cues, without movement)
  document.documentElement.classList.add('im-js');
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) e.target.classList.add('im-play', 'im-on');
      else e.target.classList.remove('im-on');
    });
  }, { threshold: 0.3 });
  scenes.forEach(function (s) { io.observe(s); });
})();

// Motion illustrations of the visual sections (.mo, data-mo): a 3-second scene that starts once a third of it is on
// screen and replays each time it comes back (reset only when fully out of view, so nothing vanishes in sight).
(function () {
  var els = document.querySelectorAll('[data-mo]');
  if (!els.length || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('im-js');
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var c = e.target.classList;
      if (e.intersectionRatio >= 0.35) c.add('im-play', 'im-on');
      else if (!e.isIntersecting) c.remove('im-play', 'im-on');
      else c.remove('im-on');
    });
  }, { threshold: [0, 0.35] });
  els.forEach(function (el) { io.observe(el); });
})();

// The hero button becomes the floating CTA: when it scrolls up under the header it glides down to the bottom of the
// screen (and back up into the hero when the visitor returns to the top). The floating CTA steps aside while the
// contact form or the example demo buttons are on screen (one gold CTA visible at a time).
// Reduced motion: no glide, the floating CTA simply fades in and out.
(function () {
  var cta = document.querySelector('[data-sticky]');
  var heroBtn = document.querySelector('.ind-hero .btn-primary');
  var contact = document.getElementById('contact');
  if (!cta || !heroBtn || !('IntersectionObserver' in window)) return;
  var demoBtns = document.querySelector('.ind-demo-btns');
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var heroOn = true, contactOn = false, demoOn = false, tryOn = false, ready = false, flight = null;
  var want = function () { return !heroOn && !contactOn && !demoOn && !tryOn; };
  var sync = function () { if (!flight) cta.classList.toggle('is-on', want()); };

  // down = hero button → floating spot; up = floating spot → hero button
  function fly(down) {
    if (flight) flight.finish();
    var b = heroBtn.getBoundingClientRect();
    cta.classList.add('is-on', 'is-flying');
    var s = cta.getBoundingClientRect();
    var end = getComputedStyle(cta).borderRadius, start = getComputedStyle(heroBtn).borderRadius;
    var at = function (r, radius) { return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: radius }; };
    cta.style.right = 'auto'; cta.style.bottom = 'auto';
    heroBtn.style.visibility = 'hidden';
    var frames = [at(b, start), at(s, end)];
    flight = cta.animate(down ? frames : frames.reverse(), { duration: 700, easing: 'cubic-bezier(.65,0,.35,1)' });
    flight.onfinish = function () {
      flight = null;
      cta.classList.remove('is-flying');
      cta.style.right = cta.style.bottom = '';
      if (!down) { cta.classList.remove('is-on'); heroBtn.style.visibility = ''; }
      sync();
    };
  }

  var header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 80;
  new IntersectionObserver(function (e) {
    var was = heroOn;
    heroOn = e[0].isIntersecting;
    if (!ready || still || was === heroOn) { ready = true; return sync(); }
    if (!heroOn && want()) fly(true);
    else if (heroOn && cta.classList.contains('is-on')) fly(false);
    else { heroBtn.style.visibility = ''; sync(); }
  }, { rootMargin: '-' + header + 'px 0px 0px 0px' }).observe(heroBtn);
  if (contact) new IntersectionObserver(function (e) { contactOn = e[0].isIntersecting; sync(); }, { threshold: 0.05 }).observe(contact);
  // The interactive demos (save-time page) have their own buttons: never cover them
  var tries = document.querySelectorAll('.st-try iframe'), seen = [];
  if (tries.length) { var tio = new IntersectionObserver(function (es) { es.forEach(function (e) { seen = seen.filter(function (x) { return x !== e.target; }); if (e.isIntersecting) seen.push(e.target); }); tryOn = seen.length > 0; sync(); }, { rootMargin: '0px 0px -80px 0px' }); tries.forEach(function (f) { tio.observe(f); }); }
  if (demoBtns) new IntersectionObserver(function (e) { demoOn = e[0].isIntersecting; sync(); }, { rootMargin: '0px 0px -60px 0px' }).observe(demoBtns);
})();
