import http from "node:http";
import https from "node:https";

const targetUrl = process.argv[2] || "https://construlink.nallon.com.br";
console.log(`Verificando suporte a Brotli em: ${targetUrl}`);

const client = targetUrl.startsWith("http://") ? http : https;

const req = client.get(
  targetUrl,
  {
    headers: {
      "Accept-Encoding": "br",
      "User-Agent": "Construlink-Performance-Check/1.0",
    },
  },
  (res) => {
    const encoding = res.headers["content-encoding"];
    console.log(`Status HTTP: ${res.statusCode}`);
    console.log(`Content-Encoding retornado: ${encoding || "nenhum (sem compressão)"}`);

    if (encoding === "br") {
      console.log("SUCESSO: Compressão Brotli ativa e funcionando!");
      process.exit(0);
    } else {
      console.warn("ALERTA: Servidor não respondeu com Brotli.");
      process.exit(1);
    }
  }
);

req.on("error", (err) => {
  console.error("Erro de conexão:", err.message);
  process.exit(2);
});
