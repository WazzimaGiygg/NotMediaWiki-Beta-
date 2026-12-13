import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Blocks,
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  Check,
  ExternalLink,
  Eye,
  FilePlus2,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Article, UserSession } from '../types';
import { api } from '../api';
import { FIRESTORE_DATABASE_ID } from '../firebaseConfig';
import { clientParsoid } from '../services/parsoid';
import { sanitizeWikiHtml } from '../utils/htmlSanitizer';
import { normalizeTemplateIdentity, templateService } from '../services/templateService';
import {
  BUILTIN_MEDIAWIKI_TEMPLATES,
  TEMPLATE_CATEGORY_LABELS,
  WikiTemplateCategory,
  WikiTemplateDefinition,
  buildDefaultTemplatePageSkeleton,
} from '../data/defaultTemplates';
import {
  applyIncludeDirectives,
  extractTemplateDeclaredParams,
  normalizeTemplateKey,
} from '../utils/templateEngine';
import { parseTitle } from '../utils/namespaces';

interface DevAdminTemplatesManagerProps {
  currentUser?: UserSession | null;
  onNavigateArticle?: (slug: string) => void;
}

type SourceTab = 'firebase' | 'builtin';
type EditorMode = 'create' | 'edit' | 'view_builtin';

const SUPERADMIN_EMAILS = new Set([
  'mafersao1100@gmail.com',
  'pedrohenriquecardonaperes@gmail.com',
  'pedrohenriquecaronaperes@gmail.com',
]);

function buildSampleInvocationFromParams(baseName: string, params: string[]): string {
  const cleanName = baseName.replace(/^(?:Predefinição|Predef|Template):/i, '').trim() || 'MinhaPredefinicao';
  if (!params || params.length === 0) {
    return `{{${cleanName}}}`;
  }
  const parts = params.map(p => {
    if (/^\d+$/.test(p)) {
      return `Conteúdo exemplo (${p})`;
    }
    return `${p}=Exemplo ${p}`;
  });
  if (parts.length <= 2) {
    return `{{${cleanName}|${parts.join('|')}}}`;
  }
  return `{{${cleanName}\n${parts.map(part => `| ${part.replace('=', ' = ')}`).join('\n')}\n}}`;
}

export const DevAdminTemplatesManager: React.FC<DevAdminTemplatesManagerProps> = ({
  currentUser,
  onNavigateArticle,
}) => {
  const [firebaseTemplates, setFirebaseTemplates] = useState<Article[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');

  const [sourceTab, setSourceTab] = useState<SourceTab>('firebase');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [builtinCategoryFilter, setBuiltinCategoryFilter] = useState<'all' | WikiTemplateCategory>('all');

  // Form & Active Selection State
  const [editorMode, setEditorMode] = useState<EditorMode>('create');
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [tplName, setTplName] = useState<string>('AvisoEditorial');
  const [tplSummary, setTplSummary] = useState<string>(
    'Caixa informativa reutilizável gerenciada por burocratas no Firebase.'
  );
  const [tplComment, setTplComment] = useState<string>('');
  const [tplWikitext, setTplWikitext] = useState<string>(() =>
    buildDefaultTemplatePageSkeleton('AvisoEditorial')
  );
  const [selectedBuiltin, setSelectedBuiltin] = useState<WikiTemplateDefinition | null>(null);

  // Live Wikitext Preview Sandbox State
  const [previewWikitext, setPreviewWikitext] = useState<string>(
    '{{AvisoEditorial|título=Comunicado Oficial|texto=Pré-visualização ao vivo do template renderizado em wikitexto.}}'
  );
  const [previewMode, setPreviewMode] = useState<'transclusion' | 'template_page'>('transclusion');
  const [copiedPreviewCode, setCopiedPreviewCode] = useState<boolean>(false);

  // CRUD Action State
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [busyDeleteSlug, setBusyDeleteSlug] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const isBureaucratOrAdmin = useMemo(() => {
    if (!currentUser) return false;
    const role = (currentUser.role || '').toLowerCase();
    const email = (currentUser.email || '').toLowerCase().trim();
    return (
      ['bureaucrat', 'sysop', 'admin', 'superadmin', 'moderator'].includes(role) ||
      SUPERADMIN_EMAILS.has(email) ||
      currentUser.username?.toLowerCase().includes('burocrata')
    );
  }, [currentUser]);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setFeedback({ message, type });
    setTimeout(() => {
      setFeedback(prev => (prev?.message === message ? null : prev));
    }, 5000);
  };

  const loadTemplates = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await api.getTemplates();
      setFirebaseTemplates(
        (list || []).filter(
          art => art.namespace === 10 || parseTitle(art.title || art.slug).namespaceId === 10
        )
      );
      setLastSyncTime(new Date().toLocaleTimeString('pt-BR'));
    } catch (err: any) {
      const msg = err?.message || 'Erro ao carregar predefinições do Firebase.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();

    let unsub: (() => void) | undefined;
    try {
      unsub = api.subscribeTemplates(
        cloudList => {
          setFirebaseTemplates(
            (cloudList || []).filter(
              art => art.namespace === 10 || parseTitle(art.title || art.slug).namespaceId === 10
            )
          );
          setLastSyncTime(new Date().toLocaleTimeString('pt-BR'));
          setLoading(false);
        },
        err => {
          console.warn('Templates real-time subscription notice:', err);
        }
      );
    } catch {
      // Non-fatal in unit tests or offline contexts
    }

    return () => {
      if (typeof unsub === 'function') {
        try {
          unsub();
        } catch {
          // Ignore unsubscribe errors
        }
      }
    };
  }, []);

  // Open new blank template creation mode
  const handleStartCreate = () => {
    const defaultName = 'NovaPredefinicao';
    setEditorMode('create');
    setEditingSlug(null);
    setSelectedBuiltin(null);
    setTplName(defaultName);
    setTplSummary('');
    setTplComment('');
    const skeleton = buildDefaultTemplatePageSkeleton(defaultName);
    setTplWikitext(skeleton);
    setPreviewWikitext(
      buildSampleInvocationFromParams(defaultName, extractTemplateDeclaredParams(skeleton))
    );
    setPreviewMode('transclusion');
    setFormError(null);
  };

  // Load an existing Firebase template for editing & previewing
  const handleSelectForEdit = (art: Article) => {
    const parsed = parseTitle(art.title || art.slug);
    const baseName = parsed.baseTitle || art.title || art.slug;
    const body = applyIncludeDirectives(art.wikitext || '', true);
    const params = extractTemplateDeclaredParams(body);

    setEditorMode('edit');
    setEditingSlug(art.slug);
    setSelectedBuiltin(null);
    setTplName(baseName);
    setTplSummary(art.summary || '');
    setTplComment(`Atualização da predefinição Predefinição:${baseName} via Painel de Burocratas`);
    setTplWikitext(art.wikitext || '');
    setPreviewWikitext(buildSampleInvocationFromParams(baseName, params));
    setPreviewMode('transclusion');
    setFormError(null);
  };

  // Inspect a built-in template in the Wikitext preview studio
  const handleSelectBuiltin = (def: WikiTemplateDefinition) => {
    setEditorMode('view_builtin');
    setEditingSlug(null);
    setSelectedBuiltin(def);
    setPreviewWikitext(def.exampleWikitext || `{{${def.name}}}`);
    setPreviewMode('transclusion');
    setFormError(null);
  };

  // Clone a built-in template invocation into a Firebase NS10 wrapper
  const handleCloneBuiltinToFirebase = (def: WikiTemplateDefinition) => {
    const safeName = `${def.name} Custom`;
    const paramLines = def.params.map(p =>
      /^\d+$/.test(p.name)
        ? `| {{{${p.name}|${p.defaultValue || p.placeholder || 'Valor'}}}}`
        : `| ${p.name} = {{{${p.name}|${p.defaultValue || ''}}}}`
    );
    const wrapperWikitext = `<includeonly>{{${def.name}\n${paramLines.join('\n')}\n}}</includeonly><noinclude>
== Documentação ==
Derivação personalizada no Firebase baseada em '''{{${def.name}}}'''.

=== Exemplo de Uso ===
<syntaxhighlight lang="wikitext">
${def.exampleWikitext.replace(def.name, safeName)}
</syntaxhighlight>

[[Categoria:Predefinições]]
</noinclude>`;

    setSourceTab('firebase');
    setEditorMode('create');
    setEditingSlug(null);
    setSelectedBuiltin(null);
    setTplName(safeName);
    setTplSummary(`Personalização no Firebase de ${def.name}: ${def.description}`);
    setTplComment(`Criada derivação de ${def.name} no Firebase`);
    setTplWikitext(wrapperWikitext);
    setPreviewWikitext(
      buildSampleInvocationFromParams(
        safeName,
        def.params.map(p => p.name)
      )
    );
    setPreviewMode('transclusion');
    setFormError(null);
  };

  // Live validation of the template definition being edited
  const validation = useMemo(() => {
    if (editorMode === 'view_builtin') {
      return null;
    }
    return templateService.validateTemplateDefinition({
      name: tplName,
      wikitext: tplWikitext,
      summary: tplSummary,
    });
  }, [editorMode, tplName, tplWikitext, tplSummary]);

  // Build ephemeral Article representing current unsaved draft so preview updates live while typing
  const effectiveCustomTemplatesForPreview = useMemo<Article[]>(() => {
    if (editorMode === 'view_builtin') {
      return firebaseTemplates;
    }
    const identity = normalizeTemplateIdentity(tplName || 'MinhaPredefinicao');
    if (!identity.baseName) {
      return firebaseTemplates;
    }
    const draftArticle: Article = {
      id: 'draft-preview-tpl',
      slug: identity.slug,
      title: identity.title,
      namespace: 10,
      wikitext: tplWikitext,
      summary: tplSummary,
      latestRevisionId: 'draft-preview',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      categories: ['Predefinições'],
      views: 1,
      isProtected: false,
    };
    const filteredExisting = firebaseTemplates.filter(t => {
      const tKey = normalizeTemplateKey(parseTitle(t.title || t.slug).baseTitle || t.title);
      return tKey !== identity.key && (!editingSlug || t.slug !== editingSlug);
    });
    return [draftArticle, ...filteredExisting];
  }, [editorMode, tplName, tplWikitext, tplSummary, firebaseTemplates, editingSlug]);

  // Render live Wikitext preview via ClientParsoid
  const parsedPreview = useMemo(() => {
    const sourceToParse =
      previewMode === 'template_page' && editorMode !== 'view_builtin'
        ? tplWikitext
        : previewWikitext;

    if (!sourceToParse.trim()) {
      return {
        html: '<p class="text-xs text-slate-400 italic">Digite um código Wikitext abaixo para visualizar como a predefinição é renderizada.</p>',
        usedTemplates: [] as string[],
        missingTemplates: [] as string[],
      };
    }

    try {
      const identity = normalizeTemplateIdentity(tplName || 'Predefinicao');
      const titleForParse =
        previewMode === 'template_page' && editorMode !== 'view_builtin'
          ? identity.title
          : 'Pré-visualização';
      const result = clientParsoid.parse(sourceToParse, titleForParse, {
        customTemplates: effectiveCustomTemplatesForPreview,
        isTemplatePage: previewMode === 'template_page',
      });
      return {
        html: result.html,
        usedTemplates: result.usedTemplates || [],
        missingTemplates: result.missingTemplates || [],
      };
    } catch {
      return {
        html: '<p class="text-xs text-rose-500">Erro ao analisar o wikitexto para pré-visualização.</p>',
        usedTemplates: [] as string[],
        missingTemplates: [] as string[],
      };
    }
  }, [previewMode, editorMode, tplWikitext, previewWikitext, tplName, effectiveCustomTemplatesForPreview]);

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (validation && !validation.valid) {
      setFormError(validation.errors[0]);
      return;
    }

    setIsSaving(true);
    try {
      const res = await api.saveTemplate({
        name: tplName,
        wikitext: tplWikitext,
        summary: tplSummary.trim() || undefined,
        comment:
          tplComment.trim() ||
          (editorMode === 'edit'
            ? `Atualizada predefinição ${tplName} no Painel de Burocratas`
            : `Criada predefinição ${tplName} no Painel de Burocratas`),
        authorUser: currentUser || null,
      });

      const savedArticle = res.article;
      setFirebaseTemplates(prev => {
        const keySaved = normalizeTemplateKey(
          parseTitle(savedArticle.title || savedArticle.slug).baseTitle || savedArticle.title
        );
        const others = prev.filter(
          t =>
            t.slug !== savedArticle.slug &&
            normalizeTemplateKey(parseTitle(t.title || t.slug).baseTitle || t.title) !== keySaved
        );
        return [savedArticle, ...others].sort((a, b) => a.title.localeCompare(b.title));
      });

      setEditorMode('edit');
      setEditingSlug(savedArticle.slug);
      setSourceTab('firebase');
      showToast(
        `Predefinição "${savedArticle.title}" salva no Firebase Firestore com sucesso!`,
        'success'
      );
    } catch (err: any) {
      const msg = err?.message || 'Não foi possível salvar a predefinição no Firebase.';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async (art: Article) => {
    setBusyDeleteSlug(art.slug);
    try {
      await api.deleteTemplate(art.slug);
      setFirebaseTemplates(prev => prev.filter(item => item.slug !== art.slug));
      setConfirmDeleteSlug(null);
      if (editingSlug === art.slug) {
        handleStartCreate();
      }
      showToast(`Predefinição "${art.title}" removida do Firebase Firestore.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao remover predefinição do Firebase.', 'error');
    } finally {
      setBusyDeleteSlug(null);
    }
  };

  const handleCopyPreviewSnippet = async () => {
    try {
      await navigator.clipboard.writeText(previewWikitext);
      setCopiedPreviewCode(true);
      setTimeout(() => setCopiedPreviewCode(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const filteredFirebaseTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const normQ = normalizeTemplateKey(searchQuery);
    return firebaseTemplates.filter(art => {
      if (!q) return true;
      const parsed = parseTitle(art.title || art.slug);
      const base = (parsed.baseTitle || art.title).toLowerCase();
      const summary = (art.summary || '').toLowerCase();
      const params = extractTemplateDeclaredParams(art.wikitext || '').join(' ').toLowerCase();
      return (
        base.includes(q) ||
        normalizeTemplateKey(base).includes(normQ) ||
        summary.includes(q) ||
        params.includes(q)
      );
    });
  }, [firebaseTemplates, searchQuery]);

  const filteredBuiltins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const normQ = normalizeTemplateKey(searchQuery);
    return BUILTIN_MEDIAWIKI_TEMPLATES.filter(def => {
      if (builtinCategoryFilter !== 'all' && def.category !== builtinCategoryFilter) {
        return false;
      }
      if (!q) return true;
      const inName = def.name.toLowerCase().includes(q) || normalizeTemplateKey(def.name).includes(normQ);
      const inAliases = (def.aliases || []).some(
        a => a.toLowerCase().includes(q) || normalizeTemplateKey(a).includes(normQ)
      );
      const inDesc = def.description.toLowerCase().includes(q);
      return inName || inAliases || inDesc;
    });
  }, [searchQuery, builtinCategoryFilter]);

  const activeDeclaredParamsCount =
    editorMode === 'view_builtin'
      ? selectedBuiltin?.params.length || 0
      : validation?.declaredParams.length || 0;

  return (
    <div data-testid="devadmin-templates-manager" className="space-y-6 font-sans">
      {/* Header & Summary Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
              <Blocks className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Gerenciar Templates</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300">
                Namespace 10 · Firebase
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Adicione, edite ou remova definições de predefinições armazenadas no Firebase e pré-visualize em tempo real como cada template é renderizado em wikitexto.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleStartCreate}
              data-testid="new-template-btn"
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Nova Predefinição</span>
            </button>

            <button
              type="button"
              onClick={loadTemplates}
              disabled={loading}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* Firestore Metadata Strip */}
        <div className="mt-3.5 p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
            <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span className="font-semibold">Coleção Firestore:</span>
            <code className="text-[11px] font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
              /articles (namespace == 10)
            </code>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono hidden sm:inline">
              ({FIRESTORE_DATABASE_ID})
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck
                className={`w-3.5 h-3.5 ${isBureaucratOrAdmin ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}
                aria-hidden="true"
              />
              <span>
                Operador: <strong>{currentUser?.username || 'Visitante'}</strong>
                {isBureaucratOrAdmin ? ' (Burocrata / Admin)' : ''}
              </span>
            </span>
            {lastSyncTime && (
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Sinc: {lastSyncTime}
              </span>
            )}
          </div>
        </div>

        {!isBureaucratOrAdmin && (
          <div className="mt-3 p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              Alterações definitivas (criar, editar ou excluir predefinições no Firebase) exigem autenticação com conta Google de Burocrata ou Administrador. Você ainda pode testar a pré-visualização em wikitexto livremente.
            </span>
          </div>
        )}

        {/* Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Templates no Firebase (NS10)
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-0.5">
              {firebaseTemplates.length}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Predefinições Integradas
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {BUILTIN_MEDIAWIKI_TEMPLATES.length}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Total no Catálogo Wiki
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {firebaseTemplates.length + BUILTIN_MEDIAWIKI_TEMPLATES.length}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Parâmetros no Template Ativo
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {activeDeclaredParamsCount}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div
          role="status"
          className={`p-3 rounded text-xs flex items-center justify-between border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
              : feedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
              : 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-100'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar mensagem"
            className="text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Firebase & Builtin Template Catalog */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-2.5">
            {/* Source Switcher */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSourceTab('firebase')}
                data-testid="templates-tab-firebase"
                className={`flex-1 px-2.5 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  sourceTab === 'firebase'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                Firebase NS10 ({firebaseTemplates.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('builtin')}
                data-testid="templates-tab-builtin"
                className={`flex-1 px-2.5 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  sourceTab === 'builtin'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                Catálogo Integrado ({BUILTIN_MEDIAWIKI_TEMPLATES.length})
              </button>
            </div>

            {/* Search Filter */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={
                  sourceTab === 'firebase'
                    ? 'Filtrar predefinições do Firebase...'
                    : 'Filtrar catálogo integrado por nome ou alias...'
                }
                aria-label="Filtrar templates"
                data-testid="devadmin-templates-search"
                className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
              />
            </div>

            {sourceTab === 'builtin' && (
              <select
                value={builtinCategoryFilter}
                onChange={e => setBuiltinCategoryFilter(e.target.value as any)}
                aria-label="Filtrar categoria integrada"
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="all">Todas as categorias integradas</option>
                {Object.entries(TEMPLATE_CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* List Body */}
          <div className="max-h-[640px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
            {sourceTab === 'firebase' ? (
              loadError ? (
                <div className="p-6 text-center space-y-2 text-xs">
                  <AlertCircle className="w-6 h-6 text-rose-500 mx-auto" aria-hidden="true" />
                  <p className="font-semibold text-slate-800 dark:text-slate-100">{loadError}</p>
                  <button
                    type="button"
                    onClick={loadTemplates}
                    className="px-3 py-1.5 bg-blue-600 text-white rounded font-semibold cursor-pointer"
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : loading && firebaseTemplates.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Carregando predefinições do Firebase...
                </div>
              ) : filteredFirebaseTemplates.length === 0 ? (
                <div className="p-6 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
                  <Blocks className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    Nenhuma predefinição encontrada no Firebase
                  </p>
                  <p>
                    Clique em &ldquo;Nova Predefinição&rdquo; para criar um template reutilizável no Namespace 10.
                  </p>
                </div>
              ) : (
                filteredFirebaseTemplates.map(art => {
                  const parsed = parseTitle(art.title || art.slug);
                  const baseName = parsed.baseTitle || art.title;
                  const params = extractTemplateDeclaredParams(
                    applyIncludeDirectives(art.wikitext || '', true)
                  );
                  const isEditingThis = editorMode === 'edit' && editingSlug === art.slug;
                  const isConfirmingDelete = confirmDeleteSlug === art.slug;
                  const isBusyDeleting = busyDeleteSlug === art.slug;

                  return (
                    <div
                      key={art.slug}
                      data-testid={`firebase-template-row-${art.slug}`}
                      className={`p-3.5 transition-colors space-y-2 ${
                        isEditingThis
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {art.title || `Predefinição:${baseName}`}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {art.summary || 'Sem resumo cadastrado.'}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {`{{${baseName}}}`}
                        </span>
                      </div>

                      {params.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {params.slice(0, 6).map(p => (
                            <code
                              key={p}
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            >
                              {`{{{${p}}}}`}
                            </code>
                          ))}
                          {params.length > 6 && (
                            <span className="text-[10px] text-slate-400">+{params.length - 6}</span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        <span className="text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                          {art.updatedAt ? new Date(art.updatedAt).toLocaleDateString('pt-BR') : 'Local'}
                        </span>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSelectForEdit(art)}
                            data-testid={`edit-template-${art.slug}`}
                            className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>Editar &amp; Preview</span>
                          </button>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusyDeleting}
                                onClick={() => handleConfirmDelete(art)}
                                data-testid={`confirm-delete-template-${art.slug}`}
                                className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                disabled={isBusyDeleting}
                                onClick={() => setConfirmDeleteSlug(null)}
                                className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSlug(art.slug)}
                              data-testid={`delete-template-${art.slug}`}
                              className="px-2 py-1 rounded border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-medium flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              <span>Remover</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )
            ) : filteredBuiltins.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhuma predefinição integrada encontrada.
              </div>
            ) : (
              filteredBuiltins.map(def => {
                const isSelected = editorMode === 'view_builtin' && selectedBuiltin?.id === def.id;
                return (
                  <div
                    key={def.id}
                    className={`p-3.5 space-y-2 transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {def.syntaxStyle === 'wikidot' ? def.name : `{{${def.name}}}`}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                          {def.description}
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        {TEMPLATE_CATEGORY_LABELS[def.category]?.split(' ')[0]}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSelectBuiltin(def)}
                        data-testid={`preview-builtin-${def.id}`}
                        className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        <span>Pré-visualizar</span>
                      </button>
                      {def.syntaxStyle !== 'wikidot' && (
                        <button
                          type="button"
                          onClick={() => handleCloneBuiltinToFirebase(def)}
                          className="px-2.5 py-1 rounded border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <FilePlus2 className="w-3 h-3" aria-hidden="true" />
                          <span>Derivar no Firebase</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Definition Editor + Live Wikitext Render Preview */}
        <div className="lg:col-span-7 space-y-5">
          {editorMode === 'view_builtin' && selectedBuiltin ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono">
                      {selectedBuiltin.syntaxStyle === 'wikidot'
                        ? selectedBuiltin.name
                        : `{{${selectedBuiltin.name}}}`}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    {selectedBuiltin.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleStartCreate}
                  className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Voltar ao Editor Firebase
                </button>
              </div>

              {selectedBuiltin.params.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Parâmetros Aceitos
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedBuiltin.params.map(p => (
                      <span
                        key={p.name}
                        className="text-[11px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        {p.name}
                        {p.required ? '*' : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleSaveTemplate}
              data-testid="devadmin-template-form"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {editorMode === 'edit'
                      ? `Editar Predefinição no Firebase`
                      : 'Adicionar Nova Predefinição ao Firebase'}
                  </h3>
                </div>

                {editorMode === 'edit' && editingSlug && onNavigateArticle && (
                  <button
                    type="button"
                    onClick={() => onNavigateArticle(editingSlug)}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    <span>Abrir Página NS10</span>
                  </button>
                )}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tpl-admin-name" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome da Predefinição <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center">
                    <span className="px-2.5 py-2 bg-slate-100 dark:bg-slate-800 border border-r-0 border-slate-300 dark:border-slate-700 rounded-l font-mono text-slate-500 dark:text-slate-400">
                      Predefinição:
                    </span>
                    <input
                      id="tpl-admin-name"
                      type="text"
                      required
                      value={tplName}
                      onChange={e => {
                        setTplName(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="Ex: AvisoPortal, FichaTecnica"
                      data-testid="devadmin-tpl-name-input"
                      className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-r px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="tpl-admin-summary" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Resumo / Finalidade
                  </label>
                  <input
                    id="tpl-admin-summary"
                    type="text"
                    maxLength={400}
                    value={tplSummary}
                    onChange={e => setTplSummary(e.target.value)}
                    placeholder="Descreva quando usar esta predefinição"
                    data-testid="devadmin-tpl-summary-input"
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label htmlFor="tpl-admin-wikitext" className="font-semibold text-slate-700 dark:text-slate-300">
                    Definição Wikitext (<code className="font-mono">&lt;includeonly&gt;...&lt;/includeonly&gt;</code>) <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setTplWikitext(buildDefaultTemplatePageSkeleton(tplName || 'MinhaPredefinicao'))
                      }
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-medium cursor-pointer"
                    >
                      Gerar esqueleto padrão
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewWikitext(
                          buildSampleInvocationFromParams(
                            tplName || 'MinhaPredefinicao',
                            validation?.declaredParams || []
                          )
                        )
                      }
                      className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-[11px] font-medium cursor-pointer"
                    >
                      Gerar chamada de teste
                    </button>
                  </div>
                </div>
                <textarea
                  id="tpl-admin-wikitext"
                  rows={8}
                  required
                  value={tplWikitext}
                  onChange={e => setTplWikitext(e.target.value)}
                  placeholder="<includeonly><div>{{{texto|{{{1|Conteúdo}}}}}}</div></includeonly>"
                  data-testid="devadmin-tpl-wikitext-input"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-3 font-mono text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                />

                {/* Live Syntax Validation & Detected Parameters */}
                {validation && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Parâmetros detectados:
                      </span>
                      {validation.declaredParams.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">nenhum</span>
                      ) : (
                        validation.declaredParams.map(param => (
                          <code
                            key={param}
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                          >
                            {`{{{${param}}}}`}
                          </code>
                        ))
                      )}
                    </div>

                    {validation.valid ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sintaxe válida</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{validation.errors[0]}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="tpl-admin-comment" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Sumário da revisão administrativa (opcional)
                </label>
                <input
                  id="tpl-admin-comment"
                  type="text"
                  maxLength={300}
                  value={tplComment}
                  onChange={e => setTplComment(e.target.value)}
                  placeholder="Ex: Ajuste nos parâmetros padrão e documentação"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  Destino: {validation?.normalized.slug || 'Predefinição:...'}
                </span>

                <div className="flex items-center gap-2">
                  {editorMode === 'edit' && (
                    <button
                      type="button"
                      onClick={handleStartCreate}
                      className="px-3 py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                    >
                      Cancelar Edição
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSaving || (validation ? !validation.valid : false)}
                    data-testid="devadmin-tpl-save-btn"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isSaving
                        ? 'Salvando no Firebase...'
                        : editorMode === 'edit'
                        ? 'Salvar Alterações no Firebase'
                        : 'Publicar Predefinição no Firebase'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Live Wikitext Rendering Preview Studio */}
          <div
            data-testid="devadmin-wikitext-preview-studio"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Pré-visualização de Renderização no Wikitext</span>
              </div>

              {editorMode !== 'view_builtin' && (
                <div className="flex items-center gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('transclusion')}
                    data-testid="preview-mode-transclusion"
                    className={`px-2 py-1 rounded font-medium cursor-pointer ${
                      previewMode === 'transclusion'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Transclusão em Artigo
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('template_page')}
                    data-testid="preview-mode-template-page"
                    className={`px-2 py-1 rounded font-medium cursor-pointer ${
                      previewMode === 'template_page'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Página NS10 (&lt;noinclude&gt;)
                  </button>
                </div>
              )}
            </div>

            <div className="p-4 space-y-4">
              {previewMode === 'transclusion' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="tpl-preview-wikitext-input"
                      className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                    >
                      <Code2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      <span>Wikitexto de Teste (chamada da predefinição)</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleCopyPreviewSnippet}
                      className="px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedPreviewCode ? (
                        <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{copiedPreviewCode ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                  <textarea
                    id="tpl-preview-wikitext-input"
                    rows={3}
                    value={previewWikitext}
                    onChange={e => setPreviewWikitext(e.target.value)}
                    placeholder="Escreva qualquer wikitexto usando {{Predefinicao|param=valor}} para pré-visualizar..."
                    data-testid="devadmin-tpl-preview-input"
                    className="w-full bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded p-2.5 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-blue-600"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold uppercase tracking-wider">
                    Resultado Renderizado (Parsoid)
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    {parsedPreview.usedTemplates.length > 0 && (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Expandidas: {parsedPreview.usedTemplates.join(', ')}
                      </span>
                    )}
                    {parsedPreview.missingTemplates.length > 0 && (
                      <span className="text-rose-600 dark:text-rose-400">
                        Ausentes: {parsedPreview.missingTemplates.join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  data-testid="devadmin-tpl-live-preview"
                  className="wiki-content p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 overflow-x-auto flow-root min-h-[110px]"
                  dangerouslySetInnerHTML={{ __html: sanitizeWikiHtml(parsedPreview.html) }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
