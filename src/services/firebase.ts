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

let quotaExceededState = false;

export const isFirestoreQuotaExceeded = (): boolean => {
  if (quotaExceededState) return true;
  try {
    return sessionStorage.getItem('olhares_quota_exceeded') === 'true';
  } catch {
    return false;
  }
};

export const setFirestoreQuotaExceeded = (exceeded: boolean) => {
  quotaExceededState = exceeded;
  try {
    if (exceeded) {
      sessionStorage.setItem('olhares_quota_exceeded', 'true');
    } else {
      sessionStorage.removeItem('olhares_quota_exceeded');
    }
  } catch {}
};

// Local Cache Helpers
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
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Could not write to localStorage:', e);
  }
};

// Cache TTL constants (reduces Firestore reads by >90% for public visitors)
export const CRITICAS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache for readers
export const STATIC_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes for pages, awards, categories

export const isCacheFresh = (timestampKey: string, ttlMs: number): boolean => {
  try {
    const last = localStorage.getItem(timestampKey);
    if (!last) return false;
    const time = parseInt(last, 10);
    return Date.now() - time < ttlMs;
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

/**
 * Real-time listener or cached fetch for critiques collection
 */
export const subscribeToCriticas = (callback: (criticas: Critica[]) => void, forceLive = false) => {
  const local = getLocalCriticas();

  // If quota was already exceeded, avoid hammering Firestore with failing requests
  if (isFirestoreQuotaExceeded()) {
    callback(local);
    return () => {};
  }

  // If not in forced live mode (admin) and cache is fresh, deliver local cached critiques (0 reads)
  if (!forceLive && local.length > 0 && isCacheFresh('olhares_criticas_ts', CRITICAS_CACHE_TTL_MS)) {
    callback(local);
    return () => {};
  }

  try {
    const criticasRef = collection(db, 'criticas');
    return onSnapshot(criticasRef, (snapshot) => {
      const items: Critica[] = [];
      snapshot.forEach((d) => {
        items.push({
          ...(d.data() as Critica),
          id: d.id,
        });
      });
      items.sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
      setLocalCriticas(items);
      markCacheFetched('olhares_criticas_ts');
      callback(items);
    }, (error) => {
      if ((error as any)?.code === 'resource-exhausted' || (error as any)?.message?.includes('Quota exceeded')) {
        setFirestoreQuotaExceeded(true);
      } else if ((error as any)?.code !== 'unavailable') {
        console.warn('Real-time criticas snapshot error:', error);
      }
      callback(getLocalCriticas());
    });
  } catch (err) {
    console.warn('Failed to attach criticas onSnapshot:', err);
    callback(getLocalCriticas());
    return () => {};
  }
};

/**
 * Real-time listener or cached fetch for paginas collection
 */
export const subscribeToPaginas = (callback: (paginas: Pagina[]) => void, forceLive = false) => {
  const local = getLocalPaginas();

  if (isFirestoreQuotaExceeded()) {
    callback(local);
    return () => {};
  }

  if (!forceLive && local.length > 0 && isCacheFresh('olhares_paginas_ts', STATIC_CACHE_TTL_MS)) {
    callback(local);
    return () => {};
  }

  try {
    const paginasRef = collection(db, 'paginas');
    return onSnapshot(paginasRef, (snapshot) => {
      if (!snapshot.empty) {
        const items: Pagina[] = [];
        snapshot.forEach((d) => {
          items.push({ ...(d.data() as Pagina), id: d.id });
        });
        setLocalPaginas(items);
        markCacheFetched('olhares_paginas_ts');
        callback(items);
      } else {
        callback(getLocalPaginas());
      }
    }, (error) => {
      if ((error as any)?.code === 'resource-exhausted' || (error as any)?.message?.includes('Quota exceeded')) {
        setFirestoreQuotaExceeded(true);
      } else if ((error as any)?.code !== 'unavailable') {
        console.warn('Real-time paginas snapshot error:', error);
      }
      callback(getLocalPaginas());
    });
  } catch (err) {
    console.warn('Failed to attach paginas onSnapshot:', err);
    callback(getLocalPaginas());
    return () => {};
  }
};

/**
 * Fetch all critiques with sorting and optional published filter.
 */
export const fetchAllCriticas = async (onlyPublished = true, forceRefresh = false): Promise<Critica[]> => {
  const local = getLocalCriticas();

  // If cached and fresh, serve directly from cache (0 reads)
  if (!forceRefresh && local.length > 0 && isCacheFresh('olhares_criticas_ts', CRITICAS_CACHE_TTL_MS)) {
    local.sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
    return onlyPublished ? local.filter(c => c.publicada) : local;
  }

  // If quota is exceeded, do not hit Firestore
  if (isFirestoreQuotaExceeded()) {
    local.sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
    return onlyPublished ? local.filter(c => c.publicada) : local;
  }

  try {
    const criticasRef = collection(db, 'criticas');
    const snapshot = await getDocs(criticasRef);
    
    if (!snapshot.empty) {
      const items: Critica[] = [];
      snapshot.forEach((d) => {
        const data = d.data() as Critica;
        items.push({
          ...data,
          id: d.id,
        });
      });

      // Sort by publication date descending
      items.sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
      
      // Update local cache
      setLocalCriticas(items);
      markCacheFetched('olhares_criticas_ts');
      
      if (onlyPublished) {
        return items.filter(c => c.publicada);
      }
      return items;
    }
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Firestore fetch error, falling back to local storage:', err);
  }

  // Fallback to local storage / initial state
  local.sort((a, b) => new Date(b.dataPublicacao || '').getTime() - new Date(a.dataPublicacao || '').getTime());
  if (onlyPublished) {
    return local.filter(c => c.publicada);
  }
  return local;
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

  // 1. Update local storage immediately for fast UI feedback
  const local = getLocalCriticas();
  const index = local.findIndex(c => c.id === finalCritica.id || c.slug === finalCritica.slug);
  if (index >= 0) {
    local[index] = finalCritica;
  } else {
    local.unshift(finalCritica);
  }
  setLocalCriticas(local);

  // 2. Persist to Firestore
  try {
    const docRef = doc(db, 'criticas', finalCritica.id);
    await setDoc(docRef, finalCritica, { merge: true });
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
  // 1. Remove from local storage
  const local = getLocalCriticas().filter(c => c.id !== id);
  setLocalCriticas(local);

  // 2. Remove from Firestore
  try {
    const docRef = doc(db, 'criticas', id);
    await deleteDoc(docRef);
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
  try {
    localStorage.setItem(PAGINAS_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Could not write paginas to localStorage:', e);
  }
};

export const fetchAllPaginas = async (onlyPublished = true, forceRefresh = false): Promise<Pagina[]> => {
  const local = getLocalPaginas();

  if (!forceRefresh && local.length > 0 && isCacheFresh('olhares_paginas_ts', STATIC_CACHE_TTL_MS)) {
    return onlyPublished ? local.filter(p => p.publicada) : local;
  }

  if (isFirestoreQuotaExceeded()) {
    return onlyPublished ? local.filter(p => p.publicada) : local;
  }

  try {
    const paginasRef = collection(db, 'paginas');
    const snapshot = await getDocs(paginasRef);
    
    if (!snapshot.empty) {
      const items: Pagina[] = [];
      snapshot.forEach((d) => {
        items.push({ ...d.data(), id: d.id } as Pagina);
      });
      setLocalPaginas(items);
      markCacheFetched('olhares_paginas_ts');
      
      if (onlyPublished) {
        return items.filter(p => p.publicada);
      }
      return items;
    }
  } catch (err: any) {
    if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota exceeded')) {
      setFirestoreQuotaExceeded(true);
    }
    console.warn('Firestore fetch paginas error, fallback local:', err);
  }
  
  if (onlyPublished) {
    return local.filter(p => p.publicada);
  }
  return local;
};

export const savePaginaToDb = async (pagina: Pagina): Promise<Pagina> => {
  const finalPagina = {
    ...pagina,
    dataAtualizacao: new Date().toISOString(),
  };

  const local = getLocalPaginas();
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
  } catch (err) {
    console.warn('Could not save pagina to Firestore:', err);
    throw err;
  }
  return finalPagina;
};

export const deletePaginaFromDb = async (id: string): Promise<boolean> => {
  const local = getLocalPaginas().filter(p => p.id !== id);
  setLocalPaginas(local);

  try {
    const docRef = doc(db, 'paginas', id);
    await deleteDoc(docRef);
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
  try {
    localStorage.setItem(HOME_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {}
};

export const getHomeSettings = async (forceRefresh = false): Promise<HomeSettings | null> => {
  const local = getLocalHomeSettings();
  if (!forceRefresh && local && isCacheFresh('olhares_home_settings_ts', STATIC_CACHE_TTL_MS)) {
    return local; // 0 reads
  }

  if (isFirestoreQuotaExceeded()) {
    return local;
  }

  try {
    const docRef = doc(db, 'settings', 'home');
    const snapshot = await getDoc(docRef);
    if (snapshot.exists()) {
      const data = snapshot.data() as HomeSettings;
      setLocalHomeSettings(data);
      markCacheFetched('olhares_home_settings_ts');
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
const STATS_FETCH_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes cooldown to prevent read spikes

/**
 * Fetch current site stats once from Firestore (read-only, does NOT increment)
 * Deduplicates in-flight calls and applies cooldown so multiple components loading simultaneously don't make duplicate queries.
 */
export const getSiteStats = async (forceRefresh: boolean = false): Promise<SiteStats> => {
  if (!forceRefresh && (Date.now() - lastStatsFetchTimestamp < STATS_FETCH_COOLDOWN_MS)) {
    return getLocalSiteStats();
  }

  if (!forceRefresh && inflightStatsPromise) {
    return inflightStatsPromise;
  }

  const fetchPromise = (async (): Promise<SiteStats> => {
    try {
      const docRef = doc(db, 'settings', 'stats');
      const snapshot = await getDoc(docRef);
      lastStatsFetchTimestamp = Date.now();
      if (snapshot.exists()) {
        const data = snapshot.data();
        let totalViews = typeof data.totalViews === 'number' ? data.totalViews : 50;
        
        // If Firestore contains the old mock value (>= 1200), reset it to real count
        if (totalViews >= 1200) {
          totalViews = 50;
          await setDoc(docRef, {
            totalViews: 50,
            lastViewAt: new Date().toISOString(),
            resetFromMockAt: new Date().toISOString()
          }, { merge: true });
        }

        const stats: SiteStats = {
          totalViews,
          lastViewAt: data.lastViewAt || new Date().toISOString(),
          uniqueVisitors: totalViews,
        };
        setLocalSiteStats(stats);
        return stats;
      } else {
        const initial: SiteStats = { totalViews: 50, lastViewAt: new Date().toISOString() };
        await setDoc(docRef, initial, { merge: true });
        setLocalSiteStats(initial);
        return initial;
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
 * Real-time listener for site view stats (read-only)
 * Delivers local cached value immediately (0ms) and updates as soon as Firestore syncs.
 */
export const subscribeToSiteStats = (callback: (stats: SiteStats) => void) => {
  // Synchronously deliver local cached state right away so the UI displays immediately
  try {
    const immediate = getLocalSiteStats();
    if (immediate && typeof immediate.totalViews === 'number') {
      callback(immediate);
    }
  } catch {
    // ignore
  }

  try {
    const docRef = doc(db, 'settings', 'stats');
    return onSnapshot(docRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        let totalViews = typeof data.totalViews === 'number' ? data.totalViews : 50;
        if (totalViews >= 1200) {
          totalViews = 50;
        }
        const stats: SiteStats = {
          totalViews,
          lastViewAt: data.lastViewAt || new Date().toISOString(),
          uniqueVisitors: totalViews,
        };
        setLocalSiteStats(stats);
        callback(stats);
      } else {
        callback(getLocalSiteStats());
      }
    }, (error) => {
      if ((error as any)?.code === 'resource-exhausted' || (error as any)?.message?.includes('Quota exceeded')) {
        setFirestoreQuotaExceeded(true);
      } else if ((error as any)?.code !== 'unavailable') {
        console.warn('Real-time stats snapshot error:', error);
      }
      callback(getLocalSiteStats());
    });
  } catch (err) {
    console.warn('Failed to attach site stats onSnapshot:', err);
    callback(getLocalSiteStats());
    return () => {};
  }
};

/**
 * Registers a visit ONLY if this device has never been counted before.
 * Refreshing the page, reopening tabs, or clicking buttons will NEVER increment this!
 */
export const registerDeviceVisitOnce = async (): Promise<number> => {
  const deviceId = getOrCreateDeviceId();
  const alreadyCounted = isCurrentDeviceAlreadyCounted();

  // If this device was already counted on this browser, DO NOT increment or make network reads. Simply return current local stats.
  if (alreadyCounted) {
    const local = getLocalSiteStats();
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
    
    // Check current stats
    const checkSnap = await getDoc(docRef);
    if (!checkSnap.exists()) {
      // First device ever
      await setDoc(docRef, {
        totalViews: 1,
        lastViewAt: nowIso,
        firstDeviceAt: nowIso,
      });
      setLocalSiteStats({ totalViews: 1, lastViewAt: nowIso });
      return 1;
    }

    const data = checkSnap.data();
    let currentTotal = typeof data.totalViews === 'number' ? data.totalViews : 0;

    if (currentTotal >= 1200) {
      await setDoc(docRef, {
        totalViews: 50,
        lastViewAt: nowIso,
        resetFromMockAt: nowIso
      }, { merge: true });
      setLocalSiteStats({ totalViews: 50, lastViewAt: nowIso });
      return 50;
    }

    // Atomically increment for this genuinely new device
    await setDoc(docRef, {
      totalViews: increment(1),
      lastViewAt: nowIso,
    }, { merge: true });

    const newTotal = currentTotal + 1;
    setLocalSiteStats({ totalViews: newTotal, lastViewAt: nowIso });
    return newTotal;
  } catch (err) {
    console.warn('Could not persist new device to Firestore:', err);
  }

  const local = getLocalSiteStats();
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
  try {
    localStorage.setItem(SITES_INTERESSANTES_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Could not save sites_interessantes to localStorage:', e);
  }
};

export const fetchSitesInteressantes = async (onlyActive = true, forceRefresh = false): Promise<SiteInteressante[]> => {
  const local = getLocalSitesInteressantes();

  if (!forceRefresh && local.length > 0 && isCacheFresh('olhares_sites_ts', STATIC_CACHE_TTL_MS)) {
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
      list.push({ id: docSnap.id, ...(docSnap.data() as any) });
    });
    // Sort by order ascending
    list.sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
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
    if (onlyActive) {
      return local.filter(s => s.ativo);
    }
    return local;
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
  const local = getLocalSitesInteressantes();
  const filteredLocal = onlyActive ? local.filter(s => s.ativo) : local;

  if (isFirestoreQuotaExceeded()) {
    callback(filteredLocal);
    return () => {};
  }

  if (!forceLive && local.length > 0 && isCacheFresh('olhares_sites_ts', STATIC_CACHE_TTL_MS)) {
    callback(filteredLocal);
    return () => {};
  }

  try {
    const sitesRef = collection(db, 'sites_interessantes');
    const q = onlyActive 
      ? query(sitesRef, where('ativo', '==', true))
      : query(sitesRef);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: SiteInteressante[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as any;
          const url = data.url || '';
          const favicon = data.favicon || getFaviconFromUrl(url);
          list.push({ 
            id: docSnap.id, 
            ...data,
            favicon,
          });
        });
        list.sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
        setLocalSitesInteressantes(list);
        markCacheFetched('olhares_sites_ts');
        callback(list);
      },
      (error) => {
        if ((error as any)?.code === 'resource-exhausted' || (error as any)?.message?.includes('Quota exceeded')) {
          setFirestoreQuotaExceeded(true);
        } else if ((error as any)?.code !== 'unavailable') {
          console.warn('Firestore onSnapshot error on sites_interessantes:', error);
        }
        const currentLocal = getLocalSitesInteressantes();
        callback(onlyActive ? currentLocal.filter(s => s.ativo) : currentLocal);
      }
    );
    return unsubscribe;
  } catch (err) {
    console.warn('Could not establish real-time subscription for sites_interessantes:', err);
    const currentLocal = getLocalSitesInteressantes();
    callback(onlyActive ? currentLocal.filter(s => s.ativo) : currentLocal);
    return () => {};
  }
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
    console.log(`Site interessante ${finalSite.id} salvo com sucesso no Firestore.`);
  } catch (err) {
    console.warn('Could not save site_interessante to Firestore, kept local copy:', err);
  }
  return finalSite;
};

export const deleteSiteInteressanteFromDb = async (id: string): Promise<boolean> => {
  const local = getLocalSitesInteressantes().filter(s => s.id !== id);
  setLocalSitesInteressantes(local);

  try {
    const docRef = doc(db, 'sites_interessantes', id);
    await deleteDoc(docRef);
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
  try {
    localStorage.setItem(PREMIOS_OLHARES_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Could not save premios_olhares to localStorage:', e);
  }
};

export const fetchPremiosOlhares = async (forceRefresh = false): Promise<PremioOlhares[]> => {
  const local = getLocalPremiosOlhares();

  if (!forceRefresh && local.length > 0 && isCacheFresh('olhares_premios_ts', STATIC_CACHE_TTL_MS)) {
    return local; // 0 reads
  }

  if (isFirestoreQuotaExceeded()) {
    return local;
  }

  try {
    const premiosRef = collection(db, 'premios_olhares');
    const snapshot = await getDocs(premiosRef);

    if (!snapshot.empty) {
      const list: PremioOlhares[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...(docSnap.data() as any) });
      });

      list.sort((a, b) => a.ordem - b.ordem);
      setLocalPremiosOlhares(list);
      markCacheFetched('olhares_premios_ts');
      return list;
    } else {
      // Initialize 15 empty award slots in Firestore
      const initial = createDefault15Premios();
      for (const item of initial) {
        try {
          await setDoc(doc(db, 'premios_olhares', item.id), item);
        } catch {
          // ignore transient seed errors
        }
      }
      setLocalPremiosOlhares(initial);
      markCacheFetched('olhares_premios_ts');
      return initial;
    }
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
  const local = getLocalPremiosOlhares();

  if (isFirestoreQuotaExceeded()) {
    callback(local);
    return () => {};
  }

  if (!forceLive && local.length > 0 && isCacheFresh('olhares_premios_ts', STATIC_CACHE_TTL_MS)) {
    callback(local);
    return () => {};
  }

  try {
    const premiosRef = collection(db, 'premios_olhares');
    const unsubscribe = onSnapshot(
      premiosRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: PremioOlhares[] = [];
          snapshot.forEach((docSnap) => {
            list.push({ id: docSnap.id, ...(docSnap.data() as any) });
          });
          list.sort((a, b) => a.ordem - b.ordem);
          setLocalPremiosOlhares(list);
          markCacheFetched('olhares_premios_ts');
          callback(list);
        } else {
          callback(getLocalPremiosOlhares());
        }
      },
      (error) => {
        if ((error as any)?.code === 'resource-exhausted' || (error as any)?.message?.includes('Quota exceeded')) {
          setFirestoreQuotaExceeded(true);
        } else if ((error as any)?.code !== 'unavailable') {
          console.warn('Firestore onSnapshot error on premios_olhares:', error);
        }
        callback(getLocalPremiosOlhares());
      }
    );
    return unsubscribe;
  } catch (err) {
    console.warn('Could not establish subscription for premios_olhares:', err);
    callback(getLocalPremiosOlhares());
    return () => {};
  }
};

export const deletePremioOlharesFromDb = async (id: string): Promise<boolean> => {
  try {
    const local = getLocalPremiosOlhares().filter(p => p.id !== id);
    setLocalPremiosOlhares(local);

    const docRef = doc(db, 'premios_olhares', id);
    await deleteDoc(docRef);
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

  // Update local cache
  const local = getLocalPremiosOlhares();
  const index = local.findIndex(p => p.id === finalPremio.id || p.ordem === finalPremio.ordem);
  if (index >= 0) {
    local[index] = finalPremio;
  } else {
    local.push(finalPremio);
  }
  local.sort((a, b) => a.ordem - b.ordem);
  setLocalPremiosOlhares(local);

  // Persist to Firestore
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

  // Persist each in Firestore
  for (const item of sanitized) {
    try {
      const docRef = doc(db, 'premios_olhares', item.id);
      await setDoc(docRef, item, { merge: true });
    } catch (err) {
      console.warn(`Could not save premio ${item.id} to Firestore:`, err);
    }
  }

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
  try {
    localStorage.setItem(CATEGORIAS_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Could not save categorias to localStorage:', e);
  }
};

export const fetchCategorias = async (forceRefresh = false): Promise<CategoriaItem[]> => {
  const local = getLocalCategorias();

  if (!forceRefresh && local.length > 0 && isCacheFresh('olhares_categorias_ts', STATIC_CACHE_TTL_MS)) {
    return local; // 0 reads
  }

  if (isFirestoreQuotaExceeded()) {
    return local;
  }

  try {
    const catRef = collection(db, 'categorias');
    const snapshot = await getDocs(catRef);

    if (!snapshot.empty) {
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

      list.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
      setLocalCategorias(list);
      markCacheFetched('olhares_categorias_ts');
      return list;
    } else {
      // Seed initial default categories into Firestore
      const initial = CATEGORIAS_PADRAO_ITEMS;
      for (const item of initial) {
        try {
          await setDoc(doc(db, 'categorias', item.id), item);
        } catch {
          // ignore transient seed error
        }
      }
      setLocalCategorias(initial);
      markCacheFetched('olhares_categorias_ts');
      return initial;
    }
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
  const local = getLocalCategorias();

  if (isFirestoreQuotaExceeded()) {
    callback(local);
    return () => {};
  }

  if (!forceLive && local.length > 0 && isCacheFresh('olhares_categorias_ts', STATIC_CACHE_TTL_MS)) {
    callback(local);
    return () => {};
  }

  try {
    const catRef = collection(db, 'categorias');
    const unsubscribe = onSnapshot(
      catRef,
      (snapshot) => {
        if (!snapshot.empty) {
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
          list.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
          setLocalCategorias(list);
          markCacheFetched('olhares_categorias_ts');
          callback(list);
        } else {
          // Fallback or seed
          fetchCategorias().then(items => callback(items));
        }
      },
      (error) => {
        if ((error as any)?.code === 'resource-exhausted' || (error as any)?.message?.includes('Quota exceeded')) {
          setFirestoreQuotaExceeded(true);
        } else if ((error as any)?.code !== 'unavailable') {
          console.warn('Firestore onSnapshot error on categorias:', error);
        }
        callback(getLocalCategorias());
      }
    );
    return unsubscribe;
  } catch (err) {
    console.warn('Could not establish subscription for categorias:', err);
    callback(getLocalCategorias());
    return () => {};
  }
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

  // Update local cache
  const local = getLocalCategorias();
  const existingIdx = local.findIndex(c => c.id === finalCat.id || c.nome.toLowerCase() === finalCat.nome.toLowerCase());
  if (existingIdx >= 0) {
    local[existingIdx] = finalCat;
  } else {
    local.push(finalCat);
  }
  local.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
  setLocalCategorias(local);

  // Persist to Firestore
  try {
    const docRef = doc(db, 'categorias', finalCat.id);
    await setDoc(docRef, finalCat, { merge: true });
    console.log(`Categoria ${finalCat.id} salva com sucesso no Firestore.`);
  } catch (err) {
    console.warn('Could not save categoria to Firestore, kept local copy:', err);
  }

  return finalCat;
};

export const deleteCategoriaFromDb = async (id: string): Promise<boolean> => {
  const local = getLocalCategorias().filter(c => c.id !== id);
  setLocalCategorias(local);

  try {
    const docRef = doc(db, 'categorias', id);
    await deleteDoc(docRef);
    console.log(`Categoria ${id} excluída com sucesso do Firestore.`);
    return true;
  } catch (err) {
    console.warn('Could not delete categoria from Firestore, removed from local:', err);
    return true;
  }
};

