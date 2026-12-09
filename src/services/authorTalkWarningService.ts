import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Article,
  Revision,
  UserPage,
  UserPageTalkPost,
  UserSession,
} from '../types';
import {
  auth,
  db,
  ensureUserPageInFirestore,
  fetchRevisionsFromFirestore,
} from '../firebase';
import {
  BotTopWarningFindingInput,
  buildArticleChangeTalkWarning,
  buildBotFindingsTalkWarning,
} from '../utils/botWarningTemplates';

export interface ResolvedArticleAuthor {
  authorUid?: string;
  authorUsername?: string;
  articleTitle?: string;
  articleUpdatedAt?: string;
}

const isPlaceholderAuthorId = (id?: string | null): boolean => {
  const clean = (id || '').trim();
  return !clean || clean === 'anon-user' || clean === 'system' || clean.startsWith('bot_');
};

function simpleHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Resolve o autor original (ou responsável principal) do artigo para envio
 * de avisos à sua página de discussão.
 */
export async function resolveArticleAuthor(params: {
  articleSlug: string;
  article?: Partial<Article> | null;
  fallbackAuthorUid?: string;
  fallbackAuthorName?: string;
}): Promise<ResolvedArticleAuthor> {
  const cleanSlug = (params.articleSlug || '').trim().replace(/\s+/g, '_');
  let articleData: Partial<Article> | null = params.article ? { ...params.article } : null;

  if (cleanSlug && (!articleData?.authorUid || !articleData?.title)) {
    try {
      const snap = await getDoc(doc(db, 'articles', cleanSlug));
      if (snap.exists()) {
        articleData = { ...(snap.data() as Partial<Article>), ...(articleData || {}) };
      }
    } catch (err) {
      console.warn('Notice: Could not inspect article doc for author resolution:', err);
    }
  }

  let authorUid =
    (!isPlaceholderAuthorId(articleData?.authorUid) ? articleData?.authorUid : undefined) ||
    (!isPlaceholderAuthorId(articleData?.createdByUid) ? articleData?.createdByUid : undefined);
  let authorUsername = articleData?.createdBy || undefined;

  // Fallback para a revisão mais antiga do artigo caso authorUid não esteja presente
  if ((!authorUid || !authorUsername) && cleanSlug) {
    try {
      const revisions: Revision[] = await fetchRevisionsFromFirestore(cleanSlug);
      if (revisions.length > 0) {
        const chronological = [...revisions].sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
        const humanCreation =
          chronological.find(r => !r.author?.isBot && !isPlaceholderAuthorId(r.author?.id)) ||
          chronological[0];

        if (humanCreation) {
          if (!authorUid && !isPlaceholderAuthorId(humanCreation.author?.id)) {
            authorUid = humanCreation.author.id;
          }
          if (!authorUsername) {
            authorUsername = humanCreation.author?.username || humanCreation.author?.name;
          }
        }
      }
    } catch (err) {
      console.warn('Notice: Could not inspect revisions for author resolution:', err);
    }
  }

  if (!authorUid && !isPlaceholderAuthorId(articleData?.lastEditedByUid)) {
    authorUid = articleData?.lastEditedByUid;
  }
  if (!authorUsername && articleData?.lastEditedBy) {
    authorUsername = articleData.lastEditedBy;
  }

  if (!authorUid && !isPlaceholderAuthorId(params.fallbackAuthorUid)) {
    authorUid = params.fallbackAuthorUid;
  }
  if (!authorUsername && params.fallbackAuthorName) {
    authorUsername = params.fallbackAuthorName;
  }

  return {
    authorUid,
    authorUsername,
    articleTitle: articleData?.title || cleanSlug.replace(/_/g, ' '),
    articleUpdatedAt: articleData?.updatedAt,
  };
}

/**
 * Localiza ou inicializa (quando permitido pelas regras) a UserPage do autor.
 */
async function findOrInitializeAuthorUserPage(
  author: ResolvedArticleAuthor
): Promise<UserPage | null> {
  const { authorUid, authorUsername } = author;
  if (!authorUid && !authorUsername) return null;

  if (authorUid) {
    const directId = authorUid.startsWith('userpage_') ? authorUid : `userpage_${authorUid}`;
    try {
      const directSnap = await getDoc(doc(db, 'user_pages', directId));
      if (directSnap.exists()) {
        return directSnap.data() as UserPage;
      }
    } catch (err) {
      console.warn('Notice: Direct user_pages lookup warning:', err);
    }

    try {
      const qByUid = query(
        collection(db, 'user_pages'),
        where('userId', '==', authorUid),
        limit(1)
      );
      const snapByUid = await getDocs(qByUid);
      if (!snapByUid.empty) {
        return snapByUid.docs[0].data() as UserPage;
      }
    } catch (err) {
      console.warn('Notice: Query user_pages by userId warning:', err);
    }
  }

  if (authorUsername) {
    try {
      const qByName = query(
        collection(db, 'user_pages'),
        where('username', '==', authorUsername),
        limit(1)
      );
      const snapByName = await getDocs(qByName);
      if (!snapByName.empty) {
        return snapByName.docs[0].data() as UserPage;
      }
    } catch (err) {
      console.warn('Notice: Query user_pages by username warning:', err);
    }
  }

  // Se o documento user_pages ainda não existir, tenta inicializar caso haja perfil em users/{uid}
  if (authorUid && !isPlaceholderAuthorId(authorUid)) {
    try {
      const userSnap = await getDoc(doc(db, 'users', authorUid));
      if (userSnap.exists()) {
        const userSession = userSnap.data() as UserSession;
        const ensured = await ensureUserPageInFirestore({
          ...userSession,
          id: userSession.id || authorUid,
          username: userSession.username || authorUsername || 'Editor',
          role: userSession.role || 'editor',
          editCount: userSession.editCount || 1,
          avatar: userSession.avatar || (userSession.username || 'ED').slice(0, 2).toUpperCase(),
        });
        return ensured.userPage;
      }

      if (auth.currentUser?.uid === authorUid) {
        const fallbackSession: UserSession = {
          id: authorUid,
          username:
            authorUsername ||
            auth.currentUser.displayName ||
            auth.currentUser.email?.split('@')[0] ||
            'Editor',
          role: 'editor',
          editCount: 1,
          avatar: (authorUsername || auth.currentUser.displayName || 'ED')
            .slice(0, 2)
            .toUpperCase(),
          email: auth.currentUser.email || undefined,
          photoURL: auth.currentUser.photoURL || undefined,
        };
        const ensured = await ensureUserPageInFirestore(fallbackSession);
        return ensured.userPage;
      }
    } catch (err) {
      console.warn('Notice: Could not initialize missing author user page:', err);
    }
  }

  return null;
}

export function shouldSkipDuplicateTalkPost(
  existingPosts: UserPageTalkPost[],
  candidate: UserPageTalkPost,
  options?: { articleUpdatedAt?: string }
): boolean {
  if (!Array.isArray(existingPosts) || existingPosts.length === 0) return false;

  if (existingPosts.some(p => p.id === candidate.id)) {
    return true;
  }

  if (
    candidate.noticeType === 'article_change' &&
    candidate.articleSlug &&
    candidate.revisionId
  ) {
    return existingPosts.some(
      p =>
        p.noticeType === 'article_change' &&
        p.articleSlug === candidate.articleSlug &&
        p.revisionId === candidate.revisionId
    );
  }

  if (candidate.noticeType === 'bot_alert' && candidate.articleSlug) {
    const articleUpdatedMs = options?.articleUpdatedAt
      ? new Date(options.articleUpdatedAt).getTime()
      : NaN;

    return existingPosts.some(p => {
      if (p.noticeType !== 'bot_alert' || p.articleSlug !== candidate.articleSlug) {
        return false;
      }
      if (p.text !== candidate.text && p.templateName !== candidate.templateName) {
        return false;
      }
      const existingMs = new Date(p.timestamp).getTime();
      if (Number.isNaN(existingMs)) return false;

      // Se o artigo foi atualizado depois do último aviso do bot, permite novo aviso
      if (!Number.isNaN(articleUpdatedMs) && articleUpdatedMs > existingMs) {
        return false;
      }

      // Caso contrário, evita spam repetido da mesma assinatura para a mesma versão
      return p.id === candidate.id || p.text === candidate.text;
    });
  }

  return false;
}

async function appendTalkWarningToAuthorPage(
  author: ResolvedArticleAuthor,
  post: UserPageTalkPost
): Promise<boolean> {
  if (!auth.currentUser) {
    return false;
  }

  const page = await findOrInitializeAuthorUserPage(author);
  if (!page || !page.id) {
    return false;
  }

  const existingPosts = Array.isArray(page.talkPosts) ? [...page.talkPosts] : [];
  if (
    shouldSkipDuplicateTalkPost(existingPosts, post, {
      articleUpdatedAt: author.articleUpdatedAt,
    })
  ) {
    return false;
  }

  existingPosts.push(post);

  try {
    await setDoc(
      doc(db, 'user_pages', page.id),
      {
        talkPosts: existingPosts,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn('Notice: Could not append warning notice to author talk page:', err);
    return false;
  }
}

/**
 * Insere automaticamente um aviso usando pré-definição {{Aviso|...}} na página
 * de discussão do autor do artigo quando ocorre uma notificação de alteração.
 */
export async function notifyArticleAuthorChangeWarning(params: {
  article?: Partial<Article> | null;
  articleSlug: string;
  articleTitle?: string;
  editorName: string;
  editorId?: string;
  changeSummary?: string;
  revisionId?: string;
  isRollback?: boolean;
  timestamp?: string;
}): Promise<boolean> {
  const cleanSlug = (params.articleSlug || '').trim().replace(/\s+/g, '_');
  if (!cleanSlug) return false;

  const author = await resolveArticleAuthor({
    articleSlug: cleanSlug,
    article: params.article,
    fallbackAuthorUid: params.editorId,
    fallbackAuthorName: params.editorName,
  });

  if (!author.authorUid && !author.authorUsername) {
    return false;
  }

  const timestamp = params.timestamp || new Date().toISOString();
  const title = params.articleTitle || author.articleTitle || cleanSlug.replace(/_/g, ' ');
  const built = buildArticleChangeTalkWarning({
    articleSlug: cleanSlug,
    articleTitle: title,
    editorName: params.editorName,
    changeSummary: params.changeSummary,
    revisionId: params.revisionId,
    isRollback: params.isRollback,
    timestamp,
  });

  const revToken = (params.revisionId || simpleHash(`${timestamp}:${params.changeSummary || ''}`))
    .replace(/[^a-zA-Z0-9_-]/g, '');

  const post: UserPageTalkPost = {
    id: `talk-change-${cleanSlug}-${revToken}`,
    authorId: params.editorId || 'system_notifications',
    authorUsername: 'Central de Notificações',
    authorTag: '#BOT',
    authorAvatar: 'NT',
    authorRole: 'bot',
    text: built.text,
    timestamp,
    noticeType: 'article_change',
    articleSlug: cleanSlug,
    articleTitle: title,
    templateName: built.templateName,
    revisionId: params.revisionId,
  };

  return appendTalkWarningToAuthorPage(author, post);
}

/**
 * Insere automaticamente um aviso usando pré-definições ({{Aviso}}, {{Sem fontes}},
 * {{Mais fontes}}, {{Revisão}}, {{Wikificação}}) na página de discussão do autor
 * do artigo quando robôs geram notificações ou detectam irregularidades.
 */
export async function notifyArticleAuthorBotWarning(params: {
  article?: Partial<Article> | null;
  articleSlug: string;
  articleTitle?: string;
  findings: BotTopWarningFindingInput[];
  timestamp?: string;
}): Promise<boolean> {
  const cleanSlug = (params.articleSlug || '').trim().replace(/\s+/g, '_');
  if (!cleanSlug || !params.findings || params.findings.length === 0) {
    return false;
  }

  const author = await resolveArticleAuthor({
    articleSlug: cleanSlug,
    article: params.article,
  });

  if (!author.authorUid && !author.authorUsername) {
    return false;
  }

  const timestamp = params.timestamp || new Date().toISOString();
  const title = params.articleTitle || author.articleTitle || cleanSlug.replace(/_/g, ' ');
  const built = buildBotFindingsTalkWarning({
    articleSlug: cleanSlug,
    articleTitle: title,
    findings: params.findings,
    timestamp,
  });

  const versionToken = simpleHash(
    `${author.articleUpdatedAt || 'v0'}|${built.dedupeSignature}`
  );
  const primaryFinding = params.findings[0];

  const post: UserPageTalkPost = {
    id: `talk-bot-${cleanSlug}-${versionToken}`,
    authorId: `bot_${primaryFinding?.botId || 'system'}`,
    authorUsername:
      params.findings.length > 1
        ? 'Sistema de Bots NotMediaWiki'
        : primaryFinding?.botName || 'WikiBot',
    authorTag: '#BOT',
    authorAvatar: 'BT',
    authorRole: 'bot',
    text: built.text,
    timestamp,
    noticeType: 'bot_alert',
    articleSlug: cleanSlug,
    articleTitle: title,
    templateName: built.templateNames.join(', '),
    botId: primaryFinding?.botId,
  };

  return appendTalkWarningToAuthorPage(author, post);
}
