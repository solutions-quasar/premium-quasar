/**
 * Solutions Quasar ERP — Twilio Voice WebRTC Dialer Service
 * Works on smartphone browsers (iOS Safari / Android Chrome) and laptops via Twilio Voice SDK v2.
 */
import { auth } from '../firebase-config.js';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';

let device = null;
let activeCall = null;
let callStartTs = 0;
let muted = false;

async function fetchVoiceToken() {
    const token = await (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(localStorage.getItem('authToken')));
    const res = await fetch(`${API_BASE}/api/seller/voice/token`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) }
    });
    const data = await res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
    if (!data.success || !data.token) throw new Error(data.error || 'Token Twilio Voice indisponible');
    return data.token;
}

export async function startWebRtcCall({ to, leadId, onStateChange, onEnded }) {
    if (!window.Twilio?.Device) {
        throw new Error('SDK Twilio Voice non chargé dans le navigateur.');
    }
    if (activeCall) {
        try { activeCall.disconnect(); } catch (_) {}
        activeCall = null;
    }

    onStateChange?.('connecting', 'Connexion audio sécurisée…');
    const jwt = await fetchVoiceToken();

    if (device) {
        try { device.destroy(); } catch (_) {}
        device = null;
    }

    device = new window.Twilio.Device(jwt, {
        logLevel: 1,
        codecPreferences: ['opus', 'pcmu']
    });

    muted = false;
    callStartTs = 0;

    const call = await device.connect({
        params: {
            To: String(to || ''),
            leadId: String(leadId || '')
        }
    });
    activeCall = call;

    call.on('ringing', () => onStateChange?.('ringing', 'Sonnerie en cours…'));
    call.on('accept', () => {
        callStartTs = Date.now();
        onStateChange?.('connected', 'En ligne');
    });
    call.on('disconnect', () => {
        const dur = callStartTs ? Math.round((Date.now() - callStartTs) / 1000) : 0;
        activeCall = null;
        muted = false;
        onStateChange?.('idle', 'Appel terminé');
        onEnded?.({ durationSec: dur, status: dur > 0 ? 'completed' : 'no_answer' });
    });
    call.on('cancel', () => {
        activeCall = null;
        muted = false;
        onStateChange?.('idle', 'Appel annulé');
        onEnded?.({ durationSec: 0, status: 'canceled' });
    });
    call.on('error', (err) => {
        activeCall = null;
        muted = false;
        onStateChange?.('error', err?.message || 'Erreur audio');
        onEnded?.({ durationSec: 0, status: 'error', error: err?.message });
    });

    return call;
}

export function hangupCall() {
    if (activeCall) {
        try { activeCall.disconnect(); } catch (_) {}
    }
}

export function toggleMute() {
    if (!activeCall) return false;
    muted = !muted;
    try { activeCall.mute(muted); } catch (_) {}
    return muted;
}

export function sendDtmf(digit) {
    if (!activeCall) return;
    try { activeCall.sendDigits(String(digit)); } catch (_) {}
}

export function isCallActive() {
    return Boolean(activeCall);
}
