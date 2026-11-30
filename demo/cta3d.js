/**
 * "3D" main button (heroLook.cta = 'tilt'): the button has depth (a darker lower edge, a light on its top) and tilts
 * a few degrees with the page scroll — back when scrolling down, forward when scrolling up, more when scrolling fast —
 * then settles with a soft spring. On a computer it also leans slightly toward the mouse. The sheen follows the tilt.
 * Used by template-loader.js (hero button + menu bar button). Does nothing when the device asks for less motion,
 * unless force is true (preview pages).
 *
 * attachTilt(buttons, { force }) → detach()
 */
const MAX_X = 9, MAX_Y = 7;   // degrees

export function attachTilt(buttons, { force = false } = {}) {
    const list = [...buttons].filter(Boolean);
    if (!list.length) return () => { };
    if (!force && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => { };
    const st = list.map(el => ({ el, rx: 0, ry: 0, vx: 0, vy: 0, tx: 0, ty: 0, hover: false }));
    let lastY = scrollY, lastT = performance.now(), kick = 0, raf = 0;

    const onScroll = () => {
        if (scrollY === lastY) return;               // an event without movement must not cancel the push
        const now = performance.now(), dt = Math.max(16, now - lastT);
        const v = (scrollY - lastY) / dt;            // px per ms (+ = going down)
        // The strongest recent push wins (several events per frame on fast wheels)
        const k = Math.max(-1, Math.min(1, v / 2.2)); // ~2 px/ms = a fast flick
        kick = Math.abs(k) > Math.abs(kick) || Math.sign(k) !== Math.sign(kick) ? k : kick;
        lastY = scrollY; lastT = now;
        start();
    };
    const onMove = (s) => (e) => {
        const r = s.el.getBoundingClientRect();
        s.hover = true;
        s.ty = ((e.clientX - r.left) / r.width - 0.5) * 2 * MAX_Y;
        s.tx = -((e.clientY - r.top) / r.height - 0.5) * 2 * (MAX_X * 0.6);
        start();
    };
    const onLeave = (s) => () => { s.hover = false; s.ty = 0; start(); };

    function frame() {
        raf = 0;
        kick *= 0.9;                                 // the scroll push fades
        let moving = Math.abs(kick) > 0.002;
        for (const s of st) {
            const tx = s.hover ? s.tx : kick * MAX_X, ty = s.hover ? s.ty : 0;
            // Soft spring toward the target
            s.vx = (s.vx + (tx - s.rx) * 0.09) * 0.78; s.rx += s.vx;
            s.vy = (s.vy + (ty - s.ry) * 0.09) * 0.78; s.ry += s.vy;
            s.el.style.setProperty('--rx', `${s.rx.toFixed(2)}deg`);
            s.el.style.setProperty('--ry', `${s.ry.toFixed(2)}deg`);
            s.el.style.setProperty('--sheen', `${(50 + s.ry * 5 - s.rx * 3).toFixed(1)}%`);
            if (Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(tx - s.rx) + Math.abs(ty - s.ry) > 0.01) moving = true;
        }
        if (moving) start();
    }
    function start() { if (!raf) raf = requestAnimationFrame(frame); }

    const handlers = st.map(s => {
        s.el.classList.add('tilt3d');
        const m = onMove(s), l = onLeave(s);
        if (matchMedia('(hover: hover)').matches) { s.el.addEventListener('pointermove', m); s.el.addEventListener('pointerleave', l); }
        return [s.el, m, l];
    });
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
        removeEventListener('scroll', onScroll);
        handlers.forEach(([el, m, l]) => { el.removeEventListener('pointermove', m); el.removeEventListener('pointerleave', l); el.classList.remove('tilt3d'); });
        cancelAnimationFrame(raf);
    };
}
