import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

try {
  const envContent = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
  for (const line of envContent.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    let val = match[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) {
      process.env[match[1]] = val;
    }
  }
} catch {}

const { version } = JSON.parse(readFileSync(fileURLToPath(new URL("./package.json", import.meta.url)), "utf8"));

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // o pacote lança fora do bundle do servidor do Next; nos testes basta um módulo vazio
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only-stub.ts", import.meta.url)),
      "next/font/google": fileURLToPath(new URL("./tests/helpers/next-font-google-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      NEXT_PUBLIC_VERSAO: version,
    },
    coverage: { provider: "v8", include: ["src/lib/**", "src/modules/**/*.ts"], reporter: ["text-summary", "html", "json-summary"] },
  },
});
