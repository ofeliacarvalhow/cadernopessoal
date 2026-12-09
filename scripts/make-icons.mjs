// Gera os ícones do MIRAVISION (aba e instalação no celular) a partir de SVG desenhado aqui.
// TV de tubo com volume, tela curva e o letreiro na tela; em 16 e 32 px, só um M.
// Uso: node scripts/make-icons.mjs   (precisa do sharp, que já é dependência do projeto)

import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = new URL("../public/icons/", import.meta.url);
mkdirSync(OUT, { recursive: true });

// ───── letras condensadas e altas (desenho próprio, traço reto) ─────
// cada letra: caixa 34 x 100, traço centrado; largura do traço em unidades da letra
const W = 34;
const L = {
  M: "M0,100 V0 L17,62 L34,0 V100",
  // M do ícone pequeno: o vão do meio desce mais, para não parecer um H
  m: "M0,100 V0 L17,96 L34,0 V100",
  I: "M17,0 V100",
  R: "M0,100 V0 H21 Q34,0 34,13 V35 Q34,48 21,48 H0 M17,48 L34,100",
  A: "M0,100 L13.5,0 H20.5 L34,100 M5.5,66 H28.5",
  V: "M0,0 L17,100 L34,0",
  S: "M34,15 Q34,0 19,0 H15 Q0,0 0,15 V33 Q0,47 15,48.5 H19 Q34,50 34,65 V85 Q34,100 19,100 H15 Q0,100 0,85",
  O: "M15,0 H19 Q34,0 34,15 V85 Q34,100 19,100 H15 Q0,100 0,85 V15 Q0,0 15,0 Z",
  N: "M0,100 V0 L34,100 V0",
};

/** palavra como caminhos, centrada em (cx, cy), altura h */
function word(text, cx, cy, h, stroke, gap = 9, maxW = Infinity) {
  const sw = stroke; // em unidades da letra
  const adv = (ch) => (ch === "I" ? sw + 0 : ch === "m" ? W * 1.5 : W) + gap;
  const total = [...text].reduce((a, ch) => a + adv(ch), -gap);
  const s = Math.min(h / 100, maxW / total);
  let x = -total / 2;
  const parts = [];
  for (const ch of text) {
    const dx = ch === "I" ? x - 17 + sw / 2 : x;
    const wide = ch === "m" ? ` scale(1.5 1)` : "";
    parts.push(`<path d="${L[ch]}" transform="translate(${dx} 0)${wide}"/>`);
    x += adv(ch);
  }
  // achatada de leve: escala vertical 0,9
  return `<g transform="translate(${cx} ${cy}) scale(${s} ${s * 0.9}) translate(0 -50)" fill="none" stroke-width="${sw}" stroke-linejoin="miter" stroke-linecap="butt" stroke-miterlimit="3">${parts.join("")}</g>`;
}

function defs(id) {
  return `
  <defs>
    <linearGradient id="${id}cab" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5a5b61"/>
      <stop offset="0.06" stop-color="#3e3f44"/>
      <stop offset="0.5" stop-color="#2c2d31"/>
      <stop offset="0.92" stop-color="#202124"/>
      <stop offset="1" stop-color="#141517"/>
    </linearGradient>
    <linearGradient id="${id}side" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0.16"/>
      <stop offset="0.06" stop-color="#fff" stop-opacity="0"/>
      <stop offset="0.94" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.45"/>
    </linearGradient>
    <linearGradient id="${id}rec" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#050506"/>
      <stop offset="0.45" stop-color="#17181b"/>
      <stop offset="1" stop-color="#34353a"/>
    </linearGradient>
    <radialGradient id="${id}scr" cx="0.5" cy="0.45" r="0.7">
      <stop offset="0" stop-color="#16408f"/>
      <stop offset="0.5" stop-color="#0a1d4f"/>
      <stop offset="1" stop-color="#030816"/>
    </radialGradient>
    <radialGradient id="${id}vig" cx="0.5" cy="0.5" r="0.62">
      <stop offset="0.62" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.75"/>
    </radialGradient>
    <radialGradient id="${id}refl" cx="0.3" cy="0.12" r="0.45">
      <stop offset="0" stop-color="#fff" stop-opacity="0.26"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${id}ink" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
      <stop offset="0" stop-color="#9be6ff"/>
      <stop offset="0.45" stop-color="#34b9ff"/>
      <stop offset="1" stop-color="#1673e6"/>
    </linearGradient>
    <pattern id="${id}scan" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="1.3" fill="#000" fill-opacity="0.38"/>
    </pattern>
    <filter id="${id}glow" x="-30%" y="-60%" width="160%" height="220%">
      <feGaussianBlur stdDeviation="6" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="${id}grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
      <feColorMatrix in="n" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.09 0"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <filter id="${id}shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="10"/>
      <feOffset dy="10"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.55"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>`;
}

/**
 * A TV inteira em 512 x 512. small = versão para 16/32 px (traços grossos e um M).
 * bg = cor de fundo (null = transparente).
 */
function tv({ small = false, bg = null, scale = 1 } = {}) {
  const id = small ? "s" : "b";
  // gabinete ocupando quase todo o quadro
  const cx = 256;
  const bw = 492 * scale;
  const bh = (small ? 440 : 452) * scale;
  const x0 = cx - bw / 2;
  const y0 = 256 - bh / 2 - (small ? 0 : 6 * scale);
  const r = 26 * scale;
  const side = 16 * scale; // borda lateral
  const top = 18 * scale;
  const panel = (small ? 64 : 92) * scale; // faixa de controles embaixo
  const rim = 13 * scale;
  const sx = x0 + side + rim;
  const sy = y0 + top + rim;
  const sw = bw - 2 * (side + rim);
  const sh = bh - top - panel - 2 * rim;
  const sr = (small ? 26 : 34) * scale;
  const footH = 12 * scale;

  const screenText = small
    ? word("m", cx, sy + sh / 2 + 6 * scale, sh * 0.86, 9, 0)
    : word("MIRAVISION", cx, sy + sh / 2 + 2 * scale, sh * 0.62, 10, 6, sw * 0.84);

  const buttons = small
    ? ""
    : `
    <rect x="${cx + bw * 0.12}" y="${y0 + bh - panel * 0.6}" width="${bw * 0.2}" height="${7 * scale}" rx="2" fill="#0b0b0c"/>
    <rect x="${cx + bw * 0.12}" y="${y0 + bh - panel * 0.6 + 7 * scale}" width="${bw * 0.2}" height="${1.4 * scale}" fill="#fff" fill-opacity="0.12"/>
    ${[0, 1, 2]
      .map(
        (i) =>
          `<rect x="${cx + bw * 0.36 + i * 20 * scale}" y="${y0 + bh - panel * 0.64}" width="${14 * scale}" height="${10 * scale}" fill="${i === 2 ? "#3a1513" : "#2a2b2f"}" stroke="#0a0a0b"/>`,
      )
      .join("")}
    <circle cx="${cx + bw * 0.36 + 2 * 20 * scale + 7 * scale}" cy="${y0 + bh - panel * 0.64 + 5 * scale}" r="${2.4 * scale}" fill="#ff4a40"/>
    <text x="${x0 + side + 8 * scale}" y="${y0 + bh - panel * 0.42}" font-family="Arial Narrow, Arial, sans-serif" font-size="${15 * scale}" letter-spacing="2" fill="#8e8f95">MIRAVISION</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  ${defs(id)}
  ${bg ? `<rect width="512" height="512" fill="${bg}"/>` : ""}
  <g filter="url(#${id}shadow)">
    <!-- pé -->
    <rect x="${x0 + bw * 0.07}" y="${y0 + bh - 4 * scale}" width="${bw * 0.86}" height="${footH}" rx="3" fill="#121214"/>
    <!-- gabinete com volume -->
    <rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="${r}" fill="url(#${id}cab)"/>
    <rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="${r}" fill="url(#${id}side)"/>
    <rect x="${x0}" y="${y0}" width="${bw}" height="${bh}" rx="${r}" fill="#000" filter="url(#${id}grain)"/>
    <!-- aresta de cima acesa, de baixo escura -->
    <path d="M${x0 + r},${y0 + 1.5} H${x0 + bw - r}" stroke="#fff" stroke-opacity="0.28" stroke-width="${2.2 * scale}"/>
    <path d="M${x0 + r},${y0 + bh - 1.5} H${x0 + bw - r}" stroke="#000" stroke-opacity="0.7" stroke-width="${3 * scale}"/>
    <!-- moldura funda até a tela -->
    <rect x="${sx - rim}" y="${sy - rim}" width="${sw + 2 * rim}" height="${sh + 2 * rim}" rx="${sr + rim * 0.8}" fill="url(#${id}rec)"/>
    <rect x="${sx - rim}" y="${sy - rim}" width="${sw + 2 * rim}" height="${sh + 2 * rim}" rx="${sr + rim * 0.8}" fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="1.2"/>
    <!-- tela curva -->
    <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="${sr}" fill="url(#${id}scr)"/>
    <g stroke="url(#${id}ink)" filter="url(#${id}glow)">${screenText}</g>
    ${small ? "" : `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="${sr}" fill="url(#${id}scan)"/>`}
    <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="${sr}" fill="url(#${id}vig)"/>
    <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="${sr}" fill="url(#${id}refl)"/>
    <rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="${sr}" fill="none" stroke="#000" stroke-width="${2.5 * scale}"/>
    <!-- faixa de controles com o filete dourado -->
    <path d="M${x0 + side},${y0 + bh - panel + 6 * scale} H${x0 + bw - side}" stroke="#c8a860" stroke-opacity="0.55" stroke-width="${small ? 4 : 1.6 * scale}"/>
    ${buttons}
  </g>
</svg>`;
}

const out = async (name, svg, size) => {
  const buf = await sharp(Buffer.from(svg), { density: 144 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(new URL(name, OUT), buf);
  console.log(name, size, buf.length, "bytes");
};

const big = tv();
const small = tv({ small: true });
writeFileSync(new URL("miravision-tv.svg", OUT), big);
await out("icon-16.png", small, 16);
await out("icon-32.png", small, 32);
await out("icon-192.png", big, 192);
await out("icon-512.png", big, 512);
// iPhone/iPad: o sistema arredonda os cantos e põe preto no transparente; fundo preto direto
await out("apple-touch-icon.png", tv({ bg: "#000", scale: 0.9 }), 180);
// Android "maskable": a TV dentro da área segura (80%) sobre preto
await out("icon-maskable-512.png", tv({ bg: "#000", scale: 0.76 }), 512);
