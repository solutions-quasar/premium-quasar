/**
 * Solutions Quasar ERP — Unified WebRTC Dialer Service (Twilio CA + Telnyx US)
 * Works on smartphone browsers (iOS Safari / Android Chrome) and laptops.
 * - Canadian (+1) destinations → Twilio Voice SDK v2
 * - US (+1) destinations       → Telnyx WebRTC SDK v2 (automatic fallback to Twilio if unconfigured)
 */
import { auth } from '../firebase-config.js';
import { startCallRecording, uploadCallRecording } from './callRecorder.js?v=2';

const API_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:5000' : '';
const TWILIO_SDK_URL = 'https://cdn.jsdelivr.net/npm/@twilio/voice-sdk@2.12.1/dist/twilio.min.js';
const TELNYX_SDK_URL = 'https://cdn.jsdelivr.net/npm/@telnyx/webrtc@2/lib/bundle.js';

function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${src}"]`);
        if (existing) {
            if (existing.dataset.loaded === '1') return resolve();
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error(`Impossible de charger ${src}`)), { once: true });
            return;
        }
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => { s.dataset.loaded = '1'; resolve(); };
        s.onerror = () => reject(new Error(`Impossible de charger ${src}`));
        document.head.appendChild(s);
    });
}

async function ensureTwilioSdk() {
    if (window.Twilio?.Device) return;
    await loadScriptOnce(TWILIO_SDK_URL);
    if (!window.Twilio?.Device) throw new Error('SDK Twilio Voice non chargé dans le navigateur.');
}

async function ensureTelnyxSdk() {
    if (window.TelnyxWebRTC?.TelnyxRTC || window.TelnyxRTC) return true;
    try {
        await loadScriptOnce(TELNYX_SDK_URL);
        return Boolean(window.TelnyxWebRTC?.TelnyxRTC || window.TelnyxRTC);
    } catch (_) {
        return false;
    }
}

const CANADIAN_AREA_CODES = new Set([
    '204', '226', '236', '249', '250', '289', '306', '343', '365', '367', '368',
    '403', '416', '418', '428', '431', '437', '438', '450', '506', '514', '519',
    '548', '579', '581', '584', '587', '604', '613', '639', '647', '672', '683',
    '705', '709', '742', '753', '778', '780', '782', '807', '819', '825', '867',
    '873', '879', '902', '905'
]);
const TOLL_FREE_AREA_CODES = new Set(['800', '833', '844', '855', '866', '877', '888']);

let activeProvider = null; // 'twilio' | 'telnyx' | null
let twilioDevice = null;
let activeTwilioCall = null;
let telnyxClient = null;
let activeTelnyxCall = null;
let callStartTs = 0;
let muted = false;
// Call recording in the browser (both voices), uploaded to Firebase Storage when the call ends
let activeRecorder = null;
function beginRecording(enabled, streams) {
    if (!enabled || activeRecorder) return;
    activeRecorder = startCallRecording(streams);
}
/** Stops the recorder; resolves to { url, path, sizeKb } once uploaded, null when nothing was recorded */
function endRecording({ leadId, durationSec, provider }) {
    const r = activeRecorder;
    activeRecorder = null;
    if (!r) return null;
    return r.stop()
        .then(blob => (blob && durationSec >= 2 ? uploadCallRecording(blob, { leadId, durationSec, provider }) : null))
        .catch(e => { console.warn('[CallRecorder] upload failed:', e.message); return { error: e.message }; });
}

function toNorthAmericaE164(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    if (d.length === 10) return `+1${d}`;
    if (d.length === 11 && d.startsWith('1')) return `+${d}`;
    return String(phone || '').trim();
}

export function isCanadianPhone(phone) {
    const e164 = toNorthAmericaE164(phone);
    if (e164.startsWith('+1') && e164.length === 12) {
        const area = e164.slice(2, 5);
        if (TOLL_FREE_AREA_CODES.has(area)) return true; // Toll-free via Twilio
        return CANADIAN_AREA_CODES.has(area);
    }
    return true;
}

export function detectVoiceProvider(phone) {
    return isCanadianPhone(phone) ? 'twilio' : 'telnyx';
}

async function getAuthHeaders() {
    const token = await (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(localStorage.getItem('authToken')));
    return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchTwilioVoiceToken() {
    const res = await fetch(`${API_BASE}/api/seller/voice/token`, { headers: await getAuthHeaders() });
    const data = await res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
    if (!data.success || !data.token) throw new Error(data.error || 'Token Twilio Voice indisponible');
    return data.token;
}

async function fetchTelnyxVoiceToken(to, leadId) {
    const qs = new URLSearchParams({ to: String(to || ''), leadId: String(leadId || '') });
    const res = await fetch(`${API_BASE}/api/seller/voice/telnyx-token?${qs}`, { headers: await getAuthHeaders() });
    const data = await res.json().catch(() => ({ success: false, fallback: 'twilio', error: `HTTP ${res.status}` }));
    return { ok: res.ok && data.success && Boolean(data.token), data };
}

function ensureRemoteAudioElement() {
    let el = document.getElementById('quasar-telnyx-remote-audio');
    if (!el) {
        el = document.createElement('audio');
        el.id = 'quasar-telnyx-remote-audio';
        el.autoplay = true;
        el.setAttribute('playsinline', 'true');
        el.style.display = 'none';
        document.body.appendChild(el);
    }
    return el;
}

function cleanupTelnyx() {
    if (activeTelnyxCall) {
        try { activeTelnyxCall.hangup(); } catch (_) {}
        activeTelnyxCall = null;
    }
    if (telnyxClient) {
        try { telnyxClient.disconnect(); } catch (_) {}
        telnyxClient = null;
    }
}

function cleanupTwilio() {
    if (activeTwilioCall) {
        try { activeTwilioCall.disconnect(); } catch (_) {}
        activeTwilioCall = null;
    }
    if (twilioDevice) {
        try { twilioDevice.destroy(); } catch (_) {}
        twilioDevice = null;
    }
}

async function startTelnyxCall({ e164, leadId, record, tokenData, onStateChange, onEnded }) {
    const TelnyxRTC = window.TelnyxWebRTC?.TelnyxRTC || window.TelnyxRTC;
    if (!TelnyxRTC) {
        throw new Error('SDK Telnyx WebRTC non chargé dans le navigateur.');
    }

    cleanupTelnyx();
    cleanupTwilio();

    const audioEl = ensureRemoteAudioElement();
    activeProvider = 'telnyx';
    muted = false;
    callStartTs = 0;

    let ended = false;
    let callPlaced = false;

    const finish = (status, error = null) => {
        if (ended) return;
        ended = true;
        const dur = callStartTs ? Math.round((Date.now() - callStartTs) / 1000) : 0;
        const finalStatus = error ? 'error' : (dur > 0 ? 'completed' : status);
        activeTelnyxCall = null;
        activeProvider = null;
        muted = false;
        if (telnyxClient) {
            try { telnyxClient.disconnect(); } catch (_) {}
            telnyxClient = null;
        }
        const recording = endRecording({ leadId, durationSec: dur, provider: 'telnyx' });
        onStateChange?.(error ? 'error' : 'idle', error || (dur > 0 ? 'Appel terminé' : 'Appel non répondu'));
        onEnded?.({ durationSec: dur, status: finalStatus, provider: 'telnyx', recording, ...(error ? { error } : {}) });
    };

    const client = new TelnyxRTC({ login_token: tokenData.token });
    client.remoteElement = audioEl.id;
    telnyxClient = client;

    const callerTag = tokenData.callerLabel ? `Telnyx · ${tokenData.callerLabel}` : 'Telnyx US';

    client.on('telnyx.ready', () => {
        if (callPlaced || ended) return;
        callPlaced = true;
        try {
            onStateChange?.('ringing', `Sonnerie en cours (${callerTag})…`);
            const call = client.newCall({
                destinationNumber: e164,
                callerNumber: tokenData.callerNumber || '+18327436292',
                callerName: tokenData.callerName || 'Solutions Quasar',
                audio: true,
                video: false
            });
            activeTelnyxCall = call;
        } catch (err) {
            finish('error', err?.message || 'Erreur lors de la numérotation Telnyx');
        }
    });

    client.on('telnyx.notification', (notification) => {
        if (ended || notification?.type !== 'callUpdate' || !notification.call) return;
        const c = notification.call;
        activeTelnyxCall = c;
        const st = String(c.state || '').toLowerCase();
        if (st === 'trying' || st === 'requesting' || st === 'ringing' || st === 'early') {
            onStateChange?.('ringing', `Sonnerie en cours (${callerTag})…`);
        } else if (st === 'active') {
            if (!callStartTs) callStartTs = Date.now();
            beginRecording(record, [c.localStream, c.remoteStream]);
            onStateChange?.('connected', `En ligne (${callerTag})`);
        } else if (st === 'hangup' || st === 'destroy' || st === 'purge') {
            finish('no_answer');
        }
    });

    client.on('telnyx.error', (err) => {
        const msg = err?.message || err?.error?.message || 'Erreur WebRTC Telnyx';
        finish('error', msg);
    });

    client.connect();
    return client;
}

async function startTwilioCall({ to, leadId, record, onStateChange, onEnded }) {
    await ensureTwilioSdk();

    cleanupTelnyx();
    cleanupTwilio();

    const jwt = await fetchTwilioVoiceToken();
    twilioDevice = new window.Twilio.Device(jwt, {
        logLevel: 1,
        codecPreferences: ['opus', 'pcmu']
    });

    activeProvider = 'twilio';
    muted = false;
    callStartTs = 0;

    const call = await twilioDevice.connect({
        params: {
            To: String(to || ''),
            leadId: String(leadId || '')
        }
    });
    activeTwilioCall = call;

    call.on('ringing', () => onStateChange?.('ringing', 'Sonnerie en cours (Twilio)…'));
    call.on('accept', () => {
        callStartTs = Date.now();
        beginRecording(record, [call.getLocalStream?.(), call.getRemoteStream?.()]);
        onStateChange?.('connected', 'En ligne (Twilio)');
    });
    call.on('disconnect', () => {
        const dur = callStartTs ? Math.round((Date.now() - callStartTs) / 1000) : 0;
        activeTwilioCall = null;
        activeProvider = null;
        muted = false;
        const recording = endRecording({ leadId, durationSec: dur, provider: 'twilio' });
        onStateChange?.('idle', 'Appel terminé');
        onEnded?.({ durationSec: dur, status: dur > 0 ? 'completed' : 'no_answer', provider: 'twilio', recording });
    });
    call.on('cancel', () => {
        activeTwilioCall = null;
        activeProvider = null;
        muted = false;
        endRecording({ leadId, durationSec: 0, provider: 'twilio' });
        onStateChange?.('idle', 'Appel annulé');
        onEnded?.({ durationSec: 0, status: 'canceled', provider: 'twilio' });
    });
    call.on('error', (err) => {
        activeTwilioCall = null;
        activeProvider = null;
        muted = false;
        endRecording({ leadId, durationSec: 0, provider: 'twilio' });
        onStateChange?.('error', err?.message || 'Erreur audio');
        onEnded?.({ durationSec: 0, status: 'error', provider: 'twilio', error: err?.message });
    });

    return call;
}

export async function startWebRtcCall({ to, leadId, record = false, onStateChange, onEnded }) {
    const e164 = toNorthAmericaE164(to);
    const wantTelnyx = !isCanadianPhone(e164);

    if (wantTelnyx) {
        onStateChange?.('connecting', 'Connexion Telnyx US sécurisée…');
        const hasTelnyxSdk = await ensureTelnyxSdk();
        if (hasTelnyxSdk) {
            const { ok, data } = await fetchTelnyxVoiceToken(e164, leadId);
            if (ok) {
                return startTelnyxCall({ e164, leadId, record, tokenData: data, onStateChange, onEnded });
            }
            if (!data.fallback) {
                throw new Error(data.error || 'Appel Telnyx non autorisé.');
            }
            // Graceful fallback to Twilio if Telnyx WebRTC is not configured on backend
        }
    }

    onStateChange?.('connecting', 'Connexion Twilio sécurisée…');
    return startTwilioCall({ to: e164, leadId, record, onStateChange, onEnded });
}

export function hangupCall() {
    if (activeProvider === 'telnyx') {
        if (activeTelnyxCall) {
            try { activeTelnyxCall.hangup(); } catch (_) {}
        } else if (telnyxClient) {
            try { telnyxClient.disconnect(); } catch (_) {}
        }
        return;
    }
    if (activeTwilioCall) {
        try { activeTwilioCall.disconnect(); } catch (_) {}
    }
}

export function toggleMute() {
    if (activeProvider === 'telnyx' && activeTelnyxCall) {
        muted = !muted;
        try {
            if (muted) activeTelnyxCall.muteAudio();
            else activeTelnyxCall.unmuteAudio();
        } catch (_) {}
        return muted;
    }
    if (activeTwilioCall) {
        muted = !muted;
        try { activeTwilioCall.mute(muted); } catch (_) {}
        return muted;
    }
    return false;
}

export function sendDtmf(digit) {
    const d = String(digit);
    if (activeProvider === 'telnyx' && activeTelnyxCall) {
        try { activeTelnyxCall.dtmf(d); } catch (_) {}
        return;
    }
    if (activeTwilioCall) {
        try { activeTwilioCall.sendDigits(d); } catch (_) {}
    }
}

export function isCallActive() {
    return Boolean(activeTwilioCall || activeTelnyxCall || telnyxClient);
}

export function getActiveProvider() {
    return activeProvider;
}
