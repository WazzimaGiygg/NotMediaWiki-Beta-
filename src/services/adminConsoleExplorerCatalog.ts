import {
  SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
  SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
  SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ADMIN_LGPD_FOLDER_PATH,
  SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
  SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
  SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
  SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
  SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
} from './firestoreExplorerService';

import {
  SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
} from './userPageExplorerCatalog';
import {
  SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
  SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
} from './specialPagesExplorerCatalog';
import { SYSTEM_ADMIN_ARTICLES_FOLDER_PATH } from './articlesExplorerCatalog';
import {
  SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
  SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
  SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
} from './directoryExplorerCatalog';

export {
  SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
  SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
  SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
  SYSTEM_ADMIN_ARTICLES_FOLDER_PATH,
  SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
  SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
  SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
};

export const SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH =
  'sistema/administracao/normas_e_etica';
export const SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH =
  'sistema/administracao/moderacao_e_configuracoes';
export const SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH =
  'sistema/administracao/operacao_e_gamificacao';
export const SYSTEM_INFRASTRUCTURE_FOLDER_PATH = 'sistema/infraestrutura';
export const SYSTEM_DATABASE_FIREBASE_FOLDER_PATH = 'sistema/banco_de_dados_firebase';

export type AdminExplorerNodeKind = 'folder' | 'module';

export type AdminExplorerCategoryGroup =
  | 'navegacao_raiz'
  | 'pedidos_documentos'
  | 'normas_etica'
  | 'moderacao_config'
  | 'operacao_gamificacao'
  | 'pagina_do_usuario'
  | 'paginas_especiais'
  | 'mudancas_recentes'
  | 'artigos'
  | 'artigos_recentes'
  | 'todos_os_usuarios'
  | 'burocratas'
  | 'infraestrutura'
  | 'modulos_sistema';

export interface AdminExplorerFolderNode {
  id: string;
  kind: 'folder';
  name: string;
  path: string;
  parentPath: string;
  categoryGroup: AdminExplorerCategoryGroup;
  classification: 'Pasta' | 'Pasta de Sistema' | 'Pasta de Categoria';
  mimeType: 'inode/directory';
  description: string;
  childCountLabel?: string;
}

export interface AdminExplorerModuleNode {
  id: string;
  tabId: string;
  kind: 'module';
  name: string;
  fileName: string;
  path: string;
  parentPath: string;
  categoryGroup: AdminExplorerCategoryGroup;
  classification: string;
  mimeType: string;
  extension: string;
  badge: string;
  description: string;
  physicalFirestorePath?: string;
  extensionDependency?: string;
  bureaucratOnly?: boolean;
  sortOrder: number;
}

export type AdminExplorerNode = AdminExplorerFolderNode | AdminExplorerModuleNode;

export const ADMIN_EXPLORER_GROUP_LABELS: Record<AdminExplorerCategoryGroup, string> = {
  navegacao_raiz: 'Navegação Principal (/)',
  pedidos_documentos: 'Pedidos em Documentos',
  normas_etica: 'Normas, LGPD & Ética',
  moderacao_config: 'Moderação & Configurações do Wiki',
  operacao_gamificacao: 'Operação & Gamificação',
  pagina_do_usuario: 'Página do Usuário (Abas)',
  paginas_especiais: 'Páginas Especiais',
  mudancas_recentes: 'Mudanças Recentes (Por Mês)',
  artigos: 'Artigos (Por Mês)',
  artigos_recentes: 'Artigos Recentes (Por Mês)',
  todos_os_usuarios: 'Todos os Usuários (Por Mês)',
  burocratas: 'Burocratas (Por Mês)',
  infraestrutura: 'Infraestrutura & Telemetria',
  modulos_sistema: 'Aplicativos, Extensões & Banco de Dados',
};

export const ADMIN_EXPLORER_FOLDERS: AdminExplorerFolderNode[] = [
  {
    id: 'sistema',
    kind: 'folder',
    name: 'sistema',
    path: SYSTEM_ROOT_FOLDER_PATH,
    parentPath: '',
    categoryGroup: 'modulos_sistema',
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Pasta principal do Wiki-site contendo administração, infraestrutura, extensões, verificadores executáveis e banco de dados Firebase.',
  },
  {
    id: 'administracao',
    kind: 'folder',
    name: 'administração',
    path: SYSTEM_ADMIN_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Setor central de administração do Wiki: reúne os pedidos em documentos, normas legais e ética, moderação, configurações globais e operação.',
  },
  {
    id: 'normas_e_etica',
    kind: 'folder',
    name: 'Normas, LGPD & Ética',
    path: SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'normas_etica',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Diretrizes regulatórias (LGPD, Marco Civil da Internet e normas europeias) e conselho de ética para biografias de pessoas vivas (WP:BLP).',
  },
  {
    id: 'moderacao_e_configuracoes',
    kind: 'folder',
    name: 'Moderação & Configurações do Wiki',
    path: SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Ferramentas e configurações normais do Wiki: usuários, avisos globais, templates, anti-spam, domínios permitidos e importação de artigos.',
  },
  {
    id: 'operacao_e_gamificacao',
    kind: 'folder',
    name: 'Operação & Gamificação',
    path: SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'operacao_gamificacao',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Configurações operacionais de engajamento, checklist diário, pontuação e recompensas da comunidade.',
  },
  {
    id: 'pagina_do_usuario',
    kind: 'folder',
    name: 'Página do Usuário',
    path: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'pagina_do_usuario',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Todas as 7 abas da Página do Usuário (Perfil, Contribuições, Karma, Userboxes, Discussão, Checklist & Pontos e Tutorial de Infobox) classificadas em arquivos OS.',
  },
  {
    id: 'paginas_especiais',
    kind: 'folder',
    name: 'Páginas Especiais',
    path: SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'paginas_especiais',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Índice completo de Páginas Especiais classificadas como arquivos e ferramentas administrativas em navegador de arquivos estilo OS.',
  },
  {
    id: 'mudancas_recentes',
    kind: 'folder',
    name: 'Mudanças Recentes',
    path: SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'mudancas_recentes',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Alterações do Wiki organizadas por mês (AAAA-MM), exibindo apenas um mês por vez para não sobrecarregar a página.',
  },
  {
    id: 'artigos',
    kind: 'folder',
    name: 'Artigos',
    path: SYSTEM_ADMIN_ARTICLES_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'artigos',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Todos os artigos do Wiki organizados em pastas mensais (AAAA-MM), limitando a exibição por mês para não sobrecarregar a página.',
  },
  {
    id: 'artigos_recentes',
    kind: 'folder',
    name: 'Artigos Recentes',
    path: SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'artigos_recentes',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Artigos recentes da página inicial organizados em pastas mensais (AAAA-MM), exibindo apenas um mês por vez para não sobrecarregar a página.',
  },
  {
    id: 'todos_os_usuarios',
    kind: 'folder',
    name: 'Todos os Usuários',
    path: SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'todos_os_usuarios',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Diretório completo de usuários cadastrados organizado em pastas mensais (AAAA-MM), preservando busca, filtros por papel e ordenação.',
  },
  {
    id: 'burocratas',
    kind: 'folder',
    name: 'Burocratas',
    path: SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'burocratas',
    classification: 'Pasta de Categoria',
    mimeType: 'inode/directory',
    description:
      'Corpo oficial de burocratas e administradores organizado em pastas mensais (AAAA-MM), mantendo o gerenciamento de extensões e atalhos originais.',
  },
  {
    id: 'conselho_de_arbitragem',
    kind: 'folder',
    name: 'Conselho de Arbitragem (ArbCom)',
    path: SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Requerimentos e acórdãos arbitrais classificados como Pedido em documento (Arbitragem) (.arb.doc.json).',
  },
  {
    id: 'verificacao_de_contas',
    kind: 'folder',
    name: 'Gestão de Verificação de Contas & Correlação Automática',
    path: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Investigações CheckUser e correlação de contas classificadas como Pedido em documento (CheckUser / Verificação) (.cu.doc.json).',
  },
  {
    id: 'avaliacao_de_desbloqueio',
    kind: 'folder',
    name: 'Avaliação de Desbloqueio (Revisão de Sanções)',
    path: SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Apelações de revisão de sanções classificadas como Pedido em documento (Desbloqueio) (.unb.doc.json).',
  },
  {
    id: 'solicitacoes_exclusao_lgpd',
    kind: 'folder',
    name: 'Central de Solicitações de Exclusão (LGPD / Oversight)',
    path: SYSTEM_ADMIN_LGPD_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Solicitações Art. 18 LGPD e Marco Civil classificadas como Pedido em documento (Exclusão LGPD / Oversight) (.lgpd.doc.json).',
  },
  {
    id: 'contato_emergencia_24h',
    kind: 'folder',
    name: 'Contato de Emergência & Plantão 24/7',
    path: SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
    parentPath: SYSTEM_ADMIN_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Chamados críticos SOS classificados como Pedido em documento (Emergência 24/7) (.sos.doc.json).',
  },
  {
    id: 'infraestrutura',
    kind: 'folder',
    name: 'Infraestrutura & Telemetria',
    path: SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    categoryGroup: 'infraestrutura',
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Histórico & Diffs, logs de microsserviços, Service Mesh, EventStreams, migração PHP e console API Workbench.',
  },
  {
    id: 'extensoes',
    kind: 'folder',
    name: 'extensões',
    path: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Pasta de extensões dentro de sistema. Abriga a Pasta das extensões e módulos editáveis.',
  },
  {
    id: 'pasta_das_extensoes',
    kind: 'folder',
    name: 'Pasta das extensões',
    path: SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
    parentPath: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Extensões do sistema classificadas como Arquivo de aplicação editável (.ext.json).',
  },
  {
    id: 'verificadores_bots',
    kind: 'folder',
    name: 'Verificadores de Bots',
    path: SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Verificadores automáticos de bots classificados como Aplicativo executável (.bot.exe).',
  },
  {
    id: 'verificador_vpn_proxies_telematica',
    kind: 'folder',
    name: 'Verificador de VPN, Proxies e Auditoria Telemática',
    path: SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    description:
      'Verificador de rede, VPN, proxies e telemetria classificado como Aplicativo executável (.vpn.exe).',
  },
  {
    id: 'banco_de_dados_firebase',
    kind: 'folder',
    name: 'Firebase Cloud (Banco de Dados)',
    path: SYSTEM_DATABASE_FIREBASE_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Pasta de Sistema',
    mimeType: 'inode/directory',
    description:
      'Gerenciamento do banco de dados Cloud Firestore com coleções como Pastas e documentos JSON como Arquivo texto.',
  },
];

export const ADMIN_EXPLORER_MODULES: AdminExplorerModuleNode[] = [
  // Pedidos em documentos (já classificados nas 5 pastas individuais)
  {
    id: 'mod_arbitration',
    tabId: 'arbitration',
    kind: 'module',
    name: 'Conselho de Arbitragem',
    fileName: 'ConselhoDeArbitragem.arb.doc.json',
    path: `${SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH}/arbitration`,
    parentPath: SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pedido em documento (Arbitragem)',
    mimeType: 'application/x-wiki-request-arbitration+json',
    extension: '.arb.doc.json',
    badge: 'ArbCom',
    description:
      'Console de deliberação arbitral, recursos de conduta e acórdãos do Conselho de Arbitragem (ArbCom).',
    physicalFirestorePath: 'arbitration_cases',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 1,
  },
  {
    id: 'mod_checkuser',
    tabId: 'checkuser',
    kind: 'module',
    name: 'Verificação de Contas (Fantoches)',
    fileName: 'VerificacaoDeContas.cu.doc.json',
    path: `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/checkuser`,
    parentPath: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pedido em documento (CheckUser / Verificação)',
    mimeType: 'application/x-wiki-request-checkuser+json',
    extension: '.cu.doc.json',
    badge: 'CheckUser',
    description:
      'Investigações CheckUser, correlação automática de contas vinculadas e bloqueios de faixa IP.',
    physicalFirestorePath: 'checkuser_investigations',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 2,
  },
  {
    id: 'mod_unblock',
    tabId: 'unblock',
    kind: 'module',
    name: 'Avaliação de Desbloqueio',
    fileName: 'AvaliacaoDeDesbloqueio.unb.doc.json',
    path: `${SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH}/unblock`,
    parentPath: SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pedido em documento (Desbloqueio)',
    mimeType: 'application/x-wiki-request-unblock+json',
    extension: '.unb.doc.json',
    badge: 'Revisão',
    description:
      'Revisão proporcional de sanções e análise de apelações de usuários bloqueados.',
    physicalFirestorePath: 'unblock_requests',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 3,
  },
  {
    id: 'mod_data_removal',
    tabId: 'data_removal',
    kind: 'module',
    name: 'Pedido de Remoção de Dados',
    fileName: 'SolicitacoesExclusaoLGPD.lgpd.doc.json',
    path: `${SYSTEM_ADMIN_LGPD_FOLDER_PATH}/data_removal`,
    parentPath: SYSTEM_ADMIN_LGPD_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pedido em documento (Exclusão LGPD / Oversight)',
    mimeType: 'application/x-wiki-request-lgpd+json',
    extension: '.lgpd.doc.json',
    badge: 'Oversight',
    description:
      'Central de solicitações de exclusão, supressão definitiva (Oversight) e atendimento LGPD Art. 18.',
    physicalFirestorePath: 'data_removals',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 4,
  },
  {
    id: 'mod_emergency',
    tabId: 'emergency',
    kind: 'module',
    name: 'Contato de Emergência',
    fileName: 'PlantaoEmergencia24h.sos.doc.json',
    path: `${SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH}/emergency`,
    parentPath: SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
    categoryGroup: 'pedidos_documentos',
    classification: 'Pedido em documento (Emergência 24/7)',
    mimeType: 'application/x-wiki-request-emergency+json',
    extension: '.sos.doc.json',
    badge: '24/7 SOS',
    description:
      'Canal prioritário de contingência 24/7, ordens judiciais urgentes e resposta imediata a crises.',
    physicalFirestorePath: 'emergency_reports',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 5,
  },

  // Normas, LGPD & Ética
  {
    id: 'mod_lgpd_rules',
    tabId: 'lgpd_rules',
    kind: 'module',
    name: 'Regras LGPD e Marco Civil',
    fileName: 'RegrasLGPD_MarcoCivil.norma.cfg.json',
    path: `${SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH}/lgpd_rules`,
    parentPath: SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH,
    categoryGroup: 'normas_etica',
    classification: 'Configuração de norma jurídica',
    mimeType: 'application/x-wiki-policy-config+json',
    extension: '.norma.cfg.json',
    badge: 'Legislação BR',
    description:
      'Base normativa e parâmetros de conformidade LGPD, Marco Civil da Internet e normas europeias (RGPD/DSA/NIS2).',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 10,
  },
  {
    id: 'mod_blp_ethics',
    tabId: 'blp_ethics',
    kind: 'module',
    name: 'Conselho de Ética (Pessoas Vivas)',
    fileName: 'ConselhoDeEticaBLP.blp.cfg.json',
    path: `${SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH}/blp_ethics`,
    parentPath: SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH,
    categoryGroup: 'normas_etica',
    classification: 'Documento de diretriz ética',
    mimeType: 'application/x-wiki-ethics-policy+json',
    extension: '.blp.cfg.json',
    badge: 'WP:BLP',
    description:
      'Monitoramento ético e revisão de biografias de pessoas vivas (WP:BLP), difamação e privacidade.',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 11,
  },

  // Moderação & Configurações do Wiki
  {
    id: 'mod_users',
    tabId: 'users',
    kind: 'module',
    name: 'Gerenciamento de Usuários',
    fileName: 'GerenciamentoDeUsuarios.users.cfg.json',
    path: `${SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH}/users`,
    parentPath: SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Diretório de contas e permissões',
    mimeType: 'application/x-wiki-users-config+json',
    extension: '.users.cfg.json',
    badge: 'Moderação',
    description:
      'Gestão de contas cadastradas, papéis (editor, sysop, bureaucrat), bloqueios, 2FA e histórico de ações.',
    physicalFirestorePath: 'users',
    sortOrder: 20,
  },
  {
    id: 'mod_site_notice',
    tabId: 'site_notice',
    kind: 'module',
    name: 'Avisos Globais (SiteNotice)',
    fileName: 'AvisosGlobaisSiteNotice.sitenotice.cfg.json',
    path: `${SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH}/site_notice`,
    parentPath: SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Configuração de aviso global',
    mimeType: 'application/x-wiki-sitenotice-config+json',
    extension: '.sitenotice.cfg.json',
    badge: 'SiteNotice',
    description:
      'Publicação e agendamento de banners e avisos globais exibidos no topo de todas as páginas do Wiki.',
    physicalFirestorePath: 'site_notices',
    sortOrder: 21,
  },
  {
    id: 'mod_templates',
    tabId: 'templates',
    kind: 'module',
    name: 'Gerenciar Templates',
    fileName: 'PredefinicoesTemplates.tpl.cfg.json',
    path: `${SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH}/templates`,
    parentPath: SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Biblioteca de pré-definições',
    mimeType: 'application/x-wiki-templates-config+json',
    extension: '.tpl.cfg.json',
    badge: 'Firebase NS10',
    description:
      'Administração de predefinições e infocaixas do namespace 10 sincronizadas com o Firebase e pré-visualização Wikitext.',
    physicalFirestorePath: 'articles',
    sortOrder: 22,
  },
  {
    id: 'mod_antispam',
    tabId: 'antispam',
    kind: 'module',
    name: 'Proteção Anti-Spam',
    fileName: 'ProtecaoAntiSpam.spam.cfg.json',
    path: `${SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH}/antispam`,
    parentPath: SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Configuração de segurança anti-spam',
    mimeType: 'application/x-wiki-antispam-config+json',
    extension: '.spam.cfg.json',
    badge: 'SpamGuard',
    description:
      'Regras de bloqueio de spam, incidentes registrados e controles preventivos de abuso automatizado.',
    physicalFirestorePath: 'spam_incidents',
    extensionDependency: 'SpamBlacklist',
    sortOrder: 23,
  },
  {
    id: 'mod_domains',
    tabId: 'domains',
    kind: 'module',
    name: 'Domínios Permitidos',
    fileName: 'DominiosPermitidos.domains.cfg.json',
    path: `${SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH}/domains`,
    parentPath: SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Política de domínios permitidos',
    mimeType: 'application/x-wiki-domains-policy+json',
    extension: '.domains.cfg.json',
    badge: 'Burocrata',
    description:
      'Lista oficial de domínios externos autorizados para links e referências nas páginas do Wiki.',
    physicalFirestorePath: 'allowed_domains',
    sortOrder: 24,
  },
  {
    id: 'mod_import_articles',
    tabId: 'import_articles',
    kind: 'module',
    name: 'Importar Artigos',
    fileName: 'ImportadorDeArtigos.import.tool.json',
    path: `${SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH}/import_articles`,
    parentPath: SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
    categoryGroup: 'moderacao_config',
    classification: 'Ferramenta de importação',
    mimeType: 'application/x-wiki-importer-tool+json',
    extension: '.import.tool.json',
    badge: 'Sem Wikipédia',
    description:
      'Importação de artigos externos (sem Wikipédia), conversão de configurações e envio de dumps XML.',
    bureaucratOnly: true,
    sortOrder: 25,
  },

  // Operação & Gamificação
  {
    id: 'mod_daily_checklist',
    tabId: 'daily_checklist',
    kind: 'module',
    name: 'Checklist Diário & Pontos',
    fileName: 'ChecklistDiarioPontos.gamif.cfg.json',
    path: `${SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH}/daily_checklist`,
    parentPath: SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH,
    categoryGroup: 'operacao_gamificacao',
    classification: 'Configuração de gamificação',
    mimeType: 'application/x-wiki-gamification-config+json',
    extension: '.gamif.cfg.json',
    badge: '3.05.8.b',
    description:
      'Administração de tarefas diárias, critérios de pontuação e acompanhamento de progresso editorial.',
    extensionDependency: 'DailyChecklist',
    sortOrder: 30,
  },

  // Infraestrutura & Telemetria
  {
    id: 'mod_history',
    tabId: 'history',
    kind: 'module',
    name: 'Histórico & Diffs',
    fileName: 'HistoricoEDiffs.ledger.log.json',
    path: `${SYSTEM_INFRASTRUCTURE_FOLDER_PATH}/history`,
    parentPath: SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
    categoryGroup: 'infraestrutura',
    classification: 'Registro de auditoria (Ledger)',
    mimeType: 'application/x-wiki-ledger-log+json',
    extension: '.ledger.log.json',
    badge: 'Ledger',
    description:
      'Comparador de revisões, diferenças entre versões e auditoria histórica de artigos do Wiki.',
    physicalFirestorePath: 'revisions',
    extensionDependency: 'DiffLedger',
    sortOrder: 40,
  },
  {
    id: 'mod_logs',
    tabId: 'logs',
    kind: 'module',
    name: 'Logs de Microsserviços',
    fileName: 'LogsMicrosservicos.service.log',
    path: `${SYSTEM_INFRASTRUCTURE_FOLDER_PATH}/logs`,
    parentPath: SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
    categoryGroup: 'infraestrutura',
    classification: 'Arquivo de log em tempo real',
    mimeType: 'text/x-wiki-service-log',
    extension: '.service.log',
    badge: 'Realtime',
    description:
      'Monitoramento de registros operacionais e eventos emitidos pelos serviços de backend.',
    extensionDependency: 'MicroserviceLogs',
    sortOrder: 41,
  },
  {
    id: 'mod_mesh',
    tabId: 'mesh',
    kind: 'module',
    name: 'Service Mesh & Telemetria',
    fileName: 'ServiceMeshTelemetria.mesh.sys',
    path: `${SYSTEM_INFRASTRUCTURE_FOLDER_PATH}/mesh`,
    parentPath: SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
    categoryGroup: 'infraestrutura',
    classification: 'Console de telemetria',
    mimeType: 'application/x-wiki-mesh-console+json',
    extension: '.mesh.sys',
    badge: 'Cluster',
    description:
      'Topologia da malha de serviços, saúde dos nós e métricas agregadas do cluster.',
    extensionDependency: 'ServiceMeshTelemetry',
    sortOrder: 42,
  },
  {
    id: 'mod_events',
    tabId: 'events',
    kind: 'module',
    name: 'EventStreams',
    fileName: 'EventStreams.stream.sys',
    path: `${SYSTEM_INFRASTRUCTURE_FOLDER_PATH}/events`,
    parentPath: SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
    categoryGroup: 'infraestrutura',
    classification: 'Fluxo de eventos (SSE / Kafka)',
    mimeType: 'application/x-wiki-eventstream+json',
    extension: '.stream.sys',
    badge: 'SSE / Kafka',
    description:
      'Acompanhamento de eventos editoriais em fluxo contínuo com links diretos para artigos e diffs.',
    extensionDependency: 'EventStreams',
    sortOrder: 43,
  },
  {
    id: 'mod_migration',
    tabId: 'migration',
    kind: 'module',
    name: 'PHP Migration',
    fileName: 'PhpMigrationRosetta.rosetta.sys',
    path: `${SYSTEM_INFRASTRUCTURE_FOLDER_PATH}/migration`,
    parentPath: SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
    categoryGroup: 'infraestrutura',
    classification: 'Ferramenta de migração',
    mimeType: 'application/x-wiki-migration-tool+json',
    extension: '.rosetta.sys',
    badge: 'Rosetta',
    description:
      'Explorador de migração de componentes PHP legados do MediaWiki para TypeScript / Node.js.',
    extensionDependency: 'PhpMigrationRosetta',
    sortOrder: 44,
  },
  {
    id: 'mod_workbench',
    tabId: 'workbench',
    kind: 'module',
    name: 'API Workbench',
    fileName: 'ApiWorkbench.api.sys',
    path: `${SYSTEM_INFRASTRUCTURE_FOLDER_PATH}/workbench`,
    parentPath: SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
    categoryGroup: 'infraestrutura',
    classification: 'Console de API REST',
    mimeType: 'application/x-wiki-api-workbench+json',
    extension: '.api.sys',
    badge: 'REST',
    description:
      'Bancada interativa para inspeção e teste de endpoints REST administrativos do Wiki.',
    extensionDependency: 'ApiWorkbench',
    sortOrder: 45,
  },

  // Módulos de Sistema já classificados em turnos anteriores
  {
    id: 'mod_extensions',
    tabId: 'extensions',
    kind: 'module',
    name: 'Extensões do Sistema',
    fileName: 'GerenciadorExtensoes.ext.json',
    path: `${SYSTEM_EXTENSIONS_INNER_FOLDER_PATH}/extensions`,
    parentPath: SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Arquivo de aplicação editável',
    mimeType: 'application/x-wiki-extension+json',
    extension: '.ext.json',
    badge: 'Special:Version',
    description:
      'Gerenciamento de todas as extensões do Wiki-site com navegador de arquivos dentro de sistema > extensões > Pasta das extensões.',
    physicalFirestorePath: 'extensions',
    sortOrder: 50,
  },
  {
    id: 'mod_bots',
    tabId: 'bots',
    kind: 'module',
    name: 'Agente de Bots (4.1.1.8T.1)',
    fileName: 'VerificadoresDeBots.bot.exe',
    path: `${SYSTEM_BOT_VERIFIERS_FOLDER_PATH}/bots`,
    parentPath: SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Aplicativo executável',
    mimeType: 'application/x-wiki-bot-executable+json',
    extension: '.bot.exe',
    badge: '4.1.1.8T',
    description:
      'Verificadores de bots executáveis (recentes e todos os artigos) organizados em sistema > Verificadores de Bots.',
    physicalFirestorePath: 'bot_agents_config',
    extensionDependency: 'BotManager',
    sortOrder: 51,
  },
  {
    id: 'mod_vpn_checker',
    tabId: 'vpn_checker',
    kind: 'module',
    name: 'Verificador de VPN e Redes',
    fileName: 'VerificadorVpnProxiesTelematica.vpn.exe',
    path: `${SYSTEM_VPN_TELEMETRY_FOLDER_PATH}/vpn_checker`,
    parentPath: SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Aplicativo executável',
    mimeType: 'application/x-wiki-vpn-executable+json',
    extension: '.vpn.exe',
    badge: 'Anti-Proxy',
    description:
      'Verificador de VPN, Proxies e Auditoria Telemática executável (recentes e todos) em sistema.',
    physicalFirestorePath: 'vpn_detections',
    extensionDependency: 'GovernanceAndCompliance',
    sortOrder: 52,
  },
  {
    id: 'mod_firebase',
    tabId: 'firebase',
    kind: 'module',
    name: 'Firebase Cloud',
    fileName: 'ExploradorBancoFirebase.json',
    path: `${SYSTEM_DATABASE_FIREBASE_FOLDER_PATH}/firebase`,
    parentPath: SYSTEM_DATABASE_FIREBASE_FOLDER_PATH,
    categoryGroup: 'modulos_sistema',
    classification: 'Arquivo texto',
    mimeType: 'text/plain',
    extension: '.json',
    badge: 'Firestore',
    description:
      'Explorador OS completo do banco de dados Cloud Firestore com coleções como Pastas e documentos JSON como Arquivo texto.',
    sortOrder: 53,
  },
];

export function getAdminExplorerFolderByPath(
  path: string
): AdminExplorerFolderNode | undefined {
  return ADMIN_EXPLORER_FOLDERS.find(f => f.path === path);
}

export function getAdminExplorerModuleByTabId(
  tabId: string
): AdminExplorerModuleNode | undefined {
  return ADMIN_EXPLORER_MODULES.find(m => m.tabId === tabId);
}

export function getAdminExplorerChildren(
  folderPath: string,
  options: { canImportArticles?: boolean } = {}
): AdminExplorerNode[] {
  const canImport = options.canImportArticles ?? true;
  const childFolders = ADMIN_EXPLORER_FOLDERS.filter(f => f.parentPath === folderPath);
  const childModules = ADMIN_EXPLORER_MODULES.filter(
    m => m.parentPath === folderPath && (!m.bureaucratOnly || canImport)
  ).sort((a, b) => a.sortOrder - b.sortOrder);

  return [...childFolders, ...childModules];
}

export function getAdminExplorerBreadcrumbs(
  folderPath: string
): Array<{ label: string; path: string }> {
  if (!folderPath) return [];
  const crumbs: Array<{ label: string; path: string }> = [];
  let current = getAdminExplorerFolderByPath(folderPath);
  const guard = new Set<string>();
  while (current && !guard.has(current.path)) {
    guard.add(current.path);
    crumbs.unshift({ label: current.name, path: current.path });
    if (!current.parentPath) break;
    current = getAdminExplorerFolderByPath(current.parentPath);
  }
  return crumbs;
}

export function getAdminExplorerVisibleModules(options: {
  canImportArticles?: boolean;
} = {}): AdminExplorerModuleNode[] {
  const canImport = options.canImportArticles ?? true;
  return ADMIN_EXPLORER_MODULES.filter(m => !m.bureaucratOnly || canImport);
}

export function countModulesInsideFolder(
  folderPath: string,
  options: { canImportArticles?: boolean } = {}
): number {
  const modules = getAdminExplorerVisibleModules(options);
  if (!folderPath) return modules.length;
  return modules.filter(
    m => m.parentPath === folderPath || m.path.startsWith(`${folderPath}/`)
  ).length;
}

export function classifyAdminConfigTab(tabId: string): {
  classification: string;
  mimeType: string;
  extension: string;
  folderPath: string;
} | null {
  const mod = getAdminExplorerModuleByTabId(tabId);
  if (!mod) return null;
  return {
    classification: mod.classification,
    mimeType: mod.mimeType,
    extension: mod.extension,
    folderPath: mod.parentPath,
  };
}
