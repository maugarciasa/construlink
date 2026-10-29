import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const width = 1200;
const height = 630;

const svgContent = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f8fafc" />
      <stop offset="100%" stop-color="#eaf0f4" />
    </linearGradient>
    <linearGradient id="cardBg" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="100%" stop-color="#fcfdfe" />
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="8" stdDeviation="16" flood-color="#000000" flood-opacity="0.08" />
    </filter>
  </defs>

  <!-- Background -->
  <rect width="${width}" height="${height}" fill="url(#bg)" />

  <!-- Main Card -->
  <rect x="60" y="50" width="1080" height="530" rx="28" fill="url(#cardBg)" stroke="#d8e0e5" stroke-width="2" filter="url(#shadow)" />

  <!-- Top accent bar -->
  <rect x="60" y="50" width="1080" height="8" rx="4" fill="#0071e3" />

  <!-- Title & Branding -->
  <g transform="translate(130, 160)">
    <!-- Brand header -->
    <text x="0" y="0" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="22" font-weight="700" fill="#0071e3" letter-spacing="2">CONSTRULINK</text>

    <!-- Headline -->
    <text x="0" y="65" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="56" font-weight="800" fill="#283a49" letter-spacing="-1">
      Cada gasto, no seu lugar.
    </text>

    <!-- Subtitle -->
    <text x="0" y="125" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="28" font-weight="500" fill="#686461">
      Controle pessoal de gastos, notas fiscais e orçamento de obras.
    </text>
  </g>

  <!-- Feature Pills -->
  <g transform="translate(130, 360)">
    <!-- Pill 1: IA -->
    <rect x="0" y="0" width="220" height="48" rx="24" fill="#eef5fc" stroke="#c8def4" stroke-width="1.5" />
    <text x="110" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#0071e3" text-anchor="middle">📄 Leitura de Nota por IA</text>

    <!-- Pill 2: Voz -->
    <rect x="235" y="0" width="200" height="48" rx="24" fill="#eef5fc" stroke="#c8def4" stroke-width="1.5" />
    <text x="335" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#0071e3" text-anchor="middle">🎙️ Lançamento por Voz</text>

    <!-- Pill 3: Diário -->
    <rect x="450" y="0" width="190" height="48" rx="24" fill="#eef5fc" stroke="#c8def4" stroke-width="1.5" />
    <text x="545" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#0071e3" text-anchor="middle">📸 Diário com Fotos</text>

    <!-- Pill 4: Relatórios -->
    <rect x="655" y="0" width="225" height="48" rx="24" fill="#eef5fc" stroke="#c8def4" stroke-width="1.5" />
    <text x="767" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#0071e3" text-anchor="middle">📊 Relatórios PDF &amp; Excel</text>
  </g>

  <!-- Footer Info -->
  <g transform="translate(130, 480)">
    <text x="0" y="24" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="600" fill="#283a49">construlink.nallon.com.br</text>
    <text x="880" y="24" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="500" fill="#86817d" text-anchor="end">Acompanhe sua construção com segurança</text>
  </g>
</svg>
`;

async function generate() {
  const logoBuffer = await fs.promises.readFile(path.resolve("public/icons/icon-192.png"));
  const resizedLogo = await sharp(logoBuffer).resize(100, 100).toBuffer();

  const svgBuffer = Buffer.from(svgContent);

  await sharp(svgBuffer)
    .composite([
      {
        input: resizedLogo,
        top: 105,
        left: 980,
      },
    ])
    .png({ quality: 90, compressionLevel: 8 })
    .toFile(path.resolve("public/og-image.png"));

  console.log("public/og-image.png successfully generated (1200x630)!");
}

generate().catch(console.error);
