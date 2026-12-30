import React, { useState, useMemo } from 'react';
import {
  Folder,
  FolderOpen,
  FileText,
  ChevronRight,
  ChevronDown,
  Layers,
  ExternalLink,
  Search,
  Shield,
} from 'lucide-react';
import { Article } from '../types';
import {
  ADMIN_CATEGORY_SCOPE_ROOT,
  buildCategoryIndex,
  CATEGORY_HIERARCHY_PARENTS,
  categoryLookupKey,
} from '../utils/wikiCategories';
import { UpdateIdBadge } from './UpdateIdBadge';

interface CategoryNode {
  name: string;
  isAdministrative: boolean;
  description?: string;
  adminHash?: string;
  hasParent: boolean;
  subcategories: Map<string, CategoryNode>;
  articles: Article[];
}

type TreeScopeFilter = 'all' | 'general' | 'admin';

interface CategoryTreeViewProps {
  articles: Article[];
  currentCategory?: string;
  onNavigateArticle: (slug: string) => void;
  onSelectCategory?: (category: string) => void;
}

export const CategoryTreeView: React.FC<CategoryTreeViewProps> = ({
  articles,
  currentCategory,
  onNavigateArticle,
  onSelectCategory,
}) => {
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = { [ADMIN_CATEGORY_SCOPE_ROOT]: true };
    if (currentCategory) init[currentCategory] = true;
    return init;
  });
  const [filterQuery, setFilterQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<TreeScopeFilter>('all');

  const categoryTree = useMemo(() => {
    const index = buildCategoryIndex(articles, {
      includeAdminTaxonomy: true,
      includeGeneralTaxonomy: true,
    });
    const allNodes = new Map<string, CategoryNode>();

    const getOrCreateNode = (catName: string): CategoryNode => {
      if (!allNodes.has(catName)) {
        const entry = index.get(categoryLookupKey(catName));
        allNodes.set(catName, {
          name: catName,
          isAdministrative: Boolean(entry?.isAdministrative),
          description: entry?.description,
          adminHash: entry?.adminHash,
          hasParent: false,
          subcategories: new Map(),
          articles: [],
        });
      }
      return allNodes.get(catName)!;
    };

    for (const entry of index.values()) {
      const node = getOrCreateNode(entry.displayName);
      node.articles = [...entry.memberArticles];
      node.isAdministrative = Boolean(entry.isAdministrative);
      node.description = entry.description;
      node.adminHash = entry.adminHash;
    }

    for (const entry of index.values()) {
      const parentNode = getOrCreateNode(entry.displayName);
      for (const subKey of entry.subcategoryKeys) {
        const subEntry = index.get(subKey);
        if (subEntry && subEntry.key !== entry.key) {
          const subNode = getOrCreateNode(subEntry.displayName);
          parentNode.subcategories.set(subEntry.displayName, subNode);
          subNode.hasParent = true;
        }
      }

      const fallbackParent = CATEGORY_HIERARCHY_PARENTS[entry.displayName];
      if (fallbackParent && entry.parentNames.length === 0) {
        const mappedParent = getOrCreateNode(fallbackParent);
        mappedParent.subcategories.set(entry.displayName, parentNode);
        parentNode.hasParent = true;
      }
    }

    return Array.from(allNodes.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
    );
  }, [articles]);

  const toggleNode = (name: string) => {
    setExpandedNodes(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const expandAll = () => {
    const allExpanded: Record<string, boolean> = {};
    categoryTree.forEach(node => {
      allExpanded[node.name] = true;
      node.subcategories.forEach((_, subName) => {
        allExpanded[subName] = true;
      });
    });
    setExpandedNodes(allExpanded);
  };

  const collapseAll = () => {
    setExpandedNodes({});
  };

  const filteredTree = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const scopeFiltered = categoryTree.filter(node => {
      if (scopeFilter === 'general' && node.isAdministrative) return false;
      if (scopeFilter === 'admin' && !node.isAdministrative) return false;
      return true;
    });

    if (q) {
      return scopeFiltered.filter(
        node =>
          node.name.toLowerCase().includes(q) ||
          (node.description || '').toLowerCase().includes(q) ||
          node.articles.some(a => a.title.toLowerCase().includes(q))
      );
    }

    // Without a search query, show true root nodes so subcategories appear nested cleanly
    if (scopeFilter === 'admin') {
      return scopeFiltered.filter(node => node.name === ADMIN_CATEGORY_SCOPE_ROOT);
    }
    return scopeFiltered.filter(node => !node.hasParent);
  }, [categoryTree, filterQuery, scopeFilter]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Árvore de Categorias (CategoryTree)</span>
            <UpdateIdBadge updateId="GEW.19.C.1323.7EA" compact resource="Árvore" />
            <UpdateIdBadge updateId="GEW.19.C.1324.7EA" compact resource="Admin" />
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Navegação taxonômica hierárquica por subcategorias gerais e administrativas (desbloqueio, verificação de contas e governança).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={expandAll}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer"
          >
            Expandir tudo
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer"
          >
            Recolher tudo
          </button>
        </div>
      </div>

      {/* Scope Filter + Search Input */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div
          role="tablist"
          aria-label="Filtrar escopo da árvore de categorias"
          className="inline-flex rounded border border-slate-200 dark:border-slate-700 overflow-hidden text-xs self-start shrink-0"
        >
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'general', label: 'Gerais' },
              { id: 'admin', label: 'Administrativas' },
            ] as Array<{ id: TreeScopeFilter; label: string }>
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={scopeFilter === tab.id}
              onClick={() => setScopeFilter(tab.id)}
              className={`px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer transition-colors ${
                scopeFilter === tab.id
                  ? tab.id === 'admin'
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'bg-blue-600 text-white font-semibold'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {tab.id === 'admin' && <Shield className="w-3 h-3" />}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Filtrar por nome de categoria, subcategoria ou verbete..."
            value={filterQuery}
            onChange={e => setFilterQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Interactive Category Tree */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 font-sans text-xs">
        {filteredTree.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs">
            Nenhuma categoria encontrada para o filtro atual.
          </div>
        ) : (
          filteredTree.map(node => (
            <CategoryTreeNode
              key={node.name}
              node={node}
              isExpanded={!!expandedNodes[node.name]}
              onToggle={() => toggleNode(node.name)}
              onNavigateArticle={onNavigateArticle}
              onSelectCategory={onSelectCategory}
              isCurrent={currentCategory === node.name}
              expandedNodes={expandedNodes}
              toggleNode={toggleNode}
            />
          ))
        )}
      </div>
    </div>
  );
};

interface CategoryTreeNodeProps {
  node: CategoryNode;
  isExpanded: boolean;
  onToggle: () => void;
  onNavigateArticle: (slug: string) => void;
  onSelectCategory?: (category: string) => void;
  isCurrent?: boolean;
  expandedNodes: Record<string, boolean>;
  toggleNode: (name: string) => void;
  depth?: number;
}

const CategoryTreeNode: React.FC<CategoryTreeNodeProps> = ({
  node,
  isExpanded,
  onToggle,
  onNavigateArticle,
  onSelectCategory,
  isCurrent,
  expandedNodes,
  toggleNode,
  depth = 0,
}) => {
  const hasChildren = node.subcategories.size > 0 || node.articles.length > 0;

  return (
    <div className={`py-1.5 ${depth > 0 ? 'ml-4 pl-2 border-l border-slate-200 dark:border-slate-800' : ''}`}>
      <div className="flex items-center justify-between gap-2 group py-1 px-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <button
            type="button"
            onClick={onToggle}
            className={`p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer ${
              !hasChildren ? 'opacity-20 cursor-default' : ''
            }`}
            disabled={!hasChildren}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {node.isAdministrative ? (
            <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          ) : isExpanded ? (
            <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
          ) : (
            <Folder className="w-4 h-4 text-amber-500 shrink-0" />
          )}

          <button
            type="button"
            onClick={() => onSelectCategory?.(node.name)}
            title={node.description || `Categoria:${node.name}`}
            className={`font-medium truncate text-left cursor-pointer hover:underline ${
              isCurrent
                ? 'text-blue-700 dark:text-blue-400 font-bold'
                : node.isAdministrative
                  ? 'text-indigo-800 dark:text-indigo-300'
                  : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            Categoria:{node.name}
          </button>

          {node.adminHash && (
            <a
              href={node.adminHash}
              title="Abrir painel administrativo vinculado"
              className="text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400 shrink-0">
          {node.subcategories.size > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded border ${
                node.isAdministrative
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                  : 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
              }`}
            >
              {node.subcategories.size} subcat
            </span>
          )}
          <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {node.articles.length} páginas
          </span>
        </div>
      </div>

      {/* Expanded Children */}
      {isExpanded && (
        <div className="mt-1 space-y-1">
          {node.description && (
            <p className="ml-7 text-[11px] text-slate-500 dark:text-slate-400 leading-snug pb-0.5">
              {node.description}
            </p>
          )}

          {Array.from(node.subcategories.values())
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
            .map(sub => (
              <CategoryTreeNode
                key={sub.name}
                node={sub}
                isExpanded={!!expandedNodes[sub.name]}
                onToggle={() => toggleNode(sub.name)}
                onNavigateArticle={onNavigateArticle}
                onSelectCategory={onSelectCategory}
                expandedNodes={expandedNodes}
                toggleNode={toggleNode}
                depth={depth + 1}
              />
            ))}

          {node.articles.map(art => (
            <div
              key={art.slug}
              className="ml-6 pl-2 py-0.5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
            >
              <button
                type="button"
                onClick={() => onNavigateArticle(art.slug)}
                className="flex items-center gap-1.5 text-left truncate cursor-pointer hover:underline"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{art.title}</span>
              </button>
              <span className="text-[10px] font-mono text-slate-400 shrink-0 hidden sm:inline">
                {art.namespace === 0 ? 'Artigo' : `NS:${art.namespace}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
