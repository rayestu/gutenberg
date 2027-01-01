// Draws the site logo: the book cover template with the site's name as its title.
// Usage: bun scripts/logo.ts   (writes public/logo.png and the icons)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { COVER_CREAM, COVER_INK, getCoverGenreStyle } from "../src/lib/cover";

const root = path.resolve(import.meta.dirname, "..");
const band = getCoverGenreStyle("fiksi").band;
const W = 600;
const H = 900;

const cover = `
  <rect width="${W}" height="${H}" fill="${COVER_CREAM}"/>
  <rect width="${W}" height="120" fill="${band}"/>
  <rect x="24" y="146" width="552" height="730" fill="none" stroke="rgb(58,52,40)" stroke-opacity="0.55" stroke-width="5"/>
  <rect x="35" y="157" width="530" height="708" fill="none" stroke="rgb(58,52,40)" stroke-opacity="0.38" stroke-width="2.5"/>
  <g fill="${COVER_INK}" font-family="PT Serif" font-weight="700" font-size="150" text-anchor="middle">
    <text x="300" y="345">Buku</text><text x="300" y="503">Klasik</text><text x="300" y="661">Gratis</text>
  </g>
  <g stroke="${band}" stroke-width="5"><line x1="180" y1="765" x2="270" y2="765"/><line x1="330" y1="765" x2="420" y2="765"/></g>
  <polygon points="300,747 318,765 300,783 282,765" fill="${band}"/>`;

const upright = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${cover}</svg>`;
// Icons are square: the cover stands centred, on nothing or on a plain colour.
const square = (pad: number, bg?: string) => {
  const side = H + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}">${bg ? `<rect width="${side}" height="${side}" fill="${bg}"/>` : ""}<g transform="translate(${(side - W) / 2} ${pad})">${cover}</g></svg>`;
};

await initWasm(readFileSync(path.join(root, "node_modules/@resvg/resvg-wasm/index_bg.wasm")));
const font = { fontBuffers: [readFileSync(path.join(root, "assets/fonts/PTSerif_700Bold.ttf"))], defaultFontFamily: "PT Serif" };
const draw = (svg: string, width: number, file: string) =>
  writeFileSync(path.join(root, "public", file), new Resvg(svg, { font, fitTo: { mode: "width", value: width } }).render().asPng());

draw(upright, 1200, "logo.png");
draw(upright, 160, "logo-kecil.png");
draw(square(0), 96, "ikon.png");
draw(square(110, "#eceadf"), 180, "ikon-apple.png");
