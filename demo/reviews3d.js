/**
 * Reviews in a 3D space (revLook.layout = 'space'). The review cards float at different depths; a "camera" moves
 * from one review to the next every few seconds: the next one glides forward, turns to face the viewer, sharp and
 * centred, while the others drift back, smaller, blurred and dimmer. Click a card at the back → it comes forward;
 * click the front card → it opens large with its full text. Arrows step through them. The motion pauses on hover,
 * while a card is open and when the section is off screen. Less motion asked by the device → no drift, no auto step.
 *
 * attachReviewSpace(stage, { force }) → detach()   stage = .rv-stage (holds .rv-scene > .rv-card)
 */
export function attachReviewSpace(stage, { force = false } = {}) {
    const cards = [...stage.querySelectorAll('.rv-card')];
    const n = cards.length;
    if (!n) return () => { };
    const calm = !force && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const STEP_MS = 5000;
    let pos = 0, target = 0, last = performance.now(), nextAt = last + STEP_MS, raf = 0, visible = true, hover = false, open = null;
    // Each card's own floating offset (scatter) and phase, fixed for the session
    const seed = cards.map((_, i) => ({ x: Math.sin(i * 2.3) * 0.6, y: Math.cos(i * 1.7) * 0.9, r: Math.sin(i * 3.1) * 14, ph: i * 1.3 }));

    const wrap = (k) => { k = ((k % n) + n) % n; return k > n / 2 ? k - n : k; };   // signed distance to the front
    function layout(t) {
        const narrow = stage.clientWidth < 700;
        const gapX = narrow ? stage.clientWidth * 0.62 : Math.min(360, stage.clientWidth * 0.26);
        cards.forEach((c, i) => {
            const k = wrap(i - pos), a = Math.min(1, Math.abs(k)), s = seed[i];
            const drift = calm ? 0 : Math.sin(t / 1600 + s.ph);
            // The front card is aligned (no scatter); the further back, the more it floats and turns
            const x = k * gapX + s.x * 60 * a;
            const y = s.y * 70 * a + drift * 8 * (0.4 + a);
            const z = -Math.abs(k) * (narrow ? 260 : 380);
            const ry = -k * 16 + s.r * a * 0.6;
            const rx = s.y * 6 * a + drift * 1.2;
            c.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg)`;
            c.style.opacity = String(Math.max(0, 1 - Math.abs(k) * 0.28).toFixed(3));
            c.style.filter = Math.abs(k) < 0.05 ? 'none' : `blur(${Math.min(6, Math.abs(k) * 1.8).toFixed(2)}px) brightness(${(1 - Math.min(0.35, Math.abs(k) * 0.12)).toFixed(2)})`;
            c.style.zIndex = String(100 - Math.round(Math.abs(k) * 10));
            c.classList.toggle('is-front', Math.abs(k) < 0.5);
            c.setAttribute('aria-hidden', Math.abs(k) < 0.5 ? 'false' : 'true');
            c.tabIndex = Math.abs(k) < 0.5 ? 0 : -1;
        });
    }
    function frame(t) {
        raf = 0;
        const dt = Math.min(64, t - last); last = t;
        if (!calm && !hover && !open && visible && t >= nextAt) { target += 1; nextAt = t + STEP_MS; }
        // Glide toward the target (critically damped feel)
        const d = target - pos;
        pos += d * Math.min(1, dt / 260);
        if (Math.abs(d) < 0.0005) pos = target;
        layout(t);
        if (visible && (!calm || pos !== target)) raf = requestAnimationFrame(frame);
    }
    const run = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const go = (to) => { target = to; nextAt = performance.now() + STEP_MS * 1.6; run(); };

    // Click: a card at the back comes forward; the front card opens large
    const onClick = (e) => {
        const c = e.target.closest('.rv-card'); if (!c) return;
        const i = cards.indexOf(c), k = wrap(i - pos);
        if (Math.abs(k) >= 0.5) return go(target + Math.round(k));
        openCard(c);
    };
    const onKey = (e) => {
        if (open && e.key === 'Escape') return closeCard();
        if (e.target.closest?.('.rv-card') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCard(e.target.closest('.rv-card')); }
    };
    // The large view: a copy of the card in a centred dialog over a dim veil
    const veil = document.createElement('div');
    veil.className = 'rv-veil';
    veil.innerHTML = '<div class="rv-big" role="dialog" aria-modal="true"><button type="button" class="rv-x" aria-label="×"><span class="material-icons-round">close</span></button><div class="rv-big-in"></div></div>';
    document.body.appendChild(veil);   // not inside the stage: its perspective would trap the fixed veil in the section
    function openCard(c) {
        open = c;
        veil.querySelector('.rv-big-in').innerHTML = c.querySelector('.rv-in').innerHTML;
        veil.classList.add('on');
        veil.querySelector('.rv-x').focus({ preventScroll: true });
    }
    function closeCard() { if (!open) return; const c = open; open = null; veil.classList.remove('on'); c.focus({ preventScroll: true }); nextAt = performance.now() + STEP_MS; run(); }
    veil.addEventListener('click', (e) => { if (e.target === veil || e.target.closest('.rv-x')) closeCard(); });

    const prev = stage.querySelector('[data-rv="-1"]'), next = stage.querySelector('[data-rv="1"]');
    const onPrev = () => go(Math.round(target) - 1), onNext = () => go(Math.round(target) + 1);
    prev?.addEventListener('click', onPrev); next?.addEventListener('click', onNext);
    const onEnter = () => { hover = true; }, onLeave = () => { hover = false; nextAt = performance.now() + STEP_MS * 0.6; };
    const scene = stage.querySelector('.rv-scene');
    scene.addEventListener('click', onClick);
    scene.addEventListener('pointerenter', onEnter); scene.addEventListener('pointerleave', onLeave);
    document.addEventListener('keydown', onKey);
    // Swipe on phones
    let sx = null;
    const onDown = (e) => { sx = e.clientX; }, onUp = (e) => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 40) go(Math.round(target) + (dx < 0 ? 1 : -1)); };
    scene.addEventListener('pointerdown', onDown); scene.addEventListener('pointerup', onUp);
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { last = performance.now(); nextAt = last + STEP_MS * 0.5; run(); } }, { threshold: 0.2 }) : null;
    io?.observe(stage);
    const onResize = () => layout(performance.now());
    addEventListener('resize', onResize);
    stage.classList.add('rv-ready');
    layout(performance.now()); run();

    return () => {
        cancelAnimationFrame(raf); io?.disconnect(); removeEventListener('resize', onResize);
        document.removeEventListener('keydown', onKey); veil.remove();
        scene.removeEventListener('click', onClick); prev?.removeEventListener('click', onPrev); next?.removeEventListener('click', onNext);
    };
}
