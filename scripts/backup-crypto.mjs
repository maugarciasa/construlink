import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

// Formato: "CLB1" | salt(16) | iv(12) | texto cifrado | tag GCM(16). Chave: scrypt da frase-senha.
const MAGIC = Buffer.from("CLB1");
const HEADER = MAGIC.length + 16 + 12;
const TAG = 16;
const key = (passphrase, salt) => scryptSync(passphrase, salt, 32);

function assertPassphrase(passphrase) {
  if (typeof passphrase !== "string" || passphrase.length < 16) throw new Error("A frase-senha do backup precisa de 16 caracteres ou mais.");
}

export async function encryptFile(source, target, passphrase) {
  assertPassphrase(passphrase);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(passphrase, salt), iv);
  const out = createWriteStream(target, { flags: "wx", mode: 0o600 });
  out.write(Buffer.concat([MAGIC, salt, iv]));
  await pipeline(createReadStream(source), cipher, out, { end: false });
  out.end(cipher.getAuthTag());
  await new Promise((resolve, reject) => out.on("finish", resolve).on("error", reject));
}

export async function decryptFile(source, target, passphrase) {
  assertPassphrase(passphrase);
  const { size } = await stat(source);
  if (size < HEADER + TAG) throw new Error("Arquivo cifrado curto demais.");
  const handle = await open(source, "r");
  try {
    const head = Buffer.alloc(HEADER);
    await handle.read(head, 0, HEADER, 0);
    if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Formato de backup desconhecido.");
    const tag = Buffer.alloc(TAG);
    await handle.read(tag, 0, TAG, size - TAG);
    const decipher = createDecipheriv("aes-256-gcm", key(passphrase, head.subarray(4, 20)), head.subarray(20, 32));
    decipher.setAuthTag(tag);
    await pipeline(
      createReadStream(source, { start: HEADER, end: size - TAG - 1 }),
      decipher,
      createWriteStream(target, { flags: "wx", mode: 0o600 }),
    );
  } finally {
    await handle.close();
  }
}
