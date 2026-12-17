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

// Phones: the CTA stays at the bottom of the screen once the hero button has scrolled away, and steps aside
// while the contact form or the example demo buttons are on screen (one gold CTA visible at a time).
(function () {
  var cta = document.querySelector('[data-sticky]');
  var hero = document.querySelector('.ind-hero');
  var contact = document.getElementById('contact');
  if (!cta || !hero || !('IntersectionObserver' in window)) return;
  var demoBtns = document.querySelector('.ind-demo-btns');
  var heroOn = true, contactOn = false, demoOn = false;
  var sync = function () { cta.classList.toggle('is-on', !heroOn && !contactOn && !demoOn); };
  new IntersectionObserver(function (e) { heroOn = e[0].isIntersecting; sync(); }, { threshold: 0.15 }).observe(hero);
  if (contact) new IntersectionObserver(function (e) { contactOn = e[0].isIntersecting; sync(); }, { threshold: 0.05 }).observe(contact);
  if (demoBtns) new IntersectionObserver(function (e) { demoOn = e[0].isIntersecting; sync(); }, { rootMargin: '0px 0px -60px 0px' }).observe(demoBtns);
})();
