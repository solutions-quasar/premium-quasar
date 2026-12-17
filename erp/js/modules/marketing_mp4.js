/**
 * Marketing › frame-exact MP4 export (WebCodecs). Each frame i is drawn at exactly t = i / fps and encoded in H.264,
 * the sound (already rendered offline into an AudioBuffer) is encoded in AAC, and both go into one MP4 written here
 * (ftyp, moov with the sample tables, then mdat). Smooth whatever the screen or the machine load, faster than real time,
 * and the tab may be hidden. Browsers without WebCodecs (or without an H.264 / AAC encoder) get { unsupported: true }
 * and marketing.js records in real time as before.
 *   encodeMp4({ W, H, fps, seconds, draw(canvas, t), audio: AudioBuffer | null, progress(k) }) → Blob (video/mp4)
 */
// hand back to the page for a moment (a MessageChannel is not slowed down in a hidden tab, setTimeout is)
const breathe = () => new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
const VIDEO_CODECS =['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640033'];

export async function mp4Support(W, H, audio) {
    if (!window.VideoEncoder || !window.VideoFrame || (audio && (!window.AudioEncoder || !window.AudioData))) return null;
    let video = null;
    for (const codec of VIDEO_CODECS) {
        const cfg = { codec, width: W, height: H, bitrate: 10e6, framerate: 30, avc: { format: 'avc' } };
        try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) { video = cfg; break; } } catch (_) { }
    }
    if (!video) return null;
    let sound = null;
    if (audio) {
        const cfg = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 };
        try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) sound = cfg; } catch (_) { }
        if (!sound) return null;
    }
    return { video, sound };
}

export async function encodeMp4({ W, H, fps = 30, seconds, draw, audio = null, progress = () => { } }) {
    const support = await mp4Support(W, H, !!audio);
    if (!support) { const e = new Error('unsupported'); e.unsupported = true; throw e; }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;

    // ---- video ----
    const vchunks = []; let avcC = null, verr = null;
    const venc = new VideoEncoder({
        output: (chunk, meta) => { if (meta?.decoderConfig?.description && !avcC) avcC = new Uint8Array(meta.decoderConfig.description.slice ? meta.decoderConfig.description.slice(0) : meta.decoderConfig.description); const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); vchunks.push({ data: d, ts: chunk.timestamp, key: chunk.type === 'key' }); },
        error: (e) => { verr = e; }
    });
    venc.configure({ ...support.video, framerate: fps });
    const N = Math.max(1, Math.round(seconds * fps));
    for (let i = 0; i < N; i++) {
        if (verr) throw verr;
        draw(cv, i / fps);
        const frame = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
        venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        frame.close();
        while (venc.encodeQueueSize > 6) await ('ondequeue' in venc ? new Promise(r => venc.addEventListener('dequeue', r, { once: true })) : breathe());
        if (i % 6 === 0) { progress(i / N * (audio ? .9 : 1)); await breathe(); }
    }
    await venc.flush(); venc.close();
    if (verr) throw verr;
    if (!avcC) throw new Error('H.264 : configuration du décodeur absente.');

    // ---- audio ----
    let achunks = [], asc = null;
    if (audio) {
        let aerr = null;
        const aenc = new AudioEncoder({
            output: (chunk, meta) => { if (meta?.decoderConfig?.description && !asc) asc = new Uint8Array(meta.decoderConfig.description.slice ? meta.decoderConfig.description.slice(0) : meta.decoderConfig.description); const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); achunks.push({ data: d, ts: chunk.timestamp }); },
            error: (e) => { aerr = e; }
        });
        aenc.configure(support.sound);
        const sr = 48000, len = Math.min(audio.length, Math.ceil(seconds * sr)), L = audio.getChannelData(0), R = audio.numberOfChannels > 1 ? audio.getChannelData(1) : L;
        for (let at = 0; at < len; at += 4800) {
            const n = Math.min(4800, len - at), data = new Float32Array(n * 2);
            data.set(L.subarray(at, at + n), 0); data.set(R.subarray(at, at + n), n);
            const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(at * 1e6 / sr), data });
            aenc.encode(ad); ad.close();
            if (aerr) throw aerr;
        }
        await aenc.flush(); aenc.close();
        if (aerr) throw aerr;
        if (!asc) asc = new Uint8Array([0x11, 0x90]);   // AAC-LC, 48 kHz, stereo
    }
    progress(1);
    return new Blob([mux({ W, H, fps, vchunks, avcC, achunks, asc, seconds })], { type: 'video/mp4' });
}

// ---------- the MP4 file ----------
function mux({ W, H, fps, vchunks, avcC, achunks, asc, seconds }) {
    const VTS = fps * 1000, VD = 1000, ATS = 48000, AD = 1024;
    const vbytes = vchunks.reduce((s, c) => s + c.data.length, 0), abytes = achunks.reduce((s, c) => s + c.data.length, 0);
    // decode order = output order; presentation times from the timestamps (B-frames → ctts)
    const pts = vchunks.map(c => Math.round(c.ts * VTS / 1e6));
    const offs = pts.map((p, i) => p - i * VD), reordered = offs.some(o => o !== 0);
    const ms = Math.round(seconds * 1000);
    const build = (vOff, aOff) => {
        const vtrak = trak(1, ms, { video: true, W, H }, mdia(VTS, vchunks.length * VD, 'vide', box('vmhd', fullbox(0, 1), u16(0), u16(0), u16(0), u16(0)),
            stbl(box('stsd', fullbox(0, 0), u32(1), avc1(W, H, avcC)),
                stts([[vchunks.length, VD]]),
                box('stss', fullbox(0, 0), u32(vchunks.filter(c => c.key).length), ...vchunks.map((c, i) => c.key ? u32(i + 1) : null).filter(Boolean)),
                reordered ? box('ctts', fullbox(1, 0), u32(offs.length), ...offs.flatMap(o => [u32(1), i32(o)])) : null,
                stsc(vchunks.length), stsz(vchunks), box('stco', fullbox(0, 0), u32(1), u32(vOff)))));
        const atrak = achunks.length ? trak(2, ms, { video: false }, mdia(ATS, achunks.length * AD, 'soun', box('smhd', fullbox(0, 0), u16(0), u16(0)),
            stbl(box('stsd', fullbox(0, 0), u32(1), mp4a(asc)), stts([[achunks.length, AD]]), stsc(achunks.length), stsz(achunks), box('stco', fullbox(0, 0), u32(1), u32(aOff))))) : null;
        return box('moov', mvhd(ms, achunks.length ? 3 : 2), vtrak, atrak);
    };
    const ftyp = box('ftyp', str('isom'), u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41'));
    const size = build(0, 0).length, start = ftyp.length + size + 8;
    const moov = build(start, start + vbytes);
    const mdatHead = cat(u32(8 + vbytes + abytes), str('mdat'));
    return cat(ftyp, moov, mdatHead, ...vchunks.map(c => c.data), ...achunks.map(c => c.data));
}

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
function mvhd(ms, next) { return box('mvhd', fullbox(0, 0), u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), u16(0), u32(0), u32(0), ...MATRIX.map(u32), ...Array(6).fill(0).map(u32), u32(next)); }
function trak(id, ms, { video, W = 0, H = 0 }, mdiaBox) {
    return box('trak', box('tkhd', fullbox(0, 3), u32(0), u32(0), u32(id), u32(0), u32(ms), u32(0), u32(0), u16(0), u16(0), u16(video ? 0 : 0x100), u16(0), ...MATRIX.map(u32), u32(W * 0x10000), u32(H * 0x10000)), mdiaBox);
}
function mdia(ts, dur, type, mhd, stblBox) {
    return box('mdia', box('mdhd', fullbox(0, 0), u32(0), u32(0), u32(ts), u32(dur), u16(0x55c4), u16(0)),
        box('hdlr', fullbox(0, 0), u32(0), str(type), u32(0), u32(0), u32(0), str(type === 'vide' ? 'VideoHandler\0' : 'SoundHandler\0')),
        box('minf', mhd, box('dinf', box('dref', fullbox(0, 0), u32(1), box('url ', fullbox(0, 1)))), stblBox));
}
function stbl(...b) { return box('stbl', ...b.filter(Boolean)); }
function stts(runs) { return box('stts', fullbox(0, 0), u32(runs.length), ...runs.flatMap(([n, d]) => [u32(n), u32(d)])); }
function stsc(n) { return box('stsc', fullbox(0, 0), u32(1), u32(1), u32(n), u32(1)); }
function stsz(chunks) { return box('stsz', fullbox(0, 0), u32(0), u32(chunks.length), ...chunks.map(c => u32(c.data.length))); }
function avc1(W, H, avcC) {
    const name = new Uint8Array(32);
    return box('avc1', new Uint8Array(6), u16(1), u16(0), u16(0), new Uint8Array(12), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), name, u16(0x18), u16(0xffff), box('avcC', avcC));
}
function mp4a(asc) {
    const desc = (tag, ...b) => { const body = cat(...b); return cat(new Uint8Array([tag, body.length]), body); };
    const es = desc(3, u16(1), new Uint8Array([0]),
        desc(4, new Uint8Array([0x40, 0x15, 0, 0, 0]), u32(192000), u32(192000), desc(5, asc)),
        desc(6, new Uint8Array([2])));
    return box('mp4a', new Uint8Array(6), u16(1), new Uint8Array(8), u16(2), u16(16), u16(0), u16(0), u32(48000 * 0x10000), box('esds', fullbox(0, 0), es));
}

// ---------- bytes ----------
function u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0); return b; }
function i32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v); return b; }
function u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); return b; }
function str(s) { return new Uint8Array([...s].map(c => c.charCodeAt(0))); }
function fullbox(version, flags) { return new Uint8Array([version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]); }
function cat(...parts) { parts = parts.filter(Boolean); const n = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; }
function box(type, ...payload) { const body = cat(...payload); return cat(u32(8 + body.length), str(type), body); }
