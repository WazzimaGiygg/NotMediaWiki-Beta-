import React, { useState, useMemo } from 'react';
import {
  Tag,
  Filter,
  X,
  BookOpen,
  Eye,
  EyeOff,
  Calendar,
  ArrowRight,
  Layers,
  Search,
  Plus,
  Check,
  Shield,
  ChevronDown,
  ChevronRight,
  FolderTree,
  ExternalLink,
} from 'lucide-react';
import { Article } from '../types';
import {
  ADMINISTRATIVE_CATEGORY_TREE,
  buildCategoryIndex,
  buildCategorySlug,
  buildFullCategoryDirectory,
  categoryLookupKey,
  CategoryDirectoryNode,
  getAdminCategoryMeta,
  isAdministrativeCategory,
  normalizeCategoryName,
} from '../utils/wikiCategories';
import { UpdateIdBadge } from './UpdateIdBadge';

interface ArticleCategoriesProps {
  categories: string[];
  allArticles: Article[];
  currentSlug: string;
  onNavigate: (slug: string) => void;
  canEdit?: boolean;
  onAddCategory?: (categoryName: string) => Promise<void> | void;
  onRemoveCategory?: (categoryName: string) => Promise<void> | void;
}

type DirectoryScopeFilter = 'all' | 'general' | 'admin';

function nodeMatchesQuery(node: CategoryDirectoryNode, query: string): boolean {
  if (!query) return true;
  if (node.displayName.toLowerCase().includes(query)) return true;
  if (node.description && node.description.toLowerCase().includes(query)) return true;
  if (node.memberArticles.some(art => art.title.toLowerCase().includes(query))) return true;
  return node.subcategories.some(sub => nodeMatchesQuery(sub, query));
}

export const ArticleCategories: React.FC<ArticleCategoriesProps> = ({
  categories,
  allArticles,
  currentSlug,
  onNavigate,
  canEdit = false,
  onAddCategory,
  onRemoveCategory,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showDirectory, setShowDirectory] = useState(true);
  const [directoryScope, setDirectoryScope] = useState<DirectoryScopeFilter>('all');
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [expandedPagesByCat, setExpandedPagesByCat] = useState<Record<string, boolean>>({});
  const [showHiddenCategories, setShowHiddenCategories] = useState(false);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');

  // HotCat-style quick category adder state
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryActionError, setCategoryActionError] = useState<string | null>(null);

  const categoryIndex = useMemo(
    () =>
      buildCategoryIndex(allArticles, {
        includeAdminTaxonomy: true,
        includeGeneralTaxonomy: true,
      }),
    [allArticles]
  );

  const fullDirectory = useMemo(
    () => buildFullCategoryDirectory(allArticles, { includeHidden: showHiddenCategories }),
    [allArticles, showHiddenCategories]
  );

  // Normalized unique categories for this article, split into visible vs hidden (__HIDDENCAT__)
  const { visibleCategories, hiddenCategories } = useMemo(() => {
    const visible: string[] = [];
    const hidden: string[] = [];
    const seen = new Set<string>();

    for (const raw of categories) {
      const clean = normalizeCategoryName(raw);
      if (!clean) continue;
      const key = categoryLookupKey(clean);
      if (seen.has(key)) continue;
      seen.add(key);

      const entry = categoryIndex.get(key);
      if (entry?.isHidden) {
        hidden.push(entry.displayName);
      } else {
        visible.push(entry?.displayName || clean);
      }
    }

    return { visibleCategories: visible, hiddenCategories: hidden };
  }, [categories, categoryIndex]);

  // All unique visible categories (general + administrative) for autocomplete & counts
  const allWikiCategories = useMemo(() => {
    return Array.from(categoryIndex.values())
      .filter(
        entry =>
          !entry.isHidden &&
          (entry.memberArticles.length > 0 || entry.categoryArticle || entry.isAdministrative)
      )
      .map(entry => entry.displayName)
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [categoryIndex]);

  const adminQuickSuggestions = useMemo(() => {
    const suggestions: string[] = [];
    for (const group of ADMINISTRATIVE_CATEGORY_TREE) {
      suggestions.push(group.name);
      if (group.subcategories[0]) {
        suggestions.push(`${group.name} > ${group.subcategories[0].name}`);
      }
    }
    return suggestions.slice(0, 6);
  }, []);

  const autocompleteSuggestions = useMemo(() => {
    const q = newCategoryInput.trim().toLowerCase();
    const existingKeys = new Set(
      [...visibleCategories, ...hiddenCategories].map(c => categoryLookupKey(c))
    );
    return allWikiCategories
      .filter(c => !existingKeys.has(categoryLookupKey(c)))
      .filter(c => !q || c.toLowerCase().includes(q))
      .slice(0, 6);
  }, [allWikiCategories, visibleCategories, hiddenCategories, newCategoryInput]);

  // Directory nodes filtered by scope and search query
  const filteredDirectoryGroups = useMemo(() => {
    const base =
      directoryScope === 'general'
        ? fullDirectory.generalParents
        : directoryScope === 'admin'
          ? fullDirectory.adminParents
          : fullDirectory.allParents;

    const q = directoryQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(node => nodeMatchesQuery(node, q));
  }, [fullDirectory, directoryScope, directoryQuery]);

  // Articles filtered by the currently selected category in quick drawer
  const filteredArticles = useMemo(() => {
    if (!selectedCategory) return [];
    const entry = categoryIndex.get(categoryLookupKey(selectedCategory));
    const list = entry?.memberArticles || [];
    if (!categorySearchQuery.trim()) return list;

    const query = categorySearchQuery.toLowerCase();
    return list.filter(
      a =>
        a.title.toLowerCase().includes(query) ||
        (a.summary && a.summary.toLowerCase().includes(query))
    );
  }, [selectedCategory, categoryIndex, categorySearchQuery]);

  const handleToggleQuickFilter = (categoryName: string) => {
    if (selectedCategory === categoryName) {
      setSelectedCategory(null);
    } else {
      setSelectedCategory(categoryName);
      setCategorySearchQuery('');
    }
  };

  const handleClearFilter = () => {
    setSelectedCategory(null);
    setCategorySearchQuery('');
  };

  const toggleExpandedPages = (catKey: string) => {
    setExpandedPagesByCat(prev => ({ ...prev, [catKey]: !prev[catKey] }));
  };

  const handleSubmitNewCategory = async (catToAdd?: string) => {
    if (!onAddCategory) return;
    const raw = (catToAdd ?? newCategoryInput).trim();
    if (!raw) return;

    const cleaned = raw.includes('>')
      ? raw
          .split('>')
          .map(seg => normalizeCategoryName(seg))
          .filter(Boolean)
          .join(' > ')
      : normalizeCategoryName(raw);
    if (!cleaned) return;

    setSavingCategory(true);
    setCategoryActionError(null);
    try {
      await onAddCategory(cleaned);
      setNewCategoryInput('');
      setIsAddingCategory(false);
    } catch (err: any) {
      setCategoryActionError(err?.message || 'Não foi possível adicionar a categoria.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleRemove = async (cat: string) => {
    if (!onRemoveCategory) return;
    setSavingCategory(true);
    setCategoryActionError(null);
    try {
      await onRemoveCategory(cat);
    } catch (err: any) {
      setCategoryActionError(err?.message || 'Não foi possível remover a categoria.');
    } finally {
      setSavingCategory(false);
    }
  };

  const renderCategoryItem = (cat: string, idx: number) => {
    const entry = categoryIndex.get(categoryLookupKey(cat));
    const count = entry?.memberArticles.length || 0;
    const hasCategoryDoc = Boolean(entry?.categoryArticle);
    const isAdmin = Boolean(entry?.isAdministrative || isAdministrativeCategory(cat));
    const isPopulated = hasCategoryDoc || count > 0 || isAdmin;
    const parentLabel = entry?.parentNames?.[0];
    const isFiltered =
      selectedCategory ? categoryLookupKey(selectedCategory) === categoryLookupKey(cat) : false;

    return (
      <React.Fragment key={cat}>
        {idx > 0 && (
          <span className="text-slate-300 dark:text-slate-600 select-none" aria-hidden="true">
            |
          </span>
        )}
        <span className="inline-flex items-center gap-1 group">
          {parentLabel && (
            <button
              type="button"
              onClick={() => onNavigate(buildCategorySlug(parentLabel))}
              className="text-[11px] text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
              title={`Categoria-mãe: ${parentLabel}`}
            >
              {parentLabel} ›
            </button>
          )}
          <a
            href={`#/wiki/${encodeURIComponent(buildCategorySlug(cat))}`}
            onClick={e => {
              e.preventDefault();
              onNavigate(buildCategorySlug(cat));
            }}
            title={
              entry?.description ||
              (hasCategoryDoc
                ? `Categoria:${cat} (${count} página(s))`
                : `Categoria:${cat} (${count} página(s) · página descritiva ainda não criada)`)
            }
            className={`hover:underline font-medium inline-flex items-center gap-1 transition-colors ${
              isAdmin
                ? 'text-indigo-700 dark:text-indigo-300'
                : isPopulated
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {isAdmin && <Shield className="w-3 h-3 shrink-0" aria-hidden="true" />}
            <span>{cat}</span>
          </a>

          <button
            type="button"
            onClick={() => handleToggleQuickFilter(cat)}
            aria-label={`Pré-visualizar páginas da categoria ${cat}`}
            title={`Pré-visualizar ${count} página(s) de "${cat}" nesta tela`}
            className={`inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums px-1 py-0.5 rounded transition-colors cursor-pointer ${
              isFiltered
                ? 'bg-blue-600 text-white'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>({count})</span>
            <Filter className="w-2.5 h-2.5" aria-hidden="true" />
          </button>

          {canEdit && onRemoveCategory && (
            <button
              type="button"
              disabled={savingCategory}
              onClick={() => handleRemove(cat)}
              aria-label={`Remover categoria ${cat}`}
              title={`Remover categoria "${cat}"`}
              className="p-0.5 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer disabled:opacity-40"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      </React.Fragment>
    );
  };

  const renderDirectorySubNode = (sub: CategoryDirectoryNode, depth: number) => {
    const isSelected =
      selectedCategory ? categoryLookupKey(selectedCategory) === sub.key : false;
    const isPagesExpanded = Boolean(expandedPagesByCat[sub.key]);

    return (
      <div
        key={sub.key}
        className={`space-y-1 ${depth > 1 ? 'ml-3 pl-2 border-l border-slate-200 dark:border-slate-800' : ''}`}
      >
        <div className="flex items-start justify-between gap-2 py-0.5">
          <div className="flex items-start gap-1.5 min-w-0">
            <span className="text-slate-400 dark:text-slate-500 select-none leading-5">↳</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <a
                  href={`#/wiki/${encodeURIComponent(sub.slug)}`}
                  onClick={e => {
                    e.preventDefault();
                    onNavigate(sub.slug);
                  }}
                  title={sub.description || `Abrir Categoria:${sub.displayName}`}
                  className={`font-medium hover:underline inline-flex items-center gap-1 ${
                    sub.isAdministrative
                      ? 'text-indigo-700 dark:text-indigo-300'
                      : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {sub.isAdministrative && <Shield className="w-3 h-3 shrink-0" />}
                  <span>{sub.displayName}</span>
                </a>
                {sub.adminHash && (
                  <a
                    href={sub.adminHash}
                    className="text-[10px] text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 inline-flex items-center gap-0.5"
                    title="Abrir módulo administrativo associado"
                  >
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
              {sub.description && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-1">
                  {sub.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {sub.memberArticles.length > 0 && (
              <button
                type="button"
                onClick={() => toggleExpandedPages(sub.key)}
                className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                title="Expandir páginas desta subcategoria"
              >
                {sub.memberArticles.length} pág.
              </button>
            )}
            <button
              type="button"
              onClick={() => handleToggleQuickFilter(sub.displayName)}
              aria-label={`Filtrar subcategoria ${sub.displayName}`}
              className={`p-1 rounded cursor-pointer ${
                isSelected
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title={`Pré-visualizar páginas de "${sub.displayName}"`}
            >
              <Filter className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>

        {isPagesExpanded && sub.memberArticles.length > 0 && (
          <ul className="ml-5 space-y-0.5 pb-1">
            {sub.memberArticles.map(art => (
              <li key={art.slug}>
                <button
                  type="button"
                  onClick={() => onNavigate(art.slug)}
                  className="text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:underline inline-flex items-center gap-1 text-left cursor-pointer"
                >
                  <BookOpen className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                  <span className="truncate">{art.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {sub.subcategories.length > 0 && (
          <div className="space-y-1">
            {sub.subcategories.map(nested => renderDirectorySubNode(nested, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const selectedEntry = selectedCategory
    ? categoryIndex.get(categoryLookupKey(selectedCategory))
    : undefined;
  const selectedAdminMeta = selectedCategory ? getAdminCategoryMeta(selectedCategory) : null;

  return (
    <div
      id="catlinks"
      data-testid="article-catlinks"
      className="mt-10 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs space-y-4"
    >
      {/* Wikipedia-style Category Container Box (Current Article) */}
      <nav
        aria-label="Categorias da página"
        className="bg-stone-50/75 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2.5"
      >
        <div id="mw-normal-catlinks" className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 leading-relaxed">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 shrink-0">
              <Tag className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onNavigate('Especial:Categorias')}
                className="hover:underline text-slate-800 dark:text-slate-200 cursor-pointer"
                title="Abrir índice geral de categorias"
              >
                {visibleCategories.length === 1 ? 'Categoria' : 'Categorias'}:
              </button>
            </span>

            {visibleCategories.length > 0 ? (
              visibleCategories.map((cat, idx) => renderCategoryItem(cat, idx))
            ) : (
              <span className="text-slate-500 dark:text-slate-400 italic">
                Nenhuma categoria atribuída a esta página.
              </span>
            )}

            {canEdit && onAddCategory && !isAddingCategory && (
              <button
                type="button"
                onClick={() => {
                  setIsAddingCategory(true);
                  setCategoryActionError(null);
                }}
                data-testid="quick-add-category-btn"
                title="Adicionar categoria ou subcategoria (Pai > Sub) rapidamente"
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-1"
              >
                <Plus className="w-3 h-3" />
                <span>Adicionar categoria</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <UpdateIdBadge updateId="GEW.19.C.1323.7EA" compact resource="Catlinks" />
            <button
              type="button"
              onClick={() => setShowDirectory(prev => !prev)}
              className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3 h-3" aria-hidden="true" />
              <span>
                {showDirectory
                  ? 'Recolher lista completa'
                  : `Listar todas (${fullDirectory.totalCategories + fullDirectory.totalSubcategories})`}
              </span>
            </button>
          </div>
        </div>

        {/* Inline HotCat Quick-Add Form */}
        {isAddingCategory && canEdit && onAddCategory && (
          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
            <form
              onSubmit={e => {
                e.preventDefault();
                handleSubmitNewCategory();
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={newCategoryInput}
                onChange={e => setNewCategoryInput(e.target.value)}
                placeholder="Nome ou hierarquia (ex.: Software Livre ou Discussão e Desbloqueio > Pedidos de desbloqueio)..."
                aria-label="Nome da nova categoria"
                autoFocus
                className="flex-1 min-w-[220px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={savingCategory || !newCategoryInput.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingCategory ? 'Salvando...' : 'Salvar'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAddingCategory(false);
                  setNewCategoryInput('');
                  setCategoryActionError(null);
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded transition-colors cursor-pointer"
              >
                Cancelar
              </button>
            </form>

            {autocompleteSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Sugestões existentes:</span>
                {autocompleteSuggestions.map(sug => (
                  <button
                    key={sug}
                    type="button"
                    disabled={savingCategory}
                    onClick={() => handleSubmitNewCategory(sug)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                  >
                    + {sug}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-medium text-indigo-700 dark:text-indigo-300">
                <Shield className="w-3 h-3" />
                Uso administrativo:
              </span>
              {adminQuickSuggestions.map(sug => (
                <button
                  key={sug}
                  type="button"
                  disabled={savingCategory}
                  onClick={() => handleSubmitNewCategory(sug)}
                  className="px-2 py-0.5 rounded bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer"
                >
                  + {sug}
                </button>
              ))}
            </div>

            {categoryActionError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">{categoryActionError}</p>
            )}
          </div>
        )}

        {/* Hidden Categories Row (Wikipedia #mw-hidden-catlinks) */}
        {hiddenCategories.length > 0 && (
          <div
            id="mw-hidden-catlinks"
            className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400"
          >
            <span className="inline-flex items-center gap-1 font-medium">
              <EyeOff className="w-3 h-3" aria-hidden="true" />
              <span>
                {hiddenCategories.length === 1 ? 'Categoria oculta' : 'Categorias ocultas'}:
              </span>
            </span>

            <button
              type="button"
              onClick={() => setShowHiddenCategories(prev => !prev)}
              className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              [{showHiddenCategories ? 'ocultar' : `mostrar ${hiddenCategories.length}`}]
            </button>

            {showHiddenCategories &&
              hiddenCategories.map((cat, idx) => renderCategoryItem(cat, idx))}
          </div>
        )}
      </nav>

      {/* FULL DIRECTORY OF ALL CATEGORIES & SUBCATEGORIES (GEW.19.C.1322.7EA) */}
      <section
        data-testid="article-all-categories-directory"
        aria-label="Lista de categorias e subcategorias de todas as páginas e artigos"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
      >
        <div className="px-4 py-3 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setShowDirectory(prev => !prev)}
              className="inline-flex items-center gap-1.5 text-left font-bold text-slate-900 dark:text-slate-100 text-xs cursor-pointer"
            >
              {showDirectory ? (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <FolderTree className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Categorias e Subcategorias de Todas as Páginas e Artigos</span>
            </button>
            <UpdateIdBadge updateId="GEW.19.C.1322.7EA" compact resource="Diretório" />
            {directoryScope === 'admin' && (
              <UpdateIdBadge updateId="GEW.19.C.1324.7EA" compact resource="Admin" />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>{fullDirectory.totalCategories} categorias</span>
            <span aria-hidden="true">·</span>
            <span>{fullDirectory.totalSubcategories} subcategorias</span>
            <span aria-hidden="true">·</span>
            <span>{fullDirectory.totalArticlesIndexed} páginas indexadas</span>
          </div>
        </div>

        {showDirectory && (
          <div className="p-3.5 space-y-3">
            {/* Controls: Scope Tabs + Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div
                role="tablist"
                aria-label="Filtrar escopo das categorias"
                className="inline-flex rounded border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-medium self-start"
              >
                {(
                  [
                    { id: 'all', label: `Todas (${fullDirectory.allParents.length})` },
                    { id: 'general', label: `Enciclopédicas (${fullDirectory.generalParents.length})` },
                    { id: 'admin', label: `Administrativas (${fullDirectory.adminParents.length})` },
                  ] as Array<{ id: DirectoryScopeFilter; label: string }>
                ).map(tab => {
                  const active = directoryScope === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setDirectoryScope(tab.id)}
                      className={`px-2.5 py-1.5 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? tab.id === 'admin'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-blue-600 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {tab.id === 'admin' && <Shield className="w-3 h-3" />}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={directoryQuery}
                  onChange={e => setDirectoryQuery(e.target.value)}
                  placeholder="Filtrar categorias, subcategorias ou páginas..."
                  aria-label="Filtrar lista completa de categorias e subcategorias"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {directoryScope === 'admin' && (
              <div className="px-3 py-2 rounded bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-900/70 text-[11px] text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Categorias administrativas para discussão de desbloqueio, verificação de contas,
                  anti-vandalismo, governança e conformidade legal.
                </span>
                <UpdateIdBadge updateId="GEW.19.C.1324.7EA" compact resource="Admin" />
              </div>
            )}

            {/* Hierarchical Grid */}
            {filteredDirectoryGroups.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhuma categoria ou subcategoria corresponde ao filtro atual.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
                {filteredDirectoryGroups.map(group => {
                  const isPagesExpanded = Boolean(expandedPagesByCat[group.key]);
                  const isSelected = selectedCategory
                    ? categoryLookupKey(selectedCategory) === group.key
                    : false;

                  return (
                    <div
                      key={group.key}
                      className={`rounded-lg border p-3 space-y-2 ${
                        group.isAdministrative
                          ? 'bg-indigo-50/30 dark:bg-indigo-950/20 border-indigo-200/80 dark:border-indigo-900/60'
                          : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-200/70 dark:border-slate-800">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              href={`#/wiki/${encodeURIComponent(group.slug)}`}
                              onClick={e => {
                                e.preventDefault();
                                onNavigate(group.slug);
                              }}
                              className={`font-bold hover:underline inline-flex items-center gap-1 ${
                                group.isAdministrative
                                  ? 'text-indigo-800 dark:text-indigo-300'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {group.isAdministrative && <Shield className="w-3.5 h-3.5 shrink-0" />}
                              <span>{group.displayName}</span>
                            </a>
                            {group.adminHash && (
                              <a
                                href={group.adminHash}
                                title="Abrir painel administrativo vinculado"
                                className="text-[10px] font-medium text-indigo-700 dark:text-indigo-300 hover:underline inline-flex items-center gap-0.5"
                              >
                                <span>Painel</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                          {group.description && (
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                              {group.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {group.memberArticles.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleExpandedPages(group.key)}
                              className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400 cursor-pointer"
                            >
                              {group.memberArticles.length} pág.
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleQuickFilter(group.displayName)}
                            aria-label={`Filtrar categoria ${group.displayName}`}
                            className={`p-1 rounded cursor-pointer ${
                              isSelected
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Filter className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {isPagesExpanded && group.memberArticles.length > 0 && (
                        <ul className="space-y-0.5 pl-1 pb-1 border-b border-slate-200/60 dark:border-slate-800">
                          {group.memberArticles.map(art => (
                            <li key={art.slug}>
                              <button
                                type="button"
                                onClick={() => onNavigate(art.slug)}
                                className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 text-left cursor-pointer"
                              >
                                <BookOpen className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">{art.title}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      {group.subcategories.length > 0 ? (
                        <div className="space-y-1">
                          {group.subcategories.map(sub => renderDirectorySubNode(sub, 1))}
                        </div>
                      ) : (
                        <p className="text-[10px] text-slate-400 italic">
                          Sem subcategorias cadastradas ainda.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* FILTERED ARTICLES DRAWER / PANEL */}
      {selectedCategory && (
        <div className="mt-4 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/70 rounded-lg p-4 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedAdminMeta ? (
                  <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                ) : (
                  <Filter className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                )}
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Páginas em:{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate(buildCategorySlug(selectedCategory))}
                    className="text-blue-700 dark:text-blue-400 hover:underline font-serif italic text-base cursor-pointer"
                  >
                    Categoria:{selectedCategory}
                  </button>
                </h3>
                {selectedAdminMeta && <UpdateIdBadge updateId="GEW.19.C.1324.7EA" compact resource="Painel" />}
              </div>
              {selectedEntry?.description && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  {selectedEntry.description}
                </p>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Exibindo {filteredArticles.length} página(s)</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate(buildCategorySlug(selectedCategory))}
                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Abrir página completa da categoria
                </button>
                {selectedEntry?.adminHash && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={selectedEntry.adminHash}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      <span>Abrir painel administrativo</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={categorySearchQuery}
                  onChange={e => setCategorySearchQuery(e.target.value)}
                  placeholder="Pesquisar nesta categoria..."
                  className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 pl-8 pr-2.5 py-1 rounded text-xs text-slate-800 dark:text-slate-200 outline-hidden focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 w-44 sm:w-56"
                />
              </div>

              <button
                type="button"
                onClick={handleClearFilter}
                className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded transition-colors flex items-center gap-1 cursor-pointer"
                title="Fechar pré-visualização"
              >
                <X className="w-3.5 h-3.5" />
                <span>Fechar</span>
              </button>
            </div>
          </div>

          {filteredArticles.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 font-sans">
              Nenhuma página vinculada à categoria &ldquo;{selectedCategory}&rdquo; no filtro atual.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredArticles.map(art => {
                const isCurrent = art.slug === currentSlug;

                return (
                  <div
                    key={art.slug}
                    className={`border rounded-lg p-3.5 transition-colors flex flex-col justify-between ${
                      isCurrent
                        ? 'bg-blue-50/40 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50/80 dark:hover:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(art.slug)}
                          className="text-left font-serif font-bold text-sm text-blue-700 dark:text-blue-400 hover:underline truncate cursor-pointer flex items-center gap-1.5"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="truncate">{art.title}</span>
                        </button>

                        {isCurrent ? (
                          <span className="text-[10px] font-sans font-medium text-blue-800 dark:text-blue-300 shrink-0">
                            (Página atual)
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            {art.namespace === 0 ? 'Artigo' : `NS:${art.namespace}`}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 font-serif leading-relaxed mb-2.5">
                        {art.summary || 'Sem resumo cadastrado para esta página.'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-sans tabular-nums">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1 font-mono">
                          <Eye className="w-3 h-3 text-slate-400" />
                          {art.views?.toLocaleString() || 0}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          {new Date(art.updatedAt || art.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => onNavigate(art.slug)}
                          className="text-blue-600 dark:text-blue-400 font-medium inline-flex items-center gap-0.5 hover:underline cursor-pointer"
                        >
                          <span>Abrir</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
