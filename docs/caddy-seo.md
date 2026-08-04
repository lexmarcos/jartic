# SEO na camada de proxy

O `jartic.pro` é servido pelo Caddy compartilhado do repositório
**`vps-infra`** (`/opt/proxy` na VPS) — não há nginx no caminho público. Este
arquivo registra o que o SEO depende de lá, para que ninguém precise
redescobrir isso ao mexer no proxy.

## O que já estava pronto

O Caddyfile do `vps-infra` aplica, em todos os domínios:

- `encode zstd gzip` — compressão;
- snippet `security_headers`: HSTS, `X-Content-Type-Options: nosniff` e
  `Referrer-Policy: strict-origin-when-cross-origin`;
- HTTP → HTTPS automático (padrão do Caddy).

Cache não precisa de nada no Caddy: o nginx **dentro do container** do
frontend já marca `/assets/*` como `immutable` e o resto como `no-cache` —
o que inclui `robots.txt` e `sitemap.xml`, que devem mesmo ser revalidados.

## O que foi adicionado (host canônico)

`www.jartic.pro` existe no DNS como CNAME do apex, mas não tinha bloco no
Caddy — resultado: erro de TLS para quem digitava `www`. O `vps-infra` ganhou:

```caddy
www.{$JARTIC_DOMAIN} {
	import security_headers

	redir https://{$JARTIC_DOMAIN}{uri} permanent
}
```

O `301` conserta a entrada quebrada e concentra o sinal de SEO em
`https://jartic.pro/` — a mesma URL declarada no `<link rel="canonical">` do
`apps/web/index.html`. Se o DNS de `www` sair do ar, o bloco deve sair junto,
senão o Caddy fica tentando emitir certificado para um host que não resolve.

## Verificação pós-deploy

```bash
# Deve responder 301 para https://jartic.pro/
curl -sS -o /dev/null -w "%{http_code} -> %{redirect_url}\n" https://www.jartic.pro/

curl -I https://jartic.pro/robots.txt   # 200, cita o sitemap
curl -I https://jartic.pro/sitemap.xml  # 200
curl -I https://jartic.pro/             # HSTS, nosniff, Referrer-Policy
```

Validar o Caddyfile antes de subir (mesma imagem da produção):

```bash
cd ../vps-infra && docker run --rm \
  -e CADDY_EMAIL=a@b.com -e STOCKSHIFT_DOMAIN=x -e EIGHTDISC_DOMAIN=x \
  -e N8N_DOMAIN=x -e CONCURSOGPT_DOMAIN=x -e JARTIC_DOMAIN=jartic.pro \
  -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" \
  caddy:2.8-alpine caddy validate --config /etc/caddy/Caddyfile
```

## Google Search Console

1. Adicione `https://jartic.pro/` como property (prefixo de URL).
2. Envie `https://jartic.pro/sitemap.xml` em *Sitemaps*.
3. Em *Verificação de URLs*, peça a indexação de `https://jartic.pro/`.
