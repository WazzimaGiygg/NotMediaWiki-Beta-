import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderTree,
  FileText,
  Search,
  Shield,
  Plus,
} from 'lucide-react';
import type { Article } from '../types';
import {
  buildFullCategoryDirectory,
  CategoryDirectoryNode,
  categoryLookupKey,
} from '../utils/wikiCategories';
import { UpdateIdBadge } from './UpdateIdBadge';

interface ArticleCategoriesSidebarProps {
  allArticles: Article[];
  currentSlug: string;
  currentCategories?: string[];
  onNavigate: (slug: string) => void;
  onNewArticle?: () => void;
}

type SidebarScope = 'all' | 'general' | 'admin';

function nodeMatchesFilter(node: CategoryDirectoryNode, query: string): boolean {
  if (!query) return true;
  if (node.displayName.toLowerCase().includes(query)) return true;
  if (node.description && node.description.toLowerCase().includes(query)) return true;
  if (node.memberArticles.some(art => art.title.toLowerCase().includes(query))) return true;
  return node.subcategories.some(sub => nodeMatchesFilter(sub, query));
}

function countTotalArticlesRecursive(node: CategoryDirectoryNode, seen = new Set<string>()): number {
  for (const art of node.memberArticles) {
    seen.add(art.slug.toLowerCase());
  }
  for (const sub of node.subcategories) {
    countTotalArticlesRecursive(sub, seen);
  }
  return seen.size;
}

/**
 * Painel lateral de Categorias e Subcategorias da aba "Artigo".
 * Substitui a listagem plana de todos os artigos de uma só vez (GEW.19.C.1322.7EA / GEW.19.C.1323.7EA / GEW.19.C.1324.7EA).
 */
export const ArticleCategoriesSidebar: React.FC<ArticleCategoriesSidebarProps> = ({
  allArticles,
  currentSlug,
  currentCategories = [],
  onNavigate,
  onNewArticle,
}) => {
  const [scope, setScope] = useState<SidebarScope>('all');
  const [query, setQuery] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const directory = useMemo(() => buildFullCategoryDirectory(allArticles), [allArticles]);

  const currentCatKeys = useMemo(
    () => new Set(currentCategories.map(c => categoryLookupKey(c))),
    [currentCategories]
  );

  const visibleParents = useMemo(() => {
    const source =
      scope === 'general'
        ? directory.generalParents
        : scope === 'admin'
          ? directory.adminParents
          : directory.allParents;

    const q = query.trim().toLowerCase();
    if (!q) return source;
    return source.filter(node => nodeMatchesFilter(node, q));
  }, [directory, scope, query]);

  const toggleExpand = (key: string) => {
    setExpandedKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const renderNode = (node: CategoryDirectoryNode, depth = 0) => {
    const q = query.trim().toLowerCase();
    const isExpanded = Boolean(expandedKeys[node.key] || (q && nodeMatchesFilter(node, q)));
    const hasChildren = node.subcategories.length > 0 || node.memberArticles.length > 0;
    const totalArticles = countTotalArticlesRecursive(node);
    const isCurrentCat = currentCatKeys.has(node.key);

    return (
      <div
        key={node.key}
        className={depth > 0 ? 'ml-2.5 pl-2 border-l border-slate-200/80 dark:border-slate-800' : ''}
      >
        <div
          className={`flex items-center gap-1 py-1 px-1.5 rounded transition-colors ${
            isCurrentCat
              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200'
              : 'hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
          }`}
        >
          <button
            type="button"
            onClick={() => hasChildren && toggleExpand(node.key)}
            disabled={!hasChildren}
            aria-label={
              isExpanded
                ? `Recolher categoria ${node.displayName}`
                : `Expandir categoria ${node.displayName}`
            }
            className={`p-0.5 rounded shrink-0 cursor-pointer ${
              hasChildren
                ? 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                : 'opacity-25 cursor-default'
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>

          {node.isAdministrative ? (
            <Shield className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          ) : isExpanded ? (
            <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          )}

          <button
            type="button"
            onClick={() => onNavigate(node.slug)}
            title={node.description || `Abrir Categoria:${node.displayName}`}
            className={`flex-1 min-w-0 text-left truncate text-[11px] font-medium hover:underline cursor-pointer ${
              node.isAdministrative ? 'text-indigo-800 dark:text-indigo-300' : ''
            }`}
          >
            {node.displayName}
          </button>

          <span
            className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0"
            title={`${node.subcategories.length} subcategoria(s) · ${totalArticles} página(s)`}
          >
            {node.subcategories.length > 0 && depth === 0
              ? `${node.subcategories.length}`
              : totalArticles > 0
                ? `${totalArticles}`
                : ''}
          </span>
        </div>

        {isExpanded && hasChildren && (
          <div className="mt-0.5 space-y-0.5">
            {node.subcategories
              .filter(sub => !q || nodeMatchesFilter(sub, q))
              .map(sub => renderNode(sub, depth + 1))}

            {node.memberArticles
              .filter(art => !q || art.title.toLowerCase().includes(q) || node.displayName.toLowerCase().includes(q))
              .map(art => (
                <button
                  key={art.slug}
                  type="button"
                  onClick={() => onNavigate(art.slug)}
                  className={`w-full text-left ml-3 pl-2 pr-1.5 py-1 rounded flex items-center gap-1.5 text-[11px] transition-colors cursor-pointer ${
                    art.slug === currentSlug
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">{art.title}</span>
                  {art.isProtected && <Shield className="w-2.5 h-2.5 text-amber-500 shrink-0 ml-auto" />}
                </button>
              ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="article-categories-sidebar"
      className="border border-slate-200 dark:border-slate-800 rounded p-3 bg-white dark:bg-slate-900 text-xs space-y-2.5"
    >
      {/* Header */}
      <div className="pb-2 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 min-w-0">
            <FolderTree className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">Categorias</span>
          </span>
          {onNewArticle ? (
            <button
              type="button"
              onClick={onNewArticle}
              className="text-[10px] text-blue-600 dark:text-blue-400 font-medium hover:underline flex items-center gap-0.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Nova</span>
            </button>
          ) : (
            <span className="text-[10px] text-slate-400 font-mono tabular-nums shrink-0">
              {directory.totalCategories + directory.totalSubcategories}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-1">
          <UpdateIdBadge updateId="GEW.19.C.1322.7EA" compact resource="Sidebar" />
          <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
            {directory.totalCategories} cat · {directory.totalSubcategories} sub
          </span>
        </div>
      </div>

      {/* Scope Tabs */}
      <div
        role="tablist"
        aria-label="Filtrar escopo das categorias laterais"
        className="grid grid-cols-3 rounded border border-slate-200 dark:border-slate-700 overflow-hidden text-[10px] font-medium"
      >
        {(
          [
            { id: 'all', label: 'Todas' },
            { id: 'general', label: 'Gerais' },
            { id: 'admin', label: 'Adm' },
          ] as Array<{ id: SidebarScope; label: string }>
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={scope === tab.id}
            onClick={() => setScope(tab.id)}
            className={`py-1 px-1 transition-colors cursor-pointer truncate ${
              scope === tab.id
                ? tab.id === 'admin'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-blue-600 text-white'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Filtrar categorias..."
          aria-label="Filtrar categorias e subcategorias na barra lateral"
          className="w-full pl-6 pr-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {/* Collapsible Category Tree */}
      <div className="space-y-0.5 max-h-[420px] overflow-y-auto pr-0.5">
        {visibleParents.length === 0 ? (
          <p className="text-[11px] text-slate-400 text-center py-3">
            Nenhuma categoria encontrada.
          </p>
        ) : (
          visibleParents.map(parent => renderNode(parent, 0))
        )}
      </div>

      {/* Footer Link */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onNavigate('Especial:Categorias')}
          className="w-full text-center text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
        >
          Ver índice completo →
        </button>
      </div>
    </div>
  );
};
