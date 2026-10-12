import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "scripts/assets/icon-source.jpg");
const output = resolve(root, "public/icons");

// The source art ships with rounded corners baked in; crop a square inside them, centered on the house.
const crop = { left: 70, top: 62, width: 1100, height: 1100 };
const square = () => sharp(source).extract(crop).ensureAlpha();

await mkdir(output, { recursive: true });
for (const size of [180, 192, 512]) {
  await square().resize(size, size).png().toFile(resolve(output, `icon-${size}.png`));
}

// Multi-size ICO built from PNG entries (Vista+ format), served by Next as /favicon.ico.
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => square().resize(s, s).png().toBuffer()));
const header = Buffer.alloc(6);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = pngs.map((png, i) => {
  const entry = Buffer.alloc(16);
  entry[0] = sizes[i];
  entry[1] = sizes[i];
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += png.length;
  return entry;
});
await writeFile(resolve(root, "src/app/favicon.ico"), Buffer.concat([header, ...entries, ...pngs]));
