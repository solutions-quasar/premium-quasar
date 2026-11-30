/* Quasar client portal: browser notifications (works when the portal tab is closed). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch (_) { data = { title: event.data && event.data.text() }; }
    const title = data.title || 'Solutions Quasar';
    event.waitUntil((async () => {
        // The portal is open and visible: it shows its own pop-up, no system notification needed
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (wins.some(w => w.visibilityState === 'visible' && new URL(w.url).pathname.startsWith('/portal'))) return;
        await self.registration.showNotification(title, {
            body: data.body || '',
            tag: data.tag || 'quasar',
            renotify: true,
            icon: '/logo.png',
            badge: '/favicon.svg',
            data: { url: data.url || '/portal' }
        });
    })());
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = (event.notification.data && event.notification.data.url) || '/portal';
    event.waitUntil((async () => {
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const portal = wins.find(w => new URL(w.url).pathname.startsWith('/portal'));
        if (portal) { await portal.focus(); return portal.navigate(url).catch(() => portal.postMessage({ type: 'open', url })); }
        return self.clients.openWindow(url);
    })());
});
