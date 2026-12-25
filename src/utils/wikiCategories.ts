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
      { name: 'Cibersegurança', description: 'Criptografia, defesa digital e segurança da informação.' },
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
      { name: 'Cultura Pop e Animação', description: 'Quadrinhos, mangás, animes e franquias.' },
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
    ],
  },
  {
    name: 'Direito, Política e Sociedade',
    description: 'Legislação, sistemas políticos, cidadania e direitos humanos.',
    subcategories: [
      { name: 'Direito', description: 'Constitucional, civil, penal e digital.' },
      { name: 'Política', description: 'Ideologias, partidos e administração pública.' },
      { name: 'Relações Internacionais', description: 'Diplomacia, tratados e geopolítica.' },
      { name: 'Direitos Humanos', description: 'Liberdades civis, garantias e convenções.' },
      { name: 'Cidadania', description: 'Participação social e deveres cívicos.' },
      { name: 'Movimentos Sociais', description: 'Iniciativas coletivas e causas comunitárias.' },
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
