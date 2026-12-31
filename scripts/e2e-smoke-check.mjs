import fs from 'node:fs';
import path from 'node:path';

/**
 * NMW.1F.C.1142.7EA — Smoke check HTTP e de cabeçalhos E2E sem dependência de binário Playwright.
 * Verifica /health, /robots.txt, /sitemap.xml, cabeçalhos Helmet e disponibilidade dos PDFs de origem.
 */
const baseUrl = (process.env.E2E_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const requiredPdfs = [
  'public/assets/aistudio/relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf',
  'public/assets/aistudio/relatorio-updates-2026-12-30notmediawiki_95382b84.pdf',
  'public/assets/aistudio/notmediawiki_dcd91ea8.pdf',
];

async function run() {
  let failures = 0;
  const check = (label, ok, detail) => {
    console.log(`${ok ? '[OK]' : '[ERRO]'} ${label} — ${detail}`);
    if (!ok) failures += 1;
  };

  for (const rel of requiredPdfs) {
    const full = path.resolve(process.cwd(), rel);
    check(`PDF ${path.basename(rel)}`, fs.existsSync(full), fs.existsSync(full) ? 'Disponível.' : 'Ausente.');
  }

  for (const route of ['/health', '/robots.txt', '/sitemap.xml']) {
    try {
      const res = await fetch(`${baseUrl}${route}`);
      check(`GET ${route}`, res.ok, `HTTP ${res.status}`);
      if (route === '/health') {
        check('Header X-Content-Type-Options', res.headers.get('x-content-type-options') === 'nosniff', String(res.headers.get('x-content-type-options')));
        check('Header Permissions-Policy camera/mic', (res.headers.get('permissions-policy') || '').includes('camera=(self)'), String(res.headers.get('permissions-policy')));
        check('Header X-Frame-Options ausente', res.headers.get('x-frame-options') === null, String(res.headers.get('x-frame-options')));
      }
    } catch (err) {
      check(`GET ${route}`, false, `Servidor indisponível em ${baseUrl}: ${err.message}`);
    }
  }

  if (failures > 0) {
    process.exit(1);
  }
}

run();
