# NotMediaWiki — Projetos WazzimaGiygg

> Enciclopédia colaborativa full-stack inspirada no ecossistema Wikimedia/MediaWiki, construída com **React 19**, **Vite 8**, **Tailwind CSS v4**, **Express + TypeScript**, **Parser Parsoid AST** e **Firebase (Auth, Firestore e FCM)**.

---

## 📋 Visão Geral

O **NotMediaWiki** (`core.wazzimagiygg.com`) converte a arquitetura MediaWiki para uma aplicação moderna em TypeScript com sincronização em tempo real via Cloud Firestore, editor dual (Visual + Wikitexto), editor integrado de imagens JSON com redimensionamento, player de vídeo do YouTube, **chat comunitário com chamadas de vídeo e toque sonoro** (WebRTC P2P, relay em pacotes JSON de imagem via Firebase e toques via Web Audio API), **256 categorias principais e 1.580 subcategorias** (gerais e administrativas), extensões de segurança (anti-vandalismo, memória, anti-spam, anti-chatbot, geo-bloqueio e CheckUser), registro oficial de IDs de Update (GEW) e governança administrativa completa.

---

## 🧩 Registro de Atualizações (GEW)

A plataforma mantém rastreabilidade oficial dos updates em `src/data/updateRegistry.ts`, exibida por selos (`UpdateIdBadge`) nos componentes afetados e no modal **IDs de Update (GEW)** (`UpdatesReportModal`) acessível pelo rodapé (`WikiFooter`):

| ID do Update | Escopo Principal | PDF de Origem |
|---|---|---|
| `NMW.1F.C.1144.7EA` | Perfil centralizado de segurança HTTP baseado no `helmet` (HSTS, CORP, DNS prefetch, no-store em `/api/v1/auth` e `/api/v1/security`, mantendo CSP `frame-ancestors`, COOP e `Permissions-Policy` de câmera/microfone) | `relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf` |
| `NMW.1F.C.114357.7EA` | Configuração `lighthouserc.json` e script `scripts/lighthouse-budget-check.mjs` inspirados no `lighthouse-ci` para checagem de SEO, acessibilidade, PWA e orçamento de bundle | `relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf` |
| `NMW.1F.C.1143.7EA` | Configuração dedicada `vitest.config.ts` com alias, timeouts, cobertura e modo `test:watch` | `relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf` |
| `NMW.1F.C.1142.7EA` | Configuração `playwright.config.mjs`, suíte E2E `e2e/smoke.spec.mjs` e verificador HTTP `scripts/e2e-smoke-check.mjs` | `relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf` |
| `NMW.1E.C.134024.7EA` | Visualizador embutido do PDF de origem diretamente nos links dos updates | `relatorio-updates-2026-12-30notmediawiki_95382b84.pdf` |
| `NMW.1E.C.134014.7EA` | Exibição dos recursos vinculados juntamente com o respectivo ID de Update | `relatorio-updates-2026-12-30notmediawiki_95382b84.pdf` |
| `NMW.1E.C.1340.7EA` | Download completo do log de fundo em arquivo `.txt` formatado | `relatorio-updates-2026-12-30notmediawiki_95382b84.pdf` |
| `NMW.1E.C.1339.7EA` | Log de fundo contínuo (ações, navegações, rede, console e erros sanitizados) com visualizador completo | `relatorio-updates-2026-12-30notmediawiki_95382b84.pdf` |
| `GEW.19.C.132458.7EA` | Exibição e rastreamento do ID do Update nos recursos implementados e corrigidos | `notmediawiki_dcd91ea8.pdf` |
| `GEW.19.C.1324.7EA` | Taxonomia oficial de categorias e subcategorias administrativas (desbloqueio, verificação de contas, governança, auditoria e mais) | `notmediawiki_dcd91ea8.pdf` |
| `GEW.19.C.1323.7EA` | Estrutura hierárquica de categorias e subcategorias enciclopédicas (suporte a `Pai > Subcategoria`) | `notmediawiki_dcd91ea8.pdf` |
| `GEW.19.C.1322.7EA` | Lista hierárquica recolhida de categorias e subcategorias de todas as páginas e artigos diretamente na aba **Artigo** | `notmediawiki_dcd91ea8.pdf` |

---

## ✨ Todas as Funcionalidades

### 📝 Leitura, Escrita e Formatação MediaWiki
- **Editor Dual (`WikiEditor` + `RichFormattedEditor`):** Alternância fluida entre edição **Visual** e **Código-fonte (Wikitexto)** com rascunho automático (`draftService`), localizar/substituir (`Ctrl+F`), desfazer/refazer (`Ctrl+Z` / `Ctrl+Y`), aviso de pré-visualização e proteção contra perda de alterações.
- **Hierarquia, Ênfase e Blocos Inseríveis:** Suporte a título (`Ctrl+1`), cabeçalho e subtítulos (`Ctrl+2` a `Ctrl+6`), parágrafo (`Ctrl+0`), pré-formatado (`Ctrl+7`), citação (`Ctrl+8`), negrito, itálico, sublinhado, tachado, código, sobrescrito, subscrito, links internos/externos (`Ctrl+K`), tabelas, galerias, predefinições, comentários (`Ctrl+Alt+M`), assinatura, blocos de código com cópia e destaque (PrismJS), hieróglifos, partitura, fórmulas química e matemática (estilo LaTeX), mapas e gráficos.
- **Predefinição de Player do YouTube (`youtubeEmbed.ts`):** Inserção simplificada de URLs do YouTube nos artigos para renderizar o player incorporado de forma segura e responsiva.
- **Gerenciador de Referências e Notas (`ReferenceManagerModal` & `ArticleFootnotes`):** Criação, organização e validação de citações `<ref>` / `<references />` e notas de rodapé.
- **Menu de Caracteres Especiais (`SpecialCharactersMenu`):** Inserção na posição exata do cursor no `WikiEditor`, organizado em grupos (Usados recentemente, Símbolos, Latino/Latino estendido, AFI/IPA, Grego, Cirílico, Árabe, Hebraico, Devanágari e outros sistemas de escrita).
- **Predefinições, Infoboxes e Depuração:**
  - Motor de predefinições (`templateEngine.ts`) e catálogo gerenciável (`TemplateManagerModal`, `TemplateManagementPanel`, `DevAdminTemplatesManager`).
  - Infoboxes enciclopédicas e administrativas (`Infobox`, `Infobox Software`, `Infobox Usuário`, `InfoboxTutorialPanel`).
  - Inspetor de depuração com destaque (`TemplateDebugInspector`) e assistente de correção automática (`TemplateFixAssistantPanel`).
- **Parser Parsoid AST (`server/services/parsoid.ts` & `src/services/parsoid.ts`):** Conversão de Wikitexto e sintaxe Wikidot (`wikidotSyntax.ts`) para HTML5 semântico com sanitização estrita anti-XSS (`sanitize-html`), geração automática de sumário (`TableOfContents`), metadados semânticos (`SemanticFactbox`) e categorias.
- **Experiência de Leitura (`WikiReader` & `ArticleViewer`):** Modo leitura imersivo (Zen Mode), alinhamento de texto configurável, temas claro/escuro (`ThemeSelectorModal`), breadcrumbs semânticos (`Breadcrumbs`), artigos relacionados (`RelatedArticles`) e exportação para PDF (`html2pdf.js` / `printPdfExporter.ts` / `pdfDownloader.ts`).

### 🎨 Editor de Imagens JSON, Mídia e Estúdio Visual
- **Editor de Imagens JSON (`JsonImageEditor` & `jsonImageService.ts` / `paintProject.ts`):** Aplicativo integrado para criação e edição de imagens no formato JSON exportável/importável, com suporte a **anexação no banco de dados (Firestore `wiki_image_assets`)**, reutilização direta em artigos/páginas, download (`jsonImageDownload.ts`) e **opção de redimensionamento da imagem**.
- **Upload de Arquivos (`FileUploadPanel` & `fileUploadService.ts`):** Envio, validação e gerenciamento de arquivos e mídias anexas (`uploaded_files`).
- **Estúdio de Vídeo/GIF Promocional (`PromoVideoStudio`, `promoVideoEngine.ts`, `gifEncoder.ts`):** Geração de prévias animadas e exportação em GIF/vídeo promocional diretamente no navegador.

### 🗂️ Categorias, Subcategorias, Importação e Páginas Especiais
- **Taxonomia Completa e Expansível (`src/utils/wikiCategories.ts`):**
  - **256 categorias principais** e **1.580 subcategorias** organizadas em árvore:
    - **96 grupos administrativos** (**569 subcategorias**): *Discussão e Desbloqueio*, *Verificação de Contas*, *Arbitragem e Mediação*, *Segurança e Anti-Vandalismo*, *Privacidade e Conformidade Legal*, *Governança e Permissões*, *Manutenção Editorial*, *Suporte e Atendimento Administrativo*, *Auditoria e Logs do Sistema*, *Direitos Autorais e Licenciamento*, *Gestão de Mídia e Arquivos*, *Qualidade e Curadoria Editorial*, *Comunicação e Alertas do Sistema*, *Importação, Exportação e Backups*, *Tradução e Localização (i18n)*, *Acessibilidade e Inclusão*, *SEO, Indexação e Busca*, *Bots, APIs e Automações*, *Transparência, Ética e Integridade*, *Patrulha e Revisão de Edições*, *Predefinições, Módulos Lua e Interface*, *Namespaces, Redirecionamentos e Desambiguação*, *Incidentes, Disponibilidade e Infraestrutura*, *Onboarding, Mentoria e Comunidade*, *Classificação Etária e Conteúdo Sensível*, *Páginas de Usuário e Espaço Pessoal*, *Fontes, Citações e Verificabilidade Técnica*, *Interwiki, Dados Estruturados e Ontologia*, *Arquitetura de Segurança e Controle de Acesso*, *Preservação Histórica, Versões e Arquivamento*, *Monitoramento de Spam, SEO Abusivo e Fraude*, *Parcerias, Instituições e GLAM*, *Qualidade Técnica, Performance e Web Vitals*, *Políticas de Uso Justo, Cotas e Limites*, *MediaWiki XML, Extensões e Compatibilidade*, *Direitos de Resposta, Retificações e Ouvidoria*, *Monitoramento de Guerras de Edição e Conflitos*, *Gestão de Tags, Rótulos e Metadados de Página*, *Verificação de Identidade, Selos e Perfis Oficiais*, *Conformidade Regulatória, Auditorias e Contratos*, *Gestão de Conteúdo Multimídia e Áudio/Vídeo*, *Planejamento, Roadmap e Governança de Produto*, *Orçamento, Custos de Nuvem e Sustentabilidade*, *Gestão de Crises, Continuidade e Desastres*, *Homologação, Qualidade de Código e Deploy*, *Educação do Editor, Tutoriais e Manuais*, *Privacidade Técnica e Criptografia*, *Moderação de Perfis, Avatares e Biografias*, *Automação de Qualidade Editorial e Linters*, *Governança Interinstitucional e Conselhos*, *Observabilidade, Métricas e Alertas SRE*, *Gestão de Sessões, Autenticação e Dispositivos*, *Expansão, Metadados e Governança de Categorias*, *Moderação de Fóruns, Discussões e Comentários*, *Reputação, Pontuação e Gamificação Editorial*, *Internacionalização de Conteúdo e Dados Regionais*, *Monitoramento de Integridade, Hash e Anti-Tamper*, *Gestão de Portais, Página Principal e Destaques*, *Resolução de Disputas Técnicas e Domínios*, *Arquivo de Políticas Revogadas e Legado*, *Gestão de Conhecimento Interno e Runbooks*, *Monitoramento de Links, URLs e Webhooks Externos*, *Curadoria de Listas, Anexos e Índices Temáticos*, *Auditoria de Permissões de Extensões e Módulos*, *Governança de Inteligência Artificial e Fontes Automatizadas*, *Testes de Usabilidade, Pesquisa e Experiência do Leitor*, *Gestão de Notificações, Push FCM e Mensagens do Sistema*, *Curadoria de Termos, Glossários e Nomenclatura Oficial*, *Governança de Dados Públicos, Estatísticas e Métricas Editoriais*, *Auditoria de Banco de Dados, Índices e Migrações*, *Gestão de Filas de Moderação, SLA e Priorização*, *Coordenação de Campanhas, Editatonas e Eventos Comunitários*, *Governança de Chamadas de Vídeo, Áudio e Relay em Tempo Real*, *Gestão de Cache, CDN, Borda e Invalidamento*, *Operação de Busca Full-Text, Sinônimos e Relevância*, *Curadoria de Mapas, Coordenadas e Dados Geoespaciais*, *Gestão de Formulários, Denúncias e Fluxos de Triagem*, *Manutenção de Redirecionamentos, Renomeações e Fusões*, *Gestão de Áudio, Toques e Sinalização de Notificações*, *Auditoria de Regras de Segurança do Firestore e Armazenamento*, *Operação de Certificados TLS, Domínios e Cabeçalhos HTTP*, *Curadoria de Páginas Órfãs, Esboços e Artigos Sem Fontes*, *Gestão de Desempenho no Cliente, Bundles e Carregamento*, *Coordenação de Releases, Notas de Versão e Rollbacks*, *Gestão de Acessos Temporários, Convites e Códigos de Recuperação*, *Governança de Tabelas, Gráficos, Fórmulas e Blocos Especiais*, *Gestão de Temas Visuais, Tipografia e Modo Escuro*, *Monitoramento de Erros em Tempo de Execução e Diagnósticos*, *Operação de Fila de Revisões Pendentes e Mudanças Vigias*, *Gestão de Dicionários, Corretores Ortográficos e Estilo*, *Gestão de Atalhos de Teclado, Produtividade e Fluxos do Editor*, *Auditoria de Exportações PDF, Impressão e Portabilidade*, *Governança de Predefinições de Citação e Referenciamento*, *Operação de Salas de Guerra, Incidentes de Vandalismo e Resposta*, *Gestão de Espaço em Armazenamento, Mídia Órfã e Limpeza* e *Curadoria de Calendários Históricos, Efemérides e Datas*.
    - **160 grupos enciclopédicos gerais** (**1.011 subcategorias**): abrangendo Ciência e Tecnologia, Ciências Exatas, Ciências da Natureza, Ciências Humanas e Sociais, Artes/Cultura e Mídia, Entretenimento/Jogos e Esportes, Saúde e Medicina, Direito/Política e Sociedade, Economia/Negócios e Trabalho, Educação/Filosofia e Religião, Biografias, Brasil e Lusofonia, Ecossistema WazzimaGiygg e Wikis, Mundo e Continentes, Transportes/Energia e Infraestrutura, Gastronomia, Agronegócio/Meio Ambiente e Clima, Cotidiano e Cultura Digital, Matemática Aplicada e Dados, Linguística e Informação, História Mundial, Exploração Espacial, Militar/Defesa e Estratégia, Arquitetura/Engenharia e Materiais, Psicologia e Comportamento, Ciências Biológicas Aplicadas e Veterinária, Finanças Pessoais e Direito Empresarial, Folclore e Mitologias, Indústria Criativa e Games, Sociedade/Demografia e Urbanismo, Referência/Métodos e Ciência Aberta, Geologia e Mineração, Engenharia de Software, Telecomunicações e Redes, Ciência Política e Estado, Comércio Internacional e Logística, Biomedicina e Diagnósticos, Ciências Agrárias e Pesca, Artes Cênicas e Música Clássica, Literatura Mundial, Esportes Individuais/Aquáticos e da Mente, Cinema Mundial, Música Popular, Televisão e Streaming, Esportes Coletivos e Paradesporto, Ciências Cognitivas, Astronomia Observacional, Antropologia Cultural, Design/Moda/Tipografia, Organizações e Prêmios, História da Ciência, Física Aplicada, Química Aplicada, Geografia Física e Biomas, História das Américas, História da Europa/Ásia/África e Oriente Médio, Música Brasileira Regional, Saúde Preventiva e Educação Física, Trabalho/Profissões e Carreiras, Cidades e Patrimônio Arquitetônico, Biologia Molecular e Evolução, Ecologia e Conservação Marinha, Neurociências e Etologia, Direito Internacional/Penal/Civil e Constitucional, Religiões do Mundo, Arqueologia e Pré-História, Energia e Transição Energética, Matemática Discreta e Computabilidade, Jornalismo e Checagem de Fatos, Educação Básica/Superior e Tecnologias Educacionais, Automobilismo e Motociclismo, Aeronáutica/Navios e Engenharia Aeroespacial, Economia Brasileira e História Econômica, Ciências Atuariais/Seguros e Riscos, Urbanismo e Cidades Inteligentes, Ficção Científica/Fantasia e Cultura Nerd, Artes Aplicadas/Fotografia Avançada e Conservação, Ciência de Materiais/Semicondutores e Quântica, Serviços Públicos/Defesa Civil e Segurança Comunitária, Ciência da Informação/Web Semântica e Dados Abertos, Turismo/Hotelaria e Patrimônio Mundial, Habitação e Construção Civil, Economia Digital/Fintechs e Criptoeconomia, Ciências Oceânicas e Hidrologia, Indústria/Manufatura e Revolução 4.0, Ciências Forenses e Criminalística, Psicologia Aplicada e Bem-Estar Emocional, Línguas do Mundo e Famílias Linguísticas, Cultura Maker/Robótica Educacional e DIY, Filosofia Contemporânea/Ciência e Sociedade, Bioquímica/Enzimologia e Farmacologia Aplicada, Gastronomia Brasileira Regional, Sistemas de Transporte Público e Mobilidade Urbana, Climatologia e Fenômenos Atmosféricos, Música Eletrônica e Produção Sonora, Ciências Militares Históricas e Patrimônio Defensivo, Gestão de Projetos e Metodologias Ágeis, Saúde Bucal/Oftalmologia/Dermatologia e Especialidades, Colecionismo/Hobbies Clássicos e Cultura Cotidiana, Ciências Econômicas Aplicadas e Desenvolvimento, Veterinária Aplicada/Animais Domésticos e Bem-Estar Animal, Oceanografia Biológica/Pesca Sustentável e Ambientes Costeiros, Pediatria/Adolescência e Saúde Familiar, Gêneros Musicais do Mundo e Patrimônio Sonoro, Geografia do Brasil (Regiões, Estados e Municípios), Esportes Olímpicos de Combate/Tiro e Precisão, Logística Urbana/Entrega Última Milha e Serviços Postais, História das Tecnologias Cotidianas e Comunicações, Direito Digital/Inteligência Artificial e Proteção de Dados, Ciências Sociais Aplicadas/Serviço Social e Políticas Urbanas, Endocrinologia/Metabolismo/Nutrição Clínica e Saúde Digestiva, Engenharia Civil/Estruturas/Geotecnia e Recursos Hídricos, Robótica Avançada/Drones/Veículos Autônomos e Mecatrônica, Economia Criativa/Marketing/Publicidade e Comunicação Corporativa, História Antiga/Civilizações Clássicas e Antiguidade Oriental, Povos Indígenas/Culturas Originárias e Patrimônio Imaterial, Fotografia/Cinema Documental e Artes Visuais Contemporâneas, Agricultura Urbana/Agroecologia/Permacultura e Jardins, Geopolítica Contemporânea/Diplomacia e Relações Internacionais, Arquivologia/Biblioteconomia/Museologia e Preservação Cultural, Cardiologia/Pneumologia/Ortopedia e Reumatologia, Engenharia Elétrica/Eletrônica de Potência e Sistemas Embarcados, Geografia Mundial (Países, Capitais e Regiões Estratégicas), História Medieval/Renascimento e Idade Moderna, Economia do Agronegócio/Alimentos e Cadeias Rurais, Gêneros Literários/Quadrinhos/Mangás e Narrativas Gráficas, Jogos de Tabuleiro/RPG de Mesa/Cartas e Xadrez, Engenharia Química/Processos Industriais e Biotecnologia Industrial, Educação Especial/Inclusão Escolar e Alfabetização, Cultura Popular Brasileira/Festas/Danças e Tradições Regionais, Fisioterapia/Reabilitação Motora e Terapia Ocupacional, Psiquiatria Clínica/Saúde Mental Pública e Psicoterapias, Engenharia Mecânica/Termodinâmica e Sistemas Fluidodinâmicos, Energia Solar/Eólica/Hidrogênio e Armazenamento Elétrico, Estatística Avançada/Probabilidade e Inferência Causal, Cinematografia/Roteiro/Direção e Montagem Audiovisual, Teatro Clássico/Dramaturgia/Ópera e Artes Circenses, Geologia Estrutural/Vulcanologia/Sismologia e Paleontologia, Contabilidade/Finanças Corporativas e Mercado de Capitais, Cultura dos Povos Africanos/Diáspora e Patrimônio Afro-Brasileiro, Nefrologia/Hematologia/Imunologia Clínica e Alergologia, Engenharia Naval/Portos/Hidrovias e Arquitetura Oceânica, Ciência de Dados/Aprendizado de Máquina e Visão Computacional, História Contemporânea/Século XX/Guerras Mundiais e Guerra Fria, Música Clássica/Orquestração/Compositores e Instrumentos, Literatura Brasileira/Movimentos Literários e Autores Clássicos, Esportes de Inverno/Esportes Radicais e Atividades ao Ar Livre, Engenharia Agronômica/Zootecnia/Silvicultura e Irrigação, Filosofia Oriental/Ética Antiga/Estética e Epistemologia, Arquitetura Moderna/Sustentável/Paisagismo e Design de Interiores, Gastroenterologia/Hepatologia/Urologia e Ginecologia Clínica, Engenharia de Produção/Pesquisa Operacional e Qualidade Industrial, Banco de Dados/Sistemas Distribuídos e Computação em Nuvem, Sociologia Urbana/Movimentos Sociais/Cultura e Desigualdade, Rádio/Podcasting/Jornalismo Digital e Comunicação Sonora, Escultura/Gravura/Cerâmica Artística e Artes Têxteis, Artes Marciais Tradicionais/Esportes de Luta e Defesa Pessoal, Botânica Sistemática/Micologia/Zoologia de Invertebrados e Entomologia, Economia Internacional/Políticas Comerciais e Moedas Globais e Patrimônio Imaterial/Línguas Lusófonas e Cultura da CPLP.
- **Barra Lateral de Categorias na Aba Artigo (`ArticleCategoriesSidebar`):** Em vez de exibir todos os artigos soltos de uma vez, lista todas as categorias e subcategorias **recolhidas por padrão**, com filtros de escopo (`Todas`, `Gerais`, `Adm`), busca rápida e expansão progressiva até os artigos.
- **Diretório Completo no Rodapé do Artigo (`ArticleCategories`):** Barra `#catlinks` ao estilo Wikipédia + diretório pesquisável com abas `Todas`, `Enciclopédicas` e `Administrativas` e selos GEW.
- **Explorador (`CategoryExplorer`), Árvore (`CategoryTreeView`) e Páginas `Categoria:` (`CategoryPageView`):** Navegação master-detail, links para painéis administrativos correspondentes e listagem alfabética automática (`A–Z`, `pt-BR`) tanto por tags `[[Categoria:...]]` quanto por links internos no texto.
- **Seletor de Metadados (`PageMetadataModal`):** Atribuição rápida a partir das árvores geral e administrativa com suporte à sintaxe `Pai > Subcategoria`.
- **Importação e Dumps XML (`ImportPage`, `WikiArticleImporter`, `wikiXmlDump.ts`):** Importação em lote via XML, URL externa e tendências da internet (`/api/v1/import/*`), além de exportação estruturada.
- **Mudanças Recentes (`RecentChangesPage`), Portais (`PortalView`) e Páginas Especiais (`SpecialPagesHub`):** Índice central com *Todas as páginas*, *Mudanças recentes*, *Explorador/Árvore de categorias*, *Predefinições*, *Dados semânticos*, *Páginas afluentes*, *Contribuições*, *Páginas vigiadas*, *Artigo aleatório*, *Busca global* (`WikiGlobalSearchBar`) e exploradores de arquivos estilo árvore (`UnifiedRootExplorer`, `ArticlesFileExplorer`, `RecentChangesFileExplorer`, `SpecialPagesFileExplorer`, `UsersFileExplorer`, `UserPageFileExplorer`).

### 👥 Usuários, Comunidade, Autenticação e Gamificação
- **Perfis e Contribuições (`UserPageView` & `UserDirectory`):** Páginas pessoais com userboxes, mural de discussão pública (com avisos automáticos via `authorTalkWarningService.ts`) e histórico de contribuições.
- **Autenticação Segura e 2FA (`GoogleOneTapPopup`, `GoogleAuthenticatorModal`, `totp.ts`):** Login com Firebase Auth, autenticação em dois fatores (TOTP com QR Code) e desafio interativo (`MarioRecaptchaModal`).
- **Chat Direto, Chamadas de Vídeo e Notificações (`ChatDrawer`, `ChatVideoCallPanel`, `videoCallService.ts`, `callRingtone.ts`, `FcmTopicSubscriptions`, `RealtimeUpdateToast`):** Mensagens diretas em tempo real, **chamadas de vídeo com WebRTC P2P sinalizado pelo Firebase Firestore e relay automático/manual em pacotes JSON de imagem (`wazzima-video-frame-json/v1`)**, **toque sonoro de chamada (recebida, chamando e sinais de conexão/encerramento via Web Audio API) com controle persistente de mudo**, páginas vigiadas com notificações Web Push (FCM) e alertas de atualização ao vivo.
- **Engajamento e Feedback (`DailyChecklistModal`, `ChecklistGamificationAdmin`, `ArticleRatingWidget`, `ArticleFeedbackWidget`, `WikiReportModal`):** Checklist diário gamificado com pontos mensais, avaliação de artigos, feedback de leitores e geração de relatórios (`reportGenerator.ts`).
- **Avisos Globais e Tela Inicial (`GlobalSiteNoticeBanner`, `SiteNoticesManager`, `HomeScreen`, `MobileAppNavBar`, `WikidiotaParodyBanner`, `MaintenanceScreen`, `OfflineIndicator`, `AppInstallModal`):** Comunicados institucionais no topo, barra de navegação mobile, tela de manutenção, suporte offline e instalação como PWA.

### 🛡️ Segurança, Anti-Vandalismo, Memória e Governança
- **Alerta de Possível Vandalismo (`vandalismAlertExtension.ts` & `/api/v1/security/vandalism-alert`):** Analisa edições em tempo real antes de salvar e alerta o usuário; se o editor optar por ignorar o aviso, a edição recebe automaticamente a **predefinição de possível vandalismo** e a **central dos administradores é notificada**.
- **Guardião de Memória (`memoryGuardExtension.ts` & `/api/v1/security/memory-guard`):** Extensão para prevenir sobrecarga de memória no Wiki-site, com monitoramento em tempo real e rotina de limpeza/expurgo (`/api/v1/security/memory-guard/purge`).
- **Extensão Anti-Chatbot (`chatbotBlockerExtension.ts`, `chatbotGuard.ts`, `server/middleware/chatbotBlocker.ts`):** Bloqueia crawlers e fetchers de chatbots/IA com `/robots.txt` dinâmico, cabeçalhos `X-Robots-Tag` / `noai` e política configurável pelos Burocratas.
- **Motor Anti-Spam (`antiSpamEngine.ts`, `AntiSpamDashboard`):** Detecção de spam, registro de incidentes (`spam_incidents`) e bloqueio preventivo.
- **Geo-Bloqueio e Detecção de VPN (`geoIpBlocker.ts`, `GeoBlockedScreen`, `vpnDetector.ts`, `VpnAdminChecker`):** Controle de acesso por geolocalização IP e monitoramento de proxies/VPNs.
- **CheckUser e Vínculos de Contas (`CheckUserVerification`, `accountLinkEvaluator.ts`):** Auditoria técnica de contas, telemetria, avaliação de contas alternativas/fantoches, bloqueios de faixa CIDR/ASN e logs de verificação.
- **Blindagem HTTP e Framing (`frameGuard.ts`, `helmet`, `express-rate-limit`):** Proteção contra arquivos sensíveis, limitação de taxa e `Content-Security-Policy` (`frame-ancestors`) compatível com o ambiente de preview.
- **CentralAuth, Burocratas e Painel DevAdmin (`BureaucratPage`, `UserManagement`, `DevAdminDashboard`, `ExtensionsManager`, `AllowedDomainsManager`, `SystemLogs`, `MeshTopology`, `MigrationExplorer`, `ApiWorkbench`):** Gestão de papéis (`reader`, `editor`, `moderator`, `sysop`, `bureaucrat`, `bot`), ativação/desativação de extensões (`ExtensionsContext`), domínios permitidos, topologia de serviços, migração PHP→Node e console de APIs.
- **Conselhos, Desbloqueio e Conformidade Legal (`ArbitrationCouncil`, `BlpEthicsCouncil`, `UnblockEvaluation`, `AdminLgpdDashboard`, `DataRemovalRequests`, `LgpdMarcoCivilRules`, `PrivacyCenterPage`, `PrivacyConsentBanner`, `RegulatoryDecisionNotice`, `EmergencyContact`):** Arbitragem (ArbCom), ética em biografias de pessoas vivas (BLP), pedidos de desbloqueio, requisições LGPD/DSA/Marco Civil, avisos regulatórios e contato de emergência.
- **Auditoria e Revisões (`ArticleHistory`, `HistoryDiff`, `DiffLookupInput`, `diffHelper.ts`):** Histórico imutável SHA-256, cálculo de diff (Myers) e reversão (*rollback*).

### 🤖 Bots, IA Server-Side e Tempo Real
- **Motor e Gerenciador de Bots (`BotEngine`, `BotExecutionService`, `BotManagementView`, `BotAgentManager`, `autoBotLoginService.ts`):** Automação de verificação de citações (com `@google/genai` server-side e fallback heurístico), reversão automática de vandalismo, varreduras agendadas, auditoria LGPD e verificação de links.
- **Busca Fundamentada (`/api/v1/search/grounded`):** Pesquisa com *Google Search Grounding* quando `GEMINI_API_KEY` está configurada no servidor.
- **EventStreams (SSE) e PWA:** Transmissão em tempo real de mudanças recentes (`EventStreamViewer`), registro de Service Worker (`serviceWorkerRegistration.ts`) e suporte offline.

---

## 🏗️ Arquitetura e Estrutura de Pastas

```text
├── api/                    # Entrada serverless (Vercel)
├── public/                 # Manifesto PWA, Service Worker, logo, robots.txt e assets públicos
├── server/                 # Backend Express + TypeScript
│   ├── app.ts              # Express, Helmet, CORS, Rate Limit, /robots.txt, /sitemap.xml, /health
│   ├── gateway.ts          # API Gateway (/api/v1/*)
│   ├── firebaseAdmin.ts    # Firebase Admin SDK
│   ├── middleware/         # Autenticação JWT (auth.ts) e anti-chatbot (chatbotBlocker.ts)
│   ├── services/           # actionApi, articleImporter, auth, botEngine, content, events, geminiClient, parsoid, revisions, search, telemetry
│   └── validation/         # Schemas Zod para validação de entrada
├── src/                    # Frontend React 19 + TypeScript + Tailwind CSS v4
│   ├── components/         # 85 componentes (leitura, edição, categorias, imagem JSON, usuários, chat, etc.)
│   │   └── admin/          # 20 painéis administrativos (LGPD, Anti-Spam, ArbCom, BLP, CheckUser, VPN, Bots, etc.)
│   ├── context/            # Contextos globais (ExtensionsContext, LgpdRequestsContext)
│   ├── data/               # Registro GEW (updateRegistry.ts), artigos iniciais e predefinições
│   ├── extensions/         # 21 módulos de extensões em tempo de execução + bots/
│   ├── hooks/              # Hooks customizados (ex.: usePWAInstall)
│   ├── services/           # 23 serviços (Parsoid, drafts, jsonImage, notificações, 2FA, recaptcha, catálogos)
│   ├── utils/              # 38 utilitários (wikiCategories, youtubeEmbed, paintProject, diff, SEO, guardas, PDF, GIF)
│   ├── api.ts              # Cliente HTTP para o API Gateway e integração Firestore
│   └── firebase.ts         # SDK Firebase Web (Auth, Firestore, FCM)
├── tests/                  # 65 arquivos de teste automatizados (Vitest + Supertest)
├── server.ts               # Bootstrap unificado (Express + Vite middlewares em dev / estático em prod)
├── firebase-blueprint.json # Contrato das entidades e coleções do Firestore
└── firestore.rules         # Regras de segurança Zero-Trust ABAC do Cloud Firestore
```

---

## 🔌 Principais Endpoints da API (`/api/v1`)

| Domínio | Rotas Principais | Descrição |
|---|---|---|
| **Conteúdo** | `GET /content/articles`, `GET /content/articles/:slug`, `GET /content/articles/:slug/rendered`, `GET /content/random`, `GET /content/stats`, `POST /content/articles`, `POST /content/articles/:slug/rollback` | Leitura, estatísticas, renderização, criação/edição autenticada e reversão de artigos |
| **Parsoid** | `POST /parsoid/parse`, `POST /parsoid/tokenize` | Conversão Wikitexto → HTML5 sanitizado, TOC e categorias |
| **Revisões** | `GET /revisions/recent`, `GET /revisions/article/:slug`, `GET /revisions/:revId`, `GET /revisions/diff/:fromRevId/:toRevId` | Histórico imutável SHA-256 e diff linha a linha |
| **Busca** | `GET /search/query`, `GET /search/suggest`, `POST /search/grounded` | Busca por texto/namespace, autocomplete e busca fundamentada (Gemini) |
| **Eventos (SSE)** | `GET /events/stream`, `GET /events/history` | Transmissão em tempo real de mudanças recentes via Server-Sent Events |
| **Importação** | `POST /import/trending-internet`, `POST /import/from-url`, `POST /import/batch` | Importação de artigos a partir da web, URLs e lotes |
| **Autenticação** | `GET /auth/users`, `GET /auth/me`, `PUT /auth/users/:userId`, `POST /auth/users/upsert`, `DELETE /auth/users/:userId` | Gestão de usuários e controle RBAC via Firebase ID Token |
| **Bots & Auditoria** | `POST /bots/verify-citations`, `POST /bots/scan`, `POST /bots/check-lgpd`, `POST /bots/audit-user`, `GET /bots/users`, `POST /bots/users`, `DELETE /bots/users/:id`, `GET /bots/logs`, `GET /bots/user-audits` | Execução de bots, varreduras, auditoria de usuários e conformidade LGPD |
| **Notificações** | `POST /notifications/push-article-edit` | Disparo FCM Web Push para usuários vigiando um artigo |
| **Segurança** | `GET/POST /security/chatbot-blocker`, `GET/POST /security/antispam`, `GET/POST /security/geo-block`, `GET/POST /security/memory-guard` (+ `/purge`), `GET/POST /security/vandalism-alert`, `/security/checkuser/*` | Gestão de extensões de proteção, CheckUser, bloqueios CIDR, memória e anti-vandalismo |
| **Telemetria & Migração** | `GET /telemetry/topology`, `GET /telemetry/metrics`, `GET /migration/matrix`, `POST /migration/parity-test` | Métricas de serviços, circuit breakers e testes de paridade |

Também estão disponíveis endpoints compatíveis com MediaWiki em `/w/rest.php/v1/page/:title`, `/robots.txt`, `/sitemap.xml` e `/health`.

---

## ⚙️ Requisitos e Variáveis de Ambiente

### Pré-requisitos
- **Node.js:** `>= 20.0.0`
- **Gerenciador de pacotes:** `npm` (ou `bun`)

### Variáveis de Ambiente (`.env`)
Baseie-se no arquivo `.env.example` (nunca versione chaves reais):

| Variável | Obrigatória | Descrição |
|---|---|---|
| `PORT` | Não | Porta do servidor Express (padrão: `3000`) |
| `NODE_ENV` | Não | Ambiente de execução (`development`, `production`, `test`) |
| `APP_URL` | Sim (em prod) | URL pública da aplicação usada para CORS, links canônicos e OAuth |
| `GEMINI_API_KEY` | Opcional | Chave da API Gemini usada exclusivamente no servidor (`/api/v1/bots/verify-citations` e `/api/v1/search/grounded`) |
| `VITE_FIREBASE_VAPID_KEY` | Opcional | Chave pública VAPID do Firebase Cloud Messaging para Web Push em segundo plano |

As configurações públicas do cliente Firebase são carregadas de `firebase-applet-config.json`.

---

## 🚀 Instalação e Comandos

```bash
# 1. Instalar dependências
npm install

# 2. Rodar ambiente de desenvolvimento full-stack (Express + Vite em http://localhost:3000)
npm run dev

# 3. Verificar tipos TypeScript e ESLint
npm run lint

# 4. Executar toda a suíte de testes (Vitest + Supertest)
npm test

# 4.1. Modo observação do Vitest, auditoria de orçamento Lighthouse CI e smoke/E2E Playwright
npm run test:watch
npm run audit:lighthouse
npm run test:smoke
npm run test:e2e

# 5. Gerar build de produção (frontend em dist/)
npm run build

# 6. Iniciar servidor em modo produção
NODE_ENV=production npm start
```

---

## 🔥 Banco de Dados e Regras do Firestore

As definições estão em `firebase-blueprint.json` e as regras **Zero-Trust / ABAC** em `firestore.rules`, cobrindo coleções para:
- **Conteúdo e Histórico:** `articles`, `pages`, `revisions`, `versions`, `wiki_events`, `wiki_metadata`, `article_drafts`, `article_ratings`, `article_votes`.
- **Mídia e Imagens:** `uploaded_files`, `wiki_image_assets` (ativos JSON do `JsonImageEditor`).
- **Usuários, Comunidade e Notificações:** `users`, `userpage`, `user_pages`, `bannedusers`, `direct_chats` (+ `messages`), `user_daily_checklists`, `user_monthly_points`, `watchlist_subscriptions`, `article_notifications`, `fcm_tokens`, `user_totp_secrets`, `privacy_consents`.
- **Extensões, Bots e Governança:** `extensions`, `wiki_extensions`, `wiki_extension_registry`, `wiki_extension_logs`, `allowed_domains`, `site_notices`, `bot_agents_config`, `bot_users`, `bot_activity_logs`, `system_telemetry`, `telemetry`, `audit_logs`, `system_logs`, `sync_status`.
- **Segurança, CheckUser e Conformidade Legal:** `spam_incidents`, `user_abuse_audits`, `account_telemetry`, `account_verifications`, `linked_account_evaluations`, `checkuser_investigations`, `checkuser_range_blocks`, `checkuser_audit_logs`, `vpn_detections`, `compliance_records`, `arbitration_cases`, `blp_ethics_cases`, `data_removals`, `dsa_notices`, `emergency_reports`, `unblock_requests`.

Princípios aplicados: leitura pública apenas nas coleções enciclopédicas/configuração pública; escrita autenticada e bloqueio para usuários banidos; artigos protegidos restritos a moderadores/sysops/burocratas; imutabilidade de revisões e logs de auditoria; e isolamento estrito de dados privados e sensíveis.

---

## 🧪 Testes Automatizados

A pasta `tests/` reúne **65 arquivos de teste** cobrindo regras de negócio, interface, editor, extensões, parser Parsoid, API Gateway e segurança:

```bash
npm test
```

Entre os cenários validados:
- **GEW, NMW & Categorias:** `gew_updates.test.tsx`, `nmw_updates_and_background_log.test.tsx`, `nmw_quality_security_updates.test.tsx`, `wikipedia_categories.test.tsx`, `category_explorer_and_user_contribs.test.tsx` (256 categorias, 1.580 subcategorias, barra lateral da aba Artigo, `#catlinks`, visualizador de PDFs de origem, log de fundo com exportação `.txt`, cabeçalhos Helmet endurecidos, Lighthouse CI, Vitest e Playwright).
- **Editor, Predefinições e Mídia:** `youtube_template.test.tsx`, `json_image_editor.test.tsx`, `file_upload_extension.test.tsx`, `promo_video_studio.test.tsx`, `special_characters_menu.test.tsx`, `references_manager.test.tsx`, `formatted_side_by_side_editor.test.tsx`, `mediawiki_formatting_guidelines.test.tsx`, `editor_template_autofix.test.tsx`, `template_debug_highlighting.test.tsx`, `draft_autosave.test.ts`, `print_pdf_export.test.ts`.
- **Segurança, Bots e Governança:** `vandalism_alert.test.tsx`, `memory_guard.test.tsx`, `chatbot_blocker.test.tsx`, `anti_spam.test.tsx`, `geo_ip_blocker.test.tsx`, `checkuser_account_links.test.tsx`, `google_authenticator_2fa.test.tsx`, `mario_recaptcha.test.tsx`, `frame_guard.test.ts`, `rules.test.ts`, `permissions.test.ts`, `admin_lgpd_dashboard.test.tsx`, `privacy_compliance.test.tsx`, `regulatory_decision_notice.test.tsx`, `bot_auto_warning.test.tsx`, `auto_bot_login_routine.test.ts`.
- **Plataforma e Tempo Real:** `gateway.test.ts`, `seo_and_grounding.test.ts`, `service_worker.test.ts`, `fcm_topics.test.tsx`, `realtime_update_toast.test.tsx`, `notifications.test.ts`, `chat_permissions.test.tsx`, `chat_video_calls.test.tsx` (incluindo toque sonoro), `theme_appearance.test.tsx`, `site_notice.test.tsx`, `article_importer.test.tsx`.

---

## ☁️ Deploy

- **Cloud Run / Node.js:** Execute `npm run build` e inicie com `npm start` (`node server.ts` na porta `3000` ou `PORT`).
- **Vercel:** Configurado via `vercel.json` e `api/index.ts`, roteando `/api/*` para a função serverless Express e servindo a SPA a partir de `dist/`.

---

## 📄 Licença

Distribuído sob a licença **Apache 2.0**. Consulte o arquivo [LICENSE](./LICENSE) para mais informações.
