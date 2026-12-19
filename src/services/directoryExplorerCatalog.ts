import type { UserSession } from '../types';
import {
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from './firestoreExplorerService';
import {
  formatMonthLabelPtBr,
  formatShortMonthLabelPtBr,
  getCurrentMonthKey,
} from './specialPagesExplorerCatalog';

export const SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH =
  'sistema/administracao/todos_os_usuarios';
export const SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH =
  'sistema/administracao/artigos_recentes';
export const SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH =
  'sistema/administracao/burocratas';

export const DIRECTORY_DEFAULT_MONTH_LIMIT = 100;

export type UserExplorerScope = 'all_users' | 'bureaucrats';

export interface UserDocumentClassification {
  classification: string;
  extension: string;
  mimeType: string;
  fileName: string;
  roleLabel: string;
}

export interface UserMonthlyBucket {
  monthKey: string; // YYYY-MM or 'unknown'
  label: string; // e.g. 'Dezembro de 2026'
  shortLabel: string; // e.g. 'Dez/2026'
  folderPath: string;
  items: UserSession[];
  totalEdits: number;
  bureaucratCount: number;
}

function getScopeFolderPath(scope: UserExplorerScope): string {
  return scope === 'bureaucrats'
    ? SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH
    : SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH;
}

function getScopeLabel(scope: UserExplorerScope): string {
  return scope === 'bureaucrats' ? 'Burocratas' : 'Todos os Usuários';
}

export function getUserMonthKey(
  user: Pick<
    UserSession,
    'lastLoginAt' | 'syncedToCloudAt' | 'totpEnrolledAt' | 'bannedAt'
  >
): string {
  const raw =
    user.lastLoginAt ||
    user.syncedToCloudAt ||
    user.totpEnrolledAt ||
    user.bannedAt;
  if (!raw) return 'unknown';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return 'unknown';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function sanitizeUserSlug(value: string): string {
  return (
    (value || 'usuario')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'usuario'
  );
}

export function classifyUserDocument(
  user: UserSession,
  scope: UserExplorerScope = 'all_users'
): UserDocumentClassification {
  const baseName = sanitizeUserSlug(user.username || user.id);

  switch (user.role) {
    case 'bureaucrat':
      return {
        classification: 'Burocrata',
        extension: '.bureaucrat.user.json',
        mimeType: 'application/x-wiki-bureaucrat+json',
        fileName: `${baseName}.bureaucrat.user.json`,
        roleLabel: 'Burocrata',
      };
    case 'sysop':
      return {
        classification:
          scope === 'bureaucrats'
            ? 'Administrador (Sysop)'
            : 'Administrador (Sysop)',
        extension: '.sysop.user.json',
        mimeType: 'application/x-wiki-sysop+json',
        fileName: `${baseName}.sysop.user.json`,
        roleLabel: 'Administrador (Sysop)',
      };
    case 'moderator':
      return {
        classification: 'Moderador',
        extension: '.mod.user.json',
        mimeType: 'application/x-wiki-moderator+json',
        fileName: `${baseName}.mod.user.json`,
        roleLabel: 'Moderador',
      };
    case 'bot':
      return {
        classification: 'Bot',
        extension: '.bot.user.json',
        mimeType: 'application/x-wiki-bot-account+json',
        fileName: `${baseName}.bot.user.json`,
        roleLabel: 'Bot',
      };
    case 'reader':
      return {
        classification: 'Leitor',
        extension: '.reader.user.json',
        mimeType: 'application/x-wiki-reader+json',
        fileName: `${baseName}.reader.user.json`,
        roleLabel: 'Leitor',
      };
    default:
      return {
        classification: 'Editor',
        extension: '.editor.user.json',
        mimeType: 'application/x-wiki-user+json',
        fileName: `${baseName}.editor.user.json`,
        roleLabel: 'Editor',
      };
  }
}

export function groupUsersByMonth(
  users: UserSession[],
  scope: UserExplorerScope = 'all_users'
): UserMonthlyBucket[] {
  const rootPath = getScopeFolderPath(scope);
  const map = new Map<string, UserMonthlyBucket>();

  for (const user of users) {
    const key = getUserMonthKey(user);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        monthKey: key,
        label: formatMonthLabelPtBr(key),
        shortLabel: formatShortMonthLabelPtBr(key),
        folderPath: `${rootPath}/${key}`,
        items: [],
        totalEdits: 0,
        bureaucratCount: 0,
      };
      map.set(key, bucket);
    }
    bucket.items.push(user);
    bucket.totalEdits += user.editCount || 0;
    if (user.role === 'bureaucrat') bucket.bureaucratCount += 1;
  }

  for (const bucket of map.values()) {
    bucket.items.sort((a, b) => {
      if (scope === 'bureaucrats') {
        if (a.role === 'bureaucrat' && b.role !== 'bureaucrat') return -1;
        if (a.role !== 'bureaucrat' && b.role === 'bureaucrat') return 1;
      }
      return (b.editCount || 0) - (a.editCount || 0) || a.username.localeCompare(b.username, 'pt-BR');
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.monthKey === 'unknown') return 1;
    if (b.monthKey === 'unknown') return -1;
    return b.monthKey.localeCompare(a.monthKey);
  });
}

export function getMonthlyLimitedUsers(
  users: UserSession[],
  requestedMonthKey?: string,
  scope: UserExplorerScope = 'all_users'
): {
  activeMonthKey: string;
  activeBucket: UserMonthlyBucket | null;
  months: UserMonthlyBucket[];
  visibleUsers: UserSession[];
  hiddenUsersCount: number;
} {
  const months = groupUsersByMonth(users, scope);
  if (months.length === 0) {
    const fallbackKey = requestedMonthKey || getCurrentMonthKey();
    return {
      activeMonthKey: fallbackKey,
      activeBucket: null,
      months: [],
      visibleUsers: [],
      hiddenUsersCount: 0,
    };
  }

  const matched =
    requestedMonthKey && months.find(m => m.monthKey === requestedMonthKey);
  const activeBucket = matched || months[0];
  const visibleUsers = activeBucket.items;
  const hiddenUsersCount = Math.max(0, users.length - visibleUsers.length);

  return {
    activeMonthKey: activeBucket.monthKey,
    activeBucket,
    months,
    visibleUsers,
    hiddenUsersCount,
  };
}

export function getUserDirectoryBreadcrumbs(
  folderPath: string,
  scope: UserExplorerScope = 'all_users'
): Array<{ label: string; path: string }> {
  const rootPath = getScopeFolderPath(scope);
  const base: Array<{ label: string; path: string }> = [
    { label: 'sistema', path: SYSTEM_ROOT_FOLDER_PATH },
    { label: 'administração', path: SYSTEM_ADMIN_FOLDER_PATH },
    { label: getScopeLabel(scope), path: rootPath },
  ];

  if (!folderPath || folderPath === rootPath) {
    return base;
  }

  if (folderPath.startsWith(`${rootPath}/`)) {
    const monthKey = folderPath.slice(rootPath.length + 1);
    return [
      ...base,
      { label: formatMonthLabelPtBr(monthKey), path: folderPath },
    ];
  }

  return base;
}

export function getRecentArticlesExplorerBreadcrumbs(
  folderPath: string
): Array<{ label: string; path: string }> {
  const base: Array<{ label: string; path: string }> = [
    { label: 'sistema', path: SYSTEM_ROOT_FOLDER_PATH },
    { label: 'administração', path: SYSTEM_ADMIN_FOLDER_PATH },
    { label: 'Artigos Recentes', path: SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH },
  ];

  if (!folderPath || folderPath === SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH) {
    return base;
  }

  if (folderPath.startsWith(`${SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH}/`)) {
    const monthKey = folderPath.slice(
      SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH.length + 1
    );
    return [
      ...base,
      { label: formatMonthLabelPtBr(monthKey), path: folderPath },
    ];
  }

  return base;
}
