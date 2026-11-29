# NotMediaWiki — Projetos WazzimaGiygg

> Enciclopédia colaborativa moderna inspirada no ecossistema Wikimedia/MediaWiki, construída com **React 19**, **Vite**, **Tailwind CSS v4**, **Express + TypeScript**, **Parser Parsoid AST** e **Firebase (Auth, Firestore e FCM)**.

---

## 📋 Visão Geral

O **NotMediaWiki** (`core.wazzimagiygg.com`) converte conceitos centrais da arquitetura MediaWiki para uma aplicação full-stack em TypeScript com sincronização em tempo real via Cloud Firestore, editor visual/Wikitexto completo, histórico imutável de revisões e controles de governança administrativa.

### Principais Funcionalidades

#### 📝 Leitura, Escrita e Formatação MediaWiki
- **Editor Dual (`WikiEditor` + `RichFormattedEditor`):** Alternância fluida entre edição **Visual** e **Código-fonte (Wikitexto)** com rascunho automático (`draftService`), localizar/substituir (`Ctrl+F`) e desfazer/refazer (`Ctrl+Z` / `Ctrl+Y`).
- **Hierarquia, Ênfase e Blocos Inseríveis:** Suporte a título da página (`Ctrl+1`), cabeçalho e subtítulos (`Ctrl+2` a `Ctrl+6`), parágrafo (`Ctrl+0`), pré-formatado (`Ctrl+7`), citação (`Ctrl+8`), negrito/itálico/sublinhado/tachado/código/sobrescrito/subscrito, links internos/externos (`Ctrl+K`), citações (`<ref>` / `<references />`), tabelas, galerias, predefinições, comentários (`Ctrl+Alt+M`), assinatura, bloco de código (PrismJS), hieróglifos, partitura, fórmulas química e matemática (estilo LaTeX), mapas e gráficos.
- **Menu de Caracteres Especiais (`SpecialCharactersMenu`):** Inserção na posição exata do cursor no `WikiEditor`, organizado em grupos (Usados recentemente, Símbolos, Latino / Latino estendido, AFI/IPA, Grego, Cirílico, Árabe, Hebraico, Devanágari, entre outros sistemas de escrita).
- **Parser Parsoid AST (`server/services/parsoid.ts` & `src/services/parsoid.ts`):** Conversão de Wikitexto e sintaxe Wikidot para HTML5 semântico com sanitização estrita anti-XSS (`sanitize-html`), geração automática de sumário (TOC), infoboxes (`Infobox`, `Infobox Software`, `Infobox Usuário`), notas de rodapé e metadados semânticos.
- **Exportação e Leitura:** Modo leitura imersivo (Zen Mode), alinhamento configurável, temas claro/escuro e exportação para PDF (`html2pdf.js` / impressão).

#### 🗂️ Categorias, Páginas Especiais e Mudanças Recentes
- **Páginas de Categorias (`Categoria:...` / Namespace 14 — `CategoryPageView`):** Listagem automática em **ordem alfabética (`A–Z`, `pt-BR`)** de todas as subcategorias e páginas associadas, incluindo tanto artigos marcados com tag (`[[Categoria:...]]` / `[[Category:...]]` / campo `categories`) quanto artigos que citam o link da categoria no corpo do texto (`[[:Categoria:...]]`, `{{#categorytree:...}}` ou links HTML/Markdown), com atualização em tempo real via Firestore.
- **Explorador de Categorias (`CategoryExplorer`) & Árvore (`CategoryTreeView`):** Navegação master-detail por todas as categorias existentes, busca interna, contagem de artigos e visualização hierárquica de categorias-mãe e subcategorias.
- **Mudanças Recentes (`RecentChangesPage`):** Fluxo dedicado (`#/mudancas-recentes` / `Especial:MudancasRecentes`) com filtros por tipo de evento, namespace, usuário e atualização em tempo real via EventStreams (SSE) e Firestore.
- **Central de Páginas Especiais (`SpecialPagesHub`):** Índice unificado para *Todas as páginas*, *Mudanças recentes*, *Explorador de categorias*, *Árvore de categorias*, *Predefinições*, *Dados semânticos*, *Páginas afluentes*, *Contribuições*, *Páginas vigiadas*, *Artigo aleatório* e *Importação/Exportação XML*.
- **Páginas de Usuário e Contribuições (`UserPageView` & `UserDirectory`):** Perfis com userboxes, página de discussão pública e aba dedicada de **Contribuições** listando edições e criações do usuário.

#### 🛡️ Segurança, Anti-Chatbot e Governança
- **Extensão Anti-Chatbot (`ChatbotBlocker`):** Middleware Express (`server/middleware/chatbotBlocker.ts`), guarda de cliente (`src/utils/chatbotGuard.ts`) e `/robots.txt` dinâmico para impedir que crawlers e fetchers de chatbots/IA abram links do Wiki-site, com modos configuráveis pelos Burocratas.
- **Blindagem HTTP e Framing:** `helmet`, `express-rate-limit`, proteção de arquivos sensíveis (`firestore.rules`, `.env`, configurações internas), cabeçalhos `X-Robots-Tag` / meta `noai` e `Content-Security-Policy` (`frame-ancestors`) compatível com Google AI Studio.
- **CentralAuth & Governança (`BureaucratPage`, `DevAdminDashboard`, `admin/*`):** Controle de acesso baseado em papéis (`reader`, `editor`, `moderator`, `sysop`, `bureaucrat`, `bot`), gestão de extensões (`ExtensionsManager`), domínios permitidos (`AllowedDomainsManager`), conselho de arbitragem (ArbCom), CheckUser, detecção de VPN, recursos de desbloqueio e conformidade LGPD/Marco Civil.
- **Auditoria e Revisões:** Histórico de versões com hash SHA-256, cálculo de diff (algoritmo de Myers) e reversão (*rollback*).

#### 🤖 Bots, IA e Notificações em Tempo Real
- **Motor de Bots (`BotEngine` & `BotExecutionService`):** Automação para verificação de citações (com integração server-side `@google/genai` usando `gemini-4-hydrogen` e fallback heurístico), detecção de vandalismo com reversão automática, auditoria LGPD e verificação de links.
- **Busca Fundamentada:** Pesquisa com *Google Search Grounding* no endpoint `/api/v1/search/grounded` quando `GEMINI_API_KEY` está configurada no servidor.
- **Watchlist, Chat Direto e PWA:** Assinatura de páginas vigiadas com notificações Web Push (FCM), chat direto em tempo real entre editores, suporte offline com Service Worker e instalação como PWA.

---

## 🏗️ Arquitetura e Estrutura de Pastas

```text
├── api/                    # Entrada serverless (Vercel)
├── public/                 # Manifesto PWA, Service Worker e assets públicos
├── server/                 # Backend Express + TypeScript
│   ├── app.ts              # Configuração Express, Helmet, CORS, Rate Limit, /robots.txt, /sitemap.xml
│   ├── gateway.ts          # API Gateway (/api/v1/*)
│   ├── firebaseAdmin.ts    # Inicialização Firebase Admin SDK
│   ├── middleware/         # Autenticação JWT (auth.ts) e bloqueio de chatbots (chatbotBlocker.ts)
│   ├── services/           # Content, Parsoid, Revisions, CirrusSearch, EventStreams (SSE), Auth, BotEngine, Telemetry, Gemini
│   └── validation/         # Schemas Zod para validação de entrada
├── src/                    # Frontend React 19 + TypeScript + Tailwind CSS v4
│   ├── components/         # Componentes de leitura, edição, categorias, usuários, chat e administração
│   ├── context/            # Contextos globais (ExtensionsContext, LgpdRequestsContext)
│   ├── data/               # Artigos iniciais, predefinições e dados padrão
│   ├── extensions/         # Definições de extensões em tempo de execução
│   ├── hooks/              # Hooks customizados (ex.: usePWAInstall)
│   ├── services/           # Parsoid cliente, drafts, notificações, hooks e bots
│   ├── utils/              # Categorias, namespaces, parser semântico, SEO, diff, exportação PDF, guardas
│   ├── api.ts              # Cliente HTTP para o API Gateway e integração Firestore
│   └── firebase.ts         # SDK Firebase Web (Auth, Firestore, FCM)
├── tests/                  # Suíte de testes automatizados (Vitest + Supertest)
├── server.ts               # Bootstrap unificado (Express + Vite middlewares em dev / estático em prod)
├── firebase-blueprint.json # Contrato das entidades e coleções do Firestore
└── firestore.rules         # Regras de segurança Zero-Trust ABAC do Cloud Firestore
```

---

## 🔌 Principais Endpoints da API (`/api/v1`)

| Domínio | Rotas Principais | Descrição |
|---|---|---|
| **Conteúdo** | `GET /content/articles`, `GET /content/articles/:slug`, `GET /content/articles/:slug/rendered`, `GET /content/random`, `POST /content/articles`, `POST /content/articles/:slug/rollback` | Leitura, renderização, criação/edição autenticada e reversão de artigos |
| **Parsoid** | `POST /parsoid/parse`, `POST /parsoid/tokenize` | Conversão Wikitexto → HTML5 sanitizado, TOC e categorias |
| **Revisões** | `GET /revisions/article/:slug`, `GET /revisions/:revId`, `GET /revisions/diff/:fromRevId/:toRevId` | Histórico imutável SHA-256 e diff linha a linha |
| **Busca** | `GET /search/query`, `GET /search/suggest`, `POST /search/grounded` | Busca por texto/namespace, autocomplete e busca fundamentada (Gemini) |
| **Eventos (SSE)** | `GET /events/stream`, `GET /events/history` | Transmissão em tempo real de mudanças recentes via Server-Sent Events |
| **Autenticação** | `GET /auth/users`, `GET /auth/me`, `POST /auth/users`, `PUT /auth/users/:userId`, `POST /auth/users/upsert`, `POST /auth/users/:userId/ban` | Gestão de usuários e controle RBAC via Firebase ID Token |
| **Bots & Auditoria** | `POST /bots/verify-citations`, `POST /bots/auto-revert`, `POST /bots/scan`, `POST /bots/check-lgpd`, `GET /bots/logs` | Execução de bots, varreduras, auditoria LGPD e reversão automática |
| **Notificações** | `POST /notifications/push-article-edit` | Disparo FCM Web Push para usuários vigiando um artigo |
| **Segurança** | `GET /security/chatbot-blocker/status`, `POST /security/chatbot-blocker` | Consulta de status e política da extensão `ChatbotBlocker` |
| **Telemetria & Migração** | `GET /telemetry/topology`, `GET /telemetry/metrics`, `GET /migration/matrix`, `POST /migration/parity-test` | Métricas de serviços, circuit breakers e testes de paridade |

Também estão disponíveis endpoints compatíveis com MediaWiki em `/api.php`, `/w/rest.php/v1/page/:title`, `/robots.txt`, `/sitemap.xml` e `/health`.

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
| `APP_URL` | Sim (em prod) | URL pública da aplicação usada para CORS e links canônicos |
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

# 5. Gerar build de produção (frontend em dist/)
npm run build

# 6. Iniciar servidor em modo produção
NODE_ENV=production npm start
```

---

## 🔥 Banco de Dados e Regras do Firestore

As definições de entidades estão em `firebase-blueprint.json` e as regras de acesso em `firestore.rules`, seguindo controle **Zero-Trust / ABAC**:
- **Coleções públicas para leitura:** `articles`, `revisions`, `wiki_events`, `user_pages`, `extensions`, `allowed_domains`.
- **Escrita autenticada:** Toda criação/edição exige `request.auth != null` e usuário não banido; artigos protegidos (`isProtected: true`) aceitam escrita apenas de moderadores/administradores.
- **Imutabilidade:** `revisions`, `wiki_events` e `audit_logs` impedem alterações e exclusões após gravados.
- **Perfis e privilégios:** Usuários comuns (`editor`) não podem elevar o próprio `role`, alterar `editCount` ou remover banimentos; ações administrativas ficam restritas a `bureaucrat`, `sysop` e `moderator`.
- **Dados privados/sensíveis:** `direct_chats`, `article_drafts`, `watchlist_subscriptions`, `article_notifications`, `fcm_tokens`, `checkuser_investigations`, `data_removals` e `compliance_records` restringem leitura/escrita aos respectivos donos ou administradores autorizados.

---

## 🧪 Testes Automatizados

A pasta `tests/` reúne **40 arquivos de teste** cobrindo regras de negócio, interface, parser Parsoid, API Gateway e segurança:

```bash
npm test
```

Entre os cenários validados:
- Categorias ao estilo Wikipédia, ordenação alfabética (`A–Z`) por tags e links internos, `CategoryExplorer` e `#catlinks`.
- `WikiEditor`, `RichFormattedEditor`, `SpecialCharactersMenu` (inserção no cursor) e diretrizes de formatação MediaWiki.
- Bloqueio de chatbots (`chatbotBlocker`), validação de `firestore.rules`, CSP/iframe policy e autenticação/permissões no gateway.
- Mudanças recentes (`RecentChangesPage`), páginas de usuário e contribuições, histórico/diff, rascunhos automáticos, PWA/Service Worker e notificações.

---

## ☁️ Deploy

- **Cloud Run / Node.js:** Execute `npm run build` e inicie com `npm start` (`node server.ts` na porta `3000` ou `PORT`).
- **Vercel:** Configurado via `vercel.json` e `api/index.ts`, roteando `/api/*` para a função serverless Express e servindo a SPA a partir de `dist/`.

---

## 📄 Licença

Distribuído sob a licença **Apache 2.0**. Consulte o arquivo [LICENSE](./LICENSE) para mais informações.
