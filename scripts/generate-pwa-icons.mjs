import { deflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "public/icons");
const foreground = [244, 244, 244, 255];
const background = [0, 113, 188, 255];

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function distanceFromSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const ratio = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + ratio * dx), y - (ay + ratio * dy));
}

function createIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const lines = [
    [0.22, 0.46, 0.50, 0.23], [0.50, 0.23, 0.78, 0.46],
    [0.29, 0.44, 0.29, 0.76], [0.71, 0.44, 0.71, 0.76],
    [0.29, 0.76, 0.71, 0.76], [0.44, 0.76, 0.44, 0.56],
    [0.44, 0.56, 0.56, 0.56], [0.56, 0.56, 0.56, 0.76],
  ];
  const radius = 0.023;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cx = (x + 0.5) / size;
      const cy = (y + 0.5) / size;
      let color = background;
      if (lines.some(([ax, ay, bx, by]) => distanceFromSegment(cx, cy, ax, ay, bx, by) <= radius)) color = foreground;
      if (Math.hypot(cx - 0.625, cy - 0.625) <= 0.022) color = foreground;
      const index = (y * size + x) * 4;
      rgba.set(color, index);
    }
  }

  const scanlines = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) rgba.copy(scanlines, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(scanlines, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

await mkdir(output, { recursive: true });
for (const size of [180, 192, 512]) {
  await writeFile(resolve(output, `icon-${size}.png`), createIcon(size));
}
