export const UNIFIED_EXPLORER_HASH = '#/navegador';
export const UNIFIED_ROOT_LABEL = 'Meu Sistema (/)';

export type UnifiedRootNavId =
  | 'home'
  | 'reader'
  | 'recent_changes'
  | 'special'
  | 'directory'
  | 'bureaucrats'
  | 'editor'
  | 'promo_video'
  | 'import'
  | 'dev_admin';

export interface UnifiedRootNavEntry {
  id: UnifiedRootNavId;
  label: string;
  fileName: string;
  path: string;
  hash: string;
  title: string;
  description: string;
  classification: 'Página de navegação';
  mimeType: 'application/x-wiki-nav-link';
  extension: '.link';
  bureaucratOnly?: boolean;
  sortOrder: number;
}

export const UNIFIED_ROOT_NAV_ENTRIES: UnifiedRootNavEntry[] = [
  {
    id: 'home',
    label: 'Início',
    fileName: 'Inicio.link',
    path: 'home',
    hash: '#/home',
    title: 'Página Inicial',
    description:
      'Página inicial da enciclopédia com destaque editorial e Artigos Recentes limitados por mês.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 1,
  },
  {
    id: 'reader',
    label: 'Artigos',
    fileName: 'Artigos.link',
    path: 'reader',
    hash: '#/wiki/MediaWiki',
    title: 'Ler Artigos',
    description:
      'Leitor de artigos da enciclopédia (o índice mensal completo está em sistema > administração > Artigos).',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 2,
  },
  {
    id: 'recent_changes',
    label: 'Mudanças Recentes',
    fileName: 'MudancasRecentes.link',
    path: 'recent_changes',
    hash: '#/mudancas-recentes',
    title: 'Mudanças Recentes',
    description:
      'Registro de alterações recentes em tempo real com limite mensal automático.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 3,
  },
  {
    id: 'special',
    label: 'Páginas Especiais',
    fileName: 'PaginasEspeciais.link',
    path: 'special',
    hash: '#/special/SpecialPages',
    title: 'Páginas Especiais',
    description:
      'Central de páginas especiais, ferramentas administrativas e catálogo de todos os artigos.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 4,
  },
  {
    id: 'directory',
    label: 'Usuários',
    fileName: 'Usuarios.link',
    path: 'directory',
    hash: '#/usuarios',
    title: 'Diretório de Usuários',
    description:
      'Diretório público de todos os usuários cadastrado com exibição mensal em navegador de arquivos.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 5,
  },
  {
    id: 'bureaucrats',
    label: 'Burocratas',
    fileName: 'Burocratas.link',
    path: 'bureaucrats',
    hash: '#/burocratas',
    title: 'Conselho de Burocratas',
    description:
      'Página oficial dos burocratas com lista mensal de membros e gerenciamento de extensões.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 6,
  },
  {
    id: 'editor',
    label: 'Editor',
    fileName: 'Editor.link',
    path: 'editor',
    hash: '#/editor',
    title: 'Wikitext Editor',
    description:
      'Editor de conteúdo Wikitext e visual para criação e edição de artigos.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 7,
  },
  {
    id: 'promo_video',
    label: 'Vídeo Comercial',
    fileName: 'VideoComercial.link',
    path: 'promo_video',
    hash: '#/video-comercial',
    title: 'Estúdio de Vídeo Comercial',
    description:
      'Estúdio para produção de vídeo promocional institucional do Wiki-site.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    sortOrder: 8,
  },
  {
    id: 'import',
    label: 'Importar',
    fileName: 'Importar.link',
    path: 'import',
    hash: '#/importar',
    title: 'Página de Importação de Artigos (Burocratas & Administradores)',
    description:
      'Ferramenta de importação de artigos externos, dumps XML e conversão de configurações.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    bureaucratOnly: true,
    sortOrder: 9,
  },
  {
    id: 'dev_admin',
    label: 'Administração',
    fileName: 'Administracao.link',
    path: 'dev_admin',
    hash: '#/admin',
    title: 'Desenvolvedor e Administrador',
    description:
      'Console administrativo completo com pedidos em documentos, configurações, bots, VPN e banco Firebase.',
    classification: 'Página de navegação',
    mimeType: 'application/x-wiki-nav-link',
    extension: '.link',
    bureaucratOnly: true,
    sortOrder: 10,
  },
];

export interface UnifiedRootFilterOptions {
  isAdminOrBureaucrat?: boolean;
  isSpecialPagesEnabled?: boolean;
  isRecentChangesEnabled?: boolean;
  isDirectoryEnabled?: boolean;
  isPromoStudioEnabled?: boolean;
}

export function getUnifiedRootNavEntries(
  options: UnifiedRootFilterOptions = {}
): UnifiedRootNavEntry[] {
  const {
    isAdminOrBureaucrat = true,
    isSpecialPagesEnabled = true,
    isRecentChangesEnabled = true,
    isDirectoryEnabled = true,
    isPromoStudioEnabled = true,
  } = options;

  return UNIFIED_ROOT_NAV_ENTRIES.filter(entry => {
    if (entry.bureaucratOnly && !isAdminOrBureaucrat) return false;
    if (entry.id === 'special' && !isSpecialPagesEnabled) return false;
    if (
      entry.id === 'recent_changes' &&
      (!isSpecialPagesEnabled || !isRecentChangesEnabled)
    ) {
      return false;
    }
    if (entry.id === 'directory' && !isDirectoryEnabled) return false;
    if (entry.id === 'promo_video' && !isPromoStudioEnabled) return false;
    return true;
  }).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getUnifiedRootNavEntryById(
  id: string
): UnifiedRootNavEntry | undefined {
  return UNIFIED_ROOT_NAV_ENTRIES.find(e => e.id === id);
}

export function navigateToUnifiedRootEntry(
  entry: UnifiedRootNavEntry,
  onNavigateView?: (viewId: UnifiedRootNavId) => void
): void {
  if (onNavigateView) {
    onNavigateView(entry.id);
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.hash = entry.hash;
  }
}

export function navigateToUnifiedExplorerRoot(): void {
  if (typeof window !== 'undefined') {
    window.location.hash = UNIFIED_EXPLORER_HASH;
  }
}
