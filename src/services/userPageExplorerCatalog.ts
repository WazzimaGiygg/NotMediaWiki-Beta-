import type { UserPageTab } from '../components/UserPageView';
import {
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from './firestoreExplorerService';

export const SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH =
  'sistema/administracao/pagina_do_usuario';

export type UserPageExplorerCategoryGroup =
  | 'perfil_conteudo'
  | 'historico_reputacao'
  | 'social_personalizacao'
  | 'aprendizado_pontos';

export const USER_PAGE_EXPLORER_CATEGORY_LABELS: Record<
  UserPageExplorerCategoryGroup,
  string
> = {
  perfil_conteudo: 'Perfil & Conteúdo',
  historico_reputacao: 'Histórico & Reputação',
  social_personalizacao: 'Social & Personalização',
  aprendizado_pontos: 'Aprendizado & Pontos',
};

export interface UserPageExplorerFolderNode {
  id: string;
  kind: 'folder';
  name: string;
  path: string;
  parentPath: string;
  classification: 'Pasta' | 'Pasta de Sistema';
  mimeType: 'inode/directory';
  description: string;
}

export interface UserPageExplorerItem {
  id: string;
  tabId: UserPageTab;
  kind: 'tab_file';
  name: string;
  fileName: string;
  path: string;
  parentPath: string;
  categoryGroup: UserPageExplorerCategoryGroup;
  classification: string;
  mimeType: string;
  extension: string;
  badge: string;
  description: string;
  sourceCollection?: string;
  sortOrder: number;
}

export const USER_PAGE_EXPLORER_FOLDERS: UserPageExplorerFolderNode[] = [
  {
    id: 'sistema',
    kind: 'folder',
    name: 'sistema',
    path: SYSTEM_ROOT_FOLDER_PATH,
    parentPath: '',
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Pasta principal do sistema contendo o setor de administração e as abas classificadas da Página do Usuário.',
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
      'Setor administrativo do Wiki onde também residem as abas organizadas da Página do Usuário.',
  },
  {
    id: 'pagina_do_usuario',
    kind: 'folder',
    name: 'Página do Usuário',
    path: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Todas as 7 abas da Página do Usuário classificadas como arquivos e documentos em navegador de arquivos estilo sistema operacional, preservando suas configurações normais.',
  },
];

export const USER_PAGE_EXPLORER_ITEMS: UserPageExplorerItem[] = [
  {
    id: 'userpage_pagina',
    tabId: 'pagina',
    kind: 'tab_file',
    name: 'Página de Usuário (Wikitext)',
    fileName: 'PaginaDeUsuario.userpage.wiki',
    path: `${SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}/pagina`,
    parentPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    categoryGroup: 'perfil_conteudo',
    classification: 'Página de perfil (Wikitext)',
    mimeType: 'text/x-wiki-userpage',
    extension: '.userpage.wiki',
    badge: 'Perfil',
    description:
      'Exibição e edição da página pessoal do usuário em Wikitext, incluindo infobox, resumo rápido e atalhos para Mudanças Recentes.',
    sourceCollection: 'user_pages',
    sortOrder: 1,
  },
  {
    id: 'userpage_contribuicoes',
    tabId: 'contribuicoes',
    kind: 'tab_file',
    name: 'Contribuições',
    fileName: 'Contribuicoes.contrib.log.json',
    path: `${SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}/contribuicoes`,
    parentPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    categoryGroup: 'historico_reputacao',
    classification: 'Histórico de contribuições',
    mimeType: 'application/x-wiki-user-contributions+json',
    extension: '.contrib.log.json',
    badge: 'Revisões',
    description:
      'Registro cronológico de edições e páginas criadas pelo usuário, com filtros, comparação de diffs e link para Especial:Contribuições.',
    sourceCollection: 'revisions',
    sortOrder: 2,
  },
  {
    id: 'userpage_karma',
    tabId: 'karma',
    kind: 'tab_file',
    name: 'Karma & Reputação',
    fileName: 'KarmaEReputacao.karma.cfg.json',
    path: `${SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}/karma`,
    parentPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    categoryGroup: 'historico_reputacao',
    classification: 'Registro de reputação (Karma)',
    mimeType: 'application/x-wiki-user-karma+json',
    extension: '.karma.cfg.json',
    badge: 'Karma',
    description:
      'Pontuação de reputação editorial, votos recebidos e histórico de eventos de karma associados à conta.',
    sourceCollection: 'users',
    sortOrder: 3,
  },
  {
    id: 'userpage_userboxes',
    tabId: 'userboxes',
    kind: 'tab_file',
    name: 'Userboxes & Condecorações',
    fileName: 'UserboxesECondecoracoes.userboxes.json',
    path: `${SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}/userboxes`,
    parentPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    categoryGroup: 'social_personalizacao',
    classification: 'Coleção de userboxes e condecorações',
    mimeType: 'application/x-wiki-userboxes+json',
    extension: '.userboxes.json',
    badge: 'Insígnias',
    description:
      'Coleção visual de userboxes, medalhas e condecorações exibidas no perfil do usuário.',
    sourceCollection: 'user_pages',
    sortOrder: 4,
  },
  {
    id: 'userpage_discussao',
    tabId: 'discussao',
    kind: 'tab_file',
    name: 'Página de Discussão',
    fileName: 'PaginaDeDiscussao.talk.doc.wiki',
    path: `${SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}/discussao`,
    parentPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    categoryGroup: 'social_personalizacao',
    classification: 'Documento de discussão do usuário',
    mimeType: 'text/x-wiki-user-talk',
    extension: '.talk.doc.wiki',
    badge: 'Discussão',
    description:
      'Canal público de mensagens, avisos editoriais e discussões na página pessoal do usuário com suporte a Wikitext.',
    sourceCollection: 'user_pages',
    sortOrder: 5,
  },
  {
    id: 'userpage_checklist',
    tabId: 'checklist',
    kind: 'tab_file',
    name: 'Checklist & Pontos (3.05.8.b)',
    fileName: 'ChecklistEPontos.checklist.cfg.json',
    path: `${SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}/checklist`,
    parentPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    categoryGroup: 'aprendizado_pontos',
    classification: 'Configuração de checklist e pontos',
    mimeType: 'application/x-wiki-user-checklist+json',
    extension: '.checklist.cfg.json',
    badge: '3.05.8.b',
    description:
      'Acompanhamento de tarefas diárias, progresso mensal e livro contábil de pontuação por logins, edições e avaliações.',
    sourceCollection: 'daily_checklists',
    sortOrder: 6,
  },
  {
    id: 'userpage_tutorial',
    tabId: 'tutorial',
    kind: 'tab_file',
    name: 'Tutorial de Infobox',
    fileName: 'TutorialDeInfobox.infobox.doc.md',
    path: `${SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}/tutorial`,
    parentPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    categoryGroup: 'aprendizado_pontos',
    classification: 'Guia de documentação de infobox',
    mimeType: 'text/x-wiki-tutorial-doc',
    extension: '.infobox.doc.md',
    badge: 'Guia',
    description:
      'Documentação interativa passo a passo para criar, personalizar e inserir infoboxes de usuário em Wikitext.',
    sortOrder: 7,
  },
];

export function getUserPageExplorerFolderByPath(
  path: string
): UserPageExplorerFolderNode | undefined {
  return USER_PAGE_EXPLORER_FOLDERS.find(f => f.path === path);
}

export function getUserPageExplorerItemByTab(
  tabId: UserPageTab
): UserPageExplorerItem | undefined {
  return USER_PAGE_EXPLORER_ITEMS.find(item => item.tabId === tabId);
}

export function classifyUserPageTab(tabId: UserPageTab): {
  classification: string;
  mimeType: string;
  extension: string;
  folderPath: string;
  fileName: string;
} | null {
  const item = getUserPageExplorerItemByTab(tabId);
  if (!item) return null;
  return {
    classification: item.classification,
    mimeType: item.mimeType,
    extension: item.extension,
    folderPath: item.parentPath,
    fileName: item.fileName,
  };
}

export function getUserPageExplorerBreadcrumbs(
  folderPath: string
): Array<{ label: string; path: string }> {
  if (!folderPath) return [];
  const crumbs: Array<{ label: string; path: string }> = [];
  let current = getUserPageExplorerFolderByPath(folderPath);
  const guard = new Set<string>();
  while (current && !guard.has(current.path)) {
    guard.add(current.path);
    crumbs.unshift({ label: current.name, path: current.path });
    if (!current.parentPath) break;
    current = getUserPageExplorerFolderByPath(current.parentPath);
  }
  return crumbs;
}
