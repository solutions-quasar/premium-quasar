/**
 * Records a browser call (ERP softphone) without Twilio / Telnyx recording:
 * both voices (local microphone + remote party) are mixed in the browser, recorded with MediaRecorder,
 * then sent to the server, which keeps it in Firebase Storage (call_recordings/{leadId}/…).
 * Only works while the tab stays open until the call ends.
 */
import { auth } from '../firebase-config.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

export function canRecordCalls() {
    return typeof window.MediaRecorder === 'function' && (window.AudioContext || window.webkitAudioContext);
}

/**
 * Starts recording the mix of the given streams. Returns { stop(): Promise<Blob|null> } or null when impossible.
 */
export function startCallRecording(streams) {
    const list = (streams || []).filter(s => s && typeof s.getAudioTracks === 'function' && s.getAudioTracks().length);
    if (!canRecordCalls() || !list.length) return null;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        const dest = ctx.createMediaStreamDestination();
        // The recorder hears both parties; nothing is routed to the speakers (the SDK already plays the remote voice)
        const sources = list.map(s => { const src = ctx.createMediaStreamSource(s); src.connect(dest); return src; });
        const mimeType = MIME_CANDIDATES.find(m => MediaRecorder.isTypeSupported?.(m)) || '';
        const rec = new MediaRecorder(dest.stream, mimeType ? { mimeType, audioBitsPerSecond: 32000 } : undefined);
        const chunks = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.start(1000); // a chunk every second: little is lost if something goes wrong
        const startedAt = Date.now();
        let stopped = null;
        return {
            mimeType: rec.mimeType || mimeType || 'audio/webm',
            startedAt,
            stop() {
                if (stopped) return stopped;
                stopped = new Promise((resolve) => {
                    const done = () => {
                        sources.forEach(s => { try { s.disconnect(); } catch (_) {} });
                        ctx.close().catch(() => {});
                        resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null);
                    };
                    if (rec.state === 'inactive') return done();
                    rec.onstop = done;
                    try { rec.stop(); } catch (_) { done(); }
                });
                return stopped;
            }
        };
    } catch (e) {
        console.warn('[CallRecorder] cannot start:', e.message);
        return null;
    }
}

/** Sends a recording to the server, which checks the lead and keeps it in Firebase Storage; returns { url, path, sizeKb } */
export async function uploadCallRecording(blob, { leadId, durationSec = 0, provider = '' } = {}) {
    if (!blob || !blob.size || !leadId) return null;
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : (localStorage.getItem('authToken') || '');
    const qs = new URLSearchParams({ durationSec: String(durationSec), provider: String(provider) });
    const res = await fetch(`${API_BASE}/api/seller/leads/${encodeURIComponent(leadId)}/call-recording?${qs}`, {
        method: 'POST',
        headers: { 'Content-Type': (blob.type || 'audio/webm').split(';')[0], ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: blob
    });
    const data = await res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
    if (!data.success) throw new Error(data.error || `HTTP ${res.status}`);
    return { url: data.url, path: data.path, sizeKb: data.sizeKb };
}
