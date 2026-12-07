import React, { useState, useEffect, useMemo } from 'react';
import {
  Globe,
  Database,
  Settings,
  Link2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileText,
  ExternalLink,
  RefreshCw,
  Download,
  ShieldBan,
  Eye,
  Upload,
  Check,
} from 'lucide-react';
import { Article, UserSession } from '../types';
import { api } from '../api';
import { auth, hasBureaucratPrivileges } from '../firebase';
import { useExtensions } from '../context/ExtensionsContext';
import {
  ArticleDraftPayload,
  convertArticleMetadataConfigToArticle,
  convertExtensionConfigToArticle,
  convertSiteConfigurationsToMasterArticle,
  filterNonWikipediaSources,
  formatExternalArticleAsWikitext,
  isExcludedWikipediaHost,
} from '../utils/wikiArticleImporter';

export interface WikiArticleImporterProps {
  currentUser?: UserSession | null;
  onNavigateArticle?: (slug: string) => void;
  onArticlesUpdated?: () => void;
  initialSubTab?: 'internet' | 'url_text' | 'current_configs';
}

const TRENDING_TOPICS = [
  'Geral',
  'Tecnologia & Inteligência Artificial',
  'Ciência & Astronomia',
  'Brasil & Atualidades',
  'História & Sociedade',
  'Saúde & Medicina',
  'Economia & Inovação',
];

export const WikiArticleImporter: React.FC<WikiArticleImporterProps> = ({
  currentUser,
  onNavigateArticle,
  onArticlesUpdated,
  initialSubTab = 'internet',
}) => {
  const {
    extensions,
    siteTitleConfig,
    activeTheme,
    themeAppearanceConfig,
    chatbotBlockerConfig,
    geoIpBlockerConfig,
    maintenanceConfig,
  } = useExtensions();

  const canImportArticles = hasBureaucratPrivileges(currentUser, auth.currentUser?.email);
  const [subTab, setSubTab] = useState<'internet' | 'url_text' | 'current_configs'>(initialSubTab);

  // Shared draft/import status
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [importedSlugsHistory, setImportedSlugsHistory] = useState<string[]>([]);

  // Mode 1: Internet most-read articles (excluding Wikipedia)
  const [trendingTopic, setTrendingTopic] = useState<string>('Geral');
  const [trendingQuery, setTrendingQuery] = useState<string>('');
  const [trendingLang, setTrendingLang] = useState<'pt' | 'en' | 'es'>('pt');
  const [discoveringTrending, setDiscoveringTrending] = useState<boolean>(false);
  const [trendingDrafts, setTrendingDrafts] = useState<ArticleDraftPayload[]>([]);
  const [selectedTrendingSlugs, setSelectedTrendingSlugs] = useState<Record<string, boolean>>({});
  const [expandedDraftSlug, setExpandedDraftSlug] = useState<string | null>(null);
  const [importingTrending, setImportingTrending] = useState<boolean>(false);

  // Mode 2: External URL & Raw Text -> Wiki converter (excluding Wikipedia)
  const [externalUrl, setExternalUrl] = useState<string>('');
  const [externalTitle, setExternalTitle] = useState<string>('');
  const [externalTopic, setExternalTopic] = useState<string>('');
  const [fetchingUrl, setFetchingUrl] = useState<boolean>(false);

  const [manualTitle, setManualTitle] = useState<string>('');
  const [manualSummary, setManualSummary] = useState<string>('');
  const [manualBody, setManualBody] = useState<string>('');
  const [manualSourceUrl, setManualSourceUrl] = useState<string>('');
  const [manualSourceTitle, setManualSourceTitle] = useState<string>('');

  const [previewDraft, setPreviewDraft] = useState<ArticleDraftPayload | null>(null);
  const [savingSingleDraft, setSavingSingleDraft] = useState<boolean>(false);

  // Mode 3: Current articles & configurations -> Wiki articles in DB
  const [catalogArticles, setCatalogArticles] = useState<Article[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(false);
  const [includeArticleConfigs, setIncludeArticleConfigs] = useState<boolean>(true);
  const [includePerExtensionArticles, setIncludePerExtensionArticles] = useState<boolean>(false);
  const [importingAllCatalog, setImportingAllCatalog] = useState<boolean>(false);
  const [convertingConfigPreview, setConvertingConfigPreview] =
    useState<ArticleDraftPayload | null>(null);

  const urlIsWikipedia = useMemo(() => isExcludedWikipediaHost(externalUrl), [externalUrl]);
  const manualSourceIsWikipedia = useMemo(
    () => isExcludedWikipediaHost(manualSourceUrl),
    [manualSourceUrl]
  );

  const loadCombinedCatalog = async () => {
    setLoadingCatalog(true);
    try {
      const [dbArts, serverArts] = await Promise.all([
        api.getArticles().catch(() => []),
        api.getServerSeedAndMemoryArticles().catch(() => []),
      ]);
      const bySlug = new Map<string, Article>();
      for (const art of [...serverArts, ...dbArts]) {
        if (art?.slug) {
          bySlug.set(art.slug.toLowerCase(), art);
        }
      }
      setCatalogArticles(Array.from(bySlug.values()));
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    loadCombinedCatalog();
  }, []);

  const persistSingleDraft = async (draft: ArticleDraftPayload): Promise<string> => {
    if (!canImportArticles) {
      throw new Error('Somente os burocratas e administradores podem importar artigos.');
    }
    const saved = await api.saveArticle({
      slug: draft.slug,
      title: draft.title,
      wikitext: draft.wikitext,
      summary: draft.summary,
      comment: draft.comment || `Importado em versão Wiki (${draft.title})`,
      authorUser: currentUser || null,
      isMinor: false,
      namespace: draft.namespace ?? 0,
    });
    return saved.article.slug;
  };

  const handleDiscoverTrending = async () => {
    if (!canImportArticles) {
      setStatusMessage({
        type: 'error',
        text: 'Somente os burocratas e administradores podem importar artigos.',
      });
      return;
    }
    setDiscoveringTrending(true);
    setStatusMessage(null);
    try {
      const res = await api.discoverTrendingInternetArticles({
        topic: trendingTopic,
        query: trendingQuery.trim() || undefined,
        language: trendingLang,
        limit: 5,
      });
      const items = res.items || [];
      setTrendingDrafts(items);
      const nextSelected: Record<string, boolean> = {};
      for (const it of items) {
        nextSelected[it.slug] = true;
      }
      setSelectedTrendingSlugs(nextSelected);
      if (items.length === 0) {
        setStatusMessage({
          type: 'info',
          text: 'Nenhum artigo não-Wikipédia retornado para este filtro. Tente outro tema ou palavra-chave.',
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: `${items.length} artigos em alta encontrados na internet com fontes verificadas (Wikipédia excluída). Revise e importe para o banco de dados.`,
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Erro ao buscar os artigos mais lidos da internet.',
      });
    } finally {
      setDiscoveringTrending(false);
    }
  };

  const handleImportSelectedTrending = async () => {
    const chosen = trendingDrafts.filter(d => selectedTrendingSlugs[d.slug]);
    if (chosen.length === 0) {
      setStatusMessage({
        type: 'info',
        text: 'Selecione ao menos um artigo da lista para importar para o banco de dados.',
      });
      return;
    }

    setImportingTrending(true);
    setStatusMessage(null);
    const savedSlugs: string[] = [];
    const errors: string[] = [];

    for (const draft of chosen) {
      try {
        const slug = await persistSingleDraft(draft);
        savedSlugs.push(slug);
      } catch (err: any) {
        errors.push(`${draft.title}: ${err?.message || 'falha ao gravar'}`);
      }
    }

    if (savedSlugs.length > 0) {
      setImportedSlugsHistory(prev => Array.from(new Set([...savedSlugs, ...prev])));
      onArticlesUpdated?.();
      await loadCombinedCatalog();
    }

    if (errors.length > 0 && savedSlugs.length === 0) {
      setStatusMessage({
        type: 'error',
        text: errors[0],
      });
    } else if (errors.length > 0) {
      setStatusMessage({
        type: 'info',
        text: `${savedSlugs.length} artigo(s) importado(s) para o banco. ${errors.length} falha(s): ${errors[0]}`,
      });
    } else {
      setStatusMessage({
        type: 'success',
        text: `Sucesso! ${savedSlugs.length} artigo(s) em versão Wiki gravado(s) no banco de dados com suas fontes.`,
      });
    }

    setImportingTrending(false);
  };

  const handleFetchExternalUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canImportArticles) {
      setStatusMessage({
        type: 'error',
        text: 'Somente os burocratas e administradores podem importar artigos.',
      });
      return;
    }
    if (!externalUrl.trim()) return;
    if (isExcludedWikipediaHost(externalUrl)) {
      setStatusMessage({
        type: 'error',
        text: 'Links da Wikipédia e projetos Wikimedia são estritamente excluídos deste importador.',
      });
      return;
    }

    setFetchingUrl(true);
    setStatusMessage(null);
    try {
      const res = await api.importArticleFromExternalUrl({
        url: externalUrl.trim(),
        customTitle: externalTitle.trim() || undefined,
        topic: externalTopic.trim() || undefined,
      });
      setPreviewDraft(res.article);
      setStatusMessage({
        type: 'success',
        text: `Artigo "${res.article.title}" convertido para versão Wiki com ${res.article.sources.length} fonte(s) verificada(s).`,
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Não foi possível importar a URL externa informada.',
      });
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleConvertManualText = () => {
    if (!manualTitle.trim() || !manualBody.trim()) {
      setStatusMessage({
        type: 'error',
        text: 'Informe um título e o texto do artigo para conversão em Wikitexto.',
      });
      return;
    }

    if (manualSourceUrl.trim() && isExcludedWikipediaHost(manualSourceUrl)) {
      setStatusMessage({
        type: 'error',
        text: 'A URL de fonte pertence à Wikipédia ou Wikimedia e não pode ser usada.',
      });
      return;
    }

    const sources = manualSourceUrl.trim()
      ? filterNonWikipediaSources([
          {
            title: manualSourceTitle.trim() || manualTitle.trim(),
            url: manualSourceUrl.trim(),
          },
        ])
      : [];

    try {
      const draft = formatExternalArticleAsWikitext({
        title: manualTitle.trim(),
        summary: manualSummary.trim() || manualBody.trim().slice(0, 220),
        rawContent: manualBody.trim(),
        sources,
        topic: externalTopic.trim() || 'Artigos Importados',
      });
      setPreviewDraft(draft);
      setStatusMessage({
        type: 'success',
        text: `Conteúdo "${draft.title}" formatado em Wikitexto pronto para inserção no banco de dados.`,
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Falha ao converter conteúdo para Wikitexto.',
      });
    }
  };

  const handleSavePreviewDraft = async () => {
    if (!previewDraft) return;
    setSavingSingleDraft(true);
    setStatusMessage(null);
    try {
      const slug = await persistSingleDraft(previewDraft);
      setImportedSlugsHistory(prev => Array.from(new Set([slug, ...prev])));
      setStatusMessage({
        type: 'success',
        text: `Artigo "${previewDraft.title}" inserido em versão Wiki no banco de dados!`,
      });
      onArticlesUpdated?.();
      await loadCombinedCatalog();
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Erro ao gravar artigo no banco de dados.',
      });
    } finally {
      setSavingSingleDraft(false);
    }
  };

  const buildMasterConfigDraft = async (): Promise<ArticleDraftPayload> => {
    const allowedDomains = await api.getAllowedDomains().catch(() => []);
    return convertSiteConfigurationsToMasterArticle({
      siteName: siteTitleConfig.fullBrandName || siteTitleConfig.siteTitle,
      siteSubtitle: siteTitleConfig.siteSubtitle,
      defaultThemeName: themeAppearanceConfig.defaultTheme.name,
      activeThemeName: activeTheme.name,
      extensions,
      allowedDomains: allowedDomains.map(d => ({
        domain: d.domain,
        status: d.status,
        description: d.description,
      })),
      geoIpBlockedCities: geoIpBlockerConfig?.blockedCities || ["Santa Bárbara d'Oeste"],
      antiSpamEnabled: true,
      antiSpamSensitivity: 'balanced',
      chatbotBlockerEnabled: chatbotBlockerConfig?.isActive ?? true,
      chatbotBlockMode: chatbotBlockerConfig?.blockMode || 'block_all_chatbots',
      maintenanceEnabled: maintenanceConfig?.isMaintenanceActive ?? false,
    });
  };

  const handlePreviewMasterConfigArticle = async () => {
    const draft = await buildMasterConfigDraft();
    setConvertingConfigPreview(draft);
    setStatusMessage({
      type: 'info',
      text: `Pré-visualização gerada: "${draft.title}" convertendo ${extensions.length} extensões e configurações do Wiki-site.`,
    });
  };

  const handleImportAllCurrentAndConfigs = async () => {
    setImportingAllCatalog(true);
    setStatusMessage(null);

    try {
      const articlesToImport: ArticleDraftPayload[] = [];

      // 1. All current articles (from server seed/memory + canonical built-ins + DB)
      for (const art of catalogArticles) {
        articlesToImport.push({
          slug: art.slug,
          title: art.title,
          namespace: art.namespace ?? 0,
          summary: art.summary || '',
          wikitext: art.wikitext || '',
          categories: art.categories || [],
          sources: [],
          comment: 'Importação completa dos artigos atuais para o banco de dados do Wiki-site',
          isProtected: art.isProtected,
        });

        if (includeArticleConfigs) {
          articlesToImport.push(convertArticleMetadataConfigToArticle(art));
        }
      }

      // 2. Site master configuration converted to Wiki article
      const masterConfigArticle = await buildMasterConfigDraft();
      articlesToImport.push(masterConfigArticle);

      // 3. Optional individual extension configuration articles
      if (includePerExtensionArticles) {
        for (const ext of extensions) {
          articlesToImport.push(convertExtensionConfigToArticle(ext));
        }
      }

      // Deduplicate by slug
      const dedupedMap = new Map<string, ArticleDraftPayload>();
      for (const item of articlesToImport) {
        dedupedMap.set(item.slug, item);
      }
      const uniqueBatch = Array.from(dedupedMap.values());

      const importedSlugs: string[] = [];
      const errors: string[] = [];

      // Save each into Cloud Firestore first (Primary DB)
      for (const draft of uniqueBatch) {
        try {
          const slug = await persistSingleDraft(draft);
          importedSlugs.push(slug);
        } catch (err: any) {
          errors.push(`${draft.slug}: ${err?.message || 'erro'}`);
        }
      }

      // Mirror batch to backend microservice (best effort)
      await api
        .batchSyncImportedArticlesToServer(
          uniqueBatch.map(d => ({
            slug: d.slug,
            title: d.title,
            wikitext: d.wikitext,
            summary: d.summary,
            comment: d.comment,
            namespace: d.namespace,
          }))
        )
        .catch(() => {});

      if (importedSlugs.length > 0) {
        setImportedSlugsHistory(prev => Array.from(new Set([...importedSlugs, ...prev])));
        onArticlesUpdated?.();
        await loadCombinedCatalog();
      }

      if (errors.length > 0 && importedSlugs.length === 0) {
        setStatusMessage({
          type: 'error',
          text: errors[0],
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: `Importação concluída! ${importedSlugs.length} artigo(s) (incluindo artigos atuais e configurações convertidas em artigos Wiki) gravado(s) no banco de dados.${errors.length > 0 ? ` (${errors.length} ignorados)` : ''}`,
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Falha na importação em lote.',
      });
    } finally {
      setImportingAllCatalog(false);
    }
  };

  if (!canImportArticles) {
    return (
      <div
        data-testid="wiki-article-importer-restricted"
        className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg p-6 shadow-xs space-y-3"
      >
        <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-base">
          <ShieldBan className="w-5 h-5 shrink-0" />
          <span>Importador Universal de Artigos Wiki — Acesso Restrito</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Somente os <strong>burocratas</strong> e <strong>administradores</strong> podem importar artigos externos, converter configurações para artigos Wiki ou gravar lotes no banco de dados deste Wiki-site.
        </p>
        <div className="p-3 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
          {currentUser
            ? `Conta atual: ${currentUser.username} (nível "${currentUser.role}"). Solicite permissão de Administrador ou Burocrata.`
            : 'Você não está autenticado como Burocrata ou Administrador.'}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="wiki-article-importer"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Importador Universal de Artigos Wiki & Conversor de Configurações</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Importe artigos mais lidos da internet com fontes verificadas (exceto Wikipédia), converta URLs/textos para formato Wiki e importe todos os artigos e configurações do site para o banco de dados.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-semibold shrink-0 self-start sm:self-auto">
          <ShieldBan className="w-3.5 h-3.5" />
          <span>Wikipédia Excluída</span>
        </div>
      </div>

      {!currentUser && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Faça login com sua conta Google no cabeçalho para consultar tendências externas e gravar os artigos convertidos no banco de dados.
          </span>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setSubTab('internet')}
          className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'internet'
              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Mais Lidos da Internet (Sem Wikipédia)</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('url_text')}
          className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'url_text'
              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <Link2 className="w-4 h-4" />
          <span>Importar URL / Texto em Wiki</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('current_configs')}
          className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'current_configs'
              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>Artigos Atuais & Configurações</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {statusMessage && (
        <div
          className={`p-3 rounded-lg text-xs flex items-start gap-2 border ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
              : statusMessage.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
                : 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{statusMessage.text}</span>
        </div>
      )}

      {/* TAB 1: MOST-READ INTERNET ARTICLES (EXCLUDING WIKIPEDIA) */}
      {subTab === 'internet' && (
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Categoria / Tema
                </label>
                <select
                  value={trendingTopic}
                  onChange={e => setTrendingTopic(e.target.value)}
                  className="w-full border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {TRENDING_TOPICS.map(topic => (
                    <option key={topic} value={topic}>
                      {topic}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Filtro opcional de assunto
                </label>
                <input
                  type="text"
                  value={trendingQuery}
                  onChange={e => setTrendingQuery(e.target.value)}
                  placeholder="Ex: computação quântica, energia solar..."
                  className="w-full border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Idioma da versão Wiki
                </label>
                <select
                  value={trendingLang}
                  onChange={e => setTrendingLang(e.target.value as 'pt' | 'en' | 'es')}
                  className="w-full border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="pt">Português</option>
                  <option value="en">Inglês</option>
                  <option value="es">Espanhol</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Fontes utilizadas: imprensa, periódicos científicos e portais técnicos verificados (sem Wikipédia/Wikimedia).
              </span>
              <button
                type="button"
                onClick={handleDiscoverTrending}
                disabled={discoveringTrending}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${discoveringTrending ? 'animate-spin' : ''}`} />
                <span>
                  {discoveringTrending
                    ? 'Consultando artigos em alta...'
                    : 'Buscar Artigos Mais Lidos da Internet'}
                </span>
              </button>
            </div>
          </div>

          {trendingDrafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Resultados convertidos para Wikitexto ({trendingDrafts.length}):
                </div>
                <button
                  type="button"
                  onClick={handleImportSelectedTrending}
                  disabled={importingTrending}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {importingTrending
                      ? 'Importando para o banco...'
                      : 'Importar Selecionados para o Banco de Dados'}
                  </span>
                </button>
              </div>

              <div className="space-y-3">
                {trendingDrafts.map(draft => {
                  const isSelected = Boolean(selectedTrendingSlugs[draft.slug]);
                  const isExpanded = expandedDraftSlug === draft.slug;
                  return (
                    <div
                      key={draft.slug}
                      className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={e =>
                              setSelectedTrendingSlugs(prev => ({
                                ...prev,
                                [draft.slug]: e.target.checked,
                              }))
                            }
                            className="mt-1 rounded border-slate-300"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                              {draft.title}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                              {draft.summary}
                            </p>
                          </div>
                        </label>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDraftSlug(isExpanded ? null : draft.slug)
                            }
                            className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isExpanded ? 'Ocultar Wikitexto' : 'Editar Wikitexto'}</span>
                          </button>
                        </div>
                      </div>

                      {draft.sources.length > 0 && (
                        <div className="pl-6 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-semibold text-slate-500">Fontes verificadas:</span>
                          {draft.sources.map(src => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:underline"
                            >
                              <span>{src.publisher || src.title}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      )}

                      {isExpanded && (
                        <div className="pl-6 pt-2 space-y-2">
                          <textarea
                            rows={10}
                            value={draft.wikitext}
                            onChange={e => {
                              const nextText = e.target.value;
                              setTrendingDrafts(prev =>
                                prev.map(item =>
                                  item.slug === draft.slug ? { ...item, wikitext: nextText } : item
                                )
                              );
                            }}
                            className="w-full font-mono text-[11px] p-3 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: IMPORT FROM EXTERNAL URL OR MANUAL TEXT -> WIKI */}
      {subTab === 'url_text' && (
        <div className="space-y-5">
          <form
            onSubmit={handleFetchExternalUrl}
            className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3"
          >
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              1. Importar Artigo Direto de uma URL Externa (Exceto Wikipédia)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  URL do Artigo Original
                </label>
                <input
                  type="url"
                  required
                  value={externalUrl}
                  onChange={e => setExternalUrl(e.target.value)}
                  placeholder="https://agenciabrasil.ebc.com.br/... ou https://www.bbc.com/..."
                  className="w-full border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                {urlIsWikipedia && (
                  <p className="text-[11px] text-rose-600 font-semibold mt-1">
                    URLs da Wikipédia/Wikimedia são bloqueadas pela regra editorial do importador.
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tema / Categoria Wiki (opcional)
                </label>
                <input
                  type="text"
                  value={externalTopic}
                  onChange={e => setExternalTopic(e.target.value)}
                  placeholder="Ex: Ciência, Tecnologia..."
                  className="w-full border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="text"
                value={externalTitle}
                onChange={e => setExternalTitle(e.target.value)}
                placeholder="Título personalizado na Wiki (deixe vazio para detectar automaticamente)..."
                className="flex-1 text-xs border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={fetchingUrl || urlIsWikipedia}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{fetchingUrl ? 'Extraindo e convertendo...' : 'Extrair e Converter para Wiki'}</span>
              </button>
            </div>
          </form>

          {/* Manual Paste Conversion */}
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              2. Converter Texto / Reportagem Colada para Versão Wiki
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                value={manualTitle}
                onChange={e => setManualTitle(e.target.value)}
                placeholder="Título do verbete..."
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <input
                type="url"
                value={manualSourceUrl}
                onChange={e => setManualSourceUrl(e.target.value)}
                placeholder="URL da fonte externa (exceto Wikipédia)..."
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            {manualSourceIsWikipedia && (
              <p className="text-[11px] text-rose-600 font-semibold">
                Domínio da Wikipédia rejeitado — informe uma fonte jornalística, técnica ou acadêmica.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                value={manualSourceTitle}
                onChange={e => setManualSourceTitle(e.target.value)}
                placeholder="Nome da publicação / veículo fonte..."
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={manualSummary}
                onChange={e => setManualSummary(e.target.value)}
                placeholder="Resumo introdutório (1-2 frases)..."
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <textarea
              rows={5}
              value={manualBody}
              onChange={e => setManualBody(e.target.value)}
              placeholder="Cole aqui o conteúdo do artigo (títulos com ## ou parágrafos comuns) para converter em Wikitexto com referências..."
              className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded p-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleConvertManualText}
                disabled={manualSourceIsWikipedia}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Gerar Pré-Visualização Wiki
              </button>
            </div>
          </div>

          {/* Preview & Persist */}
          {previewDraft && (
            <div className="p-4 rounded-lg border-2 border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Pré-visualização Wiki pronta para o banco: {previewDraft.title}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Slug: {previewDraft.slug} • {previewDraft.sources.length} fonte(s) citada(s)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSavePreviewDraft}
                  disabled={savingSingleDraft}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>
                    {savingSingleDraft
                      ? 'Salvando no banco...'
                      : 'Importar Versão Wiki para o Banco de Dados'}
                  </span>
                </button>
              </div>

              <textarea
                rows={12}
                value={previewDraft.wikitext}
                onChange={e =>
                  setPreviewDraft(prev => (prev ? { ...prev, wikitext: e.target.value } : prev))
                }
                className="w-full font-mono text-[11px] p-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 3: IMPORT ALL CURRENT ARTICLES & CONVERT CONFIGURATIONS AS WIKI ARTICLES */}
      {subTab === 'current_configs' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
              <div className="text-slate-500 dark:text-slate-400">Artigos Atuais Detectados</div>
              <div className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                {loadingCatalog ? '...' : catalogArticles.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Artigos iniciais, canônicos e editados
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
              <div className="text-slate-500 dark:text-slate-400">Extensões & Módulos Ativos</div>
              <div className="text-xl font-bold font-mono text-indigo-700 dark:text-indigo-400 mt-1">
                {extensions.filter(e => e.enabled).length} / {extensions.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Prontos para conversão em artigo Wiki
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
              <div className="text-slate-500 dark:text-slate-400">Artigo de Configuração Mestre</div>
              <div className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400 mt-1.5 break-all">
                Projeto:Configuracoes_do_Wiki-site
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Tema: {activeTheme.name}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-600" />
              <span>Opções de Conversão de Configurações & Importação Completa</span>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeArticleConfigs}
                onChange={e => setIncludeArticleConfigs(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong>Converter configurações de cada artigo atual em verbete Wiki</strong>{' '}
                (gera ficha técnica com namespace, proteção, categorias, resumo e parâmetros de Infobox para cada artigo importado).
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includePerExtensionArticles}
                onChange={e => setIncludePerExtensionArticles(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong>Gerar artigo Wiki individual para cada extensão ({extensions.length})</strong>{' '}
                além do artigo consolidado de configurações globais do Wiki-site.
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleImportAllCurrentAndConfigs}
                disabled={importingAllCatalog || loadingCatalog}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                <span>
                  {importingAllCatalog
                    ? 'Importando artigos e configurações...'
                    : 'Importar Todos os Artigos Atuais + Configurações para o Banco'}
                </span>
              </button>

              <button
                type="button"
                onClick={handlePreviewMasterConfigArticle}
                className="px-3.5 py-2 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Pré-visualizar Artigo de Configurações</span>
              </button>
            </div>
          </div>

          {convertingConfigPreview && (
            <div className="p-4 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {convertingConfigPreview.title} ({convertingConfigPreview.slug})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const slug = await persistSingleDraft(convertingConfigPreview);
                      setImportedSlugsHistory(prev => Array.from(new Set([slug, ...prev])));
                      setStatusMessage({
                        type: 'success',
                        text: `Artigo de configurações "${convertingConfigPreview.title}" salvo no banco de dados!`,
                      });
                      onArticlesUpdated?.();
                    } catch (err: any) {
                      setStatusMessage({
                        type: 'error',
                        text: err?.message || 'Erro ao gravar artigo de configurações.',
                      });
                    }
                  }}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-semibold cursor-pointer"
                >
                  Inserir Este Artigo no Banco
                </button>
              </div>
              <textarea
                rows={10}
                value={convertingConfigPreview.wikitext}
                onChange={e =>
                  setConvertingConfigPreview(prev =>
                    prev ? { ...prev, wikitext: e.target.value } : prev
                  )
                }
                className="w-full font-mono text-[11px] p-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              />
            </div>
          )}
        </div>
      )}

      {/* Recently imported links */}
      {importedSlugsHistory.length > 0 && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>Artigos inseridos no banco nesta sessão ({importedSlugsHistory.length}):</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {importedSlugsHistory.slice(0, 12).map(slug => (
              <button
                key={slug}
                type="button"
                onClick={() => onNavigateArticle?.(slug)}
                className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950 text-blue-700 dark:text-blue-400 text-xs font-medium cursor-pointer border border-slate-200 dark:border-slate-700"
              >
                {slug.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
