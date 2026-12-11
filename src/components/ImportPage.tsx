import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileCode2,
  Layers,
  Lock,
  LogIn,
  RefreshCw,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { UserSession } from '../types';
import { api } from '../api';
import { auth, hasBureaucratPrivileges, loginWithGoogle } from '../firebase';
import { useExtensions } from '../context/ExtensionsContext';
import { WikiArticleImporter } from './WikiArticleImporter';
import { generateMediaWikiXmlDump, parseMediaWikiXmlDump } from '../utils/wikiXmlDump';

export interface ImportPageProps {
  currentUser: UserSession | null;
  onUserChanged?: (user: UserSession | null) => void;
  onNavigateArticle: (slug: string) => void;
  onBackToWiki: () => void;
  onOpenSpecialPages?: () => void;
  onOpenBureaucrats?: () => void;
  onOpenAdminConsole?: (tab?: string) => void;
  initialMode?: 'internet' | 'url_text' | 'current_configs';
}

export const ImportPage: React.FC<ImportPageProps> = ({
  currentUser,
  onUserChanged,
  onNavigateArticle,
  onBackToWiki,
  onOpenSpecialPages,
  onOpenBureaucrats,
  onOpenAdminConsole,
  initialMode = 'internet',
}) => {
  const { siteTitleConfig } = useExtensions();
  const canImportArticles = hasBureaucratPrivileges(currentUser, auth.currentUser?.email);

  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [xmlImportFeedback, setXmlImportFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isProcessingXml, setIsProcessingXml] = useState(false);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const user = await loginWithGoogle();
      const serverUser = await api.upsertUser(user);
      await api.switchUser(serverUser.id).catch(() => {});
      onUserChanged?.(serverUser);
    } catch (err: any) {
      if (err?.code === 'auth/totp-cancelled') {
        setLoginError('Conclua a verificação com o Google Autenticador para entrar no site.');
      } else if (err?.code !== 'auth/recaptcha-cancelled') {
        setLoginError(err?.message || 'Não foi possível autenticar via Google.');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleExportXml = async () => {
    try {
      const articles = await api.getArticles();
      const xml = generateMediaWikiXmlDump(articles);
      const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `notmediawiki_dump_${new Date().toISOString().substring(0, 10)}.xml`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setXmlImportFeedback({
        type: 'error',
        text: err?.message || 'Falha ao exportar dump XML.',
      });
    }
  };

  const handleXmlFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canImportArticles) {
      setXmlImportFeedback({
        type: 'error',
        text: 'Acesso negado: somente os burocratas e administradores podem importar artigos.',
      });
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingXml(true);
    setXmlImportFeedback(null);

    const reader = new FileReader();
    reader.onload = async event => {
      try {
        const text = String(event.target?.result || '');
        const imported = parseMediaWikiXmlDump(text);
        if (imported.length === 0) {
          setXmlImportFeedback({
            type: 'error',
            text: 'Nenhuma página válida encontrada no arquivo XML selecionado.',
          });
          setIsProcessingXml(false);
          return;
        }

        let savedCount = 0;
        for (const page of imported) {
          const latestRev = page.revisions[page.revisions.length - 1];
          if (latestRev) {
            await api.saveArticle({
              slug: page.slug,
              title: page.title,
              wikitext: latestRev.wikitext,
              comment: latestRev.comment || 'Importado via Página de Importação (#/importar)',
              authorUser: currentUser || null,
              isMinor: false,
              namespace: page.namespace,
            });
            savedCount++;
          }
        }

        setXmlImportFeedback({
          type: 'success',
          text: `Sucesso! ${savedCount} página(s) do dump XML importadas e salvas no banco de dados.`,
        });
      } catch (err: any) {
        setXmlImportFeedback({
          type: 'error',
          text: `Erro na importação XML: ${err?.message || 'arquivo inválido'}`,
        });
      } finally {
        setIsProcessingXml(false);
      }
    };
    reader.readAsText(file);
  };

  if (!canImportArticles) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div
          data-testid="import-page-restricted"
          className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl p-6 sm:p-8 shadow-xs space-y-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 flex items-center justify-center shrink-0 text-amber-700 dark:text-amber-300">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  Página de Importação de Artigos — Acesso Restrito
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  #/importar
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Somente os <strong>burocratas</strong> e <strong>administradores</strong> podem acessar a página de importação para buscar artigos da internet, converter configurações do Wiki-site em verbetes ou carregar dumps XML no banco de dados.
              </p>
              {currentUser && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sessão atual: <strong>{currentUser.username}</strong> ({currentUser.role}).
                </p>
              )}
            </div>
          </div>

          {loginError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {loginError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onBackToWiki}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar ao Wiki</span>
            </button>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoggingIn}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoggingIn ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5" />
              )}
              <span>{isLoggingIn ? 'Autenticando...' : 'Entrar com Conta Burocrata / Admin'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="import-page" className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                  Página de Importação de Artigos
                </h1>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300">
                  #/importar · Especial:Importar
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Exclusivo: Burocratas &amp; Administradores</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-3xl leading-relaxed">
                Central oficial de importação do <strong>{siteTitleConfig.siteTitle}</strong>. Descubra e converta os artigos mais lidos da internet (sem Wikipédia) com fontes verificadas, transforme configurações e artigos atuais em verbetes no banco de dados e importe dumps XML compatíveis com MediaWiki.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToWiki}
              className="px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar ao Wiki</span>
            </button>

            {onOpenSpecialPages && (
              <button
                type="button"
                onClick={onOpenSpecialPages}
                className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Páginas Especiais</span>
              </button>
            )}

            {onOpenBureaucrats && (
              <button
                type="button"
                onClick={onOpenBureaucrats}
                className="px-3 py-2 bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800 hover:bg-purple-100 text-purple-700 dark:text-purple-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Burocratas</span>
              </button>
            )}

            {onOpenAdminConsole && (
              <button
                type="button"
                onClick={() => onOpenAdminConsole('import_articles')}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Painel Admin</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Universal Wiki Article Importer (Trending Internet Non-Wikipedia, URL/Text -> Wiki, Configs & Catalog -> DB) */}
      <WikiArticleImporter
        currentUser={currentUser}
        onNavigateArticle={onNavigateArticle}
        initialSubTab={initialMode}
      />

      {/* MediaWiki XML Dump Import & Export Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileCode2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <span>Ingestão e Exportação de Dump XML (MediaWiki XML Dump)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Importe arquivos XML exportados de instalações MediaWiki ou gere um backup completo dos verbetes atuais deste Wiki-site.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportXml}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Dump XML Atual</span>
          </button>
        </div>

        <div className="p-6 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-center space-y-3 bg-slate-50/50 dark:bg-slate-800/30">
          <Upload className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Selecione um arquivo{' '}
            <code className="font-mono bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded">
              .xml
            </code>{' '}
            de dump da MediaWiki para importar páginas e revisões
          </div>
          <input
            type="file"
            accept=".xml"
            disabled={isProcessingXml}
            onChange={handleXmlFileImport}
            className="text-xs text-slate-500 file:mr-4 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer disabled:opacity-50"
          />
          {isProcessingXml && (
            <div className="text-xs text-indigo-600 dark:text-indigo-400 flex items-center justify-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Processando e salvando páginas do arquivo XML...</span>
            </div>
          )}
        </div>

        {xmlImportFeedback && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
              xmlImportFeedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{xmlImportFeedback.text}</span>
          </div>
        )}
      </section>
    </div>
  );
};
