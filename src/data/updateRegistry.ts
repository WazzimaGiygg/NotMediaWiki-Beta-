/**
 * Registro central oficial de IDs de Update (GEW + NMW).
 * Referências:
 * - Relatório NMW (31/12/2026, 11:44): public/assets/aistudio/relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf
 * - Relatório NMW (30/12/2026, 13:40): public/assets/aistudio/relatorio-updates-2026-12-30notmediawiki_95382b84.pdf
 * - Relatório GEW (25/12/2026, 13:25): public/assets/aistudio/notmediawiki_dcd91ea8.pdf
 */

export type WikiUpdateId =
  | 'NMW.1F.C.1144.7EA'
  | 'NMW.1F.C.114357.7EA'
  | 'NMW.1F.C.1143.7EA'
  | 'NMW.1F.C.1142.7EA'
  | 'NMW.1E.C.134024.7EA'
  | 'NMW.1E.C.134014.7EA'
  | 'NMW.1E.C.1340.7EA'
  | 'NMW.1E.C.1339.7EA'
  | 'GEW.19.C.132458.7EA'
  | 'GEW.19.C.1324.7EA'
  | 'GEW.19.C.1323.7EA'
  | 'GEW.19.C.1322.7EA';

export type WikiUpdateGroup = 'NMW' | 'GEW';

export type WikiUpdatePdfId =
  | 'NMW-2026-12-31'
  | 'NMW-2026-12-30'
  | 'GEW-2026-12-25';

export interface WikiUpdateSourcePdf {
  id: WikiUpdatePdfId;
  group: WikiUpdateGroup;
  buttonLabel: string;
  title: string;
  period: string;
  url: string;
  fileName: string;
}

export interface WikiUpdateRecord {
  id: WikiUpdateId;
  group: WikiUpdateGroup;
  project: string;
  description: string;
  category: string;
  status: 'Publicado' | 'Rascunho';
  registeredAt: string;
  sourcePdf: string;
  sourcePdfLabel: string;
  referenceUrl?: string;
  resources: string[];
}

export const WIKI_UPDATES_SOURCE_PDF = '/assets/aistudio/notmediawiki_dcd91ea8.pdf';
export const NMW_UPDATES_SOURCE_PDF =
  '/assets/aistudio/relatorio-updates-2026-12-30notmediawiki_95382b84.pdf';
export const NMW_2026_12_31_SOURCE_PDF =
  '/assets/aistudio/relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf';

export const WIKI_UPDATE_SOURCE_PDFS: WikiUpdateSourcePdf[] = [
  {
    id: 'NMW-2026-12-31',
    group: 'NMW',
    buttonLabel: 'PDF NMW 31/12',
    title: 'Central de Updates — NotMediaWiki (NMW · 31/12/2026)',
    period: '31/12/2026, 11:44',
    url: NMW_2026_12_31_SOURCE_PDF,
    fileName: 'relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf',
  },
  {
    id: 'NMW-2026-12-30',
    group: 'NMW',
    buttonLabel: 'PDF NMW 30/12',
    title: 'Central de Updates — NotMediaWiki (NMW · 30/12/2026)',
    period: '30/12/2026, 13:40',
    url: NMW_UPDATES_SOURCE_PDF,
    fileName: 'relatorio-updates-2026-12-30notmediawiki_95382b84.pdf',
  },
  {
    id: 'GEW-2026-12-25',
    group: 'GEW',
    buttonLabel: 'PDF GEW 25/12',
    title: 'Central de Updates — Gerenciador do Ecossistema WazzimaGiygg (GEW)',
    period: '25/12/2026, 13:25',
    url: WIKI_UPDATES_SOURCE_PDF,
    fileName: 'notmediawiki_dcd91ea8.pdf',
  },
];

export const WIKI_UPDATES_REGISTRY: WikiUpdateRecord[] = [
  {
    id: 'NMW.1F.C.1144.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description:
      'Implementação de melhorias baseadas no projeto do repositório https://github.com/helmetjs/helmet',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '31/12/2026, 11:44',
    sourcePdf: NMW_2026_12_31_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (31/12/2026)',
    referenceUrl: 'https://github.com/helmetjs/helmet',
    resources: [
      'server/middleware/securityHeaders.ts',
      'server/app.ts',
      'tests/nmw_quality_security_updates.test.tsx',
    ],
  },
  {
    id: 'NMW.1F.C.114357.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description:
      'Implementação de melhorias baseadas no projeto do repositório https://github.com/GoogleChrome/lighthouse-ci/',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '31/12/2026, 11:43',
    sourcePdf: NMW_2026_12_31_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (31/12/2026)',
    referenceUrl: 'https://github.com/GoogleChrome/lighthouse-ci/',
    resources: [
      'lighthouserc.json',
      'scripts/lighthouse-budget-check.mjs',
      'package.json',
    ],
  },
  {
    id: 'NMW.1F.C.1143.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description:
      'Implementação de melhorias baseadas no projeto do repositório https://github.com/vitest-dev/vitest',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '31/12/2026, 11:43',
    sourcePdf: NMW_2026_12_31_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (31/12/2026)',
    referenceUrl: 'https://github.com/vitest-dev/vitest',
    resources: [
      'vitest.config.ts',
      'package.json',
      'tests/nmw_quality_security_updates.test.tsx',
    ],
  },
  {
    id: 'NMW.1F.C.1142.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description:
      'Implementação de melhorias baseadas no projeto do repositório https://github.com/microsoft/playwright',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '31/12/2026, 11:42',
    sourcePdf: NMW_2026_12_31_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (31/12/2026)',
    referenceUrl: 'https://github.com/microsoft/playwright',
    resources: [
      'playwright.config.mjs',
      'e2e/smoke.spec.mjs',
      'scripts/e2e-smoke-check.mjs',
      'package.json',
    ],
  },
  {
    id: 'NMW.1E.C.134024.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description:
      'Exibir o PDF do update no link dos updates relacionados ao PDF no qual deu origem ao UPDATE',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '30/12/2026, 13:40',
    sourcePdf: NMW_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (30/12/2026)',
    resources: [
      'src/data/updateRegistry.ts',
      'src/components/UpdateIdBadge.tsx',
      'src/components/WikiFooter.tsx',
    ],
  },
  {
    id: 'NMW.1E.C.134014.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description: 'Exibir os recursos com o ID Update também',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '30/12/2026, 13:40',
    sourcePdf: NMW_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (30/12/2026)',
    resources: [
      'src/components/UpdateIdBadge.tsx',
      'src/components/ArticleCategories.tsx',
      'src/components/ArticleCategoriesSidebar.tsx',
      'src/components/CategoryExplorer.tsx',
      'src/components/CategoryTreeView.tsx',
      'src/components/PageMetadataModal.tsx',
      'src/components/WikiFooter.tsx',
    ],
  },
  {
    id: 'NMW.1E.C.1340.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description: 'Implementação de download de log de fundo por txt',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '30/12/2026, 13:40',
    sourcePdf: NMW_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (30/12/2026)',
    resources: [
      'src/services/backgroundLogService.ts',
      'src/components/BackgroundLogModal.tsx',
    ],
  },
  {
    id: 'NMW.1E.C.1339.7EA',
    group: 'NMW',
    project: 'NotMediaWiki',
    description:
      'Implementar log de fundo que registra durante o tempo de uso, todas as ações, registros e informações possíveis, onde o usuário pode abrir o log para ver as informações por completo',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '30/12/2026, 13:40',
    sourcePdf: NMW_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF NMW (30/12/2026)',
    resources: [
      'src/services/backgroundLogService.ts',
      'src/components/BackgroundLogModal.tsx',
      'src/components/WikiFooter.tsx',
      'src/main.tsx',
    ],
  },
  {
    id: 'GEW.19.C.132458.7EA',
    group: 'GEW',
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description:
      'Para cada atualização, implementar o ID do Update nos recursos feitos e corrigidos',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:24',
    sourcePdf: WIKI_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF GEW (25/12/2026)',
    resources: [
      'src/data/updateRegistry.ts',
      'src/components/UpdateIdBadge.tsx',
      'src/components/WikiFooter.tsx',
      'src/components/ArticleCategories.tsx',
      'src/components/ArticleCategoriesSidebar.tsx',
      'src/components/CategoryExplorer.tsx',
      'src/components/CategoryTreeView.tsx',
      'src/components/PageMetadataModal.tsx',
    ],
  },
  {
    id: 'GEW.19.C.1324.7EA',
    group: 'GEW',
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description:
      'Implementação de categorias e subcategorias administrativas e de uso administrativo para discussão de desbloqueio, verificação de contas e outras ações que requerem em sistemas administrativos',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:24',
    sourcePdf: WIKI_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF GEW (25/12/2026)',
    resources: [
      'src/utils/wikiCategories.ts',
      'src/components/CategoryExplorer.tsx',
      'src/components/CategoryTreeView.tsx',
      'src/components/ArticleCategories.tsx',
      'src/components/PageMetadataModal.tsx',
    ],
  },
  {
    id: 'GEW.19.C.1323.7EA',
    group: 'GEW',
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description: 'Implementação de categorias e subcategorias',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:23',
    sourcePdf: WIKI_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF GEW (25/12/2026)',
    resources: [
      'src/utils/wikiCategories.ts',
      'src/components/CategoryTreeView.tsx',
      'src/components/CategoryExplorer.tsx',
      'src/components/PageMetadataModal.tsx',
    ],
  },
  {
    id: 'GEW.19.C.1322.7EA',
    group: 'GEW',
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description:
      'Implementar na área dos artigos, a lista de categorias e subcategorias de todas as páginas e artigos',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:22',
    sourcePdf: WIKI_UPDATES_SOURCE_PDF,
    sourcePdfLabel: 'PDF GEW (25/12/2026)',
    resources: [
      'src/components/ArticleCategories.tsx',
      'src/components/ArticleCategoriesSidebar.tsx',
      'src/components/WikiReader.tsx',
    ],
  },
];

const UPDATE_LOOKUP = new Map<string, WikiUpdateRecord>(
  WIKI_UPDATES_REGISTRY.map(rec => [rec.id, rec])
);

export function getWikiUpdateRecord(id: WikiUpdateId): WikiUpdateRecord {
  return UPDATE_LOOKUP.get(id)!;
}

export function getWikiUpdateSourcePdf(id: WikiUpdateId): string {
  return getWikiUpdateRecord(id).sourcePdf;
}

export function getUpdatesByGroup(group: WikiUpdateGroup): WikiUpdateRecord[] {
  return WIKI_UPDATES_REGISTRY.filter(rec => rec.group === group);
}
