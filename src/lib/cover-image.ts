// The cover as a picture, for the files themselves. E-readers and file browsers
// need a real image, not SVG. Same artwork as the site, same fonts everywhere.
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderCoverSvg } from "./cover";
import type { BookData } from "./bookdata";

export const COVER_WIDTH = 1200;
export const COVER_HEIGHT = 1800;

export function fontFile(name: string): Buffer {
  return readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), "assets/fonts", name));
}

let ready: Promise<typeof import("@resvg/resvg-wasm")> | null = null;

function renderer() {
  ready ??= (async () => {
    const mod = await import("@resvg/resvg-wasm");
    await mod.initWasm(readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules/@resvg/resvg-wasm/index_bg.wasm")));
    return mod;
  })();
  return ready;
}

export async function renderCoverPng(book: BookData): Promise<Buffer> {
  const { Resvg } = await renderer();
  const svg = renderCoverSvg({
    title: book.officialTitle?.title || book.work.title,
    author: book.work.author,
    primaryGenre: book.work.primaryGenre ?? book.work.genres[0],
    width: COVER_WIDTH,
    height: COVER_HEIGHT,
  });
  const image = new Resvg(svg, {
    font: {
      fontBuffers: [fontFile("PTSerif_700Bold.ttf"), fontFile("OpenSans_600SemiBold.ttf"), fontFile("NotoSerif_700Bold.ttf")],
      defaultFontFamily: "PT Serif",
      serifFamily: "PT Serif",
      sansSerifFamily: "Open Sans",
    },
  }).render();
  try {
    return Buffer.from(image.asPng());
  } finally {
    image.free();
  }
}
