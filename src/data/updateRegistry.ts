/**
 * Registro central oficial de IDs de Update (GEW) — Update GEW.19.C.132458.7EA.
 * Referência: Relatório "Central de Updates — Relatório de Atualizações" (25/12/2026, 13:25)
 * em public/assets/aistudio/notmediawiki_dcd91ea8.pdf.
 */

export type WikiUpdateId =
  | 'GEW.19.C.132458.7EA'
  | 'GEW.19.C.1324.7EA'
  | 'GEW.19.C.1323.7EA'
  | 'GEW.19.C.1322.7EA';

export interface WikiUpdateRecord {
  id: WikiUpdateId;
  project: string;
  description: string;
  category: string;
  status: 'Publicado' | 'Rascunho';
  registeredAt: string;
  resources: string[];
}

export const WIKI_UPDATES_SOURCE_PDF = '/assets/aistudio/notmediawiki_dcd91ea8.pdf';

export const WIKI_UPDATES_REGISTRY: WikiUpdateRecord[] = [
  {
    id: 'GEW.19.C.132458.7EA',
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description:
      'Para cada atualização, implementar o ID do Update nos recursos feitos e corrigidos',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:24',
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
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description:
      'Implementação de categorias e subcategorias administrativas e de uso administrativo para discussão de desbloqueio, verificação de contas e outras ações que requerem em sistemas administrativos',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:24',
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
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description: 'Implementação de categorias e subcategorias',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:23',
    resources: [
      'src/utils/wikiCategories.ts',
      'src/components/CategoryTreeView.tsx',
      'src/components/CategoryExplorer.tsx',
      'src/components/PageMetadataModal.tsx',
    ],
  },
  {
    id: 'GEW.19.C.1322.7EA',
    project: 'Gerenciador do Ecossistema WazzimaGiygg',
    description:
      'Implementar na área dos artigos, a lista de categorias e subcategorias de todas as páginas e artigos',
    category: 'Sistema',
    status: 'Publicado',
    registeredAt: '25/12/2026, 13:22',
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
