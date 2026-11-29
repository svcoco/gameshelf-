// Genera el ícono de la app (mipmaps adaptativos y legacy) y la pantalla de arranque a partir de un SVG.
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RES = 'android/app/src/main/res';
const BG = '#14110e';

const glyph = `
  <rect x="30" y="71" width="48" height="5.5" rx="1.6" fill="#5a3a22"/>
  <rect x="30" y="71" width="48" height="1.4" fill="#d9a066" opacity=".8"/>
  <g>
    <rect x="33" y="41" width="9" height="30" rx="1" fill="#14110e"/><rect x="33" y="41" width="9" height="5" rx="1" fill="#14110e" opacity=".0"/>
    <rect x="44" y="31" width="9" height="40" rx="1" fill="#2a1a0d"/>
    <rect x="55" y="45" width="9" height="26" rx="1" fill="#14110e"/>
    <g transform="rotate(14 72 71)"><rect x="66.5" y="37" width="9" height="34" rx="1" fill="#3a2414"/></g>
    <rect x="33" y="41" width="9" height="4.5" fill="#fff" opacity=".85"/>
    <rect x="44" y="31" width="9" height="4.5" fill="#fff" opacity=".85"/>
    <rect x="55" y="45" width="9" height="4.5" fill="#fff" opacity=".85"/>
  </g>`;

const fg = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108">${glyph}</svg>`);

const legacy = (size, round) => {
  const r = round ? size / 2 : size * 0.22;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc25a"/><stop offset="1" stop-color="#ff8a3d"/></linearGradient>
    <clipPath id="c"><rect width="108" height="108" rx="${(r / size) * 108}"/></clipPath></defs>
    <g clip-path="url(#c)"><rect width="108" height="108" fill="url(#g)"/><g transform="translate(54 54) scale(1.18) translate(-54 -54)">${glyph}</g></g></svg>`);
};

const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const dir = join(RES, `mipmap-${d}`);
  mkdirSync(dir, { recursive: true });
  await sharp(fg(Math.round(108 * k))).png().toFile(join(dir, 'ic_launcher_foreground.png'));
  await sharp(legacy(Math.round(48 * k), false)).png().toFile(join(dir, 'ic_launcher.png'));
  await sharp(legacy(Math.round(48 * k), true)).png().toFile(join(dir, 'ic_launcher_round.png'));
}
writeFileSync(
  join(RES, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFB23E</color>\n</resources>\n`
);

// Pantalla de arranque: fondo oscuro con el logo al centro.
const splash = async (w, h, out) => {
  const s = Math.round(Math.min(w, h) * 0.3);
  const logo = await sharp(legacy(s, false)).png().toBuffer();
  await sharp({ create: { width: w, height: h, channels: 3, background: BG } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(out);
};
const port = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
for (const [d, [w, h]] of Object.entries(port)) {
  await splash(w, h, join(RES, `drawable-port-${d}`, 'splash.png'));
  await splash(h, w, join(RES, `drawable-land-${d}`, 'splash.png'));
}
await splash(480, 800, join(RES, 'drawable', 'splash.png'));
console.log('Íconos y splash generados');
