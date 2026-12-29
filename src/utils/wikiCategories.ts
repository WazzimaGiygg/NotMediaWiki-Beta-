import { Article } from '../types';
import { parseTitle } from './namespaces';

/**
 * Mapeamento de relações pai-filho convencionais de enciclopédia (pt/en),
 * complementado dinamicamente por tags [[Categoria:Pai]] nas próprias páginas Categoria:.
 */
export const CATEGORY_HIERARCHY_PARENTS: Record<string, string> = {
  'Software Livre': 'Software',
  'Free software': 'Software',
  'Software de Wiki': 'Software',
  'Wiki software': 'Software',
  'Node.js software': 'Software',
  'Server software': 'Software',
  'Software architecture': 'Computação',
  'Arquitetura de software': 'Computação',
  'Sistemas Operacionais': 'Computação',
  'Sistemas distribuídos': 'Computação',
  'Distributed computing': 'Computação',
  'Computer systems': 'Computação',
  'Linguagens de Programação': 'Ciência da Computação',
  'JavaScript': 'Linguagens de Programação',
  'Inteligência Artificial': 'Ciência da Computação',
  'Algoritmos': 'Ciência da Computação',
  'Parsers': 'Wikimedia technology',
  'Wikimedia technology': 'Wikimedia Foundation',
  'História do Brasil': 'Brasil e Lusofonia',
  'Geografia do Brasil': 'Brasil e Lusofonia',
  'Física Quântica': 'Física',
  'Astrofísica': 'Física',
  'História': 'Ciências Humanas e Sociais',
  'Geografia': 'Ciências Humanas e Sociais',
  'Biologia': 'Ciências da Natureza',
  'Química': 'Ciências da Natureza',
  'Matemática': 'Ciências Exatas',
  'Física': 'Ciências Exatas',
  'Tecnologia': 'Ciência e Tecnologia',
  'Ciência da Computação': 'Ciência e Tecnologia',
  'Computação': 'Ciência e Tecnologia',
  'Software': 'Tecnologia',
  // Categorias e subcategorias administrativas (GEW.19.C.1324.7EA)
  'Discussão e Desbloqueio': 'Administração da Wiki',
  'Pedidos de desbloqueio': 'Discussão e Desbloqueio',
  'Revisão de bloqueios': 'Discussão e Desbloqueio',
  'Discussões de apelação': 'Discussão e Desbloqueio',
  'Sanções e suspensões temporárias': 'Discussão e Desbloqueio',
  'Verificação de Contas': 'Administração da Wiki',
  'CheckUser e auditoria de contas': 'Verificação de Contas',
  'Contas alternativas declaradas': 'Verificação de Contas',
  'Investigação de fantoches': 'Verificação de Contas',
  'Bloqueios de faixa CIDR e ASN': 'Verificação de Contas',
  'Arbitragem e Mediação': 'Administração da Wiki',
  'Casos do Conselho de Arbitragem': 'Arbitragem e Mediação',
  'Mediação de conflitos editoriais': 'Arbitragem e Mediação',
  'Decisões vinculativas': 'Arbitragem e Mediação',
  'Segurança e Anti-Vandalismo': 'Administração da Wiki',
  'Alertas de possível vandalismo': 'Segurança e Anti-Vandalismo',
  'Incidentes de anti-spam': 'Segurança e Anti-Vandalismo',
  'Proteção de páginas': 'Segurança e Anti-Vandalismo',
  'Verificação de VPN e proxy': 'Segurança e Anti-Vandalismo',
  'Privacidade e Conformidade Legal': 'Administração da Wiki',
  'Remoção de dados (LGPD)': 'Privacidade e Conformidade Legal',
  'Notificações DSA e Marco Civil': 'Privacidade e Conformidade Legal',
  'Supressão e Oversight': 'Privacidade e Conformidade Legal',
  'Ética e biografias de pessoas vivas': 'Privacidade e Conformidade Legal',
  'Governança e Permissões': 'Administração da Wiki',
  'Ações de burocratas e sysops': 'Governança e Permissões',
  'Gestão de extensões e módulos': 'Governança e Permissões',
  'Políticas e diretrizes internas': 'Governança e Permissões',
  'Discussões de consenso comunitário': 'Governança e Permissões',
  'Manutenção Editorial': 'Administração da Wiki',
  'Eliminação rápida': 'Manutenção Editorial',
  'Fusões e redirecionamentos': 'Manutenção Editorial',
  'Páginas sem fontes': 'Manutenção Editorial',
};

export interface AdminCategorySubDefinition {
  name: string;
  description: string;
  adminHash?: string;
}

export interface AdminCategoryGroupDefinition {
  name: string;
  description: string;
  adminHash?: string;
  subcategories: AdminCategorySubDefinition[];
}

export const ADMIN_CATEGORY_SCOPE_ROOT = 'Administração da Wiki';

/**
 * Taxonomia oficial de categorias e subcategorias administrativas (GEW.19.C.1324.7EA).
 */
export const ADMINISTRATIVE_CATEGORY_TREE: AdminCategoryGroupDefinition[] = [
  {
    name: 'Discussão e Desbloqueio',
    description:
      'Discussões, revisões e pedidos de desbloqueio de contas, IPs e faixas bloqueadas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Pedidos de desbloqueio',
        description: 'Fila de solicitações formais de desbloqueio enviadas por usuários.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de bloqueios',
        description: 'Análise administrativa de bloqueios contestados ou expirados.',
        adminHash: '#/admin',
      },
      {
        name: 'Discussões de apelação',
        description: 'Registros deliberativos entre editores e administradores sobre recursos.',
        adminHash: '#/admin',
      },
      {
        name: 'Sanções e suspensões temporárias',
        description: 'Acompanhamento de medidas disciplinares e restrições parciais.',
        adminHash: '#/admin',
      },
      {
        name: 'Reabilitação de contas',
        description: 'Avaliação de retorno gradual de editores após cumprimento de bloqueio.',
        adminHash: '#/admin',
      },
      {
        name: 'Desbloqueio de IP dinâmico',
        description: 'Liberação de endereços IP compartilhados afetados por bloqueios colaterais.',
        adminHash: '#/admin',
      },
      {
        name: 'Apelações de bloqueio global',
        description: 'Recursos referentes a bloqueios aplicados em todo o ecossistema.',
        adminHash: '#/admin',
      },
      {
        name: 'Pedidos de desbloqueio por e-mail',
        description: 'Solicitações enviadas externamente por usuários impossibilitados de editar.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Verificação de Contas',
    description:
      'Auditorias CheckUser, verificação de vínculos entre contas e controle de contas alternativas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'CheckUser e auditoria de contas',
        description: 'Consultas técnicas registradas para prevenção de abuso e evasão de bloqueio.',
        adminHash: '#/admin',
      },
      {
        name: 'Contas alternativas declaradas',
        description: 'Registro transparente de contas secundárias legítimas vinculadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Investigação de fantoches',
        description: 'Casos de suspeita de sockpuppet em análise pela equipe CheckUser.',
        adminHash: '#/admin',
      },
      {
        name: 'Bloqueios de faixa CIDR e ASN',
        description: 'Políticas de contenção de sub-redes e provedores abusivos.',
        adminHash: '#/admin',
      },
      {
        name: 'Solicitações de verificação de identidade',
        description: 'Pedidos voluntários de confirmação de autoria e contas oficiais.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditorias de acesso suspeito',
        description: 'Análise preventiva de logins anômalos, proxies e tentativas de invasão.',
        adminHash: '#/admin',
      },
      {
        name: 'Detecção de evasão de bloqueio',
        description: 'Apuração de contas criadas para contornar sanções vigentes.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de contas compartilhadas',
        description: 'Verificação de uso coletivo não autorizado de credenciais.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Arbitragem e Mediação',
    description:
      'Processos do Conselho de Arbitragem, mediação editorial e decisões vinculativas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Casos do Conselho de Arbitragem',
        description: 'Dossiês em votação ou encerrados pelos árbitros da wiki.',
        adminHash: '#/admin',
      },
      {
        name: 'Mediação de conflitos editoriais',
        description: 'Tentativas formais de consenso em disputas de conteúdo.',
        adminHash: '#/admin',
      },
      {
        name: 'Decisões vinculativas',
        description: 'Deliberações finais e precedentes normativos da comunidade.',
        adminHash: '#/admin',
      },
      {
        name: 'Recursos ao Conselho',
        description: 'Contestações formais de medidas administrativas anteriores.',
        adminHash: '#/admin',
      },
      {
        name: 'Acordos comunitários',
        description: 'Termos de conduta editorial pactuados após mediação.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Segurança e Anti-Vandalismo',
    description:
      'Monitoramento de vandalismo, filtros anti-spam, proteção de páginas e verificação de VPN.',
    adminHash: '#/antispam',
    subcategories: [
      {
        name: 'Alertas de possível vandalismo',
        description: 'Revisão de edições publicadas após ignorar o alerta preventivo.',
        adminHash: '#/admin',
      },
      {
        name: 'Incidentes de anti-spam',
        description: 'Registros bloqueados ou sinalizados pelo motor anti-spam.',
        adminHash: '#/antispam',
      },
      {
        name: 'Proteção de páginas',
        description: 'Páginas em semiproteção, proteção total ou exclusiva de sysops.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de VPN e proxy',
        description: 'Controles preventivos contra proxies abertos e anonimizadores.',
        adminHash: '#/vpn',
      },
      {
        name: 'Filtros de abuso e regex',
        description: 'Ajustes de regras automáticas contra spam, vandalismo e links abusivos.',
        adminHash: '#/antispam',
      },
      {
        name: 'Quarentena de links externos',
        description: 'Domínios em revisão antes de serem liberados ou bloqueados na wiki.',
        adminHash: '#/antispam',
      },
      {
        name: 'Reversões em massa e rollback',
        description: 'Restauração rápida de múltiplas páginas afetadas por vandalismo.',
        adminHash: '#/admin',
      },
      {
        name: 'Lista de domínios bloqueados (SpamBlacklist)',
        description: 'Gestão de URLs e domínios proibidos em edições e discussões.',
        adminHash: '#/antispam',
      },
    ],
  },
  {
    name: 'Privacidade e Conformidade Legal',
    description:
      'Demandas LGPD, Marco Civil da Internet, DSA/RGPD europeu e diretrizes éticas de BLP.',
    adminHash: '#/privacidade',
    subcategories: [
      {
        name: 'Remoção de dados (LGPD)',
        description: 'Solicitações de exclusão ou anonimização de dados pessoais.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Notificações DSA e Marco Civil',
        description: 'Comunicações legais de conteúdo ilícito e decisões motivadas.',
        adminHash: '#/dsa',
      },
      {
        name: 'Supressão e Oversight',
        description: 'Ocultação técnica de revisões com exposição indevida de dados.',
        adminHash: '#/admin',
      },
      {
        name: 'Ética e biografias de pessoas vivas',
        description: 'Revisões sensíveis sob as políticas de BLP e difamação.',
        adminHash: '#/blp',
      },
      {
        name: 'Pedidos de acesso a dados (Art. 18 LGPD)',
        description: 'Solicitações de portabilidade, confirmação e correção de dados pessoais.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Relatórios de transparência',
        description: 'Publicações periódicas de solicitações legais e moderação.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Governança e Permissões',
    description:
      'Gestão administrativa de burocratas, sysops, extensões e políticas internas.',
    adminHash: '#/burocratas',
    subcategories: [
      {
        name: 'Ações de burocratas e sysops',
        description: 'Concessão de cargos, registros globais e avisos do sistema.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Gestão de extensões e módulos',
        description: 'Configuração de extensões ativas no motor da wiki.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Políticas e diretrizes internas',
        description: 'Regras oficiais de conduta, edição e uso administrativo.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Discussões de consenso comunitário',
        description: 'Consultas e propostas estruturais em debate.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Nomeação de administradores',
        description: 'Candidaturas e avaliações para atribuição de permissões de sysop.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Revisão de bots e scripts automáticos',
        description: 'Autorização e acompanhamento de tarefas automatizadas na wiki.',
        adminHash: '#/burocratas',
      },
    ],
  },
  {
    name: 'Manutenção Editorial',
    description:
      'Filas administrativas de higiene editorial, eliminação, fusões e verificabilidade.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Eliminação rápida',
        description: 'Páginas propostas para remoção sumária conforme critérios.',
      },
      {
        name: 'Fusões e redirecionamentos',
        description: 'Organização de títulos duplicados e redirecionamentos.',
      },
      {
        name: 'Páginas sem fontes',
        description: 'Artigos sinalizados que precisam de referências verificáveis.',
      },
      {
        name: 'Esboços e expansão',
        description: 'Artigos curtos aguardando aprofundamento e estruturação editorial.',
      },
      {
        name: 'Revisão ortográfica e estilo',
        description: 'Verbetes em adequação às convenções de redação da enciclopédia.',
      },
      {
        name: 'Verificação de fontes e referências',
        description: 'Checagem de citações, links quebrados e confiabilidade bibliográfica.',
      },
    ],
  },
  {
    name: 'Suporte e Atendimento Administrativo',
    description:
      'Canal administrativo para atendimento a editores, tickets técnicos e relatos de falhas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Tickets e suporte técnico',
        description: 'Chamados de ajuda sobre acesso, recursos e conta na plataforma.',
        adminHash: '#/admin',
      },
      {
        name: 'Dúvidas de novos editores',
        description: 'Orientação sobre edição, formatação wikitexto e políticas da wiki.',
        adminHash: '#/admin',
      },
      {
        name: 'Relato de bugs e falhas',
        description: 'Registro de problemas encontrados em páginas, editor ou extensões.',
        adminHash: '#/admin',
      },
      {
        name: 'Sugestões de melhorias',
        description: 'Propostas de novas funcionalidades e ajustes de usabilidade.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Auditoria e Logs do Sistema',
    description:
      'Acompanhamento de logs técnicos, ações administrativas e desempenho do Wiki-site.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Registros de bloqueio e desbloqueio',
        description: 'Histórico auditável de sanções aplicadas e revertidas.',
        adminHash: '#/admin',
      },
      {
        name: 'Logs de exclusão e restauração',
        description: 'Registro de páginas eliminadas, fundidas ou recuperadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Monitoramento de desempenho e memória',
        description: 'Alertas e otimizações do guardião de memória da plataforma.',
        adminHash: '#/admin',
      },
      {
        name: 'Histórico de alterações de permissões',
        description: 'Auditoria de promoções, rebaixamentos e ajustes de cargos.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Logs de edição e difs críticos',
        description: 'Acompanhamento de alterações sensíveis em páginas protegidas e predefinições.',
        adminHash: '#/admin',
      },
      {
        name: 'Monitoramento de segurança e 2FA',
        description: 'Verificação de autenticação em dois fatores e eventos de sessão administrativa.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Direitos Autorais e Licenciamento',
    description:
      'Revisão de direitos autorais, conformidade com CC BY-SA 4.0 / GPL v3 e solicitações DMCA.',
    adminHash: '#/dsa',
    subcategories: [
      {
        name: 'Violações de direitos autorais (Copyvio)',
        description: 'Conteúdo suspeito de plágio ou cópia não autorizada de terceiros.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de licenças livres (CC / GPL)',
        description: 'Conferência de compatibilidade de licenças de texto, código e mídia.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Pedidos de remoção DMCA',
        description: 'Notificações formais de retirada de material protegido.',
        adminHash: '#/dsa',
      },
      {
        name: 'Atribuição e créditos de mídia',
        description: 'Validação de autoria e crédito correto de fontes externas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Domínio público e obras derivadas',
        description: 'Classificação de acervos históricos e obras liberadas.',
      },
    ],
  },
  {
    name: 'Gestão de Mídia e Arquivos',
    description:
      'Organização, moderação e verificação técnica de uploads, imagens e ativos JSON.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Arquivos e imagens em revisão',
        description: 'Mídias recém-enviadas aguardando validação de uso e licença.',
        adminHash: '#/admin',
      },
      {
        name: 'Imagens JSON (Editor Paint)',
        description: 'Ativos vetoriais/bitmap criados e anexados via editor integrado.',
        adminHash: '#/editor-imagem',
      },
      {
        name: 'Arquivos sem fonte ou licença',
        description: 'Uploads pendentes de regularização documental.',
        adminHash: '#/admin',
      },
      {
        name: 'Mídia candidata à eliminação',
        description: 'Arquivos duplicados, órfãos ou fora das políticas da wiki.',
        adminHash: '#/admin',
      },
      {
        name: 'Miniaturas e otimização de armazenamento',
        description: 'Controle de peso, compressão e integridade no Firestore.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Qualidade e Curadoria Editorial',
    description:
      'Avaliação de excelência enciclopédica, revisão por pares e organização estrutural.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Artigos em destaque',
        description: 'Verbetes de referência avaliados como destaque da enciclopédia.',
      },
      {
        name: 'Candidatos a artigo bom',
        description: 'Artigos indicados para certificação de qualidade editorial.',
      },
      {
        name: 'Revisão por pares',
        description: 'Avaliação colaborativa de clareza, estrutura e rigor das fontes.',
      },
      {
        name: 'Verificabilidade e imparcialidade',
        description: 'Checagem de neutralidade, equilíbrio e citações primárias/secundárias.',
      },
      {
        name: 'Desambiguações e listas',
        description: 'Páginas organizacionais para termos homônimos e índices temáticos.',
      },
    ],
  },
  {
    name: 'Comunicação e Alertas do Sistema',
    description:
      'Comunicados globais, notificações push, advertências e avisos de manutenção.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Avisos globais (SiteNotice)',
        description: 'Mensagens institucionais exibidas no topo de todas as páginas.',
        adminHash: '#/admin',
      },
      {
        name: 'Comunicados de manutenção',
        description: 'Janelas de atualização, backups e avisos técnicos programados.',
        adminHash: '#/admin',
      },
      {
        name: 'Avisos a usuários e advertências',
        description: 'Registros de alertas editoriais enviados às páginas de discussão.',
        adminHash: '#/admin',
      },
      {
        name: 'Notificações push e FCM',
        description: 'Tópicos e campanhas de notificação para editores inscritos.',
        adminHash: '#/admin',
      },
      {
        name: 'Campanhas e mutirões editoriais',
        description: 'Iniciativas temáticas para criação, revisão e expansão de artigos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Importação, Exportação e Backups',
    description:
      'Operações administrativas de importação em lote, dumps XML, backups e migração de dados.',
    adminHash: '#/importar',
    subcategories: [
      {
        name: 'Importação de artigos e XML',
        description: 'Lotes vindos de arquivos XML ou importador universal da wiki.',
        adminHash: '#/importar',
      },
      {
        name: 'Exportação de dumps e backups',
        description: 'Cópias de segurança completas de artigos, revisões e metadados.',
        adminHash: '#/admin',
      },
      {
        name: 'Restauração de banco de dados',
        description: 'Recuperação controlada de registros e versões anteriores.',
        adminHash: '#/admin',
      },
      {
        name: 'Sincronização com Firestore',
        description: 'Verificação de consistência e reconciliação de documentos na nuvem.',
        adminHash: '#/admin',
      },
      {
        name: 'Migração entre wikis',
        description: 'Transferência de namespaces, categorias e predefinições entre projetos.',
        adminHash: '#/importar',
      },
    ],
  },
  {
    name: 'Tradução e Localização (i18n)',
    description:
      'Coordenação de traduções, consistência terminológica e vínculos interlíngua.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Traduções pendentes',
        description: 'Artigos e páginas de sistema aguardando tradução para português.',
      },
      {
        name: 'Revisão de termos e glossário',
        description: 'Padronização de vocabulário técnico e editorial na plataforma.',
      },
      {
        name: 'Links interlíngua (Interwiki)',
        description: 'Mapeamento de verbetes equivalentes em outros idiomas.',
      },
      {
        name: 'Adaptação regional (pt-BR / pt-PT)',
        description: 'Harmonização ortográfica e contextual entre variantes da língua.',
      },
      {
        name: 'Interfaces e mensagens do sistema',
        description: 'Textos de botões, alertas e avisos administrativos localizados.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Acessibilidade e Inclusão',
    description:
      'Conformidade com WCAG, suporte a leitores de tela, contraste e navegação acessível.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Revisão de acessibilidade (WCAG)',
        description: 'Avaliação contínua de barreiras em artigos, modais e formulários.',
      },
      {
        name: 'Leitores de tela e ARIA',
        description: 'Aprimoramento de rótulos semânticos e anúncios dinâmicos.',
      },
      {
        name: 'Contraste e legibilidade',
        description: 'Ajustes visuais nos temas claro, escuro e de alto contraste.',
      },
      {
        name: 'Texto alternativo de imagens',
        description: 'Páginas com mídias e imagens JSON pendentes de descrição acessível.',
      },
      {
        name: 'Navegação por teclado',
        description: 'Atalhos, foco visível e operação integral sem mouse.',
      },
    ],
  },
  {
    name: 'SEO, Indexação e Busca',
    description:
      'Gestão técnica de indexação, metadados estruturados, sitemaps e qualidade de pesquisa.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Controle de indexação (NOINDEX)',
        description: 'Páginas restritas ou administrativas excluídas de buscadores externos.',
        adminHash: '#/admin',
      },
      {
        name: 'Metadados OpenGraph e Schema',
        description: 'Revisão de títulos sociais, descrições e dados estruturados JSON-LD.',
        adminHash: '#/admin',
      },
      {
        name: 'Sitemap e rastreadores',
        description: 'Acompanhamento de robots.txt, rotas canônicas e cobertura de indexação.',
        adminHash: '#/admin',
      },
      {
        name: 'Páginas órfãs e links internos',
        description: 'Verbetes com poucas ligações recebidas para melhoria de descoberta.',
      },
      {
        name: 'Qualidade de busca (CirrusSearch)',
        description: 'Otimização de relevância, sinônimos e sugestões automáticas.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Bots, APIs e Automações',
    description:
      'Administração de tarefas automatizadas, integrações de API e limites de requisição.',
    adminHash: '#/burocratas',
    subcategories: [
      {
        name: 'Solicitações de bot',
        description: 'Pedidos de aprovação para operação de contas automatizadas.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Chaves e endpoints de API',
        description: 'Monitoramento e documentação das rotas REST e serviços internos.',
        adminHash: '#/admin',
      },
      {
        name: 'Webhooks e integrações',
        description: 'Fluxos automatizados entre serviços do ecossistema WazzimaGiygg.',
        adminHash: '#/admin',
      },
      {
        name: 'Relatórios automáticos de bots',
        description: 'Alertas e diagnósticos gerados por verificadores automáticos.',
        adminHash: '#/admin',
      },
      {
        name: 'Limites de requisição (Rate limit)',
        description: 'Políticas de proteção contra sobrecarga e abuso automatizado.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Transparência, Ética e Integridade',
    description:
      'Declarações de conflito de interesses, transparência decisória e responsabilidade editorial.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Conflito de interesses (COI)',
        description: 'Registro e revisão de edições feitas por partes diretamente envolvidas.',
        adminHash: '#/admin',
      },
      {
        name: 'Edições pagas declaradas',
        description: 'Transparência obrigatória para contribuições remuneradas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Neutralidade e imparcialidade administrativa',
        description: 'Revisão de decisões sensíveis com garantia de contraditório.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Deliberações públicas',
        description: 'Atas e justificativas de decisões relevantes da administração.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Relatórios de prestação de contas',
        description: 'Sínteses periódicas de moderação, segurança e governança.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Patrulha e Revisão de Edições',
    description:
      'Fluxos diários de patrulhamento de mudanças recentes, páginas novas e revisões pendentes.',
    adminHash: '#/special/RecentChanges',
    subcategories: [
      {
        name: 'Patrulhamento de mudanças recentes',
        description: 'Fila contínua de verificação de edições recém-publicadas na wiki.',
        adminHash: '#/special/RecentChanges',
      },
      {
        name: 'Revisão de páginas novas',
        description: 'Triagem inicial de verbetes criados quanto à relevância, fontes e estilo.',
        adminHash: '#/special/NewPages',
      },
      {
        name: 'Edições pendentes (FlaggedRevs)',
        description: 'Alterações aguardando aprovação de editores revisores em páginas protegidas.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de edições por IP',
        description: 'Acompanhamento de contribuições anônimas para prevenção de erros e spam.',
        adminHash: '#/special/RecentChanges',
      },
      {
        name: 'Monitoramento de novos editores',
        description: 'Apoio e conferência das primeiras edições de contas recém-criadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Edições em páginas altamente visadas',
        description: 'Atenção prioritária a artigos de grande tráfego e temas atuais.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Predefinições, Módulos Lua e Interface',
    description:
      'Manutenção administrativa de templates protegidos, módulos, CSS global e mensagens de sistema.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Predefinições protegidas',
        description: 'Templates críticos com proteção contra edição para evitar quebras globais.',
        adminHash: '#/admin',
      },
      {
        name: 'Módulos e scripts (Lua/JS)',
        description: 'Código reutilizável que alimenta infoboxes, alertas e automações visuais.',
        adminHash: '#/admin',
      },
      {
        name: 'Estilos globais (CSS da wiki)',
        description: 'Folhas de estilo do sistema, temas visuais e ajustes de layout.',
        adminHash: '#/admin',
      },
      {
        name: 'Infoboxes e caixas de navegação',
        description: 'Padronização de fichas técnicas e menus laterais enciclopédicos.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Predefinições obsoletas ou em fusão',
        description: 'Templates marcados para substituição ou unificação técnica.',
        adminHash: '#/admin',
      },
      {
        name: 'Páginas de interface (MediaWiki:)',
        description: 'Mensagens de sistema, avisos de edição e textos de navegação protegidos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Namespaces, Redirecionamentos e Desambiguação',
    description:
      'Organização estrutural de títulos, redirecionamentos, categorização e páginas especiais.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Redirecionamentos quebrados ou duplos',
        description: 'Correção de apontamentos inválidos ou cadeias longas de redirecionamento.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Páginas sem categoria',
        description: 'Verbetes pendentes de classificação na árvore de categorias da wiki.',
        adminHash: '#/special/UncategorizedPages',
      },
      {
        name: 'Categorias vazias ou redundantes',
        description: 'Limpeza e consolidação de categorias duplicadas ou sem artigos.',
        adminHash: '#/special/Categories',
      },
      {
        name: 'Páginas de desambiguação pendentes',
        description: 'Separação de termos homônimos que necessitam de índice próprio.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Movimentação e renomeação de títulos',
        description: 'Pedidos de mudança de nome seguindo as convenções de nomenclatura.',
        adminHash: '#/admin',
      },
      {
        name: 'Arquivos e subpáginas de discussão',
        description: 'Organização periódica de discussões longas e encerradas.',
        adminHash: '#/special/SpecialPages',
      },
    ],
  },
  {
    name: 'Incidentes, Disponibilidade e Infraestrutura',
    description:
      'Gestão operacional de estabilidade, desempenho, erros de sincronização e recuperação.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Incidentes e indisponibilidade',
        description: 'Registro e acompanhamento de falhas críticas de acesso ou salvamento.',
        adminHash: '#/admin',
      },
      {
        name: 'Erros de banco de dados e sincronização',
        description: 'Diagnósticos de inconsistências entre cache local e Firestore.',
        adminHash: '#/admin',
      },
      {
        name: 'Alertas de sobrecarga de memória',
        description: 'Ocorrências detectadas pela extensão de prevenção de sobrecarga.',
        adminHash: '#/admin',
      },
      {
        name: 'Diagnósticos de cache e CDN',
        description: 'Invalidação e monitoramento de tempo de resposta de páginas e mídias.',
        adminHash: '#/admin',
      },
      {
        name: 'Status dos serviços e filas',
        description: 'Verificação operacional de tarefas em segundo plano e indexação.',
        adminHash: '#/admin',
      },
      {
        name: 'Planos de contingência e recuperação',
        description: 'Procedimentos administrativos de resposta rápida a desastres.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Onboarding, Mentoria e Comunidade',
    description:
      'Acolhimento de novos participantes, coordenação de WikiProjetos e decisões comunitárias.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Pedidos de mentoria editorial',
        description: 'Acompanhamento individual de novatos por editores experientes.',
      },
      {
        name: 'Páginas de boas-vindas e guias',
        description: 'Materiais introdutórios sobre sintaxe, normas e cultura colaborativa.',
      },
      {
        name: 'Reconhecimentos e medalhas (Barnstars)',
        description: 'Homenagens a contribuições exemplares na enciclopédia.',
      },
      {
        name: 'Eventos, editatonas e encontros',
        description: 'Organização de maratonas de edição e reuniões temáticas.',
      },
      {
        name: 'Eleições e votações comunitárias',
        description: 'Processos abertos de escolha de representantes e propostas.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Equipes de projeto (WikiProjetos)',
        description: 'Grupos dedicados a manter e expandir grandes áreas temáticas.',
      },
    ],
  },
  {
    name: 'Classificação Etária e Conteúdo Sensível',
    description:
      'Moderação preventiva de conteúdo gráfico, assédio, segurança comunitária e alertas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Avisos de conteúdo sensível',
        description: 'Sinalização editorial em verbetes com temas gráficos ou delicados.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de material gráfico',
        description: 'Avaliação administrativa de imagens e anexos com teor sensível.',
        adminHash: '#/admin',
      },
      {
        name: 'Denúncias de discurso de ódio',
        description: 'Apuração prioritária de ataques discriminatórios e violações de conduta.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de assédio e doxxing',
        description: 'Resposta imediata à exposição indevida de pessoas e intimidação.',
        adminHash: '#/admin',
      },
      {
        name: 'Moderação de comentários e discussões',
        description: 'Gestão de debates em páginas de discussão e pedidos de mediação.',
        adminHash: '#/admin',
      },
      {
        name: 'Conteúdo restrito a administradores',
        description: 'Registros e evidências de acesso exclusivo à equipe administrativa.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Páginas de Usuário e Espaço Pessoal',
    description:
      'Gestão administrativa de contas pessoais, renomeações, sandboxes e políticas de uso de espaço do usuário.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Pedidos de renomeação de conta',
        description: 'Solicitações formais de troca de nome de usuário mantendo o histórico.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Remoção e encerramento de contas',
        description: 'Processos de desativação definitiva e anonimização de perfil.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Páginas de usuário em revisão',
        description: 'Verificação de páginas pessoais fora das normas da enciclopédia.',
        adminHash: '#/admin',
      },
      {
        name: 'Testes e rascunhos (Sandboxes)',
        description: 'Ambientes pessoais para experimentação de wikitexto e predefinições.',
      },
      {
        name: 'Userboxes e caixas de usuário',
        description: 'Blocos informativos opcionais exibidos nas páginas pessoais.',
      },
      {
        name: 'Política de nomes de usuário impróprios',
        description: 'Análise de identificadores ofensivos, promocionais ou enganosos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Fontes, Citações e Verificabilidade Técnica',
    description:
      'Auditorias automáticas e manuais de integridade bibliográfica, links quebrados e confiabilidade das fontes.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Erros de citação e sintaxe ref',
        description: 'Páginas com tags de referência malformadas ou não fechadas.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Links externos quebrados (Dead links)',
        description: 'URLs inacessíveis que precisam de substituição ou arquivamento.',
      },
      {
        name: 'Arquivamento de fontes (WebArchive)',
        description: 'Preservação permanente de páginas externas citadas em artigos.',
      },
      {
        name: 'Validação de ISBN, DOI e ISSN',
        description: 'Conferência técnica de identificadores editoriais e científicos.',
      },
      {
        name: 'Lista de fontes não confiáveis',
        description: 'Avaliação comunitária de veículos com baixo rigor editorial.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Fontes primárias em excesso',
        description: 'Artigos dependentes de fontes diretas que carecem de revisão secundária.',
      },
    ],
  },
  {
    name: 'Interwiki, Dados Estruturados e Ontologia',
    description:
      'Padronização semântica, vínculos com bases externas, coordenadas e controle de autoridade.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Páginas sem item estruturado',
        description: 'Verbetes pendentes de associação com identificadores globais.',
      },
      {
        name: 'Controle de autoridade e identificadores',
        description: 'Registros VIAF, ORCID, ISNI e outros códigos bibliográficos.',
      },
      {
        name: 'Coordenadas geográficas pendentes',
        description: 'Artigos sobre locais, cidades e monumentos sem geolocalização.',
      },
      {
        name: 'Sincronização de propriedades interwiki',
        description: 'Manutenção de conexões semânticas entre projetos irmãos.',
      },
      {
        name: 'Padronização de rótulos e aliases',
        description: 'Unificação de sinônimos e nomes alternativos nas buscas.',
      },
      {
        name: 'Mapeamento de ontologias e taxonomias',
        description: 'Revisão de relações pai-filho e hierarquias entre categorias.',
      },
    ],
  },
  {
    name: 'Arquitetura de Segurança e Controle de Acesso',
    description:
      'Endurecimento técnico, controle RBAC, revisão de regras de banco de dados e gestão de vulnerabilidades.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Políticas de acesso e RBAC',
        description: 'Matriz de permissões para leitores, editores, sysops e burocratas.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Sessões, tokens e expiração',
        description: 'Configuração de tempo de vida, revogação e segurança de sessão.',
        adminHash: '#/admin',
      },
      {
        name: 'Sanitização e proteção XSS',
        description: 'Validação de HTML, URLs e wikitexto para prevenção de injeção.',
        adminHash: '#/admin',
      },
      {
        name: 'Regras de segurança do Firestore',
        description: 'Revisão de acesso granular e proteção de coleções na nuvem.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisões de vulnerabilidade e patches',
        description: 'Acompanhamento de atualizações corretivas de segurança.',
        adminHash: '#/admin',
      },
      {
        name: 'Contas privilegiadas e superadmins',
        description: 'Monitoramento e auditoria de contas com acesso total ao sistema.',
        adminHash: '#/burocratas',
      },
    ],
  },
  {
    name: 'Preservação Histórica, Versões e Arquivamento',
    description:
      'Guarda permanente de atas, snapshots, histórico de revisões e registros oficiais da plataforma.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Arquivos oficiais e atas encerradas',
        description: 'Deliberações antigas preservadas para consulta histórica.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Snapshots e versões históricas',
        description: 'Registros consolidados de marcos relevantes da wiki.',
        adminHash: '#/admin',
      },
      {
        name: 'Retenção legal e preservação probatória',
        description: 'Material retido sob solicitação legal ou auditoria em curso.',
        adminHash: '#/privacidade',
      },
      {
        name: 'Projetos e predefinições arquivadas',
        description: 'Recursos descontinuados mantidos apenas para leitura e referência.',
      },
      {
        name: 'Histórico de mudanças da plataforma (GEW)',
        description: 'Registro oficial dos IDs de atualização e evoluções implementadas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Recuperação de revisões antigas',
        description: 'Procedimentos administrativos de consulta e restauração histórica.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Monitoramento de Spam, SEO Abusivo e Fraude',
    description:
      'Combate especializado a propaganda oculta, desinformação coordenada, contas falsas e abuso de busca.',
    adminHash: '#/antispam',
    subcategories: [
      {
        name: 'Links de afiliados e propaganda oculta',
        description: 'Detecção e remoção de URLs promocionais e esquemas de comissão.',
        adminHash: '#/antispam',
      },
      {
        name: 'Perfis promocionais e autopromoção',
        description: 'Revisão de páginas criadas exclusivamente para divulgação comercial.',
        adminHash: '#/admin',
      },
      {
        name: 'Campanhas de desinformação coordenada',
        description: 'Análise de ações organizadas para distorcer conteúdo enciclopédico.',
        adminHash: '#/admin',
      },
      {
        name: 'Criação automatizada de contas',
        description: 'Bloqueio e auditoria de registros em massa por scripts ou bots.',
        adminHash: '#/antispam',
      },
      {
        name: 'Esquemas de manipulação de busca (SEO)',
        description: 'Prevenção de keyword stuffing, links pagos e fazendas de conteúdo.',
        adminHash: '#/antispam',
      },
      {
        name: 'Detecção de texto gerado sem revisão',
        description: 'Triagem de verbetes extensos sem fontes verificáveis ou revisão editorial.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Parcerias, Instituições e GLAM',
    description:
      'Integração com galerias, bibliotecas, arquivos, museus, universidades e projetos educativos.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Projetos GLAM e acervos parceiros',
        description: 'Colaborações com instituições culturais para digitalização de acervo.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Convênios com universidades e escolas',
        description: 'Iniciativas acadêmicas e atividades supervisionadas de edição.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Doações de mídia e coleções históricas',
        description: 'Curadoria e licenciamento de lotes fotográficos e documentais.',
        adminHash: '#/admin',
      },
      {
        name: 'Editores residentes em instituições',
        description: 'Coordenação de especialistas vinculados a museus e bibliotecas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Comunicação institucional e imprensa',
        description: 'Notas oficiais, contato com jornalistas e cobertura pública.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Programas educacionais da wiki',
        description: 'Guias para professores, estudantes e uso pedagógico da plataforma.',
      },
    ],
  },
  {
    name: 'Qualidade Técnica, Performance e Web Vitals',
    description:
      'Monitoramento de velocidade, uso de memória, renderização, cotas na nuvem e compatibilidade.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Otimização de tempo de carregamento',
        description: 'Análise de bundles, lazy loading e eficiência de renderização.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de Core Web Vitals',
        description: 'Acompanhamento de LCP, CLS e responsividade de interação.',
        adminHash: '#/admin',
      },
      {
        name: 'Tamanho de páginas e limite de renderização',
        description: 'Prevenção de verbetes pesados que afetam dispositivos modestos.',
        adminHash: '#/admin',
      },
      {
        name: 'Consultas lentas e uso de cota Firestore',
        description: 'Otimização de leituras, escritas e índices no banco de dados.',
        adminHash: '#/admin',
      },
      {
        name: 'Erros de console e exceções JavaScript',
        description: 'Registro de falhas em tempo de execução para correção rápida.',
        adminHash: '#/admin',
      },
      {
        name: 'Compatibilidade entre navegadores e mobile',
        description: 'Validação contínua em telas menores, PWAs e principais browsers.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Políticas de Uso Justo, Cotas e Limites',
    description:
      'Administração de limites técnicos de armazenamento, uploads, requisições e uso sustentável.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Limites de upload e tamanho de mídia',
        description: 'Regras de dimensão, peso e formato para arquivos e JSON de imagem.',
        adminHash: '#/admin',
      },
      {
        name: 'Cotas diárias de edição e API',
        description: 'Prevenção de sobrecarga por edições ou requisições excessivas.',
        adminHash: '#/admin',
      },
      {
        name: 'Retenção e limpeza de arquivos temporários',
        description: 'Ciclo de expiração de rascunhos órfãos e logs antigos.',
        adminHash: '#/admin',
      },
      {
        name: 'Políticas de armazenamento em cache offline',
        description: 'Controle de uso do Service Worker e espaço local no navegador.',
        adminHash: '#/admin',
      },
      {
        name: 'Prevenção de abuso de largura de banda',
        description: 'Mitigação de tráfego anômalo e downloads automatizados.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de consumo de recursos por projeto',
        description: 'Planejamento de capacidade e escalabilidade da plataforma.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'MediaWiki XML, Extensões e Compatibilidade',
    description:
      'Padronização de importações XML, conversores de sintaxe, extensões e testes de regressão.',
    adminHash: '#/importar',
    subcategories: [
      {
        name: 'Mapeamento de namespaces XML',
        description: 'Equivalência correta entre namespaces durante importações.',
        adminHash: '#/importar',
      },
      {
        name: 'Conversão de sintaxe e predefinições',
        description: 'Adaptação de tags, infoboxes e templates externos.',
        adminHash: '#/importar',
      },
      {
        name: 'Extensões de parser e embeds (YouTube)',
        description: 'Manutenção das predefinições de vídeo e elementos multimídia.',
        adminHash: '#/admin',
      },
      {
        name: 'Compatibilidade de exports JSON de imagem',
        description: 'Validação de esquema e redimensionamento de ativos do editor.',
        adminHash: '#/editor-imagem',
      },
      {
        name: 'Testes de regressão pós-atualização',
        description: 'Conferência automatizada após cada update registrado (GEW).',
        adminHash: '#/admin',
      },
      {
        name: 'Documentação técnica de migração',
        description: 'Guias para administradores e operadores de importação.',
        adminHash: '#/importar',
      },
    ],
  },
  {
    name: 'Direitos de Resposta, Retificações e Ouvidoria',
    description:
      'Canais formais para pedidos de retificação factual, direito de resposta e reclamações.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Pedidos de direito de resposta',
        description: 'Recebimento e análise de manifestações sobre conteúdo publicado.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Retificações factuais urgentes',
        description: 'Fila prioritária para correção de erros objetivos comprovados.',
        adminHash: '#/admin',
      },
      {
        name: 'Canal de ouvidoria independente',
        description: 'Espaço seguro para relatos de falhas graves ou abuso.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Reclamações sobre conduta administrativa',
        description: 'Avaliação imparcial de questionamentos sobre decisões de sysops.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Mediação externa e pareceres técnicos',
        description: 'Consultas especializadas em temas jurídicos ou científicos complexos.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Acompanhamento de prazos de resposta',
        description: 'Controle de SLA administrativo para demandas públicas e legais.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Monitoramento de Guerras de Edição e Conflitos',
    description:
      'Intervenções administrativas em disputas de reversão, bloqueios temporários e estabilização editorial.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Reversões mútuas e regra das três reversões',
        description: 'Monitoramento de ciclos repetitivos de desfazer edições entre usuários.',
        adminHash: '#/admin',
      },
      {
        name: 'Artigos em disputa de neutralidade',
        description: 'Páginas sinalizadas por falta de ponto de vista neutro ou imparcialidade.',
        adminHash: '#/admin',
      },
      {
        name: 'Bloqueio temporário por guerra editorial',
        description: 'Proteção provisória para interromper conflitos e incentivar diálogo.',
        adminHash: '#/admin',
      },
      {
        name: 'Consenso de versão estável',
        description: 'Seleção da revisão vigente enquanto a discussão editorial prossegue.',
        adminHash: '#/admin',
      },
      {
        name: 'Histórico de disputas encerradas',
        description: 'Registros e precedentes de resoluções aplicadas em artigos sensíveis.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Mediação de editores reincidentes',
        description: 'Acompanhamento educativo e preventivo de contas envolvidas em conflitos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Tags, Rótulos e Metadados de Página',
    description:
      'Organização de etiquetas de revisão, metadados estruturados, resumos e classificação editorial.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Tags de revisão automática',
        description: 'Marcações atribuídas pelo sistema para identificar tipo de edição.',
        adminHash: '#/special/RecentChanges',
      },
      {
        name: 'Páginas com título longo ou ambíguo',
        description: 'Verbetes sinalizados para revisão de nomenclatura e clareza.',
      },
      {
        name: 'Resumos curtos pendentes',
        description: 'Artigos sem descrição resumida para cartões e resultados de busca.',
      },
      {
        name: 'Metadados incompletos ou desatualizados',
        description: 'Páginas que necessitam de revisão de categorias, datas ou campos.',
      },
      {
        name: 'Classificação de artigos principais',
        description: 'Seleção de verbetes-chave e páginas de destaque por tema.',
      },
      {
        name: 'Etiquetas de manutenção e revisão',
        description: 'Padronização de avisos temporários exibidos no topo dos artigos.',
      },
    ],
  },
  {
    name: 'Verificação de Identidade, Selos e Perfis Oficiais',
    description:
      'Concessão de selos de confiança, privilégios de autorrevisor e verificação institucional.',
    adminHash: '#/burocratas',
    subcategories: [
      {
        name: 'Verificação de contas institucionais',
        description: 'Confirmação oficial de perfis de órgãos, universidades e projetos.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Selos de confiança e auto-patrulhado',
        description: 'Atribuição de status a editores com histórico consistente.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Revisores e editores autorrevisores',
        description: 'Grupo autorizado a aprovar edições pendentes e revisar páginas novas.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Cargos temporários e suplências',
        description: 'Controle de mandatos provisórios e renovações administrativas.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Revogação de privilégios por inatividade',
        description: 'Revisão periódica de permissões ociosas por segurança.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Registro público de contas verificadas',
        description: 'Lista transparente de perfis oficiais e administradores ativos.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Conformidade Regulatória, Auditorias e Contratos',
    description:
      'Gestão documental de termos de uso, consentimento de dados, ROPA, DPIA e leis globais.',
    adminHash: '#/privacidade',
    subcategories: [
      {
        name: 'Auditoria de termos de uso',
        description: 'Revisões periódicas das condições de serviço e políticas públicas.',
        adminHash: '#/privacidade',
      },
      {
        name: 'Conformidade de cookies e consentimento',
        description: 'Controle de armazenamento local e preferências de privacidade.',
        adminHash: '#/privacidade',
      },
      {
        name: 'Inventário de tratamento de dados (ROPA)',
        description: 'Mapeamento formal das operações que envolvem dados pessoais.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Contratos de processamento e terceiros',
        description: 'Documentação de provedores de hospedagem, banco e notificações.',
        adminHash: '#/privacidade',
      },
      {
        name: 'Avaliações de impacto à privacidade (DPIA)',
        description: 'Análise preventiva de riscos em novos recursos da plataforma.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Adequação a leis internacionais de dados',
        description: 'Acompanhamento de LGPD, RGPD/GDPR, DSA e normas equivalentes.',
        adminHash: '#/dsa',
      },
    ],
  },
  {
    name: 'Gestão de Conteúdo Multimídia e Áudio/Vídeo',
    description:
      'Revisão de vídeos incorporados, áudios enciclopédicos, legendas, PDFs e formatos suportados.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Transcrições e legendas pendentes',
        description: 'Acessibilidade de vídeos e gravações de áudio sem texto equivalente.',
      },
      {
        name: 'Validação de embeds externos e YouTube',
        description: 'Conferência de URLs, disponibilidade e uso da predefinição de vídeo.',
        adminHash: '#/admin',
      },
      {
        name: 'Áudios enciclopédicos e pronúncias',
        description: 'Revisão técnica de faixas de áudio e guias de pronúncia.',
      },
      {
        name: 'Galeria de arquivos órfãos',
        description: 'Arquivos e imagens armazenados que não estão ligados a nenhum artigo.',
        adminHash: '#/admin',
      },
      {
        name: 'Conversão e formatos de mídia suportados',
        description: 'Diretrizes para SVG, PNG, WebP, JSON de imagem e documentos.',
        adminHash: '#/admin',
      },
      {
        name: 'Moderação de anexos e PDFs',
        description: 'Verificação de segurança, licença e pertinência de anexos enviados.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Planejamento, Roadmap e Governança de Produto',
    description:
      'Evolução transparente da plataforma, propostas técnicas (RFCs), enquetes e metas.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Propostas de recursos e RFCs',
        description: 'Discussões estruturadas antes da implementação de grandes mudanças.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Cronograma de lançamentos e versões',
        description: 'Calendário de updates e marcos planejados do ecossistema.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Feedback e enquetes de usabilidade',
        description: 'Coleta de opinião dos usuários sobre interface e ferramentas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Indicadores de saúde da comunidade',
        description: 'Acompanhamento de retenção de editores, revisões e qualidade.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Metas editoriais trimestrais',
        description: 'Prioridades temáticas para expansão e melhoria da enciclopédia.',
      },
      {
        name: 'Documentação de decisões arquiteturais (ADR)',
        description: 'Registro técnico do motivo de escolhas estruturais da wiki.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Orçamento, Custos de Nuvem e Sustentabilidade',
    description:
      'Controle financeiro, eficiência de infraestrutura na nuvem, alertas de faturamento e transparência de recursos.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Monitoramento de custos Firebase/Cloud',
        description: 'Acompanhamento de consumo de Firestore, hospedagem e serviços de nuvem.',
        adminHash: '#/admin',
      },
      {
        name: 'Alertas de faturamento e limites',
        description: 'Limites preventivos de orçamento e notificações automáticas de uso.',
        adminHash: '#/admin',
      },
      {
        name: 'Eficiência energética e hosting sustentável',
        description: 'Otimizações de processamento e redução da pegada digital.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Alocação de recursos por serviço',
        description: 'Distribuição equilibrada de cotas entre módulos da plataforma.',
        adminHash: '#/admin',
      },
      {
        name: 'Relatórios financeiros e doações',
        description: 'Prestação de contas pública sobre receitas e apoio comunitário.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Transparência orçamentária da plataforma',
        description: 'Demonstrativos periódicos de manutenção e investimentos técnicos.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Gestão de Crises, Continuidade e Desastres',
    description:
      'Planos de resposta a incidentes graves, redundância, failover, modo leitura e relatórios post-mortem.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Protocolo de emergência e modo leitura',
        description: 'Ativação controlada de manutenção preventiva em incidentes críticos.',
        adminHash: '#/admin',
      },
      {
        name: 'Comunicação de crise para usuários',
        description: 'Atualizações claras e rápidas durante interrupções do serviço.',
        adminHash: '#/admin',
      },
      {
        name: 'Simulações de recuperação (Drills)',
        description: 'Testes periódicos de restauração de backups e continuidade.',
        adminHash: '#/admin',
      },
      {
        name: 'Redundância de dados e failover',
        description: 'Replicação geográfica e alternância automática em falhas.',
        adminHash: '#/admin',
      },
      {
        name: 'Post-mortems e lições aprendidas',
        description: 'Análise técnica sem culpa após incidentes para prevenir recorrência.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Contatos de plantão e escalonamento',
        description: 'Cadeia de acionamento rápido de administradores e mantenedores.',
        adminHash: '#/burocratas',
      },
    ],
  },
  {
    name: 'Homologação, Qualidade de Código e Deploy',
    description:
      'Ciclo de entrega segura, testes automatizados, controle de versões e notas oficiais de lançamento.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Ambientes de teste e staging',
        description: 'Validação prévia de mudanças antes da publicação em produção.',
        adminHash: '#/admin',
      },
      {
        name: 'Checklist de liberação (Release gate)',
        description: 'Critérios obrigatórios de build, lint e segurança por versão.',
        adminHash: '#/admin',
      },
      {
        name: 'Rollback de versões e hotfixes',
        description: 'Reversão ágil e correções urgentes em ambiente produtivo.',
        adminHash: '#/admin',
      },
      {
        name: 'Cobertura de testes automatizados',
        description: 'Acompanhamento de suítes unitárias, integração e segurança.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de dependências e pacotes',
        description: 'Atualização e auditoria de bibliotecas de terceiros.',
        adminHash: '#/admin',
      },
      {
        name: 'Notas de versão (Changelog oficial)',
        description: 'Histórico público de recursos e correções lançados.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Educação do Editor, Tutoriais e Manuais',
    description:
      'Documentação oficial para capacitação de editores, padrões de estilo e referência de wikitexto.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Guias de início rápido',
        description: 'Primeiros passos para criar, editar e categorizar artigos.',
      },
      {
        name: 'Manual de estilo e formatação',
        description: 'Diretrizes de tom, ortografia, títulos e organização de seções.',
      },
      {
        name: 'Referência de sintaxe Wikitexto',
        description: 'Exemplos de links, tabelas, referências, fórmulas e embeds.',
      },
      {
        name: 'Boas práticas de edição colaborativa',
        description: 'Etiqueta editorial, sumários claros e trabalho em consenso.',
      },
      {
        name: 'Perguntas frequentes (FAQ da wiki)',
        description: 'Respostas rápidas para dúvidas comuns de leitores e autores.',
      },
      {
        name: 'Tutoriais de predefinições e infoboxes',
        description: 'Uso correto de templates, YouTube e imagens JSON em artigos.',
      },
    ],
  },
  {
    name: 'Privacidade Técnica e Criptografia',
    description:
      'Proteção criptográfica de dados, rotação de segredos, anonimização e descarte seguro.',
    adminHash: '#/privacidade',
    subcategories: [
      {
        name: 'Criptografia em trânsito e em repouso',
        description: 'Padrões TLS e proteção de documentos e anexos armazenados.',
        adminHash: '#/privacidade',
      },
      {
        name: 'Gestão de chaves e rotação de segredos',
        description: 'Controle rigoroso de tokens, credenciais e variáveis de ambiente.',
        adminHash: '#/admin',
      },
      {
        name: 'Anonimização e pseudonimização de logs',
        description: 'Redução de exposição de endereços IP e identificadores em registros.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Auditorias de acesso a dados sensíveis',
        description: 'Rastreamento de leituras privilegiadas em coleções restritas.',
        adminHash: '#/privacidade',
      },
      {
        name: 'Retenção mínima e descarte seguro',
        description: 'Políticas de minimização e eliminação definitiva após o prazo legal.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Relatórios técnicos de segurança',
        description: 'Sínteses periódicas sobre postura defensiva da infraestrutura.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Moderação de Perfis, Avatares e Biografias',
    description:
      'Fiscalização preventiva de páginas pessoais, imagens de perfil, links e proteção contra personificação.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Revisão de biografias de perfil',
        description: 'Moderação de descrições com propaganda ou ataques pessoais.',
        adminHash: '#/admin',
      },
      {
        name: 'Avatares e imagens pessoais impróprias',
        description: 'Avaliação de fotos e ilustrações enviadas por usuários.',
        adminHash: '#/admin',
      },
      {
        name: 'Links externos em páginas de usuário',
        description: 'Verificação de URLs suspeitas ou comerciais em perfis.',
        adminHash: '#/antispam',
      },
      {
        name: 'Prevenção de personificação de marcas',
        description: 'Combate a contas falsas se passando por pessoas ou entidades.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de contas de menores',
        description: 'Proteções reforçadas de privacidade para jovens editores.',
        adminHash: '#/privacidade',
      },
      {
        name: 'Histórico de notificações de perfil',
        description: 'Registro de avisos e orientações enviadas aos titulares de conta.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Automação de Qualidade Editorial e Linters',
    description:
      'Verificações automatizadas de sintaxe, links vermelhos, acessibilidade de tabelas e consistência.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Verificação de sintaxe HTML/Wikitexto',
        description: 'Detecção de tags abertas, erros de aninhamento e marcação inválida.',
      },
      {
        name: 'Links internos vermelhos ou quebrados',
        description: 'Identificação de ligações apontando para páginas inexistentes.',
      },
      {
        name: 'Imagens duplicadas ou sem legenda',
        description: 'Revisão visual de mídias repetidas e acessibilidade de legendas.',
      },
      {
        name: 'Tabelas fora do padrão acessível',
        description: 'Correção de cabeçalhos, responsividade e leitura em telas pequenas.',
      },
      {
        name: 'Detecção de texto repetido ou vazio',
        description: 'Sinalização de trechos duplicados ou seções incompletas.',
      },
      {
        name: 'Correções automáticas aprovadas',
        description: 'Registro de ajustes seguros aplicados em lote pela manutenção.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Governança Interinstitucional e Conselhos',
    description:
      'Estruturas deliberativas superiores, estatutos, audiências públicas e relações com projetos irmãos.',
    adminHash: '#/burocratas',
    subcategories: [
      {
        name: 'Atas de comitês e conselhos',
        description: 'Documentação pública de reuniões e encaminhamentos oficiais.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Regimento interno e estatuto',
        description: 'Normas fundadoras e atribuições dos órgãos administrativos.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Consultas públicas e audiências',
        description: 'Abertura de temas estratégicos para participação comunitária.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Revisão de mandato de representantes',
        description: 'Acompanhamento de eleições, renovações e vacâncias.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Relações com comunidades irmãs',
        description: 'Cooperação editorial e técnica com outras wikis e projetos livres.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Relatório anual de governança',
        description: 'Consolidação anual de decisões, segurança, crescimento e metas.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Observabilidade, Métricas e Alertas SRE',
    description:
      'Telemetria operacional, saúde de endpoints, eventos SSE, SLOs internos e rastreamento de falhas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Painéis de latência e disponibilidade',
        description: 'Acompanhamento de tempo de resposta e uptime da plataforma.',
        adminHash: '#/admin',
      },
      {
        name: 'Alertas de erro em tempo real',
        description: 'Notificações automáticas de picos de erro HTTP 5xx e falhas críticas.',
        adminHash: '#/admin',
      },
      {
        name: 'Monitoramento de filas e eventos SSE',
        description: 'Supervisão do fluxo de mudanças recentes via EventStreams.',
        adminHash: '#/admin',
      },
      {
        name: 'Saúde de endpoints e /health',
        description: 'Verificação contínua da API Gateway e integrações essenciais.',
        adminHash: '#/admin',
      },
      {
        name: 'Limiares de SLO e SLA internos',
        description: 'Objetivos de confiabilidade acordados para serviços do ecossistema.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Rastreamento distribuído e diagnósticos',
        description: 'Correlação de requisições entre frontend, API e Firestore.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Sessões, Autenticação e Dispositivos',
    description:
      'Controles de OAuth, sessões ativas, tokens push FCM, recuperação de contas e proteção contra força bruta.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Políticas de login único e OAuth',
        description: 'Configuração segura de provedores de autenticação e escopos.',
        adminHash: '#/admin',
      },
      {
        name: 'Dispositivos confiáveis e tokens FCM',
        description: 'Gerenciamento de inscrições de notificação por dispositivo.',
        adminHash: '#/admin',
      },
      {
        name: 'Revogação forçada de sessões',
        description: 'Encerramento imediato de sessões comprometidas ou suspeitas.',
        adminHash: '#/admin',
      },
      {
        name: 'Recuperação de conta e códigos backup',
        description: 'Fluxos auditados de redefinição e resgate de acesso com 2FA.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de falhas de autenticação',
        description: 'Detecção de tentativas repetidas de login inválido.',
        adminHash: '#/admin',
      },
      {
        name: 'Proteção contra força bruta e CAPTCHA',
        description: 'Calibração de bloqueios temporários e desafios anti-robô.',
        adminHash: '#/antispam',
      },
    ],
  },
  {
    name: 'Expansão, Metadados e Governança de Categorias',
    description:
      'Curadoria da própria árvore taxonômica: criação, fusão, equivalência de idiomas e categorias ocultas.',
    adminHash: '#/special/Categories',
    subcategories: [
      {
        name: 'Propostas de novas categorias',
        description: 'Avaliação comunitária de inclusão de novos ramos temáticos.',
        adminHash: '#/special/Categories',
      },
      {
        name: 'Fusão e renomeação de categorias',
        description: 'Unificação de categorias semelhantes ou com nomes obsoletos.',
        adminHash: '#/special/Categories',
      },
      {
        name: 'Árvore de subcategorias em revisão',
        description: 'Ajustes de profundidade e hierarquia `Pai > Subcategoria`.',
        adminHash: '#/special/Categories',
      },
      {
        name: 'Categorias ocultas e de manutenção',
        description: 'Classificações técnicas usadas internamente por scripts e revisores.',
        adminHash: '#/special/Categories',
      },
      {
        name: 'Equivalência entre categorias pt/en',
        description: 'Mapeamento de sinônimos bilíngues para indexação consistente.',
      },
      {
        name: 'Auditorias periódicas da taxonomia',
        description: 'Revisão de coerência, duplicidade e cobertura das áreas essenciais.',
        adminHash: '#/special/Categories',
      },
    ],
  },
  {
    name: 'Moderação de Fóruns, Discussões e Comentários',
    description:
      'Zelo pela civilidade, arquivamento de tópicos encerrados e moderação de comunicações reportadas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Páginas de discussão encerradas',
        description: 'Debates finalizados mantidos apenas para consulta histórica.',
      },
      {
        name: 'Avisos de etiqueta e civilidade',
        description: 'Lembretes cordiais sobre normas de convivência em discussões.',
        adminHash: '#/admin',
      },
      {
        name: 'Remoção de ataques pessoais',
        description: 'Saneamento de ofensas, difamação ou provocações em tópicos.',
        adminHash: '#/admin',
      },
      {
        name: 'Arquivamento automático de tópicos',
        description: 'Organização de seções antigas para manter páginas leves e legíveis.',
      },
      {
        name: 'Consultas de consenso em aberto',
        description: 'Tópicos ativos aguardando deliberação coletiva da comunidade.',
      },
      {
        name: 'Moderação de mensagens diretas reportadas',
        description: 'Análise restrita de denúncias formais de abuso no chat direto.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Reputação, Pontuação e Gamificação Editorial',
    description:
      'Gestão transparente do checklist diário, pontos mensais, medalhas e prevenção de abuso.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Regras do checklist diário',
        description: 'Critérios e metas das tarefas cotidianas de colaboração.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditorias de pontos mensais',
        description: 'Conferência de lançamentos e integridade do placar mensal.',
        adminHash: '#/admin',
      },
      {
        name: 'Medalhas, conquistas e marcos',
        description: 'Reconhecimentos atribuídos por volume e qualidade editorial.',
      },
      {
        name: 'Prevenção de abuso de pontuação',
        description: 'Detecção de edições triviais criadas apenas para pontuar.',
        adminHash: '#/admin',
      },
      {
        name: 'Reconhecimento de revisores ativos',
        description: 'Destaque aos voluntários dedicados à curadoria e patrulha.',
      },
      {
        name: 'Campanhas sazonais de contribuição',
        description: 'Desafios especiais de expansão de verbetes e fontes.',
      },
    ],
  },
  {
    name: 'Internacionalização de Conteúdo e Dados Regionais',
    description:
      'Padronização de formatos regionais, transliteração, efemérides e conteúdo multilíngue.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Datas, moedas e unidades regionais',
        description: 'Conversão e formatação padronizada para público lusófono.',
      },
      {
        name: 'Feriados e efemérides lusófonas',
        description: 'Calendários culturais e datas cívicas de países de língua portuguesa.',
      },
      {
        name: 'Padronização de nomes estrangeiros',
        description: 'Convenções de grafia de topônimos, instituições e biografias.',
      },
      {
        name: 'Transliteração de alfabetos não latinos',
        description: 'Regras para grego, cirílico, árabe, hebraico e escritas asiáticas.',
      },
      {
        name: 'Conteúdo multilíngue e paralelo',
        description: 'Gestão de seções comparativas e versões em mais de um idioma.',
      },
      {
        name: 'Revisão de acessibilidade linguística',
        description: 'Uso de linguagem clara e compreensível em textos enciclopédicos.',
      },
    ],
  },
  {
    name: 'Monitoramento de Integridade, Hash e Anti-Tamper',
    description:
      'Garantia técnica de autenticidade de revisões, logs imutáveis, consistência de índices e integridade de backups.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Verificação de hash SHA-256 de revisões',
        description: 'Conferência criptográfica da imutabilidade de versões históricas.',
        adminHash: '#/admin',
      },
      {
        name: 'Detecção de adulteração de logs',
        description: 'Monitoramento preventivo de registros administrativos e de auditoria.',
        adminHash: '#/admin',
      },
      {
        name: 'Consistência entre índice e conteúdo',
        description: 'Validação de sincronia entre coleções de busca, categorias e artigos.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de integridade de backups',
        description: 'Testes regulares de leitura e validação de dumps arquivados.',
        adminHash: '#/admin',
      },
      {
        name: 'Sinais de corrupção de documentos',
        description: 'Identificação e quarentena de registros malformados ou incompletos.',
        adminHash: '#/admin',
      },
      {
        name: 'Relatórios de validação periódica',
        description: 'Sínteses automáticas de verificação estrutural do banco de dados.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Portais, Página Principal e Destaques',
    description:
      'Curadoria editorial da capa da enciclopédia, portais temáticos, efemérides e seções em destaque.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Curadoria da Página Principal',
        description: 'Organização de blocos, links principais e apresentação de boas-vindas.',
        adminHash: '#/admin',
      },
      {
        name: 'Artigo destacado do dia',
        description: 'Seleção e agendamento do verbete principal em evidência.',
      },
      {
        name: 'Efemérides e eventos atuais',
        description: 'Atualização de datas históricas e acontecimentos relevantes.',
      },
      {
        name: 'Manutenção de portais temáticos',
        description: 'Atualização de painéis de entrada para grandes áreas do conhecimento.',
      },
      {
        name: 'Banners sazonais e avisos do topo',
        description: 'Publicação temporária de campanhas, datas comemorativas e chamados.',
        adminHash: '#/admin',
      },
      {
        name: 'Seção Sabia Que e curiosidades',
        description: 'Curadoria de fatos verificáveis destacados para novos leitores.',
      },
    ],
  },
  {
    name: 'Resolução de Disputas Técnicas e Domínios',
    description:
      'Administração de domínios autorizados, links canônicos, políticas CORS/iframe e certificados.',
    adminHash: '#/burocratas',
    subcategories: [
      {
        name: 'Whitelist de domínios permitidos',
        description: 'Controle de origens externas liberadas na wiki.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Conflitos de redirecionamento externo',
        description: 'Correção de links encurtados, redirecionamentos suspeitos ou ambíguos.',
        adminHash: '#/antispam',
      },
      {
        name: 'Validação de URLs canônicas',
        description: 'Prevenção de conteúdo duplicado em rotas e aliases distintos.',
        adminHash: '#/admin',
      },
      {
        name: 'Pedidos de liberação de links',
        description: 'Avaliação manual de solicitações para desbloquear domínios legítimos.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Regras de CORS e iframe seguro',
        description: 'Políticas de incorporação e segurança entre origens.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de certificados e HTTPS',
        description: 'Verificação de transporte seguro e validade de conexões externas.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Arquivo de Políticas Revogadas e Legado',
    description:
      'Preservação documental de regras substituídas, extensões antigas e notas históricas da arquitetura.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Diretrizes substituídas ou obsoletas',
        description: 'Políticas anteriores arquivadas para contextualização histórica.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Extensões descontinuadas',
        description: 'Registro de módulos aposentados e seus substitutos atuais.',
        adminHash: '#/admin',
      },
      {
        name: 'Recursos legados em migração',
        description: 'Acompanhamento de funcionalidades em transição arquitetural.',
        adminHash: '#/admin',
      },
      {
        name: 'Compatibilidade retroativa de sintaxe',
        description: 'Suporte contínuo a marcações antigas em verbetes históricos.',
      },
      {
        name: 'Notas históricas de arquitetura',
        description: 'Evolução da infraestrutura e mudanças de motor ao longo do tempo.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Referências de decisões antigas',
        description: 'Índice consultivo de deliberações encerradas de gestões passadas.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Gestão de Conhecimento Interno e Runbooks',
    description: 'Documentação operacional, procedimentos de plantão e playbooks técnicos da equipe.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Runbooks de operação',
        description: 'Guias passo a passo para tarefas recorrentes de administração.',
        adminHash: '#/admin',
      },
      {
        name: 'Playbooks de incidente',
        description: 'Protocolos práticos de diagnóstico e contenção de falhas.',
        adminHash: '#/admin',
      },
      {
        name: 'Diagramas de arquitetura interna',
        description: 'Mapas visuais de fluxos de dados, filas e serviços do sistema.',
        adminHash: '#/admin',
      },
      {
        name: 'Checklists de manutenção',
        description: 'Listas de verificação para janelas programadas e atualizações.',
        adminHash: '#/admin',
      },
      {
        name: 'Base de conhecimento sysop',
        description: 'Soluções consolidadas para casos administrativos complexos.',
        adminHash: '#/admin',
      },
      {
        name: 'Passagem de turno e plantão',
        description: 'Registros de pendências e acompanhamentos entre operadores.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Monitoramento de Links, URLs e Webhooks Externos',
    description: 'Supervisão de integrações HTTP, embeds de terceiros, certificados e feeds externos.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Webhooks ativos e falhas',
        description: 'Saúde de entregas, retentativas e endpoints externos com erro.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de certificados externos',
        description: 'Checagem de validade TLS e segurança de domínios referenciados.',
        adminHash: '#/admin',
      },
      {
        name: 'Links encurtados e proxies',
        description: 'Revisão de URLs ofuscadas, redirecionadores e filtros anti-abuso.',
        adminHash: '#/admin',
      },
      {
        name: 'Integridade de feeds RSS/Atom',
        description: 'Monitoramento de feeds de mudanças recentes e sindicação externa.',
        adminHash: '#/admin',
      },
      {
        name: 'Monitoramento de embeds de terceiros',
        description: 'Disponibilidade e conformidade de vídeos e mídias incorporadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Quarentena de APIs externas',
        description: 'Bloqueio preventivo de integrações instáveis ou suspeitas.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Curadoria de Listas, Anexos e Índices Temáticos',
    description: 'Padronização e revisão editorial de listas destacadas, tabelas, anexos e cronologias.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Listas destacadas em revisão',
        description: 'Avaliação comunitária de listas completas e bem referenciadas.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Anexos e tabelas de dados',
        description: 'Organização de quadros extensos e dados complementares de verbetes.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Índices alfabéticos temáticos',
        description: 'Catálogos estruturados para navegação rápida por assunto.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Cronologias e linhas do tempo',
        description: 'Páginas históricas organizadas em ordem cronológica verificada.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Páginas de desambiguação revisadas',
        description: 'Conferência de homônimos e links apontando para sentidos errados.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Quadros comparativos padronizados',
        description: 'Templates consistentes para comparação técnica e enciclopédica.',
        adminHash: '#/special/SpecialPages',
      },
    ],
  },
  {
    name: 'Auditoria de Permissões de Extensões e Módulos',
    description: 'Revisão de privilégios, escopos de execução e isolamento de extensões e scripts.',
    adminHash: '#/burocratas',
    subcategories: [
      {
        name: 'Escopos de extensões ativas',
        description: 'Mapeamento de recursos acessados por cada extensão instalada.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Permissões de escrita de módulos',
        description: 'Controle de quais módulos podem gravar registros no banco.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Revisão de código de extensões',
        description: 'Inspeção de segurança antes da ativação em produção.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Isolamento de scripts de usuário',
        description: 'Prevenção de interferência e acessos indevidos entre scripts.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Compatibilidade de hooks internos',
        description: 'Acompanhamento de eventos e ganchos entre versões do sistema.',
        adminHash: '#/admin',
      },
      {
        name: 'Logs de ativação e desativação',
        description: 'Histórico auditável de mudanças no estado de extensões.',
        adminHash: '#/burocratas',
      },
    ],
  },
  {
    name: 'Governança de Inteligência Artificial e Fontes Automatizadas',
    description: 'Diretrizes éticas, transparência e auditoria sobre recursos e fontes automatizadas.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Revisão de uso de IA em buscas',
        description: 'Avaliação da precisão e relevância de resultados assistidos.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Transparência de bots automatizados',
        description: 'Identificação clara de contas e rotinas automáticas em operação.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Prevenção de citações falsas',
        description: 'Detecção e remoção de referências inexistentes ou inventadas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Limites éticos de geração assistida',
        description: 'Regras de uso responsável para sugestões e revisões automatizadas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Auditoria de fontes fundamentadas',
        description: 'Conferência de correspondência entre afirmações e fontes citadas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Marcação de revisão humana obrigatória',
        description: 'Sinalização de verbetes que exigem validação editorial humana.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Testes de Usabilidade, Pesquisa e Experiência do Leitor',
    description: 'Avaliação contínua de leitura, acessibilidade prática, navegação e fluxos editoriais.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Relatórios de experiência mobile',
        description: 'Verificação de toque, legibilidade e layout em telas pequenas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Análise de buscas sem resultado',
        description: 'Identificação de lacunas temáticas a partir de pesquisas falhas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Revisão de legibilidade e tipografia',
        description: 'Ajustes de contraste, espaçamento e hierarquia de títulos.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Testes de modo escuro e contraste',
        description: 'Conferência visual de componentes em todos os temas disponíveis.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Avaliação da navegação na aba Artigo',
        description: 'Feedback sobre sumário, categorias recolhidas e links internos.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Sugestões de fluxo editorial',
        description: 'Propostas para tornar a edição visual e wikitexto mais intuitiva.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Gestão de Notificações, Push FCM e Mensagens do Sistema',
    description: 'Administração de notificações em tempo real, tópicos FCM, e-mails e avisos automáticos.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Campanhas push e tópicos FCM',
        description: 'Gerenciamento de inscrições, tópicos temáticos e envios segmentados.',
        adminHash: '#/admin',
      },
      {
        name: 'Preferências e silenciamento de alertas',
        description: 'Regras de opt-in, horários silenciosos e controle de ruído.',
        adminHash: '#/admin',
      },
      {
        name: 'Entregabilidade de e-mails transacionais',
        description: 'Acompanhamento de SPF, DKIM, devoluções e avisos de conta.',
        adminHash: '#/admin',
      },
      {
        name: 'Limites de frequência de notificações',
        description: 'Prevenção de fadiga e agrupamento inteligente de eventos.',
        adminHash: '#/admin',
      },
      {
        name: 'Modelos de avisos automáticos',
        description: 'Padronização de textos de boas-vindas, alertas e mensagens do sistema.',
        adminHash: '#/admin',
      },
      {
        name: 'Histórico de falhas de envio',
        description: 'Auditoria de tokens expirados, erros de entrega e retentativas.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Curadoria de Termos, Glossários e Nomenclatura Oficial',
    description: 'Padronização linguística, convenções de títulos, siglas e vocabulário técnico do projeto.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Padronização ortográfica e acordo',
        description: 'Diretrizes de aplicação do Acordo Ortográfico em títulos e textos.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Glossário técnico da enciclopédia',
        description: 'Definições oficiais de termos editoriais, templates e recursos.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Nomes próprios e transliteração',
        description: 'Critérios para romanização de alfabetos não latinos e topônimos.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Siglas, acrônimos e abreviações',
        description: 'Uso consistente de siglas institucionais e unidades de medida.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Convenções de títulos de verbetes',
        description: 'Regras de capitalização, desambiguação e forma mais comum.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Revisão de neologismos e estrangeirismos',
        description: 'Equilíbrio entre clareza em português e precisão técnica.',
        adminHash: '#/special/SpecialPages',
      },
    ],
  },
  {
    name: 'Governança de Dados Públicos, Estatísticas e Métricas Editoriais',
    description: 'Indicadores abertos de saúde da enciclopédia, crescimento do acervo e transparência estatística.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Relatórios de crescimento do acervo',
        description: 'Evolução de verbetes, categorias, revisões e arquivos anexos.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Estatísticas de retenção de editores',
        description: 'Análise agregada de novos colaboradores e atividade mensal.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Índices de artigos destacados e bons',
        description: 'Proporção de páginas verificadas e completas por domínio.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Transparência de métricas de leitura',
        description: 'Publicação responsável de tendências e páginas mais consultadas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Anonimização de dados estatísticos',
        description: 'Agregação mínima para proteger a privacidade de leitores e autores.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Painéis de saúde comunitária',
        description: 'Indicadores de colaboração, resolução de disputas e revisões.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Auditoria de Banco de Dados, Índices e Migrações',
    description: 'Governança técnica de persistência, índices compostos, cotas e regras no Cloud Firestore.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Integridade de coleções Firestore',
        description: 'Verificação periódica de documentos obrigatórios e consistência.',
        adminHash: '#/admin',
      },
      {
        name: 'Otimização de índices compostos',
        description: 'Revisão de consultas lentas e índices declarativos de produção.',
        adminHash: '#/admin',
      },
      {
        name: 'Controle de leituras e gravações',
        description: 'Prevenção de loops, varreduras caras e consumo excessivo de cota.',
        adminHash: '#/admin',
      },
      {
        name: 'Scripts de migração de esquema',
        description: 'Procedimentos versionados e reversíveis para evolução de campos.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de registros órfãos',
        description: 'Limpeza controlada de referências quebradas e rascunhos expirados.',
        adminHash: '#/admin',
      },
      {
        name: 'Validação de regras de segurança',
        description: 'Testes contínuos de autorização e isolamento em firestore.rules.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Filas de Moderação, SLA e Priorização',
    description: 'Organização operacional de filas administrativas, prazos de atendimento e distribuição de carga.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Priorização de denúncias urgentes',
        description: 'Triagem rápida para vandalismo grave, privacidade e segurança.',
        adminHash: '#/admin',
      },
      {
        name: 'Tempo médio de resposta administrativa',
        description: 'Acompanhamento de metas de SLA para pedidos e apelações.',
        adminHash: '#/admin',
      },
      {
        name: 'Distribuição de tarefas entre sysops',
        description: 'Balanceamento de revisão para evitar gargalos e sobrecarga.',
        adminHash: '#/admin',
      },
      {
        name: 'Escalonamento automático de pendências',
        description: 'Encaminhamento de casos vencidos para burocratas e supervisão.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Auditoria de filas de verificação',
        description: 'Conferência de pedidos encerrados, reabertos e arquivados.',
        adminHash: '#/admin',
      },
      {
        name: 'Relatórios de carga de moderação',
        description: 'Visão consolidada do volume diário de ações por categoria.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Coordenação de Campanhas, Editatonas e Eventos Comunitários',
    description: 'Planejamento e acompanhamento de mutirões editoriais, desafios temáticos e ações culturais.',
    adminHash: '#/transparencia',
    subcategories: [
      {
        name: 'Calendário oficial de editatonas',
        description: 'Agenda de encontros online e presenciais de criação de verbetes.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Desafios temáticos sazonais',
        description: 'Frentes especiais para preencher lacunas de conhecimento.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Reconhecimento e certificados de participação',
        description: 'Emissão de registros e homenagens para colaboradores ativos.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Guias para organizadores de eventos',
        description: 'Roteiros, checklists e boas práticas para conduzir mutirões.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Métricas de impacto de campanhas',
        description: 'Contabilização de páginas criadas, melhoradas e referenciadas.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Divulgação em portais e avisos do site',
        description: 'Coordenação de banners, notificações e destaques comunitários.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Governança de Chamadas de Vídeo, Áudio e Relay em Tempo Real',
    description: 'Supervisão técnica e de segurança para chamadas WebRTC P2P e relay JSON no Chat Comunitário.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Sinalização WebRTC e sessões ativas',
        description: 'Acompanhamento de ofertas SDP, respostas e ciclos de vida de chamadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Monitoramento de relay JSON no Firebase',
        description: 'Controle de taxa, tamanho de pacote e limpeza de slots de quadros.',
        adminHash: '#/admin',
      },
      {
        name: 'Permissões de câmera e microfone',
        description: 'Conformidade de cabeçalhos Permissions-Policy e consentimento do navegador.',
        adminHash: '#/admin',
      },
      {
        name: 'Relatórios de qualidade de mídia e latência',
        description: 'Diagnóstico de quedas ICE, largura de banda e fallback automático.',
        adminHash: '#/admin',
      },
      {
        name: 'Políticas de moderação de chamadas',
        description: 'Diretrizes de convivência, respeito e prevenção de assédio em vídeo.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Quarentena e bloqueio de abuso em vídeo',
        description: 'Restrição temporária de chamadas para contas sob investigação.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Cache, CDN, Borda e Invalidamento',
    description: 'Controle de desempenho HTTP, camadas de cache, compressão e purga de conteúdo.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Estratégias de cache HTTP e ETag',
        description: 'Cabeçalhos Cache-Control, validação condicional e revalidação segura.',
        adminHash: '#/admin',
      },
      {
        name: 'Invalidação seletiva de artigos',
        description: 'Limpeza pontual de cache após edições, reversões e proteções.',
        adminHash: '#/admin',
      },
      {
        name: 'Desempenho de CDN e borda global',
        description: 'Distribuição geográfica de ativos estáticos e latência regional.',
        adminHash: '#/admin',
      },
      {
        name: 'Cache LRU em memória do servidor',
        description: 'Políticas de retenção e expurgo coordenadas com o Guardião de Memória.',
        adminHash: '#/admin',
      },
      {
        name: 'Políticas de compressão Brotli e Gzip',
        description: 'Redução de tráfego em respostas HTML, JSON e pacotes estáticos.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de cache hit ratio',
        description: 'Acompanhamento de eficiência de cache e picos de leitura na origem.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Operação de Busca Full-Text, Sinônimos e Relevância',
    description: 'Manutenção de índices de pesquisa, sinônimos, autocompletar e qualidade de ranking.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Dicionário de sinônimos e apelidos',
        description: 'Mapeamento de termos equivalentes, abreviações e grafias variantes.',
        adminHash: '#/admin',
      },
      {
        name: 'Ponderação de títulos e resumos',
        description: 'Ajuste de pesos entre título, seções, categorias e corpo do texto.',
        adminHash: '#/admin',
      },
      {
        name: 'Remoção de ruído e stopwords',
        description: 'Tratamento de palavras frequentes e acentuação em língua portuguesa.',
        adminHash: '#/admin',
      },
      {
        name: 'Reindexação incremental do acervo',
        description: 'Atualização programada de índices sem impacto na leitura pública.',
        adminHash: '#/admin',
      },
      {
        name: 'Ajustes de autocompletar e sugestões',
        description: 'Qualidade das sugestões rápidas e correção de erros de digitação.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de resultados fixos e destacados',
        description: 'Supervisão de páginas oficiais fixadas para consultas críticas.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Curadoria de Mapas, Coordenadas e Dados Geoespaciais',
    description: 'Qualidade técnica de coordenadas, polígonos, atribuições de mapas e camadas abertas.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Padronização de latitude e longitude',
        description: 'Conferência de precisão decimal, hemisférios e projeção WGS84.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Verificação de polígonos e fronteiras',
        description: 'Revisão de limites municipais, estaduais e áreas protegidas.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Atribuição de bases cartográficas',
        description: 'Créditos e conformidade de licenças em mapas incorporados.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Revisão de topônimos em mapas',
        description: 'Consistência de nomes geográficos em português e idiomas locais.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Qualidade de marcadores e rotas',
        description: 'Auditoria de pontos de interesse, coordenadas ausentes e duplicadas.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Integração com camadas abertas',
        description: 'Interoperabilidade com GeoJSON e catálogos cartográficos públicos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Formulários, Denúncias e Fluxos de Triagem',
    description: 'Administração de formulários públicos, protocolos legais, triagem e modelos de resposta.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Formulários de denúncia DSA e legais',
        description: 'Recebimento estruturado de notificações de conteúdo ilícito.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Fluxos de triagem de ouvidoria',
        description: 'Encaminhamento organizado entre suporte, moderação e jurídico.',
        adminHash: '#/admin',
      },
      {
        name: 'Validação anti-spam em formulários',
        description: 'Proteção contra envios automatizados, floods e links maliciosos.',
        adminHash: '#/admin',
      },
      {
        name: 'Modelos de resposta administrativa',
        description: 'Padronização clara, cordial e fundamentada de retornos oficiais.',
        adminHash: '#/admin',
      },
      {
        name: 'Classificação por gravidade e prazo',
        description: 'Categorização automática de urgência para cumprimento de prazos.',
        adminHash: '#/admin',
      },
      {
        name: 'Histórico de protocolos encerrados',
        description: 'Arquivo auditável de decisões, justificativas e evidências.',
        adminHash: '#/transparencia',
      },
    ],
  },
  {
    name: 'Manutenção de Redirecionamentos, Renomeações e Fusões',
    description: 'Integridade de links internos após movimentações, fusões de páginas e limpeza de rascunhos.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Redirecionamentos duplos e quebrados',
        description: 'Detecção e correção de cadeias longas ou destinos inexistentes.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Pedidos de fusão de histórico',
        description: 'Unificação segura de revisões entre páginas duplicadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Movimentação em lote de namespaces',
        description: 'Planejamento e revisão de renomeações em grande escala.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Preservação de links afluentes',
        description: 'Atualização de referências internas após mudanças de título.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Redirecionamentos entre variantes regionais',
        description: 'Suporte contínuo a grafias luso-brasileiras e termos antigos.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Limpeza de páginas de teste abandonadas',
        description: 'Remoção periódica de rascunhos e areias públicas obsoletas.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Áudio, Toques e Sinalização de Notificações',
    description: 'Curadoria, acessibilidade e confiabilidade técnica dos toques sonoros de chamadas e alertas em tempo real.',
    subcategories: [
      {
        name: 'Catálogo de toques e alertas sonoros',
        description: 'Padronização de melodias de chamada recebida, ringback e confirmações.',
        adminHash: '#/admin',
      },
      {
        name: 'Políticas de reprodução automática de áudio',
        description: 'Compatibilidade com bloqueios de autoplay dos navegadores modernos.',
        adminHash: '#/admin',
      },
      {
        name: 'Preferências de silenciamento e acessibilidade sonora',
        description: 'Controle persistente de mudo e alternativas visuais para alertas.',
        adminHash: '#/admin',
      },
      {
        name: 'Calibração de volume e síntese Web Audio',
        description: 'Equilíbrio de ganho, ataque e suavização de tons gerados no cliente.',
        adminHash: '#/admin',
      },
      {
        name: 'Compatibilidade sonora em dispositivos móveis',
        description: 'Validação de toques em navegadores Android, iOS e PWAs instalados.',
        adminHash: '#/admin',
      },
      {
        name: 'Testes de entrega de sinais em tempo real',
        description: 'Verificação de disparo e encerramento imediato dos toques de chamada.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Auditoria de Regras de Segurança do Firestore e Armazenamento',
    description: 'Revisão contínua das regras Zero-Trust, limites de payload e integridade de esquemas do banco.',
    subcategories: [
      {
        name: 'Validação de esquemas e tipos no banco',
        description: 'Conferência entre blueprints JSON e restrições de campo em produção.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de limites de tamanho por documento',
        description: 'Prevenção de sobrecarga em mensagens, revisões e pacotes JSON de vídeo.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de acesso por papel e propriedade',
        description: 'Verificação de permissões RBAC/ABAC em coleções privadas e públicas.',
        adminHash: '#/admin',
      },
      {
        name: 'Simulação local de regras de segurança',
        description: 'Execução de testes automatizados de negação e permissão antes do deploy.',
        adminHash: '#/admin',
      },
      {
        name: 'Monitoramento de cotas de leitura e escrita',
        description: 'Acompanhamento de padrões de consulta para evitar custos inesperados.',
        adminHash: '#/admin',
      },
      {
        name: 'Controle de versões de blueprints de dados',
        description: 'Rastreamento histórico das coleções e campos suportados pela wiki.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Operação de Certificados TLS, Domínios e Cabeçalhos HTTP',
    description: 'Gestão de segurança de transporte, políticas CSP, CORS e permissões de navegador em borda.',
    subcategories: [
      {
        name: 'Renovação de certificados digitais HTTPS',
        description: 'Acompanhamento da validade TLS e criptografia ponta a ponta na web.',
        adminHash: '#/admin',
      },
      {
        name: 'Configuração de políticas CSP e frame-ancestors',
        description: 'Endurecimento contra injeção de scripts e enquadramento indevido.',
        adminHash: '#/admin',
      },
      {
        name: 'Gestão de cabeçalhos Permissions-Policy',
        description: 'Liberação restrita de câmera, microfone e recursos de mídia na origem.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de CORS e origens confiáveis',
        description: 'Controle rigoroso de domínios autorizados a consultar o gateway.',
        adminHash: '#/admin',
      },
      {
        name: 'Proteção de registros DNS e redirecionamentos',
        description: 'Integridade de subdomínios, TXT/SPF e roteamento canônico HTTPS.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de cabeçalhos de segurança em borda',
        description: 'Checagem contínua de HSTS, Referrer-Policy e X-Content-Type-Options.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Curadoria de Páginas Órfãs, Esboços e Artigos Sem Fontes',
    description: 'Iniciativas editoriais voltadas à conectividade interna, completude e verificabilidade do acervo.',
    subcategories: [
      {
        name: 'Identificação de artigos órfãos na rede',
        description: 'Localização de páginas sem links internos apontando para elas.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Triagem de esboços e artigos mínimos',
        description: 'Priorização de verbetes curtos com alto interesse enciclopédico.',
        adminHash: '#/admin',
      },
      {
        name: 'Marcação de afirmações sem referência verificável',
        description: 'Revisão de trechos que exigem fontes confiáveis e notas de rodapé.',
        adminHash: '#/admin',
      },
      {
        name: 'Sugestão de links internos correlatos',
        description: 'Ampliação da navegação semântica entre artigos do mesmo domínio.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Promoção de rascunhos a artigos destacados',
        description: 'Acompanhamento de critérios de qualidade até a publicação principal.',
        adminHash: '#/admin',
      },
      {
        name: 'Mutirões de ampliação de verbetes curtos',
        description: 'Coordenação comunitária para enriquecer páginas incompletas.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Desempenho no Cliente, Bundles e Carregamento',
    description: 'Otimização do tempo de abertura, uso de memória e fluidez da interface em desktop e dispositivos móveis.',
    subcategories: [
      {
        name: 'Monitoramento de tamanho de pacotes JavaScript',
        description: 'Acompanhamento do build Vite para evitar crescimento excessivo do bundle.',
        adminHash: '#/admin',
      },
      {
        name: 'Divisão dinâmica de rotas e componentes',
        description: 'Carregamento sob demanda de modais pesados, editores e gráficos.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de renderização e re-renderizações',
        description: 'Prevenção de travamentos em árvores grandes de categorias e listas.',
        adminHash: '#/admin',
      },
      {
        name: 'Otimização de fontes, ícones e imagens locais',
        description: 'Compactação de ativos estáticos e pré-carregamento seletivo.',
        adminHash: '#/admin',
      },
      {
        name: 'Controle de consumo de memória no navegador',
        description: 'Liberação correta de listeners, timers, streams de mídia e canvas.',
        adminHash: '#/admin',
      },
      {
        name: 'Avaliação de fluidez em conexões lentas',
        description: 'Testes de carregamento e resposta em redes móveis de baixa banda.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Coordenação de Releases, Notas de Versão e Rollbacks',
    description: 'Governança de entregas, documentação de atualizações e recuperação segura em caso de regressão.',
    subcategories: [
      {
        name: 'Calendário de implantações e janelas seguras',
        description: 'Agendamento de atualizações com menor impacto aos leitores.',
        adminHash: '#/admin',
      },
      {
        name: 'Redação de changelogs e IDs de atualização',
        description: 'Registro objetivo de melhorias, correções e impactos para usuários.',
        adminHash: '#/admin',
      },
      {
        name: 'Listas de verificação pré-publicação',
        description: 'Validação conjunta de lint, testes, compilação e regras do banco.',
        adminHash: '#/admin',
      },
      {
        name: 'Monitoramento pós-deploy de regressões',
        description: 'Observação imediata de erros de console, APIs e métricas após subida.',
        adminHash: '#/admin',
      },
      {
        name: 'Procedimentos rápidos de reversão de versão',
        description: 'Protocolos claros para retorno imediato à versão estável anterior.',
        adminHash: '#/admin',
      },
      {
        name: 'Comunicação de novidades à comunidade',
        description: 'Divulgação de recursos recém-lançados nos avisos globais e documentação.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Acessos Temporários, Convites e Códigos de Recuperação',
    description: 'Controle rigoroso de convites restritos, recuperação de autenticação e credenciais de curta duração.',
    subcategories: [
      {
        name: 'Emissão de convites restritos para revisores',
        description: 'Geração auditada de acesso inicial para colaboradores convidados.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Renovação de códigos de recuperação 2FA',
        description: 'Substituição segura de chaves reservas de autenticação em dois fatores.',
        adminHash: '#/admin',
      },
      {
        name: 'Expiração automática de tokens temporários',
        description: 'Definição de prazos curtos de validade para links e autorizações pontuais.',
        adminHash: '#/admin',
      },
      {
        name: 'Acesso emergencial de manutenção (break-glass)',
        description: 'Protocolos excepcionais com registro obrigatório para incidentes críticos.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Revogação em lote de sessões comprometidas',
        description: 'Encerramento imediato de credenciais ativas após suspeita de invasão.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de concessão de privilégios temporários',
        description: 'Revisão de datas de início, término e justificativas de elevação de papel.',
        adminHash: '#/burocratas',
      },
    ],
  },
  {
    name: 'Governança de Tabelas, Gráficos, Fórmulas e Blocos Especiais',
    description: 'Padronização técnica, acessibilidade e segurança na renderização de elementos científicos e visuais.',
    subcategories: [
      {
        name: 'Validação de sintaxe matemática e química',
        description: 'Verificação de equações estilo LaTeX e notações moleculares nos artigos.',
        adminHash: '#/admin',
      },
      {
        name: 'Padronização de tabelas comparativas responsivas',
        description: 'Garantia de rolagem lateral e leitura clara em telas de celular.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de gráficos e visualizações incorporadas',
        description: 'Conferência de rótulos, legendas e compatibilidade de cores.',
        adminHash: '#/admin',
      },
      {
        name: 'Curadoria de blocos de partitura e hieróglifos',
        description: 'Manutenção de extensões tipográficas e musicais especializadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Acessibilidade em legendas e descrições visuais',
        description: 'Inclusão de textos alternativos e sumários claros para leitores de tela.',
        adminHash: '#/admin',
      },
      {
        name: 'Limites de complexidade em renderização de blocos',
        description: 'Proteção contra travamentos por tabelas ou expressões excessivamente grandes.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Temas Visuais, Tipografia e Modo Escuro',
    description: 'Manutenção da identidade visual, contraste acessível e conforto de leitura em diferentes temas e telas.',
    subcategories: [
      {
        name: 'Contraste cromático em temas claro e escuro',
        description: 'Avaliação de razão de contraste em textos, botões, links e avisos.',
        adminHash: '#/admin',
      },
      {
        name: 'Padronização de escalas tipográficas editoriais',
        description: 'Coerência entre títulos, subtítulos, corpo de texto e legendas.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de espaçamento em telas ultrapequenas',
        description: 'Ajustes de margens e quebras de linha em smartphones compactos.',
        adminHash: '#/admin',
      },
      {
        name: 'Compatibilidade de temas personalizados do leitor',
        description: 'Garantia de integridade visual em todas as variantes do seletor de temas.',
        adminHash: '#/admin',
      },
      {
        name: 'Legibilidade de notas de rodapé e referências',
        description: 'Hierarquia discreta e fácil clique para citações em linha e rodapé.',
        adminHash: '#/admin',
      },
      {
        name: 'Testes visuais de ícones e estados de foco',
        description: 'Verificação de navegação por teclado e contornos de acessibilidade.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Monitoramento de Erros em Tempo de Execução e Diagnósticos',
    description: 'Acompanhamento de falhas de aplicação, erros de API e estabilidade contínua da plataforma.',
    subcategories: [
      {
        name: 'Coleta anônima de exceções do frontend',
        description: 'Registro de falhas de interface sem expor dados pessoais do leitor.',
        adminHash: '#/admin',
      },
      {
        name: 'Rastreamento de falhas no API Gateway',
        description: 'Diagnóstico de respostas 4xx/5xx e gargalos de rotas do servidor.',
        adminHash: '#/admin',
      },
      {
        name: 'Classificação de erros críticos e transitórios',
        description: 'Separação entre quedas reais e falhas momentâneas de rede.',
        adminHash: '#/admin',
      },
      {
        name: 'Correlação de incidentes por versão publicada',
        description: 'Identificação rápida de regressões introduzidas em novos deploys.',
        adminHash: '#/admin',
      },
      {
        name: 'Alertas de degradação de conectividade Realtime',
        description: 'Monitoramento de reconexões de listeners do Firestore e streams SSE.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão periódica de logs de erro sanitizados',
        description: 'Análise preventiva de falhas silenciosas e avisos recorrentes.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Operação de Fila de Revisões Pendentes e Mudanças Vigias',
    description: 'Coordenação operacional do fluxo de patrulha editorial e acompanhamento de alterações recentes.',
    subcategories: [
      {
        name: 'Priorização de edições de contas recém-criadas',
        description: 'Atenção redobrada às primeiras contribuições para apoio e proteção.',
        adminHash: '#/recentchanges',
      },
      {
        name: 'Conferência de alterações em páginas protegidas',
        description: 'Auditoria de revisões aplicadas em artigos institucionais e críticos.',
        adminHash: '#/admin',
      },
      {
        name: 'Despacho de alertas para artigos muito vigiados',
        description: 'Envio confiável de avisos sobre mudanças em páginas populares.',
        adminHash: '#/recentchanges',
      },
      {
        name: 'Acompanhamento de reversões consecutivas',
        description: 'Sinalização precoce de edições disputadas antes de virar conflito.',
        adminHash: '#/recentchanges',
      },
      {
        name: 'Balanceamento de carga entre patrulheiros',
        description: 'Distribuição equilibrada de revisões pendentes entre moderadores.',
        adminHash: '#/admin',
      },
      {
        name: 'Resumo diário de pendências editoriais',
        description: 'Consolidado objetivo de filas abertas para revisão comunitária.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Dicionários, Corretores Ortográficos e Estilo',
    description: 'Normas linguísticas, consistência terminológica e qualidade redacional em toda a enciclopédia.',
    subcategories: [
      {
        name: 'Regras de acordo ortográfico da língua portuguesa',
        description: 'Orientação prática sobre hifenização, acentuação e grafias vigentes.',
        adminHash: '#/admin',
      },
      {
        name: 'Padronização de datas, números e unidades SI',
        description: 'Uso consistente de formatos locais e símbolos internacionais.',
        adminHash: '#/admin',
      },
      {
        name: 'Lista de termos técnicos e siglas aceitas',
        description: 'Dicionário de referência para evitar variações desnecessárias.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de títulos e capitalização enciclopédica',
        description: 'Critérios uniformes para nomenclatura de artigos e seções.',
        adminHash: '#/admin',
      },
      {
        name: 'Detecção automática de erros gramaticais recorrentes',
        description: 'Regras de alerta para digitação, concordância e pontuação.',
        adminHash: '#/admin',
      },
      {
        name: 'Guias de linguagem neutra, clara e imparcial',
        description: 'Recomendações editoriais para redação objetiva e enciclopédica.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Atalhos de Teclado, Produtividade e Fluxos do Editor',
    description: 'Aprimoramento da fluidez de escrita, acessibilidade por teclado e proteção de rascunhos no editor.',
    subcategories: [
      {
        name: 'Mapeamento de atalhos de formatação rápida',
        description: 'Organização padronizada de combinações Ctrl/Cmd para títulos, links e citações.',
        adminHash: '#/admin',
      },
      {
        name: 'Conflitos de teclas entre navegador e editor',
        description: 'Prevenção de sobreposição de atalhos nativos em Windows, macOS e Linux.',
        adminHash: '#/admin',
      },
      {
        name: 'Fluxos de localizar e substituir em lote',
        description: 'Suporte a revisões rápidas de termos repetidos em artigos extensos.',
        adminHash: '#/admin',
      },
      {
        name: 'Acessibilidade de comandos sem uso de mouse',
        description: 'Navegação integral pelas barras de ferramentas via teclado.',
        adminHash: '#/admin',
      },
      {
        name: 'Auto-salvamento e recuperação de rascunhos locais',
        description: 'Políticas de persistência temporária contra perda acidental de texto.',
        adminHash: '#/admin',
      },
      {
        name: 'Guias rápidos de produtividade para editores',
        description: 'Cartões de referência prática com atalhos e sintaxe wikitexto essencial.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Auditoria de Exportações PDF, Impressão e Portabilidade',
    description: 'Garantia de fidelidade visual na impressão, exportação de documentos e saída aberta do conteúdo.',
    subcategories: [
      {
        name: 'Formatação de folhas de estilo para impressão',
        description: 'Ocultação de barras de navegação e preservação de contraste no papel.',
        adminHash: '#/admin',
      },
      {
        name: 'Conferência de quebras de página em PDFs longos',
        description: 'Prevenção de cortes em tabelas, imagens, caixas informativas e títulos.',
        adminHash: '#/admin',
      },
      {
        name: 'Preservação de citações e sumários exportados',
        description: 'Integridade de notas de rodapé, referências e índice estruturado.',
        adminHash: '#/admin',
      },
      {
        name: 'Testes de exportação de artigos com tabelas e fórmulas',
        description: 'Validação de renderização fiel de blocos científicos nos arquivos gerados.',
        adminHash: '#/admin',
      },
      {
        name: 'Garantia de portabilidade em texto aberto e XML',
        description: 'Saída desimpedida de conteúdo para arquivamento e migrações futuras.',
        adminHash: '#/admin',
      },
      {
        name: 'Controle de marcas d\'água e atribuição de autoria',
        description: 'Inclusão clara de origem, licença e data de geração nos documentos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Governança de Predefinições de Citação e Referenciamento',
    description: 'Manutenção dos modelos bibliográficos, validação de identificadores e rastreamento de fontes.',
    subcategories: [
      {
        name: 'Padronização de campos DOI, ISBN e ISSN',
        description: 'Conferência de identificadores persistentes para obras científicas e livros.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de datas de acesso e URLs arquivadas',
        description: 'Prevenção de perda de fontes online através de links de arquivo histórico.',
        adminHash: '#/admin',
      },
      {
        name: 'Conversão entre estilos bibliográficos ABNT e APA',
        description: 'Apresentação consistente de referências em diferentes contextos acadêmicos.',
        adminHash: '#/admin',
      },
      {
        name: 'Sinalização de links quebrados em notas de rodapé',
        description: 'Detecção automática de páginas externas fora do ar para revisão.',
        adminHash: '#/admin',
      },
      {
        name: 'Deduplicação automática de referências repetidas',
        description: 'Agrupamento inteligente de citações iguais com rótulos reutilizáveis.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de fontes primárias versus secundárias',
        description: 'Orientação editorial para priorizar publicações independentes e confiáveis.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Operação de Salas de Guerra, Incidentes de Vandalismo e Resposta',
    description: 'Coordenação ágil de moderação durante picos de ataque, vandalismo coordenado ou eventos críticos.',
    subcategories: [
      {
        name: 'Acionamento de bloqueios preventivos de emergência',
        description: 'Contenção imediata de contas abusivas em episódios de ataque em série.',
        adminHash: '#/admin',
      },
      {
        name: 'Proteção temporária de artigos em alta visibilidade',
        description: 'Restrição transitória de edição para páginas alvo de repercussão súbita.',
        adminHash: '#/admin',
      },
      {
        name: 'Reversão coordenada de ataques em múltiplos artigos',
        description: 'Restauração rápida de versões íntegras afetadas pelo mesmo incidente.',
        adminHash: '#/recentchanges',
      },
      {
        name: 'Registro pós-incidente e lições aprendidas',
        description: 'Documentação de causa raiz e melhorias para fortalecer defesas futuras.',
        adminHash: '#/admin',
      },
      {
        name: 'Comunicação direta com moderadores de plantão',
        description: 'Escalonamento ordenado entre patrulheiros, sysops e burocratas.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de limiares dos filtros anti-vandalismo',
        description: 'Ajuste equilibrado para reduzir falsos positivos sem abrir brechas.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Gestão de Espaço em Armazenamento, Mídia Órfã e Limpeza',
    description: 'Higienização e eficiência de armazenamento para arquivos enviados, anexos e ativos JSON de imagem.',
    subcategories: [
      {
        name: 'Detecção de arquivos enviados sem uso em artigos',
        description: 'Levantamento de mídias órfãs candidatas à revisão ou arquivamento.',
        adminHash: '#/admin',
      },
      {
        name: 'Deduplicação de imagens JSON e anexos repetidos',
        description: 'Identificação de ativos idênticos para economizar espaço no Firestore.',
        adminHash: '#/admin',
      },
      {
        name: 'Políticas de compressão segura de ativos visuais',
        description: 'Equilíbrio entre nitidez de imagem e tempo de carregamento.',
        adminHash: '#/admin',
      },
      {
        name: 'Arquivamento de mídias de páginas excluídas',
        description: 'Guarda controlada antes da remoção definitiva de anexos obsoletos.',
        adminHash: '#/admin',
      },
      {
        name: 'Previsão de crescimento do armazenamento na nuvem',
        description: 'Projeção periódica de volume de anexos e backups necessários.',
        adminHash: '#/admin',
      },
      {
        name: 'Auditoria de tipos MIME e segurança de uploads',
        description: 'Bloqueio preventivo de arquivos executáveis ou formatos perigosos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Curadoria de Calendários Históricos, Efemérides e Datas',
    description: 'Precisão cronológica e destaque comunitário de marcos históricos, científicos e culturais.',
    subcategories: [
      {
        name: 'Revisão de efemérides da página principal',
        description: 'Conferência factual dos acontecimentos do dia exibidos aos leitores.',
        adminHash: '#/admin',
      },
      {
        name: 'Padronização de fusos horários e cronologias',
        description: 'Registro coerente de datas em UTC, horário local e calendários antigos.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de biografias em aniversários notáveis',
        description: 'Atualização de artigos sobre personalidades em datas comemorativas.',
        adminHash: '#/admin',
      },
      {
        name: 'Programação sazonal de destaques enciclopédicos',
        description: 'Planejamento temático para datas científicas, históricas e culturais.',
        adminHash: '#/admin',
      },
      {
        name: 'Integração de marcos científicos e culturais',
        description: 'Conexão entre linhas do tempo e artigos aprofundados de referência.',
        adminHash: '#/special/SpecialPages',
      },
      {
        name: 'Correção de datas divergentes entre artigos',
        description: 'Reconciliação de inconsistências cronológicas em temas correlatos.',
        adminHash: '#/admin',
      },
    ],
  },
];

export interface GeneralCategorySubDefinition {
  name: string;
  description?: string;
}

export interface GeneralCategoryGroupDefinition {
  name: string;
  description: string;
  subcategories: GeneralCategorySubDefinition[];
}

/**
 * Taxonomia enciclopédica geral de categorias e subcategorias (GEW.19.C.1323.7EA).
 */
export const GENERAL_CATEGORY_TREE: GeneralCategoryGroupDefinition[] = [
  {
    name: 'Ciência e Tecnologia',
    description: 'Descobertas científicas, computação, engenharia e inovações tecnológicas.',
    subcategories: [
      { name: 'Ciência da Computação', description: 'Algoritmos, teoria da computação e dados.' },
      { name: 'Computação', description: 'Hardware, sistemas operacionais e redes.' },
      { name: 'Tecnologia', description: 'Inovação aplicada, ferramentas digitais e padrões.' },
      { name: 'Software', description: 'Aplicativos, sistemas livres e engenharia de software.' },
      { name: 'Software Livre', description: 'Projetos e licenças de código aberto.' },
      { name: 'Inteligência Artificial', description: 'Aprendizado de máquina, modelos e IA.' },
      { name: 'Internet e Web', description: 'Protocolos web, navegadores e plataformas online.' },
      { name: 'Engenharia', description: 'Engenharia civil, elétrica, mecânica e de produção.' },
      { name: 'Robótica e Automação', description: 'Sistemas autônomos, sensores e mecatrônica.' },
      { name: 'Eletrônica', description: 'Circuitos, semicondutores e dispositivos embarcados.' },
      { name: 'Cibersegurança', description: 'Defesa digital, privacidade e segurança da informação.' },
      { name: 'Hardware', description: 'Processadores, memórias, placas e periféricos.' },
      { name: 'Sistemas Operacionais', description: 'Linux, Windows, macOS, Android e kernels.' },
      { name: 'Linguagens de Programação', description: 'JavaScript, TypeScript, Python, Rust e mais.' },
      { name: 'Algoritmos', description: 'Estruturas de dados, complexidade e otimização.' },
      { name: 'JavaScript', description: 'Ecossistema JS/TS, Node.js e aplicações web.' },
      { name: 'Banco de Dados', description: 'SQL, NoSQL, Firestore e modelagem de dados.' },
      { name: 'Computação em Nuvem', description: 'Infraestrutura distribuída, containers e serverless.' },
      { name: 'Web Design e Acessibilidade', description: 'UX/UI, WCAG e design responsivo.' },
      { name: 'Open Source e Licenças Livres', description: 'Cultura livre, repositórios e governança aberta.' },
    ],
  },
  {
    name: 'Ciências Exatas',
    description: 'Matemática, física, estatística e astronomia.',
    subcategories: [
      { name: 'Matemática', description: 'Fundamentos, teoremas e estruturas matemáticas.' },
      { name: 'Álgebra', description: 'Equações, matrizes e estruturas algébricas.' },
      { name: 'Cálculo e Análise', description: 'Derivadas, integrais e equações diferenciais.' },
      { name: 'Estatística', description: 'Probabilidade, inferência e análise de dados.' },
      { name: 'Física', description: 'Mecânica, termodinâmica, eletromagnetismo e óptica.' },
      { name: 'Física Quântica', description: 'Mecânica quântica e física de partículas.' },
      { name: 'Astrofísica', description: 'Física de estrelas, galáxias e cosmologia.' },
      { name: 'Astronomia', description: 'Planetas, sistemas solares e observação espacial.' },
    ],
  },
  {
    name: 'Ciências da Natureza',
    description: 'Biologia, ecologia, química e ciências da Terra.',
    subcategories: [
      { name: 'Biologia', description: 'Seres vivos, evolução e fisiologia.' },
      { name: 'Genética', description: 'DNA, hereditariedade e biotecnologia.' },
      { name: 'Ecologia e Meio Ambiente', description: 'Ecossistemas, biodiversidade e sustentabilidade.' },
      { name: 'Botânica', description: 'Plantas, flora e fotossíntese.' },
      { name: 'Zoologia', description: 'Fauna, comportamento e classificação animal.' },
      { name: 'Química', description: 'Elementos, ligações e reações químicas.' },
      { name: 'Química Orgânica', description: 'Compostos de carbono e síntese molecular.' },
      { name: 'Geociências', description: 'Geologia, clima, meteorologia e oceanografia.' },
      { name: 'Microbiologia', description: 'Bactérias, vírus, fungos e microrganismos.' },
      { name: 'Bioquímica', description: 'Processos químicos nos organismos vivos.' },
      { name: 'Oceanografia', description: 'Oceanos, correntes marinhas e ecossistemas aquáticos.' },
      { name: 'Meteorologia', description: 'Atmosfera, fenômenos climáticos e previsão do tempo.' },
      { name: 'Paleontologia', description: 'Fósseis, dinossauros e história da vida na Terra.' },
    ],
  },
  {
    name: 'Ciências Humanas e Sociais',
    description: 'História, geografia, psicologia, sociologia e arqueologia.',
    subcategories: [
      { name: 'História', description: 'Eventos, civilizações e transformações históricas.' },
      { name: 'História Antiga', description: 'Antiguidade clássica e primeiras civilizações.' },
      { name: 'História Medieval', description: 'Idade Média na Europa, Ásia e África.' },
      { name: 'História Contemporânea', description: 'Séculos XIX, XX e XXI.' },
      { name: 'Geografia', description: 'Território, cartografia e populações.' },
      { name: 'Sociologia', description: 'Estruturas sociais, cultura e instituições.' },
      { name: 'Antropologia', description: 'Diversidade cultural e origens humanas.' },
      { name: 'Psicologia', description: 'Comportamento humano, cognição e mente.' },
      { name: 'Arqueologia', description: 'Vestígios materiais e culturas passadas.' },
    ],
  },
  {
    name: 'Artes, Cultura e Mídia',
    description: 'Expressões artísticas, literatura, música, cinema e comunicação.',
    subcategories: [
      { name: 'Artes Visuais', description: 'Pintura, escultura, desenho e design.' },
      { name: 'Literatura', description: 'Obras literárias, gêneros e movimentos.' },
      { name: 'Música', description: 'Teoria musical, gêneros, bandas e compositores.' },
      { name: 'Cinema e Televisão', description: 'Filmes, séries, direção e dramaturgia.' },
      { name: 'Teatro e Dança', description: 'Artes cênicas, coreografia e dramaturgia.' },
      { name: 'Arquitetura', description: 'Estilos arquitetônicos, urbanismo e obras.' },
      { name: 'Fotografia', description: 'Técnicas, história e linguagem fotográfica.' },
      { name: 'Comunicação e Jornalismo', description: 'Mídia, imprensa e comunicação digital.' },
      { name: 'Quadrinhos e Graphic Novels', description: 'HQs, tirinhas, autores e editoras.' },
      { name: 'Design Gráfico', description: 'Identidade visual, ilustração e diagramação.' },
      { name: 'Rádio e Podcasts', description: 'Radiodifusão, áudio sob demanda e locução.' },
      { name: 'Museus e Acervos', description: 'Patrimônio artístico, exposições e curadoria.' },
    ],
  },
  {
    name: 'Entretenimento, Jogos e Esportes',
    description: 'Jogos digitais, esportes, cultura pop e lazer.',
    subcategories: [
      { name: 'Jogos Eletrônicos', description: 'Videogames, consoles, estúdios e gêneros.' },
      { name: 'Jogos de Tabuleiro e RPG', description: 'Tabuleiro, cartas e interpretação de papéis.' },
      { name: 'Esportes', description: 'Modalidades esportivas, torneios e atletas.' },
      { name: 'Futebol', description: 'Clubes, seleções, campeonatos e história.' },
      { name: 'Olimpíadas', description: 'Jogos Olímpicos antigos e modernos.' },
      { name: 'Cultura Pop e Animação', description: 'Mangás, animes, desenhos e franquias.' },
      { name: 'Artes Marciais', description: 'Judô, jiu-jítsu, karatê, boxe e MMA.' },
      { name: 'Automobilismo', description: 'Fórmula 1, ralis, endurance e equipes.' },
      { name: 'Basquete', description: 'Ligas, seleções, táticas e atletas.' },
      { name: 'eSports', description: 'Competições profissionais de jogos eletrônicos.' },
    ],
  },
  {
    name: 'Saúde e Medicina',
    description: 'Cuidados médicos, saúde pública, farmácia e nutrição.',
    subcategories: [
      { name: 'Medicina', description: 'Especialidades, diagnósticos e tratamentos.' },
      { name: 'Saúde Pública', description: 'Prevenção, epidemiologia e sistemas de saúde.' },
      { name: 'Farmacologia', description: 'Medicamentos, vacinas e bioquímica clínica.' },
      { name: 'Nutrição', description: 'Alimentação, metabolismo e dietética.' },
      { name: 'Neurociência', description: 'Sistema nervoso, cérebro e cognição.' },
      { name: 'Enfermagem', description: 'Práticas assistenciais e cuidado em saúde.' },
      { name: 'Saúde Mental e Psiquiatria', description: 'Bem-estar psicológico, terapias e transtornos.' },
      { name: 'Odontologia', description: 'Saúde bucal, ortodontia e especialidades clínicas.' },
      { name: 'Epidemiologia', description: 'Vigilância sanitária, surtos e prevenção coletiva.' },
      { name: 'Genômica Médica', description: 'Medicina personalizada, terapias gênicas e diagnósticos.' },
    ],
  },
  {
    name: 'Direito, Política e Sociedade',
    description: 'Legislação, sistemas políticos, cidadania e direitos humanos.',
    subcategories: [
      { name: 'Direito', description: 'Constitucional, civil, penal e administrativo.' },
      { name: 'Direito Digital e LGPD', description: 'Privacidade, proteção de dados e Marco Civil.' },
      { name: 'Política', description: 'Ideologias, partidos e administração pública.' },
      { name: 'Relações Internacionais', description: 'Diplomacia, tratados e geopolítica.' },
      { name: 'Direitos Humanos', description: 'Liberdades civis, garantias e convenções.' },
      { name: 'Cidadania', description: 'Participação social e deveres cívicos.' },
      { name: 'Movimentos Sociais', description: 'Iniciativas coletivas e causas comunitárias.' },
      { name: 'Segurança Pública', description: 'Justiça, policiamento e prevenção à violência.' },
      { name: 'Políticas Públicas', description: 'Programas governamentais, educação e saúde pública.' },
    ],
  },
  {
    name: 'Economia, Negócios e Trabalho',
    description: 'Economia, finanças, gestão, comércio e indústria.',
    subcategories: [
      { name: 'Economia', description: 'Macroeconomia, microeconomia e mercados.' },
      { name: 'Finanças', description: 'Investimentos, bancos e políticas monetárias.' },
      { name: 'Administração e Gestão', description: 'Organizações, estratégia e projetos.' },
      { name: 'Empreendedorismo', description: 'Startups, modelos de negócio e inovação.' },
      { name: 'Comércio', description: 'Varejo, comércio eletrônico e logística.' },
      { name: 'Indústria', description: 'Manufatura, energia e cadeias produtivas.' },
    ],
  },
  {
    name: 'Educação, Filosofia e Religião',
    description: 'Ensino, pensamento filosófico, linguística e tradições culturais.',
    subcategories: [
      { name: 'Educação', description: 'Sistemas de ensino, universidades e pesquisa.' },
      { name: 'Pedagogia', description: 'Métodos de aprendizagem e didática.' },
      { name: 'Filosofia', description: 'Escolas filosóficas, metafísica e epistemologia.' },
      { name: 'Lógica', description: 'Raciocínio formal, argumentos e falácias.' },
      { name: 'Ética', description: 'Filosofia moral, bioética e ética digital.' },
      { name: 'Religião e Mitologia', description: 'Crenças, tradições religiosas e mitos.' },
      { name: 'Linguística e Idiomas', description: 'Línguas naturais, gramática e etimologia.' },
    ],
  },
  {
    name: 'Biografias e Personalidades',
    description: 'Perfis biográficos de figuras relevantes da história e atualidade.',
    subcategories: [
      { name: 'Cientistas e Inventores', description: 'Pesquisadores e criadores de tecnologias.' },
      { name: 'Artistas e Escritores', description: 'Pintores, músicos, cineastas e autores.' },
      { name: 'Líderes Históricos', description: 'Estadistas, pensadores e personalidades históricas.' },
      { name: 'Figuras Contemporâneas', description: 'Personalidades de destaque no cenário atual.' },
    ],
  },
  {
    name: 'Brasil e Lusofonia',
    description: 'Cultura, história, geografia e idioma dos países lusófonos.',
    subcategories: [
      { name: 'História do Brasil', description: 'Período colonial, imperial e republicano.' },
      { name: 'Geografia do Brasil', description: 'Biomas, regiões, rios e cidades.' },
      { name: 'Estados do Brasil', description: 'Unidades federativas e capitais brasileiras.' },
      { name: 'Cultura Brasileira', description: 'Manifestações culturais, culinária e folclore.' },
      { name: 'Política Brasileira', description: 'Instituições, constituição e história política.' },
      { name: 'Países Lusófonos', description: 'Portugal, Angola, Moçambique, Cabo Verde e outros.' },
      { name: 'Língua Portuguesa', description: 'Ortografia, literatura e variantes da língua.' },
    ],
  },
  {
    name: 'Ecossistema WazzimaGiygg e Wikis',
    description: 'Projetos, documentação, extensões e recursos da comunidade.',
    subcategories: [
      { name: 'NotMediaWiki', description: 'Recursos, arquitetura e atualizações do motor.' },
      { name: 'MediaWiki e Extensões', description: 'Módulos, Parser, Parsoid e extensões.' },
      { name: 'Projetos Comunitários', description: 'Iniciativas colaborativas do ecossistema.' },
      { name: 'Documentação e Tutoriais', description: 'Guias de uso, sintaxe wikitexto e ajuda.' },
      { name: 'Predefinições e Módulos', description: 'Templates reutilizáveis e infoboxes.' },
      { name: 'Editor de Imagens JSON', description: 'Ilustrações e ícones criados no formato JSON.' },
      { name: 'Políticas e Ajuda da Wiki', description: 'Normas editoriais, manuais e guias de estilo.' },
      { name: 'Listas e Anexos', description: 'Tabelas de referência, anexos e compilações.' },
      { name: 'Glossários e Terminologia', description: 'Definições rápidas de termos técnicos e conceitos.' },
    ],
  },
  {
    name: 'Mundo e Continentes',
    description: 'Geografia política, países, regiões, capitais e organizações globais.',
    subcategories: [
      { name: 'América do Sul', description: 'Países, cordilheiras, rios e cultura sul-americana.' },
      { name: 'América do Norte e Central', description: 'Estados, culturas e Caribe.' },
      { name: 'Europa', description: 'União Europeia, nações e patrimônio europeu.' },
      { name: 'Ásia', description: 'Países asiáticos, economias e tradições milenares.' },
      { name: 'África', description: 'Regiões africanas, diversidade cultural e história.' },
      { name: 'Oceania e Antártida', description: 'Ilhas do Pacífico, Austrália e regiões polares.' },
      { name: 'Países e Capitais', description: 'Estados soberanos, bandeiras e capitais mundiais.' },
      { name: 'Organizações Internacionais', description: 'ONU, UNESCO, OMS e blocos regionais.' },
    ],
  },
  {
    name: 'Transportes, Energia e Infraestrutura',
    description: 'Mobilidade, logística, matriz energética e obras civis.',
    subcategories: [
      { name: 'Aviação', description: 'Aeronaves, aeroportos, companhias aéreas e história.' },
      { name: 'Ferrovias', description: 'Trens, metrôs, linhas de alta velocidade e estações.' },
      { name: 'Transporte Rodoviário e Urbano', description: 'Rodovias, mobilidade urbana e veículos.' },
      { name: 'Navegação Marítima', description: 'Navios, portos, canais e rotas oceânicas.' },
      { name: 'Energia Renovável', description: 'Solar, eólica, hidrelétrica e biomassa.' },
      { name: 'Energia Nuclear e Fóssil', description: 'Petróleo, gás natural, carvão e fissão nuclear.' },
      { name: 'Telecomunicações', description: 'Satélites, fibra óptica, 5G e radiocomunicação.' },
      { name: 'Urbanismo e Obras Públicas', description: 'Pontes, barragens, cidades e saneamento.' },
    ],
  },
  {
    name: 'Gastronomia e Culinária',
    description: 'Pratos típicos, ingredientes, técnicas e tradições alimentares.',
    subcategories: [
      { name: 'Culinária Brasileira', description: 'Pratos regionais e receitas tradicionais do Brasil.' },
      { name: 'Culinária Internacional', description: 'Tradições gastronômicas ao redor do mundo.' },
      { name: 'Ingredientes e Especiarias', description: 'Temperos, ervas, grãos, frutas e vegetais.' },
      { name: 'Bebidas e Enologia', description: 'Café, chás, vinhos, sucos e bebidas típicas.' },
      { name: 'Confeitaria e Panificação', description: 'Pães, doces, bolos e sobremesas.' },
      { name: 'Técnicas Culinárias', description: 'Métodos de preparo, fermentação e conservação.' },
    ],
  },
  {
    name: 'Agronegócio, Meio Ambiente e Clima',
    description: 'Produção rural, preservação ecológica e crises climáticas.',
    subcategories: [
      { name: 'Agricultura', description: 'Culturas agrícolas, irrigação e agronomia.' },
      { name: 'Pecuária', description: 'Criação de animais, manejo e produção rural.' },
      { name: 'Sustentabilidade', description: 'Economia circular e desenvolvimento sustentável.' },
      { name: 'Mudanças Climáticas', description: 'Aquecimento global, emissões e acordos ambientais.' },
      { name: 'Recursos Hídricos', description: 'Bacias hidrográficas, aquíferos e gestão da água.' },
      { name: 'Energia Limpa e Reciclagem', description: 'Gestão de resíduos, compostagem e reaproveitamento.' },
      { name: 'Unidades de Conservação', description: 'Parques nacionais, reservas e biomas protegidos.' },
    ],
  },
  {
    name: 'Cotidiano, Comportamento e Cultura Digital',
    description: 'Hábitos modernos, redes digitais, moda, turismo e estilo de vida.',
    subcategories: [
      { name: 'Redes Sociais', description: 'Plataformas digitais, comunidades e tendências online.' },
      { name: 'Cultura da Internet e Memes', description: 'Fenômenos virais, folclore digital e cibercultura.' },
      { name: 'Moda e Vestuário', description: 'Estilos, indústria têxtil e história da moda.' },
      { name: 'Habitação e Decoração', description: 'Interiores, paisagismo e moradia.' },
      { name: 'Turismo e Viagens', description: 'Destinos, pontos turísticos e hospitalidade.' },
      { name: 'Bem-estar e Lazer', description: 'Hobbies, qualidade de vida e atividades recreativas.' },
    ],
  },
  {
    name: 'Matemática Aplicada, Dados e Estatística',
    description: 'Análise quantitativa, dados estruturados, criptografia e modelagem.',
    subcategories: [
      { name: 'Ciência de Dados', description: 'Analytics, visualização e pipelines de dados.' },
      { name: 'Banco de Dados e SQL', description: 'Modelos relacionais, consultas e índices.' },
      { name: 'Criptografia', description: 'Algoritmos de cifra, hashes e assinatura digital.' },
      { name: 'Modelagem e Simulação', description: 'Sistemas dinâmicos, previsões e métodos numéricos.' },
      { name: 'Pesquisa Operacional', description: 'Otimização linear, redes e tomada de decisão.' },
      { name: 'Inteligência de Negócios', description: 'Indicadores, painéis gerenciais e estratégia.' },
    ],
  },
  {
    name: 'Linguística, Comunicação e Informação',
    description: 'Ciência da informação, memória documental, semiótica e escrita.',
    subcategories: [
      { name: 'Biblioteconomia e Arquivologia', description: 'Catalogação, acervos e preservação digital.' },
      { name: 'Semiótica', description: 'Signos, símbolos e interpretação de linguagem.' },
      { name: 'Retórica e Oratória', description: 'Argumentação, discurso e persuasão.' },
      { name: 'Tradução e Interpretação', description: 'Tradução literária, técnica e localização.' },
      { name: 'Sistemas de Escrita e Tipografia', description: 'Alfabetos, fontes e história da escrita.' },
      { name: 'Enciclopedismo e Ciência Aberta', description: 'Acesso aberto, conhecimento livre e colaboração.' },
    ],
  },
  {
    name: 'História Mundial e Eventos',
    description: 'Grandes marcos, conflitos, transformações e patrimônios da humanidade.',
    subcategories: [
      { name: 'Guerras e Conflitos', description: 'Batalhas, tratados de paz e geopolítica histórica.' },
      { name: 'Revoluções e Reformas', description: 'Transformações sociais, políticas e industriais.' },
      { name: 'Impérios e Dinastias', description: 'Grandes civilizações, reinos e impérios.' },
      { name: 'Descobertas e Explorações', description: 'Navegações, expedições e ciência histórica.' },
      { name: 'Patrimônio Mundial', description: 'Monumentos, sítios históricos e bens culturais.' },
      { name: 'Cronologias e Efemérides', description: 'Linhas do tempo, séculos e datas marcantes.' },
    ],
  },
  {
    name: 'Exploração Espacial e Cosmologia',
    description: 'Agências espaciais, missões, satélites, planetas e origem do universo.',
    subcategories: [
      { name: 'Agências Espaciais', description: 'Programas espaciais nacionais e internacionais.' },
      { name: 'Missões e Sondas', description: 'Exploração lunar, marciana e espaço profundo.' },
      { name: 'Satélites e Telescópios', description: 'Observatórios orbitais e telecomunicação espacial.' },
      { name: 'Corpos Celestes', description: 'Estrelas, nebulosas, cometas e asteroides.' },
      { name: 'Exoplanetas e Astrobiologia', description: 'Busca por vida e mundos fora do Sistema Solar.' },
      { name: 'Estações Espaciais', description: 'Laboratórios orbitais e permanência humana no espaço.' },
    ],
  },
  {
    name: 'Militar, Defesa e Estratégia',
    description: 'Forças armadas, doutrinas estratégicas, equipamentos e tratados de paz.',
    subcategories: [
      { name: 'Forças Armadas', description: 'Exércitos, marinhas, aeronáuticas e organização militar.' },
      { name: 'Estratégia e Tática', description: 'Planejamento operacional, logística e história militar.' },
      { name: 'Aviação Militar', description: 'Caças, helicópteros, drones e defesa aérea.' },
      { name: 'Marinha e Navios de Guerra', description: 'Frotas navais, submarinos e porta-aviões.' },
      { name: 'Tratados de Paz e Desarmamento', description: 'Convenções internacionais e acordos diplomáticos.' },
      { name: 'Inteligência e Contraespionagem', description: 'Análise estratégica e proteção de estado.' },
    ],
  },
  {
    name: 'Arquitetura, Engenharia e Materiais',
    description: 'Ramos aplicados da engenharia, obras estruturais e ciência dos materiais.',
    subcategories: [
      { name: 'Engenharia Civil e Estruturas', description: 'Pontes, edificações, geotecnia e concreto.' },
      { name: 'Engenharia Elétrica e Sistemas', description: 'Geração, transmissão e controle elétrico.' },
      { name: 'Engenharia Mecânica e Termodinâmica', description: 'Máquinas, motores e dinâmica de fluidos.' },
      { name: 'Engenharia Química e Materiais', description: 'Processos industriais, polímeros e ligas.' },
      { name: 'Arquitetura Contemporânea', description: 'Design urbano, sustentabilidade e projetos modernos.' },
      { name: 'Materiais e Nanotecnologia', description: 'Grafeno, compósitos e manipulação em nanoescala.' },
    ],
  },
  {
    name: 'Psicologia, Desenvolvimento e Comportamento',
    description: 'Processos mentais, desenvolvimento humano, cognição e relações sociais.',
    subcategories: [
      { name: 'Psicologia Cognitiva', description: 'Atenção, percepção, raciocínio e linguagem.' },
      { name: 'Psicologia Social', description: 'Influência social, grupos e identidade.' },
      { name: 'Desenvolvimento Humano', description: 'Infância, adolescência, vida adulta e envelhecimento.' },
      { name: 'Psicanálise e Abordagens', description: 'Escolas teóricas e prática clínica.' },
      { name: 'Aprendizagem e Memória', description: 'Hábitos, neuroplasticidade e técnicas de estudo.' },
      { name: 'Comportamento Organizacional', description: 'Liderança, cultura de trabalho e motivação.' },
    ],
  },
  {
    name: 'Ciências Biológicas Aplicadas e Veterinária',
    description: 'Biotecnologia, biologia marinha, preservação e saúde animal.',
    subcategories: [
      { name: 'Medicina Veterinária', description: 'Clínica, cirurgia e bem-estar animal.' },
      { name: 'Zootecnia', description: 'Nutrição, manejo e genética animal.' },
      { name: 'Biotecnologia', description: 'Culturas celulares, biocombustíveis e bioengenharia.' },
      { name: 'Biologia Marinha', description: 'Recifes, espécies oceânicas e conservação marinha.' },
      { name: 'Conservação de Espécies', description: 'Espécies ameaçadas, reintrodução e habitats.' },
      { name: 'Bioinformática', description: 'Análise computacional de sequências biológicas.' },
    ],
  },
  {
    name: 'Finanças Pessoais, Contabilidade e Direito Empresarial',
    description: 'Educação financeira, contabilidade, mercado de capitais e legislação trabalhista.',
    subcategories: [
      { name: 'Contabilidade e Auditoria', description: 'Balanços, normas contábeis e governança.' },
      { name: 'Tributos e Fiscalidade', description: 'Sistemas tributários, impostos e orçamento público.' },
      { name: 'Direito do Trabalho', description: 'Relações trabalhistas, sindicatos e previdência.' },
      { name: 'Direito do Consumidor', description: 'Garantias, contratos e órgãos de defesa.' },
      { name: 'Propriedade Intelectual', description: 'Patentes, marcas, direitos autorais e licenças.' },
      { name: 'Mercado Financeiro e Bolsa', description: 'Ações, renda fixa, câmbio e índices.' },
    ],
  },
  {
    name: 'Folclore, Mitologias e Tradições Populares',
    description: 'Crenças tradicionais, lendas regionais, mitos clássicos e festividades.',
    subcategories: [
      { name: 'Mitologia Grega e Romana', description: 'Deuses, heróis, epopeias e panteões clássicos.' },
      { name: 'Mitologia Nórdica e Celta', description: 'Sagas escandinavas, druidas e lendas europeias.' },
      { name: 'Folclore e Lendas Brasileiras', description: 'Mitos regionais, danças, festas e tradições.' },
      { name: 'Mitologias Orientais', description: 'Tradições míticas da Ásia e Oriente Médio.' },
      { name: 'Festividades e Ritos', description: 'Celebrações culturais, carnavalescas e sazonais.' },
      { name: 'Símbolos e Tradições', description: 'Heráldica, bandeiras, provérbios e costumes.' },
    ],
  },
  {
    name: 'Indústria Criativa, Games e Narrativa',
    description: 'Produção de jogos, roteiros, efeitos visuais, áudio e cultura maker.',
    subcategories: [
      { name: 'Game Design e Motores', description: 'Mecânicas, física, Unity, Unreal e Godot.' },
      { name: 'Narrativa e Roteiro', description: 'Estrutura dramática, ficção e storytelling.' },
      { name: 'Efeitos Visuais e CGI', description: 'Animação 3D, composição e renderização.' },
      { name: 'Dublagem e Áudio', description: 'Trilhas sonoras, foley, mixagem e localização.' },
      { name: 'Editoração e Publicação', description: 'Livros, periódicos, ISBN e mercado editorial.' },
      { name: 'Artesanato e Maker', description: 'Impressão 3D, marcenaria, DIY e técnicas manuais.' },
    ],
  },
  {
    name: 'Sociedade, Demografia e Urbanismo',
    description: 'Dinâmicas populacionais, cidades, acessibilidade urbana e organizações civis.',
    subcategories: [
      { name: 'Demografia e Censos', description: 'Taxas populacionais, pirâmides etárias e estatísticas.' },
      { name: 'Migrações e Diásporas', description: 'Fluxos humanos, refugiados e integração cultural.' },
      { name: 'Cidades Globais', description: 'Metrópoles, regiões metropolitanas e economia urbana.' },
      { name: 'Acessibilidade Urbana', description: 'Mobilidade inclusiva, desenho universal e espaços públicos.' },
      { name: 'Terceiro Setor e ONGs', description: 'Fundações, voluntariado e projetos de impacto social.' },
      { name: 'Educação Financeira e Cívica', description: 'Cidadania ativa, orçamento pessoal e participação.' },
    ],
  },
  {
    name: 'Referência, Métodos e Ciência Aberta',
    description: 'Metodologia de pesquisa, normas técnicas, sistemas de medida e fontes.',
    subcategories: [
      { name: 'Metodologia Científica', description: 'Método experimental, hipóteses e reprodutibilidade.' },
      { name: 'Fontes Primárias e Secundárias', description: 'Documentos históricos, revisão e crítica de fontes.' },
      { name: 'Normas Técnicas (ABNT / ISO)', description: 'Padronização documental, citações e qualidade.' },
      { name: 'Padrões de Medição (SI)', description: 'Unidades de medida, metrologia e conversões.' },
      { name: 'Calendários e Cronologia', description: 'Sistemas de datação, fusos horários e eras.' },
      { name: 'Almanaques e Anuários', description: 'Compêndios de dados, recordes e séries históricas.' },
    ],
  },
  {
    name: 'Geologia, Mineração e Recursos Naturais',
    description: 'Estrutura terrestre, minerais, solos, combustíveis e fenômenos geológicos.',
    subcategories: [
      { name: 'Minerais e Rochas', description: 'Mineralogia, petrografia, gemas e jazidas.' },
      { name: 'Mineração e Metalurgia', description: 'Extração mineral, ligas e processos industriais.' },
      { name: 'Petróleo e Gás Natural', description: 'Reservas, refino e geopolítica energética.' },
      { name: 'Vulcanologia e Sismologia', description: 'Vulcões, terremotos, placas tectônicas e alertas.' },
      { name: 'Solos e Pedologia', description: 'Formação, conservação e fertilidade dos solos.' },
      { name: 'Cartografia e Topografia', description: 'Mapas, coordenadas, relevo e geoprocessamento.' },
    ],
  },
  {
    name: 'Engenharia de Software e Desenvolvimento',
    description: 'Práticas, arquiteturas e ferramentas modernas de desenvolvimento de sistemas.',
    subcategories: [
      { name: 'Arquitetura de Software', description: 'Padrões de projeto, microsserviços e escalabilidade.' },
      { name: 'Frontend e Interfaces Web', description: 'React, HTML, CSS, estado e experiência do usuário.' },
      { name: 'Backend e APIs', description: 'REST, GraphQL, Node.js, autenticação e serviços.' },
      { name: 'DevOps e CI/CD', description: 'Automação de builds, deploy contínuo e observabilidade.' },
      { name: 'Testes e Qualidade de Software', description: 'Testes unitários, integração, E2E e revisão de código.' },
      { name: 'Engenharia Mobile', description: 'Aplicativos Android, iOS, PWAs e desempenho móvel.' },
    ],
  },
  {
    name: 'Telecomunicações, Redes e Protocolos',
    description: 'Infraestrutura de conectividade, padrões de rede e transmissão de dados.',
    subcategories: [
      { name: 'Redes de Computadores', description: 'LAN, WAN, roteamento, DNS e balanceamento de carga.' },
      { name: 'Protocolos da Internet (TCP/IP)', description: 'HTTP/3, TLS, WebSockets e transporte de pacotes.' },
      { name: 'Telefonia e Redes Móveis', description: '4G, 5G, espectro de rádio e operadoras.' },
      { name: 'Fibra Óptica e Infraestrutura', description: 'Cabos submarinos, backbones e provedores de acesso.' },
      { name: 'Radiocomunicação', description: 'Radioamadorismo, transmissão AM/FM e antenas.' },
      { name: 'Padrões Web e W3C', description: 'Especificações abertas, acessibilidade e interoperabilidade.' },
    ],
  },
  {
    name: 'Ciência Política, Estado e Administração Pública',
    description: 'Instituições estatais, regimes políticos, eleições e diplomacia.',
    subcategories: [
      { name: 'Sistemas de Governo', description: 'República, monarquia, parlamentarismo e presidencialismo.' },
      { name: 'Poderes da República', description: 'Executivo, Legislativo, Judiciário e freios e contrapesos.' },
      { name: 'Processos Eleitorais', description: 'Votação, partidos, campanhas e representação.' },
      { name: 'Administração Pública', description: 'Serviço público, licitações, orçamento e eficiência.' },
      { name: 'Diplomacia e Tratados', description: 'Embaixadas, acordos bilaterais e direito internacional.' },
      { name: 'Teoria Política', description: 'Pensadores clássicos, constitucionalismo e democracia.' },
    ],
  },
  {
    name: 'Comércio Internacional, Logística e Cadeias',
    description: 'Fluxos globais de mercadorias, armazenagem, alfândega e comércio digital.',
    subcategories: [
      { name: 'Logística e Distribuição', description: 'Armazenagem, roteirização e entregas urbanas.' },
      { name: 'Comércio Exterior e Alfândega', description: 'Exportação, importação, tarifas e acordos comerciais.' },
      { name: 'Cadeias de Suprimento', description: 'Gestão de fornecedores, estoques e resiliência.' },
      { name: 'Portos e Terminais', description: 'Infraestrutura portuária, aeroportos de carga e hubs.' },
      { name: 'Transporte de Cargas', description: 'Frete rodoviário, ferroviário, aéreo e marítimo.' },
      { name: 'E-commerce e Marketplaces', description: 'Varejo online, meios de pagamento e logística reversa.' },
    ],
  },
  {
    name: 'Biomedicina, Imunologia e Diagnósticos',
    description: 'Fundamentos clínicos, sistemas orgânicos, exames e combate a doenças.',
    subcategories: [
      { name: 'Imunologia e Vacinas', description: 'Sistema imune, imunização e anticorpos.' },
      { name: 'Hematologia e Oncologia', description: 'Doenças do sangue, cânceres e terapias.' },
      { name: 'Radiologia e Exames de Imagem', description: 'Raio-X, tomografia, ressonância e ultrassom.' },
      { name: 'Análises Clínicas', description: 'Biomarcadores, exames laboratoriais e diagnóstico.' },
      { name: 'Fisiologia Humana', description: 'Funcionamento dos sistemas cardiovascular, renal e mais.' },
      { name: 'Patologia e Doenças', description: 'Causas, sintomas e classificação de enfermidades.' },
    ],
  },
  {
    name: 'Ciências Agrárias, Silvicultura e Pesca',
    description: 'Produção florestal, cultivos especiais, pesca e sustentabilidade rural.',
    subcategories: [
      { name: 'Silvicultura e Manejo Florestal', description: 'Florestas plantadas, conservação e reflorestamento.' },
      { name: 'Horticultura e Fruticultura', description: 'Hortas, pomares, estufas e floricultura.' },
      { name: 'Aquicultura e Pesca', description: 'Piscicultura, maricultura e pesca sustentável.' },
      { name: 'Irrigação e Drenagem', description: 'Tecnologias hídricas para produção agrícola.' },
      { name: 'Fertilizantes e Defensivos', description: 'Nutrição de plantas e controle integrado de pragas.' },
      { name: 'Agroecologia e Orgânicos', description: 'Agricultura familiar, regenerativa e certificação.' },
    ],
  },
  {
    name: 'Artes Cênicas, Música Clássica e Instrumentos',
    description: 'Teoria, repertório erudito, organologia e expressão corporal no palco.',
    subcategories: [
      { name: 'Instrumentos Musicais', description: 'Cordas, sopros, percussão, teclados e eletrônicos.' },
      { name: 'Música Clássica e Ópera', description: 'Períodos barroco, clássico, romântico e contemporâneo.' },
      { name: 'Compositores e Regentes', description: 'Biografias, sinfonias, orquestras e maestria.' },
      { name: 'Dança Clássica e Contemporânea', description: 'Balé, dança moderna e estilos populares.' },
      { name: 'Dramaturgia e Peças Teatrais', description: 'Tragédia, comédia, encenação e companhias.' },
      { name: 'Acústica e Produção Musical', description: 'Estúdios, gravação, síntese sonora e engenharia de áudio.' },
    ],
  },
  {
    name: 'Literatura Mundial e Gêneros Literários',
    description: 'Escolas, gêneros narrativos, poesia e cânones literários nacionais e mundiais.',
    subcategories: [
      { name: 'Literatura Brasileira', description: 'Romantismo, realismo, modernismo e autores atuais.' },
      { name: 'Literatura Portuguesa e Lusófona', description: 'Clássicos portugueses, africanos e contemporâneos.' },
      { name: 'Romances e Contos', description: 'Narrativa longa, ficção curta e antologias.' },
      { name: 'Poesia e Lírica', description: 'Versificação, sonetos, poemas épicos e líricos.' },
      { name: 'Ficção Científica e Fantasia', description: 'Distopias, space opera e mundos fantásticos.' },
      { name: 'Crítica e Teoria Literária', description: 'Análise textual, movimentos e prêmios literários.' },
    ],
  },
  {
    name: 'Esportes Individuais, Aquáticos e da Mente',
    description: 'Modalidades olímpicas individuais, esportes aquáticos, de raquete e estratégicos.',
    subcategories: [
      { name: 'Atletismo', description: 'Corridas, saltos, lançamentos e provas combinadas.' },
      { name: 'Natação e Esportes Aquáticos', description: 'Natação, remo, vela, surfe e mergulho.' },
      { name: 'Tênis e Esportes de Raquete', description: 'Tênis, tênis de mesa, badminton e squash.' },
      { name: 'Ginástica e Ciclismo', description: 'Ginástica artística, rítmica, estrada e mountain bike.' },
      { name: 'Esportes de Inverno', description: 'Esqui, snowboard, patinação e hóquei no gelo.' },
      { name: 'Xadrez e Esportes da Mente', description: 'Xadrez, damas, go, pôquer e bridge.' },
    ],
  },
  {
    name: 'Cinema Mundial, Gêneros e Produção Audiovisual',
    description: 'História da sétima arte, linguagem audiovisual, produção e premiações.',
    subcategories: [
      { name: 'Cinema Brasileiro', description: 'Cinema Novo, retomada, diretores e obras nacionais.' },
      { name: 'Cinema Internacional', description: 'Escolas europeias, asiáticas, latino-americanas e Hollywood.' },
      { name: 'Gêneros Cinematográficos', description: 'Drama, ficção científica, terror, comédia e suspense.' },
      { name: 'Documentários e Curtas-metragens', description: 'Não ficção, cinema independente e experimentação.' },
      { name: 'Direção, Fotografia e Montagem', description: 'Linguagem técnica, edição e direção de arte.' },
      { name: 'Festivais e Prêmios do Cinema', description: 'Oscar, Cannes, Veneza, Berlim e festivais nacionais.' },
    ],
  },
  {
    name: 'Música Popular, Gêneros e Indústria Musical',
    description: 'Movimentos musicais contemporâneos, discografias, festivais e mercado fonográfico.',
    subcategories: [
      { name: 'Música Popular Brasileira (MPB)', description: 'Tropicália, compositores e intérpretes brasileiros.' },
      { name: 'Rock, Pop e Alternativo', description: 'Bandas, subgêneros, álbuns clássicos e cenas globais.' },
      { name: 'Samba, Bossa Nova e Ritmos Regionais', description: 'Choro, forró, frevo, maracatu e sertanejo.' },
      { name: 'Hip-hop, Eletrônica e Jazz', description: 'Rap, funk, house, techno, blues e improvisação.' },
      { name: 'Álbuns, Singles e Discografias', description: 'Lançamentos históricos, paradas e certificações.' },
      { name: 'Gravadoras, Festivais e Prêmios', description: 'Grammy, selos independentes e grandes shows.' },
    ],
  },
  {
    name: 'Televisão, Streaming e Cultura de Massa',
    description: 'Teledramaturgia, plataformas digitais, jornalismo televisivo e publicidade.',
    subcategories: [
      { name: 'Televisão Brasileira e Telenovelas', description: 'Emissoras, autores, clássicos e história da TV.' },
      { name: 'Séries de Televisão e Minisséries', description: 'Dramas, sitcoms, produções globais e temporadas.' },
      { name: 'Plataformas de Streaming', description: 'Vídeo sob demanda, áudio digital e distribuição online.' },
      { name: 'Programas de Variedades e Reality', description: 'Auditórios, talk shows, competições e entretenimento.' },
      { name: 'Jornalismo Televisivo e Telejornais', description: 'Âncoras, correspondentes e coberturas históricas.' },
      { name: 'Publicidade e Propaganda', description: 'Campanhas icônicas, agências e comunicação de marca.' },
    ],
  },
  {
    name: 'Esportes Coletivos, Olímpicos e Regionais',
    description: 'Modalidades coletivas em quadra e campo, paradesporto e grandes arenas.',
    subcategories: [
      { name: 'Voleibol e Esportes de Quadra', description: 'Vôlei de quadra, vôlei de praia e ligas internacionais.' },
      { name: 'Handebol, Rugby e Hóquei', description: 'Regras, campeonatos mundiais e seleções.' },
      { name: 'Beisebol, Críquete e Futebol Americano', description: 'Grandes ligas norte-americanas e da Commonwealth.' },
      { name: 'Futsal e Futebol de Areia', description: 'História, torneios mundiais e clubes.' },
      { name: 'Paralimpíadas e Paradesporto', description: 'Atletas paralímpicos, categorias e inclusão esportiva.' },
      { name: 'Confederações, Estádios e Arenas', description: 'Organizações gestoras, templos esportivos e sedes.' },
    ],
  },
  {
    name: 'Ciências Cognitivas, Linguagem e Mente',
    description: 'Integração entre mente, linguagem, tomada de decisão e percepção humana.',
    subcategories: [
      { name: 'Filosofia da Mente e Consciência', description: 'Qualia, problema mente-corpo e cognição artificial.' },
      { name: 'Aquisição de Linguagem', description: 'Desenvolvimento linguístico infantil e bilinguismo.' },
      { name: 'Psicolinguística e Neurolinguística', description: 'Processamento cerebral da fala, leitura e escrita.' },
      { name: 'Heurísticas, Vieses e Decisão', description: 'Economia comportamental e erros cognitivos.' },
      { name: 'Inteligência e Testes Psicométricos', description: 'Avaliação cognitiva, validade e estatística aplicada.' },
      { name: 'Ciência da Atenção e Percepção', description: 'Sistemas sensoriais, ilusões e foco executivo.' },
    ],
  },
  {
    name: 'Astronomia Observacional e Sistema Solar',
    description: 'Instrumentos de observação, catálogos celestes, fenômenos e planetas vizinhos.',
    subcategories: [
      { name: 'Telescópios e Observatórios', description: 'Óptica adaptativa, radiotelescópios e observatórios terrestres.' },
      { name: 'Constelações e Catálogos Estelares', description: 'Messier, NGC, hemisférios e astronomia posicional.' },
      { name: 'Eclipses, Trânsitos e Fenômenos', description: 'Alinhamentos, chuvas de meteoros e auroras.' },
      { name: 'Cosmologia e Big Bang', description: 'Expansão cósmica, matéria escura e radiação de fundo.' },
      { name: 'Sistema Solar e Planetas Anões', description: 'Sol, luas, anéis, cinturão de Kuiper e Plutão.' },
      { name: 'Mecânica Celeste e Órbitas', description: 'Leis de Kepler, gravitação e ressonâncias orbitais.' },
    ],
  },
  {
    name: 'Antropologia Cultural, Etnologia e Povos',
    description: 'Diversidade étnica, saberes tradicionais, línguas em risco e patrimônio imaterial.',
    subcategories: [
      { name: 'Povos Indígenas do Brasil', description: 'Etnias, territórios, línguas e cosmovisões originárias.' },
      { name: 'Culturas Afro-Brasileiras e Diáspora', description: 'Heranças africanas, religiosidade e resistência cultural.' },
      { name: 'Povos e Etnias do Mundo', description: 'Tradições, modos de vida e diversidade humana global.' },
      { name: 'Línguas Ameaçadas e Diversidade', description: 'Documentação, preservação e revitalização linguística.' },
      { name: 'Rituais, Parentesco e Sociedades', description: 'Organização social, cerimônias e etnografia.' },
      { name: 'Patrimônio Cultural Imaterial', description: 'Saberes, ofícios, músicas e celebrações protegidas.' },
    ],
  },
  {
    name: 'Design, Moda, Tipografia e Interiores',
    description: 'Estética funcional, design industrial, identidade visual e cultura material.',
    subcategories: [
      { name: 'Design de Produto e Industrial', description: 'Ergonomia, prototipagem e objetos cotidianos.' },
      { name: 'Design de Interfaces e Experiência (UX)', description: 'Pesquisa com usuários, sistemas de design e usabilidade.' },
      { name: 'Tipografia e Caligrafia', description: 'Desenho de letras, famílias tipográficas e legibilidade.' },
      { name: 'Estilistas e Marcas Históricas', description: 'Alta-costura, moda contemporânea e desfiles.' },
      { name: 'Têxteis, Tecidos e Sustentabilidade', description: 'Fibras naturais, tingimento e moda circular.' },
      { name: 'Mobiliário e Design de Interiores', description: 'Estilos decorativos, iluminação e espaço habitável.' },
    ],
  },
  {
    name: 'Organizações, Instituições, Empresas e Prêmios',
    description: 'Entidades públicas e privadas, universidades, prêmios e centros culturais.',
    subcategories: [
      { name: 'Empresas e Corporações Globais', description: 'Conglomerados, história corporativa e setores.' },
      { name: 'Universidades e Centros de Pesquisa', description: 'Instituições de ensino superior e laboratórios.' },
      { name: 'Prêmios Científicos e Nobel', description: 'Nobel, Fields, Turing e reconhecimentos acadêmicos.' },
      { name: 'Museus, Bibliotecas e Arquivos', description: 'Grandes acervos culturais, científicos e históricos.' },
      { name: 'Bancos Centrais e Instituições Financeiras', description: 'Autoridades monetárias, FMI e bancos multilaterais.' },
      { name: 'Agências Reguladoras e Conselhos', description: 'Órgãos de fiscalização, normas e interesse público.' },
    ],
  },
  {
    name: 'História da Ciência, Descobertas e Invenções',
    description: 'Evolução do conhecimento científico, invenções decisivas e grandes marcos.',
    subcategories: [
      { name: 'Grandes Invenções da Humanidade', description: 'Imprensa, eletricidade, aviação, internet e mais.' },
      { name: 'Revolução Científica e Iluminismo', description: 'Método experimental, observatórios e academias.' },
      { name: 'História da Medicina e Vacinas', description: 'Descobertas clínicas, antibióticos e erradicação.' },
      { name: 'História da Computação e Internet', description: 'Mainframes, microcomputadores, web e código aberto.' },
      { name: 'Descobertas Arqueológicas Marcantes', description: 'Escavações, cidades perdidas e manuscritos.' },
      { name: 'Museus e Marcos Científicos', description: 'Acervos históricos de ciência e tecnologia.' },
    ],
  },
  {
    name: 'Física Aplicada, Óptica e Acústica',
    description: 'Fenômenos ondulatórios, luz, som, fluidos e física de altas energias.',
    subcategories: [
      { name: 'Óptica, Lasers e Fotônica', description: 'Lentes, fibras ópticas, interferência e espectro.' },
      { name: 'Acústica e Ondas Sonoras', description: 'Ressonância, ultrassom, propagação e isolamento.' },
      { name: 'Termodinâmica e Transferência de Calor', description: 'Entropia, ciclos térmicos e refrigeração.' },
      { name: 'Eletromagnetismo e Plasmas', description: 'Campos elétricos, magnéticos e estado de plasma.' },
      { name: 'Mecânica dos Fluidos e Aerodinâmica', description: 'Turbulência, sustentação, hidráulica e túneis de vento.' },
      { name: 'Física Nuclear e de Partículas', description: 'Aceleradores, bóson, fusão e radioatividade.' },
    ],
  },
  {
    name: 'Química Aplicada, Materiais e Laboratório',
    description: 'Ramos experimentais e industriais da química, polímeros e análise de substâncias.',
    subcategories: [
      { name: 'Química Inorgânica e Elementos', description: 'Tabela periódica, metais, sais e complexos.' },
      { name: 'Físico-Química e Eletroquímica', description: 'Cinética, equilíbrio, pilhas e baterias.' },
      { name: 'Química Analítica e Espectroscopia', description: 'Cromatografia, titulometria e análise instrumental.' },
      { name: 'Polímeros, Plásticos e Borrachas', description: 'Macromoléculas, elastômeros e reciclagem química.' },
      { name: 'Catálise e Processos Industriais', description: 'Reatores, síntese em larga escala e química verde.' },
      { name: 'Segurança Química e Laboratorial', description: 'Boas práticas, descarte e normas de biossegurança.' },
    ],
  },
  {
    name: 'Geografia Física, Biomas e Fenômenos Naturais',
    description: 'Paisagens naturais, relevo, ecossistemas brasileiros e eventos extremos.',
    subcategories: [
      { name: 'Florestas Tropicais e Amazônia', description: 'Biodiversidade, rios voadores e conservação florestal.' },
      { name: 'Cerrado, Caatinga, Pampa e Pantanal', description: 'Biomas brasileiros, fauna endêmica e flora.' },
      { name: 'Montanhas, Cordilheiras e Planaltos', description: 'Andes, Himalaia, Alpes e formações geológicas.' },
      { name: 'Rios, Lagos e Bacias Hidrográficas', description: 'Amazonas, Nilo, São Francisco e reservas hídricas.' },
      { name: 'Desertos, Savanas e Tundras', description: 'Saara, ecossistemas áridos e regiões polares.' },
      { name: 'Desastres Naturais e Resiliência', description: 'Furacões, enchentes, secas e defesa civil.' },
    ],
  },
  {
    name: 'História das Américas e Civilizações Pré-Colombianas',
    description: 'Povos originários, colonização, independências e trajetórias americanas.',
    subcategories: [
      { name: 'Civilizações Asteca, Maia e Inca', description: 'Arquitetura, astronomia e impérios mesoamericanos e andinos.' },
      { name: 'América Colonial e Independências', description: 'Vice-reinos, revoluções e formação dos estados.' },
      { name: 'História da América do Sul', description: 'Nações sul-americanas, acordos e cultura.' },
      { name: 'História da América do Norte', description: 'Estados Unidos, Canadá e México através dos séculos.' },
      { name: 'Caribe e América Central', description: 'História insular, comércio e diversidade cultural.' },
      { name: 'Movimentos Culturais Latino-Americanos', description: 'Literatura, muralismo, música e pensamento social.' },
    ],
  },
  {
    name: 'História da Europa, Ásia, África e Oriente Médio',
    description: 'Grandes civilizações, rotas comerciais e conflitos globais fora das Américas.',
    subcategories: [
      { name: 'Antiguidade Egípcia e Mesopotâmica', description: 'Faraós, escrita cuneiforme e impérios do Crescente Fértil.' },
      { name: 'Grécia e Roma Antigas', description: 'Democracia ateniense, república, império e direito romano.' },
      { name: 'História da Ásia Oriental e Índia', description: 'Dinastias chinesas, Japão histórico e civilização do Indo.' },
      { name: 'História da África e Reinos Antigos', description: 'Mali, Cuxe, Grande Zimbábue e descolonização.' },
      { name: 'Oriente Médio e Rotas Comerciais', description: 'Rota da Seda, Califados e patrimônio histórico.' },
      { name: 'Era Moderna e Guerras Mundiais', description: 'Renascimento, revoluções industriais e século XX.' },
    ],
  },
  {
    name: 'Música Brasileira, Regional e Folclórica',
    description: 'Tradições sonoras regionais, instrumentos típicos e movimentos musicais do Brasil.',
    subcategories: [
      { name: 'Choro, Maxixe e Música Instrumental', description: 'Pioneiros, virtuoses, rodas e violão brasileiro.' },
      { name: 'Forró, Baião, Xote e Repente', description: 'Cultura nordestina, sanfona, zabumba e literatura cantada.' },
      { name: 'Axé, Frevo, Maracatu e Carnaval', description: 'Ritmos festivos de Salvador, Recife, Olinda e Rio.' },
      { name: 'Música Sertaneja e Caipira', description: 'Viola caipira, duplas clássicas e tendências modernas.' },
      { name: 'Funk, Rap e Periferia Brasileira', description: 'Hip-hop nacional, batalhas de rima e bailes.' },
      { name: 'Música Gaúcha, Pantaneira e Amazônica', description: 'Chamamé, vanerão, carimbó e guitarrada.' },
    ],
  },
  {
    name: 'Saúde Preventiva, Bem-Estar e Educação Física',
    description: 'Prevenção, reabilitação física, qualidade do sono e cuidados por faixa etária.',
    subcategories: [
      { name: 'Atividade Física e Treinamento', description: 'Musculação, aeróbico, flexibilidade e fisiologia do exercício.' },
      { name: 'Fisioterapia e Reabilitação', description: 'Recuperação motora, postura e biomecânica.' },
      { name: 'Sono, Ergonomia e Qualidade de Vida', description: 'Higiene do sono, prevenção de LER e saúde laboral.' },
      { name: 'Saúde Materna, Infantil e Pediatria', description: 'Pré-natal, vacinação infantil e desenvolvimento.' },
      { name: 'Geriatria e Envelhecimento Saudável', description: 'Longevidade, autonomia e prevenção de doenças crônicas.' },
      { name: 'Primeiros Socorros e Emergências', description: 'Atendimento inicial, RCP e prevenção de acidentes.' },
    ],
  },
  {
    name: 'Trabalho, Profissões, Carreiras e Recursos Humanos',
    description: 'Mundo do trabalho, formação profissional, gestão de talentos e carreiras.',
    subcategories: [
      { name: 'Profissões e Ofícios Tradicionais', description: 'História, regulamentação e formação de carreiras.' },
      { name: 'Carreiras em Tecnologia e Dados', description: 'Desenvolvimento, produto, segurança e ciência de dados.' },
      { name: 'Gestão de Pessoas e Liderança', description: 'Recrutamento, avaliação, cultura e equipes.' },
      { name: 'Educação Profissional e Técnica', description: 'Cursos técnicos, aprendizagem e certificação.' },
      { name: 'Futuro do Trabalho e Trabalho Remoto', description: 'Automação, trabalho híbrido e produtividade.' },
      { name: 'Segurança e Saúde no Trabalho', description: 'Normas regulamentadoras, CIPA e prevenção de riscos.' },
    ],
  },
  {
    name: 'Cidades, Patrimônio Arquitetônico e Pontos Turísticos',
    description: 'Marcos urbanos, cidades históricas, fortificações e patrimônios culturais.',
    subcategories: [
      { name: 'Monumentos e Maravilhas do Mundo', description: 'Ícones históricos e atrações arquitetônicas globais.' },
      { name: 'Cidades Históricas do Brasil', description: 'Ouro Preto, Olinda, Paraty, Salvador e São Luís.' },
      { name: 'Centros Culturais e Teatros', description: 'Óperas, casas de espetáculo e complexos culturais.' },
      { name: 'Parques Urbanos e Praças Icônicas', description: 'Áreas verdes, paisagismo e convivência cidadã.' },
      { name: 'Castelos, Fortalezas e Palácios', description: 'Arquitetura defensiva, residências reais e cidadelas.' },
      { name: 'Patrimônio Ferroviário e Industrial', description: 'Estações históricas, usinas e memória fabril.' },
    ],
  },
  {
    name: 'Biologia Molecular, Celular e Evolução',
    description: 'Estruturas celulares, ácidos nucleicos, mecanismos evolutivos e filogenia.',
    subcategories: [
      { name: 'Biologia Celular e Organelas', description: 'Membranas, mitocôndrias, divisão celular e metabolismo.' },
      { name: 'DNA, RNA e Expressão Gênica', description: 'Replicação, transcrição, tradução e regulação genética.' },
      { name: 'Teoria da Evolução e Seleção Natural', description: 'Darwinismo, síntese moderna e adaptação.' },
      { name: 'Especiação e Filogenia', description: 'Árvores evolutivas, sistemática e taxonomia.' },
      { name: 'Epigenética e Biologia do Desenvolvimento', description: 'Embriologia, diferenciação celular e herança.' },
      { name: 'Virologia e Imunidade Celular', description: 'Estrutura viral, replicação e resposta imune.' },
    ],
  },
  {
    name: 'Ecologia, Biodiversidade e Conservação Marinha',
    description: 'Preservação de espécies, habitats costeiros, impacto ambiental e ecoturismo.',
    subcategories: [
      { name: 'Fauna e Flora Brasileiras', description: 'Espécies nativas da mata, cerrado, caatinga e pampa.' },
      { name: 'Recifes de Coral e Manguezais', description: 'Ecossistemas costeiros, berçários marinhos e proteção.' },
      { name: 'Espécies Endêmicas e Ameaçadas', description: 'Listas vermelhas, santuários e reprodução assistida.' },
      { name: 'Corredores Ecológicos e Reflorestamento', description: 'Restauração florestal e conectividade de habitats.' },
      { name: 'Poluição, Microplásticos e Remediação', description: 'Impactos antrópicos e tecnologias de recuperação.' },
      { name: 'Educação Ambiental e Ecoturismo', description: 'Turismo sustentável, trilhas e preservação local.' },
    ],
  },
  {
    name: 'Neurociências, Comportamento Animal e Etologia',
    description: 'Funcionamento neural, sono, aprendizado e comportamento em espécies animais.',
    subcategories: [
      { name: 'Neuroanatomia e Sinapses', description: 'Córtex, neurônios, neurotransmissores e redes.' },
      { name: 'Distúrbios Neurológicos e Sono', description: 'Epilepsia, Parkinson, Alzheimer e ciclo circadiano.' },
      { name: 'Plasticidade Cerebral e Memória', description: 'Consolidação de memórias e recuperação funcional.' },
      { name: 'Comportamento Animal e Etologia', description: 'Instintos, hierarquias e estratégias de sobrevivência.' },
      { name: 'Comunicação e Inteligência Animal', description: 'Vocalizações, uso de ferramentas e cognição.' },
      { name: 'Ecologia Comportamental e Migração', description: 'Rotas migratórias, reprodução e adaptação social.' },
    ],
  },
  {
    name: 'Direito Internacional, Penal, Civil e Constitucional',
    description: 'Grandes ramos jurídicos, cortes superiores, garantias e legislação comparada.',
    subcategories: [
      { name: 'Direito Constitucional e Tribunais', description: 'Constituições, controle de constitucionalidade e súmulas.' },
      { name: 'Direito Civil, Contratos e Família', description: 'Obrigações, propriedade, sucessões e responsabilidade.' },
      { name: 'Direito Penal e Criminologia', description: 'Tipos penais, processo criminal e política penitenciária.' },
      { name: 'Direito Administrativo e Tributário', description: 'Licitações, atos administrativos e jurisprudência fiscal.' },
      { name: 'Direito Ambiental e Agrário', description: 'Código florestal, licenciamento e proteção climática.' },
      { name: 'Tribunais e Cortes Internacionais', description: 'CIJ, TPI, cortes regionais de direitos humanos.' },
    ],
  },
  {
    name: 'Religiões do Mundo, Tradições e Teologia',
    description: 'História das religiões, textos sagrados, tradições espirituais e secularismo.',
    subcategories: [
      { name: 'Cristianismo e História da Igreja', description: 'Catolicismo, protestantismo, ortodoxia e concílios.' },
      { name: 'Islamismo e Civilização Islâmica', description: 'Pilares, arte, filosofia e história islâmica.' },
      { name: 'Judaísmo e Cultura Judaica', description: 'Tradições, festas, história e filosofia judaica.' },
      { name: 'Budismo, Hinduísmo e Tradições Orientais', description: 'Xintoísmo, taoismo, confucionismo e siquismo.' },
      { name: 'Religiões de Matriz Africana e Indígena', description: 'Candomblé, umbanda e espiritualidades originárias.' },
      { name: 'Teologia, Filosofia da Religião e Secularismo', description: 'Diálogo inter-religioso, ateísmo e laicidade.' },
    ],
  },
  {
    name: 'Arqueologia, Pré-História e Patrimônio Antigo',
    description: 'Origens humanas, sítios arqueológicos, manuscritos e técnicas de restauro.',
    subcategories: [
      { name: 'Pré-História e Evolução Humana', description: 'Paleolítico, Neolítico, hominídeos e povoamento.' },
      { name: 'Arte Rupestre e Megálitos', description: 'Pinturas em cavernas, menires e círculos de pedra.' },
      { name: 'Sítios Arqueológicos do Brasil', description: 'Serra da Capivara, sambaquis e terras indígenas.' },
      { name: 'Epigrafia, Papiros e Manuscritos', description: 'Decifração de escritas antigas e códices.' },
      { name: 'Arqueologia Subaquática e Forense', description: 'Naufrágios históricos e métodos científicos.' },
      { name: 'Preservação e Restauro de Patrimônio', description: 'Conservação de monumentos e bens arqueológicos.' },
    ],
  },
  {
    name: 'Energia, Combustíveis e Transição Energética',
    description: 'Fontes de geração, armazenamento, redes inteligentes e descarbonização.',
    subcategories: [
      { name: 'Energia Solar e Fotovoltaica', description: 'Painéis, usinas solares e geração distribuída.' },
      { name: 'Energia Eólica e Marítima', description: 'Turbinas onshore, offshore, marés e ondas.' },
      { name: 'Hidrelétricas e Barragens', description: 'Bacias geradoras, reservatórios e operação elétrica.' },
      { name: 'Hidrogênio Verde e Biocombustíveis', description: 'Etanol, biodiesel, biogás e células a combustível.' },
      { name: 'Redes Elétricas Inteligentes (Smart Grids)', description: 'Automação, transmissão e estabilidade de rede.' },
      { name: 'Eficiência Energética e Armazenamento', description: 'Baterias estacionárias, bombeamento e redução de perdas.' },
    ],
  },
  {
    name: 'Matemática Discreta, Lógica e Computabilidade',
    description: 'Estruturas finitas, grafos, teoria dos números e fundamentos formais da computação.',
    subcategories: [
      { name: 'Teoria dos Grafos e Combinatória', description: 'Redes, coloração, caminhos mínimos e contagem.' },
      { name: 'Teoria dos Números e Primos', description: 'Aritmética modular, conjecturas e fatoração.' },
      { name: 'Lógica Matemática e Conjuntos', description: 'Proposições, predicados, incompletude e cardinalidade.' },
      { name: 'Topologia e Geometria Diferencial', description: 'Variedades, espaços métricos e curvatura.' },
      { name: 'Teoria da Computabilidade e Complexidade', description: 'Máquinas de Turing, classes P e NP.' },
      { name: 'Teoria dos Jogos e Decisão', description: 'Equilíbrio de Nash, cooperação e leilões.' },
    ],
  },
  {
    name: 'Jornalismo, Liberdade de Imprensa e Checagem',
    description: 'Prática jornalística, história da imprensa, checagem de fatos e ética informacional.',
    subcategories: [
      { name: 'Jornalismo Investigativo e Reportagem', description: 'Grandes investigações, fontes e interesse público.' },
      { name: 'Agências de Notícias e Jornais Históricos', description: 'Veículos impressos, digitais e memória editorial.' },
      { name: 'Liberdade de Imprensa e Regulação', description: 'Garantias constitucionais e índices globais.' },
      { name: 'Checagem de Fatos e Combate à Desinformação', description: 'Verificação documental e alfabetização midiática.' },
      { name: 'Fotojornalismo e Documentário Social', description: 'Imagens históricas, ética e cobertura de campo.' },
      { name: 'Mídia Independente e Jornalismo de Dados', description: 'Bases abertas, infografia e reportagem colaborativa.' },
    ],
  },
  {
    name: 'Educação Básica, Superior e Tecnologias Educacionais',
    description: 'Etapas escolares, ensino superior, inovação pedagógica e educação inclusiva.',
    subcategories: [
      { name: 'Ensino Fundamental e Médio', description: 'Currículos, avaliações nacionais e formação básica.' },
      { name: 'Educação Infantil e Alfabetização', description: 'Letramento, desenvolvimento lúdico e creches.' },
      { name: 'Ensino Superior e Pós-Graduação', description: 'Graduação, mestrado, doutorado e pesquisa.' },
      { name: 'Educação a Distância e Cursos Abertos', description: 'MOOCs, recursos educacionais abertos e híbrido.' },
      { name: 'Tecnologias Educacionais e Gamificação', description: 'Plataformas adaptativas, simuladores e laboratórios.' },
      { name: 'Educação Inclusiva e Especial', description: 'Atendimento especializado, Libras, Braille e acessibilidade.' },
    ],
  },
  {
    name: 'Automobilismo, Motociclismo e Cultura Automotiva',
    description: 'Indústria automotiva, veículos elétricos, competições em duas e quatro rodas e segurança.',
    subcategories: [
      { name: 'História do Automóvel e Montadoras', description: 'Evolução industrial, marcas icônicas e modelos históricos.' },
      { name: 'Carros Elétricos e Híbridos', description: 'Mobilidade elétrica, baterias e infraestrutura de recarga.' },
      { name: 'Motocicletas e Motovelocidade', description: 'MotoGP, estilos de motos e engenharia em duas rodas.' },
      { name: 'Engenharia Automotiva e Segurança', description: 'Sistemas ADAS, aerodinâmica, chassis e testes de colisão.' },
      { name: 'Ralis, Endurance e Categorias de Turismo', description: 'Le Mans, WRC, Stock Car e corridas de longa duração.' },
      { name: 'Cultura Automotiva e Clássicos', description: 'Restauração, design de carrocerias e museus do automóvel.' },
    ],
  },
  {
    name: 'Aeronáutica, Navios e Engenharia Aeroespacial',
    description: 'Projeto de aeronaves, embarcações, foguetes lançadores e sistemas de navegação.',
    subcategories: [
      { name: 'Aerodinâmica e Propulsão', description: 'Turbinas a jato, hélices, sustentação e velocidade supersônica.' },
      { name: 'Aeronaves Comerciais e Históricas', description: 'Aviões de passageiros, cargueiros e pioneiros da aviação.' },
      { name: 'Helicópteros e Drones (UAVs)', description: 'Rotores, voo vertical e aeronaves não tripuladas.' },
      { name: 'Engenharia Naval e Submarinos', description: 'Hidrodinâmica, estaleiros e embarcações civis.' },
      { name: 'Foguetes e Veículos Lançadores', description: 'Combustíveis espaciais, propulsão reutilizável e órbitas.' },
      { name: 'Controle de Tráfego Aéreo e Navegação', description: 'Radar, GPS, cartas aeronáuticas e segurança de voo.' },
    ],
  },
  {
    name: 'Economia Brasileira, História Econômica e Mercado',
    description: 'Ciclos econômicos, moedas, setores estratégicos e desenvolvimento regional do Brasil.',
    subcategories: [
      { name: 'História Econômica do Brasil', description: 'Ciclos do açúcar, ouro, café, industrialização e serviços.' },
      { name: 'Planos Econômicos e Moedas Brasileiras', description: 'Cruzeiro, Cruzado, Plano Real e estabilidade monetária.' },
      { name: 'Setores Produtivos e Exportações', description: 'Agronegócio, indústria, mineração e serviços.' },
      { name: 'Política Monetária e Inflação', description: 'Taxa básica de juros, câmbio e metas de inflação.' },
      { name: 'Desenvolvimento Regional e Infraestrutura', description: 'Sudeste, Nordeste, Norte, Sul e Centro-Oeste.' },
      { name: 'Cooperativismo e Economia Solidária', description: 'Cooperativas agrícolas, de crédito e comércio justo.' },
    ],
  },
  {
    name: 'Ciências Atuariais, Seguros e Gestão de Riscos',
    description: 'Cálculo de risco, previdência, auditoria, compliance e proteção financeira.',
    subcategories: [
      { name: 'Seguros e Previdência', description: 'Seguros de vida, saúde, automóvel e previdência complementar.' },
      { name: 'Gestão de Riscos Corporativos', description: 'Mapeamento, mitigação e continuidade de negócios.' },
      { name: 'Matemática Financeira e Juros', description: 'Amortização, valor presente, taxas e fluxos de caixa.' },
      { name: 'Riscos Climáticos e Catástrofes', description: 'Modelagem de eventos extremos e resseguros.' },
      { name: 'Auditoria Interna e Compliance', description: 'Controles internos, prevenção a fraudes e ética corporativa.' },
      { name: 'Indicadores Econômicos e Ratings', description: 'PIB, IDH, risco-país e agências de classificação.' },
    ],
  },
  {
    name: 'Urbanismo, Planejamento Urbano e Cidades Inteligentes',
    description: 'Desenvolvimento das cidades, saneamento, habitação, ciclovias e sustentabilidade urbana.',
    subcategories: [
      { name: 'Planos Diretores e Zoneamento', description: 'Uso do solo, densidade urbana e áreas de preservação.' },
      { name: 'Habitação Popular e Reforma Urbana', description: 'Políticas habitacionais e regularização fundiária.' },
      { name: 'Saneamento Básico e Gestão de Resíduos', description: 'Tratamento de água, esgoto e coleta seletiva.' },
      { name: 'Cidades Inteligentes e IoT Urbana', description: 'Sensores urbanos, semáforos adaptativos e dados abertos.' },
      { name: 'Mobilidade Ativa e Ciclovias', description: 'Transporte coletivo integrado, calçadas e micromobilidade.' },
      { name: 'Arborização e Conforto Térmico Urbano', description: 'Combate às ilhas de calor e infraestrutura verde.' },
    ],
  },
  {
    name: 'Gêneros Especiais de Ficção, Sci-Fi e Cultura Nerd',
    description: 'Universos ficcionais, ficção científica, fantasia, terror e comunidades criativas.',
    subcategories: [
      { name: 'Ficção Científica e Cyberpunk', description: 'Futurismo, robôs, viagens espaciais e distopias.' },
      { name: 'Alta Fantasia e Construção de Mundos', description: 'Sistemas mágicos, mapas fictícios e worldbuilding.' },
      { name: 'Horror, Suspense e Mistério', description: 'Narrativa policial, terror psicológico e gótico.' },
      { name: 'Universos Compartilhados e Franquias', description: 'Adaptações transmídia entre livros, filmes e jogos.' },
      { name: 'RPGs Clássicos e Narrativos', description: 'Sistemas, campanhas, dados e interpretação.' },
      { name: 'Convenções, Fandoms e Cosplay', description: 'Eventos de cultura pop, comunidades e criações de fãs.' },
    ],
  },
  {
    name: 'Artes Aplicadas, Fotografia Avançada e Conservação',
    description: 'Ofícios visuais, técnicas fotográficas especializadas, gravura e restauro artístico.',
    subcategories: [
      { name: 'História da Fotografia e Câmeras', description: 'Daguerreótipo, filme analógico e sensores digitais.' },
      { name: 'Fotografia de Natureza e Astrofotografia', description: 'Macro, vida selvagem, paisagens e céu profundo.' },
      { name: 'Cerâmica, Vitrais e Ourivesaria', description: 'Artes decorativas, vidro artístico e metais nobres.' },
      { name: 'Gravura, Xilogravura e Serigrafia', description: 'Técnicas de impressão artística e literatura de cordel.' },
      { name: 'Conservação e Restauração de Obras', description: 'Limpeza, pigmentos e preservação em museus.' },
      { name: 'Crítica de Arte e Curadoria', description: 'Bienais, movimentos estéticos e gestão de exposições.' },
    ],
  },
  {
    name: 'Ciência de Materiais, Semicondutores e Quântica',
    description: 'Fronteiras da eletrônica, chips, biomateriais, sensores e computação quântica.',
    subcategories: [
      { name: 'Semicondutores e Microchips', description: 'Litografia, silício, transistores e cadeias de chips.' },
      { name: 'Supercondutores e Criogenia', description: 'Resistência nula, levitação magnética e baixas temperaturas.' },
      { name: 'Fibras, Compósitos e Biomateriais', description: 'Fibra de carbono, próteses e materiais biodegradáveis.' },
      { name: 'Sensores, MEMS e Dispositivos Vestíveis', description: 'Acelerômetros, biossensores e eletrônica flexível.' },
      { name: 'Computação Quântica e Qubits', description: 'Entrelaçamento, portas quânticas e correção de erros.' },
      { name: 'Fotovoltaicos e Materiais de Bateria', description: 'Íon-lítio, estado sólido e perovskitas solares.' },
    ],
  },
  {
    name: 'Serviços Públicos, Defesa Civil e Segurança Comunitária',
    description: 'Estruturas essenciais de atendimento à população, resgate, saúde de urgência e cidadania.',
    subcategories: [
      { name: 'Corpo de Bombeiros e Resgate', description: 'Combate a incêndios, salvamento e prevenção.' },
      { name: 'Defesa Civil e Prevenção de Desastres', description: 'Monitoramento de riscos, abrigos e resposta rápida.' },
      { name: 'Sistemas de Saúde e SAMU', description: 'Atendimento pré-hospitalar, redes públicas e urgência.' },
      { name: 'Justiça Comunitária e Defensoria', description: 'Acesso à justiça, assistência jurídica e conciliação.' },
      { name: 'Correios e Infraestrutura Postal', description: 'Serviços postais, logística nacional e filatelia.' },
      { name: 'Voluntariado e Ajuda Humanitária', description: 'Cruz Vermelha, ações solidárias e assistência emergencial.' },
    ],
  },
  {
    name: 'Ciência da Informação, Web Semântica e Dados Abertos',
    description: 'Organização digital do conhecimento, ontologias abertas, crowdsourcing e preservação.',
    subcategories: [
      { name: 'Web Semântica e Linked Data', description: 'RDF, OWL, SPARQL e grafos de conhecimento.' },
      { name: 'Taxonomias, Tesauros e Metadados', description: 'Vocabulários controlados, Dublin Core e catalogação.' },
      { name: 'Inteligência Coletiva e Crowdsourcing', description: 'Colaboração aberta em larga escala e curadoria social.' },
      { name: 'Arquitetura da Informação', description: 'Navegação, rotulagem e encontro eficiente de conteúdos.' },
      { name: 'Preservação Digital e Repositórios', description: 'Longa duração de formatos, arquivos digitais e DOI.' },
      { name: 'Ciência Cidadã e Dados Abertos', description: 'Participação pública em coletas científicas e transparência.' },
    ],
  },
  {
    name: 'Turismo, Hotelaria e Patrimônio Mundial',
    description: 'Destinos globais e brasileiros, hospitalidade, turismo sustentável e sítios UNESCO.',
    subcategories: [
      { name: 'Destinos Turísticos do Brasil', description: 'Litoral, serras, capitais e rotas culturais brasileiras.' },
      { name: 'Destinos Turísticos Internacionais', description: 'Cidades icônicas, roteiros e atrações mundiais.' },
      { name: 'Hotelaria, Resorts e Hospitalidade', description: 'Gestão hoteleira, hospedagem alternativa e serviços.' },
      { name: 'Turismo Cultural e Histórico', description: 'Roteiros museológicos, arquitetônicos e memoriais.' },
      { name: 'Turismo Ecológico e de Aventura', description: 'Trilhas, mergulho, montanhismo e conservação.' },
      { name: 'Patrimônios da Humanidade (UNESCO)', description: 'Bens culturais, naturais e mistos reconhecidos globalmente.' },
    ],
  },
  {
    name: 'Habitação, Construção Civil e Infraestrutura Predial',
    description: 'Técnicas construtivas, sistemas prediais, grandes obras e arquitetura sustentável.',
    subcategories: [
      { name: 'Materiais de Construção', description: 'Cimento, aço, madeira engenheirada, vidro e cerâmica.' },
      { name: 'Sistemas Elétricos e Hidráulicos', description: 'Instalações prediais, climatização e automação.' },
      { name: 'Construção Sustentável e Bioclimática', description: 'Certificações verdes, telhados verdes e baixo carbono.' },
      { name: 'Obras Monumentais e Arranha-céus', description: 'Engenharia vertical, estádios e grandes estruturas.' },
      { name: 'Túneis, Viadutos e Estradas', description: 'Escavação, pavimentação e infraestrutura viária.' },
      { name: 'Restauração e Reforma Estrutural', description: 'Reforço sísmico, reabilitação e manutenção predial.' },
    ],
  },
  {
    name: 'Economia Digital, Fintechs e Criptoeconomia',
    description: 'Meios de pagamento modernos, bancos digitais, blockchain e regulação financeira.',
    subcategories: [
      { name: 'Pagamentos Digitais e Pix', description: 'Transferências instantâneas, QR codes e open finance.' },
      { name: 'Fintechs e Bancos Digitais', description: 'Inovação bancária, crédito digital e inclusão financeira.' },
      { name: 'Blockchain e Contratos Inteligentes', description: 'Livros-razão distribuídos, consenso e tokenização.' },
      { name: 'Criptomoedas e Ativos Digitais', description: 'Bitcoin, stablecoins, moedas digitais de bancos centrais.' },
      { name: 'Economia de Plataformas e Gig Economy', description: 'Aplicativos de serviço, algoritmos e relações laborais.' },
      { name: 'Regulação Financeira Digital', description: 'Normas antilavagem, sandbox regulatório e supervisão.' },
    ],
  },
  {
    name: 'Ciências Oceânicas, Hidrologia e Recursos Marinhos',
    description: 'Oceanos, correntes marinhas, ilhas, aquíferos, navegação e economia azul.',
    subcategories: [
      { name: 'Mares, Oceanos e Fossas Marinhas', description: 'Atlântico, Pacífico, Índico e relevo submarino.' },
      { name: 'Correntes Oceânicas e Marés', description: 'Circulação termohalina, El Niño e fenômenos costeiros.' },
      { name: 'Ilhas, Arquipélagos e Atóis', description: 'Formação insular, biodiversidade e territórios marítimos.' },
      { name: 'Hidrologia Continental e Aquíferos', description: 'Guarani, Alter do Chão, nascentes e águas subterrâneas.' },
      { name: 'Navegação, Faróis e Cartas Náuticas', description: 'Segurança marítima, sinalização e rotas históricas.' },
      { name: 'Economia Azul e Energia dos Oceanos', description: 'Aproveitamento sustentável e recursos marinhos.' },
    ],
  },
  {
    name: 'Indústria, Manufatura e Revolução 4.0',
    description: 'Sistemas produtivos modernos, impressão 3D, setores industriais e controle de qualidade.',
    subcategories: [
      { name: 'Manufatura Aditiva e Impressão 3D', description: 'Prototipagem rápida, metais, polímeros e bioimpressão.' },
      { name: 'Internet das Coisas Industrial (IIoT)', description: 'Gêmeos digitais, manutenção preditiva e automação.' },
      { name: 'Metalurgia, Siderurgia e Fundição', description: 'Aços, alumínio, soldagem e conformação mecânica.' },
      { name: 'Indústria Têxtil e de Calçados', description: 'Fiação, tecelagem, polos industriais e inovação.' },
      { name: 'Indústria Química e Farmacêutica', description: 'Fármacos, cosméticos, tintas e insumos essenciais.' },
      { name: 'Controle de Qualidade e Lean', description: 'Six Sigma, Kaizen, metrologia e melhoria contínua.' },
    ],
  },
  {
    name: 'Ciências Forenses, Investigação e Criminalística',
    description: 'Aplicação científica na investigação criminal, perícia digital, DNA e medicina legal.',
    subcategories: [
      { name: 'Medicina Legal e Tanatologia', description: 'Perícia médica, odontologia legal e antropologia forense.' },
      { name: 'Balística, Papiloscopia e Vestígios', description: 'Impressões digitais, traços e análise de local.' },
      { name: 'Genética Forense e DNA', description: 'Perfis genéticos, bancos de DNA e identificação humana.' },
      { name: 'Informática Forense e Perícia Digital', description: 'Recuperação de evidências, logs e resposta cibernética.' },
      { name: 'Toxicologia Forense', description: 'Análise de substâncias químicas e envenenamentos.' },
      { name: 'Criminologia e História da Investigação', description: 'Escolas criminológicas, métodos e casos históricos.' },
    ],
  },
  {
    name: 'Psicologia Aplicada, Terapias e Bem-Estar Emocional',
    description: 'Práticas clínicas e aplicadas em saúde mental, educação, esporte e trabalho.',
    subcategories: [
      { name: 'Terapia Cognitivo-Comportamental', description: 'Reestruturação cognitiva, hábitos e intervenções.' },
      { name: 'Psicologia Educacional e Escolar', description: 'Orientação vocacional, inclusão e clima escolar.' },
      { name: 'Psicologia do Esporte e Desempenho', description: 'Foco competitivo, resiliência e dinâmica de equipe.' },
      { name: 'Saúde Mental no Trabalho', description: 'Prevenção de burnout, ergonomia psicossocial e apoio.' },
      { name: 'Inteligência Emocional e Comunicação', description: 'Escuta ativa, mediação interpessoal e empatia.' },
      { name: 'Grupos de Apoio e Reabilitação Psicossocial', description: 'Redes comunitárias, CAPS e cuidado continuado.' },
    ],
  },
  {
    name: 'Línguas do Mundo, Famílias Linguísticas e Escritas',
    description: 'Classificação genealógica dos idiomas humanos, línguas de sinais e línguas planejadas.',
    subcategories: [
      { name: 'Línguas Românicas e Neolatinas', description: 'Português, espanhol, francês, italiano e romeno.' },
      { name: 'Línguas Germânicas e Eslavas', description: 'Inglês, alemão, neerlandês, russo, polonês e mais.' },
      { name: 'Línguas Asiáticas e Sino-Tibetanas', description: 'Mandarim, japonês, coreano, hindi e tailandês.' },
      { name: 'Línguas Semíticas e Africanas', description: 'Árabe, hebraico, suaíli, iorubá e amárico.' },
      { name: 'Línguas de Sinais (Libras / ASL)', description: 'Gramática espacial, cultura surda e acessibilidade.' },
      { name: 'Línguas Construídas e Esperanto', description: 'Idiomas auxiliares internacionais e línguas ficcionais.' },
    ],
  },
  {
    name: 'Cultura Maker, Robótica Educacional e DIY',
    description: 'Projetos práticos, hardware livre, microcontroladores, oficinas e prototipagem.',
    subcategories: [
      { name: 'Eletrônica DIY e Microcontroladores', description: 'Placas de ensaio, soldagem e circuitos abertos.' },
      { name: 'Arduino, Raspberry Pi e ESP32', description: 'Plataformas educativas, automação residencial e IoT.' },
      { name: 'Robótica Educacional e Competições', description: 'Olimpíadas de robótica, kits modulares e sensores.' },
      { name: 'Marcenaria, Solda e Ferramentas', description: 'Oficinas manuais, segurança e construção prática.' },
      { name: 'Radioamadorismo e Projetos Open Hardware', description: 'Esquemas livres, antenas e fabricação aberta.' },
      { name: 'FabLabs e Espaços Colaborativos', description: 'Laboratórios comunitários de fabricação digital.' },
    ],
  },
  {
    name: 'Filosofia Contemporânea, Ciência e Sociedade',
    description: 'Correntes filosóficas atuais, bioética, ética na IA e teoria da argumentação.',
    subcategories: [
      { name: 'Filosofia da Ciência e Epistemologia', description: 'Popper, Kuhn, demarcação e natureza do conhecimento.' },
      { name: 'Filosofia Política Contemporânea', description: 'Justiça distributiva, esfera pública e democracia.' },
      { name: 'Bioética e Ética na Inteligência Artificial', description: 'Autonomia, viés algorítmico e impactos sociais.' },
      { name: 'Existencialismo, Fenomenologia e Hermenêutica', description: 'Liberdade, sentido, interpretação e subjetividade.' },
      { name: 'Estética e Filosofia da Arte', description: 'Beleza, crítica estética e experiência artística.' },
      { name: 'Pensamento Crítico e Teoria da Argumentação', description: 'Debate racional, evidências e análise de discurso.' },
    ],
  },
  {
    name: 'Bioquímica, Enzimologia e Farmacologia Aplicada',
    description: 'Moléculas biológicas, vias metabólicas, ação de fármacos e desenvolvimento terapêutico.',
    subcategories: [
      { name: 'Enzimas, Proteínas e Aminoácidos', description: 'Estrutura proteica, catálise biológica e dobramento.' },
      { name: 'Metabolismo e Bioenergética', description: 'Glicólise, ciclo de Krebs, ATP e fotossíntese.' },
      { name: 'Carboidratos, Lipídios e Vitaminas', description: 'Macromoléculas, membranas e micronutrientes.' },
      { name: 'Biotecnologia Farmacêutica e Biológicos', description: 'Anticorpos monoclonais, insulina e proteínas recombinantes.' },
      { name: 'Farmacocinética e Toxicologia Clínica', description: 'Absorção, metabolismo, dose e segurança medicamentosa.' },
      { name: 'Química Medicinal e Descoberta de Fármacos', description: 'Triagem molecular, ensaios e inovação terapêutica.' },
    ],
  },
  {
    name: 'Gastronomia Brasileira Regional e Patrimônio Alimentar',
    description: 'Diversidade culinária das cinco regiões brasileiras e ingredientes artesanais típicos.',
    subcategories: [
      { name: 'Culinária Mineira e Sudeste', description: 'Feijão-tropeiro, pão de queijo, moqueca capixaba e clássicos.' },
      { name: 'Culinária Baiana e Nordestina', description: 'Acarajé, baião de dois, carne de sol, tapioca e dendê.' },
      { name: 'Culinária Amazônica e do Norte', description: 'Tucupi, tacacá, pirarucu, açaí e ervas da floresta.' },
      { name: 'Culinária Gaúcha e do Sul', description: 'Churrasco, chimarrão, barreado e tradições coloniais.' },
      { name: 'Culinária do Centro-Oeste', description: 'Pequi, arroz carreteiro, caldos e sabores do cerrado.' },
      { name: 'Cafés, Cacau, Cachaça e Queijos Artesanais', description: 'Produtos de denominação de origem e cultura rural.' },
    ],
  },
  {
    name: 'Sistemas de Transporte Público e Mobilidade Urbana',
    description: 'Redes coletivas metropolitanas, integração tarifária, trilhos urbanos e acessibilidade.',
    subcategories: [
      { name: 'Metrôs e Trens Metropolitanos', description: 'Linhas subterrâneas, elevados, estações e sinalização.' },
      { name: 'Ônibus, BRT e Corredores Exclusivos', description: 'Sistemas de trânsito rápido, frotas elétricas e terminais.' },
      { name: 'VLT, Bondes e Monotrilhos', description: 'Veículos leves sobre trilhos e soluções urbanas.' },
      { name: 'Teleféricos e Transporte Aquaviário', description: 'Barcas, balsas e travessias metropolitanas.' },
      { name: 'Tarifas, Bilhetagem e Integração', description: 'Cartões de transporte, subsídios e passe livre.' },
      { name: 'Acessibilidade no Transporte Público', description: 'Piso tátil, elevadores, plataformas e desenho universal.' },
    ],
  },
  {
    name: 'Climatologia, Fenômenos Atmosféricos e Previsão',
    description: 'Regiões climáticas, tempestades severas, satélites meteorológicos e história do clima.',
    subcategories: [
      { name: 'Climas do Mundo e Classificação Köppen', description: 'Tropical, árido, temperado, continental e polar.' },
      { name: 'Ciclones, Furacões e Tornados', description: 'Formação, escalas de intensidade e monitoramento.' },
      { name: 'Nuvens, Precipitação e Tempestades', description: 'Microfísica atmosférica, raios, granizo e neve.' },
      { name: 'Camada de Ozônio e Radiação Solar', description: 'Proteção UV, balanço energético e atmosfera superior.' },
      { name: 'Modelagem Climática e Satélites Meteorológicos', description: 'Simulações numéricas, radares e previsão do tempo.' },
      { name: 'Paleoclimatologia e Eras Glaciais', description: 'Testemunhos de gelo e variações climáticas milenares.' },
    ],
  },
  {
    name: 'Música Eletrônica, Produção Sonora e Tecnologia Musical',
    description: 'Síntese, equipamentos de estúdio, engenharia de áudio e cenas musicais eletrônicas.',
    subcategories: [
      { name: 'Sintetizadores, Samplers e Controladores', description: 'Analógicos, digitais, modulares e padrão MIDI.' },
      { name: 'Gêneros Eletrônicos e Club Culture', description: 'House, techno, drum and bass, ambient e synthwave.' },
      { name: 'Engenharia de Som, Mixagem e Masterização', description: 'Equalização, compressão, espacialização e dinâmica.' },
      { name: 'DAWs e Software de Produção Musical', description: 'Estações digitais de áudio, plugins e automação.' },
      { name: 'Trilhas Sonoras de Cinema e Games', description: 'Composição orquestral, adaptativa e design sonoro.' },
      { name: 'História do Áudio e Formatos Digitais', description: 'Vinil, fita magnética, CD, FLAC e áudio espacial.' },
    ],
  },
  {
    name: 'Ciências Militares Históricas e Patrimônio Defensivo',
    description: 'História bélica, fortificações, condecorações, heráldica e cultura da paz.',
    subcategories: [
      { name: 'Armaduras, Armas Antigas e Fortificações', description: 'História tecnológica da antiguidade à era moderna.' },
      { name: 'Batalhas Decisivas da Antiguidade', description: 'Campanhas clássicas, estratégias e impactos históricos.' },
      { name: 'Grandes Guerras e Estratégias Navais', description: 'Teatros de operação, frotas e alianças globais.' },
      { name: 'Bandeiras, Condecorações e Heráldica', description: 'Brasões, vexilologia, ordens e insígnias.' },
      { name: 'Criptografia Militar e Comunicações', description: 'Códigos históricos, Enigma e guerra eletrônica.' },
      { name: 'Memoriais, Monumentos e Cultura da Paz', description: 'Preservação da memória e diplomacia humanitária.' },
    ],
  },
  {
    name: 'Gestão de Projetos, Processos e Metodologias Ágeis',
    description: 'Frameworks organizacionais, planejamento estratégico, produto digital e produtividade.',
    subcategories: [
      { name: 'Scrum, Kanban e Ágil', description: 'Sprints, fluxo contínuo, cerimônias e entregas iterativas.' },
      { name: 'PMBOK, Escopo e Cronogramas', description: 'EAP, caminho crítico, custos e stakeholders.' },
      { name: 'OKRs, KPIs e Estratégia', description: 'Metas mensuráveis, alinhamento e indicadores-chave.' },
      { name: 'Design Thinking e Produto Digital', description: 'Descoberta contínua, prototipagem e métricas de produto.' },
      { name: 'Qualidade Total e Melhoria Contínua', description: 'PDCA, padronização, auditorias e eficiência operacional.' },
      { name: 'Governança de Portfólio e TI', description: 'ITIL, COBIT, gestão de mudanças e serviços.' },
    ],
  },
  {
    name: 'Saúde Bucal, Oftalmologia, Dermatologia e Especialidades',
    description: 'Especialidades clínicas essenciais para prevenção, diagnóstico e cuidado integral.',
    subcategories: [
      { name: 'Oftalmologia e Saúde Visual', description: 'Refração, catarata, retina e prevenção da cegueira.' },
      { name: 'Dermatologia e Cuidados com a Pele', description: 'Fotoproteção, alergias, cabelos e unhas.' },
      { name: 'Otorrinolaringologia e Audição', description: 'Ouvido, nariz, garganta, equilíbrio e voz.' },
      { name: 'Ortopedia, Traumatologia e Coluna', description: 'Ossos, articulações, fraturas e reabilitação.' },
      { name: 'Cardiologia e Saúde Vascular', description: 'Coração, hipertensão, arritmias e circulação.' },
      { name: 'Endocrinologia e Metabolismo', description: 'Hormônios, tireoide, diabetes e metabolismo.' },
    ],
  },
  {
    name: 'Colecionismo, Hobbies Clássicos e Cultura Cotidiana',
    description: 'Atividades recreativas, coleções históricas, jardinagem e interesses práticos.',
    subcategories: [
      { name: 'Filatelia e Numismática', description: 'Selos postais, moedas antigas, cédulas e catalogação.' },
      { name: 'Modelismo, Ferreomodelismo e Miniaturas', description: 'Réplicas em escala, dioramas e aeromodelismo.' },
      { name: 'Jardinagem, Paisagismo e Plantas', description: 'Hortas domésticas, suculentas, bonsai e cuidado vegetal.' },
      { name: 'Ciclismo Recreativo e Caminhadas', description: 'Cicloturismo, trilhas leves e vida ao ar livre.' },
      { name: 'Culinária Caseira e Fermentação', description: 'Fermentação natural, conservas, chás e preparo artesanal.' },
      { name: 'Astronomia Amadora e Observação do Céu', description: 'Binóculos, telescópios caseiros e cartas celestes.' },
    ],
  },
  {
    name: 'Ciências Econômicas Aplicadas e Desenvolvimento',
    description: 'Estudos de desenvolvimento social, inovação produtiva, ODS e economia setorial.',
    subcategories: [
      { name: 'Desenvolvimento Sustentável e ODS', description: 'Objetivos da ONU, erradicação da pobreza e transição verde.' },
      { name: 'Desigualdade, Pobreza e Proteção Social', description: 'Distribuição de renda, seguridade e inclusão.' },
      { name: 'Inovação, Produtividade e P&D', description: 'Patentes, ecossistemas tecnológicos e competitividade.' },
      { name: 'Economia da Saúde e Educação', description: 'Financiamento, retorno social e eficiência de políticas.' },
      { name: 'Mercado de Capitais e Regulação', description: 'Governança corporativa, transparência e proteção ao investidor.' },
      { name: 'Comércio Justo e Cadeias Globais', description: 'Rastreabilidade, impacto social e certificação ética.' },
    ],
  },
  {
    name: 'Veterinária Aplicada, Animais Domésticos e Bem-Estar Animal',
    description: 'Cuidados clínicos, raças domésticas, manejo responsável e proteção animal.',
    subcategories: [
      { name: 'Cães e raças domésticas', description: 'História, comportamento, adestramento e características raciais.' },
      { name: 'Gatos e felinos domésticos', description: 'Raças, etologia felina, saúde preventiva e cuidados diários.' },
      { name: 'Aves ornamentais e exóticos', description: 'Psitacídeos, répteis, roedores e manejo em cativeiro legal.' },
      { name: 'Equinos e animais de fazenda', description: 'Cavalos, bovinos, caprinos, apicultura e bem-estar rural.' },
      { name: 'Adoção e proteção animal', description: 'Resgate, guarda responsável, legislação e santuários.' },
      { name: 'Nutrição e clínica veterinária', description: 'Dietas balanceadas, vacinação, diagnóstico e cirurgia.' },
    ],
  },
  {
    name: 'Oceanografia Biológica, Pesca Sustentável e Ambientes Costeiros',
    description: 'Biodiversidade marinha, ecossistemas costeiros e gestão responsável dos oceanos.',
    subcategories: [
      { name: 'Estuários e lagunas costeiras', description: 'Manguezais, restingas, salinas e áreas de berçário marinho.' },
      { name: 'Mamíferos marinhos e cetáceos', description: 'Baleias, golfinhos, focas, peixes-boi e conservação.' },
      { name: 'Tubarões, raias e peixes pelágicos', description: 'Predadores de topo, migrações e ecologia oceânica.' },
      { name: 'Invertebrados marinhos e cefalópodes', description: 'Polvos, lulas, crustáceos, moluscos e corais.' },
      { name: 'Zonas abissais e fontes hidrotermais', description: 'Ecossistemas extremos, bioluminescência e fauna profunda.' },
      { name: 'Reservas marinhas e manejo pesqueiro', description: 'Cotas de pesca, áreas protegidas e aquicultura responsável.' },
    ],
  },
  {
    name: 'Pediatria, Adolescência e Saúde Familiar',
    description: 'Cuidados de saúde em todas as fases da vida, da infância à medicina de família.',
    subcategories: [
      { name: 'Desenvolvimento infantil e neonatal', description: 'Marcos motores, cognitivos, aleitamento e neonatologia.' },
      { name: 'Vacinação e calendário pediátrico', description: 'Imunizações, reforços e prevenção de doenças infecciosas.' },
      { name: 'Saúde do adolescente', description: 'Puberdade, nutrição, sono, esportes e saúde emocional.' },
      { name: 'Saúde da mulher e ginecologia', description: 'Prevenção, obstetrícia, climatério e saúde reprodutiva.' },
      { name: 'Saúde do homem e urologia', description: 'Exames preventivos, andrologia e longevidade masculina.' },
      { name: 'Cuidados paliativos e medicina da família', description: 'Atenção primária, acompanhamento longitudinal e qualidade de vida.' },
    ],
  },
  {
    name: 'Gêneros Musicais do Mundo e Patrimônio Sonoro',
    description: 'Tradições musicais globais, estilos contemporâneos regionais e diversidade sonora.',
    subcategories: [
      { name: 'Música africana e afrobeat', description: 'Ritmos oeste-africanos, highlife, amapiano e soukous.' },
      { name: 'Música latino-americana e salsa', description: 'Cúmbia, tango, bolero, bachata, son cubano e merengue.' },
      { name: 'Música asiática tradicional', description: 'Gagaku, gamelão, raga indiana, guqin e percussão oriental.' },
      { name: 'Folk, country e blues', description: 'Raízes acústicas, baladas narrativas e tradições do Delta.' },
      { name: 'Reggae, ska e dub', description: 'Cultura sound system jamaicana e vertentes caribenhas.' },
      { name: 'Música celta e europeia tradicional', description: 'Fado, flamenco, música balcânica, polca e repertórios folclóricos.' },
    ],
  },
  {
    name: 'Geografia do Brasil: Regiões, Estados e Municípios',
    description: 'Organização territorial, paisagens, economia e cultura das regiões brasileiras.',
    subcategories: [
      { name: 'Região Norte do Brasil', description: 'Bacia amazônica, estados do Norte, biodiversidade e povoamento.' },
      { name: 'Região Nordeste do Brasil', description: 'Litoral, sertão, agreste, patrimônio histórico e estados nordestinos.' },
      { name: 'Região Centro-Oeste do Brasil', description: 'Cerrado, Pantanal, planalto central e integração nacional.' },
      { name: 'Região Sudeste do Brasil', description: 'Metrópoles industriais, serras, litoral e cultura sudestina.' },
      { name: 'Região Sul do Brasil', description: 'Pampas, araucárias, imigração e polos agrícolas e tecnológicos.' },
      { name: 'Capitais e regiões metropolitanas', description: 'Dinâmica urbana, demografia e redes de cidades brasileiras.' },
    ],
  },
  {
    name: 'Esportes Olímpicos de Combate, Tiro e Precisão',
    description: 'Modalidades olímpicas individuais de luta, pontaria, força e equilíbrio.',
    subcategories: [
      { name: 'Boxe olímpico e esgrima', description: 'Regras, categorias de peso, florete, espada e sabre.' },
      { name: 'Judô, taekwondo e wrestling', description: 'Técnicas de projeção, chutes, luta livre e greco-romana.' },
      { name: 'Tiro esportivo e tiro com arco', description: 'Carabina, pistola, arco recurvo e precisão em alvos.' },
      { name: 'Halterofilismo e levantamento de peso', description: 'Arranque, arremesso, recordes e preparação física.' },
      { name: 'Escalada esportiva e skate', description: 'Velocidade, boulder, dificuldade, street e park.' },
      { name: 'Surfe olímpico e vela', description: 'Leitura de ondas, classes náuticas e regatas internacionais.' },
    ],
  },
  {
    name: 'Logística Urbana, Entrega Última Milha e Serviços Postais',
    description: 'Distribuição urbana de mercadorias, rastreamento, cadeia fria e entregas sustentáveis.',
    subcategories: [
      { name: 'Centros de distribuição urbanos', description: 'Cross-docking, micro-hubs e automação de separação.' },
      { name: 'Mobilidade de cargas e entregas leves', description: 'Vans elétricas, ciclovias logísticas e lockers inteligentes.' },
      { name: 'Rastreamento e telemetria de frotas', description: 'Roteirização dinâmica, sensores IoT e comprovação de entrega.' },
      { name: 'Logística farmacêutica e cadeia fria', description: 'Controle térmico, vacinas e transporte de insumos críticos.' },
      { name: 'Embalagens e logística sustentável', description: 'Logística reversa, reciclagem e redução de emissões.' },
      { name: 'Logística humanitária e emergencial', description: 'Suprimentos em desastres, corredores aéreos e abrigos.' },
    ],
  },
  {
    name: 'História das Tecnologias Cotidianas e Comunicações',
    description: 'Evolução dos dispositivos domésticos, telecomunicações históricas e eletrônica clássica.',
    subcategories: [
      { name: 'Imprensa histórica e telégrafo', description: 'Tipos móveis, código Morse e primeiros cabos submarinos.' },
      { name: 'Telefone e rádio clássico', description: 'Comutação manual, válvulas, transistores e radiodifusão.' },
      { name: 'Televisão e vídeo doméstico', description: 'CRT, VHS, Betamax, DVD e transição para o sinal digital.' },
      { name: 'Câmeras, relógios e mecânica fina', description: 'Filme fotográfico, cronógrafos, máquinas de escrever e cálculo.' },
      { name: 'Computadores pessoais clássicos', description: 'Microcomputadores de 8 e 16 bits, disquetes e sistemas pioneiros.' },
      { name: 'Jogos arcade e consoles retrô', description: 'Fliperamas, cartuchos clássicos e preservação de videogames.' },
    ],
  },
  {
    name: 'Direito Digital, Inteligência Artificial e Proteção de Dados',
    description: 'Marco jurídico da internet, regulação tecnológica, privacidade e governança digital.',
    subcategories: [
      { name: 'Regulação de IA e algoritmos', description: 'Transparência algorítmica, risco, auditoria e direitos fundamentais.' },
      { name: 'Responsabilidade civil de plataformas', description: 'Moderação de conteúdo, remoção de ilícitos e dever de cuidado.' },
      { name: 'Contratos eletrônicos e assinaturas digitais', description: 'Certificação digital, validade probatória e comércio eletrônico.' },
      { name: 'Crimes cibernéticos e legislação penal digital', description: 'Invasão de dispositivos, fraudes, perícia e cooperação.' },
      { name: 'Neutralidade de rede e governança da internet', description: 'Marco Civil, DNS, padrões abertos e organismos multilaterais.' },
      { name: 'Dados abertos governamentais e transparência', description: 'Portais de acesso à informação, interoperabilidade e licenças.' },
    ],
  },
  {
    name: 'Ciências Sociais Aplicadas, Serviço Social e Políticas Urbanas',
    description: 'Inclusão social, segurança alimentar, participação cívica e redes comunitárias.',
    subcategories: [
      { name: 'Assistência social e inclusão produtiva', description: 'Transferência de renda, economia solidária e proteção básica.' },
      { name: 'Segurança alimentar e nutricional', description: 'Bancos de alimentos, merenda escolar e acesso à alimentação.' },
      { name: 'Políticas de juventude e longevidade', description: 'Educação, trabalho, envelhecimento ativo e acessibilidade social.' },
      { name: 'Igualdade de gênero e diversidade social', description: 'Direitos civis, representatividade e enfrentamento de preconceitos.' },
      { name: 'Participação popular e orçamento participativo', description: 'Conselhos municipais, audiências públicas e controle social.' },
      { name: 'Mediação comunitária e justiça restaurativa', description: 'Solução pacífica de conflitos e fortalecimento de vínculos locais.' },
    ],
  },
  {
    name: 'Endocrinologia, Metabolismo, Nutrição Clínica e Saúde Digestiva',
    description: 'Especialidades clínicas ligadas a hormônios, metabolismo, aparelho digestivo, rins e sangue.',
    subcategories: [
      { name: 'Endocrinologia e doenças hormonais', description: 'Tireoide, glândulas endócrinas, crescimento e metabolismo basal.' },
      { name: 'Diabetes e síndrome metabólica', description: 'Controle glicêmico, prevenção, insulina e complicações crônicas.' },
      { name: 'Gastroenterologia e hepatologia', description: 'Sistema digestivo, fígado, microbioma intestinal e endoscopia.' },
      { name: 'Nutrição clínica e dietoterapia', description: 'Macronutrientes, micronutrientes, alergias e suporte nutricional.' },
      { name: 'Nefrologia e saúde renal', description: 'Função renal, hipertensão, diálise e transplante de rins.' },
      { name: 'Hematologia e doenças do sangue', description: 'Anemias, coagulação, medula óssea e medicina transfusional.' },
    ],
  },
  {
    name: 'Engenharia Civil, Estruturas, Geotecnia e Recursos Hídricos',
    description: 'Obras de infraestrutura, comportamento do solo, hidráulica, saneamento e vias de transporte.',
    subcategories: [
      { name: 'Engenharia estrutural e fundações', description: 'Concreto armado, aço, pontes, estabilidade e cálculo sísmico.' },
      { name: 'Geotecnia e mecânica dos solos', description: 'Taludes, contenções, túneis e ensaios geotécnicos.' },
      { name: 'Hidráulica, barragens e drenagem', description: 'Condutos, macrodrenagem urbana, vertedouros e controle de cheias.' },
      { name: 'Engenharia de transportes e rodovias', description: 'Pavimentação, traçado geométrico, sinalização e tráfego.' },
      { name: 'Saneamento básico e tratamento de água', description: 'Captação, potabilização, redes coletoras e estações de esgoto.' },
      { name: 'Engenharia sanitária e resíduos sólidos', description: 'Aterros, reciclagem, compostagem industrial e economia circular.' },
    ],
  },
  {
    name: 'Robótica Avançada, Drones, Veículos Autônomos e Mecatrônica',
    description: 'Integração entre mecânica, eletrônica, sensoriamento, navegação autônoma e controle.',
    subcategories: [
      { name: 'Robótica industrial e colaborativa', description: 'Braços articulados, células de montagem e cobots seguros.' },
      { name: 'Drones e aeronaves não tripuladas', description: 'VANTs, mapeamento aéreo, agricultura de precisão e entrega.' },
      { name: 'Veículos autônomos e sistemas ADAS', description: 'LiDAR, fusão de sensores, planejamento de trajetória e direção assistida.' },
      { name: 'Sensores, atuadores e controle PID', description: 'Instrumentação, servomotores, encoders e teoria de controle.' },
      { name: 'Robótica médica e cirúrgica', description: 'Exoesqueletos, próteses biônicas e cirurgia minimamente invasiva.' },
      { name: 'Mecatrônica e automação embarcada', description: 'Sistemas ciberfísicos, CLPs, microcontroladores e atuadores inteligentes.' },
    ],
  },
  {
    name: 'Economia Criativa, Marketing, Publicidade e Comunicação Corporativa',
    description: 'Estratégias de marca, publicidade, mídia, comportamento de consumo e negócios criativos.',
    subcategories: [
      { name: 'Publicidade e propaganda clássica', description: 'Criação, campanhas impressas, rádio, TV e história da publicidade.' },
      { name: 'Marketing digital e análise de métricas', description: 'SEO, conteúdo, mídia programática, conversão e retenção.' },
      { name: 'Branding e gestão de marcas', description: 'Identidade visual, posicionamento, arquitetura e valor de marca.' },
      { name: 'Relações públicas e assessoria', description: 'Comunicação institucional, reputação e gestão de porta-vozes.' },
      { name: 'Indústria do entretenimento e licenciamento', description: 'Franquias, distribuição, direitos comerciais e patrocínios.' },
      { name: 'Comportamento do consumidor', description: 'Pesquisa de mercado, tomada de decisão e experiência do cliente.' },
    ],
  },
  {
    name: 'História Antiga, Civilizações Clássicas e Antiguidade Oriental',
    description: 'Sociedades antigas do Mediterrâneo, Oriente Próximo e Ásia clássica.',
    subcategories: [
      { name: 'Mesopotâmia e Crescente Fértil', description: 'Suméria, Babilônia, Assíria, escrita cuneiforme e códigos legais.' },
      { name: 'Egito Antigo e Núbia', description: 'Dinastias faraônicas, hieróglifos, pirâmides e império de Cuxe.' },
      { name: 'Grécia Antiga e helenismo', description: 'Pólis, democracia ateniense, Esparta, filosofia clássica e Alexandre.' },
      { name: 'Roma Antiga e império mediterrâneo', description: 'República, Império Romano, direito romano e engenharia clássica.' },
      { name: 'Pérsia, Fenícia e Cartago', description: 'Rotas marítimas, alfabeto fenício, Império Aquemênida e Guerras Púnicas.' },
      { name: 'China e Índia na Antiguidade', description: 'Dinastias Han e Qin, civilização do Vale do Indo e Império Máuria.' },
    ],
  },
  {
    name: 'Povos Indígenas, Culturas Originárias e Patrimônio Imaterial',
    description: 'Diversidade étnica, línguas, saberes ancestrais, arte e direitos dos povos originários.',
    subcategories: [
      { name: 'Etnias indígenas brasileiras e aldeias', description: 'Etnias amazônicas, do Cerrado, Nordeste e Sul do país.' },
      { name: 'Povos originários das Américas', description: 'Andinos, mesoamericanos, norte-americanos e culturas contemporâneas.' },
      { name: 'Línguas e tradições orais indígenas', description: 'Troncos linguísticos, mitos fundadores, cantos e revitalização.' },
      { name: 'Direitos territoriais e demarcação', description: 'Constituição, proteção ambiental e convenções internacionais.' },
      { name: 'Patrimônio imaterial e saberes tradicionais', description: 'Medicina da floresta, agricultura ancestral e celebrações.' },
      { name: 'Arte, cestaria e grafismos originários', description: 'Cerâmica, pintura corporal, plumária e expressões contemporâneas.' },
    ],
  },
  {
    name: 'Fotografia, Cinema Documental e Artes Visuais Contemporâneas',
    description: 'Linguagens visuais modernas, documentação da realidade, arte urbana e curadoria.',
    subcategories: [
      { name: 'Fotografia documental e fotojornalismo', description: 'Reportagem visual, ética fotográfica e arquivos históricos.' },
      { name: 'Retrato, paisagem e macrofotografia', description: 'Iluminação, composição, óptica e técnicas de captura.' },
      { name: 'Cinema documental e ensaístico', description: 'Escolas documentais, entrevista, montagem e não ficção.' },
      { name: 'Arte urbana, muralismo e grafite', description: 'Intervenções públicas, estêncil, lambe-lambe e preservação.' },
      { name: 'Videoarte e instalações multimídia', description: 'Arte digital, projeções, performance e arte interativa.' },
      { name: 'Curadoria, bienais e museus contemporâneos', description: 'Circuitos expositivos, crítica de arte e coleções públicas.' },
    ],
  },
  {
    name: 'Agricultura Urbana, Agroecologia, Permacultura e Jardins',
    description: 'Cultivo sustentável em escala local, conservação do solo e espaços verdes urbanos.',
    subcategories: [
      { name: 'Hortas urbanas e comunitárias', description: 'Agricultura em telhados, quintais, escolas e lotes públicos.' },
      { name: 'Agroecologia e manejo orgânico', description: 'Controle biológico, rotação de culturas e sistemas agroflorestais.' },
      { name: 'Permacultura e design ecológico', description: 'Zoneamento, captação de água da chuva e autossuficiência.' },
      { name: 'Paisagismo e jardins botânicos', description: 'Projetos verdes, espécies nativas, arborização e estufas.' },
      { name: 'Compostagem e solo vivo', description: 'Vermicompostagem, húmus, biofertilizantes e microbiologia do solo.' },
      { name: 'Sementes crioulas e agrobiodiversidade', description: 'Bancos comunitários, variedades locais e preservação genética.' },
    ],
  },
  {
    name: 'Geopolítica Contemporânea, Diplomacia e Relações Internacionais',
    description: 'Dinâmica de poder global, acordos multilaterais, cooperação regional e segurança internacional.',
    subcategories: [
      { name: 'Organizações multilaterais e ONU', description: 'Conselho de Segurança, agências especializadas e direito multilateral.' },
      { name: 'Blocos econômicos e integração regional', description: 'Mercosul, União Europeia, BRICS, ASEAN e acordos comerciais.' },
      { name: 'Tratados internacionais e controle de armas', description: 'Não proliferação, convenções de Genebra e diplomacia de paz.' },
      { name: 'Geopolítica de energia e minerais críticos', description: 'Rotas estratégicas, semicondutores, lítio e segurança energética.' },
      { name: 'Diplomacia climática e ambiental', description: 'Acordos COP, financiamento verde e preservação transfronteiriça.' },
      { name: 'Migrações internacionais e refúgio', description: 'Políticas de asilo, diásporas, direitos humanos e integração.' },
    ],
  },
  {
    name: 'Arquivologia, Biblioteconomia, Museologia e Preservação Cultural',
    description: 'Organização, conservação e acesso público à memória documental e cultural.',
    subcategories: [
      { name: 'Catalogação e sistemas bibliográficos', description: 'CDD, CDU, MARC, metadados e indexação temática.' },
      { name: 'Preservação e restauro de documentos', description: 'Papel, manuscritos, encadernação, climatização e fungos.' },
      { name: 'Museografia e exposições históricas', description: 'Expografia, mediação cultural, acessibilidade e conservação.' },
      { name: 'Bibliotecas digitais e repositórios', description: 'Acesso aberto, DOI, preservação de longo prazo e curadoria digital.' },
      { name: 'Arquivos públicos e memória institucional', description: 'Tabela de temporalidade, gestão documental e acesso à informação.' },
      { name: 'Humanidades digitais e digitalização', description: 'OCR histórico, edições críticas digitais e arquivos abertos.' },
    ],
  },
  {
    name: 'Cardiologia, Pneumologia, Ortopedia e Reumatologia',
    description: 'Especialidades médicas voltadas aos sistemas cardiovascular, respiratório e musculoesquelético.',
    subcategories: [
      { name: 'Cardiologia clínica e arritmias', description: 'Insuficiência cardíaca, eletrocardiograma, hipertensão e prevenção.' },
      { name: 'Pneumologia e doenças respiratórias', description: 'Asma, DPOC, espirometria, apneia do sono e reabilitação pulmonar.' },
      { name: 'Ortopedia clínica, fraturas e medicina do esporte', description: 'Fraturas, articulações, lesões ligamentares e medicina do esporte.' },
      { name: 'Reumatologia e doenças autoimunes', description: 'Artrite, lúpus, fibromialgia e terapias imunobiológicas.' },
      { name: 'Angiologia e cirurgia vascular', description: 'Circulação arterial e venosa, varizes, trombose e aneurismas.' },
      { name: 'Fisioterapia e reabilitação motora', description: 'Cinesioterapia, terapia manual, ergonomia e recuperação funcional.' },
    ],
  },
  {
    name: 'Engenharia Elétrica, Eletrônica de Potência e Sistemas Embarcados',
    description: 'Geração, conversão e controle de energia elétrica, automação e eletrônica aplicada.',
    subcategories: [
      { name: 'Circuitos elétricos e instrumentação', description: 'Análise de sinais, amplificadores, osciloscópios e medição precisa.' },
      { name: 'Eletrônica de potência e inversores', description: 'Conversores CC-CC, retificadores, IGBT, SiC e acionamentos.' },
      { name: 'Redes de transmissão e subestações', description: 'Alta tensão, proteção elétrica, transformadores e estabilidade.' },
      { name: 'Microcontroladores e sistemas embarcados', description: 'Firmware, RTOS, barramentos I2C/SPI/CAN e dispositivos de borda.' },
      { name: 'Automação predial e iluminação técnica', description: 'Eficiência energética, HVAC, sensores de presença e luminotécnica.' },
      { name: 'Compatibilidade eletromagnética e proteção', description: 'Aterramento, para-raios, blindagem e normas de segurança elétrica.' },
    ],
  },
  {
    name: 'Geografia Mundial: Países, Capitais e Regiões Estratégicas',
    description: 'Divisão política, capitais, territórios e dinâmicas regionais dos continentes.',
    subcategories: [
      { name: 'Países e capitais da América Latina', description: 'América do Sul, América Central e nações de língua espanhola e portuguesa.' },
      { name: 'Países e capitais da América do Norte e Caribe', description: 'Estados Unidos, Canadá, México e arquipélagos caribenhos.' },
      { name: 'Países e capitais da Europa', description: 'Europa Ocidental, Nórdica, Oriental, Balcãs e Mediterrâneo.' },
      { name: 'Países e capitais da Ásia e Oriente Médio', description: 'Leste Asiático, Sul da Ásia, Sudeste Asiático e Golfo Pérsico.' },
      { name: 'Países e capitais da África', description: 'Magrebe, África Subsaariana, Chifre da África e África Austral.' },
      { name: 'Países e territórios da Oceania', description: 'Austrália, Nova Zelândia, Melanésia, Micronésia e Polinésia.' },
    ],
  },
  {
    name: 'História Medieval, Renascimento e Idade Moderna',
    description: 'Transformações políticas, religiosas, artísticas e econômicas entre os séculos V e XVIII.',
    subcategories: [
      { name: 'Alta Idade Média e reinos germânicos', description: 'Queda de Roma, francos, carolíngios e cristianização europeia.' },
      { name: 'Baixa Idade Média, feudalismo e cruzadas', description: 'Burgo, guildas, universidades, peste negra e rotas comerciais.' },
      { name: 'Império Bizantino e mundo islâmico medieval', description: 'Constantinopla, califados, ciência árabe e arte islâmica.' },
      { name: 'Renascimento cultural e humanismo', description: 'Arte italiana, imprensa de Gutenberg e revolução científica inicial.' },
      { name: 'Grandes navegações e expansão marítima', description: 'Rotas oceânicas, cartografia, encontros globais e comércio colonial.' },
      { name: 'Absolutismo, Iluminismo e revoluções modernas', description: 'Enciclopedistas, revoluções burguesas e Estados modernos.' },
    ],
  },
  {
    name: 'Economia do Agronegócio, Alimentos e Cadeias Rurais',
    description: 'Organização econômica do campo, certificação alimentar, escoamento e cooperativas.',
    subcategories: [
      { name: 'Cooperativismo rural e crédito agrícola', description: 'Associações de produtores, seguros rurais e financiamento de safra.' },
      { name: 'Comércio de commodities e safras', description: 'Formação de preços, mercados futuros, soja, café e proteínas.' },
      { name: 'Rastreabilidade e certificação de alimentos', description: 'Selos orgânicos, denominação de origem e segurança sanitária.' },
      { name: 'Armazenagem, silos e escoamento de grãos', description: 'Ferrovias, hidrovias, portos agrícolas e redução de perdas.' },
      { name: 'Agroindústria e processamento de alimentos', description: 'Laticínios, frigoríficos, moagem, envase e cadeia produtiva.' },
      { name: 'Agricultura familiar e circuitos curtos', description: 'Feiras de produtores, compras públicas e desenvolvimento local.' },
    ],
  },
  {
    name: 'Gêneros Literários, Quadrinhos, Mangás e Narrativas Gráficas',
    description: 'Formas narrativas clássicas e contemporâneas na prosa, poesia, teatro e quadrinhos.',
    subcategories: [
      { name: 'Romance, conto, crônica e novela', description: 'Estruturas narrativas, estilos em prosa e tradições literárias.' },
      { name: 'Poesia lírica, épica e contemporânea', description: 'Métrica, verso livre, sonetos, haicais e poesia marginal.' },
      { name: 'Dramaturgia e roteiro teatral', description: 'Tragédia, comédia, drama moderno e escrita para o palco.' },
      { name: 'Histórias em quadrinhos ocidentais', description: 'Super-heróis, novelas gráficas, tiras e quadrinhos autorais.' },
      { name: 'Mangás, manhwas e light novels', description: 'Gêneros shonen, shojo, seinen, webtoons e cultura otaku.' },
      { name: 'Literatura infantil, juvenil e YA', description: 'Fábulas, livros ilustrados e ficção voltada a jovens leitores.' },
    ],
  },
  {
    name: 'Jogos de Tabuleiro, RPG de Mesa, Cartas e Xadrez',
    description: 'Jogos analógicos, estratégia clássica, interpretação de papéis e raciocínio lógico.',
    subcategories: [
      { name: 'Xadrez, damas e jogos abstratos', description: 'Aberturas, táticas, Go, gamão e teoria de jogos clássicos.' },
      { name: 'Jogos de tabuleiro modernos e Eurogames', description: 'Alocação de trabalhadores, deck-building e jogos cooperativos.' },
      { name: 'RPG de mesa e sistemas narrativos', description: 'Mestragem, dados poliédricos, cenários de fantasia e sci-fi.' },
      { name: 'Jogos de cartas colecionáveis e baralho', description: 'Truco, pôquer, bridge, Magic e estratégia de torneios.' },
      { name: 'Wargames e miniaturas estratégicas', description: 'Simulação histórica, pintura de miniaturas e regras táticas.' },
      { name: 'Quebra-cabeças lógicos e palavras cruzadas', description: 'Sudoku, cubo mágico, charadas e enigmática.' },
    ],
  },
  {
    name: 'Engenharia Química, Processos Industriais e Biotecnologia Industrial',
    description: 'Transformações químicas em escala industrial, polímeros, biorrefinarias e qualidade.',
    subcategories: [
      { name: 'Termodinâmica química e balanço de massa', description: 'Equilíbrio de fases, entalpia, cinética e simulação de processos.' },
      { name: 'Operações unitárias e reatores industriais', description: 'Destilação, filtração, trocadores de calor e catálise.' },
      { name: 'Polímeros, tintas, adesivos e cosméticos', description: 'Formulação industrial, plásticos técnicos e elastômeros.' },
      { name: 'Biocombustíveis e biorrefinarias', description: 'Etanol, biodiesel, biogás e aproveitamento de biomassa.' },
      { name: 'Controle de qualidade e normas ISO industriais', description: 'Boas práticas de fabricação, calibração e auditorias de processo.' },
      { name: 'Fermentação industrial e enzimas', description: 'Biorreatores, produção de insumos e biocatálise aplicada.' },
    ],
  },
  {
    name: 'Educação Especial, Inclusão Escolar e Alfabetização',
    description: 'Práticas pedagógicas inclusivas, línguas de sinais, Braille e formação básica.',
    subcategories: [
      { name: 'Libras e educação bilíngue de surdos', description: 'Gramática da Libras, intérpretes e cultura surda.' },
      { name: 'Sistema Braille e recursos táteis', description: 'Leitura tátil, audiodescrição e materiais acessíveis.' },
      { name: 'Transtorno do espectro autista na escola', description: 'Comunicação alternativa, adaptações sensoriais e inclusão.' },
      { name: 'Alfabetização e letramento infantil', description: 'Consciência fonológica, métodos de ensino e leitura inicial.' },
      { name: 'Educação de jovens e adultos (EJA)', description: 'Ensino supletivo, alfabetização tardia e inclusão educacional.' },
      { name: 'Atendimento educacional especializado (AEE)', description: 'Planos individualizados, salas de recursos e tecnologia assistiva.' },
    ],
  },
  {
    name: 'Cultura Popular Brasileira, Festas, Danças e Tradições Regionais',
    description: 'Manifestações folclóricas, festividades populares, danças e expressões artísticas do Brasil.',
    subcategories: [
      { name: 'Carnaval, blocos e escolas de samba', description: 'Enredos, sambas, desfiles, trio elétrico e fantasias.' },
      { name: 'Festas juninas, quadrilhas e forró', description: 'São João, xote, baião, arraiais e comidas típicas.' },
      { name: 'Bumba meu boi, maracatu e frevo', description: 'Toadas, nações de maracatu, sombrinhas e cortejos tradicionais.' },
      { name: 'Capoeira, samba de roda e jongos', description: 'Berimbau, rodas tradicionais e patrimônios afro-brasileiros.' },
      { name: 'Literatura de cordel e repente', description: 'Xilogravura, folhetos nordestinos, embolada e cantoria.' },
      { name: 'Artesanato regional e feiras culturais', description: 'Cerâmica, renda de bilro, entalhe e saberes manuais locais.' },
    ],
  },
  {
    name: 'Fisioterapia, Reabilitação Motora e Terapia Ocupacional',
    description: 'Especialidades voltadas à recuperação funcional, mobilidade, ergonomia e autonomia do paciente.',
    subcategories: [
      { name: 'Fisioterapia ortopédica e pós-operatória', description: 'Recuperação de ligamentos, articulações e ganho de amplitude motora.' },
      { name: 'Reabilitação neurológica e plasticidade cerebral', description: 'Tratamento funcional após AVC, lesões medulares e síndromes motoras.' },
      { name: 'Fisioterapia respiratória e cuidados intensivos', description: 'Manobras pulmonares, oxigenoterapia e desmame ventilatório.' },
      { name: 'Terapia ocupacional e autonomia funcional', description: 'Adaptação de atividades diárias, próteses e ambientes domésticos.' },
      { name: 'Ergonomia laboral e prevenção de lesões', description: 'Postura ocupacional, pausas ativas e redução de esforço repetitivo.' },
      { name: 'Fonoaudiologia clínica e distúrbios da voz', description: 'Reabilitação da deglutição, dicção, audição e saúde vocal.' },
    ],
  },
  {
    name: 'Psiquiatria Clínica, Saúde Mental Pública e Psicoterapias',
    description: 'Diagnóstico, tratamento clínico, abordagens terapêuticas e redes comunitárias de saúde mental.',
    subcategories: [
      { name: 'Transtornos de ansiedade e estresse agudo', description: 'Pânico, fobias, ansiedade generalizada e estratégias de manejo.' },
      { name: 'Depressão e transtornos do humor', description: 'Episódios depressivos, transtorno bipolar e cuidados longitudinais.' },
      { name: 'Medicina do sono e ritmos circadianos', description: 'Insônia, apneia do sono, cronobiologia e higiene do descanso.' },
      { name: 'Psicoterapia cognitivo-comportamental', description: 'Reestruturação cognitiva, exposição gradual e terapias baseadas em evidências.' },
      { name: 'Psicanálise e terapias psicodinâmicas', description: 'Tradições teóricas, inconsciente, transferência e história clínica.' },
      { name: 'Saúde mental comunitária e atenção psicossocial', description: 'Centros de acolhimento, prevenção ao adoecimento e políticas públicas.' },
    ],
  },
  {
    name: 'Engenharia Mecânica, Termodinâmica e Sistemas Fluidodinâmicos',
    description: 'Princípios físicos e projetos aplicados a máquinas térmicas, fluidos, motores e estruturas mecânicas.',
    subcategories: [
      { name: 'Termodinâmica aplicada e ciclos térmicos', description: 'Leis da termodinâmica, entropia, trocadores de calor e turbinas.' },
      { name: 'Escoamento industrial, bombas e turbomáquinas', description: 'Escoamento em dutos, compressores, bombas centrífugas e perda de carga.' },
      { name: 'Sistemas hidráulicos e pneumáticos industriais', description: 'Atuadores, válvulas proporcionais e automação por pressão de fluidos.' },
      { name: 'Motores de combustão interna e híbridos', description: 'Ciclos Otto e Diesel, eficiência energética e redução de emissões.' },
      { name: 'Resistência dos materiais e análise estrutural', description: 'Tensão, fadiga mecânica, elementos finitos e critérios de falha.' },
      { name: 'Refrigeração, climatização e sistemas HVAC', description: 'Bombas de calor, fluidos refrigerantes e conforto térmico predial.' },
    ],
  },
  {
    name: 'Energia Solar, Eólica, Hidrogênio e Armazenamento Elétrico',
    description: 'Tecnologias limpas de geração, conversão e estocagem de energia para a transição elétrica global.',
    subcategories: [
      { name: 'Energia solar fotovoltaica e usinas solares', description: 'Células de silício, inversores, geração distribuída e rastreamento solar.' },
      { name: 'Turbinas eólicas onshore e offshore', description: 'Aerogeradores, mapas de vento, fundações marítimas e integração à rede.' },
      { name: 'Hidrogênio verde e células a combustível', description: 'Eletrólise renovável, armazenamento seguro e descarbonização industrial.' },
      { name: 'Baterias de íons de lítio e estado sólido', description: 'Química de cátodos, densidade energética, reciclagem e segurança térmica.' },
      { name: 'Redes elétricas inteligentes e microrredes', description: 'Medidores avançados, resposta da demanda e operação ilhada resiliente.' },
      { name: 'Energia hidrelétrica, biomassa e geotérmica', description: 'Aproveitamento hídrico, biogás e calor terrestre para geração contínua.' },
    ],
  },
  {
    name: 'Estatística Avançada, Probabilidade e Inferência Causal',
    description: 'Fundamentos matemáticos da incerteza, modelagem probabilística, experimentação e causalidade.',
    subcategories: [
      { name: 'Distribuições de probabilidade e processos estocásticos', description: 'Cadeias de Markov, Brownian motion e distribuições multivariadas.' },
      { name: 'Inferência bayesiana e estatística computacional', description: 'Priores, posteriors, amostragem MCMC e atualização de crenças.' },
      { name: 'Testes de hipóteses e delineamento experimental', description: 'Testes A/B, poder estatístico, aleatorização e controle de viés.' },
      { name: 'Análise de regressão e modelos lineares', description: 'Mínimos quadrados, regressão logística e modelos generalizados.' },
      { name: 'Séries temporais e previsão estatística', description: 'Sazonalidade, ARIMA, decomposição e avaliação de acurácia preditiva.' },
      { name: 'Inferência causal e estudos observacionais', description: 'Grafos causais, variáveis instrumentais e diferenças em diferenças.' },
    ],
  },
  {
    name: 'Cinematografia, Roteiro, Direção e Montagem Audiovisual',
    description: 'Linguagem técnica e artística da criação de filmes, séries e obras audiovisuais.',
    subcategories: [
      { name: 'Linguagem cinematográfica e direção de fotografia', description: 'Enquadramento, iluminação dramática, lentes e paleta de cores.' },
      { name: 'Estrutura de roteiro e narrativa audiovisual', description: 'Arcos dramáticos, diálogos, escaletas e formatos de roteiro.' },
      { name: 'Montagem, ritmo e edição de imagem', description: 'Continuidade, cortes paralelos, montagem intelectual e tempo fílmico.' },
      { name: 'Desenho de som, trilha e mixagem de cinema', description: 'Foley, captação direta, paisagem sonora e espacialização em sala.' },
      { name: 'Direção de arte, cenografia e figurino', description: 'Construção visual de época, locações e identidade estética.' },
      { name: 'Efeitos visuais digitais e pós-produção', description: 'Composição, captura de movimento, color grading e CGI.' },
    ],
  },
  {
    name: 'Teatro Clássico, Dramaturgia, Ópera e Artes Circenses',
    description: 'História e práticas das artes cênicas presenciais, da tragédia antiga ao circo contemporâneo.',
    subcategories: [
      { name: 'Teatro grego, romano e renascentista', description: 'Tragédia, comédia clássica, commedia dell’arte e anfiteatros.' },
      { name: 'Dramaturgia moderna e teatro contemporâneo', description: 'Realismo, teatro épico, absurdo e encenações experimentais.' },
      { name: 'Teatro brasileiro e companhias históricas', description: 'Dramaturgos nacionais, grupos independentes e festivais cênicos.' },
      { name: 'Ópera, libretos e canto lírico', description: 'Vozes líricas, encenação operística e repertório internacional.' },
      { name: 'Artes circenses, acrobacia e palhaçaria', description: 'Trapézio, malabarismo, clown e companhias de circo novo.' },
      { name: 'Teatro de bonecos, sombras e formas animadas', description: 'Marionetes, mamulengos, manipulação direta e teatro visual.' },
    ],
  },
  {
    name: 'Geologia Estrutural, Vulcanologia, Sismologia e Paleontologia',
    description: 'Dinâmica interna da Terra, registros fósseis e processos responsáveis pela formação do relevo.',
    subcategories: [
      { name: 'Tectônica de placas e falhas geológicas', description: 'Subducção, dobramentos, cadeias montanhosas e deriva continental.' },
      { name: 'Vulcões ativos, magma e erupções históricas', description: 'Monitoramento vulcânico, fluxos piroclásticos e arcos de ilhas.' },
      { name: 'Terremotos, sismógrafos e tsunamis', description: 'Ondas sísmicas, escalas de magnitude e engenharia antissísmica.' },
      { name: 'Fósseis, dinossauros e extinções em massa', description: 'Paleobiologia, sítios fossilíferos e evolução dos vertebrados.' },
      { name: 'Minerais, rochas ígneas e metamórficas', description: 'Cristalografia, ciclo das rochas e identificação petrográfica.' },
      { name: 'Estratigrafia e escala de tempo geológico', description: 'Éons, eras, períodos e datação radiométrica de camadas.' },
    ],
  },
  {
    name: 'Contabilidade, Finanças Corporativas e Mercado de Capitais',
    description: 'Gestão financeira empresarial, auditoria, relatórios contábeis e instrumentos de investimento.',
    subcategories: [
      { name: 'Contabilidade gerencial e demonstrações financeiras', description: 'Balanço patrimonial, DRE, fluxo de caixa e indicadores contábeis.' },
      { name: 'Auditoria contábil e controles internos', description: 'Normas internacionais, compliance financeiro e detecção de distorções.' },
      { name: 'Valuation e avaliação de empresas', description: 'Fluxo de caixa descontado, múltiplos de mercado e custo de capital.' },
      { name: 'Bolsas de valores, ações e dividendos', description: 'Ofertas públicas, governança corporativa e análise fundamentalista.' },
      { name: 'Renda fixa, títulos públicos e debêntures', description: 'Curva de juros, marcação a mercado, rating de crédito e liquidez.' },
      { name: 'Derivativos, câmbio e proteção financeira', description: 'Contratos futuros, opções, swaps e estratégias de hedge.' },
    ],
  },
  {
    name: 'Cultura dos Povos Africanos, Diáspora e Patrimônio Afro-Brasileiro',
    description: 'História das civilizações africanas, diáspora atlântica e contribuições culturais afro-brasileiras.',
    subcategories: [
      { name: 'Reinos históricos e civilizações africanas', description: 'Mali, Songhai, Axum, Grande Zimbábue e rotas transaarianas.' },
      { name: 'Diáspora africana nas Américas', description: 'Trânsitos atlânticos, memórias, idiomas e trocas culturais.' },
      { name: 'Religiões de matriz africana no Brasil', description: 'Candomblé, umbanda, tambor de mina e preservação de terreiros.' },
      { name: 'Quilombos históricos e comunidades remanescentes', description: 'Palmares, resistência social e direitos territoriais quilombolas.' },
      { name: 'Pensamento intelectual e literatura africana', description: 'Autores clássicos e contemporâneos, filosofia ubuntu e ensaios.' },
      { name: 'Culinária, tecelagem e estética afro-diaspórica', description: 'Tecidos tradicionais, turbantes, gastronomia e artes visuais negras.' },
    ],
  },
  {
    name: 'Nefrologia, Hematologia, Imunologia Clínica e Alergologia',
    description: 'Especialidades médicas voltadas aos rins, sistema sanguíneo, defesas imunológicas e alergias.',
    subcategories: [
      { name: 'Doenças renais crônicas e diálise', description: 'Insuficiência renal, hemodiálise, prevenção e cuidado nefrológico.' },
      { name: 'Anemias, coagulação e doenças do sangue', description: 'Hemostasia, leucemias, hemofilia e banco de sangue clínico.' },
      { name: 'Imunodeficiências e doenças autoimunes', description: 'Lúpus, artrite sistêmica, vasculites e regulação imunológica.' },
      { name: 'Alergias respiratórias, alimentares e cutâneas', description: 'Rinite, anafilaxia, urticária e testes diagnósticos de sensibilidade.' },
      { name: 'Imunoterapia e transplantes clínicos', description: 'Dessensibilização, compatibilidade tecidual e acompanhamento pós-transplante.' },
      { name: 'Sorologia e interpretação de exames imunológicos', description: 'Anticorpos, biomarcadores inflamatórios e triagem laboratorial.' },
    ],
  },
  {
    name: 'Engenharia Naval, Portos, Hidrovias e Arquitetura Oceânica',
    description: 'Projeto de embarcações, logística portuária, navegação interior e engenharia em alto-mar.',
    subcategories: [
      { name: 'Projeto hidrodinâmico de cascos e propulsão', description: 'Estabilidade naval, hélices, resistência ao avanço e estaleiros.' },
      { name: 'Infraestrutura portuária e terminais de contêineres', description: 'Guindastes, calado, dragagem e operação intermodal marítima.' },
      { name: 'Hidrovias interiores, eclusas e navegação fluvial', description: 'Escoamento de carga por rios, barragens navegáveis e comboios.' },
      { name: 'Plataformas offshore e estruturas submarinas', description: 'Ancoragem oceânica, dutos submarinos e operações em águas profundas.' },
      { name: 'Segurança marítima e prevenção de naufrágios', description: 'Salvatagem, normas internacionais e resposta a derramamentos.' },
      { name: 'Sistemas de navegação, sonar e cartas náuticas', description: 'Posicionamento global marítimo, ecobatimetria e radares navais.' },
    ],
  },
  {
    name: 'Ciência de Dados, Aprendizado de Máquina e Visão Computacional',
    description: 'Métodos estatísticos e computacionais para análise de dados em escala e reconhecimento de padrões.',
    subcategories: [
      { name: 'Aprendizado supervisionado e classificação estatística', description: 'Árvores de decisão, florestas aleatórias e máquinas de vetores.' },
      { name: 'Agrupamento e aprendizado não supervisionado', description: 'Clusterização, redução de dimensionalidade e descoberta de perfis.' },
      { name: 'Redes neurais profundas e arquiteturas modernas', description: 'Redes convolucionais, transformers e otimização por gradiente.' },
      { name: 'Processamento de linguagem natural e modelos de texto', description: 'Tokenização, análise semântica, sumarização e tradução automática.' },
      { name: 'Detecção de objetos e segmentação de imagens', description: 'Reconhecimento visual, OCR avançado e análise de vídeo digital.' },
      { name: 'Engenharia de atributos e avaliação de modelos', description: 'Validação cruzada, métricas de erro, vieses e interpretabilidade.' },
    ],
  },
  {
    name: 'História Contemporânea, Século XX, Guerras Mundiais e Guerra Fria',
    description: 'Grandes transformações políticas, conflitos globais, descolonização e ordem mundial moderna.',
    subcategories: [
      { name: 'Primeira Guerra Mundial e reorganização europeia', description: 'Trincheiras, tratados de paz, queda de impérios e efeitos sociais.' },
      { name: 'Período entreguerras e grande depressão de 1929', description: 'Crises econômicas, ascensão de regimes autoritários e diplomacia.' },
      { name: 'Segunda Guerra Mundial e reconstrução pós-1945', description: 'Frentes globais, criação da ONU e recuperação econômica mundial.' },
      { name: 'Guerra Fria, corrida espacial e bipolaridade', description: 'Alianças militares, tensões nucleares e disputas geopolíticas.' },
      { name: 'Descolonização da Ásia e da África no século XX', description: 'Independências nacionais, conferência de Bandung e novos Estados.' },
      { name: 'Movimentos pelos direitos civis e democratizações', description: 'Lutas por igualdade, fim do apartheid e transições democráticas.' },
    ],
  },
  {
    name: 'Música Clássica, Orquestração, Compositores e Instrumentos',
    description: 'Tradição erudita ocidental, repertório sinfônico, organologia e práticas de interpretação musical.',
    subcategories: [
      { name: 'Períodos barroco, clássico e romântico', description: 'Evolução harmônica, formas musicais e contexto histórico erudito.' },
      { name: 'Sinfonias, concertos e música de câmara', description: 'Quartetos de cordas, sonatas e grandes obras orquestrais.' },
      { name: 'Instrumentos de cordas, sopros e percussão orquestral', description: 'Timbres, extensões sonoras, luteria e técnicas de execução.' },
      { name: 'Regência, orquestração e leitura de partituras', description: 'Arranjos para orquestra, batuta, dinâmica e interpretação.' },
      { name: 'Compositores eruditos brasileiros e latino-americanos', description: 'Obras nacionalistas, música de concerto e memória regional.' },
      { name: 'Música erudita do século XX e vanguarda', description: 'Atonalismo, minimalismo, música concreta e eletroacústica.' },
    ],
  },
  {
    name: 'Literatura Brasileira, Movimentos Literários e Autores Clássicos',
    description: 'História da produção literária no Brasil, suas escolas estéticas, prosa, poesia e prêmios.',
    subcategories: [
      { name: 'Barroco, arcadismo e romantismo brasileiro', description: 'Formação literária colonial, indianismo e poesia lírica.' },
      { name: 'Realismo, naturalismo e parnasianismo no Brasil', description: 'Crítica social, análise psicológica e rigor formal do século XIX.' },
      { name: 'Modernismo brasileiro e semanas culturais', description: 'Vanguardas estéticas, regionalismo de 1930 e renovação poética.' },
      { name: 'Poesia concreta e literatura pós-moderna nacional', description: 'Experimentação visual, metalinguagem e novas vozes literárias.' },
      { name: 'Prosa contemporânea e cronistas brasileiros', description: 'Contos, crônicas urbanas e narrativas atuais do país.' },
      { name: 'Prêmios literários, academias e cânone nacional', description: 'Prêmio Jabuti, Academia Brasileira de Letras e crítica literária.' },
    ],
  },
  {
    name: 'Esportes de Inverno, Esportes Radicais e Atividades ao Ar Livre',
    description: 'Modalidades de neve, gelo, aventura, montanha e esportes de ação em ambientes naturais.',
    subcategories: [
      { name: 'Esqui alpino, esqui cross-country e biatlo', description: 'Técnicas de descida, resistência em neve e provas olímpicas.' },
      { name: 'Patinação artística, velocidade e hóquei no gelo', description: 'Competições em pista congelada, coreografia e ligas internacionais.' },
      { name: 'Escalada esportiva, alpinismo e montanhismo', description: 'Vias em rocha, aclimatação, segurança vertical e expedições.' },
      { name: 'Surfe, skate, BMX e esportes de prancha', description: 'Manobras técnicas, campeonatos mundiais e cultura urbana/praiana.' },
      { name: 'Corrida de aventura, trilhas e orientação', description: 'Navegação por bússola, ultramaratonas de montanha e ecoturismo.' },
      { name: 'Paraquedismo, voo livre e mergulho recreativo', description: 'Asa-delta, parapente, apneia e protocolos de segurança ambiental.' },
    ],
  },
  {
    name: 'Engenharia Agronômica, Zootecnia, Silvicultura e Irrigação',
    description: 'Ciência aplicada à produção vegetal, manejo de solos, criação animal e conservação florestal.',
    subcategories: [
      { name: 'Fertilidade do solo, adubação e correção agrícola', description: 'Análise química, calagem, matéria orgânica e conservação do solo.' },
      { name: 'Sistemas de irrigação de precisão e fertirrigação', description: 'Gotejamento, pivô central, sensores de umidade e uso racional da água.' },
      { name: 'Manejo integrado de pragas e doenças vegetais', description: 'Controle biológico, monitoramento fitossanitário e resistência.' },
      { name: 'Melhoramento genético de plantas e sementes', description: 'Cultivares adaptadas, vigor híbrido e segurança alimentar.' },
      { name: 'Produção animal sustentável e nutrição de rebanhos', description: 'Bem-estar produtivo, pastagens rotacionadas e sanidade veterinária.' },
      { name: 'Silvicultura, manejo florestal e reflorestamento', description: 'Recuperação de matas nativas, espécies florestais e carbono.' },
    ],
  },
  {
    name: 'Filosofia Oriental, Ética Antiga, Estética e Epistemologia',
    description: 'Tradições filosóficas da Ásia, fundamentos do agir moral, teoria do belo e crítica do conhecimento.',
    subcategories: [
      { name: 'Confucionismo, taoismo e pensamento chinês', description: 'Harmonia social, natureza, virtude e textos clássicos chineses.' },
      { name: 'Filosofia indiana, vedanta e lógica budista', description: 'Escolas ortodoxas, consciência, impermanência e argumentação.' },
      { name: 'Ética das virtudes, dever e consequencialismo', description: 'Grandes teorias normativas, dilemas morais e filosofia prática.' },
      { name: 'Estética, teoria da arte e filosofia do belo', description: 'Experiência estética, juízo de gosto e função cultural da arte.' },
      { name: 'Epistemologia, justificação e teoria do conhecimento', description: 'Crença verdadeira justificada, ceticismo e limites do saber.' },
      { name: 'Lógica simbólica, argumentação e falácias', description: 'Cálculo proposicional, validade dedutiva e pensamento crítico.' },
    ],
  },
  {
    name: 'Arquitetura Moderna, Sustentável, Paisagismo e Design de Interiores',
    description: 'Correntes arquitetônicas, soluções ecológicas, integração paisagística e desenho de ambientes.',
    subcategories: [
      { name: 'Movimento moderno e brutalismo arquitetônico', description: 'Concreto aparente, planta livre e ícones urbanos do século XX.' },
      { name: 'Arquitetura bioclimática e certificações verdes', description: 'Ventilação cruzada, eficiência energética e materiais de baixo impacto.' },
      { name: 'Paisagismo ecológico e parques urbanos', description: 'Jardins de chuva, arborização nativa e praças de convivência.' },
      { name: 'Acústica arquitetônica e iluminação natural', description: 'Conforto ambiental, claraboias, isolamento sonoro e auditórios.' },
      { name: 'Restauração de edifícios históricos e tombamento', description: 'Conservação estrutural, retrofit e valorização patrimonial.' },
      { name: 'Planejamento de espaços interiores e mobiliário funcional', description: 'Ergonomia residencial, circulação e escolha sustentável de materiais.' },
    ],
  },
  {
    name: 'Gastroenterologia, Hepatologia, Urologia e Ginecologia Clínica',
    description: 'Especialidades médicas dedicadas aos sistemas digestório, hepático, urinário e reprodutor.',
    subcategories: [
      { name: 'Doenças inflamatórias intestinais e microbiota', description: 'Retocolite, doença de Crohn e saúde do microbioma digestivo.' },
      { name: 'Hepatologia clínica, cirrose e saúde do fígado', description: 'Hepatites, esteatose hepática e manejo de doenças crônicas do fígado.' },
      { name: 'Urologia, próstata e saúde do trato urinário', description: 'Litíase renal, infecções urinárias e cuidado urológico masculino.' },
      { name: 'Ginecologia, obstetrícia e medicina reprodutiva', description: 'Saúde da mulher, pré-natal, fertilidade e cuidados ginecológicos.' },
      { name: 'Endoscopia digestiva e diagnóstico por imagem abdominal', description: 'Colonoscopia, exames minimamente invasivos e rastreamento precoce.' },
      { name: 'Prevenção do câncer digestivo e ginecológico', description: 'Protocolos de triagem, vacinação e acompanhamento preventivo.' },
    ],
  },
  {
    name: 'Engenharia de Produção, Pesquisa Operacional e Qualidade Industrial',
    description: 'Modelagem matemática, gestão de operações, qualidade e eficiência em cadeias produtivas.',
    subcategories: [
      { name: 'Otimização linear e programação matemática', description: 'Programação inteira, alocação de recursos e algoritmos de decisão.' },
      { name: 'Simulação de sistemas produtivos e filas', description: 'Modelos de eventos discretos, gargalos e capacidade operacional.' },
      { name: 'Controle estatístico de processo e Seis Sigma', description: 'Cartas de controle, variabilidade industrial e redução de defeitos.' },
      { name: 'Gestão da cadeia de suprimentos e estoques', description: 'Planejamento de demanda, nível de serviço e compras estratégicas.' },
      { name: 'Manufatura enxuta e melhoria contínua', description: 'Filosofia lean, kanban, kaizen e eliminação de desperdícios.' },
      { name: 'Confiabilidade industrial e manutenção preventiva', description: 'Manutenção preditiva, MTBF e gestão de ativos industriais.' },
    ],
  },
  {
    name: 'Banco de Dados, Sistemas Distribuídos e Computação em Nuvem',
    description: 'Fundamentos de persistência, escalabilidade horizontal, consenso e arquiteturas modernas em nuvem.',
    subcategories: [
      { name: 'Bancos relacionais, SQL e modelagem normalizada', description: 'Transações ACID, índices B-tree, otimização de consultas e integridade.' },
      { name: 'Bancos NoSQL, documentos e grafos distribuídos', description: 'Particionamento, consistência eventual e bancos chave-valor.' },
      { name: 'Consenso distribuído, replicação e tolerância a falhas', description: 'Algoritmos Raft e Paxos, teorema CAP e alta disponibilidade.' },
      { name: 'Contêineres, orquestração e arquitetura serverless', description: 'Empacotamento de aplicações, escalonamento automático e microsserviços.' },
      { name: 'Mensageria assíncrona, filas e streaming de eventos', description: 'Desacoplamento por tópicos, processamento em tempo real e backpressure.' },
      { name: 'Observabilidade distribuída, tracing e métricas', description: 'Telemetria OpenTelemetry, alertas proativos e análise de latência.' },
    ],
  },
  {
    name: 'Sociologia Urbana, Movimentos Sociais, Cultura e Desigualdade',
    description: 'Análise das cidades, estratificação socioeconômica, ações coletivas e dinâmicas culturais.',
    subcategories: [
      { name: 'Segregação espacial, moradia e direito à cidade', description: 'Gentrificação, periferias urbanas e acesso a serviços públicos.' },
      { name: 'Sociologia do trabalho e transformações ocupacionais', description: 'Informalidade, plataformização, sindicatos e futuro do emprego.' },
      { name: 'Estratificação social, renda e mobilidade', description: 'Classes sociais, desigualdade estrutural e oportunidades intergeracionais.' },
      { name: 'Movimentos sociais contemporâneos e ação coletiva', description: 'Redes cívicas, participação popular e pautas socioambientais.' },
      { name: 'Sociologia da educação e desigualdades escolares', description: 'Acesso ao ensino, capital cultural e inclusão educacional.' },
      { name: 'Violência urbana, segurança cidadã e políticas públicas', description: 'Prevenção social, justiça restaurativa e mediação comunitária.' },
    ],
  },
  {
    name: 'Rádio, Podcasting, Jornalismo Digital e Comunicação Sonora',
    description: 'História, produção editorial e ecossistema contemporâneo das mídias de áudio e rádio.',
    subcategories: [
      { name: 'História do rádio e emissoras públicas', description: 'Era de ouro do rádio, transmissão educativa e cobertura regional.' },
      { name: 'Produção, roteiro e edição de podcasts', description: 'Captação limpa, narrativa em episódios e pós-produção sonora.' },
      { name: 'Narrativas sonoras, reportagem em áudio e audiolivros', description: 'Documentários em áudio, ambientação e acessibilidade literária.' },
      { name: 'Radioamadorismo, ondas curtas e telecomunicação comunitária', description: 'Estações independentes, rádio de emergência e antenas.' },
      { name: 'Estratégias de distribuição e redes de áudio digital', description: 'Feeds RSS, agregadores, métricas de escuta e sustentabilidade.' },
      { name: 'Ética, checagem e linguagem no jornalismo sonoro', description: 'Clareza oral, verificação de fontes e pluralidade de vozes.' },
    ],
  },
  {
    name: 'Escultura, Gravura, Cerâmica Artística e Artes Têxteis',
    description: 'Linguagens visuais tridimensionais, técnicas tradicionais de impressão e ofícios artísticos manuais.',
    subcategories: [
      { name: 'Escultura clássica, renascentista e contemporânea', description: 'Mármore, bronze, modelagem e intervenções escultóricas atuais.' },
      { name: 'Xilogravura, gravura em metal e serigrafia', description: 'Matrizes de madeira, água-forte, litografia e impressão artística.' },
      { name: 'Cerâmica utilitária, porcelana e escultura em barro', description: 'Queima em alta temperatura, esmaltes e tradições oleiras.' },
      { name: 'Tecelagem manual, bordado e tapeçaria artística', description: 'Teares artesanais, tramas naturais e arte têxtil contemporânea.' },
      { name: 'Ourivesaria, vidro soprado e artes do fogo', description: 'Joalheria autoral, vitrais e conformação térmica de materiais.' },
      { name: 'Instalações tridimensionais e arte pública urbana', description: 'Intervenções site-specific, memoriais e escultura no espaço coletivo.' },
    ],
  },
  {
    name: 'Artes Marciais Tradicionais, Esportes de Luta e Defesa Pessoal',
    description: 'História, técnica, competições esportivas e fundamentos éticos das modalidades marciais.',
    subcategories: [
      { name: 'Judô, jiu-jítsu e modalidades de projeção e solo', description: 'Alavancas, imobilizações, graduações e competições internacionais.' },
      { name: 'Karatê, taekwondo, kung fu e estilos orientais', description: 'Katas, formas tradicionais, velocidade e disciplina corporal.' },
      { name: 'Boxe, muay thai e esportes de trocação', description: 'Esquiva, jogo de pernas, categorias de peso e arbitragem.' },
      { name: 'Esgrima esportiva e técnicas clássicas de duelo', description: 'Florete, espada, sabre e história europeia da esgrima.' },
      { name: 'Luta olímpica livre e greco-romana', description: 'Técnicas de domínio, pontuação e tradições olímpicas milenares.' },
      { name: 'Aikido, defesa pessoal urbana e filosofia marcial', description: 'Controle de equilíbrio, prevenção de conflitos e etiqueta dojo.' },
    ],
  },
  {
    name: 'Botânica Sistemática, Micologia, Zoologia de Invertebrados e Entomologia',
    description: 'Estudo da diversidade vegetal, fúngica e da imensa fauna de invertebrados do planeta.',
    subcategories: [
      { name: 'Taxonomia vegetal, briófitas, samambaias e angiospermas', description: 'Classificação filogenética, herbários e diversidade botânica.' },
      { name: 'Fisiologia vegetal, fotossíntese e hormônios de plantas', description: 'Transporte de seiva, floração e adaptação ao estresse hídrico.' },
      { name: 'Micologia, cogumelos, leveduras e fungos ecológicos', description: 'Decompositores, micorrizas e aplicações biotecnológicas dos fungos.' },
      { name: 'Entomologia, polinizadores e ecossistemas de insetos', description: 'Abelhas, borboletas, besouros e importância ecológica da polinização.' },
      { name: 'Aracnídeos, crustáceos e moluscos terrestres e marinhos', description: 'Morfologia, habitats e relevância na cadeia alimentar.' },
      { name: 'Relações ecológicas simbióticas entre plantas e fauna', description: 'Coevolução, dispersão de sementes e mutualismo natural.' },
    ],
  },
  {
    name: 'Economia Internacional, Políticas Comerciais e Moedas Globais',
    description: 'Relações econômicas entre países, acordos de comércio, câmbio e governança financeira multilateral.',
    subcategories: [
      { name: 'Balanço de pagamentos e reservas internacionais', description: 'Transações correntes, conta de capital e solvência externa.' },
      { name: 'Blocos econômicos, acordos aduaneiros e tarifas', description: 'Mercosul, União Europeia, zonas de livre comércio e regras de origem.' },
      { name: 'Organismos multilaterais e financiamento ao desenvolvimento', description: 'FMI, Banco Mundial, OMC e cooperação econômica internacional.' },
      { name: 'Regimes cambiais, inflação global e taxas de juros', description: 'Câmbio flutuante, paridade de poder de compra e política monetária.' },
      { name: 'Fluxos de investimento direto estrangeiro', description: 'Multinacionais, cadeias globais de valor e transferências tecnológicas.' },
      { name: 'Integração financeira e comércio sul-sul', description: 'Parcerias emergentes, infraestrutura regional e moedas locais.' },
    ],
  },
  {
    name: 'Patrimônio Imaterial, Línguas Lusófonas e Cultura da CPLP',
    description: 'Diversidade linguística, literária, musical e cultural compartilhada pelos países de língua portuguesa.',
    subcategories: [
      { name: 'Variantes do português no Brasil, Portugal e África', description: 'Sotaques, léxico, gramática e enriquecimento mútuo do idioma.' },
      { name: 'Literaturas africanas de língua portuguesa', description: 'Autores de Angola, Moçambique, Cabo Verde, Guiné-Bissau e São Tomé.' },
      { name: 'Tradições orais e música dos países lusófonos', description: 'Fado, morna, semba, marrabenta e intercâmbios musicais.' },
      { name: 'Acordos ortográficos e preservação linguística lusófona', description: 'Histórico de reformas, vocabulários comuns e ensino internacional.' },
      { name: 'Patrimônio arquitetônico comum na lusofonia', description: 'Azulejaria, fortalezas históricas e centros urbanos tombados.' },
      { name: 'Cooperação científica e cultural entre países da CPLP', description: 'Intercâmbio universitário, museus e projetos de conhecimento aberto.' },
    ],
  },
];

const GENERAL_CATEGORY_META_MAP = new Map<
  string,
  { description?: string; parentName: string; isGroup: boolean }
>();

for (const group of GENERAL_CATEGORY_TREE) {
  GENERAL_CATEGORY_META_MAP.set(categoryLookupKeyInternal(group.name), {
    description: group.description,
    parentName: '',
    isGroup: true,
  });
  for (const sub of group.subcategories) {
    GENERAL_CATEGORY_META_MAP.set(categoryLookupKeyInternal(sub.name), {
      description: sub.description,
      parentName: group.name,
      isGroup: false,
    });
  }
}

export function isKnownGeneralCategory(rawName: string): boolean {
  return GENERAL_CATEGORY_META_MAP.has(categoryLookupKeyInternal(rawName));
}

export function getGeneralCategoryMeta(rawName: string): {
  description?: string;
  parentName: string;
  isGroup: boolean;
} | null {
  return GENERAL_CATEGORY_META_MAP.get(categoryLookupKeyInternal(rawName)) || null;
}

const ADMIN_CATEGORY_META_MAP = new Map<
  string,
  { description: string; adminHash?: string; parentName: string; isGroup: boolean }
>();

ADMIN_CATEGORY_META_MAP.set(categoryLookupKeyInternal(ADMIN_CATEGORY_SCOPE_ROOT), {
  description:
    'Raiz de todas as categorias e subcategorias administrativas e de uso interno (GEW.19.C.1324.7EA).',
  adminHash: '#/admin',
  parentName: '',
  isGroup: true,
});

for (const group of ADMINISTRATIVE_CATEGORY_TREE) {
  ADMIN_CATEGORY_META_MAP.set(categoryLookupKeyInternal(group.name), {
    description: group.description,
    adminHash: group.adminHash,
    parentName: ADMIN_CATEGORY_SCOPE_ROOT,
    isGroup: true,
  });
  for (const sub of group.subcategories) {
    ADMIN_CATEGORY_META_MAP.set(categoryLookupKeyInternal(sub.name), {
      description: sub.description,
      adminHash: sub.adminHash || group.adminHash,
      parentName: group.name,
      isGroup: false,
    });
  }
}

function categoryLookupKeyInternal(raw: string): string {
  return (raw || '')
    .split('|')[0]
    .trim()
    .replace(/^:?(?:Categoria|Category):/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function isAdministrativeCategory(rawName: string): boolean {
  const key = categoryLookupKeyInternal(rawName);
  return ADMIN_CATEGORY_META_MAP.has(key);
}

export function getAdminCategoryMeta(rawName: string): {
  description: string;
  adminHash?: string;
  parentName: string;
  isGroup: boolean;
} | null {
  return ADMIN_CATEGORY_META_MAP.get(categoryLookupKeyInternal(rawName)) || null;
}

export interface ParsedCategoryTag {
  name: string;
  sortKey?: string;
}

export interface CategoryIndexEntry {
  key: string; // normalized lowercase accent-folded key
  displayName: string;
  slug: string;
  categoryArticle?: Article;
  isHidden: boolean;
  memberArticles: Article[];
  memberMatchSources: Map<string, 'tag' | 'link' | 'both'>;
  subcategoryKeys: Set<string>;
  parentNames: string[];
  isAdministrative?: boolean;
  description?: string;
  adminHash?: string;
}

export interface CategoryDirectoryNode {
  key: string;
  displayName: string;
  slug: string;
  isHidden: boolean;
  isAdministrative: boolean;
  description?: string;
  adminHash?: string;
  pageCount: number;
  memberArticles: Article[];
  subcategories: CategoryDirectoryNode[];
}

export interface FullCategoryDirectory {
  allParents: CategoryDirectoryNode[];
  generalParents: CategoryDirectoryNode[];
  adminParents: CategoryDirectoryNode[];
  totalCategories: number;
  totalSubcategories: number;
  totalArticlesIndexed: number;
}

export interface CategoryMemberPageItem {
  article: Article;
  sortKey: string;
  matchSource?: 'tag' | 'link' | 'both';
}

export interface CategorySubcategoryItem {
  name: string;
  slug: string;
  sortKey: string;
  pageCount: number;
  subCount: number;
  exists: boolean;
  isHidden: boolean;
  summary?: string;
}

export interface LetterGroup<T> {
  letter: string;
  items: T[];
}

export interface CategoryPageDetails {
  categoryName: string;
  slug: string;
  categoryArticle?: Article;
  isVirtual: boolean;
  isHidden: boolean;
  parentCategories: string[];
  subcategories: CategorySubcategoryItem[];
  subcategoryGroups: LetterGroup<CategorySubcategoryItem>[];
  pages: CategoryMemberPageItem[];
  pageGroups: LetterGroup<CategoryMemberPageItem>[];
  totalSubcategories: number;
  totalPages: number;
}

/**
 * Normaliza o nome de uma categoria removendo prefixo de namespace, sortKey e underscores.
 */
export function normalizeCategoryName(raw: string): string {
  const withoutSort = (raw || '').split('|')[0] || '';
  return withoutSort
    .trim()
    .replace(/^:?(?:Categoria|Category):/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function categoryCanonicalKey(raw: string): string {
  return normalizeCategoryName(raw).toLowerCase();
}

/**
 * Chave canônica sem diacríticos para correspondência resiliente entre tags, links e páginas de categoria.
 */
export function categoryLookupKey(raw: string): string {
  return normalizeCategoryName(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Constrói o slug canônico MediaWiki (Namespace 14) para uma categoria.
 */
export function buildCategorySlug(categoryName: string): string {
  const clean = normalizeCategoryName(categoryName);
  return `Categoria:${clean.replace(/\s+/g, '_')}`;
}

/**
 * Faz o parse do conteúdo interno de [[Categoria:Nome|ChaveDeOrdenação]]
 * ou de caminhos hierárquicos [[Categoria:Pai > Subcategoria]].
 */
export function parseCategoryTag(rawInner: string): ParsedCategoryTag {
  const pipeIdx = (rawInner || '').indexOf('|');
  const rawPath = pipeIdx === -1 ? rawInner : rawInner.slice(0, pipeIdx);
  const rawSort = pipeIdx === -1 ? undefined : rawInner.slice(pipeIdx + 1).trim();

  if (rawPath.includes('>')) {
    const segments = rawPath
      .split('>')
      .map(s => normalizeCategoryName(s))
      .filter(Boolean);
    if (segments.length >= 2) {
      return {
        name: segments[segments.length - 1],
        sortKey: rawSort,
      };
    }
  }

  return {
    name: normalizeCategoryName(rawPath),
    ...(rawSort !== undefined ? { sortKey: rawSort } : {}),
  };
}

/**
 * Extrai arestas explícitas pai -> subcategoria de tags [[Categoria:Pai > Subcategoria]] no wikitexto.
 */
export function extractInlineSubcategoryEdges(
  wikitext: string
): Array<{ parent: string; child: string }> {
  const cleaned = stripMaskedCodeForCategoryScan(wikitext);
  const edges: Array<{ parent: string; child: string }> = [];
  const regex = /\[\[\s*(?:Category|Categoria)\s*:([^\]|]+)(?:\|[^\]]*)?\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const rawPath = match[1];
    if (!rawPath.includes('>')) continue;
    const segments = rawPath
      .split('>')
      .map(s => normalizeCategoryName(s))
      .filter(Boolean);
    for (let i = 0; i < segments.length - 1; i += 1) {
      edges.push({ parent: segments[i], child: segments[i + 1] });
    }
  }
  return edges;
}

/**
 * Verifica se o wikitexto de uma página de categoria marca __HIDDENCAT__.
 */
export function isHiddenCategoryWikitext(wikitext?: string): boolean {
  if (!wikitext) return false;
  return /__HIDDENCAT__|\{\{\s*(?:Categoria\s+oculta|Hidden\s+category|HIDDENCAT)\s*\}\}/i.test(
    wikitext
  );
}

function stripMaskedCodeForCategoryScan(wikitext: string): string {
  return (wikitext || '')
    .replace(/<nowiki>[\s\S]*?<\/nowiki>/gi, '')
    .replace(/<(?:syntaxhighlight|source)(?:\s+[^>]*)?>[\s\S]*?<\/(?:syntaxhighlight|source)>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<pre(?:\s+[^>]*)?>[\s\S]*?<\/pre>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Extrai categorias (ignorando links inline [[:Categoria:...]]) e {{DEFAULTSORT:...}} de um wikitexto.
 */
export function extractCategoriesAndSortKeys(wikitext: string): {
  categories: ParsedCategoryTag[];
  defaultSort?: string;
} {
  const cleaned = stripMaskedCodeForCategoryScan(wikitext);
  const defaultSortMatch = cleaned.match(/\{\{\s*DEFAULTSORT\s*:([^}]+)\}\}/i);
  const defaultSort = defaultSortMatch ? defaultSortMatch[1].trim() : undefined;

  const categories: ParsedCategoryTag[] = [];
  const seen = new Set<string>();
  const regex = /\[\[\s*(Category|Categoria)\s*:([^\]]+)\]\]/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleaned)) !== null) {
    const parsed = parseCategoryTag(match[2]);
    if (!parsed.name) continue;
    const key = categoryLookupKey(parsed.name);
    if (!seen.has(key)) {
      seen.add(key);
      categories.push(parsed);
    }
  }

  return { categories, defaultSort };
}

/**
 * Extrai links explícitos para páginas de categoria inseridos dentro do corpo do artigo
 * ([[:Categoria:Nome]], [[:Category:Nome]], {{#categorytree:Nome}}, links #/wiki/Categoria:Nome).
 */
export function extractCategoryLinksFromWikitext(wikitext: string): ParsedCategoryTag[] {
  const cleaned = stripMaskedCodeForCategoryScan(wikitext);
  const results: ParsedCategoryTag[] = [];
  const seen = new Set<string>();

  const pushCategory = (rawName: string) => {
    const clean = normalizeCategoryName(rawName);
    if (!clean) return;
    const key = categoryLookupKey(clean);
    if (!seen.has(key)) {
      seen.add(key);
      results.push({ name: clean });
    }
  };

  // 1. Inline MediaWiki category links: [[:Categoria:Foo]] or [[:Category:Foo|Label]]
  const inlineLinkRegex = /\[\[\s*:\s*(?:Category|Categoria)\s*:([^\]]+)\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = inlineLinkRegex.exec(cleaned)) !== null) {
    const parsed = parseCategoryTag(match[1]);
    if (parsed.name) pushCategory(parsed.name);
  }

  // 2. {{#categorytree:Foo}} or {{#categorytree:Categoria:Foo|...}}
  const treeRegex = /\{\{\s*#categorytree\s*:([^|}]+)[^}]*\}\}/gi;
  while ((match = treeRegex.exec(cleaned)) !== null) {
    pushCategory(match[1]);
  }

  // 3. HTML/Markdown links targeting #/wiki/Categoria:Foo or /wiki/Category:Foo
  const hrefRegex = /(?:href\s*=\s*["']|\]\()([^"')\s>]*\/wiki\/([^"'#?\s)>]+))/gi;
  while ((match = hrefRegex.exec(cleaned)) !== null) {
    const rawSlug = match[2];
    let decoded = rawSlug;
    try {
      decoded = decodeURIComponent(rawSlug);
    } catch {
      decoded = rawSlug;
    }
    const parsed = parseTitle(decoded);
    if (parsed.namespaceId === 14 && parsed.baseTitle) {
      pushCategory(parsed.baseTitle);
    }
  }

  return results;
}

/**
 * Resolve a chave de ordenação efetiva de um artigo dentro de uma categoria alvo.
 */
export function resolvePageSortKey(article: Article, targetCategoryName: string): string {
  const targetKey = categoryLookupKey(targetCategoryName);
  const { categories, defaultSort } = extractCategoriesAndSortKeys(article.wikitext || '');

  const explicit = categories.find(c => categoryLookupKey(c.name) === targetKey);
  if (explicit?.sortKey !== undefined && explicit.sortKey !== '') {
    return explicit.sortKey;
  }

  if (defaultSort) {
    return defaultSort;
  }

  const parsedTitle = parseTitle(article.title || article.slug);
  if (parsedTitle.namespaceId === 14) {
    return parsedTitle.baseTitle || article.title;
  }

  return (article.title || article.slug || '').trim();
}

/**
 * Determina o cabeçalho de índice alfabético ao estilo Wikipédia (*, 0-9, A-Z).
 */
export function getInitialBucket(sortKey: string): string {
  const trimmed = (sortKey || '').trim();
  if (!trimmed) return '*';

  const firstChar = trimmed.charAt(0);
  if (/[0-9]/.test(firstChar)) return '0–9';

  const normalized = firstChar
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  if (/[A-Z]/.test(normalized)) {
    return normalized;
  }

  return '*';
}

/**
 * Ordena e agrupa itens por letra inicial (como nas páginas de categoria da Wikipédia).
 */
export function groupByInitialLetter<T>(
  items: T[],
  getSortKey: (item: T) => string
): LetterGroup<T>[] {
  const sorted = [...items].sort((a, b) => {
    const keyA = getSortKey(a);
    const keyB = getSortKey(b);
    return keyA.localeCompare(keyB, 'pt-BR', { sensitivity: 'base', numeric: true });
  });

  const buckets = new Map<string, T[]>();
  for (const item of sorted) {
    const bucket = getInitialBucket(getSortKey(item));
    if (!buckets.has(bucket)) {
      buckets.set(bucket, []);
    }
    buckets.get(bucket)!.push(item);
  }

  const bucketKeys = Array.from(buckets.keys()).sort((a, b) => {
    if (a === '*') return -1;
    if (b === '*') return 1;
    if (a === '0–9') return -1;
    if (b === '0–9') return 1;
    return a.localeCompare(b, 'pt-BR');
  });

  return bucketKeys.map(letter => ({
    letter,
    items: buckets.get(letter)!,
  }));
}

/**
 * Retorna a lista efetiva de categorias de um artigo (combinando wikitexto e array persistido).
 */
export function getEffectiveArticleCategories(article: Article): string[] {
  const fromWikitext = extractCategoriesAndSortKeys(article.wikitext || '').categories.map(c => c.name);
  const fromField = (article.categories || []).map(normalizeCategoryName).filter(Boolean);

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const cat of [...fromWikitext, ...fromField]) {
    const key = categoryLookupKey(cat);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(cat);
    }
  }
  return merged;
}

/**
 * Resolve as categorias para exibição em leitores e pré-visualizações combinando
 * tags extraídas diretamente do wikitexto, categorias vindas de templates (Parsoid)
 * e fallback de metadados do artigo quando o wikitexto não possui tags próprias.
 */
export function resolveArticleDisplayCategories(
  article?: Partial<Article> | null,
  parsedCategories?: string[]
): string[] {
  const fromWikitext = article?.wikitext
    ? extractCategoriesAndSortKeys(article.wikitext).categories.map(c => c.name)
    : [];
  const fromParsed = (parsedCategories || []).map(normalizeCategoryName).filter(Boolean);
  const fromField = (article?.categories || []).map(normalizeCategoryName).filter(Boolean);

  const authoritative = [...fromParsed, ...fromWikitext];
  const source = authoritative.length > 0 ? authoritative : fromField;

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const cat of source) {
    const key = categoryLookupKey(cat);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(cat);
    }
  }
  return merged;
}

/**
 * Constrói o índice completo de categorias, membros e hierarquia pai/filho de toda a wiki.
 * - `includeAdminTaxonomy`: inclui todas as categorias e subcategorias administrativas (GEW.19.C.1324.7EA).
 * - `includeGeneralTaxonomy`: inclui a taxonomia enciclopédica geral de categorias e subcategorias (GEW.19.C.1323.7EA).
 */
export function buildCategoryIndex(
  allArticles: Article[],
  options?: { includeAdminTaxonomy?: boolean; includeGeneralTaxonomy?: boolean }
): Map<string, CategoryIndexEntry> {
  const index = new Map<string, CategoryIndexEntry>();

  const ensureEntry = (rawName: string): CategoryIndexEntry | null => {
    const displayName = normalizeCategoryName(rawName);
    if (!displayName) return null;
    const key = categoryLookupKey(displayName);
    if (!index.has(key)) {
      const adminMeta = getAdminCategoryMeta(displayName);
      const generalMeta = !adminMeta ? getGeneralCategoryMeta(displayName) : null;
      index.set(key, {
        key,
        displayName,
        slug: buildCategorySlug(displayName),
        isHidden: false,
        memberArticles: [],
        memberMatchSources: new Map<string, 'tag' | 'link' | 'both'>(),
        subcategoryKeys: new Set<string>(),
        parentNames: [],
        isAdministrative: Boolean(adminMeta),
        description: adminMeta?.description || generalMeta?.description,
        adminHash: adminMeta?.adminHash,
      });
    }
    return index.get(key)!;
  };

  // 0a. Registrar taxonomia enciclopédica geral oficial quando solicitado (GEW.19.C.1323.7EA)
  if (options?.includeGeneralTaxonomy) {
    for (const group of GENERAL_CATEGORY_TREE) {
      const groupEntry = ensureEntry(group.name);
      for (const sub of group.subcategories) {
        const subEntry = ensureEntry(sub.name);
        if (groupEntry && subEntry && subEntry.key !== groupEntry.key) {
          // Respeita mapeamentos mais específicos (ex.: Software Livre -> Software) quando presentes no mesmo grupo
          const mapped = CATEGORY_HIERARCHY_PARENTS[subEntry.displayName];
          const mappedEntry =
            mapped && mapped !== group.name && mapped !== sub.name ? ensureEntry(mapped) : null;
          const targetParent =
            mappedEntry && mappedEntry.key !== subEntry.key && !mappedEntry.isAdministrative
              ? mappedEntry
              : groupEntry;

          if (targetParent.key !== groupEntry.key) {
            groupEntry.subcategoryKeys.add(targetParent.key);
            if (
              !targetParent.parentNames.some(p => categoryLookupKey(p) === groupEntry.key) &&
              targetParent.displayName !== groupEntry.displayName
            ) {
              targetParent.parentNames.push(groupEntry.displayName);
            }
          }

          targetParent.subcategoryKeys.add(subEntry.key);
          if (!subEntry.parentNames.some(p => categoryLookupKey(p) === targetParent.key)) {
            subEntry.parentNames.push(targetParent.displayName);
          }
        }
      }
    }
  }

  // 0b. Registrar taxonomia administrativa oficial quando solicitado (GEW.19.C.1324.7EA)
  if (options?.includeAdminTaxonomy) {
    const rootAdmin = ensureEntry(ADMIN_CATEGORY_SCOPE_ROOT);
    for (const group of ADMINISTRATIVE_CATEGORY_TREE) {
      const groupEntry = ensureEntry(group.name);
      if (rootAdmin && groupEntry && groupEntry.key !== rootAdmin.key) {
        rootAdmin.subcategoryKeys.add(groupEntry.key);
        if (!groupEntry.parentNames.some(p => categoryLookupKey(p) === rootAdmin.key)) {
          groupEntry.parentNames.push(rootAdmin.displayName);
        }
      }
      for (const sub of group.subcategories) {
        const subEntry = ensureEntry(sub.name);
        if (groupEntry && subEntry && subEntry.key !== groupEntry.key) {
          groupEntry.subcategoryKeys.add(subEntry.key);
          if (!subEntry.parentNames.some(p => categoryLookupKey(p) === groupEntry.key)) {
            subEntry.parentNames.push(groupEntry.displayName);
          }
        }
      }
    }
  }

  // 1. Registrar páginas explícitas do namespace 14 (Categoria: / Category:)
  for (const art of allArticles) {
    const parsed = parseTitle(art.slug || art.title);
    if (parsed.namespaceId === 14 || art.namespace === 14) {
      const catBase =
        parsed.namespaceId === 14
          ? parsed.baseTitle
          : normalizeCategoryName(art.title || art.slug);
      const entry = ensureEntry(catBase);
      if (entry) {
        entry.categoryArticle = art;
        entry.displayName = catBase.trim() || entry.displayName;
        entry.slug = buildCategorySlug(entry.displayName);
        entry.isHidden = isHiddenCategoryWikitext(art.wikitext);
        if (art.summary && !entry.description) {
          entry.description = art.summary;
        }
      }
    }
  }

  // 2. Registrar associações de artigos (tag, article.categories, link e caminho Pai > Sub)
  for (const art of allArticles) {
    const parsed = parseTitle(art.slug || art.title);
    const effectiveCats = getEffectiveArticleCategories(art);
    const linkedCats = extractCategoryLinksFromWikitext(art.wikitext || '').map(c => c.name);
    const inlineEdges = extractInlineSubcategoryEdges(art.wikitext || '');
    const isCategoryNamespace = parsed.namespaceId === 14 || art.namespace === 14;

    for (const edge of inlineEdges) {
      const parentEntry = ensureEntry(edge.parent);
      const childEntry = ensureEntry(edge.child);
      if (parentEntry && childEntry && parentEntry.key !== childEntry.key) {
        parentEntry.subcategoryKeys.add(childEntry.key);
        if (!childEntry.parentNames.some(p => categoryLookupKey(p) === parentEntry.key)) {
          childEntry.parentNames.push(parentEntry.displayName);
        }
      }
    }

    if (isCategoryNamespace) {
      const catBase =
        parsed.namespaceId === 14
          ? parsed.baseTitle
          : normalizeCategoryName(art.title || art.slug);
      const childEntry = ensureEntry(catBase);
      if (!childEntry) continue;

      for (const parentCat of effectiveCats) {
        const parentEntry = ensureEntry(parentCat);
        if (parentEntry && parentEntry.key !== childEntry.key) {
          parentEntry.subcategoryKeys.add(childEntry.key);
          if (!childEntry.parentNames.some(p => categoryLookupKey(p) === parentEntry.key)) {
            childEntry.parentNames.push(parentEntry.displayName);
          }
        }
      }
    } else {
      const registerMember = (catName: string, source: 'tag' | 'link') => {
        const entry = ensureEntry(catName);
        if (!entry) return;
        const slugKey = art.slug.toLowerCase();
        const prevSource = entry.memberMatchSources.get(slugKey);
        if (!prevSource) {
          entry.memberMatchSources.set(slugKey, source);
          entry.memberArticles.push(art);
        } else if (prevSource !== source && prevSource !== 'both') {
          entry.memberMatchSources.set(slugKey, 'both');
        }
      };

      for (const cat of effectiveCats) {
        registerMember(cat, 'tag');
      }
      for (const linkedCat of linkedCats) {
        registerMember(linkedCat, 'link');
      }
    }
  }

  // 3. Aplicar relações convencionais conhecidas para categorias que existem na wiki
  for (const entry of Array.from(index.values())) {
    const mappedParent =
      CATEGORY_HIERARCHY_PARENTS[entry.displayName] ||
      Object.entries(CATEGORY_HIERARCHY_PARENTS).find(
        ([child]) => categoryLookupKey(child) === entry.key
      )?.[1];

    if (mappedParent && entry.parentNames.length === 0) {
      const parentEntry = ensureEntry(mappedParent);
      if (parentEntry && parentEntry.key !== entry.key) {
        parentEntry.subcategoryKeys.add(entry.key);
        entry.parentNames.push(parentEntry.displayName);
      }
    }
  }

  // 4. Ordenar membros e pais alfabeticamente por padrão
  for (const entry of Array.from(index.values())) {
    entry.memberArticles.sort((a, b) =>
      resolvePageSortKey(a, entry.displayName).localeCompare(
        resolvePageSortKey(b, entry.displayName),
        'pt-BR',
        { sensitivity: 'base', numeric: true }
      )
    );
    entry.parentNames.sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true })
    );
  }

  return index;
}

/**
 * Monta o diretório hierárquico completo de categorias e subcategorias (gerais + administrativas)
 * de todas as páginas e artigos (GEW.19.C.1322.7EA / GEW.19.C.1323.7EA / GEW.19.C.1324.7EA).
 */
export function buildFullCategoryDirectory(
  allArticles: Article[],
  options?: { includeHidden?: boolean }
): FullCategoryDirectory {
  const index = buildCategoryIndex(allArticles, {
    includeAdminTaxonomy: true,
    includeGeneralTaxonomy: true,
  });
  const includeHidden = Boolean(options?.includeHidden);

  const buildNode = (entry: CategoryIndexEntry, visited: Set<string>): CategoryDirectoryNode => {
    const nextVisited = new Set(visited);
    nextVisited.add(entry.key);

    const subcategories: CategoryDirectoryNode[] = [];
    for (const subKey of entry.subcategoryKeys) {
      if (nextVisited.has(subKey)) continue;
      const subEntry = index.get(subKey);
      if (!subEntry) continue;
      if (!includeHidden && subEntry.isHidden) continue;
      subcategories.push(buildNode(subEntry, nextVisited));
    }

    subcategories.sort((a, b) =>
      a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' })
    );

    return {
      key: entry.key,
      displayName: entry.displayName,
      slug: entry.slug,
      isHidden: entry.isHidden,
      isAdministrative: Boolean(entry.isAdministrative),
      description: entry.description,
      adminHash: entry.adminHash,
      pageCount: entry.memberArticles.length,
      memberArticles: entry.memberArticles,
      subcategories,
    };
  };

  const visibleEntries = Array.from(index.values()).filter(
    entry => includeHidden || !entry.isHidden
  );
  const adminRootKey = categoryLookupKey(ADMIN_CATEGORY_SCOPE_ROOT);

  const generalParents = visibleEntries
    .filter(
      entry =>
        !entry.isAdministrative &&
        entry.parentNames.filter(p => index.has(categoryLookupKey(p))).length === 0
    )
    .map(entry => buildNode(entry, new Set()))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' }));

  const adminParents = visibleEntries
    .filter(
      entry =>
        entry.isAdministrative &&
        entry.key !== adminRootKey &&
        entry.parentNames.some(p => categoryLookupKey(p) === adminRootKey)
    )
    .map(entry => buildNode(entry, new Set([adminRootKey])))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' }));

  const allParents = [...generalParents, ...adminParents];

  let totalSubcategories = 0;
  const countSubs = (nodes: CategoryDirectoryNode[]) => {
    for (const node of nodes) {
      totalSubcategories += node.subcategories.length;
      countSubs(node.subcategories);
    }
  };
  countSubs(allParents);

  const uniqueArticleSlugs = new Set<string>();
  for (const entry of visibleEntries) {
    for (const art of entry.memberArticles) {
      uniqueArticleSlugs.add(art.slug.toLowerCase());
    }
  }

  return {
    allParents,
    generalParents,
    adminParents,
    totalCategories: allParents.length,
    totalSubcategories,
    totalArticlesIndexed: uniqueArticleSlugs.size,
  };
}

/**
 * Gera todos os dados estruturados para exibir uma página Categoria:<Nome> no estilo Wikipédia.
 */
export function getCategoryPageDetails(
  rawCategoryName: string,
  allArticles: Article[]
): CategoryPageDetails {
  const categoryName = normalizeCategoryName(rawCategoryName);
  const key = categoryLookupKey(categoryName);
  const isAdmin = isAdministrativeCategory(categoryName);
  const isGeneral = isKnownGeneralCategory(categoryName);
  const index = buildCategoryIndex(allArticles, {
    includeAdminTaxonomy: isAdmin,
    includeGeneralTaxonomy: isGeneral,
  });
  const currentEntry = index.get(key);

  const subcategories: CategorySubcategoryItem[] = [];
  if (currentEntry) {
    for (const subKey of currentEntry.subcategoryKeys) {
      const subEntry = index.get(subKey);
      if (!subEntry) continue;
      const sortKey = subEntry.categoryArticle
        ? resolvePageSortKey(subEntry.categoryArticle, categoryName)
        : subEntry.displayName;

      subcategories.push({
        name: subEntry.displayName,
        slug: subEntry.slug,
        sortKey,
        pageCount: subEntry.memberArticles.length,
        subCount: subEntry.subcategoryKeys.size,
        exists: Boolean(subEntry.categoryArticle && subEntry.categoryArticle.latestRevisionId !== 'virtual-category'),
        isHidden: subEntry.isHidden,
        summary: subEntry.categoryArticle?.summary,
      });
    }
  }

  subcategories.sort((a, b) =>
    a.sortKey.localeCompare(b.sortKey, 'pt-BR', { sensitivity: 'base', numeric: true })
  );

  const pages: CategoryMemberPageItem[] = (currentEntry?.memberArticles || [])
    .map(article => ({
      article,
      sortKey: resolvePageSortKey(article, categoryName),
      matchSource: currentEntry?.memberMatchSources.get(article.slug.toLowerCase()) || 'tag',
    }))
    .sort((a, b) =>
      a.sortKey.localeCompare(b.sortKey, 'pt-BR', { sensitivity: 'base', numeric: true })
    );

  const categoryArticle =
    currentEntry?.categoryArticle &&
    currentEntry.categoryArticle.latestRevisionId !== 'virtual-category'
      ? currentEntry.categoryArticle
      : undefined;

  return {
    categoryName: currentEntry?.displayName || categoryName,
    slug: buildCategorySlug(currentEntry?.displayName || categoryName),
    categoryArticle,
    isVirtual: !categoryArticle,
    isHidden: currentEntry?.isHidden || false,
    parentCategories: currentEntry?.parentNames || [],
    subcategories,
    subcategoryGroups: groupByInitialLetter(subcategories, item => item.sortKey),
    pages,
    pageGroups: groupByInitialLetter(pages, item => item.sortKey),
    totalSubcategories: subcategories.length,
    totalPages: pages.length,
  };
}
