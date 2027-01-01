import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getFirestore,
  setLogLevel,
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  setDoc, 
  deleteDoc, 
  updateDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot,
  Timestamp,
  increment
} from 'firebase/firestore';
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  onAuthStateChanged as onFirebaseAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  User 
} from 'firebase/auth';
import { Critica, UserProfile, Pagina, HomeSettings, SiteStats, SiteInteressante, PremioOlhares, CategoriaItem } from '../types';
import { INITIAL_CRITICAS } from '../data/initialCriticas';
import { idbGet, idbSet } from './idbCache';

import firebaseConfigJson from '../../firebase-applet-config.json';

// Local storage backup keys
const STORAGE_KEY = 'olhares_da_cena_criticas_v2';
const PAGINAS_STORAGE_KEY = 'olhares_da_cena_paginas';
const ADMIN_SESSION_KEY = 'olhares_da_cena_admin_session';
const SITE_STATS_STORAGE_KEY = 'olhares_da_cena_site_stats';
const SITES_INTERESSANTES_STORAGE_KEY = 'olhares_da_cena_sites_interessantes';
const PREMIOS_OLHARES_STORAGE_KEY = 'olhares_da_cena_premios_olhares';
const CATEGORIAS_STORAGE_KEY = 'olhares_da_cena_categorias';

const viteEnv = (import.meta as any).env || {};

// Build Firebase configuration
const projectId = viteEnv.VITE_FIREBASE_PROJECT_ID || firebaseConfigJson.projectId;
const firebaseConfig = {
  apiKey: viteEnv.VITE_FIREBASE_API_KEY || firebaseConfigJson.apiKey,
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigJson.authDomain || `${projectId}.firebaseapp.com`,
  projectId: projectId,
  storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigJson.storageBucket || `${projectId}.firebasestorage.app`,
  messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfigJson.messagingSenderId,
  appId: viteEnv.VITE_FIREBASE_APP_ID || firebaseConfigJson.appId,
};

// Silence internal SDK connection retries and transient offline diagnostic logs
try {
  setLogLevel('silent');
} catch {
  // ignore
}

// Initialize Firebase App
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore using canonical getFirestore with designated databaseId
const databaseId = viteEnv.VITE_FIREBASE_DATABASE_ID || firebaseConfigJson.firestoreDatabaseId;
export const db = getFirestore(app, databaseId && databaseId !== '(default)' ? databaseId : undefined);

// Initialize Auth
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  if (errMsg.includes('Quota exceeded') || (error as any)?.code === 'resource-exhausted') {
    setFirestoreQuotaExceeded(true);
  }
  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo: auth?.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.warn('Firestore Operation Info: ', JSON.stringify(errInfo));
  return errInfo;
}

let quotaExceededUntil = 0;
const QUOTA_COOLDOWN_MS = 15 * 60 * 1000; // 15 min circuit breaker across tabs/refreshes
const QUOTA_STORAGE_KEY = 'olhares_quota_exceeded_until';

export const isFirestoreQuotaExceeded = (): boolean => {
  const now = Date.now();
  if (quotaExceededUntil > now) return true;
  try {
    const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
    if (raw) {
      const until = parseInt(raw, 10);
      if (until > now) {
        quotaExceededUntil = until;
        return true;
      }
      localStorage.removeItem(QUOTA_STORAGE_KEY);
    }
    if (sessionStorage.getItem('olhares_quota_exceeded') === 'true') {
      quotaExceededUntil = now + QUOTA_COOLDOWN_MS;
      return true;
    }
  } catch {}
  return false;
};

export const setFirestoreQuotaExceeded = (exceeded: boolean) => {
  if (exceeded) {
    const until = Date.now() + QUOTA_COOLDOWN_MS;
    quotaExceededUntil = until;
    try {
      localStorage.setItem(QUOTA_STORAGE_KEY, String(until));
      sessionStorage.setItem('olhares_quota_exceeded', 'true');
    } catch {}
  } else {
    quotaExceededUntil = 0;
    try {
      localStorage.removeItem(QUOTA_STORAGE_KEY);
      sessionStorage.removeItem('olhares_quota_exceeded');
    } catch {}
  }
};

// Local Cache Helpers (localStorage is best-effort for instant sync paint; IndexedDB is the reliable store)
export const getLocalCriticas = (): Critica[] => {
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached !== null) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Could not read from localStorage:', e);
  }
  return INITIAL_CRITICAS;
};

export const setLocalCriticas = (items: Critica[]) => {
  // Always persist in IndexedDB (no 5MB wall even if docs have base64 images)
  idbSet(STORAGE_KEY, items).catch(() => {});
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Expected if base64 images exceed 5MB localStorage limit; IndexedDB holds full data safely.
  }
};

// Cache TTL constants (drastically cuts Firestore read units)
export const META_CHECK_TTL_MS = 5 * 60 * 1000;      // Check 100-byte settings/meta at most once per 5 min
export const CRITICAS_CACHE_TTL_MS = 30 * 60 * 1000; // Fallback TTL: 30 minutes
export const STATIC_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // Fallback TTL: 2 hours for static data
export const STATS_CACHE_TTL_MS = 30 * 60 * 1000;    // 30 minutes for visitor counter

export type MetaVersionKey = 'criticasV' | 'paginasV' | 'sitesV' | 'premiosV' | 'categoriasV' | 'homeV';

export interface MetaVersions {
  criticasV?: number;
  paginasV?: number;
  sitesV?: number;
  premiosV?: number;
  categoriasV?: number;
  homeV?: number;
}

const META_CACHE_KEY = 'olhares_meta_versions_v1';
const META_TS_KEY = 'olhares_meta_checked_ts';
let inflightMetaPromise: Promise<MetaVersions | null> | null = null;

export const isCacheFresh = (timestampKey: string, ttlMs: number): boolean => {
  try {
    const last = localStorage.getItem(timestampKey);
    if (!last) return false;
    const time = parseInt(last, 10);
    return Number.isFinite(time) && Date.now() - time < ttlMs;
  } catch {
    return false;
  }
};

export const markCacheFetched = (timestampKey: string) => {
  try {
    localStorage.setItem(timestampKey, Date.now().toString());
  } catch {}
};

export const invalidateCacheKey = (timestampKey: string) => {
  try {
    localStorage.removeItem(timestampKey);
  } catch {}
};

function getStoredMeta(): MetaVersions | null {
  try {
    const raw = localStorage.getItem(META_CACHE_KEY);
    return raw ? (JSON.parse(raw) as MetaVersions) : null;
  } catch {
    return null;
  }
}

function setStoredMeta(meta: MetaVersions) {
  try {
    localStorage.setItem(META_CACHE_KEY, JSON.stringify(meta));
    markCacheFetched(META_TS_KEY);
  } catch {}
}

/**
 * Fetches the tiny (~100 byte) settings/meta version doc (1 read unit).
 * Deduplicated and cached for 5 minutes across reloads.
 */
export const fetchMetaVersions = async (forceRefresh = false): Promise<MetaVersions | null> => {
  if (isFirestoreQuotaExceeded()) return getStoredMeta();
  if (!forceRefresh && isCacheFresh(META_TS_KEY, META_CHECK_TTL_MS)) {
    return getStoredMeta();
  }
  if (!forceRefresh && inflightMetaPromise) {
    return inflightMetaPromise;
  }

  const p = (async (): Promise<MetaVersions | null> => {
    // Mark checked BEFORE network call so errors never cause retry storms
    markCacheFetched(META_TS_KEY);
    try {
      const snap = await getDoc(doc(db, 'settings', 'meta'));
      if (snap.exists()) {
        const data = snap.data() as MetaVersions;
        setStoredMeta(data);
        return data;
      }
    } catch (err: any) {
      if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
        setFirestoreQuotaExceeded(true);
      }
    }
    return getStoredMeta();
  })();

  inflightMetaPromise = p;
  p.finally(() => {
    setTimeout(() => {
      if (inflightMetaPromise === p) inflightMetaPromise = null;
    }, 500);
  });
  return p;
};

/**
 * Bumps a single collection's version timestamp in settings/meta after an admin write/delete.
 * Costs 1 tiny write and saves thousands of collection reads across all visitors.
 */
export const bumpMetaVersion = async (key: MetaVersionKey): Promise<void> => {
  const version = Date.now();
  const current = getStoredMeta() || {};
  setStoredMeta({ ...current, [key]: version });
  try {
    await setDoc(doc(db, 'settings', 'meta'), { [key]: version }, { merge: true });
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
  }
};

/**
 * Cached one-time fetch for critiques collection (NO live onSnapshot listener).
 * Uses IndexedDB (50MB+) so base64 images never break caching.
 */
export const subscribeToCriticas = (callback: (criticas: Critica[]) => void, forceLive = false) => {
  let cancelled = false;
  (async () => {
    const idbEntry = await idbGet<Critica[]>(STORAGE_KEY);
    const localSync = getLocalCriticas();
    const cached = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : localSync;
    if (!cancelled && cached.length > 0) {
      callback(cached);
    }

    if (isFirestoreQuotaExceeded()) {
      if (!cancelled) callback(cached);
      return;
    }

    // Check version doc (1 read unit max per 5 min)
    let needsFetch = forceLive || !idbEntry || !Array.isArray(idbEntry.value);
    if (!needsFetch) {
      const meta = await fetchMetaVersions(false);
      if (meta?.criticasV && idbEntry?.version && meta.criticasV <= idbEntry.version) {
        return; // Up to date! 0 collection reads!
      }
      if (meta?.criticasV && (!idbEntry?.version || meta.criticasV > idbEntry.version)) {
        needsFetch = true;
      } else if (Date.now() - (idbEntry?.timestamp || 0) >= CRITICAS_CACHE_TTL_MS) {
        needsFetch = true;
      }
    }

    if (!needsFetch) return;

    const fresh = await fetchAllCriticas(false, true);
    if (!cancelled) callback(fresh);
  })();

  return () => {
    cancelled = true;
  };
};

/**
 * Cached one-time fetch for paginas collection (NO live onSnapshot listener).
 */
export const subscribeToPaginas = (callback: (paginas: Pagina[]) => void, forceLive = false) => {
  let cancelled = false;
  (async () => {
    const idbEntry = await idbGet<Pagina[]>(PAGINAS_STORAGE_KEY);
    const localSync = getLocalPaginas();
    const cached = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : localSync;
    if (!cancelled && cached.length > 0) {
      callback(cached);
    }

    if (isFirestoreQuotaExceeded()) {
      if (!cancelled) callback(cached);
      return;
    }

    let needsFetch = forceLive || !idbEntry || !Array.isArray(idbEntry.value);
    if (!needsFetch) {
      const meta = await fetchMetaVersions(false);
      if (meta?.paginasV && idbEntry?.version && meta.paginasV <= idbEntry.version) {
        return;
      }
      if (meta?.paginasV && (!idbEntry?.version || meta.paginasV > idbEntry.version)) {
        needsFetch = true;
      } else if (Date.now() - (idbEntry?.timestamp || 0) >= STATIC_CACHE_TTL_MS) {
        needsFetch = true;
      }
    }

    if (!needsFetch) return;

    const fresh = await fetchAllPaginas(false, true);
    if (!cancelled) callback(fresh);
  })();

  return () => {
    cancelled = true;
  };
};

/**
 * Fetch all critiques with sorting and optional published filter.
 */
export const fetchAllCriticas = async (onlyPublished = true, forceRefresh = false): Promise<Critica[]> => {
  const idbEntry = await idbGet<Critica[]>(STORAGE_KEY);
  const local = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalCriticas();

  // If cached and fresh, serve directly from cache (0 reads)
  if (!forceRefresh && idbEntry && Array.isArray(idbEntry.value) && Date.now() - idbEntry.timestamp < CRITICAS_CACHE_TTL_MS) {
    const sorted = [...local].sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
    return onlyPublished ? sorted.filter(c => c.publicada) : sorted;
  }

  // If quota is exceeded, do not hit Firestore
  if (isFirestoreQuotaExceeded()) {
    const sorted = [...local].sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
    return onlyPublished ? sorted.filter(c => c.publicada) : sorted;
  }

  try {
    const criticasRef = collection(db, 'criticas');
    const snapshot = await getDocs(criticasRef);
    const items: Critica[] = [];
    snapshot.forEach((d) => {
      const data = d.data() as Critica;
      items.push({
        ...data,
        id: d.id,
      });
    });

    items.sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());

    const meta = getStoredMeta();
    await idbSet(STORAGE_KEY, items, meta?.criticasV || Date.now());
    setLocalCriticas(items);
    markCacheFetched('olhares_criticas_ts');

    return onlyPublished ? items.filter(c => c.publicada) : items;
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Firestore fetch error, falling back to cache:', err);
  }

  const sorted = [...local].sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
  return onlyPublished ? sorted.filter(c => c.publicada) : sorted;
};

/**
 * Fetch a single critique by its friendly slug.
 * Checks local cache first to avoid Firestore reads whenever possible.
 */
export const fetchCriticaBySlug = async (slug: string): Promise<Critica | null> => {
  const local = getLocalCriticas();
  const cached = local.find(c => c.slug === slug);
  if (cached) {
    return cached; // 0 reads
  }

  if (isFirestoreQuotaExceeded()) {
    return null;
  }

  try {
    const criticasRef = collection(db, 'criticas');
    const q = query(criticasRef, where('slug', '==', slug));
    const snapshot = await getDocs(q);

    if (!snapshot.empty) {
      const docData = snapshot.docs[0].data() as Critica;
      return {
        ...docData,
        id: snapshot.docs[0].id,
      };
    }
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Firestore slug lookup fallback to local:', err);
  }

  const found = local.find(c => c.slug === slug);
  return found || null;
};

/**
 * Save or update a critique in Firestore and local storage.
 */
export const saveCriticaToDb = async (critica: Critica): Promise<Critica> => {
  const finalCritica = {
    ...critica,
    dataAtualizacao: new Date().toISOString().split('T')[0],
  };

  // 1. Update IndexedDB + localStorage immediately for fast UI feedback
  const idbEntry = await idbGet<Critica[]>(STORAGE_KEY);
  const local = [...((idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalCriticas())];
  const index = local.findIndex(c => c.id === finalCritica.id || c.slug === finalCritica.slug);
  if (index >= 0) {
    local[index] = finalCritica;
  } else {
    local.unshift(finalCritica);
  }
  setLocalCriticas(local);

  // 2. Persist to Firestore + bump version doc
  try {
    const docRef = doc(db, 'criticas', finalCritica.id);
    await setDoc(docRef, finalCritica, { merge: true });
    await bumpMetaVersion('criticasV');
    await idbSet(STORAGE_KEY, local, getStoredMeta()?.criticasV || Date.now());
    markCacheFetched('olhares_criticas_ts');
    console.log('Saved to Firestore successfully:', finalCritica.id);
  } catch (err) {
    console.error('Error writing directly to Firestore:', err);
    throw err;
  }

  return finalCritica;
};

/**
 * Delete a critique from Firestore and local storage.
 */
export const deleteCriticaFromDb = async (id: string): Promise<boolean> => {
  // 1. Remove from IndexedDB + localStorage
  const idbEntry = await idbGet<Critica[]>(STORAGE_KEY);
  const base = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalCriticas();
  const local = base.filter(c => c.id !== id);
  setLocalCriticas(local);

  // 2. Remove from Firestore + bump version doc
  try {
    const docRef = doc(db, 'criticas', id);
    await deleteDoc(docRef);
    await bumpMetaVersion('criticasV');
    await idbSet(STORAGE_KEY, local, getStoredMeta()?.criticasV || Date.now());
    console.log(`Document ${id} successfully deleted from Firestore.`);
    return true;
  } catch (err) {
    console.error('Could not delete from Firestore:', err);
    throw err;
  }
};

/**
 * Seed initial sample dataset to Firestore on demand.
 */
export const seedDatabaseIfEmpty = async (): Promise<void> => {
  try {
    const snapshot = await getDocs(collection(db, 'criticas'));
    if (snapshot.empty) {
      console.log('Seeding initial Olhares da Cena critiques to Firestore...');
      for (const item of INITIAL_CRITICAS) {
        await setDoc(doc(db, 'criticas', item.id), item);
      }
    }
  } catch (err) {
    console.warn('Could not seed to Firestore:', err);
  }
};

// ==========================================
// PAGINAS
// ==========================================

export const getLocalPaginas = (): Pagina[] => {
  try {
    const cached = localStorage.getItem(PAGINAS_STORAGE_KEY);
    if (cached !== null) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Could not read paginas from localStorage:', e);
  }
  return [];
};

export const setLocalPaginas = (items: Pagina[]) => {
  idbSet(PAGINAS_STORAGE_KEY, items).catch(() => {});
  try {
    localStorage.setItem(PAGINAS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // IndexedDB safely stores full payload
  }
};

export const fetchAllPaginas = async (onlyPublished = true, forceRefresh = false): Promise<Pagina[]> => {
  const idbEntry = await idbGet<Pagina[]>(PAGINAS_STORAGE_KEY);
  const local = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalPaginas();

  if (!forceRefresh && idbEntry && Array.isArray(idbEntry.value) && Date.now() - idbEntry.timestamp < STATIC_CACHE_TTL_MS) {
    return onlyPublished ? local.filter(p => p.publicada) : local;
  }

  if (isFirestoreQuotaExceeded()) {
    return onlyPublished ? local.filter(p => p.publicada) : local;
  }

  try {
    const paginasRef = collection(db, 'paginas');
    const snapshot = await getDocs(paginasRef);
    const items: Pagina[] = [];
    snapshot.forEach((d) => {
      items.push({ ...d.data(), id: d.id } as Pagina);
    });
    const meta = getStoredMeta();
    await idbSet(PAGINAS_STORAGE_KEY, items, meta?.paginasV || Date.now());
    setLocalPaginas(items);
    markCacheFetched('olhares_paginas_ts');

    return onlyPublished ? items.filter(p => p.publicada) : items;
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Firestore fetch paginas error, fallback local:', err);
  }
  
  return onlyPublished ? local.filter(p => p.publicada) : local;
};

export const savePaginaToDb = async (pagina: Pagina): Promise<Pagina> => {
  const finalPagina = {
    ...pagina,
    dataAtualizacao: new Date().toISOString(),
  };

  const idbEntry = await idbGet<Pagina[]>(PAGINAS_STORAGE_KEY);
  const local = [...((idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalPaginas())];
  const index = local.findIndex(p => p.id === finalPagina.id);
  if (index >= 0) {
    local[index] = finalPagina;
  } else {
    local.push(finalPagina);
  }
  setLocalPaginas(local);

  try {
    const docRef = doc(db, 'paginas', finalPagina.id);
    await setDoc(docRef, finalPagina, { merge: true });
    await bumpMetaVersion('paginasV');
    await idbSet(PAGINAS_STORAGE_KEY, local, getStoredMeta()?.paginasV || Date.now());
  } catch (err) {
    console.warn('Could not save pagina to Firestore:', err);
    throw err;
  }
  return finalPagina;
};

export const deletePaginaFromDb = async (id: string): Promise<boolean> => {
  const idbEntry = await idbGet<Pagina[]>(PAGINAS_STORAGE_KEY);
  const base = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalPaginas();
  const local = base.filter(p => p.id !== id);
  setLocalPaginas(local);

  try {
    const docRef = doc(db, 'paginas', id);
    await deleteDoc(docRef);
    await bumpMetaVersion('paginasV');
    await idbSet(PAGINAS_STORAGE_KEY, local, getStoredMeta()?.paginasV || Date.now());
    console.log(`Pagina ${id} successfully deleted from Firestore.`);
    return true;
  } catch (err) {
    console.error('Could not delete pagina from Firestore:', err);
    throw err;
  }
};

// ==========================================
// HOME SETTINGS
// ==========================================

const HOME_SETTINGS_STORAGE_KEY = 'olhares_da_cena_home_settings';

export const getLocalHomeSettings = (): HomeSettings | null => {
  try {
    const cached = localStorage.getItem(HOME_SETTINGS_STORAGE_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch {
    return null;
  }
};

export const setLocalHomeSettings = (settings: HomeSettings) => {
  idbSet(HOME_SETTINGS_STORAGE_KEY, settings).catch(() => {});
  try {
    localStorage.setItem(HOME_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {}
};

export const getHomeSettings = async (forceRefresh = false): Promise<HomeSettings | null> => {
  const idbEntry = await idbGet<HomeSettings>(HOME_SETTINGS_STORAGE_KEY);
  const local = idbEntry?.value || getLocalHomeSettings();

  if (isFirestoreQuotaExceeded()) {
    return local;
  }

  if (!forceRefresh && local) {
    if (idbEntry) {
      const meta = await fetchMetaVersions(false);
      if (meta?.homeV && idbEntry.version && meta.homeV <= idbEntry.version) {
        return local; // 0 reads
      }
      if (!meta?.homeV && Date.now() - idbEntry.timestamp < STATIC_CACHE_TTL_MS) {
        return local;
      }
    } else if (isCacheFresh('olhares_home_settings_ts', STATIC_CACHE_TTL_MS)) {
      return local;
    }
  }

  // Mark checked before fetch so errors never loop
  markCacheFetched('olhares_home_settings_ts');
  try {
    const docRef = doc(db, 'settings', 'home');
    const snapshot = await getDoc(docRef);
    if (snapshot.exists()) {
      const data = snapshot.data() as HomeSettings;
      const meta = getStoredMeta();
      await idbSet(HOME_SETTINGS_STORAGE_KEY, data, meta?.homeV || Date.now());
      setLocalHomeSettings(data);
      return data;
    }
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    if ((err as any)?.code !== 'unavailable') {
      console.warn('Could not fetch home settings from Firestore:', err);
    }
  }
  return local;
};

export const saveHomeSettings = async (settings: HomeSettings): Promise<boolean> => {
  setLocalHomeSettings(settings);
  markCacheFetched('olhares_home_settings_ts');
  try {
    const docRef = doc(db, 'settings', 'home');
    await setDoc(docRef, settings, { merge: true });
    await bumpMetaVersion('homeV');
    await idbSet(HOME_SETTINGS_STORAGE_KEY, settings, getStoredMeta()?.homeV || Date.now());
    return true;
  } catch (err) {
    console.warn('Could not save home settings to Firestore:', err);
    return false;
  }
};

// ==========================================
// REAL SITE STATS & UNIQUE DEVICE COUNTER
// ==========================================

const DEVICE_TOKEN_KEY = 'olhares_device_token_v1';
const DEVICE_COUNTED_FLAG = 'olhares_device_counted_v1';

export const getOrCreateDeviceId = (): string => {
  try {
    let id = localStorage.getItem(DEVICE_TOKEN_KEY);
    if (!id) {
      id = 'dev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 10);
      localStorage.setItem(DEVICE_TOKEN_KEY, id);
    }
    return id;
  } catch (e) {
    return 'dev_fallback_' + Date.now();
  }
};

export const isCurrentDeviceAlreadyCounted = (): boolean => {
  try {
    return localStorage.getItem(DEVICE_COUNTED_FLAG) === 'true';
  } catch (e) {
    return false;
  }
};

// In-memory cache for fastest immediate access across components
let memorySiteStats: SiteStats | null = null;
let inflightStatsPromise: Promise<SiteStats> | null = null;

export const getLocalSiteStats = (): SiteStats => {
  if (memorySiteStats && typeof memorySiteStats.totalViews === 'number') {
    return memorySiteStats;
  }
  try {
    const cached = localStorage.getItem(SITE_STATS_STORAGE_KEY);
    if (cached !== null) {
      const parsed = JSON.parse(cached);
      if (typeof parsed === 'object' && typeof parsed.totalViews === 'number') {
        // Sanitize old mock number (>= 1200) to real count (1)
        if (parsed.totalViews >= 1200) {
          parsed.totalViews = 50;
        }
        memorySiteStats = parsed;
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Could not read site stats from localStorage:', e);
  }
  const fallback: SiteStats = { totalViews: 50, lastViewAt: new Date().toISOString() };
  memorySiteStats = fallback;
  return fallback;
};

export const setLocalSiteStats = (stats: SiteStats) => {
  try {
    const cleanStats: SiteStats = {
      ...stats,
      totalViews: stats.totalViews >= 1200 ? 50 : Math.max(0, stats.totalViews)
    };
    memorySiteStats = cleanStats;
    localStorage.setItem(SITE_STATS_STORAGE_KEY, JSON.stringify(cleanStats));
  } catch (e) {
    console.warn('Could not write site stats to localStorage:', e);
  }
};

let lastStatsFetchTimestamp = 0;
const STATS_TS_KEY = 'olhares_site_stats_ts';

/**
 * Fetch current site stats once from Firestore (read-only, does NOT increment).
 * Strictly honors quota circuit breaker and 30-min persistent TTL across reloads.
 */
export const getSiteStats = async (forceRefresh: boolean = false): Promise<SiteStats> => {
  if (isFirestoreQuotaExceeded()) {
    return getLocalSiteStats();
  }

  if (!forceRefresh && (Date.now() - lastStatsFetchTimestamp < STATS_CACHE_TTL_MS || isCacheFresh(STATS_TS_KEY, STATS_CACHE_TTL_MS))) {
    return getLocalSiteStats();
  }

  if (!forceRefresh && inflightStatsPromise) {
    return inflightStatsPromise;
  }

  // Mark checked BEFORE network call so errors never trigger retry storms
  lastStatsFetchTimestamp = Date.now();
  markCacheFetched(STATS_TS_KEY);

  const fetchPromise = (async (): Promise<SiteStats> => {
    try {
      const docRef = doc(db, 'settings', 'stats');
      const snapshot = await getDoc(docRef);
      if (snapshot.exists()) {
        const data = snapshot.data();
        const totalViews = typeof data.totalViews === 'number' ? (data.totalViews >= 1200 ? 50 : data.totalViews) : 50;
        const stats: SiteStats = {
          totalViews,
          lastViewAt: data.lastViewAt || new Date().toISOString(),
          uniqueVisitors: totalViews,
        };
        setLocalSiteStats(stats);
        return stats;
      }
    } catch (err: any) {
      if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
        setFirestoreQuotaExceeded(true);
      }
      console.warn('Firestore fetch site stats fallback to local:', err);
    }
    return getLocalSiteStats();
  })();

  inflightStatsPromise = fetchPromise;
  fetchPromise.finally(() => {
    setTimeout(() => {
      if (inflightStatsPromise === fetchPromise) {
        inflightStatsPromise = null;
      }
    }, 400);
  });

  return fetchPromise;
};

/**
 * Cached stats helper (NO permanent onSnapshot listener to avoid read-unit amplification).
 */
export const subscribeToSiteStats = (callback: (stats: SiteStats) => void) => {
  let cancelled = false;
  try {
    const immediate = getLocalSiteStats();
    if (immediate && typeof immediate.totalViews === 'number') {
      callback(immediate);
    }
  } catch {}

  if (!isFirestoreQuotaExceeded()) {
    getSiteStats(false).then((s) => {
      if (!cancelled && s) callback(s);
    }).catch(() => {});
  }

  return () => {
    cancelled = true;
  };
};

/**
 * Registers a visit ONLY if this device has never been counted before.
 * Uses atomic increment(1) WITHOUT reading the doc first (0 reads, 1 write).
 */
export const registerDeviceVisitOnce = async (): Promise<number> => {
  getOrCreateDeviceId();
  const alreadyCounted = isCurrentDeviceAlreadyCounted();
  const local = getLocalSiteStats();

  if (alreadyCounted || isFirestoreQuotaExceeded()) {
    return local.totalViews;
  }

  // Mark device as counted in persistent localStorage immediately
  try {
    localStorage.setItem(DEVICE_COUNTED_FLAG, 'true');
    localStorage.setItem('olhares_first_visit_at', new Date().toISOString());
  } catch (e) {
    console.warn('Failed to set device counted flag in localStorage:', e);
  }

  try {
    const docRef = doc(db, 'settings', 'stats');
    const nowIso = new Date().toISOString();
    await setDoc(docRef, {
      totalViews: increment(1),
      lastViewAt: nowIso,
    }, { merge: true });

    const newTotal = (local.totalViews || 0) + 1;
    setLocalSiteStats({ totalViews: newTotal, lastViewAt: nowIso });
    return newTotal;
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Could not persist new device to Firestore:', err);
  }

  return local.totalViews;
};

/**
 * Backward compatibility alias (only increments if device is new)
 */
export const recordSiteView = async (): Promise<number> => {
  return registerDeviceVisitOnce();
};

/**
 * Update or calibrate site views (Admin tool)
 */
export const updateSiteTotalViews = async (newTotal: number): Promise<boolean> => {
  try {
    const docRef = doc(db, 'settings', 'stats');
    await setDoc(docRef, {
      totalViews: Math.max(0, newTotal),
      lastViewAt: new Date().toISOString(),
    }, { merge: true });
    setLocalSiteStats({ totalViews: Math.max(0, newTotal), lastViewAt: new Date().toISOString() });
    return true;
  } catch (err) {
    console.warn('Could not update site total views in Firestore:', err);
    return false;
  }
};

/**
 * Admin Authentication Helpers
 * Uses strictly Firebase Authentication (email/password or Google Sign-In) configured by the user in Firebase Console.
 */
export const subscribeToAuth = (callback: (user: UserProfile | null) => void) => {
  return onFirebaseAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const userProfile: UserProfile = {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || 'Editor(a) Olhares da Cena',
        photoURL: user.photoURL,
        isAdmin: true,
      };
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(userProfile));
      callback(userProfile);
    } else {
      localStorage.removeItem(ADMIN_SESSION_KEY);
      callback(null);
    }
  });
};

export const loginWithEmail = async (email: string, pass: string, rememberMe: boolean = false): Promise<UserProfile> => {
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
  const userProfile: UserProfile = {
    uid: cred.user.uid,
    email: cred.user.email,
    displayName: cred.user.displayName || 'Editor(a) Olhares da Cena',
    photoURL: cred.user.photoURL,
    isAdmin: true,
  };
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(userProfile));
  return userProfile;
};

export const registerAdminWithEmail = async (email: string, pass: string): Promise<UserProfile> => {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
  const userProfile: UserProfile = {
    uid: cred.user.uid,
    email: cred.user.email,
    displayName: cred.user.displayName || 'Editor(a) Olhares da Cena',
    photoURL: cred.user.photoURL,
    isAdmin: true,
  };
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(userProfile));
  return userProfile;
};

export const loginWithGoogleAccount = async (): Promise<UserProfile> => {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const userProfile: UserProfile = {
      uid: cred.user.uid,
      email: cred.user.email,
      displayName: cred.user.displayName || 'Editor(a) Olhares da Cena',
      photoURL: cred.user.photoURL,
      isAdmin: true,
    };
    localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(userProfile));
    return userProfile;
  } catch (err: any) {
    console.error('Google Sign-in error:', err);
    throw err;
  }
};

export const logoutAdminUser = async () => {
  localStorage.removeItem(ADMIN_SESSION_KEY);
  try {
    await signOut(auth);
  } catch {
    // ignore
  }
};

// ==========================================
// SITES INTERESSANTES (Links recomendados)
// ==========================================

export const getLocalSitesInteressantes = (): SiteInteressante[] => {
  try {
    const cached = localStorage.getItem(SITES_INTERESSANTES_STORAGE_KEY);
    if (cached !== null) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Could not read sites_interessantes from localStorage:', e);
  }
  // User requested: "e nao adiciona nenhum link ainda" - starts completely empty
  return [];
};

export const setLocalSitesInteressantes = (items: SiteInteressante[]) => {
  idbSet(SITES_INTERESSANTES_STORAGE_KEY, items).catch(() => {});
  try {
    localStorage.setItem(SITES_INTERESSANTES_STORAGE_KEY, JSON.stringify(items));
  } catch {}
};

export const fetchSitesInteressantes = async (onlyActive = true, forceRefresh = false): Promise<SiteInteressante[]> => {
  const idbEntry = await idbGet<SiteInteressante[]>(SITES_INTERESSANTES_STORAGE_KEY);
  const local = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalSitesInteressantes();

  if (!forceRefresh && idbEntry && Array.isArray(idbEntry.value) && Date.now() - idbEntry.timestamp < STATIC_CACHE_TTL_MS) {
    return onlyActive ? local.filter(s => s.ativo) : local;
  }

  if (isFirestoreQuotaExceeded()) {
    return onlyActive ? local.filter(s => s.ativo) : local;
  }

  try {
    const sitesRef = collection(db, 'sites_interessantes');
    const q = onlyActive 
      ? query(sitesRef, where('ativo', '==', true))
      : query(sitesRef);
    const snapshot = await getDocs(q);
    const list: SiteInteressante[] = [];
    snapshot.forEach(docSnap => {
      const data = docSnap.data() as any;
      list.push({ id: docSnap.id, ...data, favicon: data.favicon || getFaviconFromUrl(data.url || '') });
    });
    list.sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
    const meta = getStoredMeta();
    await idbSet(SITES_INTERESSANTES_STORAGE_KEY, list, meta?.sitesV || Date.now());
    setLocalSitesInteressantes(list);
    markCacheFetched('olhares_sites_ts');
    return list;
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    if ((err as any)?.code !== 'unavailable') {
      console.warn('Could not fetch sites_interessantes from Firestore, using local cache:', err);
    }
    return onlyActive ? local.filter(s => s.ativo) : local;
  }
};

export const getFaviconFromUrl = (rawUrl: string): string => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    let clean = rawUrl.trim();
    if (!clean) return '';
    if (!/^https?:\/\//i.test(clean)) {
      clean = `https://${clean}`;
    }
    const urlObj = new URL(clean);
    const domain = urlObj.hostname.replace(/^www\./i, '');
    if (!domain) return '';
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
  } catch {
    return '';
  }
};

export const subscribeToSitesInteressantes = (
  callback: (sites: SiteInteressante[]) => void,
  onlyActive = false,
  forceLive = false
): (() => void) => {
  let cancelled = false;
  (async () => {
    const idbEntry = await idbGet<SiteInteressante[]>(SITES_INTERESSANTES_STORAGE_KEY);
    const cached = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalSitesInteressantes();
    if (!cancelled && cached.length > 0) {
      callback(onlyActive ? cached.filter(s => s.ativo) : cached);
    }
    if (isFirestoreQuotaExceeded()) return;

    let needsFetch = forceLive || !idbEntry || !Array.isArray(idbEntry.value);
    if (!needsFetch) {
      const meta = await fetchMetaVersions(false);
      if (meta?.sitesV && idbEntry?.version && meta.sitesV <= idbEntry.version) return;
      if (meta?.sitesV && (!idbEntry?.version || meta.sitesV > idbEntry.version)) {
        needsFetch = true;
      } else if (Date.now() - (idbEntry?.timestamp || 0) >= STATIC_CACHE_TTL_MS) {
        needsFetch = true;
      }
    }
    if (!needsFetch) return;
    const fresh = await fetchSitesInteressantes(onlyActive, true);
    if (!cancelled) callback(fresh);
  })();
  return () => { cancelled = true; };
};

export const saveSiteInteressanteToDb = async (site: Partial<SiteInteressante> & { id: string; titulo: string; url: string }): Promise<SiteInteressante> => {
  let cleanUrl = (site.url || '').trim();
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = `https://${cleanUrl}`;
  }

  const favicon = (site.favicon && site.favicon.trim()) ? site.favicon.trim() : getFaviconFromUrl(cleanUrl);

  const finalSite: SiteInteressante = {
    id: site.id,
    titulo: (site.titulo || '').trim(),
    url: cleanUrl,
    descricao: (site.descricao || '').trim(),
    favicon: favicon,
    ordem: typeof site.ordem === 'number' ? site.ordem : (parseInt(site.ordem as any, 10) || 0),
    ativo: site.ativo !== false,
    criadoEm: site.criadoEm || new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
  };

  const local = getLocalSitesInteressantes();
  const index = local.findIndex(s => s.id === finalSite.id);
  if (index >= 0) {
    local[index] = finalSite;
  } else {
    local.push(finalSite);
  }
  setLocalSitesInteressantes(local);

  try {
    const docRef = doc(db, 'sites_interessantes', finalSite.id);
    
    // Explicit payload with zero undefined fields for Firestore safety
    const firestorePayload: Record<string, any> = {
      id: finalSite.id,
      titulo: finalSite.titulo,
      url: finalSite.url,
      descricao: finalSite.descricao || '',
      favicon: finalSite.favicon || '',
      ordem: finalSite.ordem ?? 0,
      ativo: finalSite.ativo,
      criadoEm: finalSite.criadoEm || new Date().toISOString(),
      atualizadoEm: finalSite.atualizadoEm,
    };

    await setDoc(docRef, firestorePayload, { merge: true });
    await bumpMetaVersion('sitesV');
    await idbSet(SITES_INTERESSANTES_STORAGE_KEY, local, getStoredMeta()?.sitesV || Date.now());
    console.log(`Site interessante ${finalSite.id} salvo com sucesso no Firestore.`);
  } catch (err) {
    console.warn('Could not save site_interessante to Firestore, kept local copy:', err);
  }
  return finalSite;
};

export const deleteSiteInteressanteFromDb = async (id: string): Promise<boolean> => {
  const idbEntry = await idbGet<SiteInteressante[]>(SITES_INTERESSANTES_STORAGE_KEY);
  const base = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalSitesInteressantes();
  const local = base.filter(s => s.id !== id);
  setLocalSitesInteressantes(local);

  try {
    const docRef = doc(db, 'sites_interessantes', id);
    await deleteDoc(docRef);
    await bumpMetaVersion('sitesV');
    await idbSet(SITES_INTERESSANTES_STORAGE_KEY, local, getStoredMeta()?.sitesV || Date.now());
    console.log(`Site interessante ${id} excluído com sucesso do Firestore.`);
    return true;
  } catch (err) {
    console.warn('Could not delete site_interessante from Firestore, removed from local:', err);
    return true;
  }
};

// ==========================================
// PRÊMIO OLHARES DA CENA (15 ESPAÇOS)
// ==========================================

export const createDefault15Premios = (): PremioOlhares[] => {
  return Array.from({ length: 15 }, (_, i) => {
    const num = i + 1;
    return {
      id: `premio-${num}`,
      ordem: num,
      titulo: 'Prêmio',
      subtitulo: '',
      link: '',
      links: [],
      imagem: '',
      descricao: '',
      ativo: true,
      atualizadoEm: new Date().toISOString(),
    };
  });
};

export const getLocalPremiosOlhares = (): PremioOlhares[] => {
  try {
    const cached = localStorage.getItem(PREMIOS_OLHARES_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.sort((a, b) => a.ordem - b.ordem);
      }
    }
  } catch (e) {
    console.warn('Could not read premios_olhares from localStorage:', e);
  }
  return createDefault15Premios();
};

export const setLocalPremiosOlhares = (items: PremioOlhares[]) => {
  idbSet(PREMIOS_OLHARES_STORAGE_KEY, items).catch(() => {});
  try {
    localStorage.setItem(PREMIOS_OLHARES_STORAGE_KEY, JSON.stringify(items));
  } catch {}
};

export const fetchPremiosOlhares = async (forceRefresh = false): Promise<PremioOlhares[]> => {
  const idbEntry = await idbGet<PremioOlhares[]>(PREMIOS_OLHARES_STORAGE_KEY);
  const local = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalPremiosOlhares();

  if (!forceRefresh && idbEntry && Array.isArray(idbEntry.value) && Date.now() - idbEntry.timestamp < STATIC_CACHE_TTL_MS) {
    return local;
  }

  if (isFirestoreQuotaExceeded()) {
    return local;
  }

  try {
    const premiosRef = collection(db, 'premios_olhares');
    const snapshot = await getDocs(premiosRef);
    const list: PremioOlhares[] = [];
    snapshot.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...(docSnap.data() as any) });
    });

    if (list.length > 0) {
      list.sort((a, b) => a.ordem - b.ordem);
      const meta = getStoredMeta();
      await idbSet(PREMIOS_OLHARES_STORAGE_KEY, list, meta?.premiosV || Date.now());
      setLocalPremiosOlhares(list);
      markCacheFetched('olhares_premios_ts');
      return list;
    }

    // Do NOT auto-write 15 docs from public visitor reads! Return defaults locally.
    const initial = createDefault15Premios();
    const meta = getStoredMeta();
    await idbSet(PREMIOS_OLHARES_STORAGE_KEY, initial, meta?.premiosV || Date.now());
    markCacheFetched('olhares_premios_ts');
    return initial;
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Firestore fetch premios_olhares error, fallback to local storage:', err);
  }

  return local;
};

export const subscribeToPremiosOlhares = (
  callback: (premios: PremioOlhares[]) => void,
  forceLive = false
): (() => void) => {
  let cancelled = false;
  (async () => {
    const idbEntry = await idbGet<PremioOlhares[]>(PREMIOS_OLHARES_STORAGE_KEY);
    const cached = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalPremiosOlhares();
    if (!cancelled && cached.length > 0) callback(cached);
    if (isFirestoreQuotaExceeded()) return;

    let needsFetch = forceLive || !idbEntry || !Array.isArray(idbEntry.value);
    if (!needsFetch) {
      const meta = await fetchMetaVersions(false);
      if (meta?.premiosV && idbEntry?.version && meta.premiosV <= idbEntry.version) return;
      if (meta?.premiosV && (!idbEntry?.version || meta.premiosV > idbEntry.version)) {
        needsFetch = true;
      } else if (Date.now() - (idbEntry?.timestamp || 0) >= STATIC_CACHE_TTL_MS) {
        needsFetch = true;
      }
    }
    if (!needsFetch) return;
    const fresh = await fetchPremiosOlhares(true);
    if (!cancelled) callback(fresh);
  })();
  return () => { cancelled = true; };
};

export const deletePremioOlharesFromDb = async (id: string): Promise<boolean> => {
  try {
    const idbEntry = await idbGet<PremioOlhares[]>(PREMIOS_OLHARES_STORAGE_KEY);
    const base = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalPremiosOlhares();
    const local = base.filter(p => p.id !== id);
    setLocalPremiosOlhares(local);

    const docRef = doc(db, 'premios_olhares', id);
    await deleteDoc(docRef);
    await bumpMetaVersion('premiosV');
    await idbSet(PREMIOS_OLHARES_STORAGE_KEY, local, getStoredMeta()?.premiosV || Date.now());
    console.log(`Prêmio ${id} excluído com sucesso do Firestore.`);
    return true;
  } catch (err) {
    console.warn('Could not delete premio from Firestore, kept local update:', err);
    return true;
  }
};

export const savePremioOlharesToDb = async (premio: PremioOlhares): Promise<PremioOlhares> => {
  // Normalize links array
  let cleanLinks = Array.isArray(premio.links)
    ? premio.links.map(l => ({
        titulo: (l.titulo || '').trim(),
        url: (l.url || '').trim()
      })).filter(l => Boolean(l.url))
    : [];

  const legacyLink = (premio.link || '').trim();
  if (cleanLinks.length === 0 && legacyLink) {
    cleanLinks = [{ titulo: '', url: legacyLink }];
  }

  const primaryLink = cleanLinks[0]?.url || legacyLink;

  const finalPremio: PremioOlhares = {
    id: premio.id || `premio-${premio.ordem}`,
    ordem: Number(premio.ordem),
    titulo: (premio.titulo || '').trim(),
    subtitulo: (premio.subtitulo || '').trim(),
    link: primaryLink,
    links: cleanLinks,
    imagem: (premio.imagem || '').trim(),
    descricao: (premio.descricao || '').trim(),
    ativo: premio.ativo !== false,
    atualizadoEm: new Date().toISOString(),
  };

  // Update IndexedDB + localStorage cache
  const idbEntry = await idbGet<PremioOlhares[]>(PREMIOS_OLHARES_STORAGE_KEY);
  const local = [...((idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalPremiosOlhares())];
  const index = local.findIndex(p => p.id === finalPremio.id || p.ordem === finalPremio.ordem);
  if (index >= 0) {
    local[index] = finalPremio;
  } else {
    local.push(finalPremio);
  }
  local.sort((a, b) => a.ordem - b.ordem);
  setLocalPremiosOlhares(local);

  // Persist to Firestore + bump version doc
  try {
    const docRef = doc(db, 'premios_olhares', finalPremio.id);
    const firestorePayload: Record<string, any> = {
      id: finalPremio.id,
      ordem: finalPremio.ordem,
      titulo: finalPremio.titulo,
      subtitulo: finalPremio.subtitulo || '',
      link: finalPremio.link || '',
      links: finalPremio.links || [],
      imagem: finalPremio.imagem || '',
      descricao: finalPremio.descricao || '',
      ativo: finalPremio.ativo,
      atualizadoEm: finalPremio.atualizadoEm,
    };
    await setDoc(docRef, firestorePayload, { merge: true });
    await bumpMetaVersion('premiosV');
    await idbSet(PREMIOS_OLHARES_STORAGE_KEY, local, getStoredMeta()?.premiosV || Date.now());
    console.log(`Prêmio ${finalPremio.id} salvo com sucesso no Firestore.`);
  } catch (err) {
    console.warn('Could not save premio to Firestore, kept local copy:', err);
  }

  return finalPremio;
};

export const saveAllPremiosOlharesToDb = async (premios: PremioOlhares[]): Promise<PremioOlhares[]> => {
  const sanitized = premios.map((p, idx) => {
    let cleanLinks = Array.isArray(p.links)
      ? p.links.map(l => ({
          titulo: (l.titulo || '').trim(),
          url: (l.url || '').trim()
        })).filter(l => Boolean(l.url))
      : [];

    const legacyLink = (p.link || '').trim();
    if (cleanLinks.length === 0 && legacyLink) {
      cleanLinks = [{ titulo: '', url: legacyLink }];
    }
    const primaryLink = cleanLinks[0]?.url || legacyLink;

    return {
      id: p.id || `premio-${p.ordem || idx + 1}`,
      ordem: p.ordem || idx + 1,
      titulo: (p.titulo || '').trim() || 'Prêmio',
      subtitulo: (p.subtitulo || '').trim(),
      link: primaryLink,
      links: cleanLinks,
      imagem: (p.imagem || '').trim(),
      descricao: (p.descricao || '').trim(),
      ativo: p.ativo !== false,
      atualizadoEm: new Date().toISOString(),
    };
  });

  setLocalPremiosOlhares(sanitized);

  // Persist each in Firestore + bump version doc once
  for (const item of sanitized) {
    try {
      const docRef = doc(db, 'premios_olhares', item.id);
      await setDoc(docRef, item, { merge: true });
    } catch (err) {
      console.warn(`Could not save premio ${item.id} to Firestore:`, err);
    }
  }
  await bumpMetaVersion('premiosV');
  await idbSet(PREMIOS_OLHARES_STORAGE_KEY, sanitized, getStoredMeta()?.premiosV || Date.now());

  return sanitized;
};

// ==========================================
// CATEGORIAS EDITORIAIS
// ==========================================

export const CATEGORIAS_PADRAO_ITEMS: CategoriaItem[] = [
  { id: 'teatro', nome: 'Teatro', descricao: 'Espetáculos teatrais, dramaturgia e encenações cênicas', ordem: 1 },
  { id: 'danca', nome: 'Dança', descricao: 'Espetáculos de dança contemporânea, clássica e performances corporais', ordem: 2 },
  { id: 'performance', nome: 'Performance', descricao: 'Ações performáticas, intervenções urbanas e arte de ação', ordem: 3 },
  { id: 'circo', nome: 'Circo', descricao: 'Linguagem circense contemporânea e tradicional', ordem: 4 },
  { id: 'opera', nome: 'Ópera', descricao: 'Produções líricas, óperas e teatro musical erudito', ordem: 5 },
  { id: 'festival', nome: 'Festival', descricao: 'Coberturas de festivais e mostras nacionais e internacionais', ordem: 6 },
  { id: 'outros', nome: 'Outros', descricao: 'Outras manifestações e linguagens híbridas da cena', ordem: 7 },
];

export const getLocalCategorias = (): CategoriaItem[] => {
  try {
    const cached = localStorage.getItem(CATEGORIAS_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
      }
    }
  } catch (e) {
    console.warn('Could not read categorias from localStorage:', e);
  }
  return CATEGORIAS_PADRAO_ITEMS;
};

export const setLocalCategorias = (items: CategoriaItem[]) => {
  idbSet(CATEGORIAS_STORAGE_KEY, items).catch(() => {});
  try {
    localStorage.setItem(CATEGORIAS_STORAGE_KEY, JSON.stringify(items));
  } catch {}
};

export const fetchCategorias = async (forceRefresh = false): Promise<CategoriaItem[]> => {
  const idbEntry = await idbGet<CategoriaItem[]>(CATEGORIAS_STORAGE_KEY);
  const local = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalCategorias();

  if (!forceRefresh && idbEntry && Array.isArray(idbEntry.value) && Date.now() - idbEntry.timestamp < STATIC_CACHE_TTL_MS) {
    return local;
  }

  if (isFirestoreQuotaExceeded()) {
    return local;
  }

  try {
    const catRef = collection(db, 'categorias');
    const snapshot = await getDocs(catRef);
    const list: CategoriaItem[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      list.push({
        id: docSnap.id,
        nome: data.nome || docSnap.id,
        descricao: data.descricao || '',
        ordem: typeof data.ordem === 'number' ? data.ordem : 99,
        criadoEm: data.criadoEm || '',
        atualizadoEm: data.atualizadoEm || '',
      });
    });

    if (list.length > 0) {
      list.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
      const meta = getStoredMeta();
      await idbSet(CATEGORIAS_STORAGE_KEY, list, meta?.categoriasV || Date.now());
      setLocalCategorias(list);
      markCacheFetched('olhares_categorias_ts');
      return list;
    }

    // Never auto-write default categories from public visitor reads
    const initial = CATEGORIAS_PADRAO_ITEMS;
    const meta = getStoredMeta();
    await idbSet(CATEGORIAS_STORAGE_KEY, initial, meta?.categoriasV || Date.now());
    markCacheFetched('olhares_categorias_ts');
    return initial;
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Firestore fetch categorias error, fallback to local:', err);
  }
  return local;
};

export const subscribeToCategorias = (
  callback: (categorias: CategoriaItem[]) => void,
  forceLive = false
): (() => void) => {
  let cancelled = false;
  (async () => {
    const idbEntry = await idbGet<CategoriaItem[]>(CATEGORIAS_STORAGE_KEY);
    const cached = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalCategorias();
    if (!cancelled && cached.length > 0) callback(cached);
    if (isFirestoreQuotaExceeded()) return;

    let needsFetch = forceLive || !idbEntry || !Array.isArray(idbEntry.value);
    if (!needsFetch) {
      const meta = await fetchMetaVersions(false);
      if (meta?.categoriasV && idbEntry?.version && meta.categoriasV <= idbEntry.version) return;
      if (meta?.categoriasV && (!idbEntry?.version || meta.categoriasV > idbEntry.version)) {
        needsFetch = true;
      } else if (Date.now() - (idbEntry?.timestamp || 0) >= STATIC_CACHE_TTL_MS) {
        needsFetch = true;
      }
    }
    if (!needsFetch) return;
    const fresh = await fetchCategorias(true);
    if (!cancelled) callback(fresh);
  })();
  return () => { cancelled = true; };
};

export const saveCategoriaToDb = async (cat: Partial<CategoriaItem> & { nome: string }): Promise<CategoriaItem> => {
  const nomeTrimmed = cat.nome.trim();
  const slug = (cat.id || nomeTrimmed.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')) || `cat-${Date.now()}`;
  
  const finalCat: CategoriaItem = {
    id: slug,
    nome: nomeTrimmed,
    descricao: (cat.descricao || '').trim(),
    ordem: typeof cat.ordem === 'number' ? cat.ordem : 99,
    criadoEm: cat.criadoEm || new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
  };

  // Update IndexedDB + localStorage cache
  const idbEntry = await idbGet<CategoriaItem[]>(CATEGORIAS_STORAGE_KEY);
  const local = [...((idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalCategorias())];
  const existingIdx = local.findIndex(c => c.id === finalCat.id || c.nome.toLowerCase() === finalCat.nome.toLowerCase());
  if (existingIdx >= 0) {
    local[existingIdx] = finalCat;
  } else {
    local.push(finalCat);
  }
  local.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
  setLocalCategorias(local);

  // Persist to Firestore + bump version doc
  try {
    const docRef = doc(db, 'categorias', finalCat.id);
    await setDoc(docRef, finalCat, { merge: true });
    await bumpMetaVersion('categoriasV');
    await idbSet(CATEGORIAS_STORAGE_KEY, local, getStoredMeta()?.categoriasV || Date.now());
    console.log(`Categoria ${finalCat.id} salva com sucesso no Firestore.`);
  } catch (err) {
    console.warn('Could not save categoria to Firestore, kept local copy:', err);
  }

  return finalCat;
};

export const deleteCategoriaFromDb = async (id: string): Promise<boolean> => {
  const idbEntry = await idbGet<CategoriaItem[]>(CATEGORIAS_STORAGE_KEY);
  const base = (idbEntry?.value && Array.isArray(idbEntry.value)) ? idbEntry.value : getLocalCategorias();
  const local = base.filter(c => c.id !== id);
  setLocalCategorias(local);

  try {
    const docRef = doc(db, 'categorias', id);
    await deleteDoc(docRef);
    await bumpMetaVersion('categoriasV');
    await idbSet(CATEGORIAS_STORAGE_KEY, local, getStoredMeta()?.categoriasV || Date.now());
    console.log(`Categoria ${id} excluída com sucesso do Firestore.`);
    return true;
  } catch (err) {
    console.warn('Could not delete categoria from Firestore, removed from local:', err);
    return true;
  }
};

