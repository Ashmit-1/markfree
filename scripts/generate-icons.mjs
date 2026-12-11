// Regenerates the app icons in public/ from the MarkFree logo definition.
// Usage: npm run icons
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ACCENT = "#a3e635";

const GLYPH = `
  <g fill="none" stroke="#ffffff" stroke-width="44" stroke-linecap="round" stroke-linejoin="round">
    <path d="M96 340 L96 180 L216 310 L336 180 L336 340"/>
  </g>
  <g fill="none" stroke="${ACCENT}" stroke-width="44" stroke-linecap="round" stroke-linejoin="round">
    <path d="M404 180 V340"/>
    <path d="M364 300 L404 340 L444 300"/>
  </g>`;

const BG = `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#24262e"/>
      <stop offset="1" stop-color="#121318"/>
    </linearGradient>
  </defs>`;

const tile = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  ${BG}
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  ${GLYPH}
</svg>`;

// Full-bleed background with the glyph inside the maskable safe zone.
const bleed = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  ${BG}
  <rect width="512" height="512" fill="url(#g)"/>
  <g transform="translate(256 256) scale(0.72) translate(-256 -256)">
    ${GLYPH}
  </g>
</svg>`;

const pngTargets = [
  { file: "public/pwa-192x192.png", size: 192, svg: tile },
  { file: "public/pwa-512x512.png", size: 512, svg: tile },
  { file: "public/pwa-maskable-512x512.png", size: 512, svg: bleed },
  { file: "public/apple-touch-icon.png", size: 180, svg: bleed },
];

for (const { file, size, svg } of pngTargets) {
  const target = join(ROOT, file);
  await mkdir(dirname(target), { recursive: true });
  await sharp(Buffer.from(svg(size))).resize(size, size).png().toFile(target);
  console.log(`wrote ${file} (${size}x${size})`);
}

await writeFile(join(ROOT, "public/favicon.svg"), `${tile(64).trim()}\n`);
console.log("wrote public/favicon.svg");
