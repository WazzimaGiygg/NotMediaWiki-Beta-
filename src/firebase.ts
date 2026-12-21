import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  getDoc,
  getDocFromServer,
  onSnapshot,
  query,
  limit,
  where,
  orderBy,
} from 'firebase/firestore';
import {
  firebaseConfig,
  FIRESTORE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  getFirebaseConnectionInfo,
} from './firebaseConfig';
import { buildInitialUserPageWikitext } from './utils/infoboxUser';
import { parseTitle } from './utils/namespaces';
import { extractCategoriesAndSortKeys } from './utils/wikiCategories';
import type { SpamIncidentRecord } from './extensions/antiSpamExtension';
import {
  Article,
  Revision,
  WikiEvent,
  UserSession,
  UserRole,
  SystemLog,
  LogLevel,
  HomePageMetadata,
  WikiExtension,
  AllowedDomain,
  ArbitrationCase,
  CheckUserInvestigation,
  UnblockRequest,
  DataRemovalRequest,
  EmergencyContactReport,
  UserPage,
  VpnDetectionLog,
  BlpEthicsCase,
  DirectChat,
  ChatMessage,
  UserBoxItem,
  UserPageTalkPost,
  UserDailyChecklist,
  UserMonthlyPointsLedger,
  ArticleRating,
  VoteType,
  ArticleVote,
  ArticleVoteSummary,
  UserKarmaProfile,
  UserContributionItem,
  SiteNotice,
  SiteNoticeSeverity,
  AccountTelemetrySnapshot,
  AccountVerificationRecord,
  LinkedAccountEvaluation,
  CheckUserRangeBlock,
  CheckUserAuditLog,
  CheckUserAuditAction,
  UserTotpSecretRecord,
} from './types';
import {
  extractSubnetPrefix,
  extractUserAgentFamily,
  hashTelemetryToken,
} from './utils/accountLinkEvaluator';
import {
  buildValidSiteNoticeId,
  sanitizeSiteNoticeUrl,
  sortSiteNotices,
} from './utils/siteNotice';
import { DEFAULT_EXTENSIONS } from './data/defaultExtensions';
import { api } from './api';
import {
  clearMarioRecaptchaProof,
  consumeMarioRecaptchaProof,
  ensureMarioRecaptchaVerified,
} from './services/marioRecaptcha';
import {
  clearGoogleAuthenticatorSession,
  ensureGoogleAuthenticatorVerified,
  registerGoogleAuthenticatorPersistence,
} from './services/googleAuthenticator';

// Initialize Firebase App and Firestore with the unified databaseId
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
export const auth = getAuth(app);

// Export unified connection metadata
export { app, firebaseConfig, FIRESTORE_DATABASE_ID, FIREBASE_PROJECT_ID, getFirebaseConnectionInfo, onAuthStateChanged };
export type { FirebaseUser };

// Google Auth Provider configured for popup sign-in
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Validates connection to Firestore at startup
 */
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'sync_status', 'connection_test'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore is running in offline mode.');
      return false;
    }
    return true;
  }
}
testFirestoreConnection();

/**
 * Loads the current Google Authenticator (TOTP) enrollment state for a user.
 * Secret material lives strictly in /user_totp_secrets/{uid}; /users/{uid} holds only non-secret flags.
 */
export async function fetchUserTotpStateFromFirestore(uid: string): Promise<{
  hasExistingUserDoc: boolean;
  totpEnabled: boolean;
  secretRecord: UserTotpSecretRecord | null;
}> {
  const userPath = `users/${uid}`;
  const secretPath = `user_totp_secrets/${uid}`;

  let hasExistingUserDoc = false;
  let totpEnabled = false;

  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      hasExistingUserDoc = true;
      totpEnabled = Boolean(userSnap.data()?.totpEnabled);
    }
  } catch (err) {
    console.warn(`Notice: Could not read ${userPath} during TOTP check:`, err);
  }

  try {
    const secretSnap = await getDoc(doc(db, 'user_totp_secrets', uid));
    if (secretSnap.exists()) {
      const data = secretSnap.data() as UserTotpSecretRecord;
      return {
        hasExistingUserDoc,
        totpEnabled: Boolean(data.enabled),
        secretRecord: data,
      };
    }
    return {
      hasExistingUserDoc,
      totpEnabled,
      secretRecord: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, secretPath);
  }
}

/**
 * Saves a newly enrolled TOTP secret record in /user_totp_secrets/{uid}
 * and records non-secret totpEnabled metadata on /users/{uid}.
 */
export async function saveUserTotpEnrollmentToFirestore(
  uid: string,
  record: UserTotpSecretRecord
): Promise<void> {
  const secretPath = `user_totp_secrets/${uid}`;
  try {
    await setDoc(doc(db, 'user_totp_secrets', uid), record);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, secretPath);
  }

  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        totpEnabled: true,
        totpEnrolledAt: record.enrolledAt,
        syncedToCloudAt: record.updatedAt,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn(`Notice: Could not update non-secret totpEnabled flag on users/${uid}:`, err);
  }
}

/**
 * Updates lastVerifiedAt / remaining single-use backupCodeHashes in /user_totp_secrets/{uid}.
 */
export async function updateUserTotpVerificationInFirestore(
  uid: string,
  record: UserTotpSecretRecord
): Promise<void> {
  const secretPath = `user_totp_secrets/${uid}`;
  try {
    await setDoc(doc(db, 'user_totp_secrets', uid), record);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, secretPath);
  }
}

/**
 * Deletes TOTP secret record from /user_totp_secrets/{uid} (owner or admin reset)
 * and clears non-secret totpEnabled flag on /users/{uid}.
 */
export async function deleteUserTotpEnrollmentFromFirestore(uid: string): Promise<void> {
  const secretPath = `user_totp_secrets/${uid}`;
  try {
    await deleteDoc(doc(db, 'user_totp_secrets', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, secretPath);
  }

  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        totpEnabled: false,
        syncedToCloudAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn(`Notice: Could not clear totpEnabled flag on users/${uid}:`, err);
  }
}

registerGoogleAuthenticatorPersistence({
  loadTotpState: fetchUserTotpStateFromFirestore,
  saveTotpEnrollment: saveUserTotpEnrollmentToFirestore,
  updateTotpVerification: updateUserTotpVerificationInFirestore,
  deleteTotpEnrollment: deleteUserTotpEnrollmentFromFirestore,
});

/**
 * Synchronizes an authenticated Firebase Google user to a NotMediaWiki UserSession
 * and persists the profile in Firestore /users/{uid}
 */
export async function syncFirebaseUserToSession(fbUser: FirebaseUser): Promise<UserSession> {
  const pathUsers = 'users';
  const userRef = doc(db, pathUsers, fbUser.uid);
  let role: UserRole = 'editor';
  let editCount = 1;
  let isBanned = false;
  let banReason = '';
  let bannedAt = '';

  let userTag = '';
  let discriminator = '';
  let userPageSlug = '';
  let totpEnabled = false;
  let totpEnrolledAt = '';

  const userEmailLower = (fbUser.email || '').toLowerCase().trim();
  const isBureaucrat =
    userEmailLower === 'mafersao1100@gmail.com' ||
    userEmailLower === 'pedrohenriquecardonaperes@gmail.com' ||
    userEmailLower === 'pedrohenriquecaronaperes@gmail.com';

  let hasExistingDoc = false;
  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      hasExistingDoc = true;
      const existingData = existingSnap.data();
      role = isBureaucrat ? 'bureaucrat' : ((existingData.role as UserRole) || 'editor');
      editCount = existingData.editCount || 1;
      isBanned = !!existingData.isBanned;
      banReason = existingData.banReason || '';
      bannedAt = existingData.bannedAt || '';
      userTag = existingData.userTag || '';
      discriminator = existingData.discriminator || '';
      userPageSlug = existingData.userPageSlug || '';
      totpEnabled = Boolean(existingData.totpEnabled);
      totpEnrolledAt = existingData.totpEnrolledAt || '';
    } else {
      role = isBureaucrat ? 'bureaucrat' : 'editor';
    }
  } catch (e) {
    console.warn('Could not read existing user doc from Firestore:', e);
    role = isBureaucrat ? 'bureaucrat' : 'editor';
  }

  if (!totpEnabled && auth.currentUser?.uid === fbUser.uid) {
    try {
      const totpSnap = await getDoc(doc(db, 'user_totp_secrets', fbUser.uid));
      if (totpSnap.exists() && Boolean(totpSnap.data()?.enabled)) {
        totpEnabled = true;
        totpEnrolledAt = totpSnap.data()?.enrolledAt || totpEnrolledAt || '';
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Determine deterministic tag if not yet assigned
  if (!userTag) {
    if (fbUser.email?.includes('mafersao1100')) {
      userTag = '#1100';
    } else {
      const numPart = fbUser.email?.match(/\d+/g)?.join('') || '';
      if (numPart.length >= 2) {
        userTag = `#${numPart.substring(0, 4).padStart(4, '0')}`;
      } else {
        const hashVal = Math.abs(fbUser.uid.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 0)) % 9999 + 1;
        userTag = `#${hashVal.toString().padStart(4, '0')}`;
      }
    }
    discriminator = userTag.replace('#', '');
  }

  const username = fbUser.displayName || fbUser.email?.split('@')[0] || 'Wikipedian';
  userPageSlug = `Usuário:${username}${userTag}`;

  const userProfile: UserSession = {
    id: fbUser.uid,
    username,
    userTag,
    discriminator,
    userPageSlug,
    role,
    editCount,
    avatar: (fbUser.displayName || fbUser.email?.split('@')[0] || 'G').substring(0, 2).toUpperCase(),
    email: fbUser.email || undefined,
    isBanned,
    banReason: banReason || undefined,
    bannedAt: bannedAt || undefined,
    isGoogleUser: true,
    photoURL: fbUser.photoURL || undefined,
    provider: 'google.com',
    lastLoginAt: new Date().toISOString(),
    syncedToCloudAt: new Date().toISOString(),
    totpEnabled,
    totpEnrolledAt: totpEnrolledAt || undefined,
  };

  // Sync/persist user profile to Firestore /users/{uid}.
  // On existing docs for non-admins, omit protected fields (role, isBanned, isBot) so Firestore update rules stay satisfied.
  try {
    const profilePayload: Record<string, any> = {
      uid: fbUser.uid,
      displayName: userProfile.username,
      userTag: userProfile.userTag,
      discriminator: userProfile.discriminator,
      userPageSlug: userProfile.userPageSlug,
      email: fbUser.email || '',
      photoURL: fbUser.photoURL || '',
      editCount: userProfile.editCount,
      provider: 'google.com',
      isGoogleUser: true,
      lastLoginAt: userProfile.lastLoginAt,
      syncedToCloudAt: userProfile.syncedToCloudAt,
      ...(totpEnabled ? { totpEnabled: true } : !hasExistingDoc ? { totpEnabled: false } : {}),
      ...(totpEnrolledAt ? { totpEnrolledAt } : {}),
    };
    if (!hasExistingDoc || isBureaucrat) {
      profilePayload.role = userProfile.role;
      profilePayload.isBanned = userProfile.isBanned;
      if (!hasExistingDoc) {
        profilePayload.banReason = userProfile.banReason || '';
        profilePayload.bannedAt = userProfile.bannedAt || '';
      }
    }
    await setDoc(userRef, profilePayload, { merge: true });
  } catch (dbErr) {
    console.warn('User profile sync to Firestore error:', dbErr);
  }

  // Automatically verify and create the personal user page + welcome talk post in Firestore
  try {
    const ensured = await ensureUserPageInFirestore(userProfile);
    userProfile.userTag = ensured.user.userTag;
    userProfile.discriminator = ensured.user.discriminator;
    userProfile.userPageSlug = ensured.user.userPageSlug;
  } catch (pageErr) {
    console.warn('Could not auto-create personal user page:', pageErr);
  }

  // Save last logged in Google user email in localStorage for quick login One Tap
  try {
    if (fbUser.email) {
      localStorage.setItem('notmediawiki_last_google_email', fbUser.email);
      localStorage.setItem('notmediawiki_last_google_name', userProfile.username);
      if (fbUser.photoURL) {
        localStorage.setItem('notmediawiki_last_google_photo', fbUser.photoURL);
      }
    }
  } catch {}

  // Persist anonymized session telemetry for automated CheckUser correlation
  recordAccountTelemetryToFirestore(userProfile).catch(() => {});

  return userProfile;
}

/**
 * Resolves the active authenticated Firebase user directly from /users/{uid}.
 * If the Firestore profile does not exist yet, creates it via syncFirebaseUserToSession.
 */
export async function resolveCurrentFirestoreUser(fbUser: FirebaseUser): Promise<UserSession> {
  const email = fbUser.email || '';
  const emailLower = email.toLowerCase().trim();
  const isBureaucrat =
    emailLower === 'mafersao1100@gmail.com' ||
    emailLower === 'pedrohenriquecardonaperes@gmail.com' ||
    emailLower === 'pedrohenriquecaronaperes@gmail.com';

  try {
    const userRef = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      const data = snap.data();
      const username = data.displayName || data.username || fbUser.displayName || email.split('@')[0] || 'Wikipedian';
      const userTag =
        data.userTag ||
        `#${Math.abs(fbUser.uid.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 0) % 9999 + 1)
          .toString()
          .padStart(4, '0')}`;
      const resolvedRole: UserRole = isBureaucrat ? 'bureaucrat' : ((data.role as UserRole) || 'editor');

      // Upgrade bureaucrat doc if needed (bureaucrat passes isAdmin rule)
      if (isBureaucrat && data.role !== 'bureaucrat') {
        await setDoc(userRef, { role: 'bureaucrat', syncedToCloudAt: new Date().toISOString() }, { merge: true }).catch(() => {});
      }

      const resolvedUser: UserSession = {
        id: fbUser.uid,
        username,
        userTag,
        discriminator: data.discriminator || userTag.replace('#', ''),
        userPageSlug: data.userPageSlug || `Usuário:${username}${userTag}`,
        role: resolvedRole,
        editCount: data.editCount || 0,
        karma: data.karma !== undefined ? data.karma : (data.editCount || 0) * 5 + 10,
        positiveVotesReceived: data.positiveVotesReceived || 0,
        negativeVotesReceived: data.negativeVotesReceived || 0,
        avatar: (username || 'U').substring(0, 2).toUpperCase(),
        email: data.email || email || undefined,
        bio: data.bio || undefined,
        location: data.location || undefined,
        isBanned: !!data.isBanned,
        banReason: data.banReason || undefined,
        bannedAt: data.bannedAt || undefined,
        isGoogleUser: true,
        photoURL: data.photoURL || fbUser.photoURL || undefined,
        provider: data.provider || 'google.com',
        lastLoginAt: data.lastLoginAt || undefined,
        syncedToCloudAt: data.syncedToCloudAt || undefined,
        totpEnabled: Boolean(data.totpEnabled),
        totpEnrolledAt: data.totpEnrolledAt || undefined,
      };

      // Guarantee personal user page and welcome talk post exist on login
      try {
        const userPageRef = doc(db, 'user_pages', `userpage_${fbUser.uid}`);
        const pageSnap = await getDoc(userPageRef);
        const pageData = pageSnap.exists() ? (pageSnap.data() as Partial<UserPage>) : null;
        if (!pageData || !Array.isArray(pageData.talkPosts) || pageData.talkPosts.length === 0) {
          const ensured = await ensureUserPageInFirestore(resolvedUser);
          resolvedUser.userTag = ensured.user.userTag;
          resolvedUser.discriminator = ensured.user.discriminator;
          resolvedUser.userPageSlug = ensured.user.userPageSlug;
        }
      } catch (pageErr) {
        console.warn('Notice: Could not verify user talk page welcome message:', pageErr);
      }

      recordAccountTelemetryToFirestore(resolvedUser).catch(() => {});

      return resolvedUser;
    }

    // Profile document does not exist yet: provision /users/{uid} and /user_pages
    return await syncFirebaseUserToSession(fbUser);
  } catch (err) {
    console.warn('Notice: Could not resolve user from Firestore, attempting session sync fallback:', err);
    const username = fbUser.displayName || email.split('@')[0] || 'Wikipedian';
    return {
      id: fbUser.uid,
      username,
      role: isBureaucrat ? 'bureaucrat' : 'editor',
      editCount: 1,
      avatar: username.substring(0, 2).toUpperCase(),
      email: email || undefined,
      isGoogleUser: true,
      photoURL: fbUser.photoURL || undefined,
      provider: 'google.com',
    };
  }
}

/**
 * Logs in with Google using popup, preserves role/ban state from Firestore,
 * and synchronizes user profile to Firestore
 */
export async function loginWithGoogle(): Promise<UserSession> {
  const recaptchaOk = await ensureMarioRecaptchaVerified();
  if (!recaptchaOk) {
    const cancelErr = new Error(
      'Verificação Super Mario reCAPTCHA obrigatória antes do login.'
    ) as Error & { code?: string };
    cancelErr.code = 'auth/recaptcha-cancelled';
    throw cancelErr;
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const totpOk = await ensureGoogleAuthenticatorVerified({
      uid: cred.user.uid,
      email: cred.user.email,
      displayName: cred.user.displayName,
    });
    if (!totpOk) {
      clearGoogleAuthenticatorSession();
      clearMarioRecaptchaProof();
      await signOut(auth).catch(() => {});
      const totpErr = new Error(
        'Autenticação em duas etapas com o Google Autenticador obrigatória para entrar no site.'
      ) as Error & { code?: string };
      totpErr.code = 'auth/totp-cancelled';
      throw totpErr;
    }

    const session = await syncFirebaseUserToSession(cred.user);
    consumeMarioRecaptchaProof();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('notmediawiki:admin-login', { detail: { user: session } }));
    }
    return session;
  } catch (err) {
    if ((err as any)?.code !== 'auth/totp-cancelled') {
      console.error('Google Sign-In Error:', err);
    }
    throw err;
  }
}

/**
 * Logs in with Google using an ID Token (e.g. from Google One Tap / Identity Services),
 * connects with Firebase and synchronizes user profile to Firestore
 */
export async function loginWithGoogleCredential(idToken: string): Promise<UserSession> {
  try {
    const credential = GoogleAuthProvider.credential(idToken);
    const cred = await signInWithCredential(auth, credential);
    const totpOk = await ensureGoogleAuthenticatorVerified({
      uid: cred.user.uid,
      email: cred.user.email,
      displayName: cred.user.displayName,
    });
    if (!totpOk) {
      clearGoogleAuthenticatorSession();
      await signOut(auth).catch(() => {});
      const totpErr = new Error(
        'Autenticação em duas etapas com o Google Autenticador obrigatória para entrar no site.'
      ) as Error & { code?: string };
      totpErr.code = 'auth/totp-cancelled';
      throw totpErr;
    }

    const session = await syncFirebaseUserToSession(cred.user);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('notmediawiki:admin-login', { detail: { user: session } }));
    }
    return session;
  } catch (err) {
    if ((err as any)?.code !== 'auth/totp-cancelled') {
      console.error('Google Credential Sign-In Error:', err);
    }
    throw err;
  }
}


/**
 * Fetches all user accounts stored in Firestore /users
 */
export async function fetchUsersFromFirestore(): Promise<UserSession[]> {
  const pathUsers = 'users';
  try {
    const querySnap = await getDocs(collection(db, pathUsers));
    const users: UserSession[] = [];
    querySnap.forEach(docSnap => {
      const data = docSnap.data();
      const isGoogle = data.provider === 'google.com' || !!data.isGoogleUser || (!!data.email && data.email.includes('@'));
      const username = data.displayName || data.username || docSnap.id;
      const userTag = data.userTag || `#${Math.abs(docSnap.id.split('').reduce((acc: number, c: string) => acc * 31 + c.charCodeAt(0), 0) % 9999 + 1).toString().padStart(4, '0')}`;
      users.push({
        id: docSnap.id,
        username,
        userTag,
        discriminator: data.discriminator || userTag.replace('#', ''),
        userPageSlug: data.userPageSlug || `Usuário:${username}${userTag}`,
        role: (data.role as UserRole) || 'editor',
        editCount: data.editCount || 0,
        karma: data.karma !== undefined ? data.karma : ((data.editCount || 0) * 5 + 10),
        positiveVotesReceived: data.positiveVotesReceived || 0,
        negativeVotesReceived: data.negativeVotesReceived || 0,
        avatar: (data.displayName || data.username || 'U').substring(0, 2).toUpperCase(),
        email: data.email || undefined,
        bio: data.bio || undefined,
        location: data.location || undefined,
        isBanned: !!data.isBanned,
        banReason: data.banReason || undefined,
        bannedAt: data.bannedAt || undefined,
        isGoogleUser: isGoogle,
        photoURL: data.photoURL || undefined,
        provider: data.provider || (isGoogle ? 'google.com' : undefined),
        lastLoginAt: data.lastLoginAt || undefined,
        syncedToCloudAt: data.syncedToCloudAt || undefined,
        totpEnabled: Boolean(data.totpEnabled),
        totpEnrolledAt: data.totpEnrolledAt || undefined,
      });
    });
    return users;
  } catch (err) {
    console.warn('Notice: Error fetching users from Firestore:', err);
    return [];
  }
}

/**
 * Deletes a user profile document directly from Firestore
 */
export async function deleteUserFromFirestore(userId: string): Promise<boolean> {
  const pathUsers = 'users';
  try {
    await deleteDoc(doc(db, pathUsers, userId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${pathUsers}/${userId}`);
  }
}

/**
 * Synchronizes users strictly with Firebase Firestore as the Single Source of Truth:
 * Pulls all genuine registered users from Firestore /users and keeps CentralAuth in sync.
 * Non-registered users are not propagated to the database.
 */
export async function syncAllUsersWithFirestore(): Promise<{
  pushed: number;
  pulled: number;
  users: UserSession[];
}> {
  // 1. Pull all genuinely registered users from Firestore
  const cloudUsers = await fetchUsersFromFirestore();

  // 2. Synchronize all Firestore users with local server session
  let pulledCount = 0;
  for (const cloudUser of cloudUsers) {
    try {
      await api.upsertUser(cloudUser);
      pulledCount++;
    } catch (err) {
      console.warn(`Error upserting cloud user ${cloudUser.id} locally:`, err);
    }
  }

  return {
    pushed: 0,
    pulled: pulledCount,
    users: cloudUsers,
  };
}

/**
 * Logs out the current Google user
 */
export async function logoutGoogle(): Promise<void> {
  clearMarioRecaptchaProof();
  clearGoogleAuthenticatorSession();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('notmediawiki:admin-logout'));
  }
  await signOut(auth);
}

/**
 * Synchronizes local MediaWiki articles, revisions, users, and general metadata to Firebase Firestore
 */
export async function syncMediaWikiToFirestore(data: {
  articles: Article[];
  revisions: Revision[];
  events: WikiEvent[];
  users?: UserSession[];
  username?: string;
}): Promise<{
  syncedArticles: number;
  syncedRevisions: number;
  syncedEvents: number;
  syncedUsers: number;
  syncedAt: string;
}> {
  const pathArticles = 'articles';
  const pathRevisions = 'revisions';
  const pathEvents = 'wiki_events';
  const pathUsers = 'users';
  const pathMetadata = 'wiki_metadata';
  const pathSync = 'sync_status';
  const syncedAt = new Date().toISOString();

  let articleCount = 0;
  let revisionCount = 0;
  let eventCount = 0;
  let userCount = 0;

  // 1. Sync Articles to /articles/{articleSlug}
  for (const article of data.articles) {
    try {
      const articleRef = doc(db, pathArticles, article.slug);
      await setDoc(articleRef, {
        slug: article.slug,
        title: article.title,
        namespace: article.namespace,
        wikitext: article.wikitext,
        summary: article.summary,
        latestRevisionId: article.latestRevisionId,
        createdAt: article.createdAt,
        updatedAt: article.updatedAt,
        categories: article.categories || [],
        views: article.views || 0,
        isProtected: !!article.isProtected,
        syncedToCloudAt: syncedAt,
      }, { merge: true });
      articleCount++;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${pathArticles}/${article.slug}`);
    }
  }

  // 2. Sync Revisions to /revisions/{revisionId}
  for (const rev of data.revisions) {
    try {
      const revRef = doc(db, pathRevisions, rev.id);
      await setDoc(revRef, {
        id: rev.id,
        articleSlug: rev.articleSlug,
        parentRevisionId: rev.parentRevisionId || null,
        wikitext: rev.wikitext,
        comment: rev.comment || '',
        author: rev.author,
        timestamp: rev.timestamp,
        sha256: rev.sha256,
        byteSize: rev.byteSize,
        isMinor: !!rev.isMinor,
        syncedToCloudAt: syncedAt,
      }, { merge: true });
      revisionCount++;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${pathRevisions}/${rev.id}`);
    }
  }

  // 3. Sync Events to /wiki_events/{eventId}
  for (const evt of data.events) {
    try {
      const evtRef = doc(db, pathEvents, evt.id);
      await setDoc(evtRef, {
        id: evt.id,
        page_title: evt.page_title,
        page_namespace: evt.page_namespace,
        rev_id: evt.rev_id,
        rev_timestamp: evt.rev_timestamp,
        rev_sha1: evt.rev_sha1,
        rev_minor_edit: !!evt.rev_minor_edit,
        rev_len: evt.rev_len,
        user_text: evt.user_text,
        comment: evt.comment || '',
        type: evt.type,
        database: evt.database || 'enwiki',
        syncedToCloudAt: syncedAt,
      }, { merge: true });
      eventCount++;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${pathEvents}/${evt.id}`);
    }
  }

  // 4. Sync Users to /users/{userId}
  if (data.users && data.users.length > 0) {
    for (const usr of data.users) {
      try {
        const usrRef = doc(db, pathUsers, usr.id);
        await setDoc(usrRef, {
          uid: usr.id,
          displayName: usr.username,
          role: usr.role,
          editCount: usr.editCount,
          isBanned: !!usr.isBanned,
          banReason: usr.banReason || '',
          bannedAt: usr.bannedAt || '',
          email: usr.email || '',
          syncedToCloudAt: syncedAt,
        }, { merge: true });
        userCount++;
      } catch (err) {
        console.warn(`Error syncing user ${usr.id}:`, err);
      }
    }
  }

  // 5. Sync General Information & Metadata to /wiki_metadata/general_info
  try {
    const metaRef = doc(db, pathMetadata, 'general_info');
    await setDoc(metaRef, {
      id: 'general_info',
      platform: 'MediaWiki Node.js Microservices Platform',
      totalArticles: articleCount,
      totalRevisions: revisionCount,
      totalEdits: revisionCount,
      activeUsers: userCount > 0 ? userCount : 5,
      engineVersion: 'MediaWiki-Node-v2.0 (Vector 2026)',
      firestoreDatabaseId: FIRESTORE_DATABASE_ID,
      projectId: FIREBASE_PROJECT_ID,
      updatedAt: syncedAt,
    });
  } catch (err) {
    console.warn('Error syncing wiki_metadata to Firestore:', err);
  }

  // 6. Update Sync Status Metadata Document
  try {
    const statusRef = doc(db, pathSync, 'current');
    await setDoc(statusRef, {
      status: 'synchronized',
      lastSyncedAt: syncedAt,
      articlesCount: articleCount,
      revisionsCount: revisionCount,
      eventsCount: eventCount,
      usersCount: userCount,
      syncedBy: data.username || 'SystemSyncService',
      databaseId: FIRESTORE_DATABASE_ID,
      projectId: FIREBASE_PROJECT_ID,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${pathSync}/current`);
  }

  return {
    syncedArticles: articleCount,
    syncedRevisions: revisionCount,
    syncedEvents: eventCount,
    syncedUsers: userCount,
    syncedAt,
  };
}

/**
 * Fetches current sync stats and cloud document counts directly from Firestore
 */
export async function getFirestoreSyncInfo(): Promise<{
  connected: boolean;
  statusDoc: any | null;
  generalInfo: any | null;
  articlesCount: number;
  revisionsCount: number;
  eventsCount: number;
  usersCount: number;
  arbitrationCount: number;
  checkUserCount: number;
  unblockCount: number;
  dataRemovalCount: number;
  emergencyCount: number;
  complianceCount: number;
  domainsCount: number;
  extensionsCount: number;
  logsCount: number;
}> {
  const pathArticles = 'articles';
  const pathRevisions = 'revisions';
  const pathEvents = 'wiki_events';
  const pathUsers = 'users';
  const pathMetadata = 'wiki_metadata';
  const pathSync = 'sync_status';
  const pathArb = 'arbitration_cases';
  const pathCU = 'checkuser_investigations';
  const pathUnblock = 'unblock_requests';
  const pathRemovals = 'data_removals';
  const pathEmergency = 'emergency_reports';
  const pathCompliance = 'compliance_records';
  const pathDomains = 'allowed_domains';
  const pathExtensions = 'extensions';
  const pathLogs = 'system_logs';

  try {
    const [
      statusRes,
      metaRes,
      articlesRes,
      revisionsRes,
      eventsRes,
      usersRes,
      arbRes,
      cuRes,
      unblockRes,
      removalsRes,
      emergencyRes,
      complianceRes,
      domainsRes,
      extensionsRes,
      logsRes,
    ] = await Promise.allSettled([
      getDoc(doc(db, pathSync, 'current')),
      getDoc(doc(db, pathMetadata, 'general_info')),
      getDocs(query(collection(db, pathArticles), limit(100))),
      getDocs(query(collection(db, pathRevisions), limit(100))),
      getDocs(query(collection(db, pathEvents), limit(100))),
      getDocs(query(collection(db, pathUsers), limit(100))),
      getDocs(query(collection(db, pathArb), limit(100))),
      getDocs(query(collection(db, pathCU), limit(100))),
      getDocs(query(collection(db, pathUnblock), limit(100))),
      getDocs(query(collection(db, pathRemovals), limit(100))),
      getDocs(query(collection(db, pathEmergency), limit(100))),
      getDocs(query(collection(db, pathCompliance), limit(100))),
      getDocs(query(collection(db, pathDomains), limit(100))),
      getDocs(query(collection(db, pathExtensions), limit(100))),
      getDocs(query(collection(db, pathLogs), limit(100))),
    ]);

    const statusSnap = statusRes.status === 'fulfilled' ? statusRes.value : null;
    const metaSnap = metaRes.status === 'fulfilled' ? metaRes.value : null;
    const articlesSnap = articlesRes.status === 'fulfilled' ? articlesRes.value : null;
    const revisionsSnap = revisionsRes.status === 'fulfilled' ? revisionsRes.value : null;
    const eventsSnap = eventsRes.status === 'fulfilled' ? eventsRes.value : null;
    const usersSnap = usersRes.status === 'fulfilled' ? usersRes.value : null;
    const arbSnap = arbRes.status === 'fulfilled' ? arbRes.value : null;
    const cuSnap = cuRes.status === 'fulfilled' ? cuRes.value : null;
    const unblockSnap = unblockRes.status === 'fulfilled' ? unblockRes.value : null;
    const removalsSnap = removalsRes.status === 'fulfilled' ? removalsRes.value : null;
    const emergencySnap = emergencyRes.status === 'fulfilled' ? emergencyRes.value : null;
    const complianceSnap = complianceRes.status === 'fulfilled' ? complianceRes.value : null;
    const domainsSnap = domainsRes.status === 'fulfilled' ? domainsRes.value : null;
    const extensionsSnap = extensionsRes.status === 'fulfilled' ? extensionsRes.value : null;
    const logsSnap = logsRes.status === 'fulfilled' ? logsRes.value : null;

    return {
      connected: true,
      statusDoc: statusSnap?.exists() ? statusSnap.data() : null,
      generalInfo: metaSnap?.exists() ? metaSnap.data() : null,
      articlesCount: articlesSnap ? articlesSnap.size : 0,
      revisionsCount: revisionsSnap ? revisionsSnap.size : 0,
      eventsCount: eventsSnap ? eventsSnap.size : 0,
      usersCount: usersSnap ? usersSnap.size : 0,
      arbitrationCount: arbSnap ? arbSnap.size : 0,
      checkUserCount: cuSnap ? cuSnap.size : 0,
      unblockCount: unblockSnap ? unblockSnap.size : 0,
      dataRemovalCount: removalsSnap ? removalsSnap.size : 0,
      emergencyCount: emergencySnap ? emergencySnap.size : 0,
      complianceCount: complianceSnap ? complianceSnap.size : 0,
      domainsCount: domainsSnap ? domainsSnap.size : 0,
      extensionsCount: extensionsSnap ? extensionsSnap.size : 0,
      logsCount: logsSnap ? logsSnap.size : 0,
    };
  } catch (error) {
    console.warn('Notice: Firestore sync info read:', error);
    return {
      connected: false,
      statusDoc: null,
      generalInfo: null,
      articlesCount: 0,
      revisionsCount: 0,
      eventsCount: 0,
      usersCount: 0,
      arbitrationCount: 0,
      checkUserCount: 0,
      unblockCount: 0,
      dataRemovalCount: 0,
      emergencyCount: 0,
      complianceCount: 0,
      domainsCount: 0,
      extensionsCount: 0,
      logsCount: 0,
    };
  }
}

/**
 * Sets up a live real-time snapshot listener on Firestore articles
 */
export function subscribeToFirestoreArticles(
  onUpdate: (articles: Article[]) => void,
  onError?: (err: any) => void
) {
  const path = 'articles';
  return onSnapshot(
    collection(db, path),
    snapshot => {
      const articles: Article[] = [];
      snapshot.forEach(docSnap => {
        articles.push(docSnap.data() as Article);
      });
      onUpdate(articles);
    },
    error => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

/**
 * Sets up a live real-time snapshot listener on a single Firestore article document
 */
export function subscribeToFirestoreArticle(
  slug: string,
  onUpdate: (article: Article) => void,
  onError?: (err: any) => void
) {
  const cleanSlug = slug.trim().replace(/\s+/g, '_');
  const path = `articles/${cleanSlug}`;
  return onSnapshot(
    doc(db, 'articles', cleanSlug),
    docSnap => {
      if (docSnap.exists()) {
        const article = docSnap.data() as Article;
        onUpdate(article);
      }
    },
    error => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

/**
 * Helper to compute SHA-256 for revisions
 */
async function computeHash(content: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const msgBuffer = new TextEncoder().encode(content);
      const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // fallback below
  }
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    hash = ((hash << 5) - hash) + content.charCodeAt(i);
    hash |= 0;
  }
  return 'sha256-' + Math.abs(hash).toString(16).padStart(16, '0') + Date.now().toString(16);
}

/**
 * Fetches all synchronized articles directly from Firestore
 */
export async function fetchArticlesFromFirestore(namespace?: number): Promise<Article[]> {
  const path = 'articles';
  try {
    const snap = await getDocs(collection(db, path));
    const articles: Article[] = [];
    snap.forEach(docSnap => {
      const data = docSnap.data() as Article;
      const inferredNs =
        typeof data.namespace === 'number'
          ? data.namespace
          : parseTitle(data.title || data.slug || docSnap.id).namespaceId;
      const parsedNs = parseTitle(data.title || data.slug || docSnap.id).namespaceId;
      if (namespace === undefined || inferredNs === namespace || (namespace === 10 && parsedNs === 10)) {
        articles.push({
          ...data,
          namespace: typeof data.namespace === 'number' ? data.namespace : inferredNs,
        });
      }
    });
    return articles;
  } catch (err) {
    console.warn('Error fetching articles from Firestore:', err);
    return [];
  }
}

/**
 * Fetches a single article by canonical slug directly from Firestore
 */
export async function fetchArticleFromFirestore(slug: string): Promise<Article | null> {
  const path = 'articles';
  try {
    const snap = await getDoc(doc(db, path, slug));
    if (snap.exists()) {
      return snap.data() as Article;
    }
    return null;
  } catch (err) {
    console.warn(`Error fetching article ${slug} from Firestore:`, err);
    return null;
  }
}

/**
 * Fetches revisions for an article directly from Firestore
 */
export async function fetchRevisionsFromFirestore(slug: string): Promise<Revision[]> {
  const path = 'revisions';
  try {
    const q = query(collection(db, path), where('articleSlug', '==', slug), limit(50));
    const snap = await getDocs(q);
    const revs: Revision[] = [];
    snap.forEach(docSnap => {
      revs.push(docSnap.data() as Revision);
    });
    // Sort descending by timestamp
    return revs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (err) {
    console.warn(`Error fetching revisions for ${slug} from Firestore:`, err);
    return [];
  }
}

/**
 * Fetches a single revision by revision ID directly from Firestore.
 * Checks document ID, revisions.id field, and wiki_events fallback.
 */
export async function fetchRevisionByIdFromFirestore(revId: string): Promise<Revision | null> {
  const cleanId = (revId || '').trim();
  if (!cleanId) return null;

  try {
    const directSnap = await getDoc(doc(db, 'revisions', cleanId));
    if (directSnap.exists()) {
      const data = directSnap.data() as Revision;
      return { ...data, id: data.id || directSnap.id };
    }

    const idQuery = query(collection(db, 'revisions'), where('id', '==', cleanId), limit(1));
    const idSnap = await getDocs(idQuery);
    let found: Revision | null = null;
    idSnap.forEach(docSnap => {
      if (!found) {
        const data = docSnap.data() as Revision;
        found = { ...data, id: data.id || docSnap.id };
      }
    });
    if (found) return found;

    // Fallback via wiki_events rev_id -> article revisions lookup
    const eventQuery = query(collection(db, 'wiki_events'), where('rev_id', '==', cleanId), limit(1));
    const eventSnap = await getDocs(eventQuery);
    let pageTitle = '';
    eventSnap.forEach(docSnap => {
      if (!pageTitle) {
        const data = docSnap.data() as { page_title?: string };
        pageTitle = (data.page_title || '').trim();
      }
    });
    if (pageTitle) {
      const slugRevs = await fetchRevisionsFromFirestore(pageTitle.replace(/\s+/g, '_'));
      const exactRev = slugRevs.find(r => r.id === cleanId);
      if (exactRev) return exactRev;
    }

    return null;
  } catch (err) {
    console.warn(`Error fetching revision ${cleanId} from Firestore:`, err);
    return null;
  }
}

/**
 * Fetches all contributions (revisions + wiki_events + fallback articles) by a user from Firestore
 */
export async function fetchUserContributionsFromFirestore(
  targetUser: Pick<UserSession, 'id' | 'username' | 'userTag'>
): Promise<UserContributionItem[]> {
  const byKey = new Map<string, UserContributionItem>();
  const cleanName = (targetUser.username || '').trim();
  const nameWithTag = targetUser.userTag ? `${cleanName}${targetUser.userTag}` : cleanName;
  const candidateNames = new Set(
    [cleanName, nameWithTag, targetUser.id]
      .map(s => (s || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const upsert = (item: UserContributionItem) => {
    const key = item.revisionId
      ? `rev:${item.revisionId}`
      : `art:${item.articleSlug}:${item.timestamp.slice(0, 16)}`;
    const existing = byKey.get(key);
    if (!existing || (existing.source !== 'revision' && item.source === 'revision')) {
      byKey.set(key, item);
    }
  };

  try {
    const revQueries = [
      query(collection(db, 'revisions'), where('authorUid', '==', targetUser.id), limit(100)),
      query(collection(db, 'revisions'), where('author.id', '==', targetUser.id), limit(100)),
      ...(cleanName
        ? [query(collection(db, 'revisions'), where('author.name', '==', cleanName), limit(100))]
        : []),
    ];

    const revResults = await Promise.allSettled(revQueries.map(q => getDocs(q)));
    for (const res of revResults) {
      if (res.status !== 'fulfilled') continue;
      res.value.forEach(docSnap => {
        const d = docSnap.data() as Revision & { authorUid?: string };
        const parsed = parseTitle(d.articleSlug || '');
        upsert({
          id: docSnap.id,
          revisionId: d.id || docSnap.id,
          articleSlug: d.articleSlug || '',
          articleTitle: (d.articleSlug || '').replace(/_/g, ' '),
          namespace: parsed.namespaceId,
          comment: d.comment || '',
          timestamp: d.timestamp || new Date().toISOString(),
          byteSize: Number(d.byteSize || (d.wikitext ? d.wikitext.length : 0)),
          isMinor: Boolean(d.isMinor),
          isNewPage: d.parentRevisionId === null,
          authorName: d.author?.name || d.author?.username || cleanName || targetUser.id,
          source: 'revision',
        });
      });
    }
  } catch (err) {
    console.warn(`Notice: Error fetching user revisions for ${targetUser.id}:`, err);
  }

  try {
    const eventQueries = [
      ...(cleanName
        ? [query(collection(db, 'wiki_events'), where('user_text', '==', cleanName), limit(100))]
        : []),
      ...(nameWithTag && nameWithTag !== cleanName
        ? [query(collection(db, 'wiki_events'), where('user_text', '==', nameWithTag), limit(100))]
        : []),
    ];
    const eventResults = await Promise.allSettled(eventQueries.map(q => getDocs(q)));
    for (const res of eventResults) {
      if (res.status !== 'fulfilled') continue;
      res.value.forEach(docSnap => {
        const d = docSnap.data() as any;
        const slug = String(d.page_title || '').trim();
        if (!slug) return;
        const parsed = parseTitle(slug);
        upsert({
          id: d.id || docSnap.id,
          revisionId: d.rev_id || d.id || docSnap.id,
          articleSlug: slug,
          articleTitle: slug.replace(/_/g, ' '),
          namespace: typeof d.page_namespace === 'number' ? d.page_namespace : parsed.namespaceId,
          comment: d.comment || '',
          timestamp: d.rev_timestamp || new Date().toISOString(),
          byteSize: Number(d.rev_len || 0),
          isMinor: Boolean(d.rev_minor_edit),
          isNewPage: d.type === 'new',
          authorName: d.user_text || cleanName || targetUser.id,
          source: 'event',
        });
      });
    }
  } catch (err) {
    console.warn(`Notice: Error fetching user wiki_events for ${targetUser.id}:`, err);
  }

  try {
    const artQueries = [
      query(collection(db, 'articles'), where('lastEditedByUid', '==', targetUser.id), limit(60)),
      ...(cleanName
        ? [query(collection(db, 'articles'), where('lastEditedBy', '==', cleanName), limit(60))]
        : []),
    ];
    const artResults = await Promise.allSettled(artQueries.map(q => getDocs(q)));
    for (const res of artResults) {
      if (res.status !== 'fulfilled') continue;
      res.value.forEach(docSnap => {
        const d = docSnap.data() as Article & { lastEditedBy?: string; lastEditedByUid?: string };
        const revId = d.latestRevisionId || `art-${d.slug}`;
        const authorCandidate = (d.lastEditedBy || '').trim().toLowerCase();
        if (d.lastEditedByUid !== targetUser.id && !candidateNames.has(authorCandidate)) {
          return;
        }
        const parsed = parseTitle(d.slug || d.title || '');
        upsert({
          id: `art-${d.slug}-${revId}`,
          revisionId: revId,
          articleSlug: d.slug,
          articleTitle: d.title || d.slug.replace(/_/g, ' '),
          namespace: typeof d.namespace === 'number' ? d.namespace : parsed.namespaceId,
          comment: d.summary || 'Última edição registrada',
          timestamp: d.updatedAt || d.createdAt || new Date().toISOString(),
          byteSize: (d.wikitext || '').length,
          isMinor: false,
          isNewPage: false,
          authorName: d.lastEditedBy || cleanName || targetUser.id,
          source: 'article',
        });
      });
    }
  } catch (err) {
    console.warn(`Notice: Error fetching user edited articles for ${targetUser.id}:`, err);
  }

  return Array.from(byKey.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

/**
 * Subscribes to real-time recent changes events in Firestore
 */
export function subscribeToFirestoreEvents(
  onUpdate: (events: WikiEvent[]) => void,
  onError?: (err: any) => void
) {
  const path = 'wiki_events';
  return onSnapshot(
    collection(db, path),
    snapshot => {
      const events: WikiEvent[] = [];
      snapshot.forEach(docSnap => {
        const d = docSnap.data();
        events.push({
          id: d.id || docSnap.id,
          meta: {
            uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(d.page_title || '')}`,
            request_id: `req-${docSnap.id}`,
            id: docSnap.id,
            dt: d.rev_timestamp || new Date().toISOString(),
            domain: 'en.wikipedia.org',
            stream: 'mediawiki.recentchange',
          },
          database: d.database || 'enwiki',
          page_title: d.page_title || 'Untitled',
          page_namespace: d.page_namespace ?? 0,
          rev_id: d.rev_id || '0',
          rev_timestamp: d.rev_timestamp || new Date().toISOString(),
          rev_sha1: d.rev_sha1 || '',
          rev_minor_edit: !!d.rev_minor_edit,
          rev_len: d.rev_len || 0,
          user_text: d.user_text || 'Anonymous',
          comment: d.comment || '',
          type: (d.type as any) || 'edit',
        });
      });
      // Sort newest first
      events.sort((a, b) => new Date(b.rev_timestamp).getTime() - new Date(a.rev_timestamp).getTime());
      onUpdate(events);
    },
    error => {
      if (onError) onError(error);
    }
  );
}

/**
 * Fetches recent changes from Firestore combining wiki_events and revisions,
 * deduplicated by revision ID / page timestamp and ordered newest-first.
 */
export async function fetchRecentEventsAndRevisionsFromFirestore(
  limitCount: number = 150
): Promise<WikiEvent[]> {
  const byKey = new Map<string, WikiEvent>();

  const upsertEvent = (evt: WikiEvent) => {
    const key = evt.rev_id
      ? `rev:${evt.rev_id}`
      : `evt:${evt.page_title}:${(evt.rev_timestamp || '').slice(0, 16)}`;
    const existing = byKey.get(key);
    if (!existing || (!existing.comment && evt.comment)) {
      byKey.set(key, evt);
    }
  };

  try {
    const [eventsRes, revisionsRes] = await Promise.allSettled([
      getDocs(query(collection(db, 'wiki_events'), orderBy('rev_timestamp', 'desc'), limit(limitCount))),
      getDocs(query(collection(db, 'revisions'), orderBy('timestamp', 'desc'), limit(limitCount))),
    ]);

    if (eventsRes.status === 'fulfilled') {
      eventsRes.value.forEach(docSnap => {
        const d = docSnap.data() as any;
        const pageTitle = String(d.page_title || '').trim();
        if (!pageTitle) return;
        const parsed = parseTitle(pageTitle);
        upsertEvent({
          id: d.id || docSnap.id,
          meta: {
            uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle)}`,
            request_id: `req-${docSnap.id}`,
            id: docSnap.id,
            dt: d.rev_timestamp || new Date().toISOString(),
            domain: 'en.wikipedia.org',
            stream: 'mediawiki.recentchange',
          },
          database: d.database || 'enwiki',
          page_title: pageTitle,
          page_namespace:
            typeof d.page_namespace === 'number' ? d.page_namespace : parsed.namespaceId,
          rev_id: d.rev_id || docSnap.id,
          rev_timestamp: d.rev_timestamp || new Date().toISOString(),
          rev_sha1: d.rev_sha1 || '',
          rev_minor_edit: Boolean(d.rev_minor_edit),
          rev_len: Number(d.rev_len || 0),
          user_text: d.user_text || 'Anônimo',
          comment: d.comment || '',
          type: (d.type as WikiEvent['type']) || 'edit',
        });
      });
    }

    if (revisionsRes.status === 'fulfilled') {
      revisionsRes.value.forEach(docSnap => {
        const d = docSnap.data() as Revision;
        const pageTitle = String(d.articleSlug || '').trim();
        if (!pageTitle) return;
        const parsed = parseTitle(pageTitle);
        const revId = d.id || docSnap.id;
        const ts = d.timestamp || new Date().toISOString();
        upsertEvent({
          id: `rev-${revId}`,
          meta: {
            uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle)}`,
            request_id: `req-${revId}`,
            id: revId,
            dt: ts,
            domain: 'en.wikipedia.org',
            stream: 'mediawiki.recentchange',
          },
          database: 'enwiki',
          page_title: pageTitle,
          page_namespace: parsed.namespaceId,
          rev_id: revId,
          rev_timestamp: ts,
          rev_sha1: (d.sha256 || '').substring(0, 16),
          rev_minor_edit: Boolean(d.isMinor),
          rev_len: Number(d.byteSize || (d.wikitext ? d.wikitext.length : 0)),
          user_text: d.author?.name || d.author?.username || 'Editor',
          comment: d.comment || '',
          type: d.parentRevisionId === null ? 'new' : 'edit',
        });
      });
    }
  } catch (err) {
    console.warn('Notice: Error fetching recent events/revisions from Firestore:', err);
  }

  return Array.from(byKey.values())
    .sort((a, b) => new Date(b.rev_timestamp).getTime() - new Date(a.rev_timestamp).getTime())
    .slice(0, limitCount);
}

/**
 * Subscribes to real-time system and microservice logs in Firestore
 */
export function subscribeToFirestoreLogs(
  onUpdate: (logs: SystemLog[]) => void,
  onError?: (err: any) => void
) {
  const path = 'system_logs';
  return onSnapshot(
    collection(db, path),
    snapshot => {
      const logs: SystemLog[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        logs.push({
          id: data.id || docSnap.id,
          level: (data.level as LogLevel) || 'INFO',
          service: data.service || 'SystemMesh',
          message: data.message || '',
          timestamp: data.timestamp || new Date().toISOString(),
          traceId: data.traceId || undefined,
          details: data.details || undefined,
        });
      });
      // Sort newest first
      logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      onUpdate(logs);
    },
    error => {
      if (onError) onError(error);
    }
  );
}

/**
 * Appends a new system log entry to Firestore
 */
export async function writeSystemLog(log: {
  level: LogLevel;
  service: string;
  message: string;
  traceId?: string;
  details?: Record<string, any>;
}): Promise<SystemLog> {
  const path = 'system_logs';
  const id = `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const timestamp = new Date().toISOString();
  const entry: SystemLog = {
    id,
    level: log.level,
    service: log.service,
    message: log.message,
    timestamp,
    traceId: log.traceId || `tr-${Date.now().toString(36)}`,
    details: log.details || {},
  };

  try {
    await setDoc(doc(db, path, id), entry);
  } catch (err) {
    console.warn('Could not write system log to Firestore:', err);
  }
  return entry;
}

/**
 * Saves an article directly into Firebase Firestore, atomically creating
 * the revision, EventStream event, and audit log.
 */
export async function saveArticleToFirestore(payload: {
  slug: string;
  title: string;
  wikitext: string;
  summary?: string;
  comment: string;
  isMinor?: boolean;
  categories?: string[];
  namespace?: number;
  authorUser?: UserSession | null;
}): Promise<{ article: Article; revision: Revision; event: WikiEvent; isNew: boolean }> {
  const pathArticles = 'articles';
  const pathRevisions = 'revisions';
  const pathEvents = 'wiki_events';
  const pathUsers = 'users';

  const cleanSlug = payload.slug.trim().replace(/\s+/g, '_');
  const timestamp = new Date().toISOString();
  const revId = `rev-${Date.now().toString(36)}-${Math.floor(Math.random() * 900 + 100)}`;
  const eventId = `evt-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
  const sha256 = await computeHash(payload.wikitext);
  const byteSize = new TextEncoder().encode(payload.wikitext).length;

  const currentUid = auth.currentUser?.uid;
  const authorId = currentUid || payload.authorUser?.id || 'anon-user';
  const authorName = payload.authorUser?.username || auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || 'Wikipedian';

  // 1. Fetch current article if exists to get previous revision
  let existingArticle: Article | null = null;
  try {
    const existingSnap = await getDoc(doc(db, pathArticles, cleanSlug));
    if (existingSnap.exists()) {
      existingArticle = existingSnap.data() as Article;
    }
  } catch {
    // Continue
  }

  const isNew = !existingArticle;
  const parentRevisionId = existingArticle?.latestRevisionId || null;

  // 2. Build revision document
  const revision: Revision = {
    id: revId,
    articleSlug: cleanSlug,
    parentRevisionId,
    wikitext: payload.wikitext,
    comment: payload.comment || 'Updated wikitext via Node.js Parsoid editor',
    author: {
      id: authorId,
      name: authorName,
      username: authorName,
      isBot:
        payload.authorUser?.role === 'bot' ||
        Boolean((payload.authorUser as any)?.isBot) ||
        Boolean((payload.authorUser as any)?.botFlag),
      role: payload.authorUser?.role || 'editor',
      avatar: payload.authorUser?.avatar || authorName.substring(0, 2).toUpperCase(),
    },
    timestamp,
    sha256,
    byteSize,
    isMinor: !!payload.isMinor,
  };

  // Extract categories from wikitext: [[Category:Foo]] and [[Categoria:Foo|SortKey]]
  const extractedCategories = extractCategoriesAndSortKeys(payload.wikitext || '').categories.map(
    c => c.name
  );
  const hadWikitextCategoriesBefore = existingArticle
    ? extractCategoriesAndSortKeys(existingArticle.wikitext || '').categories.length > 0
    : false;
  const finalCategories =
    payload.categories !== undefined
      ? payload.categories
      : extractedCategories.length > 0
      ? extractedCategories
      : hadWikitextCategoriesBefore
      ? []
      : existingArticle?.categories || [];

  // Check authentication prior to Firestore writes
  if (!auth.currentUser) {
    throw new Error('Você precisa fazer login com sua conta Google para criar ou editar artigos.');
  }

  let effectiveRole: UserRole = payload.authorUser?.role || 'editor';
  let effectiveBanned = !!payload.authorUser?.isBanned;
  const authEmailLower = (auth.currentUser.email || '').toLowerCase().trim();
  const isAuthBureaucrat =
    authEmailLower === 'mafersao1100@gmail.com' ||
    authEmailLower === 'pedrohenriquecardonaperes@gmail.com' ||
    authEmailLower === 'pedrohenriquecaronaperes@gmail.com';
  if (isAuthBureaucrat) {
    effectiveRole = 'bureaucrat';
  }

  if (effectiveBanned) {
    throw new Error('Sua conta está suspensa e não possui permissão para editar páginas.');
  }

  if (effectiveRole === 'reader') {
    throw new Error('Contas com papel de leitor (reader) não possuem permissão de edição.');
  }

  const existingProtectionLevel = (existingArticle as any)?.protectionLevel;
  const isProtectedArticle =
    Boolean(existingArticle?.isProtected) ||
    ['semi', 'full', 'sysop'].includes(String(existingProtectionLevel || ''));
  if (isProtectedArticle && !['bureaucrat', 'sysop', 'moderator', 'bot'].includes(effectiveRole)) {
    throw new Error('Esta página está protegida. Apenas moderadores e administradores podem editá-la.');
  }

  const parsedTitleMeta = parseTitle(payload.title || cleanSlug);
  const articleDocData = {
    id: existingArticle?.id || `art-${cleanSlug.toLowerCase()}`,
    slug: cleanSlug,
    title: payload.title.trim(),
    namespace: payload.namespace !== undefined ? payload.namespace : parsedTitleMeta.namespaceId,
    summary: payload.summary || payload.comment || 'Updated content',
    latestRevisionId: revId,
    createdAt: existingArticle?.createdAt || timestamp,
    updatedAt: timestamp,
    categories: finalCategories,
    views: Math.max(1, Number(existingArticle?.views || 0) + 1),
    isProtected: existingArticle?.isProtected || false,
    wikitext: payload.wikitext || '',
    lastEditedBy: authorName,
    lastEditedByUid: authorId,
    authorUid: (existingArticle as any)?.authorUid || currentUid || authorId,
    syncedToCloudAt: timestamp,
  };

  const article: Article = {
    ...articleDocData,
  };

  // 4. Build wiki event document
  const event: WikiEvent = {
    id: eventId,
    meta: {
      uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanSlug)}`,
      request_id: `req-${revId}`,
      id: eventId,
      dt: timestamp,
      domain: 'en.wikipedia.org',
      stream: 'mediawiki.recentchange',
    },
    database: 'enwiki',
    page_title: cleanSlug,
    page_namespace: articleDocData.namespace,
    rev_id: revId,
    rev_timestamp: timestamp,
    rev_sha1: sha256.substring(0, 16),
    rev_minor_edit: !!payload.isMinor,
    rev_len: byteSize,
    user_text: authorName,
    comment: payload.comment || 'Updated wikitext',
    type: isNew ? 'new' : 'edit',
  };

  // 5. Persist to Firestore: Article, Revision, Event
  try {
    await setDoc(doc(db, pathArticles, cleanSlug), articleDocData);
    await setDoc(doc(db, pathRevisions, revId), {
      ...revision,
      authorUid: authorId,
      syncedToCloudAt: timestamp,
    });
    await setDoc(doc(db, pathEvents, eventId), {
      id: event.id,
      page_title: event.page_title,
      page_namespace: event.page_namespace,
      rev_id: event.rev_id,
      rev_timestamp: event.rev_timestamp,
      rev_sha1: event.rev_sha1,
      rev_minor_edit: event.rev_minor_edit,
      rev_len: event.rev_len,
      user_text: authorName,
      authorUid: authorId,
      comment: event.comment,
      type: event.type,
      database: event.database,
      syncedToCloudAt: timestamp,
    });
  } catch (err: any) {
    console.error('Firestore article save error:', err);
    if (err.code === 'permission-denied' || (err.message && err.message.toLowerCase().includes('permission'))) {
      throw new Error('Permissão negada pelo Firebase Firestore: certifique-se de estar conectado com sua conta Google e que a página não esteja protegida.');
    }
    throw new Error(`Erro ao salvar no Firestore: ${err.message || 'Falha de comunicação com o banco'}`);
  }

  // 6. Update user's editCount and profile in Firestore (without touching protected role/ban fields on existing docs)
  const targetUserId = currentUid || payload.authorUser?.id;
  if (targetUserId) {
    try {
      const userRef = doc(db, pathUsers, targetUserId);
      const userSnap = await getDoc(userRef);
      const userExists = userSnap.exists();
      const prevCount = userExists
        ? (userSnap.data().editCount || 0)
        : (payload.authorUser?.editCount || 0);

      const userUpdatePayload: Record<string, any> = {
        uid: targetUserId,
        displayName: authorName,
        editCount: prevCount + 1,
        avatar: payload.authorUser?.avatar || authorName.substring(0, 2).toUpperCase(),
        email: auth.currentUser?.email || payload.authorUser?.email || '',
        isGoogleUser: !!auth.currentUser || !!payload.authorUser?.isGoogleUser,
        provider: auth.currentUser ? 'google.com' : (payload.authorUser?.provider || 'local'),
        syncedToCloudAt: timestamp,
      };
      if (!userExists) {
        userUpdatePayload.role = effectiveRole;
        userUpdatePayload.isBanned = false;
      }
      await setDoc(userRef, userUpdatePayload, { merge: true });
    } catch (err) {
      console.warn('Could not increment user edit count:', err);
    }
  }

  // 7. Write system audit log
  await writeSystemLog({
    level: 'INFO',
    service: 'ContentService',
    message: `Article "${cleanSlug}" [${article.title}] commit ${revId} saved directly to Firebase Firestore`,
    traceId: `tr-${revId}`,
    details: {
      slug: cleanSlug,
      author: authorName,
      isMinor: !!payload.isMinor,
      byteSize,
      revId,
    },
  });

  return { article, revision, event, isNew };
}

/**
 * Default HTML template designed for the MediaWiki portal.
 * Bureaucrats can modify and save customized versions into Firebase Firestore.
 */
export const DEFAULT_HOMEPAGE_HTML = `<div class="wiki-portal-container space-y-6">
  <!-- Welcome Banner -->
  <div class="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-xl p-8 shadow-lg border border-blue-800/50">
    <div class="max-w-3xl">
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <span class="inline-block px-3 py-1 bg-blue-500/20 text-blue-200 border border-blue-400/30 rounded-full text-xs font-semibold uppercase tracking-wider">
          Portal Oficial da Comunidade
        </span>
        <span class="inline-block px-3 py-1 bg-purple-500/20 text-purple-200 border border-purple-400/30 rounded-full text-xs font-semibold">
          Projetos WazzimaGiygg
        </span>
      </div>
      <h1 class="text-3xl sm:text-4xl font-serif font-bold tracking-tight mb-3">
        Bem-vindo(a) ao NotMediaWiki
      </h1>
      <p class="text-blue-100/90 text-sm sm:text-base leading-relaxed mb-4 font-sans">
        Este site faz parte do desenvolvimento de projetos <strong>WazzimaGiygg</strong>, do site 
        <a href="https://wazzimagiygg.com/rv/?uid=https://wazzimagiygg.com" target="_blank" rel="noopener noreferrer" class="text-cyan-300 underline font-semibold hover:text-cyan-200 ml-1">
          wazzimagiygg.com
        </a>.
      </p>
      <p class="text-slate-300 text-xs sm:text-sm leading-relaxed mb-6 font-sans">
        Uma enciclopédia livre e colaborativa com sincronização em tempo real via Cloud Firestore, parsing Parsoid e arquitetura resiliente.
      </p>
      <div class="flex flex-wrap items-center gap-3">
        <a href="#/wiki/MediaWiki" class="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors">
          Explorar Artigo Principal
        </a>
        <a href="#/wiki/Talk:MediaWiki" class="px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg border border-white/20 transition-colors">
          Página de Discussão
        </a>
        <a href="https://wazzimagiygg.com/rv/?uid=https://wazzimagiygg.com" target="_blank" rel="noopener noreferrer" class="px-4 py-2 bg-purple-600/40 hover:bg-purple-600/60 text-purple-200 text-xs font-semibold rounded-lg border border-purple-400/30 transition-colors">
          Visitar wazzimagiygg.com ↗
        </a>
      </div>
    </div>
  </div>

  <!-- Featured Highlights Grid -->
  <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
    <div class="bg-white border border-slate-200 rounded-xl p-5 shadow-xs hover:border-blue-300 transition-all">
      <div class="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 mb-3 font-bold text-lg">
        📖
      </div>
      <h3 class="font-serif font-bold text-slate-900 text-base mb-1">Enciclopédia NotMediaWiki</h3>
      <p class="text-xs text-slate-600 leading-relaxed">
        Milhares de verbetes estruturados em Wikitext, convertidos instantaneamente para HTML5 semântico pelo parser Parsoid.
      </p>
    </div>

    <div class="bg-white border border-slate-200 rounded-xl p-5 shadow-xs hover:border-emerald-300 transition-all">
      <div class="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 mb-3 font-bold text-lg">
        ⚡
      </div>
      <h3 class="font-serif font-bold text-slate-900 text-base mb-1">Ecossistema WazzimaGiygg</h3>
      <p class="text-xs text-slate-600 leading-relaxed">
        Integrado aos projetos desenvolvidos no portal <a href="https://wazzimagiygg.com/rv/?uid=https://wazzimagiygg.com" target="_blank" rel="noopener noreferrer" class="text-blue-600 underline">wazzimagiygg.com</a> com alta resiliência e concorrência.
      </p>
    </div>

    <div class="bg-white border border-slate-200 rounded-xl p-5 shadow-xs hover:border-purple-300 transition-all">
      <div class="w-10 h-10 rounded-lg bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 mb-3 font-bold text-lg">
        🛡️
      </div>
      <h3 class="font-serif font-bold text-slate-900 text-base mb-1">Governança Burocrata</h3>
      <p class="text-xs text-slate-600 leading-relaxed">
        Moderação transparente com controle de acesso RBAC, auditoria de integridade e personalização contínua da página inicial.
      </p>
    </div>
  </div>

  <!-- Guidelines and Community Box -->
  <div class="bg-slate-50 border border-slate-200 rounded-xl p-6">
    <h3 class="text-sm font-semibold uppercase tracking-wider text-slate-500 mb-3 font-mono">
      Diretrizes da Comunidade & Normas de Edição
    </h3>
    <ul class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
      <li class="flex items-start gap-2">
        <span class="text-blue-600 font-bold">✓</span>
        <span><strong>Ponto de vista neutro:</strong> Todos os artigos devem ser escritos sob uma perspectiva imparcial e fundamentada.</span>
      </li>
      <li class="flex items-start gap-2">
        <span class="text-blue-600 font-bold">✓</span>
        <span><strong>Verificabilidade:</strong> As informações devem ser atribuíveis a fontes confiáveis e documentadas.</span>
      </li>
      <li class="flex items-start gap-2">
        <span class="text-blue-600 font-bold">✓</span>
        <span><strong>Sem pesquisa inédita:</strong> Artigos devem sintetizar o conhecimento existente e revisado por pares.</span>
      </li>
      <li class="flex items-start gap-2">
        <span class="text-blue-600 font-bold">✓</span>
        <span><strong>Respeito comunitário:</strong> Colaboração cortês em todas as páginas de discussão e resumos de edição.</span>
      </li>
    </ul>
  </div>
</div>`;

/**
 * Fetches the bureaucrat-customized home page HTML from Firestore
 */
export async function fetchHomePageMetadata(): Promise<HomePageMetadata> {
  const path = 'wiki_metadata';
  const docId = 'home_page';

  try {
    const snap = await getDoc(doc(db, path, docId));
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: docId,
        htmlContent: data.htmlContent || DEFAULT_HOMEPAGE_HTML,
        title: data.title || 'Portal da Comunidade NotMediaWiki',
        updatedBy: data.updatedBy || 'Burocrata do Sistema',
        updatedByRole: data.updatedByRole || 'bureaucrat',
        updatedAt: data.updatedAt || new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('Notice: Error fetching home page metadata from Firestore:', err);
  }

  // Fallback to default
  return {
    id: docId,
    htmlContent: DEFAULT_HOMEPAGE_HTML,
    title: 'Portal da Comunidade NotMediaWiki',
    updatedBy: 'NodeArchitect (Burocrata Padrão)',
    updatedByRole: 'bureaucrat',
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Saves or updates the home page HTML in Firestore (customized by bureaucrat)
 */
export async function saveHomePageMetadata(data: {
  htmlContent: string;
  title?: string;
  updatedBy?: string;
  updatedByRole?: string;
}): Promise<HomePageMetadata> {
  const path = 'wiki_metadata';
  const docId = 'home_page';
  const timestamp = new Date().toISOString();

  const record: HomePageMetadata = {
    id: docId,
    htmlContent: data.htmlContent,
    title: data.title || 'Portal da Comunidade NotMediaWiki',
    updatedBy: data.updatedBy || 'Burocrata',
    updatedByRole: data.updatedByRole || 'bureaucrat',
    updatedAt: timestamp,
  };

  try {
    await setDoc(doc(db, path, docId), record, { merge: true });
    
    // Log change to Firebase system logs
    await writeSystemLog({
      level: 'INFO',
      service: 'BureaucratPortal',
      message: `Página inicial HTML atualizada pelo burocrata "${record.updatedBy}" [${record.updatedByRole}]`,
      traceId: `tr-home-${Date.now().toString(36)}`,
      details: {
        docId,
        length: record.htmlContent.length,
        updatedBy: record.updatedBy,
        updatedAt: timestamp,
      },
    });
  } catch (err) {
    console.error('Error saving home page metadata to Firestore:', err);
    throw err;
  }

  return record;
}

/**
 * Subscribes to real-time updates for the home page HTML
 */
export function subscribeToHomePageMetadata(
  onUpdate: (data: HomePageMetadata) => void,
  onError?: (err: any) => void
) {
  const path = 'wiki_metadata';
  const docId = 'home_page';

  return onSnapshot(
    doc(db, path, docId),
    snap => {
      if (snap.exists()) {
        const d = snap.data();
        onUpdate({
          id: docId,
          htmlContent: d.htmlContent || DEFAULT_HOMEPAGE_HTML,
          title: d.title || 'Portal da Comunidade NotMediaWiki',
          updatedBy: d.updatedBy || 'Burocrata do Sistema',
          updatedByRole: d.updatedByRole || 'bureaucrat',
          updatedAt: d.updatedAt || new Date().toISOString(),
        });
      } else {
        onUpdate({
          id: docId,
          htmlContent: DEFAULT_HOMEPAGE_HTML,
          title: 'Portal da Comunidade NotMediaWiki',
          updatedBy: 'NodeArchitect (Burocrata Padrão)',
          updatedByRole: 'bureaucrat',
          updatedAt: new Date().toISOString(),
        });
      }
    },
    err => {
      if (onError) onError(err);
    }
  );
}

/**
 * Fetches top editors from Firestore sorted by editCount descending
 */
export async function fetchTopEditorsFromFirestore(limitCount: number = 10): Promise<UserSession[]> {
  try {
    const users = await fetchUsersFromFirestore();
    return users
      .sort((a, b) => (b.editCount || 0) - (a.editCount || 0))
      .slice(0, limitCount);
  } catch (err) {
    console.warn('Error fetching top editors:', err);
    return [];
  }
}

/**
 * Sets up a live real-time snapshot listener on Firestore users
 */
export function subscribeToFirestoreUsers(
  onUpdate: (users: UserSession[]) => void,
  onError?: (err: any) => void
) {
  const pathUsers = 'users';
  return onSnapshot(
    collection(db, pathUsers),
    snapshot => {
      const users: UserSession[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        const isGoogle = data.provider === 'google.com' || !!data.isGoogleUser || (!!data.email && data.email.includes('@'));
        users.push({
          id: data.uid || docSnap.id,
          username: data.displayName || data.username || docSnap.id,
          role: (data.role as UserRole) || 'editor',
          editCount: data.editCount || 0,
          karma: data.karma !== undefined ? data.karma : ((data.editCount || 0) * 5 + 10),
          positiveVotesReceived: data.positiveVotesReceived || 0,
          negativeVotesReceived: data.negativeVotesReceived || 0,
          avatar: (data.displayName || data.username || 'U').substring(0, 2).toUpperCase(),
          email: data.email || undefined,
          isBanned: !!data.isBanned,
          banReason: data.banReason || undefined,
          bannedAt: data.bannedAt || undefined,
          isGoogleUser: isGoogle,
          photoURL: data.photoURL || undefined,
          provider: data.provider || (isGoogle ? 'google.com' : undefined),
          lastLoginAt: data.lastLoginAt || undefined,
          syncedToCloudAt: data.syncedToCloudAt || undefined,
        });
      });
      onUpdate(users);
    },
    error => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, pathUsers);
    }
  );
}

/**
 * Real-time listener specifically for top active editors in Firestore
 */
export function subscribeToTopEditorsFromFirestore(
  onUpdate: (topEditors: UserSession[]) => void,
  limitCount: number = 10,
  onError?: (err: any) => void
) {
  return subscribeToFirestoreUsers(users => {
    const sorted = [...users]
      .sort((a, b) => (b.editCount || 0) - (a.editCount || 0))
      .slice(0, limitCount);
    onUpdate(sorted);
  }, onError);
}

/**
 * Fully synchronizes articles, revisions, events, and users into Firebase Firestore.
 * Ensures Firestore is populated and remains the Single Source of Truth,
 * ignoring any un-synchronized predefined local data.
 */
export async function syncArticlesAndEditorsToFirebase(username?: string): Promise<{
  articles: number;
  users: number;
  revisions: number;
  events: number;
}> {
  let localArticles: Article[] = [];
  let localRevisions: Revision[] = [];
  let localEvents: WikiEvent[] = [];
  let localUsers: UserSession[] = [];

  try {
    const artRes = await fetch('/api/v1/content/articles');
    if (artRes.ok) {
      const data = await artRes.json();
      localArticles = data.articles || [];
    }
  } catch (e) {
    console.warn('Notice: Could not read /api/v1/content/articles for sync:', e);
  }

  try {
    const revRes = await fetch('/api/v1/revisions/recent?limit=50');
    if (revRes.ok) {
      const data = await revRes.json();
      localRevisions = data.revisions || [];
    }
  } catch (e) {
    console.warn('Notice: Could not read /api/v1/revisions/recent for sync:', e);
  }

  try {
    const evtRes = await fetch('/api/v1/events/history?limit=50');
    if (evtRes.ok) {
      const data = await evtRes.json();
      localEvents = data.events || [];
    }
  } catch (e) {
    console.warn('Notice: Could not read /api/v1/events/history for sync:', e);
  }

  try {
    const usrRes = await fetch('/api/v1/auth/users');
    if (usrRes.ok) {
      const data = await usrRes.json();
      localUsers = data.users || [];
    }
  } catch (e) {
    console.warn('Notice: Could not read /api/v1/auth/users for sync:', e);
  }

  const syncResult = await syncMediaWikiToFirestore({
    articles: localArticles,
    revisions: localRevisions,
    events: localEvents,
    users: localUsers,
    username: username || 'FirebaseSynchronizer',
  });

  return {
    articles: syncResult.syncedArticles,
    users: syncResult.syncedUsers,
    revisions: syncResult.syncedRevisions,
    events: syncResult.syncedEvents,
  };
}

/**
 * ---------------------------------------------------------------------------
 * Bureaucrat Extensions Firestore Cloud Synchronization
 * ---------------------------------------------------------------------------
 */

export const BUREAUCRAT_SUPER_EMAILS = [
  'pedrohenriquecardonaperes@gmail.com',
  'pedrohenriquecaronaperes@gmail.com',
  'mafersao1100@gmail.com',
];

/**
 * Checks whether the active user/session holds Bureaucrat / Admin rights
 * required to modify and persist extension settings in Firebase Firestore.
 */
export function hasBureaucratPrivileges(
  user?: UserSession | null,
  authEmail?: string | null
): boolean {
  const effectiveEmail = (authEmail || user?.email || '').toLowerCase().trim();
  if (effectiveEmail && BUREAUCRAT_SUPER_EMAILS.includes(effectiveEmail)) {
    return true;
  }
  const role = user?.role?.toLowerCase();
  return role === 'bureaucrat' || role === 'sysop';
}

/**
 * Merges extension configurations stored in Firebase Firestore with built-in DEFAULT_EXTENSIONS.
 * Bureaucrats' saved settings in Firebase always take precedence for enabled status and config params.
 */
export function mergeExtensionsWithDefaults(
  cloudExts: WikiExtension[],
  defaults: WikiExtension[] = DEFAULT_EXTENSIONS
): WikiExtension[] {
  const cloudMap = new Map(cloudExts.map(e => [e.id, e]));

  const merged: WikiExtension[] = defaults.map(def => {
    const cloud = cloudMap.get(def.id);
    if (!cloud) return def;

    // Merge config parameters so bureaucrat-saved values win while any newly added default keys remain available
    const defaultConfigs = def.config || [];
    const cloudConfigs = Array.isArray(cloud.config) ? cloud.config : [];
    const cloudConfigMap = new Map(cloudConfigs.map(c => [c.key, c]));

    const mergedConfig = defaultConfigs.map(defParam => {
      const savedParam = cloudConfigMap.get(defParam.key);
      return savedParam ? { ...defParam, ...savedParam } : defParam;
    });

    cloudConfigs.forEach(savedParam => {
      if (!mergedConfig.some(p => p.key === savedParam.key)) {
        mergedConfig.push(savedParam);
      }
    });

    return {
      ...def,
      ...cloud,
      enabled: Boolean(cloud.enabled),
      config: mergedConfig.length > 0 ? mergedConfig : cloudConfigs,
    };
  });

  // Append custom extensions created in Firestore by bureaucrats
  cloudExts.forEach(cloudExt => {
    if (!merged.some(m => m.id === cloudExt.id)) {
      merged.push(cloudExt);
    }
  });

  return merged;
}

function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map(item => stripUndefined(item)) as unknown as T;
  }
  if (obj && typeof obj === 'object') {
    const clean: Record<string, any> = {};
    for (const [key, val] of Object.entries(obj as Record<string, any>)) {
      if (val !== undefined) {
        clean[key] = stripUndefined(val);
      }
    }
    return clean as T;
  }
  return obj;
}

/**
 * Fetches all system extensions stored in Firestore /extensions (strict: throws on Firestore error)
 */
export async function fetchExtensionsFromFirestoreStrict(timeoutMs = 10000): Promise<WikiExtension[]> {
  const path = 'extensions';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Navegador offline: não foi possível carregar as extensões do Firebase.');
  }

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    const fetchPromise = getDocs(collection(db, path));
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error('Tempo limite excedido ao carregar as extensões do Firebase Firestore.'));
      }, timeoutMs);
    });

    const snap: any = await Promise.race([fetchPromise, timeoutPromise]);
    if (!snap || typeof snap.forEach !== 'function') {
      throw new Error('Resposta inválida do Firebase Firestore ao carregar as extensões.');
    }

    if (snap?.metadata?.fromCache && typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('Não foi possível confirmar as extensões diretamente no servidor Firebase.');
    }

    const list: WikiExtension[] = [];
    snap.forEach((d: any) => {
      list.push(d.data() as WikiExtension);
    });
    return list;
  } finally {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle);
    }
  }
}

/**
 * Fetches all system extensions stored in Firestore /extensions
 */
export async function fetchExtensionsFromFirestore(): Promise<WikiExtension[]> {
  try {
    return await fetchExtensionsFromFirestoreStrict();
  } catch (err) {
    console.warn('Notice: Error fetching extensions from Firestore:', err);
    return [];
  }
}

/**
 * Saves or updates a single extension in Firestore /extensions/{ext.id}
 * Executed when configured, activated, or deactivated by the bureaucrat.
 */
export async function saveExtensionToFirestore(
  ext: WikiExtension,
  user?: UserSession | null
): Promise<WikiExtension> {
  const path = 'extensions';
  const firebaseUser = auth.currentUser;
  const authEmail = firebaseUser?.email || user?.email || null;

  if (!firebaseUser) {
    throw new Error('Autenticação Firebase via Google obrigatória para salvar extensões como burocrata.');
  }

  if (!hasBureaucratPrivileges(user, authEmail)) {
    throw new Error('Permissão negada: apenas burocratas autorizados podem alterar configurações de extensões.');
  }

  const timestamp = new Date().toISOString();
  const bureaucratName = user?.username || firebaseUser.displayName || authEmail || 'Burocrata';
  const bureaucratRole = user?.role || 'bureaucrat';

  const updatedRecord: WikiExtension = {
    ...ext,
    lastUpdated: timestamp.split('T')[0],
  };

  const payload = stripUndefined({
    id: updatedRecord.id,
    name: updatedRecord.name,
    namePt: updatedRecord.namePt || updatedRecord.name,
    version: updatedRecord.version || '1.0.0',
    category: updatedRecord.category,
    author: updatedRecord.author || bureaucratName,
    description: updatedRecord.description || '',
    enabled: Boolean(updatedRecord.enabled),
    type: updatedRecord.type || 'extension',
    url: updatedRecord.url || '',
    license: updatedRecord.license || 'GPL-2.0-or-later',
    hooks: updatedRecord.hooks || [],
    config: updatedRecord.config || [],
    manifestJson: updatedRecord.manifestJson || undefined,
    lastUpdated: updatedRecord.lastUpdated,
    updatedBy: bureaucratName,
    updatedByRole: bureaucratRole,
    updatedAt: timestamp,
  });

  try {
    await setDoc(doc(db, path, ext.id), payload, { merge: true });

    // Best-effort audit log to Firestore system_logs
    writeSystemLog({
      level: 'INFO',
      service: 'ExtensionRegistry',
      message: `Extensão "${ext.name}" [${ext.version}] ${ext.enabled ? 'ATIVADA' : 'DESATIVADA'} pelo burocrata "${bureaucratName}" (${bureaucratRole})`,
      traceId: `tr-ext-${Date.now().toString(36)}`,
      details: {
        extensionId: ext.id,
        name: ext.name,
        enabled: ext.enabled,
        category: ext.category,
        updatedBy: bureaucratName,
        updatedByRole: bureaucratRole,
        timestamp,
      },
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${ext.id}`);
  }

  return updatedRecord;
}

/**
 * Deletes a custom extension document from Firestore /extensions/{extensionId}
 */
export async function deleteExtensionFromFirestore(
  extensionId: string,
  user?: UserSession | null
): Promise<void> {
  const path = 'extensions';
  const firebaseUser = auth.currentUser;
  const authEmail = firebaseUser?.email || user?.email || null;

  if (!firebaseUser || !hasBureaucratPrivileges(user, authEmail)) {
    throw new Error('Apenas burocratas autenticados podem remover extensões do Firebase.');
  }

  try {
    await deleteDoc(doc(db, path, extensionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${extensionId}`);
  }
}

/**
 * Pushes all provided extensions to Firestore /extensions
 */
export async function syncAllExtensionsToFirestore(
  extensionsList: WikiExtension[],
  user?: UserSession | null
): Promise<{ saved: number }> {
  let count = 0;
  for (const ext of extensionsList) {
    try {
      await saveExtensionToFirestore(ext, user);
      count++;
    } catch (e) {
      console.warn(`Error syncing extension ${ext.id}:`, e);
    }
  }
  return { saved: count };
}

/**
 * Subscribes to real-time changes to the extensions collection in Firestore
 */
export function subscribeToExtensionsFromFirestore(
  onUpdate: (extensions: WikiExtension[]) => void,
  onError?: (err: any) => void
) {
  const path = 'extensions';
  return onSnapshot(
    collection(db, path),
    snapshot => {
      const list: WikiExtension[] = [];
      snapshot.forEach(docSnap => {
        list.push(docSnap.data() as WikiExtension);
      });
      if (list.length > 0) {
        const merged = mergeExtensionsWithDefaults(list, DEFAULT_EXTENSIONS);
        try {
          localStorage.setItem('notmediawiki_extensions', JSON.stringify(merged));
        } catch {}
        onUpdate(merged);
      }
    },
    err => {
      console.warn('Notice: Extensions snapshot listener error:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Initializes or synchronizes extensions strictly when opening the Wiki-site.
 * Throws if Firestore cannot be reached/loaded, so non-bureaucrat access can be blocked.
 * Seeds DEFAULT_EXTENSIONS only when the Firestore collection is empty AND accessed by an authenticated bureaucrat.
 */
export async function initOrSyncExtensionsOnWikiAccess(
  user?: UserSession | null
): Promise<WikiExtension[]> {
  try {
    const cloudExts = await fetchExtensionsFromFirestoreStrict();
    if (cloudExts && cloudExts.length > 0) {
      const merged = mergeExtensionsWithDefaults(cloudExts, DEFAULT_EXTENSIONS);
      try {
        localStorage.setItem('notmediawiki_extensions', JSON.stringify(merged));
      } catch {}
      return merged;
    }

    // Firestore collection is empty: seed only if authenticated as bureaucrat/admin
    const firebaseUser = auth.currentUser;
    if (firebaseUser && hasBureaucratPrivileges(user, firebaseUser.email)) {
      console.log('Inicializando coleção /extensions no Firestore ao acessar o Wiki como burocrata...');
      const syncRes = await syncAllExtensionsToFirestore(DEFAULT_EXTENSIONS, user);
      if (syncRes.saved === 0) {
        throw new Error('Falha ao inicializar as extensões no Firebase Firestore.');
      }
    }

    try {
      localStorage.setItem('notmediawiki_extensions', JSON.stringify(DEFAULT_EXTENSIONS));
    } catch {}
    return DEFAULT_EXTENSIONS;
  } catch (err: any) {
    const msg =
      err?.message ||
      'Erro ao carregar configurações de extensões do Firebase Firestore na abertura do Wiki-site.';
    console.error('Critical: Startup extension loading from Firebase failed:', err);
    throw new Error(msg);
  }
}

// =============================================================================
// ALLOWED DOMAINS SERVICE (MANAGED IN FIREBASE FIRESTORE BY BUREAUCRAT)
// =============================================================================

export const DEFAULT_ALLOWED_DOMAINS: AllowedDomain[] = [
  {
    id: 'wazzimagiygg-com',
    domain: 'wazzimagiygg.com',
    description: 'Portal principal e ecossistema de projetos WazzimaGiygg',
    status: 'trusted',
    addedBy: 'NodeArchitect (Burocrata)',
    addedByRole: 'bureaucrat',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'wikipedia-org',
    domain: 'wikipedia.org',
    description: 'Enciclopédia livre global e repositório de conhecimento',
    status: 'allowed',
    addedBy: 'Burocrata do Sistema',
    addedByRole: 'bureaucrat',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'mediawiki-org',
    domain: 'mediawiki.org',
    description: 'Documentação oficial de arquitetura, Parsoid e ganchos do MediaWiki',
    status: 'trusted',
    addedBy: 'Burocrata do Sistema',
    addedByRole: 'bureaucrat',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'wikimedia-org',
    domain: 'wikimedia.org',
    description: 'Fundação Wikimedia e projetos colaborativos de código aberto',
    status: 'allowed',
    addedBy: 'Burocrata do Sistema',
    addedByRole: 'bureaucrat',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'github-com',
    domain: 'github.com',
    description: 'Repositórios de código, automações e distribuição de extensões',
    status: 'allowed',
    addedBy: 'Burocrata do Sistema',
    addedByRole: 'bureaucrat',
    createdAt: new Date().toISOString(),
  },
];

/**
 * Fetches all allowed domains from /allowed_domains in Firestore
 */
export async function fetchAllowedDomainsFromFirestore(): Promise<AllowedDomain[]> {
  const path = 'allowed_domains';
  try {
    const snap = await getDocs(collection(db, path));
    const domains: AllowedDomain[] = [];
    snap.forEach(d => {
      domains.push(d.data() as AllowedDomain);
    });

    if (domains.length === 0) {
      // Seed default allowed domains into Firestore
      for (const d of DEFAULT_ALLOWED_DOMAINS) {
        await setDoc(doc(db, path, d.id), d);
      }
      return DEFAULT_ALLOWED_DOMAINS;
    }

    return domains;
  } catch (error) {
    console.warn('Notice: Failed to fetch allowed domains from Firestore, using defaults:', error);
    return DEFAULT_ALLOWED_DOMAINS;
  }
}

/**
 * Saves or updates an allowed domain in /allowed_domains/{domain.id} in Firebase Firestore
 * Called directly by the Bureaucrat in the management interface
 */
export async function saveAllowedDomainToFirestore(
  domainData: {
    domain: string;
    description?: string;
    status?: 'allowed' | 'trusted' | 'blocked';
    id?: string;
  },
  user?: UserSession | null
): Promise<AllowedDomain> {
  const path = 'allowed_domains';
  const cleanDomain = domainData.domain.trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0];
  const docId = domainData.id || cleanDomain.replace(/[^a-z0-9]/g, '-');
  const timestamp = new Date().toISOString();
  const bureaucratName = user?.username || 'Burocrata';
  const bureaucratRole = user?.role || 'bureaucrat';

  const record: AllowedDomain = {
    id: docId,
    domain: cleanDomain,
    description: domainData.description?.trim() || `Domínio permitido registrado pelo burocrata ${bureaucratName}`,
    status: domainData.status || 'allowed',
    addedBy: bureaucratName,
    addedByRole: bureaucratRole,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  try {
    await setDoc(doc(db, path, docId), record, { merge: true });

    // Write audit log to Firestore system_logs
    await writeSystemLog({
      level: 'INFO',
      service: 'DomainWhitelist',
      message: `Domínio permitido "${cleanDomain}" gravado diretamente no Firebase Firestore pelo burocrata "${bureaucratName}" [${bureaucratRole}]`,
      traceId: `tr-dom-${Date.now().toString(36)}`,
      details: {
        domainId: docId,
        domain: cleanDomain,
        status: record.status,
        addedBy: bureaucratName,
        addedByRole: bureaucratRole,
        timestamp,
      },
    });

    return record;
  } catch (err) {
    console.error(`Error saving allowed domain ${cleanDomain} to Firestore:`, err);
    handleFirestoreError(err, OperationType.WRITE, `${path}/${docId}`);
  }
}

/**
 * Removes an allowed domain directly from Firebase Firestore
 */
export async function deleteAllowedDomainFromFirestore(
  domainId: string,
  user?: UserSession | null
): Promise<void> {
  const path = 'allowed_domains';
  const bureaucratName = user?.username || 'Burocrata';
  const bureaucratRole = user?.role || 'bureaucrat';

  try {
    await deleteDoc(doc(db, path, domainId));

    // Write audit log to Firestore system_logs
    await writeSystemLog({
      level: 'WARN',
      service: 'DomainWhitelist',
      message: `Domínio permitido "${domainId}" removido do Firebase Firestore pelo burocrata "${bureaucratName}" [${bureaucratRole}]`,
      traceId: `tr-domdel-${Date.now().toString(36)}`,
      details: {
        domainId,
        removedBy: bureaucratName,
        removedByRole: bureaucratRole,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error(`Error deleting allowed domain ${domainId} from Firestore:`, err);
    handleFirestoreError(err, OperationType.DELETE, `${path}/${domainId}`);
  }
}

/**
 * Subscribes to real-time updates for allowed domains in Firestore
 */
export function subscribeToAllowedDomainsFromFirestore(
  onUpdate: (domains: AllowedDomain[]) => void,
  onError?: (err: any) => void
) {
  const path = 'allowed_domains';
  return onSnapshot(
    collection(db, path),
    snapshot => {
      const list: AllowedDomain[] = [];
      snapshot.forEach(docSnap => {
        list.push(docSnap.data() as AllowedDomain);
      });
      if (list.length > 0) {
        onUpdate(list);
      }
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

// =============================================================================
// CONSELHO DE ARBITRAGEM (ARBCOM) - FIRESTORE SYNC
// =============================================================================

export async function fetchArbitrationCasesFromFirestore(): Promise<ArbitrationCase[]> {
  const path = 'arbitration_cases';
  try {
    const snap = await getDocs(collection(db, path));
    const list: ArbitrationCase[] = [];
    snap.forEach(d => list.push(d.data() as ArbitrationCase));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    console.warn(`Firestore arbitration_cases fetch notice:`, err);
    return [];
  }
}

export async function saveArbitrationCaseToFirestore(caseItem: ArbitrationCase): Promise<void> {
  const path = 'arbitration_cases';
  try {
    await setDoc(doc(db, path, caseItem.id), caseItem, { merge: true });
    await writeSystemLog({
      level: 'INFO',
      service: 'ArbCom',
      message: `Processo arbitral ${caseItem.caseNumber} ("${caseItem.title}") sincronizado no Firestore`,
      details: { caseId: caseItem.id, status: caseItem.status, votesCount: caseItem.votes?.length || 0 },
    });
  } catch (err) {
    console.error('Error saving arbitration case to Firestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `${path}/${caseItem.id}`);
  }
}

export function subscribeToArbitrationCasesFromFirestore(
  onUpdate: (cases: ArbitrationCase[]) => void,
  onError?: (err: any) => void
) {
  const path = 'arbitration_cases';
  return onSnapshot(
    collection(db, path),
    snap => {
      const list: ArbitrationCase[] = [];
      snap.forEach(d => list.push(d.data() as ArbitrationCase));
      onUpdate(list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

// =============================================================================
// VERIFICAÇÃO DE CONTAS (CHECKUSER / FANTOCHES) - FIRESTORE SYNC
// =============================================================================

export async function fetchCheckUserInvestigationsFromFirestore(): Promise<CheckUserInvestigation[]> {
  const path = 'checkuser_investigations';
  try {
    const snap = await getDocs(collection(db, path));
    const list: CheckUserInvestigation[] = [];
    snap.forEach(d => list.push(d.data() as CheckUserInvestigation));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    console.warn(`Firestore checkuser_investigations fetch notice:`, err);
    return [];
  }
}

export async function saveCheckUserInvestigationToFirestore(item: CheckUserInvestigation): Promise<void> {
  const path = 'checkuser_investigations';
  try {
    await setDoc(doc(db, path, item.id), item, { merge: true });
    await writeSystemLog({
      level: 'WARN',
      service: 'CheckUser',
      message: `Investigação telemática de fantoches ${item.caseCode} (${item.primaryUser}) registrada no Firestore`,
      details: { caseId: item.id, status: item.status, confidenceScore: item.confidenceScore },
    });
  } catch (err) {
    console.error('Error saving checkuser investigation to Firestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `${path}/${item.id}`);
  }
}

export function subscribeToCheckUserInvestigationsFromFirestore(
  onUpdate: (items: CheckUserInvestigation[]) => void,
  onError?: (err: any) => void
) {
  const path = 'checkuser_investigations';
  return onSnapshot(
    collection(db, path),
    snap => {
      const list: CheckUserInvestigation[] = [];
      snap.forEach(d => list.push(d.data() as CheckUserInvestigation));
      onUpdate(list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

// =============================================================================
// AVALIAÇÃO DE DESBLOQUEIO - FIRESTORE SYNC
// =============================================================================

export async function fetchUnblockRequestsFromFirestore(): Promise<UnblockRequest[]> {
  const path = 'unblock_requests';
  try {
    const snap = await getDocs(collection(db, path));
    const list: UnblockRequest[] = [];
    snap.forEach(d => list.push(d.data() as UnblockRequest));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    console.warn(`Firestore unblock_requests fetch notice:`, err);
    return [];
  }
}

export async function saveUnblockRequestToFirestore(item: UnblockRequest): Promise<void> {
  const path = 'unblock_requests';
  try {
    await setDoc(doc(db, path, item.id), item, { merge: true });
    await writeSystemLog({
      level: 'INFO',
      service: 'UnblockReview',
      message: `Pedido de revisão de bloqueio do usuário "${item.username}" sincronizado no Firestore (${item.status})`,
      details: { requestId: item.id, status: item.status, resolvedBy: item.resolvedBy },
    });
  } catch (err) {
    console.error('Error saving unblock request to Firestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `${path}/${item.id}`);
  }
}

export function subscribeToUnblockRequestsFromFirestore(
  onUpdate: (items: UnblockRequest[]) => void,
  onError?: (err: any) => void
) {
  const path = 'unblock_requests';
  return onSnapshot(
    collection(db, path),
    snap => {
      const list: UnblockRequest[] = [];
      snap.forEach(d => list.push(d.data() as UnblockRequest));
      onUpdate(list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

// =============================================================================
// PEDIDO DE REMOÇÃO DE DADOS (OVERSIGHT / LGPD ART. 18) - FIRESTORE SYNC
// =============================================================================

export async function fetchDataRemovalsFromFirestore(): Promise<DataRemovalRequest[]> {
  const path = 'data_removals';
  try {
    const snap = await getDocs(collection(db, path));
    const list: DataRemovalRequest[] = [];
    snap.forEach(d => list.push(d.data() as DataRemovalRequest));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    console.warn(`Firestore data_removals fetch notice:`, err);
    return [];
  }
}

export async function saveDataRemovalToFirestore(item: DataRemovalRequest): Promise<void> {
  const path = 'data_removals';
  try {
    await setDoc(doc(db, path, item.id), item, { merge: true });
    await writeSystemLog({
      level: 'WARN',
      service: 'DataRemovalLGPD',
      message: `Requerimento de supressão/LGPD ${item.protocolNumber} (${item.targetSlug}) sincronizado no Firestore`,
      details: { protocol: item.protocolNumber, legalBasis: item.legalBasis, status: item.status },
    });
  } catch (err) {
    console.error('Error saving data removal to Firestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `${path}/${item.id}`);
  }
}

export function subscribeToDataRemovalsFromFirestore(
  onUpdate: (items: DataRemovalRequest[]) => void,
  onError?: (err: any) => void
) {
  const path = 'data_removals';
  return onSnapshot(
    collection(db, path),
    snap => {
      const list: DataRemovalRequest[] = [];
      snap.forEach(d => list.push(d.data() as DataRemovalRequest));
      onUpdate(list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

// =============================================================================
// CONTATO DE EMERGÊNCIA 24/7 - FIRESTORE SYNC
// =============================================================================

export async function fetchEmergencyReportsFromFirestore(): Promise<EmergencyContactReport[]> {
  const path = 'emergency_reports';
  try {
    const snap = await getDocs(collection(db, path));
    const list: EmergencyContactReport[] = [];
    snap.forEach(d => list.push(d.data() as EmergencyContactReport));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    console.warn(`Firestore emergency_reports fetch notice:`, err);
    return [];
  }
}

export async function saveEmergencyReportToFirestore(item: EmergencyContactReport): Promise<void> {
  const path = 'emergency_reports';
  const payload: EmergencyContactReport = {
    ...item,
    ...(item.userId || auth.currentUser?.uid ? { userId: item.userId || auth.currentUser?.uid } : {}),
  };
  try {
    await setDoc(doc(db, path, payload.id), payload, { merge: true });
    await writeSystemLog({
      level: 'FATAL',
      service: 'EmergencySOS',
      message: `ALERTA DE EMERGÊNCIA 24/7 PROTOCOLO ${item.protocol} DISPARADO NO FIRESTORE`,
      details: { protocol: item.protocol, category: item.category, urgency: item.urgency },
    });
  } catch (err) {
    console.error('Error saving emergency report to Firestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `${path}/${item.id}`);
  }
}

export function subscribeToEmergencyReportsFromFirestore(
  onUpdate: (items: EmergencyContactReport[]) => void,
  onError?: (err: any) => void
) {
  const path = 'emergency_reports';
  return onSnapshot(
    collection(db, path),
    snap => {
      const list: EmergencyContactReport[] = [];
      snap.forEach(d => list.push(d.data() as EmergencyContactReport));
      onUpdate(list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

// =============================================================================
// CONFORMIDADE LGPD & MARCO CIVIL - FIRESTORE SYNC
// =============================================================================

export async function fetchComplianceRecordFromFirestore(): Promise<any> {
  const path = 'compliance_records';
  try {
    const snap = await getDoc(doc(db, path, 'active_audit'));
    if (snap.exists()) {
      return snap.data();
    }
    return null;
  } catch (err) {
    console.warn(`Firestore compliance_records fetch notice:`, err);
    return null;
  }
}

export async function saveComplianceRecordToFirestore(record: any): Promise<void> {
  const path = 'compliance_records';
  try {
    await setDoc(doc(db, path, 'active_audit'), record, { merge: true });
    await writeSystemLog({
      level: 'INFO',
      service: 'ComplianceAudit',
      message: `Auditoria de conformidade LGPD e Marco Civil atualizada no Firestore`,
      details: { status: record.status, updatedAt: record.updatedAt },
    });
  } catch (err) {
    console.error('Error saving compliance record to Firestore:', err);
    handleFirestoreError(err, OperationType.WRITE, `${path}/active_audit`);
  }
}

export function subscribeToComplianceRecordFromFirestore(
  onUpdate: (record: any) => void,
  onError?: (err: any) => void
) {
  const path = 'compliance_records';
  return onSnapshot(
    doc(db, path, 'active_audit'),
    snap => {
      if (snap.exists()) {
        onUpdate(snap.data());
      } else {
        onUpdate(null);
      }
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, `${path}/active_audit`);
    }
  );
}

export async function deleteArbitrationCaseFromFirestore(caseId: string): Promise<void> {
  const path = 'arbitration_cases';
  try {
    await deleteDoc(doc(db, path, caseId));
    await writeSystemLog({
      level: 'WARN',
      service: 'ArbCom',
      message: `Processo arbitral ${caseId} removido do Firestore`,
      details: { caseId },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${caseId}`);
  }
}

export async function deleteCheckUserInvestigationFromFirestore(id: string): Promise<void> {
  const path = 'checkuser_investigations';
  try {
    await deleteDoc(doc(db, path, id));
    await writeSystemLog({
      level: 'WARN',
      service: 'CheckUser',
      message: `Investigação telemática ${id} removida do Firestore`,
      details: { id },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

export async function deleteUnblockRequestFromFirestore(id: string): Promise<void> {
  const path = 'unblock_requests';
  try {
    await deleteDoc(doc(db, path, id));
    await writeSystemLog({
      level: 'INFO',
      service: 'UnblockReview',
      message: `Solicitação de desbloqueio ${id} removida do Firestore`,
      details: { id },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

export async function deleteDataRemovalFromFirestore(id: string): Promise<void> {
  const path = 'data_removals';
  try {
    await deleteDoc(doc(db, path, id));
    await writeSystemLog({
      level: 'WARN',
      service: 'DataRemovalLGPD',
      message: `Registro de exclusão/LGPD ${id} expurgado do Firestore`,
      details: { id },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

export async function deleteEmergencyReportFromFirestore(id: string): Promise<void> {
  const path = 'emergency_reports';
  try {
    await deleteDoc(doc(db, path, id));
    await writeSystemLog({
      level: 'WARN',
      service: 'EmergencySOS',
      message: `Alerta de emergência ${id} arquivado e removido do Firestore`,
      details: { id },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

// =============================================================================
// USER PAGES (Páginas Pessoais de Usuários com Tags e Prevenção de Duplicatas)
// =============================================================================

function stripUndefinedFields<T extends Record<string, any>>(obj: T): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean;
}

export function buildWelcomeTalkPost(
  user: Pick<UserSession, 'username'>,
  tag: string
): UserPageTalkPost {
  const safeUsername = String(user.username || 'Wikipedian').trim() || 'Wikipedian';
  const safeTag = tag || '#0001';
  return {
    id: `talk-welcome-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    authorId: 'system',
    authorUsername: 'NotMediaWiki Boas-Vindas',
    authorTag: '#0001',
    authorAvatar: 'NW',
    authorRole: 'bureaucrat',
    text: `Olá ${safeUsername}! Seja muito bem-vindo(a) ao NotMediaWiki. Sua página de usuário e sua página de discussão pessoal foram criadas automaticamente com a tag exclusiva ${safeTag}. Sinta-se à vontade para editar artigos, consultar a aba "Tutorial de Infobox" e conversar com a comunidade por aqui!`,
    timestamp: new Date().toISOString(),
  };
}

export async function ensureUserPageInFirestore(user: UserSession): Promise<{ user: UserSession; userPage: UserPage }> {
  const allUsers = await fetchUsersFromFirestore();
  const sameNameUsers = allUsers.filter(u => u.username.toLowerCase() === user.username.toLowerCase() && u.id !== user.id);

  let tag = user.userTag;
  if (!tag || tag === '') {
    if (user.email && user.email.includes('mafersao1100')) {
      tag = '#1100';
    } else if (sameNameUsers.length > 0) {
      let num = 1;
      const existingTags = new Set(sameNameUsers.map(u => u.userTag).filter(Boolean));
      while (existingTags.has(`#${num.toString().padStart(4, '0')}`)) {
        num++;
      }
      tag = `#${num.toString().padStart(4, '0')}`;
    } else {
      const numPart = user.email ? (user.email.match(/\d+/g)?.join('') || '') : '';
      if (numPart.length >= 2) {
        tag = `#${numPart.substring(0, 4).padStart(4, '0')}`;
      } else {
        const hashVal = Math.abs(user.id.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 0)) % 9999 + 1;
        tag = `#${hashVal.toString().padStart(4, '0')}`;
      }
    }
  }

  const slug = `Usuário:${user.username}${tag}`;
  const userPageDocId = `userpage_${user.id}`;
  const pageRef = doc(db, 'user_pages', userPageDocId);
  const snap = await getDoc(pageRef);

  let userPage: UserPage;
  const roleTitle = user.role === 'bureaucrat' ? 'Burocrata' : user.role === 'sysop' ? 'Administrador' : user.role === 'moderator' ? 'Moderador' : 'Editor Comunitário';

  const canWriteTargetUserPage =
    !auth.currentUser ||
    auth.currentUser.uid === user.id ||
    hasBureaucratPrivileges(null, auth.currentUser.email);

  if (snap.exists()) {
    userPage = snap.data() as UserPage;
    const needsTagSync = !userPage.userTag || userPage.userTag !== tag;
    const needsWelcomePost = !Array.isArray(userPage.talkPosts) || userPage.talkPosts.length === 0;

    if (needsTagSync) {
      userPage.userTag = tag;
      userPage.slug = slug;
      userPage.displayName = `${user.username}${tag}`;
    }
    if (needsWelcomePost) {
      userPage.talkPosts = [buildWelcomeTalkPost(user, tag)];
      userPage.updatedAt = new Date().toISOString();
    }

    if (canWriteTargetUserPage && (needsTagSync || needsWelcomePost)) {
      if (needsTagSync) {
        await setDoc(pageRef, stripUndefinedFields(userPage), { merge: true });
      } else {
        await setDoc(
          pageRef,
          { talkPosts: userPage.talkPosts, updatedAt: userPage.updatedAt },
          { merge: true }
        );
      }
    }
  } else {
    const initialWikitext = buildInitialUserPageWikitext(user, tag, roleTitle);

    const userboxes: UserBoxItem[] = [
      { id: 'ub-role', label: user.role.toUpperCase(), text: `Este usuário é ${roleTitle} da enciclopédia`, bgClass: 'bg-purple-100 dark:bg-purple-950/70', textClass: 'text-purple-800 dark:text-purple-300' },
      { id: 'ub-wiki', label: 'WIKI', text: 'Contribuidor ativo da plataforma NotMediaWiki', bgClass: 'bg-blue-100 dark:bg-blue-950/70', textClass: 'text-blue-800 dark:text-blue-300' },
      { id: 'ub-sec', label: 'SEC', text: 'Conexão monitorada com verificação de integridade e VPN', bgClass: 'bg-emerald-100 dark:bg-emerald-950/70', textClass: 'text-emerald-800 dark:text-emerald-300' },
    ];

    const nowIso = new Date().toISOString();
    userPage = {
      id: userPageDocId,
      userId: user.id,
      username: user.username,
      userTag: tag,
      displayName: `${user.username}${tag}`,
      slug,
      wikitext: initialWikitext,
      role: user.role,
      avatar: user.avatar || user.username.substring(0, 2).toUpperCase(),
      ...(user.email ? { email: user.email } : {}),
      ...(user.photoURL ? { photoURL: user.photoURL } : {}),
      location: 'Brasil',
      badges: [roleTitle, 'Conta Verificada', 'Membro da Comunidade'],
      userboxes,
      talkPosts: [buildWelcomeTalkPost(user, tag)],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (canWriteTargetUserPage) {
      await setDoc(pageRef, stripUndefinedFields(userPage));
    }
  }

  const updatedUser: UserSession = {
    ...user,
    userTag: tag,
    discriminator: tag.replace('#', ''),
    userPageSlug: slug,
  };

  if (canWriteTargetUserPage) {
    try {
      await setDoc(doc(db, 'users', user.id), {
        userTag: tag,
        discriminator: tag.replace('#', ''),
        userPageSlug: slug,
      }, { merge: true });
    } catch (e) {
      console.warn('Silent notice: could not write userTag to users doc:', e);
    }
  }

  return { user: updatedUser, userPage };
}

export async function fetchUserPageFromFirestore(userIdOrSlug: string): Promise<UserPage | null> {
  const path = 'user_pages';
  try {
    // 1. Try directly by user page doc id
    const docId = userIdOrSlug.startsWith('userpage_') ? userIdOrSlug : `userpage_${userIdOrSlug}`;
    const snap = await getDoc(doc(db, path, docId));
    if (snap.exists()) {
      return snap.data() as UserPage;
    }

    // 2. Try by slug (e.g. Usuário:Nome#tag)
    const qSlug = query(collection(db, path), where('slug', '==', userIdOrSlug), limit(1));
    const slugSnap = await getDocs(qSlug);
    if (!slugSnap.empty) {
      return slugSnap.docs[0].data() as UserPage;
    }

    // 3. Try by displayName or username
    const qUser = query(collection(db, path), where('username', '==', userIdOrSlug), limit(1));
    const userSnap = await getDocs(qUser);
    if (!userSnap.empty) {
      return userSnap.docs[0].data() as UserPage;
    }

    return null;
  } catch (err) {
    console.warn('Error fetching user page from Firestore:', err);
    return null;
  }
}

export async function saveUserPageToFirestore(page: UserPage): Promise<void> {
  const path = 'user_pages';
  try {
    page.updatedAt = new Date().toISOString();
    await setDoc(doc(db, path, page.id), stripUndefinedFields(page), { merge: true });
    await writeSystemLog({
      level: 'INFO',
      service: 'UserPages',
      message: `Página pessoal do usuário ${page.displayName} (${page.slug}) atualizada no Firestore`,
      details: { pageId: page.id, slug: page.slug },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${page.id}`);
  }
}

export function subscribeToUserPage(pageIdOrSlug: string, callback: (page: UserPage | null) => void) {
  const path = 'user_pages';
  const docId = pageIdOrSlug.startsWith('userpage_') ? pageIdOrSlug : `userpage_${pageIdOrSlug}`;
  return onSnapshot(
    doc(db, path, docId),
    snap => {
      if (snap.exists()) {
        callback(snap.data() as UserPage);
      } else {
        callback(null);
      }
    },
    err => {
      console.warn('Notice: Real-time user page subscription error:', err);
      callback(null);
    }
  );
}

export async function addUserPageTalkPost(pageId: string, post: UserPageTalkPost): Promise<void> {
  const path = 'user_pages';
  try {
    const pageSnap = await getDoc(doc(db, path, pageId));
    if (pageSnap.exists()) {
      const pageData = pageSnap.data() as UserPage;
      const talkPosts = pageData.talkPosts || [];
      talkPosts.push(post);
      await setDoc(doc(db, path, pageId), { talkPosts, updatedAt: new Date().toISOString() }, { merge: true });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${pageId}`);
  }
}

// =============================================================================
// VPN & PROXY AUDIT RECORDS (Verificador de VPN no Login e Administração)
// =============================================================================

export async function saveVpnDetectionToFirestore(detection: VpnDetectionLog): Promise<void> {
  const path = 'vpn_detections';
  try {
    await setDoc(doc(db, path, detection.id), detection);
  } catch (err) {
    console.warn('Could not save VPN detection to Firestore:', err);
  }
}

export async function fetchVpnDetectionsFromFirestore(): Promise<VpnDetectionLog[]> {
  const path = 'vpn_detections';
  try {
    const q = query(collection(db, path), orderBy('detectedAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    const list: VpnDetectionLog[] = [];
    snap.forEach(d => list.push(d.data() as VpnDetectionLog));
    return list;
  } catch (err) {
    console.warn('Notice: Error fetching VPN detections:', err);
    return [];
  }
}

export function subscribeToVpnDetectionsFromFirestore(callback: (detections: VpnDetectionLog[]) => void) {
  const path = 'vpn_detections';
  const q = query(collection(db, path), orderBy('detectedAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    snap => {
      const list: VpnDetectionLog[] = [];
      snap.forEach(d => list.push(d.data() as VpnDetectionLog));
      callback(list);
    },
    err => {
      console.warn('Notice: VPN detections subscription error:', err);
      callback([]);
    }
  );
}

export async function deleteVpnDetectionFromFirestore(id: string): Promise<void> {
  const path = 'vpn_detections';
  try {
    await deleteDoc(doc(db, path, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

// =============================================================================
// CONSELHO DE ÉTICA: PESSOAS VIVAS E DERIVADOS (WP:BLP)
// =============================================================================

export async function fetchBlpEthicsCasesFromFirestore(): Promise<BlpEthicsCase[]> {
  const path = 'blp_ethics_cases';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    const list: BlpEthicsCase[] = [];
    snap.forEach(d => list.push(d.data() as BlpEthicsCase));
    return list;
  } catch (err) {
    console.warn('Notice: Error fetching BLP ethics cases from Firestore:', err);
    return [];
  }
}

export async function saveBlpEthicsCaseToFirestore(caseItem: BlpEthicsCase): Promise<void> {
  const path = 'blp_ethics_cases';
  try {
    await setDoc(doc(db, path, caseItem.id), caseItem, { merge: true });
    await writeSystemLog({
      level: 'WARN',
      service: 'BLPEthicsCouncil',
      message: `Caso ético de pessoa viva ${caseItem.caseNumber} ("${caseItem.targetPerson}") salvo no Firestore`,
      details: { caseId: caseItem.id, target: caseItem.targetPerson, status: caseItem.status },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${caseItem.id}`);
  }
}

export async function deleteBlpEthicsCaseFromFirestore(caseId: string): Promise<void> {
  const path = 'blp_ethics_cases';
  try {
    await deleteDoc(doc(db, path, caseId));
    await writeSystemLog({
      level: 'INFO',
      service: 'BLPEthicsCouncil',
      message: `Caso ético ${caseId} removido do Firestore`,
      details: { caseId },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${caseId}`);
  }
}

export function subscribeToBlpEthicsCasesFromFirestore(callback: (cases: BlpEthicsCase[]) => void) {
  const path = 'blp_ethics_cases';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    snap => {
      const list: BlpEthicsCase[] = [];
      snap.forEach(d => list.push(d.data() as BlpEthicsCase));
      callback(list);
    },
    err => {
      console.warn('Notice: BLP ethics subscription error:', err);
      callback([]);
    }
  );
}

// =============================================================================
// REAL-TIME CHAT (Mensagens instantâneas e busca de usuários para chat)
// =============================================================================

export async function fetchUserChatsFromFirestore(userId: string): Promise<DirectChat[]> {
  const path = 'direct_chats';
  const effectiveUid = auth.currentUser?.uid || userId;
  if (!effectiveUid) return [];
  try {
    const q = query(collection(db, path), where('participants', 'array-contains', effectiveUid), limit(50));
    const snap = await getDocs(q);
    const list: DirectChat[] = [];
    snap.forEach(d => list.push(d.data() as DirectChat));
    return list.sort((a, b) => new Date(b.lastMessageAt || b.createdAt).getTime() - new Date(a.lastMessageAt || a.createdAt).getTime());
  } catch (err) {
    console.warn('Error fetching user chats from Firestore:', err);
    return [];
  }
}

export function subscribeToUserChats(
  userId: string,
  callback: (chats: DirectChat[]) => void,
  onError?: (err: Error) => void
) {
  const path = 'direct_chats';
  const effectiveUid = auth.currentUser?.uid || userId;
  if (!effectiveUid) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, path), where('participants', 'array-contains', effectiveUid), limit(50));
  return onSnapshot(
    q,
    snap => {
      const list: DirectChat[] = [];
      snap.forEach(d => list.push(d.data() as DirectChat));
      callback(list.sort((a, b) => new Date(b.lastMessageAt || b.createdAt).getTime() - new Date(a.lastMessageAt || a.createdAt).getTime()));
    },
    err => {
      console.warn('Notice: User chats subscription error:', err);
      callback([]);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export async function createOrGetDirectChat(currentUser: UserSession, targetUser: UserSession): Promise<DirectChat> {
  if (!auth.currentUser) {
    throw new Error('É necessário estar autenticado com sua conta para iniciar um chat.');
  }

  const path = 'direct_chats';
  const myId = auth.currentUser.uid;
  const targetId = targetUser.id;
  const sortedIds = [myId, targetId].sort();
  const chatId = `chat_${sortedIds[0]}_${sortedIds[1]}`;
  const chatRef = doc(db, path, chatId);

  try {
    const snap = await getDoc(chatRef);
    if (snap.exists()) {
      return snap.data() as DirectChat;
    }
  } catch (err) {
    // If doc read failed only because it does not exist or rules evaluated, proceed to creation attempt
    console.warn('Notice: Direct chat pre-check notice:', err);
  }

  const participants = myId === targetId ? [myId] : [myId, targetId];
  const nowIso = new Date().toISOString();
  const myName = `${currentUser.username || 'Usuário'}${currentUser.userTag || ''}`;
  const targetName = `${targetUser.username || 'Usuário'}${targetUser.userTag || ''}`;
  const myAvatar = String(currentUser.avatar || currentUser.username?.substring(0, 2) || 'U').toUpperCase().slice(0, 8);
  const targetAvatar = String(targetUser.avatar || targetUser.username?.substring(0, 2) || 'U').toUpperCase().slice(0, 8);

  const newChat: DirectChat = {
    id: chatId,
    participants,
    participantNames: {
      [myId]: myName,
      [targetId]: targetName,
    },
    participantAvatars: {
      [myId]: myAvatar,
      [targetId]: targetAvatar,
    },
    participantTags: {
      [myId]: currentUser.userTag || '',
      [targetId]: targetUser.userTag || '',
    },
    lastMessage: 'Chat iniciado.',
    lastMessageAt: nowIso,
    lastMessageSenderId: myId,
    unreadCount: {
      [myId]: 0,
      [targetId]: 0,
    },
    createdAt: nowIso,
  };

  try {
    await setDoc(chatRef, newChat);
    return newChat;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${chatId}`);
  }
}

export async function fetchChatMessagesFromFirestore(chatId: string): Promise<ChatMessage[]> {
  if (!auth.currentUser || !chatId) return [];
  const path = `direct_chats/${chatId}/messages`;
  try {
    const q = query(collection(db, path), orderBy('timestamp', 'asc'), limit(150));
    const snap = await getDocs(q);
    const messages: ChatMessage[] = [];
    snap.forEach(d => messages.push(d.data() as ChatMessage));
    return messages;
  } catch (err) {
    console.warn('Error fetching chat messages:', err);
    return [];
  }
}

export function subscribeToChatMessages(
  chatId: string,
  callback: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
) {
  if (!auth.currentUser || !chatId) {
    callback([]);
    return () => {};
  }
  const path = `direct_chats/${chatId}/messages`;
  const q = query(collection(db, path), orderBy('timestamp', 'asc'), limit(150));
  return onSnapshot(
    q,
    snap => {
      const messages: ChatMessage[] = [];
      snap.forEach(d => messages.push(d.data() as ChatMessage));
      callback(messages);
    },
    err => {
      const errInfo: FirestoreErrorInfo = {
        error: err instanceof Error ? err.message : String(err),
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
          emailVerified: auth.currentUser?.emailVerified,
        },
        operationType: OperationType.LIST,
        path,
      };
      console.warn('Notice: Chat messages subscription error:', err, JSON.stringify(errInfo));
      callback([]);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export async function sendChatMessageToFirestore(
  chatId: string,
  message: Omit<ChatMessage, 'id' | 'timestamp'>
): Promise<ChatMessage> {
  if (!auth.currentUser) {
    throw new Error('É necessário estar autenticado com sua conta para enviar mensagens.');
  }

  const effectiveSenderId = auth.currentUser.uid;
  const trimmedText = String(message.text || '').trim().slice(0, 4000);
  if (!trimmedText) {
    throw new Error('A mensagem não pode estar vazia.');
  }

  const path = `direct_chats/${chatId}/messages`;
  const messageId = `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const nowIso = new Date().toISOString();
  const fullMessage: ChatMessage = {
    id: messageId,
    chatId,
    senderId: effectiveSenderId,
    senderUsername: String(message.senderUsername || auth.currentUser.displayName || 'Usuário').trim().slice(0, 255) || 'Usuário',
    senderTag: String(message.senderTag || '').slice(0, 32),
    senderAvatar: String(message.senderAvatar || 'U').slice(0, 64),
    senderRole: message.senderRole || 'editor',
    text: trimmedText,
    timestamp: nowIso,
    read: Boolean(message.read),
  };

  try {
    const chatRef = doc(db, 'direct_chats', chatId);
    const chatSnap = await getDoc(chatRef);
    if (!chatSnap.exists()) {
      await setDoc(chatRef, {
        id: chatId,
        participants: [effectiveSenderId],
        participantNames: { [effectiveSenderId]: `${fullMessage.senderUsername}${fullMessage.senderTag}` },
        participantAvatars: { [effectiveSenderId]: fullMessage.senderAvatar },
        participantTags: { [effectiveSenderId]: fullMessage.senderTag },
        lastMessage: trimmedText,
        lastMessageAt: nowIso,
        lastMessageSenderId: effectiveSenderId,
        unreadCount: { [effectiveSenderId]: 0 },
        createdAt: nowIso,
      });
    }

    await setDoc(doc(db, path, messageId), fullMessage);
    await setDoc(
      chatRef,
      {
        lastMessage: trimmedText,
        lastMessageAt: fullMessage.timestamp,
        lastMessageSenderId: effectiveSenderId,
      },
      { merge: true }
    );
    return fullMessage;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${messageId}`);
  }
}

// ============================================================================
// 3.05.3.af & 3.05.8.b - DAILY CHECKLIST & MONTHLY POINTS GAMIFICATION SYSTEM
// 3.05.8.b.a - Fazer login no Wiki-Site (1 ponto)
// 3.05.8.b.b - Fazer uma contribuição (0.20 pontos)
// 3.05.8.b.c - Fazer avaliação de um artigo (1 ponto)
// ============================================================================

export function getTodayDateString(): string {
  const now = new Date();
  return now.toISOString().split('T')[0]; // YYYY-MM-DD
}

export function getCurrentMonthString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`; // YYYY-MM
}

export function createDefaultDailyChecklist(userId: string, username: string, dateStr: string): UserDailyChecklist {
  const monthStr = dateStr.substring(0, 7);
  return {
    id: `${userId}_${dateStr}`,
    userId,
    username,
    date: dateStr,
    month: monthStr,
    items: {
      login: { completed: false, points: 1.0 },
      contribution: { completed: false, points: 0.2, count: 0 },
      rating: { completed: false, points: 1.0 },
    },
    dailyPointsEarned: 0,
    maxPossibleDailyPoints: 2.2,
    completedAll: false,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultMonthlyLedger(userId: string, username: string, monthStr: string): UserMonthlyPointsLedger {
  return {
    id: `${userId}_${monthStr}`,
    userId,
    username,
    month: monthStr,
    totalMonthlyPoints: 0,
    totalDaysActive: 0,
    loginPointsTotal: 0,
    contributionPointsTotal: 0,
    ratingPointsTotal: 0,
    lastActiveDate: getTodayDateString(),
    streakDays: 0,
    history: [],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Fetches the daily checklist for a given user and date from Firestore
 */
export async function fetchDailyChecklistFromFirestore(
  userId: string,
  dateStr = getTodayDateString()
): Promise<UserDailyChecklist | null> {
  const docId = `${userId}_${dateStr}`;
  const path = `user_daily_checklists/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'user_daily_checklists', docId));
    if (snap.exists()) {
      return snap.data() as UserDailyChecklist;
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
    return null;
  }
}

/**
 * Fetches the monthly points ledger for a user and month from Firestore
 */
export async function fetchMonthlyPointsFromFirestore(
  userId: string,
  monthStr = getCurrentMonthString()
): Promise<UserMonthlyPointsLedger | null> {
  const docId = `${userId}_${monthStr}`;
  const path = `user_monthly_points/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'user_monthly_points', docId));
    if (snap.exists()) {
      return snap.data() as UserMonthlyPointsLedger;
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
    return null;
  }
}

/**
 * Records a checklist activity (login = 1 pt, contribution = 0.20 pt, rating = 1 pt)
 * Calculates daily points earned (up to 2.20) and updates the monthly points ledger
 */
export async function recordDailyChecklistAction(
  userId: string,
  username: string,
  action: 'login' | 'contribution' | 'rating',
  meta?: { articleSlug?: string; ratingStars?: number }
): Promise<{ checklist: UserDailyChecklist; pointsAdded: number; newTotalDaily: number; newMonthlyTotal: number }> {
  const dateStr = getTodayDateString();
  const monthStr = getCurrentMonthString();
  const checklistDocId = `${userId}_${dateStr}`;
  const ledgerDocId = `${userId}_${monthStr}`;

  // 1. Load or initialize daily checklist
  let checklist = await fetchDailyChecklistFromFirestore(userId, dateStr);
  if (!checklist) {
    checklist = createDefaultDailyChecklist(userId, username, dateStr);
  }

  let pointsAdded = 0;
  const nowIso = new Date().toISOString();

  if (action === 'login') {
    if (!checklist.items.login.completed) {
      checklist.items.login.completed = true;
      checklist.items.login.completedAt = nowIso;
      pointsAdded += 1.0;
    }
  } else if (action === 'contribution') {
    const currentCount = checklist.items.contribution.count || 0;
    checklist.items.contribution.count = currentCount + 1;
    if (meta?.articleSlug) {
      checklist.items.contribution.lastArticleSlug = meta.articleSlug;
    }
    if (!checklist.items.contribution.completed) {
      checklist.items.contribution.completed = true;
      checklist.items.contribution.completedAt = nowIso;
      pointsAdded += 0.2;
    }
  } else if (action === 'rating') {
    if (meta?.articleSlug) {
      checklist.items.rating.lastArticleSlug = meta.articleSlug;
    }
    if (meta?.ratingStars) {
      checklist.items.rating.stars = meta.ratingStars;
    }
    if (!checklist.items.rating.completed) {
      checklist.items.rating.completed = true;
      checklist.items.rating.completedAt = nowIso;
      pointsAdded += 1.0;
    }
  }

  // Recalculate daily total points
  let dailyTotal = 0;
  if (checklist.items.login.completed) dailyTotal += 1.0;
  if (checklist.items.contribution.completed) dailyTotal += 0.2;
  if (checklist.items.rating.completed) dailyTotal += 1.0;

  checklist.dailyPointsEarned = Math.round(dailyTotal * 100) / 100;
  checklist.completedAll =
    checklist.items.login.completed &&
    checklist.items.contribution.completed &&
    checklist.items.rating.completed;
  checklist.updatedAt = nowIso;

  // Persist updated daily checklist in Firestore
  try {
    await setDoc(doc(db, 'user_daily_checklists', checklistDocId), checklist);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_daily_checklists/${checklistDocId}`);
  }

  // 2. Load or initialize monthly ledger
  let ledger = await fetchMonthlyPointsFromFirestore(userId, monthStr);
  if (!ledger) {
    ledger = createDefaultMonthlyLedger(userId, username, monthStr);
  }

  if (pointsAdded > 0) {
    ledger.totalMonthlyPoints = Math.round((ledger.totalMonthlyPoints + pointsAdded) * 100) / 100;

    if (action === 'login') ledger.loginPointsTotal = Math.round((ledger.loginPointsTotal + 1.0) * 100) / 100;
    if (action === 'contribution') ledger.contributionPointsTotal = Math.round((ledger.contributionPointsTotal + 0.2) * 100) / 100;
    if (action === 'rating') ledger.ratingPointsTotal = Math.round((ledger.ratingPointsTotal + 1.0) * 100) / 100;

    // Update history list
    const existingHistIdx = ledger.history.findIndex(h => h.date === dateStr);
    const completedItemsList: string[] = [];
    if (checklist.items.login.completed) completedItemsList.push('Login (3.05.8.b.a)');
    if (checklist.items.contribution.completed) completedItemsList.push('Contribuição (3.05.8.b.b)');
    if (checklist.items.rating.completed) completedItemsList.push('Avaliação (3.05.8.b.c)');

    if (existingHistIdx >= 0) {
      ledger.history[existingHistIdx].points = checklist.dailyPointsEarned;
      ledger.history[existingHistIdx].itemsCompleted = completedItemsList;
    } else {
      ledger.history.push({
        date: dateStr,
        points: checklist.dailyPointsEarned,
        itemsCompleted: completedItemsList,
      });
      ledger.totalDaysActive += 1;
    }

    // Check streak
    if (ledger.lastActiveDate !== dateStr) {
      ledger.streakDays = (ledger.streakDays || 0) + 1;
      ledger.lastActiveDate = dateStr;
    }

    ledger.updatedAt = nowIso;

    // Persist ledger in Firestore
    try {
      await setDoc(doc(db, 'user_monthly_points', ledgerDocId), ledger);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `user_monthly_points/${ledgerDocId}`);
    }
  }

  return {
    checklist,
    pointsAdded,
    newTotalDaily: checklist.dailyPointsEarned,
    newMonthlyTotal: ledger.totalMonthlyPoints,
  };
}

/**
 * Real-time subscription to a user's daily checklist
 */
export function subscribeToDailyChecklist(
  userId: string,
  callback: (checklist: UserDailyChecklist | null) => void,
  dateStr = getTodayDateString()
): () => void {
  const docId = `${userId}_${dateStr}`;
  const docRef = doc(db, 'user_daily_checklists', docId);

  return onSnapshot(
    docRef,
    snap => {
      if (snap.exists()) {
        callback(snap.data() as UserDailyChecklist);
      } else {
        callback(null);
      }
    },
    error => {
      console.warn(`[Firestore] Daily checklist subscription error for ${docId}:`, error);
      callback(null);
    }
  );
}

/**
 * Real-time subscription to a user's monthly points ledger
 */
export function subscribeToMonthlyPoints(
  userId: string,
  callback: (ledger: UserMonthlyPointsLedger | null) => void,
  monthStr = getCurrentMonthString()
): () => void {
  const docId = `${userId}_${monthStr}`;
  const docRef = doc(db, 'user_monthly_points', docId);

  return onSnapshot(
    docRef,
    snap => {
      if (snap.exists()) {
        callback(snap.data() as UserMonthlyPointsLedger);
      } else {
        callback(null);
      }
    },
    error => {
      console.warn(`[Firestore] Monthly points subscription error for ${docId}:`, error);
      callback(null);
    }
  );
}

/**
 * Fetches all monthly ledgers for the leaderboard in the current month
 */
export async function fetchMonthlyLeaderboard(monthStr = getCurrentMonthString()): Promise<UserMonthlyPointsLedger[]> {
  const path = 'user_monthly_points';
  try {
    const q = query(collection(db, path), where('month', '==', monthStr), orderBy('totalMonthlyPoints', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as UserMonthlyPointsLedger);
  } catch (err) {
    // If composite index is pending, fallback without orderBy
    try {
      const qFallback = query(collection(db, path), where('month', '==', monthStr));
      const snapFallback = await getDocs(qFallback);
      const items = snapFallback.docs.map(d => d.data() as UserMonthlyPointsLedger);
      return items.sort((a, b) => b.totalMonthlyPoints - a.totalMonthlyPoints);
    } catch (e) {
      handleFirestoreError(e, OperationType.LIST, path);
      return [];
    }
  }
}

// ============================================================================
// 3.05.8.b.c - ARTICLE RATINGS & EVALUATIONS SYSTEM
// ============================================================================

/**
 * Submits an evaluation / rating for an article and awards daily checklist points
 */
export async function submitArticleRatingToFirestore(
  ratingData: Omit<ArticleRating, 'id' | 'createdAt'>
): Promise<ArticleRating> {
  const ratingId = `rate-${ratingData.articleSlug}-${ratingData.userId}-${Date.now()}`;
  const fullRating: ArticleRating = {
    ...ratingData,
    id: ratingId,
    createdAt: new Date().toISOString(),
  };

  const path = 'article_ratings';
  try {
    await setDoc(doc(db, path, ratingId), fullRating);

    // Also trigger daily checklist rating point (1 pt)
    await recordDailyChecklistAction(ratingData.userId, ratingData.username, 'rating', {
      articleSlug: ratingData.articleSlug,
      ratingStars: ratingData.rating,
    });

    await writeSystemLog({
      level: 'INFO',
      service: 'ArticleRating',
      message: `Usuário ${ratingData.username} avaliou artigo "${ratingData.articleSlug}" com nota ${ratingData.rating}/5 (+1 pt no checklist)`,
      details: { action: 'SUBMIT_EVALUATION', articleSlug: ratingData.articleSlug, rating: ratingData.rating },
    });

    return fullRating;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${ratingId}`);
    return fullRating;
  }
}

/**
 * Fetches ratings for an article
 */
export async function fetchArticleRatingsFromFirestore(articleSlug: string): Promise<ArticleRating[]> {
  const path = 'article_ratings';
  try {
    const q = query(collection(db, path), where('articleSlug', '==', articleSlug), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as ArticleRating);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

/**
 * Real-time subscription to ratings for an article
 */
export function subscribeToArticleRatings(
  articleSlug: string,
  callback: (ratings: ArticleRating[]) => void
): () => void {
  const path = 'article_ratings';
  const q = query(collection(db, path), where('articleSlug', '==', articleSlug), limit(50));

  return onSnapshot(
    q,
    snap => {
      const ratings = snap.docs.map(d => d.data() as ArticleRating);
      callback(ratings);
    },
    err => {
      console.warn(`[Firestore] Ratings subscription error for ${articleSlug}:`, err);
      callback([]);
    }
  );
}

// =============================================================================
// ARTICLE QUALITY VOTING & USER KARMA SYSTEM
// =============================================================================

export function calculateKarmaRank(karma: number): {
  rankTitle: string;
  rankIcon: string;
  rankColor: string;
  badgeLevel: 'iniciante' | 'confiavel' | 'destaque' | 'guardiao' | 'curador' | 'mestre';
  nextRankKarma?: number;
  progressToNextRank?: number;
} {
  const safeKarma = Math.max(0, karma || 0);
  if (safeKarma >= 1000) {
    return {
      rankTitle: 'Mestre Wikimediano',
      rankIcon: '👑',
      rankColor: 'text-amber-500 bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700',
      badgeLevel: 'mestre',
      progressToNextRank: 100,
    };
  }
  if (safeKarma >= 500) {
    return {
      rankTitle: 'Curador da Enciclopédia',
      rankIcon: '💎',
      rankColor: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/70 border-cyan-300 dark:border-cyan-700',
      badgeLevel: 'curador',
      nextRankKarma: 1000,
      progressToNextRank: Math.min(100, Math.round(((safeKarma - 500) / 500) * 100)),
    };
  }
  if (safeKarma >= 250) {
    return {
      rankTitle: 'Guardião do Conhecimento',
      rankIcon: '🛡️',
      rankColor: 'text-purple-600 bg-purple-50 dark:bg-purple-950/70 border-purple-300 dark:border-purple-700',
      badgeLevel: 'guardiao',
      nextRankKarma: 500,
      progressToNextRank: Math.min(100, Math.round(((safeKarma - 250) / 250) * 100)),
    };
  }
  if (safeKarma >= 100) {
    return {
      rankTitle: 'Editor Destaque',
      rankIcon: '⭐',
      rankColor: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700',
      badgeLevel: 'destaque',
      nextRankKarma: 250,
      progressToNextRank: Math.min(100, Math.round(((safeKarma - 100) / 150) * 100)),
    };
  }
  if (safeKarma >= 30) {
    return {
      rankTitle: 'Colaborador Confiável',
      rankIcon: '🥉',
      rankColor: 'text-blue-600 bg-blue-50 dark:bg-blue-950/70 border-blue-300 dark:border-blue-700',
      badgeLevel: 'confiavel',
      nextRankKarma: 100,
      progressToNextRank: Math.min(100, Math.round(((safeKarma - 30) / 70) * 100)),
    };
  }
  return {
    rankTitle: 'Editor Novato',
    rankIcon: '🌱',
    rankColor: 'text-slate-600 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700',
    badgeLevel: 'iniciante',
    nextRankKarma: 30,
    progressToNextRank: Math.min(100, Math.round((safeKarma / 30) * 100)),
  };
}

/**
 * Submits or toggles a like/dislike quality feedback vote on an article.
 * When an upvote is cast, awards +10 Karma to the article's editor.
 */
export async function submitArticleVoteToFirestore(params: {
  articleSlug: string;
  vote: VoteType;
  currentUser: UserSession;
  authorUid?: string;
  authorName?: string;
}): Promise<{ vote: ArticleVote | null; action: 'created' | 'updated' | 'removed' }> {
  const path = 'article_votes';
  const cleanSlug = params.articleSlug.trim().replace(/\s+/g, '_');
  const voteDocId = `${cleanSlug}_${params.currentUser.id}`;
  const now = new Date().toISOString();

  const voteDocRef = doc(db, path, voteDocId);
  const existingSnap = await getDoc(voteDocRef);

  let karmaDelta = 0;
  let posDelta = 0;
  let negDelta = 0;
  let action: 'created' | 'updated' | 'removed' = 'created';
  let finalVote: ArticleVote | null = null;

  if (existingSnap.exists()) {
    const existing = existingSnap.data() as ArticleVote;
    if (existing.vote === params.vote) {
      // Toggle off / remove vote
      await deleteDoc(voteDocRef);
      action = 'removed';
      finalVote = null;
      if (existing.vote === 'up') {
        karmaDelta = -10;
        posDelta = -1;
      } else {
        negDelta = -1;
      }
    } else {
      // Switch vote (up -> down or down -> up)
      finalVote = {
        id: voteDocId,
        articleSlug: cleanSlug,
        userId: params.currentUser.id,
        username: params.currentUser.username,
        vote: params.vote,
        authorUid: params.authorUid || existing.authorUid,
        authorName: params.authorName || existing.authorName,
        createdAt: existing.createdAt || now,
        updatedAt: now,
      };
      await setDoc(voteDocRef, finalVote);
      action = 'updated';
      if (params.vote === 'up') {
        karmaDelta = 10;
        posDelta = 1;
        negDelta = -1;
      } else {
        karmaDelta = -10;
        posDelta = -1;
        negDelta = 1;
      }
    }
  } else {
    // Brand new vote
    finalVote = {
      id: voteDocId,
      articleSlug: cleanSlug,
      userId: params.currentUser.id,
      username: params.currentUser.username,
      vote: params.vote,
      authorUid: params.authorUid,
      authorName: params.authorName,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(voteDocRef, finalVote);
    action = 'created';
    if (params.vote === 'up') {
      karmaDelta = 10;
      posDelta = 1;
    } else {
      negDelta = 1;
    }
  }

  // Award / adjust author's Karma if author is identified and not self-voting
  const targetAuthorId = params.authorUid;
  if (targetAuthorId && targetAuthorId !== params.currentUser.id) {
    try {
      const authorRef = doc(db, 'users', targetAuthorId);
      const authorSnap = await getDoc(authorRef);
      if (authorSnap.exists()) {
        const authorData = authorSnap.data();
        const prevKarma = authorData.karma !== undefined ? authorData.karma : (((authorData.editCount || 0) * 5) + 10);
        const prevPos = authorData.positiveVotesReceived || 0;
        const prevNeg = authorData.negativeVotesReceived || 0;

        const newKarma = Math.max(0, prevKarma + karmaDelta);
        const newPos = Math.max(0, prevPos + posDelta);
        const newNeg = Math.max(0, prevNeg + negDelta);

        await setDoc(authorRef, {
          karma: newKarma,
          positiveVotesReceived: newPos,
          negativeVotesReceived: newNeg,
          syncedToCloudAt: now,
        }, { merge: true });
      }
    } catch (authorErr) {
      console.warn('Could not update author karma in users collection:', authorErr);
    }
  }

  // System audit log
  await writeSystemLog({
    level: 'INFO',
    service: 'QualityVoting',
    message: `Voto ${action.toUpperCase()} (${params.vote === 'up' ? '+1 Curtida' : '-1 Descurtida'}) no artigo "${cleanSlug}" por ${params.currentUser.username}${targetAuthorId ? ` (Karma editor ${targetAuthorId}: ${karmaDelta >= 0 ? '+' : ''}${karmaDelta})` : ''}`,
    details: { articleSlug: cleanSlug, vote: params.vote, action, karmaDelta, authorUid: targetAuthorId },
  }).catch(() => {});

  return { vote: finalVote, action };
}

/**
 * Real-time subscription to quality feedback votes for an article
 */
export function subscribeToArticleVotes(
  articleSlug: string,
  currentUserId: string | undefined,
  callback: (summary: ArticleVoteSummary, votes: ArticleVote[]) => void
): () => void {
  const path = 'article_votes';
  const cleanSlug = articleSlug.trim().replace(/\s+/g, '_');
  const q = query(collection(db, path), where('articleSlug', '==', cleanSlug));

  return onSnapshot(
    q,
    snap => {
      const votes = snap.docs.map(d => d.data() as ArticleVote);
      let upvotes = 0;
      let downvotes = 0;
      let userVote: VoteType | null = null;

      for (const v of votes) {
        if (v.vote === 'up') upvotes++;
        else if (v.vote === 'down') downvotes++;

        if (currentUserId && v.userId === currentUserId) {
          userVote = v.vote;
        }
      }

      const totalVotes = upvotes + downvotes;
      const score = upvotes - downvotes;
      const approvalPercentage = totalVotes > 0 ? Math.round((upvotes / totalVotes) * 100) : 100;

      callback(
        {
          upvotes,
          downvotes,
          totalVotes,
          score,
          approvalPercentage,
          userVote,
        },
        votes
      );
    },
    err => {
      console.warn(`[Firestore] Votes subscription error for ${cleanSlug}:`, err);
      callback(
        {
          upvotes: 0,
          downvotes: 0,
          totalVotes: 0,
          score: 0,
          approvalPercentage: 100,
          userVote: null,
        },
        []
      );
    }
  );
}

/**
 * Fetches the Karma profile and statistics for a given user
 */
export async function fetchUserKarmaProfile(userId: string): Promise<UserKarmaProfile> {
  let username = 'Usuário';
  let totalEdits = 0;
  let storedKarma: number | undefined;
  let positiveVotesReceived = 0;
  let negativeVotesReceived = 0;

  try {
    const userDocSnap = await getDoc(doc(db, 'users', userId));
    if (userDocSnap.exists()) {
      const data = userDocSnap.data();
      username = data.displayName || data.username || username;
      totalEdits = data.editCount || 0;
      storedKarma = data.karma;
      positiveVotesReceived = data.positiveVotesReceived || 0;
      negativeVotesReceived = data.negativeVotesReceived || 0;
    }
  } catch (e) {
    console.warn('Error reading user doc for karma:', e);
  }

  // Also query article_votes where authorUid == userId to guarantee accuracy
  let upvotesFromArticles = 0;
  let downvotesFromArticles = 0;
  try {
    const q = query(collection(db, 'article_votes'), where('authorUid', '==', userId));
    const snap = await getDocs(q);
    snap.forEach(docSnap => {
      const v = docSnap.data() as ArticleVote;
      if (v.vote === 'up') upvotesFromArticles++;
      else if (v.vote === 'down') downvotesFromArticles++;
    });
  } catch (e) {
    // fallback to stored values
  }

  const effectivePos = Math.max(positiveVotesReceived, upvotesFromArticles);
  const effectiveNeg = Math.max(negativeVotesReceived, downvotesFromArticles);
  const totalVotesReceived = effectivePos + effectiveNeg;
  const approvalRate = totalVotesReceived > 0 ? Math.round((effectivePos / totalVotesReceived) * 100) : 100;

  // Karma calculation: base 10 + (edits * 5) + (positive votes * 10)
  const calculatedKarma = storedKarma !== undefined
    ? Math.max(storedKarma, (effectivePos * 10) + (totalEdits * 5) + 10)
    : (effectivePos * 10) + (totalEdits * 5) + 10;

  const rankInfo = calculateKarmaRank(calculatedKarma);

  return {
    userId,
    username,
    karma: calculatedKarma,
    rankTitle: rankInfo.rankTitle,
    rankIcon: rankInfo.rankIcon,
    rankColor: rankInfo.rankColor,
    badgeLevel: rankInfo.badgeLevel,
    positiveVotesReceived: effectivePos,
    negativeVotesReceived: effectiveNeg,
    totalEdits,
    approvalRate,
    nextRankKarma: rankInfo.nextRankKarma,
    progressToNextRank: rankInfo.progressToNextRank,
  };
}

/**
 * Real-time subscription to a user's Karma profile
 */
export function subscribeToUserKarmaProfile(
  userId: string,
  callback: (profile: UserKarmaProfile) => void
): () => void {
  return onSnapshot(
    doc(db, 'users', userId),
    async () => {
      const profile = await fetchUserKarmaProfile(userId);
      callback(profile);
    },
    err => {
      console.warn(`[Firestore] Karma subscription error for ${userId}:`, err);
    }
  );
}

/**
 * Fetches top editors by Karma
 */
export async function fetchTopKarmaEditorsFromFirestore(limitCount: number = 10): Promise<UserSession[]> {
  try {
    const users = await fetchUsersFromFirestore();
    return users
      .sort((a, b) => (b.karma || 0) - (a.karma || 0))
      .slice(0, limitCount);
  } catch (err) {
    console.warn('Error fetching top karma editors:', err);
    return [];
  }
}

// =============================================================================
// GLOBAL SITE NOTICES (SiteNotice) - FIRESTORE SYNC & ADMIN MANAGEMENT
// =============================================================================

export interface SaveSiteNoticeInput {
  id?: string;
  title: string;
  message: string;
  severity: SiteNoticeSeverity;
  enabled: boolean;
  dismissible: boolean;
  linkLabel?: string;
  linkUrl?: string;
  priority?: number;
  startsAt?: string;
  endsAt?: string;
  createdAt?: string;
}

function normalizeSiteNoticeDoc(raw: Record<string, any>, fallbackId: string): SiteNotice {
  const severity: SiteNoticeSeverity =
    raw.severity === 'warning' ||
    raw.severity === 'critical' ||
    raw.severity === 'success'
      ? raw.severity
      : 'info';

  return {
    id: String(raw.id || fallbackId),
    title: String(raw.title || '').slice(0, 160),
    message: String(raw.message || '').slice(0, 1000),
    severity,
    enabled: Boolean(raw.enabled),
    dismissible: raw.dismissible !== undefined ? Boolean(raw.dismissible) : true,
    linkLabel: typeof raw.linkLabel === 'string' && raw.linkLabel.trim() ? raw.linkLabel.slice(0, 80) : undefined,
    linkUrl: typeof raw.linkUrl === 'string' && raw.linkUrl.trim() ? sanitizeSiteNoticeUrl(raw.linkUrl) || undefined : undefined,
    priority: Number.isFinite(Number(raw.priority)) ? Math.max(0, Math.min(1000, Math.round(Number(raw.priority)))) : 100,
    startsAt: typeof raw.startsAt === 'string' && raw.startsAt.trim() ? raw.startsAt.slice(0, 64) : undefined,
    endsAt: typeof raw.endsAt === 'string' && raw.endsAt.trim() ? raw.endsAt.slice(0, 64) : undefined,
    updatedBy: String(raw.updatedBy || 'Administrador'),
    updatedByUid: String(raw.updatedByUid || ''),
    updatedByRole: typeof raw.updatedByRole === 'string' ? raw.updatedByRole : undefined,
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || raw.createdAt || new Date().toISOString()),
  };
}

/**
 * Fetches all SiteNotice records directly from Firestore /site_notices (strict error handling for admin UI)
 */
export async function fetchSiteNoticesFromFirestoreStrict(): Promise<SiteNotice[]> {
  const path = 'site_notices';
  try {
    const snap = await getDocs(collection(db, path));
    const notices: SiteNotice[] = [];
    snap.forEach(docSnap => {
      notices.push(normalizeSiteNoticeDoc(docSnap.data(), docSnap.id));
    });
    return sortSiteNotices(notices);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Fetches all SiteNotice records from Firestore /site_notices with safe fallback for public visitors
 */
export async function fetchSiteNoticesFromFirestore(): Promise<SiteNotice[]> {
  try {
    return await fetchSiteNoticesFromFirestoreStrict();
  } catch (err) {
    console.warn('Notice: Could not fetch site notices from Firestore:', err);
    return [];
  }
}

/**
 * Subscribes to real-time SiteNotice changes in Firestore /site_notices
 */
export function subscribeToSiteNoticesFromFirestore(
  onUpdate: (notices: SiteNotice[]) => void,
  onError?: (err: any) => void
) {
  const path = 'site_notices';
  return onSnapshot(
    collection(db, path),
    snapshot => {
      const notices: SiteNotice[] = [];
      snapshot.forEach(docSnap => {
        notices.push(normalizeSiteNoticeDoc(docSnap.data(), docSnap.id));
      });
      onUpdate(sortSiteNotices(notices));
    },
    err => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

/**
 * Creates or updates a SiteNotice document in Firestore /site_notices/{noticeId}
 */
export async function saveSiteNoticeToFirestore(
  input: SaveSiteNoticeInput,
  currentUser?: UserSession | null
): Promise<SiteNotice> {
  const path = 'site_notices';
  const firebaseUser = auth.currentUser;
  const authEmail = firebaseUser?.email || currentUser?.email || null;

  if (!firebaseUser) {
    throw new Error('Autenticação Firebase via Google obrigatória para salvar avisos globais.');
  }

  const roleLower = (currentUser?.role || '').toLowerCase();
  const isAuthorizedAdmin =
    hasBureaucratPrivileges(currentUser, authEmail) || roleLower === 'admin';

  if (!isAuthorizedAdmin) {
    throw new Error('Permissão negada: apenas administradores e burocratas podem gerenciar avisos globais.');
  }

  const title = (input.title || '').trim();
  const message = (input.message || '').trim();
  if (!title) {
    throw new Error('O título do aviso global é obrigatório.');
  }
  if (!message) {
    throw new Error('A mensagem do aviso global é obrigatória.');
  }

  const rawUrl = (input.linkUrl || '').trim();
  let safeLinkUrl = '';
  if (rawUrl) {
    const validated = sanitizeSiteNoticeUrl(rawUrl);
    if (!validated) {
      throw new Error('URL do link inválida. Utilize apenas https://, http:// ou rotas internas #/...');
    }
    safeLinkUrl = validated;
  }

  const startsAt = (input.startsAt || '').trim();
  const endsAt = (input.endsAt || '').trim();
  if (startsAt && endsAt && Date.parse(startsAt) > Date.parse(endsAt)) {
    throw new Error('A data de início programado deve ser anterior à data de término.');
  }

  const noticeId = buildValidSiteNoticeId(input.id);
  const nowIso = new Date().toISOString();
  const isUpdate = Boolean(input.id);
  let preservedCreatedAt = (input.createdAt || '').trim();

  if (isUpdate && !preservedCreatedAt) {
    try {
      const existingSnap = await getDoc(doc(db, path, noticeId));
      if (existingSnap.exists()) {
        preservedCreatedAt = String(existingSnap.data().createdAt || nowIso);
      }
    } catch {
      preservedCreatedAt = nowIso;
    }
  }

  const createdAt = preservedCreatedAt || nowIso;
  const priority = Number.isFinite(Number(input.priority))
    ? Math.max(0, Math.min(1000, Math.round(Number(input.priority))))
    : 100;
  const severity: SiteNoticeSeverity =
    input.severity === 'warning' ||
    input.severity === 'critical' ||
    input.severity === 'success'
      ? input.severity
      : 'info';

  const updatedBy = (
    currentUser?.username ||
    firebaseUser.displayName ||
    authEmail ||
    'Administrador'
  ).slice(0, 128);
  const updatedByRole = (currentUser?.role || 'bureaucrat').slice(0, 64);

  const firestorePayload: Record<string, any> = {
    id: noticeId,
    title: title.slice(0, 160),
    message: message.slice(0, 1000),
    severity,
    enabled: Boolean(input.enabled),
    dismissible: Boolean(input.dismissible),
    priority,
    updatedBy,
    updatedByUid: firebaseUser.uid,
    updatedByRole,
    createdAt,
    updatedAt: nowIso,
  };

  const cleanLabel = (input.linkLabel || '').trim();
  if (cleanLabel && safeLinkUrl) {
    firestorePayload.linkLabel = cleanLabel.slice(0, 80);
  }
  if (safeLinkUrl) {
    firestorePayload.linkUrl = safeLinkUrl;
  }
  if (startsAt) {
    firestorePayload.startsAt = startsAt.slice(0, 64);
  }
  if (endsAt) {
    firestorePayload.endsAt = endsAt.slice(0, 64);
  }

  try {
    await setDoc(doc(db, path, noticeId), firestorePayload);

    writeSystemLog({
      level: severity === 'critical' ? 'WARN' : 'INFO',
      service: 'SiteNoticeManager',
      message: `Aviso global "${firestorePayload.title}" (${firestorePayload.enabled ? 'ATIVO' : 'INATIVO'}) salvo por "${updatedBy}" [${updatedByRole}]`,
      traceId: `tr-sn-${Date.now().toString(36)}`,
      details: {
        noticeId,
        severity,
        enabled: firestorePayload.enabled,
        priority,
        updatedBy,
        updatedByUid: firebaseUser.uid,
      },
    }).catch(() => {});

    return normalizeSiteNoticeDoc(firestorePayload, noticeId);
  } catch (err) {
    handleFirestoreError(
      err,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      `${path}/${noticeId}`
    );
  }
}

/**
 * Deletes a SiteNotice document from Firestore /site_notices/{noticeId}
 */
export async function deleteSiteNoticeFromFirestore(
  noticeId: string,
  currentUser?: UserSession | null
): Promise<void> {
  const path = 'site_notices';
  const firebaseUser = auth.currentUser;
  const authEmail = firebaseUser?.email || currentUser?.email || null;

  if (!firebaseUser) {
    throw new Error('Autenticação Firebase via Google obrigatória para remover avisos globais.');
  }

  const roleLower = (currentUser?.role || '').toLowerCase();
  const isAuthorizedAdmin =
    hasBureaucratPrivileges(currentUser, authEmail) || roleLower === 'admin';

  if (!isAuthorizedAdmin) {
    throw new Error('Permissão negada: apenas administradores e burocratas podem remover avisos globais.');
  }

  const cleanId = buildValidSiteNoticeId(noticeId);

  try {
    await deleteDoc(doc(db, path, cleanId));

    writeSystemLog({
      level: 'WARN',
      service: 'SiteNoticeManager',
      message: `Aviso global "${cleanId}" removido por "${currentUser?.username || authEmail || 'Administrador'}"`,
      traceId: `tr-sndel-${Date.now().toString(36)}`,
      details: {
        noticeId: cleanId,
        removedByUid: firebaseUser.uid,
      },
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${cleanId}`);
  }
}

// =============================================================================
// MULTI-LAYER ANTI-SPAM INCIDENT AUDIT LOGS (/spam_incidents)
// =============================================================================

export async function saveSpamIncidentToFirestore(
  incident: Omit<SpamIncidentRecord, 'id' | 'createdAt' | 'actorId'> & { actorId?: string }
): Promise<SpamIncidentRecord | null> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    return null;
  }

  const incidentId = `spam-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  const nowIso = new Date().toISOString();
  const payload: SpamIncidentRecord = {
    id: incidentId,
    context: incident.context,
    code: String(incident.code || 'SPAM_BLOCKED').slice(0, 64),
    score: Math.max(0, Math.min(1000, Number(incident.score) || 0)),
    threshold: Math.max(1, Math.min(1000, Number(incident.threshold) || 60)),
    reason: String(incident.reason || 'Bloqueado pelo filtro anti-spam').slice(0, 500),
    matchedDomains: (incident.matchedDomains || []).slice(0, 20).map(d => String(d).slice(0, 160)),
    matchedKeywords: (incident.matchedKeywords || []).slice(0, 20).map(k => String(k).slice(0, 120)),
    externalLinkCount: Math.max(0, Math.min(1000, Number(incident.externalLinkCount) || 0)),
    actorId: firebaseUser.uid,
    actorName: String(incident.actorName || firebaseUser.displayName || 'Usuário').trim().slice(0, 128) || 'Usuário',
    excerpt: String(incident.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 400),
    createdAt: nowIso,
    ...(incident.targetSlug ? { targetSlug: String(incident.targetSlug).slice(0, 255) } : {}),
  };

  try {
    await setDoc(doc(db, 'spam_incidents', incidentId), payload);
    writeSystemLog({
      level: 'WARN',
      service: 'AntiSpamGuard',
      message: `Bloqueio anti-spam (${payload.code}, score ${payload.score}/${payload.threshold}) em ${payload.context} por "${payload.actorName}"`,
      details: {
        incidentId,
        context: payload.context,
        code: payload.code,
        matchedDomains: payload.matchedDomains,
        targetSlug: payload.targetSlug,
      },
    }).catch(() => {});
    return payload;
  } catch (err) {
    console.warn('Could not persist spam incident to Firestore:', err);
    return null;
  }
}

export async function fetchSpamIncidentsFromFirestore(maxItems = 80): Promise<SpamIncidentRecord[]> {
  try {
    const q = query(
      collection(db, 'spam_incidents'),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(200, maxItems)))
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as SpamIncidentRecord);
  } catch (err) {
    console.warn('Could not fetch spam_incidents from Firestore:', err);
    return [];
  }
}

export async function deleteSpamIncidentFromFirestore(incidentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'spam_incidents', incidentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `spam_incidents/${incidentId}`);
  }
}

// =============================================================================
// CHECKUSER TELEMETRY, ACCOUNT VERIFICATION & LINKED-ACCOUNT EVALUATION
// =============================================================================

function computeClientHardwareVectors(): {
  canvasSignatureHash?: string;
  webglSignatureHash?: string;
  hardwareProfileHash?: string;
} {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') {
    return {};
  }

  let canvasSignatureHash: string | undefined;
  let webglSignatureHash: string | undefined;

  try {
    const canvas = document.createElement('canvas');
    if (canvas && typeof canvas.getContext === 'function') {
      canvas.width = 180;
      canvas.height = 36;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.textBaseline = 'top';
        ctx.font = '14px "Arial"';
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, 180, 36);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('NotMediaWiki_CheckUser_v2', 4, 8);
        const dataUrl = typeof canvas.toDataURL === 'function' ? canvas.toDataURL() : '';
        if (dataUrl && dataUrl.length > 32) {
          canvasSignatureHash = hashTelemetryToken(`cvs:${dataUrl.slice(-96)}`);
        }
      }
      const gl = (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as any;
      if (gl && typeof gl.getParameter === 'function') {
        const dbg = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_debug_renderer_info') : null;
        const vendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
        const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        const combined = `${vendor || ''}|${renderer || ''}`.trim();
        if (combined && combined !== '|') {
          webglSignatureHash = hashTelemetryToken(`wgl:${combined}`);
        }
      }
    }
  } catch {
    // Graceful fallback when Canvas/WebGL is restricted or unavailable
  }

  const nav = navigator as any;
  const hwTokens = [
    nav.platform || '',
    String(nav.hardwareConcurrency || ''),
    String(nav.deviceMemory || ''),
    String(nav.maxTouchPoints ?? ''),
    Array.isArray(nav.languages) ? nav.languages.slice(0, 3).join(',') : nav.language || '',
    typeof window !== 'undefined' ? String(window.devicePixelRatio || 1) : '1',
  ]
    .filter(Boolean)
    .join('|');

  const hardwareProfileHash = hwTokens ? hashTelemetryToken(`hw:${hwTokens}`) : undefined;
  return { canvasSignatureHash, webglSignatureHash, hardwareProfileHash };
}

export function buildClientAccountTelemetrySnapshot(
  user: Pick<UserSession, 'id' | 'username'>,
  vpnLog?: Partial<VpnDetectionLog> | null
): AccountTelemetrySnapshot {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const scr = typeof window !== 'undefined' ? window.screen : undefined;
  const tz =
    vpnLog?.browserTimezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '') ||
    'UTC';
  const ua = nav?.userAgent || 'Unknown/Browser';
  const userAgentFamily = extractUserAgentFamily(ua);
  const screenProfile = scr ? `${scr.width}x${scr.height}x${scr.colorDepth || 24}` : '1920x1080x24';
  const language = nav?.language || 'pt-BR';
  const hw = nav && 'hardwareConcurrency' in nav ? String((nav as any).hardwareConcurrency || '') : '';
  const vectors = computeClientHardwareVectors();
  const deviceSignatureHash = hashTelemetryToken(
    `dev:${userAgentFamily}|${screenProfile}|${language}|${tz}|${hw}|${vectors.hardwareProfileHash || ''}`
  );
  const rawIp = vpnLog?.ip && vpnLog.ip !== '127.0.0.1' ? vpnLog.ip : '';
  const ipHash = rawIp ? hashTelemetryToken(`ip:${rawIp}`) : '';
  const subnetPrefix = rawIp ? extractSubnetPrefix(rawIp) : 'desconhecido';
  const webrtcHash = vpnLog?.webrtcLeakIp
    ? hashTelemetryToken(`webrtc:${vpnLog.webrtcLeakIp}`)
    : undefined;

  const snap: AccountTelemetrySnapshot = {
    id: user.id,
    userId: user.id,
    username: String(user.username || user.id).slice(0, 128),
    ipHash,
    subnetPrefix,
    asn: String(vpnLog?.asn || 'AS-CLIENT-ISP').slice(0, 128),
    isp: String(vpnLog?.isp || '').slice(0, 255),
    city: String(vpnLog?.city || '').slice(0, 128),
    countryCode: String(vpnLog?.countryCode || '').slice(0, 16),
    browserTimezone: String(tz).slice(0, 64),
    userAgentFamily: String(userAgentFamily).slice(0, 128),
    screenProfile: String(screenProfile).slice(0, 64),
    language: String(language).slice(0, 32),
    deviceSignatureHash,
    deviceHistory: [deviceSignatureHash],
    ...(subnetPrefix !== 'desconhecido' ? { subnetHistory: [subnetPrefix] } : {}),
    ...(vectors.canvasSignatureHash ? { canvasSignatureHash: vectors.canvasSignatureHash } : {}),
    ...(vectors.webglSignatureHash ? { webglSignatureHash: vectors.webglSignatureHash } : {}),
    ...(vectors.hardwareProfileHash ? { hardwareProfileHash: vectors.hardwareProfileHash } : {}),
    lastSeenAt: new Date().toISOString(),
  };

  if (webrtcHash) snap.webrtcHash = webrtcHash;
  if (typeof vpnLog?.timezoneMismatch === 'boolean') snap.timezoneMismatch = vpnLog.timezoneMismatch;
  if (typeof vpnLog?.isVpn === 'boolean') snap.isVpn = vpnLog.isVpn;

  return snap;
}

export async function recordAccountTelemetryToFirestore(
  user: Pick<UserSession, 'id' | 'username'>,
  vpnLog?: Partial<VpnDetectionLog> | null
): Promise<AccountTelemetrySnapshot | null> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser || firebaseUser.uid !== user.id) {
    return null;
  }

  const payload = buildClientAccountTelemetrySnapshot(user, vpnLog);
  try {
    const ref = doc(db, 'account_telemetry', user.id);
    const existingSnap = await getDoc(ref).catch(() => null);
    if (existingSnap?.exists()) {
      const prev = existingSnap.data() as AccountTelemetrySnapshot;
      const mergedSubnets = Array.from(
        new Set([
          ...(payload.subnetPrefix !== 'desconhecido' ? [payload.subnetPrefix] : []),
          ...(Array.isArray(prev.subnetHistory) ? prev.subnetHistory : []),
          ...(prev.subnetPrefix && prev.subnetPrefix !== 'desconhecido' ? [prev.subnetPrefix] : []),
        ])
      ).slice(0, 6);
      const mergedDevices = Array.from(
        new Set([
          payload.deviceSignatureHash,
          ...(Array.isArray(prev.deviceHistory) ? prev.deviceHistory : []),
          ...(prev.deviceSignatureHash ? [prev.deviceSignatureHash] : []),
        ])
      ).slice(0, 4);
      if (mergedSubnets.length > 0) payload.subnetHistory = mergedSubnets;
      if (mergedDevices.length > 0) payload.deviceHistory = mergedDevices;
    }
    await setDoc(ref, payload, { merge: true });
    return payload;
  } catch (err) {
    console.warn('Could not persist account_telemetry to Firestore:', err);
    return null;
  }
}

export async function fetchAccountTelemetriesFromFirestore(): Promise<AccountTelemetrySnapshot[]> {
  try {
    const snap = await getDocs(query(collection(db, 'account_telemetry'), limit(200)));
    return snap.docs.map(d => d.data() as AccountTelemetrySnapshot);
  } catch (err) {
    console.warn('Could not fetch account_telemetry from Firestore:', err);
    return [];
  }
}

export async function fetchAccountVerificationsFromFirestore(): Promise<AccountVerificationRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'account_verifications'), limit(250)));
    return snap.docs.map(d => d.data() as AccountVerificationRecord);
  } catch (err) {
    console.warn('Could not fetch account_verifications from Firestore:', err);
    return [];
  }
}

export async function saveAccountVerificationToFirestore(
  record: AccountVerificationRecord
): Promise<void> {
  const path = 'account_verifications';
  const cleanPayload: AccountVerificationRecord = {
    id: String(record.id || record.userId).slice(0, 280),
    userId: String(record.userId).slice(0, 128),
    username: String(record.username || record.userId).slice(0, 128),
    verificationStatus: record.verificationStatus,
    trustLevel: record.trustLevel,
    autoRiskScore: Math.max(0, Math.min(100, Math.round(Number(record.autoRiskScore) || 0))),
    linkedAccountIds: (record.linkedAccountIds || []).slice(0, 25).map(v => String(v).slice(0, 128)),
    linkedUsernames: (record.linkedUsernames || []).slice(0, 25).map(v => String(v).slice(0, 128)),
    evidenceSummary: String(record.evidenceSummary || '').slice(0, 1000),
    autoEvaluatedAt: String(record.autoEvaluatedAt || new Date().toISOString()).slice(0, 64),
    updatedAt: String(record.updatedAt || new Date().toISOString()).slice(0, 64),
    ...(record.precisionConfidence ? { precisionConfidence: record.precisionConfidence } : {}),
    ...(record.declaredPrimaryAccount
      ? { declaredPrimaryAccount: String(record.declaredPrimaryAccount).slice(0, 128) }
      : {}),
    ...(record.reviewedBy ? { reviewedBy: String(record.reviewedBy).slice(0, 128) } : {}),
    ...(record.reviewedByUid ? { reviewedByUid: String(record.reviewedByUid).slice(0, 128) } : {}),
    ...(record.reviewedAt ? { reviewedAt: String(record.reviewedAt).slice(0, 64) } : {}),
    ...(record.notes ? { notes: String(record.notes).slice(0, 1000) } : {}),
  };

  try {
    await setDoc(doc(db, path, cleanPayload.id), cleanPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${cleanPayload.id}`);
  }
}

export function subscribeToAccountVerificationsFromFirestore(
  onUpdate: (items: AccountVerificationRecord[]) => void,
  onError?: (err: any) => void
) {
  const path = 'account_verifications';
  return onSnapshot(
    query(collection(db, path), limit(250)),
    snap => {
      onUpdate(snap.docs.map(d => d.data() as AccountVerificationRecord));
    },
    err => {
      if (onError) onError(err);
    }
  );
}

export async function deleteAccountVerificationFromFirestore(userId: string): Promise<void> {
  const path = 'account_verifications';
  try {
    await deleteDoc(doc(db, path, userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${userId}`);
  }
}

export async function fetchLinkedAccountEvaluationsFromFirestore(): Promise<LinkedAccountEvaluation[]> {
  try {
    const snap = await getDocs(query(collection(db, 'linked_account_evaluations'), limit(250)));
    return snap.docs
      .map(d => d.data() as LinkedAccountEvaluation)
      .sort((a, b) => b.score - a.score);
  } catch (err) {
    console.warn('Could not fetch linked_account_evaluations from Firestore:', err);
    return [];
  }
}

export async function saveLinkedAccountEvaluationToFirestore(
  evaluation: LinkedAccountEvaluation
): Promise<void> {
  const path = 'linked_account_evaluations';
  const cleanPayload: LinkedAccountEvaluation = {
    id: String(evaluation.id).slice(0, 280),
    accountAId: String(evaluation.accountAId).slice(0, 128),
    accountAName: String(evaluation.accountAName).slice(0, 128),
    accountBId: String(evaluation.accountBId).slice(0, 128),
    accountBName: String(evaluation.accountBName).slice(0, 128),
    score: Math.max(0, Math.min(100, Math.round(Number(evaluation.score) || 0))),
    severity: evaluation.severity,
    status: evaluation.status,
    signalSummaries: (evaluation.signalSummaries || []).slice(0, 20).map(s => String(s).slice(0, 240)),
    signalCategories: (evaluation.signalCategories || []).slice(0, 10),
    hasBanEvasion: Boolean(evaluation.hasBanEvasion),
    summary: String(evaluation.summary || '').slice(0, 1000),
    evaluatedAt: String(evaluation.evaluatedAt || new Date().toISOString()).slice(0, 64),
    ...(evaluation.precisionLevel ? { precisionLevel: evaluation.precisionLevel } : {}),
    ...(evaluation.falsePositiveRisk ? { falsePositiveRisk: evaluation.falsePositiveRisk } : {}),
    ...(typeof evaluation.distinctCategoriesCount === 'number'
      ? { distinctCategoriesCount: Math.max(0, Math.min(10, evaluation.distinctCategoriesCount)) }
      : {}),
    ...(Array.isArray(evaluation.exculpatorySummaries) && evaluation.exculpatorySummaries.length > 0
      ? {
          exculpatorySummaries: evaluation.exculpatorySummaries
            .slice(0, 10)
            .map(s => String(s).slice(0, 240)),
        }
      : {}),
    ...(Array.isArray(evaluation.idfDilutedSignals) && evaluation.idfDilutedSignals.length > 0
      ? {
          idfDilutedSignals: evaluation.idfDilutedSignals
            .slice(0, 10)
            .map(s => String(s).slice(0, 128)),
        }
      : {}),
    ...(evaluation.precisionSummary
      ? { precisionSummary: String(evaluation.precisionSummary).slice(0, 500) }
      : {}),
    ...(typeof evaluation.stylometrySimilarity === 'number'
      ? { stylometrySimilarity: Math.max(0, Math.min(100, Math.round(evaluation.stylometrySimilarity))) }
      : {}),
    ...(evaluation.investigationId
      ? { investigationId: String(evaluation.investigationId).slice(0, 128) }
      : {}),
    ...(evaluation.reviewedBy ? { reviewedBy: String(evaluation.reviewedBy).slice(0, 128) } : {}),
    ...(evaluation.reviewedByUid
      ? { reviewedByUid: String(evaluation.reviewedByUid).slice(0, 128) }
      : {}),
    ...(evaluation.reviewedAt ? { reviewedAt: String(evaluation.reviewedAt).slice(0, 64) } : {}),
    ...(evaluation.notes ? { notes: String(evaluation.notes).slice(0, 1000) } : {}),
  };

  try {
    await setDoc(doc(db, path, cleanPayload.id), cleanPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${cleanPayload.id}`);
  }
}

export function subscribeToLinkedAccountEvaluationsFromFirestore(
  onUpdate: (items: LinkedAccountEvaluation[]) => void,
  onError?: (err: any) => void
) {
  const path = 'linked_account_evaluations';
  return onSnapshot(
    query(collection(db, path), limit(250)),
    snap => {
      const list = snap.docs.map(d => d.data() as LinkedAccountEvaluation);
      list.sort((a, b) => b.score - a.score);
      onUpdate(list);
    },
    err => {
      if (onError) onError(err);
    }
  );
}

export async function deleteLinkedAccountEvaluationFromFirestore(evalId: string): Promise<void> {
  const path = 'linked_account_evaluations';
  try {
    await deleteDoc(doc(db, path, evalId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${evalId}`);
  }
}

export async function fetchRecentArticleVotesFromFirestore(maxItems = 200): Promise<ArticleVote[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'article_votes'), limit(Math.max(1, Math.min(300, maxItems))))
    );
    return snap.docs.map(d => d.data() as ArticleVote);
  } catch (err) {
    console.warn('Could not fetch article_votes for CheckUser correlation:', err);
    return [];
  }
}

// =============================================================================
// CHECKUSER RANGE BLOCKS (/checkuser_range_blocks) & AUDIT LOG (/checkuser_audit_logs)
// =============================================================================

export async function fetchCheckUserRangeBlocksFromFirestore(): Promise<CheckUserRangeBlock[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'checkuser_range_blocks'), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map(d => d.data() as CheckUserRangeBlock);
  } catch (err) {
    console.warn('Could not fetch checkuser_range_blocks from Firestore:', err);
    return [];
  }
}

export async function saveCheckUserRangeBlockToFirestore(
  block: CheckUserRangeBlock
): Promise<CheckUserRangeBlock> {
  const path = 'checkuser_range_blocks';
  const firebaseUser = auth.currentUser;
  const nowIso = new Date().toISOString();
  const cleanId = String(block.id || `rb-${Date.now().toString(36)}`)
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .slice(0, 128);

  const payload: CheckUserRangeBlock = {
    id: cleanId,
    pattern: String(block.pattern || '').trim().slice(0, 128),
    blockType: block.blockType,
    scope: block.scope,
    reason: String(block.reason || 'Bloqueio preventivo CheckUser').trim().slice(0, 500),
    active: Boolean(block.active),
    hitCount: Math.max(0, Math.min(1_000_000, Math.round(Number(block.hitCount) || 0))),
    createdBy: String(block.createdBy || firebaseUser?.displayName || 'CheckUser').slice(0, 128),
    createdByUid: String(block.createdByUid || firebaseUser?.uid || 'system').slice(0, 128),
    createdAt: String(block.createdAt || nowIso).slice(0, 64),
    updatedAt: String(block.updatedAt || nowIso).slice(0, 64),
    ...(block.relatedCaseCode
      ? { relatedCaseCode: String(block.relatedCaseCode).trim().slice(0, 64) }
      : {}),
    ...(block.expiresAt ? { expiresAt: String(block.expiresAt).trim().slice(0, 64) } : {}),
  };

  try {
    await setDoc(doc(db, path, cleanId), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${cleanId}`);
  }
}

export function subscribeToCheckUserRangeBlocksFromFirestore(
  onUpdate: (blocks: CheckUserRangeBlock[]) => void,
  onError?: (err: any) => void
) {
  const path = 'checkuser_range_blocks';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)),
    snap => {
      onUpdate(snap.docs.map(d => d.data() as CheckUserRangeBlock));
    },
    err => {
      if (onError) onError(err);
    }
  );
}

export async function deleteCheckUserRangeBlockFromFirestore(blockId: string): Promise<void> {
  const path = 'checkuser_range_blocks';
  try {
    await deleteDoc(doc(db, path, blockId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${blockId}`);
  }
}

export async function recordCheckUserAuditLogToFirestore(params: {
  action: CheckUserAuditAction;
  actor?: UserSession | null;
  target: string;
  justification: string;
  resultSummary: string;
}): Promise<CheckUserAuditLog | null> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) return null;

  const logId = `culog-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  const nowIso = new Date().toISOString();
  const payload: CheckUserAuditLog = {
    id: logId,
    action: params.action,
    actorUid: firebaseUser.uid.slice(0, 128),
    actorName: String(params.actor?.username || firebaseUser.displayName || 'CheckUser').slice(0, 128),
    actorRole: String(params.actor?.role || 'bureaucrat').slice(0, 64),
    target: String(params.target || 'sistema').trim().slice(0, 255) || 'sistema',
    justification:
      String(params.justification || 'Auditoria técnica CheckUser').trim().slice(0, 500) ||
      'Auditoria técnica CheckUser',
    resultSummary: String(params.resultSummary || '').trim().slice(0, 1000),
    createdAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'checkuser_audit_logs', logId), payload);
    return payload;
  } catch (err) {
    console.warn('Could not persist checkuser_audit_logs to Firestore:', err);
    return null;
  }
}

export async function fetchCheckUserAuditLogsFromFirestore(
  maxItems = 150
): Promise<CheckUserAuditLog[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'checkuser_audit_logs'),
        orderBy('createdAt', 'desc'),
        limit(Math.max(1, Math.min(250, maxItems)))
      )
    );
    return snap.docs.map(d => d.data() as CheckUserAuditLog);
  } catch (err) {
    console.warn('Could not fetch checkuser_audit_logs from Firestore:', err);
    return [];
  }
}

export function subscribeToCheckUserAuditLogsFromFirestore(
  onUpdate: (logs: CheckUserAuditLog[]) => void,
  onError?: (err: any) => void
) {
  const path = 'checkuser_audit_logs';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc'), limit(150)),
    snap => {
      onUpdate(snap.docs.map(d => d.data() as CheckUserAuditLog));
    },
    err => {
      if (onError) onError(err);
    }
  );
}

// ==========================================
// PRIVACY CONSENTS (LGPD / RGPD / ePrivacy) & DSA NOTICE-AND-ACTION
// ==========================================

export interface PrivacyConsentFirestoreDoc {
  userId: string;
  policyVersion: string;
  cookieVersion: string;
  necessary: boolean;
  preferences: boolean;
  analytics: boolean;
  securityTelemetry: boolean;
  jurisdiction: 'BR_LGPD' | 'EU_RGPD' | 'GLOBAL';
  source: 'banner' | 'privacy_center' | 'api';
  decidedAt: string;
  updatedAt: string;
}

export interface DsaNoticeFirestoreDoc {
  id: string;
  protocolNumber: string;
  reporterUid: string;
  reporterName: string;
  reporterEmail?: string;
  category:
    | 'dados_pessoais'
    | 'conteudo_intimo_art21'
    | 'direitos_autorais'
    | 'difamacao_blp'
    | 'conteudo_ilicito_dsa'
    | 'discurso_odio'
    | 'outro';
  legalFramework: 'LGPD' | 'MARCO_CIVIL' | 'DSA_UE' | 'RGPD_UE' | 'MISTO';
  targetUrlOrSlug: string;
  description: string;
  goodFaithConfirmed: boolean;
  status: 'recebido' | 'em_analise' | 'acao_tomada' | 'rejeitado';
  statementOfReasons?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export async function savePrivacyConsentToFirestore(
  consent: PrivacyConsentFirestoreDoc
): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== consent.userId) return false;
  const path = `privacy_consents/${uid}`;
  try {
    await setDoc(doc(db, 'privacy_consents', uid), {
      userId: uid,
      policyVersion: String(consent.policyVersion).slice(0, 32),
      cookieVersion: String(consent.cookieVersion).slice(0, 32),
      necessary: true,
      preferences: Boolean(consent.preferences),
      analytics: Boolean(consent.analytics),
      securityTelemetry: Boolean(consent.securityTelemetry),
      jurisdiction: consent.jurisdiction,
      source: consent.source,
      decidedAt: String(consent.decidedAt).slice(0, 64),
      updatedAt: String(consent.updatedAt).slice(0, 64),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchPrivacyConsentFromFirestore(
  userId?: string
): Promise<PrivacyConsentFirestoreDoc | null> {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) return null;
  const path = `privacy_consents/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'privacy_consents', uid));
    return snap.exists() ? (snap.data() as PrivacyConsentFirestoreDoc) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function deletePrivacyConsentFromFirestore(
  userId?: string
): Promise<void> {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) return;
  const path = `privacy_consents/${uid}`;
  try {
    await deleteDoc(doc(db, 'privacy_consents', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createDsaNoticeInFirestore(
  notice: Omit<DsaNoticeFirestoreDoc, 'id' | 'reporterUid' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<DsaNoticeFirestoreDoc> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Autenticação necessária para registrar notificação no banco de dados.');
  }
  const now = new Date().toISOString();
  const id = `dsa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `dsa_notices/${id}`;
  const payload: DsaNoticeFirestoreDoc = {
    id,
    protocolNumber: String(notice.protocolNumber).slice(0, 64),
    reporterUid: uid,
    reporterName: String(notice.reporterName).trim().slice(0, 160),
    ...(notice.reporterEmail ? { reporterEmail: String(notice.reporterEmail).trim().slice(0, 255) } : {}),
    category: notice.category,
    legalFramework: notice.legalFramework,
    targetUrlOrSlug: String(notice.targetUrlOrSlug).trim().slice(0, 500),
    description: String(notice.description).trim().slice(0, 3000),
    goodFaithConfirmed: true,
    status: 'recebido',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'dsa_notices', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchDsaNoticesFromFirestore(
  maxItems = 100
): Promise<DsaNoticeFirestoreDoc[]> {
  const path = 'dsa_notices';
  try {
    const snap = await getDocs(
      query(
        collection(db, path),
        orderBy('createdAt', 'desc'),
        limit(Math.max(1, Math.min(200, maxItems)))
      )
    );
    return snap.docs.map(d => d.data() as DsaNoticeFirestoreDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}


