/** In-memory Firestore and Stripe, just enough for the invoice module (tests and local preview only). */
const clone = (v) => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
function fakeDb(seed = {}) {
    const data = clone(seed);
    const col = (n) => (data[n] = data[n] || {});
    const snap = (n, id) => ({ id, ref: ref(n, id), exists: !!col(n)[id], data: () => clone(col(n)[id]) });
    const ref = (n, id) => ({
        id, n, get: async () => snap(n, id),
        set: async (v, o) => { if (o?.merge && col(n)[id]) Object.assign(col(n)[id], clone(v)); else col(n)[id] = clone(v); }
    });
    const list = (n, ids) => { const docs = ids.map(id => snap(n, id)); return { docs, empty: !docs.length, size: docs.length }; };
    const collection = (n) => ({
        n, doc: (id) => ref(n, id), get: async () => list(n, Object.keys(col(n))),
        where: (k, _op, v) => { const q = { limit: () => q, get: async () => list(n, Object.keys(col(n)).filter(id => col(n)[id][k] === v)) }; return q; }
    });
    // Transactions run one after the other, writes applied at the end; a read after a write fails like the real one
    let queue = Promise.resolve();
    const runTransaction = (fn) => {
        const run = async () => {
            const writes = [];
            const out = await fn({
                get: (r) => { if (writes.length) throw new Error('read after write'); return r.get(); },
                set: (r, v, o) => { if (JSON.stringify(v).includes('undefined')) throw new Error('undefined'); for (const k in v) if (v[k] === undefined) throw new Error(`undefined field ${k}`); writes.push(() => r.set(v, o)); }
            });
            for (const w of writes) await w();
            return out;
        };
        const p = queue.then(run); queue = p.catch(() => { }); return p;
    };
    return { data, collection, runTransaction };
}
function fakeStripe(urlOf = (id) => `https://pay.test/${id}`) {
    const sessions = {};
    return {
        sessions, checkout: { sessions: {
            create: async (p) => { const id = `cs_${Object.keys(sessions).length + 1}`; const pd = p.line_items[0].price_data; return (sessions[id] = { id, url: urlOf(id, p), status: 'open', payment_method_types: p.payment_method_types, currency: pd.currency, amount_total: pd.unit_amount, metadata: p.metadata }); },
            retrieve: async (id) => sessions[id], expire: async (id) => { sessions[id].status = 'expired'; }
        } }
    };
}
module.exports = { fakeDb, fakeStripe };
