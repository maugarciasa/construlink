# Habilitação de Compressão Brotli na VPS <host-de-producao>

Para reduzir em 15% a 25% o tráfego de scripts e estilos transferidos em produção.

## 1. Configuração Nginx (se aplicável)
Certifique-se de que o módulo `ngx_brotli` está carregado e configure em `/etc/nginx/conf.d/construlink.conf`:
```nginx
brotli on;
brotli_comp_level 6;
brotli_types text/plain text/css application/javascript application/json image/svg+xml application/manifest+json;
```
Recarregue o proxy:
`sudo nginx -t && sudo systemctl reload nginx`

## 2. Configuração Caddy (se aplicável)
No `Caddyfile`:
```caddy
construlink.nallon.com.br {
    encode zstd gzip br
    reverse_proxy 127.0.0.1:3000
}
```
Recarregue:
`sudo caddy reload`

## 3. Validação
Execute a partir de qualquer terminal com Node.js:
`node scripts/check-brotli.mjs https://construlink.nallon.com.br`
