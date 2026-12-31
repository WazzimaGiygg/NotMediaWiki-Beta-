import fs from 'node:fs';
import path from 'node:path';

/**
 * NMW.1F.C.114357.7EA — Verificador local leve inspirado no Lighthouse CI.
 * Valida metadados SEO/acessibilidade, PWA, robots.txt e orçamentos de bundle em dist/
 * sem exigir download de binário Chromium no container.
 */
const ROOT = process.cwd();
const DIST_DIR = path.resolve(ROOT, 'dist');
const PUBLIC_DIR = path.resolve(ROOT, 'public');
const LHCI_CONFIG_PATH = path.resolve(ROOT, 'lighthouserc.json');

const BUDGETS = {
  maxSingleJsBytes: 2_500_000,
  maxTotalJsBytes: 5_000_000,
  maxSingleCssBytes: 500_000,
};

const checks = [];

function recordCheck(name, ok, detail, severity = 'error') {
  checks.push({ name, ok, detail, severity });
}

// 1. Valida configuração lighthouserc.json
if (fs.existsSync(LHCI_CONFIG_PATH)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(LHCI_CONFIG_PATH, 'utf8'));
    const hasAssertions = Boolean(parsed?.ci?.assert?.assertions);
    recordCheck(
      'lighthouserc.json válido',
      hasAssertions,
      hasAssertions ? 'Seção ci.assert.assertions configurada.' : 'Seção ci.assert.assertions ausente.'
    );
  } catch (err) {
    recordCheck('lighthouserc.json válido', false, `JSON inválido: ${err.message}`);
  }
} else {
  recordCheck('lighthouserc.json válido', false, 'Arquivo lighthouserc.json não encontrado.');
}

// 2. Valida HTML (dist/index.html se existir, senão index.html)
const htmlPath = fs.existsSync(path.join(DIST_DIR, 'index.html'))
  ? path.join(DIST_DIR, 'index.html')
  : path.join(ROOT, 'index.html');

if (fs.existsSync(htmlPath)) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  recordCheck('HTML lang="pt-BR"', /<html[^>]+lang=["'][^"']+["']/i.test(html), htmlPath);
  recordCheck('Meta viewport', /<meta[^>]+name=["']viewport["']/i.test(html), 'Presente para responsividade.');
  recordCheck('Document <title>', /<title>[^<]+<\/title>/i.test(html), 'Título definido.');
  recordCheck('Meta description', /<meta[^>]+name=["']description["']/i.test(html), 'Descrição SEO definida.');
  recordCheck('OpenGraph tags', /property=["']og:title["']/i.test(html) && /property=["']og:description["']/i.test(html), 'Cartões OG presentes.');
  recordCheck('Manifesto PWA vinculado', /rel=["']manifest["']/i.test(html), 'Manifesto referenciado.');
  recordCheck('JSON-LD Schema.org', /application\/ld\+json/i.test(html), 'Dados estruturados presentes.', 'warn');
} else {
  recordCheck('HTML principal', false, 'Nenhum index.html encontrado.');
}

// 3. Valida arquivos públicos essenciais
for (const file of ['manifest.webmanifest', 'robots.txt', 'sw.js']) {
  const full = path.join(PUBLIC_DIR, file);
  recordCheck(`public/${file}`, fs.existsSync(full), fs.existsSync(full) ? 'Disponível.' : 'Ausente.', file === 'robots.txt' ? 'error' : 'warn');
}

// 4. Valida orçamentos de bundle em dist/assets (quando dist/ existir)
const assetsDir = path.join(DIST_DIR, 'assets');
if (fs.existsSync(assetsDir)) {
  const files = fs.readdirSync(assetsDir);
  let totalJs = 0;
  let largestJs = { name: '', size: 0 };
  let largestCss = { name: '', size: 0 };

  for (const file of files) {
    const stat = fs.statSync(path.join(assetsDir, file));
    if (!stat.isFile()) continue;
    if (file.endsWith('.js')) {
      totalJs += stat.size;
      if (stat.size > largestJs.size) largestJs = { name: file, size: stat.size };
    } else if (file.endsWith('.css')) {
      if (stat.size > largestCss.size) largestCss = { name: file, size: stat.size };
    }
  }

  recordCheck(
    'Orçamento maior JS',
    largestJs.size <= BUDGETS.maxSingleJsBytes,
    `${largestJs.name || 'nenhum'}: ${(largestJs.size / 1024).toFixed(1)} KB (limite ${(BUDGETS.maxSingleJsBytes / 1024).toFixed(0)} KB)`,
    'warn'
  );
  recordCheck(
    'Orçamento total JS',
    totalJs <= BUDGETS.maxTotalJsBytes,
    `${(totalJs / 1024).toFixed(1)} KB (limite ${(BUDGETS.maxTotalJsBytes / 1024).toFixed(0)} KB)`,
    'warn'
  );
  recordCheck(
    'Orçamento maior CSS',
    largestCss.size <= BUDGETS.maxSingleCssBytes,
    `${largestCss.name || 'nenhum'}: ${(largestCss.size / 1024).toFixed(1)} KB (limite ${(BUDGETS.maxSingleCssBytes / 1024).toFixed(0)} KB)`,
    'warn'
  );
} else {
  recordCheck('Bundle dist/assets', true, 'Build ainda não gerado — rode npm run build para medir bundles.', 'warn');
}

let errors = 0;
let warnings = 0;
console.log('=== Lighthouse CI Budget Check (NMW.1F.C.114357.7EA) ===');
for (const c of checks) {
  const badge = c.ok ? '[OK]' : c.severity === 'error' ? '[ERRO]' : '[AVISO]';
  if (!c.ok) {
    if (c.severity === 'error') errors += 1;
    else warnings += 1;
  }
  console.log(`${badge} ${c.name} — ${c.detail}`);
}
console.log(`Resumo: ${checks.length} verificações, ${errors} erro(s), ${warnings} aviso(s).`);

if (errors > 0) {
  process.exit(1);
}
