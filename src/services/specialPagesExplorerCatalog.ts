import type { WikiEvent } from '../types';
import {
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from './firestoreExplorerService';

export const SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH =
  'sistema/administracao/paginas_especiais';
export const SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH =
  'sistema/administracao/mudancas_recentes';

export const RECENT_CHANGES_DEFAULT_MONTH_LIMIT = 100;

export type SpecialPageExplorerGroup =
  | 'mudancas_registros'
  | 'paginas_conteudo'
  | 'interoperabilidade';

export const SPECIAL_PAGE_GROUP_LABELS: Record<SpecialPageExplorerGroup, string> = {
  mudancas_registros: 'Mudanças e Registos',
  paginas_conteudo: 'Páginas e Conteúdo',
  interoperabilidade: 'Interoperabilidade & Dump XML',
};

export interface SpecialPageExplorerFolderNode {
  id: string;
  kind: 'folder';
  name: string;
  path: string;
  parentPath: string;
  classification: 'Pasta' | 'Pasta de Sistema';
  mimeType: 'inode/directory';
  description: string;
}

export interface SpecialPageExplorerItem {
  id: string;
  pageId: string;
  kind: 'special_file';
  name: string;
  fileName: string;
  path: string;
  parentPath: string;
  categoryGroup: SpecialPageExplorerGroup;
  classification: string;
  mimeType: string;
  extension: string;
  badge: string;
  description: string;
  sourceCollection?: string;
  monthlyPartitioned?: boolean;
  sortOrder: number;
  actionType?: 'page' | 'export_xml' | 'random' | 'bureaucrats';
}

export interface MonthlyEventBucket {
  monthKey: string; // YYYY-MM or 'unknown'
  label: string; // e.g. 'Dezembro de 2026'
  shortLabel: string; // e.g. 'Dez/2026'
  folderPath: string;
  items: WikiEvent[];
  newPagesCount: number;
  minorEditsCount: number;
  botEditsCount: number;
  totalBytes: number;
}

export const SPECIAL_PAGE_EXPLORER_FOLDERS: SpecialPageExplorerFolderNode[] = [
  {
    id: 'sistema',
    kind: 'folder',
    name: 'sistema',
    path: SYSTEM_ROOT_FOLDER_PATH,
    parentPath: '',
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Pasta principal do sistema contendo administração, Páginas Especiais e Mudanças Recentes.',
  },
  {
    id: 'administracao',
    kind: 'folder',
    name: 'administração',
    path: SYSTEM_ADMIN_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Setor administrativo do Wiki reunindo Páginas Especiais e Mudanças Recentes particionadas por mês.',
  },
  {
    id: 'paginas_especiais',
    kind: 'folder',
    name: 'Páginas Especiais',
    path: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Todas as Páginas Especiais do Wiki classificadas como arquivos e ferramentas administrativas em navegador de arquivos estilo OS.',
  },
  {
    id: 'mudancas_recentes',
    kind: 'folder',
    name: 'Mudanças Recentes',
    path: SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Registro de alterações do Wiki organizado em pastas mensais (AAAA-MM), exibindo apenas um mês por vez para não sobrecarregar a página.',
  },
];

export const SPECIAL_PAGE_EXPLORER_ITEMS: SpecialPageExplorerItem[] = [
  // Mudanças e Registos
  {
    id: 'sp_recent_changes',
    pageId: 'RecentChanges',
    kind: 'special_file',
    name: 'Mudanças Recentes (RecentChanges)',
    fileName: 'MudancasRecentes.rc.log.json',
    path: `${SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH}/RecentChanges`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'mudancas_registros',
    classification: 'Registro mensal de mudanças',
    mimeType: 'application/x-wiki-recentchanges+json',
    extension: '.rc.log.json',
    badge: 'Por mês',
    description:
      'Acompanhamento em tempo real das edições, novas páginas e bots, limitado por mês (pastas AAAA-MM) para manter a página leve.',
    sourceCollection: 'revisions',
    monthlyPartitioned: true,
    sortOrder: 1,
    actionType: 'page',
  },
  {
    id: 'sp_index',
    pageId: 'SpecialPages',
    kind: 'special_file',
    name: 'Índice de Especiais',
    fileName: 'IndiceDeEspeciais.index.spec.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/SpecialPages`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'mudancas_registros',
    classification: 'Índice de páginas especiais',
    mimeType: 'application/x-wiki-special-index+json',
    extension: '.index.spec.json',
    badge: 'Índice',
    description:
      'Visão geral agrupada de todas as ferramentas especiais integradas ao Wiki.',
    sortOrder: 2,
    actionType: 'page',
  },
  {
    id: 'sp_what_links_here',
    pageId: 'WhatLinksHere',
    kind: 'special_file',
    name: 'Páginas afluentes (WhatLinksHere)',
    fileName: 'PaginasAfluentes.links.idx.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/WhatLinksHere`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'mudancas_registros',
    classification: 'Índice de referências cruzadas',
    mimeType: 'application/x-wiki-backlinks+json',
    extension: '.links.idx.json',
    badge: 'Links',
    description:
      'Lista de artigos e predefinições que apontam diretamente para um verbete específico.',
    sourceCollection: 'articles',
    sortOrder: 3,
    actionType: 'page',
  },
  {
    id: 'sp_contributions',
    pageId: 'Contributions',
    kind: 'special_file',
    name: 'Contribuições de Usuário',
    fileName: 'ContribuicoesUsuario.contrib.spec.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Contributions`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'mudancas_registros',
    classification: 'Relatório de contribuições',
    mimeType: 'application/x-wiki-contributions+json',
    extension: '.contrib.spec.json',
    badge: 'Revisões',
    description:
      'Consulta de histórico de edições filtrada por nome de editor ou conta.',
    sourceCollection: 'revisions',
    sortOrder: 4,
    actionType: 'page',
  },

  // Páginas e Conteúdo
  {
    id: 'sp_all_pages',
    pageId: 'AllPages',
    kind: 'special_file',
    name: 'Todas as Páginas (AllPages)',
    fileName: 'TodasAsPaginas.allpages.idx.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/AllPages`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Catálogo de páginas',
    mimeType: 'application/x-wiki-allpages+json',
    extension: '.allpages.idx.json',
    badge: 'Catálogo',
    description:
      'Listagem completa de verbetes filtrada por namespace e prefixo alfabético.',
    sourceCollection: 'articles',
    sortOrder: 10,
    actionType: 'page',
  },
  {
    id: 'sp_templates',
    pageId: 'Templates',
    kind: 'special_file',
    name: 'Predefinições (Templates)',
    fileName: 'PredefinicoesNS10.tpl.spec.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Templates`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Biblioteca de predefinições',
    mimeType: 'application/x-wiki-templates+json',
    extension: '.tpl.spec.json',
    badge: 'NS10',
    description:
      'Modelos e infocaixas reutilizáveis do namespace 10 sincronizados com o Firebase.',
    sourceCollection: 'articles',
    sortOrder: 11,
    actionType: 'page',
  },
  {
    id: 'sp_category_explorer',
    pageId: 'CategoryExplorer',
    kind: 'special_file',
    name: 'Explorador de Categorias',
    fileName: 'ExploradorDeCategorias.cat.exp.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/CategoryExplorer`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Explorador taxonômico',
    mimeType: 'application/x-wiki-categories+json',
    extension: '.cat.exp.json',
    badge: 'Taxonomia',
    description:
      'Listagem completa de categorias existentes com visualização dos artigos associados.',
    sourceCollection: 'articles',
    sortOrder: 12,
    actionType: 'page',
  },
  {
    id: 'sp_categories',
    pageId: 'Categories',
    kind: 'special_file',
    name: 'Árvore de Categorias',
    fileName: 'ArvoreDeCategorias.cattree.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Categories`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Árvore hierárquica',
    mimeType: 'application/x-wiki-cattree+json',
    extension: '.cattree.json',
    badge: 'Árvore',
    description:
      'Estrutura hierárquica expansível de categorias e subcategorias da enciclopédia.',
    sourceCollection: 'articles',
    sortOrder: 13,
    actionType: 'page',
  },
  {
    id: 'sp_semantic_data',
    pageId: 'SemanticData',
    kind: 'special_file',
    name: 'Dados Estruturados (SMW / Cargo)',
    fileName: 'DadosEstruturadosCargo.cargo.db.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/SemanticData`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Base de dados semânticos',
    mimeType: 'application/x-wiki-semantic+json',
    extension: '.cargo.db.json',
    badge: 'SMW/Cargo',
    description:
      'Extração de propriedades, factboxes e consultas estruturadas a partir do Wikitext.',
    sourceCollection: 'articles',
    sortOrder: 14,
    actionType: 'page',
  },
  {
    id: 'sp_watchlist',
    pageId: 'Watchlist',
    kind: 'special_file',
    name: 'Páginas Vigiadas (Watchlist)',
    fileName: 'PaginasVigiadas.watch.cfg.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Watchlist`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Lista de monitoramento',
    mimeType: 'application/x-wiki-watchlist+json',
    extension: '.watch.cfg.json',
    badge: 'Alertas',
    description:
      'Artigos seguidos pelo usuário com alertas e acompanhamento de alterações.',
    sourceCollection: 'watchlist_subscriptions',
    sortOrder: 15,
    actionType: 'page',
  },
  {
    id: 'sp_random',
    pageId: 'Random',
    kind: 'special_file',
    name: 'Página Aleatória',
    fileName: 'PaginaAleatoria.random.spec.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Random`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Seletor aleatório',
    mimeType: 'application/x-wiki-random+json',
    extension: '.random.spec.json',
    badge: 'Random',
    description:
      'Abre imediatamente um verbete sorteado ao acaso na enciclopédia.',
    sortOrder: 16,
    actionType: 'random',
  },
  {
    id: 'sp_upload',
    pageId: 'Upload',
    kind: 'special_file',
    name: 'Enviar Arquivo (5.0.0.XL.1)',
    fileName: 'EnviarArquivo.upload.tool.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Upload`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'paginas_conteudo',
    classification: 'Ferramenta de envio',
    mimeType: 'application/x-wiki-upload-tool+json',
    extension: '.upload.tool.json',
    badge: 'Storage',
    description:
      'Upload de imagens e documentos para o armazenamento em nuvem do Wiki.',
    sortOrder: 17,
    actionType: 'page',
  },

  // Interoperabilidade & Dump XML
  {
    id: 'sp_export_xml',
    pageId: 'ExportXml',
    kind: 'special_file',
    name: 'Exportar Dump XML (0.11)',
    fileName: 'ExportarDumpXML.dump.xml',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/ExportXml`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'interoperabilidade',
    classification: 'Exportação de backup XML',
    mimeType: 'application/xml',
    extension: '.dump.xml',
    badge: 'XML 0.11',
    description:
      'Gera um arquivo XML completo de backup e interoperabilidade com todas as páginas.',
    sortOrder: 20,
    actionType: 'export_xml',
  },
  {
    id: 'sp_import',
    pageId: 'Import',
    kind: 'special_file',
    name: 'Importar Artigos & XML',
    fileName: 'ImportarArtigosXML.import.spec.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Import`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'interoperabilidade',
    classification: 'Ferramenta de importação',
    mimeType: 'application/x-wiki-import+json',
    extension: '.import.spec.json',
    badge: 'Burocrata',
    description:
      'Importação de artigos externos e dumps XML (restrito a burocratas e administradores).',
    sortOrder: 21,
    actionType: 'page',
  },
  {
    id: 'sp_bureaucrats',
    pageId: 'Bureaucrats',
    kind: 'special_file',
    name: 'Especial:Burocratas',
    fileName: 'BurocratasExtensoes.bureaucrat.cfg.json',
    path: `${SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}/Bureaucrats`,
    parentPath: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    categoryGroup: 'interoperabilidade',
    classification: 'Painel de burocratas',
    mimeType: 'application/x-wiki-bureaucrats+json',
    extension: '.bureaucrat.cfg.json',
    badge: 'Extensões',
    description:
      'Acesso direto à página oficial dos burocratas e gerenciamento de extensões no Firebase.',
    sortOrder: 22,
    actionType: 'bureaucrats',
  },
];

export function getSpecialPageExplorerItem(
  pageId: string
): SpecialPageExplorerItem | undefined {
  return SPECIAL_PAGE_EXPLORER_ITEMS.find(item => item.pageId === pageId);
}

export function classifySpecialPage(pageId: string): {
  classification: string;
  mimeType: string;
  extension: string;
  folderPath: string;
  fileName: string;
} | null {
  const item = getSpecialPageExplorerItem(pageId);
  if (!item) return null;
  return {
    classification: item.classification,
    mimeType: item.mimeType,
    extension: item.extension,
    folderPath: item.parentPath,
    fileName: item.fileName,
  };
}

export function getSpecialPagesBreadcrumbs(
  folderPath: string
): Array<{ label: string; path: string }> {
  if (!folderPath) return [];
  const crumbs: Array<{ label: string; path: string }> = [];
  let current = SPECIAL_PAGE_EXPLORER_FOLDERS.find(f => f.path === folderPath);

  // Handle virtual monthly subfolder under Mudanças Recentes
  if (!current && folderPath.startsWith(`${SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH}/`)) {
    const monthKey = folderPath.slice(SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH.length + 1);
    return [
      { label: 'sistema', path: SYSTEM_ROOT_FOLDER_PATH },
      { label: 'administração', path: SYSTEM_ADMIN_FOLDER_PATH },
      { label: 'Mudanças Recentes', path: SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH },
      { label: formatMonthLabelPtBr(monthKey), path: folderPath },
    ];
  }

  const guard = new Set<string>();
  while (current && !guard.has(current.path)) {
    guard.add(current.path);
    crumbs.unshift({ label: current.name, path: current.path });
    if (!current.parentPath) break;
    current = SPECIAL_PAGE_EXPLORER_FOLDERS.find(f => f.path === current!.parentPath);
  }
  return crumbs;
}

export function getEventMonthKey(isoDate?: string): string {
  if (!isoDate) return 'unknown';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'unknown';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCurrentMonthKey(refDate: Date = new Date()): string {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabelPtBr(monthKey: string): string {
  if (!monthKey || monthKey === 'unknown') return 'Data desconhecida';
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const date = new Date(year, monthIdx, 1);
  if (Number.isNaN(date.getTime())) return monthKey;
  const formatted = date.toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatShortMonthLabelPtBr(monthKey: string): string {
  if (!monthKey || monthKey === 'unknown') return 'Sem data';
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const date = new Date(year, monthIdx, 1);
  if (Number.isNaN(date.getTime())) return monthKey;
  const monthShort = date
    .toLocaleDateString('pt-BR', { month: 'short' })
    .replace('.', '');
  return `${monthShort.charAt(0).toUpperCase() + monthShort.slice(1)}/${year}`;
}

function isBotLikeAuthor(userText: string): boolean {
  const lower = (userText || '').toLowerCase();
  return lower.includes('bot') || lower.includes('robô') || lower.includes('robo');
}

export function groupEventsByMonth(events: WikiEvent[]): MonthlyEventBucket[] {
  const map = new Map<string, MonthlyEventBucket>();

  for (const evt of events) {
    const key = getEventMonthKey(evt.rev_timestamp);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        monthKey: key,
        label: formatMonthLabelPtBr(key),
        shortLabel: formatShortMonthLabelPtBr(key),
        folderPath: `${SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH}/${key}`,
        items: [],
        newPagesCount: 0,
        minorEditsCount: 0,
        botEditsCount: 0,
        totalBytes: 0,
      };
      map.set(key, bucket);
    }
    bucket.items.push(evt);
    if (evt.type === 'new') bucket.newPagesCount += 1;
    if (evt.rev_minor_edit) bucket.minorEditsCount += 1;
    if (isBotLikeAuthor(evt.user_text)) bucket.botEditsCount += 1;
    bucket.totalBytes += evt.rev_len || 0;
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.monthKey === 'unknown') return 1;
    if (b.monthKey === 'unknown') return -1;
    return b.monthKey.localeCompare(a.monthKey);
  });
}

export function getMonthlyLimitedEvents(
  events: WikiEvent[],
  requestedMonthKey?: string
): {
  activeMonthKey: string;
  activeBucket: MonthlyEventBucket | null;
  months: MonthlyEventBucket[];
  visibleEvents: WikiEvent[];
  hiddenEventsCount: number;
} {
  const months = groupEventsByMonth(events);
  if (months.length === 0) {
    const fallbackKey = requestedMonthKey || getCurrentMonthKey();
    return {
      activeMonthKey: fallbackKey,
      activeBucket: null,
      months: [],
      visibleEvents: [],
      hiddenEventsCount: 0,
    };
  }

  const matched =
    requestedMonthKey && months.find(m => m.monthKey === requestedMonthKey);
  const activeBucket = matched || months[0];
  const visibleEvents = activeBucket.items;
  const hiddenEventsCount = Math.max(0, events.length - visibleEvents.length);

  return {
    activeMonthKey: activeBucket.monthKey,
    activeBucket,
    months,
    visibleEvents,
    hiddenEventsCount,
  };
}
