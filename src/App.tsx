/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Critica, UserProfile, Pagina, SiteInteressante, PremioOlhares, CategoriaItem } from './types';
import { 
  fetchAllCriticas, 
  fetchAllPaginas,
  subscribeToCriticas,
  subscribeToPaginas,
  subscribeToSitesInteressantes,
  subscribeToPremiosOlhares,
  subscribeToCategorias,
  subscribeToAuth,
  getLocalCriticas,
  getLocalPaginas,
  getLocalSitesInteressantes,
  getLocalPremiosOlhares,
  getLocalCategorias
} from './services/firebase';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';

// Code-split secondary and admin pages so the initial mobile bundle only loads the homepage
const CriticasPage = React.lazy(() => import('./pages/CriticasPage').then(m => ({ default: m.CriticasPage })));
const CriticaDetailPage = React.lazy(() => import('./pages/CriticaDetailPage').then(m => ({ default: m.CriticaDetailPage })));
const PaginaDetailPage = React.lazy(() => import('./pages/PaginaDetailPage').then(m => ({ default: m.PaginaDetailPage })));
const PesquisaPage = React.lazy(() => import('./pages/PesquisaPage').then(m => ({ default: m.PesquisaPage })));
const AdminLoginPage = React.lazy(() => import('./pages/AdminLoginPage').then(m => ({ default: m.AdminLoginPage })));
const AdminDashboardPage = React.lazy(() => import('./pages/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const PremioOlharesPage = React.lazy(() => import('./pages/PremioOlharesPage').then(m => ({ default: m.PremioOlharesPage })));

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() => {
    return window.location.pathname || '/';
  });
  const [criticas, setCriticas] = useState<Critica[]>(() => getLocalCriticas());
  const [paginas, setPaginas] = useState<Pagina[]>(() => getLocalPaginas());
  const [sitesInteressantes, setSitesInteressantes] = useState<SiteInteressante[]>(() => getLocalSitesInteressantes());
  const [premiosOlhares, setPremiosOlhares] = useState<PremioOlhares[]>(() => getLocalPremiosOlhares());
  const [categorias, setCategorias] = useState<CategoriaItem[]>(() => getLocalCategorias());
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem('olhares_da_cena_admin_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  // Parse path and query
  const getPathAndQuery = () => {
    const path = window.location.pathname || '/';
    const search = window.location.search || '';
    return { path, search };
  };

  // Sync with browser URL
  useEffect(() => {
    const handlePopState = () => {
      const { path, search } = getPathAndQuery();
      setCurrentPath(search ? `${path}${search}` : path);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (to: string) => {
    if (to.startsWith('http')) {
      window.open(to, '_blank', 'noopener,noreferrer');
      return;
    }
    window.history.pushState({}, '', to);
    setCurrentPath(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Initial Core Data Load and Auth state (ZERO live onSnapshot listeners)
  useEffect(() => {
    let isMounted = true;

    const unsubAuth = subscribeToAuth((user) => {
      if (isMounted) {
        setCurrentUser(user);
      }
    });

    // Load only core data needed for Home & Nav via IndexedDB + settings/meta version check
    const unsubCriticas = subscribeToCriticas((items) => {
      if (isMounted && items) {
        setCriticas(items);
        setLoading(false);
      }
    }, false);

    const unsubPaginas = subscribeToPaginas((paginasData) => {
      if (isMounted && paginasData) {
        setPaginas(paginasData);
      }
    }, false);

    return () => {
      isMounted = false;
      unsubAuth();
      unsubCriticas();
      unsubPaginas();
    };
  }, []);

  // Load secondary collections ON DEMAND only when the active route actually needs them
  const routePath = currentPath.split('?')[0];
  const needsSites = routePath === '/criticas' || routePath.startsWith('/criticas/') || routePath.startsWith('/admin');
  const needsCategorias = routePath === '/criticas' || routePath === '/pesquisa' || routePath.startsWith('/admin');
  const needsPremios = routePath === '/premio-olhares-da-cena' || routePath === '/premio' || routePath === '/premios' || routePath.startsWith('/admin');

  useEffect(() => {
    if (!needsSites) return;
    let isMounted = true;
    const unsub = subscribeToSitesInteressantes((sitesData) => {
      if (isMounted && sitesData) setSitesInteressantes(sitesData);
    }, false, false);
    return () => { isMounted = false; unsub(); };
  }, [needsSites]);

  useEffect(() => {
    if (!needsCategorias) return;
    let isMounted = true;
    const unsub = subscribeToCategorias((categoriasData) => {
      if (isMounted && categoriasData) setCategorias(categoriasData);
    }, false);
    return () => { isMounted = false; unsub(); };
  }, [needsCategorias]);

  useEffect(() => {
    if (!needsPremios) return;
    let isMounted = true;
    const unsub = subscribeToPremiosOlhares((premiosData) => {
      if (isMounted && premiosData) setPremiosOlhares(premiosData);
    }, false);
    return () => { isMounted = false; unsub(); };
  }, [needsPremios]);

  // Prefetch non-critical public routes on idle so navigation feels instant without blocking initial mobile paint
  useEffect(() => {
    const prefetchRoutes = () => {
      import('./pages/CriticasPage');
      import('./pages/PesquisaPage');
      import('./pages/PremioOlharesPage');
    };

    if (typeof window !== 'undefined') {
      if ('requestIdleCallback' in window) {
        (window as any).requestIdleCallback(prefetchRoutes, { timeout: 3500 });
      } else {
        setTimeout(prefetchRoutes, 2500);
      }
    }
  }, []);

  // Determine active view from currentPath
  const cleanPath = currentPath.split('?')[0];
  const searchParams = new URLSearchParams(currentPath.includes('?') ? currentPath.split('?')[1] : '');
  const initialSearchQuery = searchParams.get('q') || '';

  // Check if viewing a single critique /criticas/:slug
  const isSingleCriticaRoute = cleanPath.startsWith('/criticas/') && cleanPath !== '/criticas';
  const selectedSlug = isSingleCriticaRoute ? cleanPath.replace('/criticas/', '') : null;
  const selectedCritica = selectedSlug ? criticas.find(c => c.slug === selectedSlug) : null;

  // Render Page Content
  const renderContent = () => {
    // Admin route
    if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
      if (!currentUser) {
        return (
          <AdminLoginPage
            onLoginSuccess={(user) => {
              setCurrentUser(user);
              navigateTo('/admin');
            }}
            onNavigate={navigateTo}
          />
        );
      }
      return (
        <AdminDashboardPage
          currentUser={currentUser}
          criticas={criticas}
          paginas={paginas}
          sitesInteressantes={sitesInteressantes}
          premiosOlhares={premiosOlhares}
          categorias={categorias}
          onCriticasChange={(updated) => setCriticas(updated)}
          onPaginasChange={(updated) => setPaginas(updated)}
          onSitesChange={(updated) => setSitesInteressantes(updated)}
          onPremiosChange={(updated) => setPremiosOlhares(updated)}
          onCategoriasChange={(updated) => setCategorias(updated)}
          onNavigate={navigateTo}
          onSelectCritica={(slug) => navigateTo(`/criticas/${slug}`)}
        />
      );
    }

    if (cleanPath === '/login') {
      return (
        <AdminLoginPage
          onLoginSuccess={(user) => {
            setCurrentUser(user);
            navigateTo('/admin');
          }}
          onNavigate={navigateTo}
        />
      );
    }

    // Single Critique Page
    if (isSingleCriticaRoute) {
      if (selectedCritica) {
        return (
          <CriticaDetailPage
            critica={selectedCritica}
            allCriticas={criticas}
            sitesInteressantes={sitesInteressantes}
            onNavigate={navigateTo}
            onSelectCritica={(slug) => navigateTo(`/criticas/${slug}`)}
          />
        );
      }
      // Not found fallback
      return (
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center space-y-4 bg-black text-white">
          <h2 className="font-serif text-3xl font-bold uppercase text-white mb-2">404</h2>
          <h3 className="font-serif text-2xl font-bold uppercase text-zinc-300">Crítica não encontrada</h3>
          <p className="text-zinc-400 text-sm max-w-md mt-4">
            Esta crítica não existe, foi removida ou não está disponível.
          </p>
          <button
            onClick={() => navigateTo('/criticas')}
            className="mt-8 px-6 py-3 bg-white text-black font-bold uppercase text-xs tracking-widest hover:bg-zinc-200 transition-colors"
          >
            VOLTAR PARA CRÍTICAS
          </button>
        </div>
      );
    }

    // All Critiques Archive
    if (cleanPath === '/criticas') {
      return (
        <CriticasPage
          criticas={criticas}
          sitesInteressantes={sitesInteressantes}
          categorias={categorias}
          onSelectCritica={(slug) => navigateTo(`/criticas/${slug}`)}
        />
      );
    }

    // Pesquisa Page
    if (cleanPath === '/pesquisa') {
      return (
        <PesquisaPage
          criticas={criticas}
          initialQuery={initialSearchQuery}
          categorias={categorias}
          onSelectCritica={(slug) => navigateTo(`/criticas/${slug}`)}
        />
      );
    }

    // Prêmio Olhares da Cena (15 Prêmios)
    if (cleanPath === '/premio-olhares-da-cena' || cleanPath === '/premio' || cleanPath === '/premios') {
      return (
        <PremioOlharesPage
          premios={premiosOlhares}
          onNavigate={navigateTo}
          isAdmin={Boolean(currentUser)}
        />
      );
    }

    if (cleanPath === '/') {
      return (
        <HomePage
          criticas={criticas}
          onNavigate={navigateTo}
          onSelectCritica={(slug) => navigateTo(`/criticas/${slug}`)}
        />
      );
    }

    // Dynamic Pages Fallback
    const pageSlug = cleanPath.replace(/^\//, '');
    const selectedPagina = paginas.find(p => p.slug === pageSlug);

    if (selectedPagina && selectedPagina.publicada) {
      return <PaginaDetailPage pagina={selectedPagina} />;
    }

    // 404 Route for anything else
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center space-y-4 bg-black text-white">
        <h2 className="font-serif text-3xl font-bold uppercase text-white mb-2">404</h2>
        <h3 className="font-serif text-2xl font-bold uppercase text-zinc-300">Página não encontrada</h3>
        <p className="text-zinc-400 text-sm max-w-md mt-4">
          Esta página não existe, foi removida ou não está disponível.
        </p>
        <button
          onClick={() => navigateTo('/')}
          className="mt-8 px-6 py-3 bg-white text-black font-bold uppercase text-xs tracking-widest hover:bg-zinc-200 transition-colors"
        >
          VOLTAR PARA O INÍCIO
        </button>
      </div>
    );
  };

  const isAdminView = cleanPath.startsWith('/admin') && currentUser;

  return (
    <div className="min-h-screen bg-black text-white font-sans selection:bg-white selection:text-black flex flex-col">
      {/* Show header on public pages */}
      {!isAdminView && (
        <Header
          currentPath={currentPath}
          onNavigate={navigateTo}
          currentUser={currentUser}
          paginas={paginas}
        />
      )}

      {/* Main View Container */}
      <div className="flex-1">
        <React.Suspense fallback={<div className="min-h-[60vh] bg-black" />}>
          {renderContent()}
        </React.Suspense>
      </div>

      {/* Show footer on public pages */}
      {!isAdminView && (
        <Footer 
          onNavigate={navigateTo} 
          paginas={paginas}
        />
      )}
    </div>
  );
}
