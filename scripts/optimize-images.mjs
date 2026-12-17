import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve('d:/Antigravity projects/Premium-Quasar');
const OUT_DIR = path.join(ROOT, 'img');
const FFMPEG = path.join(ROOT, 'erp/backend/node_modules/ffmpeg-static/ffmpeg.exe');

fs.mkdirSync(OUT_DIR, { recursive: true });

const pngFiles = fs.readdirSync(ROOT).filter(f => f.endsWith('.png') && f !== 'logo_google_120.png');

function runFfmpeg(args) {
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...args], { stdio: 'pipe' });
}

function readWebpDims(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width: w, height: h };
  }
  if (chunk === 'VP8 ') {
    // keyframe header at byte 26
    const w = buf.readUInt16LE(26) & 0x3fff;
    const h = buf.readUInt16LE(28) & 0x3fff;
    return { width: w, height: h };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    const w = (bits & 0x3fff) + 1;
    const h = ((bits >> 14) & 0x3fff) + 1;
    return { width: w, height: h };
  }
  return null;
}

const manifest = {};
let totalBefore = 0;
let totalAfter = 0;

for (const file of pngFiles) {
  const src = path.join(ROOT, file);
  const base = file.replace(/\.png$/i, '');
  const srcBytes = fs.statSync(src).size;
  totalBefore += srcBytes;

  const isLogo = base === 'logo';
  const isHero = base === 'hero-desktop' || base.startsWith('hero_bg_');
  const mainMaxW = isLogo ? 240 : (isHero ? 1400 : 1000);
  const mainQ = isLogo ? 90 : (isHero ? 82 : 80);

  const outMain = path.join(OUT_DIR, `${base}.webp`);
  runFfmpeg([
    '-i', src,
    '-vf', `scale='min(${mainMaxW},iw)':-2:flags=lanczos`,
    '-c:v', 'libwebp',
    '-quality', String(mainQ),
    '-compression_level', '6',
    outMain
  ]);

  const dims = readWebpDims(outMain) || { width: mainMaxW, height: Math.round(mainMaxW * 0.6) };
  const mainBytes = fs.statSync(outMain).size;
  totalAfter += mainBytes;

  let smallPath = null;
  let smallDims = null;
  if (!isLogo && dims.width > 720) {
    const outSmall = path.join(OUT_DIR, `${base}-800.webp`);
    runFfmpeg([
      '-i', src,
      '-vf', `scale='min(760,iw)':-2:flags=lanczos`,
      '-c:v', 'libwebp',
      '-quality', '78',
      '-compression_level', '6',
      outSmall
    ]);
    smallPath = `/img/${base}-800.webp`;
    smallDims = readWebpDims(outSmall);
  }

  manifest[file] = {
    webp: `/img/${base}.webp`,
    webpSmall: smallPath,
    width: dims.width,
    height: dims.height,
    smallWidth: smallDims?.width || null,
    origKB: +(srcBytes / 1024).toFixed(1),
    webpKB: +(mainBytes / 1024).toFixed(1),
  };
}

fs.writeFileSync(path.join(ROOT, 'scripts/image-manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`OPTIMIZED ${pngFiles.length} PNGs: ${(totalBefore/1024/1024).toFixed(2)} MB -> ${(totalAfter/1024/1024).toFixed(2)} MB (${Math.round((1 - totalAfter/totalBefore)*100)}% reduction)`);
console.log(`hero-desktop: ${manifest['hero-desktop.png']?.origKB} KB -> ${manifest['hero-desktop.png']?.webpKB} KB (${manifest['hero-desktop.png']?.width}x${manifest['hero-desktop.png']?.height})`);
console.log(`logo: ${manifest['logo.png']?.origKB} KB -> ${manifest['logo.png']?.webpKB} KB (${manifest['logo.png']?.width}x${manifest['logo.png']?.height})`);
