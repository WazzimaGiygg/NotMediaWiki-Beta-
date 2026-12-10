export interface WikiThemePalettePreview {
  canvas: string;
  surface: string;
  text: string;
  accent: string;
  border: string;
}

export interface WikiThemeParodyEntry {
  title: string;
  subtitle: string;
}

export interface WikiThemeParodyMetadata {
  foundationName: string;
  parodyTitle: string;
  parodyTagline: string;
  entries: WikiThemeParodyEntry[];
}

export type WikiThemeCategory = 'wiki' | 'windows' | 'chrome';

export interface WikiThemeDefinition {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  colorScheme: 'light' | 'dark';
  category?: WikiThemeCategory;
  releaseYear?: string;
  addedInVersion: string;
  author: string;
  preview: WikiThemePalettePreview;
  cssVariables?: Record<string, string>;
  parodyMetadata?: WikiThemeParodyMetadata;
}

/**
 * Registro central e extensível de temas disponíveis no Wiki-site.
 * Novos temas e skins podem ser inseridos gradualmente nesta lista
 * à medida que o Wiki-site for aprimorado.
 */
export const WIKI_THEMES_REGISTRY: WikiThemeDefinition[] = [
  {
    id: 'vector-light',
    name: 'Vector Claro (Padrão)',
    shortLabel: 'Vector Claro',
    description:
      'Aparência enciclopédica diurna com fundo branco limpo, leitura confortável e foco em clareza tipográfica.',
    colorScheme: 'light',
    category: 'wiki',
    addedInVersion: '1.0.0',
    author: 'WazzimaGiygg UI Core',
    preview: {
      canvas: '#f8fafc',
      surface: '#ffffff',
      text: '#0f172a',
      accent: '#2563eb',
      border: '#e2e8f0',
    },
  },
  {
    id: 'vector-dark',
    name: 'Vector Noturno (Escuro)',
    shortLabel: 'Vector Escuro',
    description:
      'Tema escuro em tons de ardósia para reduzir a fadiga ocular em sessões prolongadas de leitura e edição.',
    colorScheme: 'dark',
    category: 'wiki',
    addedInVersion: '1.0.0',
    author: 'WazzimaGiygg UI Core',
    preview: {
      canvas: '#0f172a',
      surface: '#1e293b',
      text: '#f1f5f9',
      accent: '#60a5fa',
      border: '#334155',
    },
  },
  {
    id: 'archival-sepia',
    name: 'Pergaminho Editorial (Sépia)',
    shortLabel: 'Pergaminho',
    description:
      'Papel quente de acervo e tipografia clássica de monografia com contrastes suaves para leitura contínua.',
    colorScheme: 'light',
    category: 'wiki',
    addedInVersion: '1.1.0',
    author: 'Acervo Editorial WazzimaGiygg',
    preview: {
      canvas: '#fbf7ee',
      surface: '#f5efe2',
      text: '#292524',
      accent: '#9a3412',
      border: '#e5dcc8',
    },
  },
  {
    id: 'monobook-classic',
    name: 'Monobook Clássico',
    shortLabel: 'Monobook',
    description:
      'Estilo tradicional de enciclopédia livre inspirado no layout clássico histórico com bordas nítidas e títulos serifados.',
    colorScheme: 'light',
    category: 'wiki',
    addedInVersion: '1.2.0',
    author: 'Preservação Wiki',
    preview: {
      canvas: '#eef2f6',
      surface: '#ffffff',
      text: '#111827',
      accent: '#1d4ed8',
      border: '#cbd5e1',
    },
  },
  {
    id: 'high-contrast-dark',
    name: 'Alto Contraste (OLED)',
    shortLabel: 'Alto Contraste',
    description:
      'Fundo preto profundo e tipografia branca de altíssimo contraste para acessibilidade visual máxima.',
    colorScheme: 'dark',
    category: 'wiki',
    addedInVersion: '1.3.0',
    author: 'Acessibilidade WazzimaGiygg',
    preview: {
      canvas: '#05070a',
      surface: '#0d1117',
      text: '#ffffff',
      accent: '#38bdf8',
      border: '#334155',
    },
  },
  {
    id: 'wikidiota',
    name: 'Wikidiota (Edição Paródia)',
    shortLabel: 'Wikidiota',
    description:
      'Tema satírico de paródia institucional da Wikiomite Foundation, com crônica editorial do Feudo de LittleSunshine, Ditadura de Conde Edmond Dantès, Corrupção de Johannnes89 e Reinado do Chronus.',
    colorScheme: 'light',
    category: 'wiki',
    addedInVersion: '1.4.0',
    author: 'Sátira Editorial — Wikiomite Parody Press',
    preview: {
      canvas: '#f4f1ea',
      surface: '#fdfbf7',
      text: '#1f1c18',
      accent: '#b91c1c',
      border: '#d6cfc2',
    },
    parodyMetadata: {
      foundationName: 'Wikiomite Foundation',
      parodyTitle: 'Wikidiota',
      parodyTagline: 'A enciclopédia satírica de fachada da Wikiomite Foundation',
      entries: [
        {
          title: 'Wikiomite Foundation',
          subtitle: 'Conglomerado satírico de burocracia infinita, comitês invisíveis e editais perpétuos.',
        },
        {
          title: 'Feudo de LittleSunshine',
          subtitle: 'Província de dominação territorial, fronteiras fechadas e censura seletiva de verbetes.',
        },
        {
          title: 'Ditadura de Conde Edmond Dantès',
          subtitle: 'Regime de decretos sumários, bloqueios sem contraditório e tribunais de exceção.',
        },
        {
          title: 'Corrupção de Johannnes89',
          subtitle: 'Esquema satírico de privilégios internos, favorecimento em votações e proteção de aliados.',
        },
        {
          title: 'Reinado do Chronus',
          subtitle: 'Monarquia editorial absoluta sobre o tempo histórico, eliminações rápidas e consenso fabricado.',
        },
      ],
    },
  },
  {
    id: 'windows-1',
    name: 'Windows 1.0 (MS-DOS Executive)',
    shortLabel: 'Windows 1.0',
    description:
      'Estética pioneira de 1985 em janelas lado a lado (tiling), paleta EGA em ciano e azul real com contornos nítidos de 16 bits.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '1985',
    addedInVersion: '1.7.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#00aaaa',
      surface: '#ffffff',
      text: '#000000',
      accent: '#0000aa',
      border: '#000000',
    },
  },
  {
    id: 'windows-2',
    name: 'Windows 2.0 (Shell Sobreposto)',
    shortLabel: 'Windows 2.0',
    description:
      'Visual histórico de 1987 com suporte a janelas sobrepostas, área de trabalho azul-aço e molduras planas em preto e branco.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '1987',
    addedInVersion: '1.7.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#557799',
      surface: '#ffffff',
      text: '#000000',
      accent: '#000080',
      border: '#2b2b2b',
    },
  },
  {
    id: 'windows-31',
    name: 'Windows 3.1 (Program Manager)',
    shortLabel: 'Windows 3.1',
    description:
      'Interface clássica 16-bit inspirada no Gerenciador de Programas do Windows 3.0 / 3.1 / 3.11, com área de trabalho verde-petróleo, barras de título azul-marinho e janelas cinza biseladas 3D.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '1992',
    addedInVersion: '1.5.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#008080',
      surface: '#c0c0c0',
      text: '#000000',
      accent: '#000080',
      border: '#808080',
    },
  },
  {
    id: 'windows-nt',
    name: 'Windows NT (Workstation 3.x / 4.0)',
    shortLabel: 'Windows NT',
    description:
      'Ambiente corporativo 32-bit das linhas Windows NT 3.1, 3.51 e 4.0 Workstation, com fundo azul-aço profundo e relevos cinza industriais.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '1993–1996',
    addedInVersion: '1.7.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#2b547e',
      surface: '#c0c0c0',
      text: '#000000',
      accent: '#003366',
      border: '#64748b',
    },
  },
  {
    id: 'windows-95',
    name: 'Windows 95 (Explorer Clássico)',
    shortLabel: 'Windows 95',
    description:
      'Interface clássica 32-bit inspirada no Windows 95 Explorer, com área de trabalho verde-petróleo, barra de título em degradê azul e janelas cinza biseladas em relevo 3D.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '1995',
    addedInVersion: '1.6.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#008080',
      surface: '#c0c0c0',
      text: '#000000',
      accent: '#000080',
      border: '#808080',
    },
  },
  {
    id: 'windows-98',
    name: 'Windows 98 (Active Desktop)',
    shortLabel: 'Windows 98',
    description:
      'Visual icônico do Windows 98 e 98 SE com fundo azul-oceano, barras de título em degradê vibrante e integração Active Desktop.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '1998',
    addedInVersion: '1.7.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#3a6ea5',
      surface: '#d4d0c8',
      text: '#000000',
      accent: '#1084d0',
      border: '#808080',
    },
  },
  {
    id: 'windows-2000',
    name: 'Windows 2000 (Professional)',
    shortLabel: 'Windows 2000',
    description:
      'Interface refinada de estação de trabalho e servidor Windows 2000, com cinza-areia suave, tipografia Tahoma nítida e degradê azul-gelo.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2000',
    addedInVersion: '1.7.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#3a6ea5',
      surface: '#d4d0c8',
      text: '#000000',
      accent: '#0a246a',
      border: '#808080',
    },
  },
  {
    id: 'windows-me',
    name: 'Windows Me (Millennium Edition)',
    shortLabel: 'Windows Me',
    description:
      'Aparência doméstica da virada do milênio com fundo azul-cerúleo suave, molduras metálicas discretas e degradês suavizados.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2000',
    addedInVersion: '1.7.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#2f6f8e',
      surface: '#d4d0c8',
      text: '#000000',
      accent: '#005a9e',
      border: '#7f7f7f',
    },
  },
  {
    id: 'windows-xp',
    name: 'Windows XP (Luna Azul)',
    shortLabel: 'Windows XP',
    description:
      'Visual clássico Luna do Windows XP e Server 2003, com céu azul Bliss, janelas creme-bege, topo arredondado azul-royal brilhante e destaque verde Iniciar.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2001',
    addedInVersion: '1.7.0',
    author: 'Retro Computing UI WazzimaGiygg',
    preview: {
      canvas: '#3b77bc',
      surface: '#ece9d8',
      text: '#000000',
      accent: '#0054e3',
      border: '#003c74',
    },
  },
  {
    id: 'windows-vista',
    name: 'Windows Vista (Aero Glass)',
    shortLabel: 'Windows Vista',
    description:
      'Estilo Aero Glass de 2007 com plano de fundo Aurora azul-petróleo escuro, barra superior de vidro translúcido e painéis cristalinos arredondados.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2007',
    addedInVersion: '1.7.0',
    author: 'Windows Aero UI WazzimaGiygg',
    preview: {
      canvas: '#0e324a',
      surface: '#eef6fc',
      text: '#0f172a',
      accent: '#1e88e5',
      border: '#6ba8d1',
    },
  },
  {
    id: 'windows-7',
    name: 'Windows 7 (Aero Frutiger)',
    shortLabel: 'Windows 7',
    description:
      'Visual clássico Frutiger Aero com céu azul luminoso, barras de vidro translúcidas brilhantes, bordas suaves de 8px e tipografia Segoe UI.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2009',
    addedInVersion: '1.7.0',
    author: 'Windows Aero UI WazzimaGiygg',
    preview: {
      canvas: '#2b82d6',
      surface: '#eaf4ff',
      text: '#0f172a',
      accent: '#0066cc',
      border: '#7eb4ea',
    },
  },
  {
    id: 'windows-8',
    name: 'Windows 8 (Metro UI)',
    shortLabel: 'Windows 8',
    description:
      'Design plano Metro de 2012 com ângulos retos de 0px, blocos sólidos sem sombras, ciano-petróleo geométrico e tipografia Segoe UI limpa.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2012',
    addedInVersion: '1.7.0',
    author: 'Modern Metro UI WazzimaGiygg',
    preview: {
      canvas: '#004050',
      surface: '#ffffff',
      text: '#111827',
      accent: '#008299',
      border: '#008299',
    },
  },
  {
    id: 'windows-81',
    name: 'Windows 8.1 (Modern Desktop)',
    shortLabel: 'Windows 8.1',
    description:
      'Evolução do Modern UI com fundo azul-cobalto vibrante, cartões planos de borda nítida e retorno do botão Iniciar em destaque.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2013',
    addedInVersion: '1.7.0',
    author: 'Modern Metro UI WazzimaGiygg',
    preview: {
      canvas: '#005a9e',
      surface: '#f4f8fb',
      text: '#0f172a',
      accent: '#0078d7',
      border: '#94b8d7',
    },
  },
  {
    id: 'windows-10',
    name: 'Windows 10 (Fluent Claro)',
    shortLabel: 'Windows 10',
    description:
      'Fluent Design clássico do Windows 10 no modo claro, com transparência acrílica no cabeçalho, cantos discretos de 2px e azul #0078D4.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2015',
    addedInVersion: '1.7.0',
    author: 'Fluent Design UI WazzimaGiygg',
    preview: {
      canvas: '#e5eef8',
      surface: '#ffffff',
      text: '#111827',
      accent: '#0078d4',
      border: '#cbd5e1',
    },
  },
  {
    id: 'windows-10-dark',
    name: 'Windows 10 (Fluent Escuro)',
    shortLabel: 'Win 10 Escuro',
    description:
      'Modo escuro oficial do Windows 10 com superfícies grafite acrílicas, texto branco de alta legibilidade e acentos azul-cobalto.',
    colorScheme: 'dark',
    category: 'windows',
    releaseYear: '2016',
    addedInVersion: '1.7.0',
    author: 'Fluent Design UI WazzimaGiygg',
    preview: {
      canvas: '#121212',
      surface: '#1f1f1f',
      text: '#f8fafc',
      accent: '#3b9eff',
      border: '#333333',
    },
  },
  {
    id: 'windows-11',
    name: 'Windows 11 (Mica Claro)',
    shortLabel: 'Windows 11',
    description:
      'Estética Sun Valley do Windows 11 com material Mica azul-gelo translúcido, janelas arredondadas de 12px e azul Win11 #0067C0.',
    colorScheme: 'light',
    category: 'windows',
    releaseYear: '2021',
    addedInVersion: '1.7.0',
    author: 'Sun Valley UI WazzimaGiygg',
    preview: {
      canvas: '#eff4f9',
      surface: '#ffffff',
      text: '#1c1f24',
      accent: '#0067c0',
      border: '#d6e0eb',
    },
  },
  {
    id: 'windows-11-dark',
    name: 'Windows 11 (Mica Escuro)',
    shortLabel: 'Win 11 Escuro',
    description:
      'Modo escuro Sun Valley do Windows 11 com camadas Mica em ardósia profunda, cantos suaves de 12px e realce azul celeste #4CC2FF.',
    colorScheme: 'dark',
    category: 'windows',
    releaseYear: '2021',
    addedInVersion: '1.7.0',
    author: 'Sun Valley UI WazzimaGiygg',
    preview: {
      canvas: '#191d24',
      surface: '#232832',
      text: '#f1f5f9',
      accent: '#4cc2ff',
      border: '#363e4d',
    },
  },
  {
    id: 'chrome-1',
    name: 'Chrome 1–10 (Clássico 2008)',
    shortLabel: 'Chrome 1–10',
    description:
      'Visual pioneiro do lançamento em 2008 com moldura azul-celeste Aero brilhante, abas trapezoidais clássicas e barra de endereços Omnibox arredondada.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2008–2011',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#d7e4f5',
      surface: '#ffffff',
      text: '#111827',
      accent: '#3b78e7',
      border: '#99b8e6',
    },
  },
  {
    id: 'chrome-11',
    name: 'Chrome 11–28 (Plano 2011)',
    shortLabel: 'Chrome 11–28',
    description:
      'Era do logotipo 2D simplificado com faixa de abas prata-azulada, contornos finos de 1px e integração limpa da barra unificada.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2011–2013',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#dde3ec',
      surface: '#f8fafc',
      text: '#1f2937',
      accent: '#4285f4',
      border: '#b8c4d4',
    },
  },
  {
    id: 'chrome-29',
    name: 'Chrome 29–49 (Aura & Apps)',
    shortLabel: 'Chrome 29–49',
    description:
      'Transição para o motor gráfico Aura, cartões Google Now em fundo cinza neutro e realce azul #4285F4.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2013–2016',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#e5e7eb',
      surface: '#ffffff',
      text: '#202124',
      accent: '#4285f4',
      border: '#d1d5db',
    },
  },
  {
    id: 'chrome-50',
    name: 'Chrome 50–68 (Material Design 1.0)',
    shortLabel: 'Chrome 50–68',
    description:
      'Estreia do Material Design no desktop com abas angulares geométricas, superfícies foscas #F2F2F2 e sombras de elevação nítidas.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2016–2018',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#e4e6eb',
      surface: '#ffffff',
      text: '#202124',
      accent: '#1a73e8',
      border: '#cacdd3',
    },
  },
  {
    id: 'chrome-69',
    name: 'Chrome 69–72 (Material Theme 2018)',
    shortLabel: 'Chrome 69–72',
    description:
      'Redesign do 10º aniversário do Chrome com abas superiores arredondadas, Omnibox em pílula #F1F3F4 e contraste branco cristalino.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2018–2019',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#dee1e6',
      surface: '#ffffff',
      text: '#202124',
      accent: '#1a73e8',
      border: '#dadce0',
    },
  },
  {
    id: 'chrome-73',
    name: 'Chrome 73–89 (Clássico Claro 2019)',
    shortLabel: 'Chrome 73–89',
    description:
      'Refinamento da linha Material Theme com cartões limpos, bordas #DADCE0 e foco absoluto em legibilidade de leitura.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2019–2021',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#f1f3f4',
      surface: '#ffffff',
      text: '#202124',
      accent: '#1967d2',
      border: '#dadce0',
    },
  },
  {
    id: 'chrome-73-dark',
    name: 'Chrome 73–89 (Modo Escuro Nativo)',
    shortLabel: 'Chrome 73 Escuro',
    description:
      'Estreia do Modo Escuro nativo no Google Chrome com grafite #202124, painéis #292A2D e links azul-suave #8AB4F8.',
    colorScheme: 'dark',
    category: 'chrome',
    releaseYear: '2019–2021',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#202124',
      surface: '#292a2d',
      text: '#e8eaed',
      accent: '#8ab4f8',
      border: '#3c4043',
    },
  },
  {
    id: 'chrome-90',
    name: 'Chrome 90–116 (Material Refresh)',
    shortLabel: 'Chrome 90–116',
    description:
      'Era dos perfis coloridos e cartões tonais suaves com superfícies azul-neve #F8FAFD, ícones renovados e acento #0B57D0.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2021–2023',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#edf2fa',
      surface: '#ffffff',
      text: '#1f1f1f',
      accent: '#0b57d0',
      border: '#d3e3fd',
    },
  },
  {
    id: 'chrome-117',
    name: 'Chrome 117–125 (Chrome Refresh 2023 Claro)',
    shortLabel: 'Chrome 117–125',
    description:
      'Visual do 15º aniversário com linguagem Material You, faixa tonal #D3E3FD, cantos de 16px e tipografia Google Sans.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2023–2024',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#e9eef6',
      surface: '#ffffff',
      text: '#1f1f1f',
      accent: '#0b57d0',
      border: '#c2d7fa',
    },
  },
  {
    id: 'chrome-117-dark',
    name: 'Chrome 117–125 (Chrome Refresh 2023 Escuro)',
    shortLabel: 'Chrome 117 Escuro',
    description:
      'Versão noturna Material You do Chrome Refresh 2023 com camadas tonais #1F2023 / #282A2E e destaque azul #A8C7FA.',
    colorScheme: 'dark',
    category: 'chrome',
    releaseYear: '2023–2024',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#1f2023',
      surface: '#282a2e',
      text: '#e3e3e3',
      accent: '#a8c7fa',
      border: '#3c4043',
    },
  },
  {
    id: 'chrome-126',
    name: 'Chrome 126+ (Material You Expressivo Claro)',
    shortLabel: 'Chrome 126+',
    description:
      'Geração atual do Google Chrome com tonalidades azul-índigo suaves, cartões elevados arredondados e barra Omnibox moderna.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2024–2026',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#eff3fc',
      surface: '#ffffff',
      text: '#1b1c1d',
      accent: '#1b6ef3',
      border: '#c7d6f5',
    },
  },
  {
    id: 'chrome-126-dark',
    name: 'Chrome 126+ (Material You Expressivo Escuro)',
    shortLabel: 'Chrome 126+ Escuro',
    description:
      'Modo escuro contemporâneo do Chrome 126+ em ardósia azul-noturna #131722 com superfícies #1D2332 e acento #8AB4F8.',
    colorScheme: 'dark',
    category: 'chrome',
    releaseYear: '2024–2026',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#131722',
      surface: '#1d2332',
      text: '#eef2ff',
      accent: '#8ab4f8',
      border: '#313b52',
    },
  },
  {
    id: 'chrome-incognito',
    name: 'Chrome Modo Anônimo (Incognito)',
    shortLabel: 'Chrome Anônimo',
    description:
      'Aparência clássica da Navegação Anônima em todas as versões do Chrome, com carvão escuro #1E1F22, contrastes discretos e barra privada.',
    colorScheme: 'dark',
    category: 'chrome',
    releaseYear: '2008–2026',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#1e1f22',
      surface: '#2b2d30',
      text: '#e8eaed',
      accent: '#9aa0a6',
      border: '#43464b',
    },
  },
  {
    id: 'chrome-canary',
    name: 'Chrome Canary (Canal Experimental)',
    shortLabel: 'Chrome Canary',
    description:
      'Visual exclusivo do canal experimental Canary em tons dourado-âmbar vibrantes com barra superior amarela de alto destaque.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2010–2026',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#fff8e1',
      surface: '#ffffff',
      text: '#1f2937',
      accent: '#d97706',
      border: '#fcd34d',
    },
  },
  {
    id: 'chrome-chromium',
    name: 'Chromium (Open Source)',
    shortLabel: 'Chromium',
    description:
      'Identidade azul-cobalto de três tons do projeto de código aberto Chromium que serve de base para todas as versões do Chrome.',
    colorScheme: 'light',
    category: 'chrome',
    releaseYear: '2008–2026',
    addedInVersion: '1.8.0',
    author: 'Browser History UI WazzimaGiygg',
    preview: {
      canvas: '#e8f0fe',
      surface: '#ffffff',
      text: '#172554',
      accent: '#1967d2',
      border: '#a8c7fa',
    },
  },
];

export const USER_THEME_STORAGE_KEY = 'notmediawiki_wiki_theme';

/**
 * Retorna os temas disponíveis no Wiki-site, mesclando opcionalmente temas extras
 * declarados dinamicamente via configuração JSON na extensão.
 */
export function getAvailableWikiThemes(extraThemesJson?: string): WikiThemeDefinition[] {
  const result = [...WIKI_THEMES_REGISTRY];
  if (extraThemesJson && extraThemesJson.trim()) {
    try {
      const parsed = JSON.parse(extraThemesJson);
      if (Array.isArray(parsed)) {
        parsed.forEach((item: any) => {
          if (item && typeof item.id === 'string' && typeof item.name === 'string') {
            const existsIdx = result.findIndex(t => t.id === item.id);
            const normalized: WikiThemeDefinition = {
              id: item.id.trim(),
              name: item.name.trim(),
              shortLabel: String(item.shortLabel || item.name).trim(),
              description: String(item.description || 'Tema personalizado registrado no Wiki-site.'),
              colorScheme: item.colorScheme === 'dark' ? 'dark' : 'light',
              category:
                item.category === 'windows' || String(item.id).startsWith('windows-')
                  ? 'windows'
                  : item.category === 'chrome' || String(item.id).startsWith('chrome-')
                    ? 'chrome'
                    : 'wiki',
              releaseYear: typeof item.releaseYear === 'string' ? item.releaseYear : undefined,
              addedInVersion: String(item.addedInVersion || 'Custom'),
              author: String(item.author || 'Burocrata'),
              preview: {
                canvas: String(item.preview?.canvas || (item.colorScheme === 'dark' ? '#0f172a' : '#f8fafc')),
                surface: String(item.preview?.surface || (item.colorScheme === 'dark' ? '#1e293b' : '#ffffff')),
                text: String(item.preview?.text || (item.colorScheme === 'dark' ? '#f8fafc' : '#0f172a')),
                accent: String(item.preview?.accent || '#2563eb'),
                border: String(item.preview?.border || (item.colorScheme === 'dark' ? '#334155' : '#e2e8f0')),
              },
              cssVariables: item.cssVariables && typeof item.cssVariables === 'object' ? item.cssVariables : undefined,
            };
            if (existsIdx >= 0) {
              result[existsIdx] = normalized;
            } else {
              result.push(normalized);
            }
          }
        });
      }
    } catch {
      // Ignore malformed optional JSON
    }
  }
  return result;
}

export function resolveWikiTheme(
  themeId: string | null | undefined,
  themes: WikiThemeDefinition[] = WIKI_THEMES_REGISTRY
): WikiThemeDefinition {
  if (themeId) {
    const match = themes.find(t => t.id === themeId);
    if (match) return match;
  }
  return themes[0] || WIKI_THEMES_REGISTRY[0];
}

export function readStoredUserWikiTheme(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const explicitTheme = window.localStorage.getItem(USER_THEME_STORAGE_KEY);
      if (explicitTheme) return explicitTheme;
      const legacy = window.localStorage.getItem('theme') || window.localStorage.getItem('notmediawiki_theme');
      if (legacy === 'dark') return 'vector-dark';
      if (legacy === 'light') return 'vector-light';
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function writeStoredUserWikiTheme(theme: WikiThemeDefinition): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(USER_THEME_STORAGE_KEY, theme.id);
      window.localStorage.setItem('theme', theme.colorScheme);
      window.localStorage.setItem('notmediawiki_theme', theme.colorScheme);
    }
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Aplica o tema ativo ao documento HTML (`data-wiki-theme` + classe `.dark` + variáveis CSS opcionais).
 */
export function applyWikiThemeToDocument(theme: WikiThemeDefinition): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-wiki-theme', theme.id);

  if (theme.colorScheme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  if (theme.cssVariables) {
    Object.entries(theme.cssVariables).forEach(([key, val]) => {
      if (key.startsWith('--') && typeof val === 'string') {
        root.style.setProperty(key, val);
      }
    });
  } else {
    root.style.removeProperty('--wiki-canvas');
    root.style.removeProperty('--wiki-surface');
    root.style.removeProperty('--wiki-text');
    root.style.removeProperty('--wiki-accent');
  }
}
