import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  WIKI_UPDATES_REGISTRY,
  WIKI_UPDATES_SOURCE_PDF,
  getWikiUpdateRecord,
} from '../src/data/updateRegistry';
import {
  ADMIN_CATEGORY_SCOPE_ROOT,
  ADMINISTRATIVE_CATEGORY_TREE,
  GENERAL_CATEGORY_TREE,
  buildCategoryIndex,
  buildFullCategoryDirectory,
  extractInlineSubcategoryEdges,
  getAdminCategoryMeta,
  getCategoryPageDetails,
  isAdministrativeCategory,
  isKnownGeneralCategory,
  parseCategoryTag,
} from '../src/utils/wikiCategories';
import { ArticleCategories } from '../src/components/ArticleCategories';
import { ArticleCategoriesSidebar } from '../src/components/ArticleCategoriesSidebar';
import { CategoryExplorer } from '../src/components/CategoryExplorer';
import { CategoryTreeView } from '../src/components/CategoryTreeView';
import { UpdatesReportModal } from '../src/components/UpdateIdBadge';
import { addWikitextCategory, removeWikitextCategory } from '../src/components/PageMetadataModal';
import type { Article } from '../src/types';

function makeArticle(overrides: Partial<Article>): Article {
  return {
    id: overrides.id || `id-${overrides.slug || 'a'}`,
    slug: overrides.slug || 'Artigo_Teste',
    title: overrides.title || 'Artigo Teste',
    namespace: overrides.namespace ?? 0,
    wikitext: overrides.wikitext || '',
    summary: overrides.summary || 'Resumo de teste',
    categories: overrides.categories || [],
    createdAt: '2026-12-25T13:00:00.000Z',
    updatedAt: '2026-12-25T13:20:00.000Z',
    latestRevisionId: 'rev-1',
    views: 10,
    isProtected: overrides.isProtected ?? false,
  };
}

describe('GEW Updates (notmediawiki_dcd91ea8.pdf)', () => {
  it('GEW.19.C.132458.7EA — registers all 4 exact GEW update IDs, 4 NMW update IDs, and source PDFs', () => {
    const ids = WIKI_UPDATES_REGISTRY.map(r => r.id);
    expect(ids).toContain('GEW.19.C.132458.7EA');
    expect(ids).toContain('GEW.19.C.1324.7EA');
    expect(ids).toContain('GEW.19.C.1323.7EA');
    expect(ids).toContain('GEW.19.C.1322.7EA');
    expect(ids).toContain('NMW.1E.C.134024.7EA');
    expect(ids).toContain('NMW.1E.C.134014.7EA');
    expect(ids).toContain('NMW.1E.C.1340.7EA');
    expect(ids).toContain('NMW.1E.C.1339.7EA');
    expect(WIKI_UPDATES_SOURCE_PDF).toBe('/assets/aistudio/notmediawiki_dcd91ea8.pdf');
    expect(getWikiUpdateRecord('GEW.19.C.1324.7EA').description).toMatch(/desbloqueio/i);
    expect(getWikiUpdateRecord('GEW.19.C.1324.7EA').description).toMatch(/verificação de contas/i);
  });

  it('GEW.19.C.1323.7EA — parses hierarchical [[Categoria:Pai > Subcategoria]] tags and edges', () => {
    expect(parseCategoryTag('Software > Software Livre')).toEqual({
      name: 'Software Livre',
      sortKey: undefined,
    });
    expect(parseCategoryTag('Ciência > Física > Física Quântica|Quantica')).toEqual({
      name: 'Física Quântica',
      sortKey: 'Quantica',
    });

    const edges = extractInlineSubcategoryEdges(
      'Texto [[Categoria:Ciências > Biologia > Botânica]] e [[Categoria:Tecnologia > Web]]'
    );
    expect(edges).toEqual([
      { parent: 'Ciências', child: 'Biologia' },
      { parent: 'Biologia', child: 'Botânica' },
      { parent: 'Tecnologia', child: 'Web' },
    ]);

    const next = addWikitextCategory('Corpo', 'Software > Software Livre');
    expect(next).toBe('Corpo\n[[Categoria:Software > Software Livre]]');
    expect(removeWikitextCategory(next, 'Software Livre')).toBe('Corpo');
  });

  it('GEW.19.C.1324.7EA — provides expanded administrative & general taxonomies while preserving default index compatibility', () => {
    const articles = [
      makeArticle({
        slug: 'Node.js',
        title: 'Node.js',
        wikitext: '[[Categoria:Software > Node.js software]]',
      }),
    ];

    const defaultIndex = buildCategoryIndex(articles);
    expect(defaultIndex.has('administracao da wiki')).toBe(false);
    expect(defaultIndex.has('artes, cultura e midia')).toBe(false);

    const fullIndex = buildCategoryIndex(articles, {
      includeAdminTaxonomy: true,
      includeGeneralTaxonomy: true,
    });
    expect(fullIndex.has('administracao da wiki')).toBe(true);
    expect(fullIndex.has('discussao e desbloqueio')).toBe(true);
    expect(fullIndex.has('pedidos de desbloqueio')).toBe(true);
    expect(fullIndex.has('verificacao de contas')).toBe(true);
    expect(fullIndex.has('suporte e atendimento administrativo')).toBe(true);
    expect(fullIndex.has('auditoria e logs do sistema')).toBe(true);
    expect(fullIndex.has('artes, cultura e midia')).toBe(true);
    expect(fullIndex.has('entretenimento, jogos e esportes')).toBe(true);
    expect(fullIndex.has('saude e medicina')).toBe(true);

    expect(fullIndex.has('direitos autorais e licenciamento')).toBe(true);
    expect(fullIndex.has('gestao de midia e arquivos')).toBe(true);
    expect(fullIndex.has('qualidade e curadoria editorial')).toBe(true);
    expect(fullIndex.has('comunicacao e alertas do sistema')).toBe(true);
    expect(fullIndex.has('mundo e continentes')).toBe(true);
    expect(fullIndex.has('transportes, energia e infraestrutura')).toBe(true);
    expect(fullIndex.has('gastronomia e culinaria')).toBe(true);
    expect(fullIndex.has('agronegocio, meio ambiente e clima')).toBe(true);

    expect(fullIndex.has('importacao, exportacao e backups')).toBe(true);
    expect(fullIndex.has('traducao e localizacao (i18n)')).toBe(true);
    expect(fullIndex.has('acessibilidade e inclusao')).toBe(true);
    expect(fullIndex.has('seo, indexacao e busca')).toBe(true);
    expect(fullIndex.has('bots, apis e automacoes')).toBe(true);
    expect(fullIndex.has('transparencia, etica e integridade')).toBe(true);
    expect(fullIndex.has('exploracao espacial e cosmologia')).toBe(true);
    expect(fullIndex.has('militar, defesa e estrategia')).toBe(true);
    expect(fullIndex.has('folclore, mitologias e tradicoes populares')).toBe(true);
    expect(fullIndex.has('referencia, metodos e ciencia aberta')).toBe(true);

    expect(fullIndex.has('patrulha e revisao de edicoes')).toBe(true);
    expect(fullIndex.has('predefinicoes, modulos lua e interface')).toBe(true);
    expect(fullIndex.has('namespaces, redirecionamentos e desambiguacao')).toBe(true);
    expect(fullIndex.has('incidentes, disponibilidade e infraestrutura')).toBe(true);
    expect(fullIndex.has('onboarding, mentoria e comunidade')).toBe(true);
    expect(fullIndex.has('classificacao etaria e conteudo sensivel')).toBe(true);
    expect(fullIndex.has('geologia, mineracao e recursos naturais')).toBe(true);
    expect(fullIndex.has('engenharia de software e desenvolvimento')).toBe(true);
    expect(fullIndex.has('telecomunicacoes, redes e protocolos')).toBe(true);
    expect(fullIndex.has('ciencia politica, estado e administracao publica')).toBe(true);
    expect(fullIndex.has('literatura mundial e generos literarios')).toBe(true);
    expect(fullIndex.has('esportes individuais, aquaticos e da mente')).toBe(true);

    expect(fullIndex.has('paginas de usuario e espaco pessoal')).toBe(true);
    expect(fullIndex.has('fontes, citacoes e verificabilidade tecnica')).toBe(true);
    expect(fullIndex.has('interwiki, dados estruturados e ontologia')).toBe(true);
    expect(fullIndex.has('arquitetura de seguranca e controle de acesso')).toBe(true);
    expect(fullIndex.has('preservacao historica, versoes e arquivamento')).toBe(true);
    expect(fullIndex.has('cinema mundial, generos e producao audiovisual')).toBe(true);
    expect(fullIndex.has('musica popular, generos e industria musical')).toBe(true);
    expect(fullIndex.has('televisao, streaming e cultura de massa')).toBe(true);
    expect(fullIndex.has('esportes coletivos, olimpicos e regionais')).toBe(true);
    expect(fullIndex.has('ciencias cognitivas, linguagem e mente')).toBe(true);
    expect(fullIndex.has('astronomia observacional e sistema solar')).toBe(true);
    expect(fullIndex.has('antropologia cultural, etnologia e povos')).toBe(true);
    expect(fullIndex.has('design, moda, tipografia e interiores')).toBe(true);
    expect(fullIndex.has('organizacoes, instituicoes, empresas e premios')).toBe(true);

    expect(fullIndex.has('monitoramento de spam, seo abusivo e fraude')).toBe(true);
    expect(fullIndex.has('parcerias, instituicoes e glam')).toBe(true);
    expect(fullIndex.has('qualidade tecnica, performance e web vitals')).toBe(true);
    expect(fullIndex.has('politicas de uso justo, cotas e limites')).toBe(true);
    expect(fullIndex.has('mediawiki xml, extensoes e compatibilidade')).toBe(true);
    expect(fullIndex.has('direitos de resposta, retificacoes e ouvidoria')).toBe(true);
    expect(fullIndex.has('historia da ciencia, descobertas e invencoes')).toBe(true);
    expect(fullIndex.has('fisica aplicada, optica e acustica')).toBe(true);
    expect(fullIndex.has('quimica aplicada, materiais e laboratorio')).toBe(true);
    expect(fullIndex.has('geografia fisica, biomas e fenomenos naturais')).toBe(true);
    expect(fullIndex.has('musica brasileira, regional e folclorica')).toBe(true);
    expect(fullIndex.has('cidades, patrimonio arquitetonico e pontos turisticos')).toBe(true);

    expect(fullIndex.has('monitoramento de guerras de edicao e conflitos')).toBe(true);
    expect(fullIndex.has('gestao de tags, rotulos e metadados de pagina')).toBe(true);
    expect(fullIndex.has('verificacao de identidade, selos e perfis oficiais')).toBe(true);
    expect(fullIndex.has('conformidade regulatoria, auditorias e contratos')).toBe(true);
    expect(fullIndex.has('gestao de conteudo multimidia e audio/video')).toBe(true);
    expect(fullIndex.has('planejamento, roadmap e governanca de produto')).toBe(true);
    expect(fullIndex.has('biologia molecular, celular e evolucao')).toBe(true);
    expect(fullIndex.has('ecologia, biodiversidade e conservacao marinha')).toBe(true);
    expect(fullIndex.has('neurociencias, comportamento animal e etologia')).toBe(true);
    expect(fullIndex.has('direito internacional, penal, civil e constitucional')).toBe(true);
    expect(fullIndex.has('energia, combustiveis e transicao energetica')).toBe(true);
    expect(fullIndex.has('jornalismo, liberdade de imprensa e checagem')).toBe(true);

    expect(fullIndex.has('orcamento, custos de nuvem e sustentabilidade')).toBe(true);
    expect(fullIndex.has('gestao de crises, continuidade e desastres')).toBe(true);
    expect(fullIndex.has('homologacao, qualidade de codigo e deploy')).toBe(true);
    expect(fullIndex.has('educacao do editor, tutoriais e manuais')).toBe(true);
    expect(fullIndex.has('privacidade tecnica e criptografia')).toBe(true);
    expect(fullIndex.has('moderacao de perfis, avatares e biografias')).toBe(true);
    expect(fullIndex.has('automacao de qualidade editorial e linters')).toBe(true);
    expect(fullIndex.has('governanca interinstitucional e conselhos')).toBe(true);
    expect(fullIndex.has('automobilismo, motociclismo e cultura automotiva')).toBe(true);
    expect(fullIndex.has('aeronautica, navios e engenharia aeroespacial')).toBe(true);
    expect(fullIndex.has('economia brasileira, historia economica e mercado')).toBe(true);
    expect(fullIndex.has('ciencia de materiais, semicondutores e quantica')).toBe(true);
    expect(fullIndex.has('ciencia da informacao, web semantica e dados abertos')).toBe(true);

    expect(fullIndex.has('observabilidade, metricas e alertas sre')).toBe(true);
    expect(fullIndex.has('gestao de sessoes, autenticacao e dispositivos')).toBe(true);
    expect(fullIndex.has('expansao, metadados e governanca de categorias')).toBe(true);
    expect(fullIndex.has('moderacao de foruns, discussoes e comentarios')).toBe(true);
    expect(fullIndex.has('reputacao, pontuacao e gamificacao editorial')).toBe(true);
    expect(fullIndex.has('internacionalizacao de conteudo e dados regionais')).toBe(true);
    expect(fullIndex.has('turismo, hotelaria e patrimonio mundial')).toBe(true);
    expect(fullIndex.has('economia digital, fintechs e criptoeconomia')).toBe(true);
    expect(fullIndex.has('ciencias forenses, investigacao e criminalistica')).toBe(true);
    expect(fullIndex.has('linguas do mundo, familias linguisticas e escritas')).toBe(true);
    expect(fullIndex.has('filosofia contemporanea, ciencia e sociedade')).toBe(true);

    expect(fullIndex.has('monitoramento de integridade, hash e anti-tamper')).toBe(true);
    expect(fullIndex.has('gestao de portais, pagina principal e destaques')).toBe(true);
    expect(fullIndex.has('resolucao de disputas tecnicas e dominios')).toBe(true);
    expect(fullIndex.has('arquivo de politicas revogadas e legado')).toBe(true);
    expect(fullIndex.has('bioquimica, enzimologia e farmacologia aplicada')).toBe(true);
    expect(fullIndex.has('gastronomia brasileira regional e patrimonio alimentar')).toBe(true);
    expect(fullIndex.has('sistemas de transporte publico e mobilidade urbana')).toBe(true);
    expect(fullIndex.has('climatologia, fenomenos atmosfericos e previsao')).toBe(true);
    expect(fullIndex.has('ciencias economicas aplicadas e desenvolvimento')).toBe(true);
    expect(fullIndex.has('gestao de conhecimento interno e runbooks')).toBe(true);
    expect(fullIndex.has('governanca de inteligencia artificial e fontes automatizadas')).toBe(true);
    expect(fullIndex.has('testes de usabilidade, pesquisa e experiencia do leitor')).toBe(true);
    expect(fullIndex.has('veterinaria aplicada, animais domesticos e bem-estar animal')).toBe(true);
    expect(fullIndex.has('geografia do brasil: regioes, estados e municipios')).toBe(true);
    expect(fullIndex.has('direito digital, inteligencia artificial e protecao de dados')).toBe(true);
    expect(fullIndex.has('ciencias sociais aplicadas, servico social e politicas urbanas')).toBe(true);
    expect(fullIndex.has('gestao de notificacoes, push fcm e mensagens do sistema')).toBe(true);
    expect(fullIndex.has('auditoria de banco de dados, indices e migracoes')).toBe(true);
    expect(fullIndex.has('coordenacao de campanhas, editatonas e eventos comunitarios')).toBe(true);
    expect(fullIndex.has('endocrinologia, metabolismo, nutricao clinica e saude digestiva')).toBe(true);
    expect(fullIndex.has('robotica avancada, drones, veiculos autonomos e mecatronica')).toBe(true);
    expect(fullIndex.has('povos indigenas, culturas originarias e patrimonio imaterial')).toBe(true);
    expect(fullIndex.has('arquivologia, biblioteconomia, museologia e preservacao cultural')).toBe(true);
    expect(fullIndex.has('governanca de chamadas de video, audio e relay em tempo real')).toBe(true);
    expect(fullIndex.has('gestao de cache, cdn, borda e invalidamento')).toBe(true);
    expect(fullIndex.has('manutencao de redirecionamentos, renomeacoes e fusoes')).toBe(true);
    expect(fullIndex.has('cardiologia, pneumologia, ortopedia e reumatologia')).toBe(true);
    expect(fullIndex.has('geografia mundial: paises, capitais e regioes estrategicas')).toBe(true);
    expect(fullIndex.has('educacao especial, inclusao escolar e alfabetizacao')).toBe(true);
    expect(fullIndex.has('cultura popular brasileira, festas, dancas e tradicoes regionais')).toBe(true);
    expect(fullIndex.has('gestao de audio, toques e sinalizacao de notificacoes')).toBe(true);
    expect(fullIndex.has('auditoria de regras de seguranca do firestore e armazenamento')).toBe(true);
    expect(fullIndex.has('operacao de certificados tls, dominios e cabecalhos http')).toBe(true);
    expect(fullIndex.has('curadoria de paginas orfas, esbocos e artigos sem fontes')).toBe(true);
    expect(fullIndex.has('gestao de desempenho no cliente, bundles e carregamento')).toBe(true);
    expect(fullIndex.has('coordenacao de releases, notas de versao e rollbacks')).toBe(true);
    expect(fullIndex.has('fisioterapia, reabilitacao motora e terapia ocupacional')).toBe(true);
    expect(fullIndex.has('psiquiatria clinica, saude mental publica e psicoterapias')).toBe(true);
    expect(fullIndex.has('engenharia mecanica, termodinamica e sistemas fluidodinamicos')).toBe(true);
    expect(fullIndex.has('energia solar, eolica, hidrogenio e armazenamento eletrico')).toBe(true);
    expect(fullIndex.has('estatistica avancada, probabilidade e inferencia causal')).toBe(true);
    expect(fullIndex.has('cinematografia, roteiro, direcao e montagem audiovisual')).toBe(true);
    expect(fullIndex.has('teatro classico, dramaturgia, opera e artes circenses')).toBe(true);
    expect(fullIndex.has('geologia estrutural, vulcanologia, sismologia e paleontologia')).toBe(true);
    expect(fullIndex.has('contabilidade, financas corporativas e mercado de capitais')).toBe(true);
    expect(fullIndex.has('cultura dos povos africanos, diaspora e patrimonio afro-brasileiro')).toBe(true);
    expect(fullIndex.has('gestao de acessos temporarios, convites e codigos de recuperacao')).toBe(true);
    expect(fullIndex.has('governanca de tabelas, graficos, formulas e blocos especiais')).toBe(true);
    expect(fullIndex.has('gestao de temas visuais, tipografia e modo escuro')).toBe(true);
    expect(fullIndex.has('monitoramento de erros em tempo de execucao e diagnosticos')).toBe(true);
    expect(fullIndex.has('operacao de fila de revisoes pendentes e mudancas vigias')).toBe(true);
    expect(fullIndex.has('gestao de dicionarios, corretores ortograficos e estilo')).toBe(true);
    expect(fullIndex.has('nefrologia, hematologia, imunologia clinica e alergologia')).toBe(true);
    expect(fullIndex.has('engenharia naval, portos, hidrovias e arquitetura oceanica')).toBe(true);
    expect(fullIndex.has('ciencia de dados, aprendizado de maquina e visao computacional')).toBe(true);
    expect(fullIndex.has('historia contemporanea, seculo xx, guerras mundiais e guerra fria')).toBe(true);
    expect(fullIndex.has('musica classica, orquestracao, compositores e instrumentos')).toBe(true);
    expect(fullIndex.has('literatura brasileira, movimentos literarios e autores classicos')).toBe(true);
    expect(fullIndex.has('esportes de inverno, esportes radicais e atividades ao ar livre')).toBe(true);
    expect(fullIndex.has('engenharia agronomica, zootecnia, silvicultura e irrigacao')).toBe(true);
    expect(fullIndex.has('filosofia oriental, etica antiga, estetica e epistemologia')).toBe(true);
    expect(fullIndex.has('arquitetura moderna, sustentavel, paisagismo e design de interiores')).toBe(true);
    expect(fullIndex.has('gestao de atalhos de teclado, produtividade e fluxos do editor')).toBe(true);
    expect(fullIndex.has('auditoria de exportacoes pdf, impressao e portabilidade')).toBe(true);
    expect(fullIndex.has('governanca de predefinicoes de citacao e referenciamento')).toBe(true);
    expect(fullIndex.has('operacao de salas de guerra, incidentes de vandalismo e resposta')).toBe(true);
    expect(fullIndex.has('gestao de espaco em armazenamento, midia orfa e limpeza')).toBe(true);
    expect(fullIndex.has('curadoria de calendarios historicos, efemerides e datas')).toBe(true);
    expect(fullIndex.has('gastroenterologia, hepatologia, urologia e ginecologia clinica')).toBe(true);
    expect(fullIndex.has('engenharia de producao, pesquisa operacional e qualidade industrial')).toBe(true);
    expect(fullIndex.has('banco de dados, sistemas distribuidos e computacao em nuvem')).toBe(true);
    expect(fullIndex.has('sociologia urbana, movimentos sociais, cultura e desigualdade')).toBe(true);
    expect(fullIndex.has('radio, podcasting, jornalismo digital e comunicacao sonora')).toBe(true);
    expect(fullIndex.has('escultura, gravura, ceramica artistica e artes texteis')).toBe(true);
    expect(fullIndex.has('artes marciais tradicionais, esportes de luta e defesa pessoal')).toBe(true);
    expect(fullIndex.has('botanica sistematica, micologia, zoologia de invertebrados e entomologia')).toBe(true);
    expect(fullIndex.has('economia internacional, politicas comerciais e moedas globais')).toBe(true);
    expect(fullIndex.has('patrimonio imaterial, linguas lusofonas e cultura da cplp')).toBe(true);

    expect(ADMINISTRATIVE_CATEGORY_TREE.length).toBe(96);
    expect(GENERAL_CATEGORY_TREE.length).toBe(160);
    expect(isAdministrativeCategory('Discussão e Desbloqueio')).toBe(true);
    expect(isAdministrativeCategory('Auditoria e Logs do Sistema')).toBe(true);
    expect(isAdministrativeCategory('Direitos Autorais e Licenciamento')).toBe(true);
    expect(isAdministrativeCategory('Bots, APIs e Automações')).toBe(true);
    expect(isAdministrativeCategory('Patrulha e Revisão de Edições')).toBe(true);
    expect(isAdministrativeCategory('Incidentes, Disponibilidade e Infraestrutura')).toBe(true);
    expect(isAdministrativeCategory('Arquitetura de Segurança e Controle de Acesso')).toBe(true);
    expect(isAdministrativeCategory('Parcerias, Instituições e GLAM')).toBe(true);
    expect(isAdministrativeCategory('Conformidade Regulatória, Auditorias e Contratos')).toBe(true);
    expect(isAdministrativeCategory('Governança Interinstitucional e Conselhos')).toBe(true);
    expect(isAdministrativeCategory('Observabilidade, Métricas e Alertas SRE')).toBe(true);
    expect(isAdministrativeCategory('Monitoramento de Integridade, Hash e Anti-Tamper')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Conhecimento Interno e Runbooks')).toBe(true);
    expect(isAdministrativeCategory('Monitoramento de Links, URLs e Webhooks Externos')).toBe(true);
    expect(isAdministrativeCategory('Curadoria de Listas, Anexos e Índices Temáticos')).toBe(true);
    expect(isAdministrativeCategory('Auditoria de Permissões de Extensões e Módulos')).toBe(true);
    expect(isAdministrativeCategory('Governança de Inteligência Artificial e Fontes Automatizadas')).toBe(true);
    expect(isAdministrativeCategory('Testes de Usabilidade, Pesquisa e Experiência do Leitor')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Notificações, Push FCM e Mensagens do Sistema')).toBe(true);
    expect(isAdministrativeCategory('Curadoria de Termos, Glossários e Nomenclatura Oficial')).toBe(true);
    expect(isAdministrativeCategory('Governança de Dados Públicos, Estatísticas e Métricas Editoriais')).toBe(true);
    expect(isAdministrativeCategory('Auditoria de Banco de Dados, Índices e Migrações')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Filas de Moderação, SLA e Priorização')).toBe(true);
    expect(isAdministrativeCategory('Coordenação de Campanhas, Editatonas e Eventos Comunitários')).toBe(true);
    expect(isAdministrativeCategory('Governança de Chamadas de Vídeo, Áudio e Relay em Tempo Real')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Cache, CDN, Borda e Invalidamento')).toBe(true);
    expect(isAdministrativeCategory('Operação de Busca Full-Text, Sinônimos e Relevância')).toBe(true);
    expect(isAdministrativeCategory('Curadoria de Mapas, Coordenadas e Dados Geoespaciais')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Formulários, Denúncias e Fluxos de Triagem')).toBe(true);
    expect(isAdministrativeCategory('Manutenção de Redirecionamentos, Renomeações e Fusões')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Áudio, Toques e Sinalização de Notificações')).toBe(true);
    expect(isAdministrativeCategory('Auditoria de Regras de Segurança do Firestore e Armazenamento')).toBe(true);
    expect(isAdministrativeCategory('Operação de Certificados TLS, Domínios e Cabeçalhos HTTP')).toBe(true);
    expect(isAdministrativeCategory('Curadoria de Páginas Órfãs, Esboços e Artigos Sem Fontes')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Desempenho no Cliente, Bundles e Carregamento')).toBe(true);
    expect(isAdministrativeCategory('Coordenação de Releases, Notas de Versão e Rollbacks')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Acessos Temporários, Convites e Códigos de Recuperação')).toBe(true);
    expect(isAdministrativeCategory('Governança de Tabelas, Gráficos, Fórmulas e Blocos Especiais')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Temas Visuais, Tipografia e Modo Escuro')).toBe(true);
    expect(isAdministrativeCategory('Monitoramento de Erros em Tempo de Execução e Diagnósticos')).toBe(true);
    expect(isAdministrativeCategory('Operação de Fila de Revisões Pendentes e Mudanças Vigias')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Dicionários, Corretores Ortográficos e Estilo')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Atalhos de Teclado, Produtividade e Fluxos do Editor')).toBe(true);
    expect(isAdministrativeCategory('Auditoria de Exportações PDF, Impressão e Portabilidade')).toBe(true);
    expect(isAdministrativeCategory('Governança de Predefinições de Citação e Referenciamento')).toBe(true);
    expect(isAdministrativeCategory('Operação de Salas de Guerra, Incidentes de Vandalismo e Resposta')).toBe(true);
    expect(isAdministrativeCategory('Gestão de Espaço em Armazenamento, Mídia Órfã e Limpeza')).toBe(true);
    expect(isAdministrativeCategory('Curadoria de Calendários Históricos, Efemérides e Datas')).toBe(true);
    expect(isKnownGeneralCategory('Saúde e Medicina')).toBe(true);
    expect(isKnownGeneralCategory('Mundo e Continentes')).toBe(true);
    expect(isKnownGeneralCategory('Exploração Espacial e Cosmologia')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia de Software e Desenvolvimento')).toBe(true);
    expect(isKnownGeneralCategory('Cinema Mundial, Gêneros e Produção Audiovisual')).toBe(true);
    expect(isKnownGeneralCategory('História da Ciência, Descobertas e Invenções')).toBe(true);
    expect(isKnownGeneralCategory('Biologia Molecular, Celular e Evolução')).toBe(true);
    expect(isKnownGeneralCategory('Ciência de Materiais, Semicondutores e Quântica')).toBe(true);
    expect(isKnownGeneralCategory('Economia Digital, Fintechs e Criptoeconomia')).toBe(true);
    expect(isKnownGeneralCategory('Climatologia, Fenômenos Atmosféricos e Previsão')).toBe(true);
    expect(isKnownGeneralCategory('Veterinária Aplicada, Animais Domésticos e Bem-Estar Animal')).toBe(true);
    expect(isKnownGeneralCategory('Oceanografia Biológica, Pesca Sustentável e Ambientes Costeiros')).toBe(true);
    expect(isKnownGeneralCategory('Pediatria, Adolescência e Saúde Familiar')).toBe(true);
    expect(isKnownGeneralCategory('Gêneros Musicais do Mundo e Patrimônio Sonoro')).toBe(true);
    expect(isKnownGeneralCategory('Geografia do Brasil: Regiões, Estados e Municípios')).toBe(true);
    expect(isKnownGeneralCategory('Esportes Olímpicos de Combate, Tiro e Precisão')).toBe(true);
    expect(isKnownGeneralCategory('Logística Urbana, Entrega Última Milha e Serviços Postais')).toBe(true);
    expect(isKnownGeneralCategory('História das Tecnologias Cotidianas e Comunicações')).toBe(true);
    expect(isKnownGeneralCategory('Direito Digital, Inteligência Artificial e Proteção de Dados')).toBe(true);
    expect(isKnownGeneralCategory('Ciências Sociais Aplicadas, Serviço Social e Políticas Urbanas')).toBe(true);
    expect(isKnownGeneralCategory('Endocrinologia, Metabolismo, Nutrição Clínica e Saúde Digestiva')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia Civil, Estruturas, Geotecnia e Recursos Hídricos')).toBe(true);
    expect(isKnownGeneralCategory('Robótica Avançada, Drones, Veículos Autônomos e Mecatrônica')).toBe(true);
    expect(isKnownGeneralCategory('Economia Criativa, Marketing, Publicidade e Comunicação Corporativa')).toBe(true);
    expect(isKnownGeneralCategory('História Antiga, Civilizações Clássicas e Antiguidade Oriental')).toBe(true);
    expect(isKnownGeneralCategory('Povos Indígenas, Culturas Originárias e Patrimônio Imaterial')).toBe(true);
    expect(isKnownGeneralCategory('Fotografia, Cinema Documental e Artes Visuais Contemporâneas')).toBe(true);
    expect(isKnownGeneralCategory('Agricultura Urbana, Agroecologia, Permacultura e Jardins')).toBe(true);
    expect(isKnownGeneralCategory('Geopolítica Contemporânea, Diplomacia e Relações Internacionais')).toBe(true);
    expect(isKnownGeneralCategory('Arquivologia, Biblioteconomia, Museologia e Preservação Cultural')).toBe(true);
    expect(isKnownGeneralCategory('Cardiologia, Pneumologia, Ortopedia e Reumatologia')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia Elétrica, Eletrônica de Potência e Sistemas Embarcados')).toBe(true);
    expect(isKnownGeneralCategory('Geografia Mundial: Países, Capitais e Regiões Estratégicas')).toBe(true);
    expect(isKnownGeneralCategory('História Medieval, Renascimento e Idade Moderna')).toBe(true);
    expect(isKnownGeneralCategory('Economia do Agronegócio, Alimentos e Cadeias Rurais')).toBe(true);
    expect(isKnownGeneralCategory('Gêneros Literários, Quadrinhos, Mangás e Narrativas Gráficas')).toBe(true);
    expect(isKnownGeneralCategory('Jogos de Tabuleiro, RPG de Mesa, Cartas e Xadrez')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia Química, Processos Industriais e Biotecnologia Industrial')).toBe(true);
    expect(isKnownGeneralCategory('Educação Especial, Inclusão Escolar e Alfabetização')).toBe(true);
    expect(isKnownGeneralCategory('Cultura Popular Brasileira, Festas, Danças e Tradições Regionais')).toBe(true);
    expect(isKnownGeneralCategory('Fisioterapia, Reabilitação Motora e Terapia Ocupacional')).toBe(true);
    expect(isKnownGeneralCategory('Psiquiatria Clínica, Saúde Mental Pública e Psicoterapias')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia Mecânica, Termodinâmica e Sistemas Fluidodinâmicos')).toBe(true);
    expect(isKnownGeneralCategory('Energia Solar, Eólica, Hidrogênio e Armazenamento Elétrico')).toBe(true);
    expect(isKnownGeneralCategory('Estatística Avançada, Probabilidade e Inferência Causal')).toBe(true);
    expect(isKnownGeneralCategory('Cinematografia, Roteiro, Direção e Montagem Audiovisual')).toBe(true);
    expect(isKnownGeneralCategory('Teatro Clássico, Dramaturgia, Ópera e Artes Circenses')).toBe(true);
    expect(isKnownGeneralCategory('Geologia Estrutural, Vulcanologia, Sismologia e Paleontologia')).toBe(true);
    expect(isKnownGeneralCategory('Contabilidade, Finanças Corporativas e Mercado de Capitais')).toBe(true);
    expect(isKnownGeneralCategory('Cultura dos Povos Africanos, Diáspora e Patrimônio Afro-Brasileiro')).toBe(true);
    expect(isKnownGeneralCategory('Nefrologia, Hematologia, Imunologia Clínica e Alergologia')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia Naval, Portos, Hidrovias e Arquitetura Oceânica')).toBe(true);
    expect(isKnownGeneralCategory('Ciência de Dados, Aprendizado de Máquina e Visão Computacional')).toBe(true);
    expect(isKnownGeneralCategory('História Contemporânea, Século XX, Guerras Mundiais e Guerra Fria')).toBe(true);
    expect(isKnownGeneralCategory('Música Clássica, Orquestração, Compositores e Instrumentos')).toBe(true);
    expect(isKnownGeneralCategory('Literatura Brasileira, Movimentos Literários e Autores Clássicos')).toBe(true);
    expect(isKnownGeneralCategory('Esportes de Inverno, Esportes Radicais e Atividades ao Ar Livre')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia Agronômica, Zootecnia, Silvicultura e Irrigação')).toBe(true);
    expect(isKnownGeneralCategory('Filosofia Oriental, Ética Antiga, Estética e Epistemologia')).toBe(true);
    expect(isKnownGeneralCategory('Arquitetura Moderna, Sustentável, Paisagismo e Design de Interiores')).toBe(true);
    expect(isKnownGeneralCategory('Gastroenterologia, Hepatologia, Urologia e Ginecologia Clínica')).toBe(true);
    expect(isKnownGeneralCategory('Engenharia de Produção, Pesquisa Operacional e Qualidade Industrial')).toBe(true);
    expect(isKnownGeneralCategory('Banco de Dados, Sistemas Distribuídos e Computação em Nuvem')).toBe(true);
    expect(isKnownGeneralCategory('Sociologia Urbana, Movimentos Sociais, Cultura e Desigualdade')).toBe(true);
    expect(isKnownGeneralCategory('Rádio, Podcasting, Jornalismo Digital e Comunicação Sonora')).toBe(true);
    expect(isKnownGeneralCategory('Escultura, Gravura, Cerâmica Artística e Artes Têxteis')).toBe(true);
    expect(isKnownGeneralCategory('Artes Marciais Tradicionais, Esportes de Luta e Defesa Pessoal')).toBe(true);
    expect(isKnownGeneralCategory('Botânica Sistemática, Micologia, Zoologia de Invertebrados e Entomologia')).toBe(true);
    expect(isKnownGeneralCategory('Economia Internacional, Políticas Comerciais e Moedas Globais')).toBe(true);
    expect(isKnownGeneralCategory('Patrimônio Imaterial, Línguas Lusófonas e Cultura da CPLP')).toBe(true);
    expect(isAdministrativeCategory('Botânica')).toBe(false);

    const meta = getAdminCategoryMeta('Pedidos de desbloqueio');
    expect(meta?.parentName).toBe('Discussão e Desbloqueio');
    expect(meta?.adminHash).toBe('#/admin');

    const details = getCategoryPageDetails('Discussão e Desbloqueio', articles);
    expect(details.parentCategories).toContain(ADMIN_CATEGORY_SCOPE_ROOT);
    expect(details.subcategories.some(s => s.name === 'Pedidos de desbloqueio')).toBe(true);
    expect(details.subcategories.some(s => s.name === 'Reabilitação de contas')).toBe(true);
  });

  it('GEW.19.C.1322.7EA — builds complete directory of categories and subcategories across all pages', () => {
    const articles = [
      makeArticle({
        slug: 'Wikipedia',
        title: 'Wikipédia',
        wikitext: '[[Categoria:Software > Software de Wiki]]',
      }),
      makeArticle({
        slug: 'Pedido_1',
        title: 'Pedido de Desbloqueio #1',
        wikitext: '[[Categoria:Discussão e Desbloqueio > Pedidos de desbloqueio]]',
      }),
    ];

    const dir = buildFullCategoryDirectory(articles);
    expect(dir.adminParents.length).toBe(96);
    expect(dir.generalParents.length).toBeGreaterThanOrEqual(160);
    expect(dir.totalSubcategories).toBeGreaterThanOrEqual(1550);
    expect(dir.totalArticlesIndexed).toBe(2);
  });

  it('renders ArticleCategoriesSidebar with categories/subcategories instead of listing all articles at once', () => {
    const articles = [
      makeArticle({
        slug: 'Artigo_Oculto_1',
        title: 'Artigo Secreto Alfa',
        wikitext: '[[Categoria:Ciência e Tecnologia > Software]]',
      }),
      makeArticle({
        slug: 'Artigo_Oculto_2',
        title: 'Artigo Secreto Beta',
        wikitext: '[[Categoria:Artes, Cultura e Mídia > Música]]',
      }),
    ];

    const html = renderToStaticMarkup(
      <ArticleCategoriesSidebar
        allArticles={articles}
        currentSlug="Artigo_Oculto_1"
        currentCategories={['Software']}
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('article-categories-sidebar');
    expect(html).toContain('GEW.19.C.1322.7EA');
    expect(html).toContain('Ciência e Tecnologia');
    expect(html).toContain('Artes, Cultura e Mídia');
    expect(html).toContain('Discussão e Desbloqueio');
    expect(html).toContain('Auditoria e Logs do Sistema');
    // Articles must NOT be dumped all at once in the sidebar before expanding a category
    expect(html).not.toContain('Artigo Secreto Alfa');
    expect(html).not.toContain('Artigo Secreto Beta');
  });

  it('renders full directory, scope tabs, and Update ID badges in ArticleCategories', () => {
    const articles = [
      makeArticle({
        slug: 'Artigo_A',
        title: 'Artigo A',
        wikitext: '[[Categoria:Software > Software Livre]]',
      }),
      makeArticle({
        slug: 'Apelacao_1',
        title: 'Apelação de Conta Teste',
        wikitext: '[[Categoria:Discussão e Desbloqueio > Pedidos de desbloqueio]]',
      }),
    ];

    const html = renderToStaticMarkup(
      <ArticleCategories
        categories={['Software Livre']}
        allArticles={articles}
        currentSlug="Artigo_A"
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('article-all-categories-directory');
    expect(html).toContain('GEW.19.C.1322.7EA');
    expect(html).toContain('GEW.19.C.1323.7EA');
    expect(html).toContain('Software Livre');
    expect(html).toContain('Discussão e Desbloqueio');
    expect(html).toContain('Pedidos de desbloqueio');
    expect(html).toContain('Verificação de Contas');
    expect(html).toContain('Suporte e Atendimento Administrativo');
    expect(html).toContain('Direitos Autorais e Licenciamento');
    expect(html).toContain('Acessibilidade e Inclusão');
    expect(html).toContain('Patrulha e Revisão de Edições');
    expect(html).toContain('Preservação Histórica, Versões e Arquivamento');
    expect(html).toContain('Direitos de Resposta, Retificações e Ouvidoria');
    expect(html).toContain('Planejamento, Roadmap e Governança de Produto');
    expect(html).toContain('Governança Interinstitucional e Conselhos');
    expect(html).toContain('Observabilidade, Métricas e Alertas SRE');
    expect(html).toContain('Arquivo de Políticas Revogadas e Legado');
    expect(html).toContain('Gestão de Conhecimento Interno e Runbooks');
    expect(html).toContain('Testes de Usabilidade, Pesquisa e Experiência do Leitor');
    expect(html).toContain('Gestão de Notificações, Push FCM e Mensagens do Sistema');
    expect(html).toContain('Coordenação de Campanhas, Editatonas e Eventos Comunitários');
    expect(html).toContain('Governança de Chamadas de Vídeo, Áudio e Relay em Tempo Real');
    expect(html).toContain('Manutenção de Redirecionamentos, Renomeações e Fusões');
    expect(html).toContain('Gestão de Áudio, Toques e Sinalização de Notificações');
    expect(html).toContain('Coordenação de Releases, Notas de Versão e Rollbacks');
    expect(html).toContain('Gestão de Acessos Temporários, Convites e Códigos de Recuperação');
    expect(html).toContain('Gestão de Dicionários, Corretores Ortográficos e Estilo');
    expect(html).toContain('Gestão de Atalhos de Teclado, Produtividade e Fluxos do Editor');
    expect(html).toContain('Curadoria de Calendários Históricos, Efemérides e Datas');
    expect(html).toContain('Administrativas (96)');
  });

  it('renders CategoryExplorer, CategoryTreeView, and UpdatesReportModal with admin taxonomy and GEW IDs', () => {
    const articles = [
      makeArticle({
        slug: 'Artigo_X',
        title: 'Artigo X',
        wikitext: '[[Categoria:Ciência > Física]]',
      }),
    ];

    const explorerHtml = renderToStaticMarkup(
      <CategoryExplorer articles={articles} onNavigateArticle={() => {}} />
    );
    expect(explorerHtml).toContain('GEW.19.C.1323.7EA');
    expect(explorerHtml).toContain('GEW.19.C.1324.7EA');
    expect(explorerHtml).toContain('Verificação de Contas');
    expect(explorerHtml).toContain('Saúde e Medicina');
    expect(explorerHtml).toContain('Administrativas');

    const treeHtml = renderToStaticMarkup(
      <CategoryTreeView articles={articles} onNavigateArticle={() => {}} />
    );
    expect(treeHtml).toContain('GEW.19.C.1323.7EA');
    expect(treeHtml).toContain('GEW.19.C.1324.7EA');
    expect(treeHtml).toContain('Administração da Wiki');
    expect(treeHtml).toContain('Discussão e Desbloqueio');
    expect(treeHtml).toContain('Entretenimento, Jogos e Esportes');

    const modalHtml = renderToStaticMarkup(<UpdatesReportModal isOpen onClose={() => {}} />);
    expect(modalHtml).toContain('updates-report-modal');
    expect(modalHtml).toContain('GEW.19.C.132458.7EA');
    expect(modalHtml).toContain('GEW.19.C.1324.7EA');
    expect(modalHtml).toContain('GEW.19.C.1323.7EA');
    expect(modalHtml).toContain('GEW.19.C.1322.7EA');
  });
});
