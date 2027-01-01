import React, { useState, useMemo, useEffect } from 'react';
import { 
  Critica, 
  UserProfile, 
  CategoriaTipo, 
  CategoriaItem,
  FichaTecnica as FichaTecnicaType,
  Pagina,
  SiteStats,
  SiteInteressante,
  PremioOlhares
} from '../types';
import { 
  saveCriticaToDb, 
  deleteCriticaFromDb, 
  savePaginaToDb,
  deletePaginaFromDb,
  saveSiteInteressanteToDb,
  deleteSiteInteressanteFromDb,
  savePremioOlharesToDb,
  saveAllPremiosOlharesToDb,
  deletePremioOlharesFromDb,
  getLocalPremiosOlhares,
  saveCategoriaToDb,
  deleteCategoriaFromDb,
  CATEGORIAS_PADRAO_ITEMS,
  seedDatabaseIfEmpty, 
  getHomeSettings,
  saveHomeSettings,
  subscribeToSiteStats,
  getSiteStats,
  getLocalSiteStats,
  updateSiteTotalViews,
  logoutAdminUser,
  isFirestoreQuotaExceeded
} from '../services/firebase';
import { Logo } from '../components/Logo';
import { RichTextEditor } from '../components/RichTextEditor';
import { ImageUploadManager } from '../components/ImageUploadManager';
import { ModalConfirm } from '../components/ModalConfirm';
import { formatDateBr } from '../components/CriticaCard';
import { compressImageToDataUrl } from '../services/imageCompress';
import { 
  LayoutDashboard, 
  FileText, 
  PlusCircle, 
  Tags, 
  Image as ImageIcon, 
  Settings, 
  LogOut, 
  ExternalLink, 
  Edit3, 
  Trash2, 
  Eye, 
  CheckCircle, 
  XCircle, 
  Search, 
  Database, 
  Calendar, 
  Layers, 
  Save, 
  Sparkles, 
  Check, 
  AlertCircle,
  Menu,
  X,
  Loader2,
  CheckCheck,
  FileCode2,
  Compass,
  ArrowUpRight,
  Globe,
  Trophy,
  Upload,
  Link as LinkIcon
} from 'lucide-react';

interface AdminDashboardPageProps {
  currentUser: UserProfile;
  criticas: Critica[];
  paginas?: Pagina[];
  sitesInteressantes?: SiteInteressante[];
  premiosOlhares?: PremioOlhares[];
  categorias?: CategoriaItem[];
  onCriticasChange: (criticas: Critica[]) => void;
  onPaginasChange?: (paginas: Pagina[]) => void;
  onSitesChange?: (sites: SiteInteressante[]) => void;
  onPremiosChange?: (premios: PremioOlhares[]) => void;
  onCategoriasChange?: (categorias: CategoriaItem[]) => void;
  onNavigate: (path: string) => void;
  onSelectCritica: (slug: string) => void;
}

type AdminView = 'dashboard' | 'criticas' | 'nova-critica' | 'editar-critica' | 'paginas' | 'nova-pagina' | 'editar-pagina' | 'categorias' | 'sites-interessantes' | 'premios-olhares' | 'midia' | 'configuracoes' | 'home-settings';

const CATEGORIAS_PADRAO: CategoriaTipo[] = [
  'Teatro',
  'Dança',
  'Performance',
  'Circo',
  'Ópera',
  'Festival',
  'Outros'
];

const generateSlug = (text: string): string => {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
};

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  currentUser,
  criticas,
  paginas = [],
  sitesInteressantes = [],
  premiosOlhares = [],
  categorias = [],
  onCriticasChange,
  onPaginasChange,
  onSitesChange,
  onPremiosChange,
  onCategoriasChange,
  onNavigate,
  onSelectCritica,
}) => {
  const [activeView, setActiveView] = useState<AdminView>('dashboard');
  const [editingCriticaId, setEditingCriticaId] = useState<string | null>(null);
  const [editingPaginaId, setEditingPaginaId] = useState<string | null>(null);
  const [searchTable, setSearchTable] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  // Delete Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [criticaToDelete, setCriticaToDelete] = useState<Critica | null>(null);
  
  const [deletePaginaModalOpen, setDeletePaginaModalOpen] = useState(false);
  const [paginaToDelete, setPaginaToDelete] = useState<Pagina | null>(null);

  // Pagina Form State
  const [paginaFormData, setPaginaFormData] = useState<{
    titulo: string;
    slug: string;
    resumo: string;
    conteudo: string;
    imagemPrincipal: string;
    publicada: boolean;
    mostrarNoHeader: boolean;
    ordemHeader: number;
    mostrarNoFooter: boolean;
    ordemFooter: number;
  }>({
    titulo: '',
    slug: '',
    resumo: '',
    conteudo: '',
    imagemPrincipal: '',
    publicada: true,
    mostrarNoHeader: false,
    ordemHeader: 0,
    mostrarNoFooter: false,
    ordemFooter: 0,
  });

  // Form State
  const [formData, setFormData] = useState<{
    titulo: string;
    slug: string;
    resumo: string;
    conteudo: string;
    autor: string;
    categoria: CategoriaTipo;
    tags: string;
    dataPublicacao: string;
    imagemPrincipal: string;
    legendaImagemPrincipal: string;
    imagensAdicionais: string[];
    publicada: boolean;
    destaque: boolean;
    nomeEspetaculo: string;
    companhia: string;
    cidade: string;
    estado: string;
    fichaTecnica: FichaTecnicaType;
  }>({
    titulo: '',
    slug: '',
    resumo: '',
    conteudo: '',
    autor: currentUser.displayName || 'Marcelo Manique',
    categoria: 'Teatro',
    tags: 'teatro, critica, 2026',
    dataPublicacao: new Date().toISOString().split('T')[0],
    imagemPrincipal: '',
    legendaImagemPrincipal: '',
    imagensAdicionais: [],
    publicada: true,
    destaque: false,
    nomeEspetaculo: '',
    companhia: '',
    cidade: 'Porto Alegre',
    estado: 'RS',
    fichaTecnica: {
      elenco: '',
      direcao: '',
      texto: '',
      dramaturgia: '',
      cenografia: '',
      iluminacao: '',
      figurino: '',
      trilhaSonora: '',
      producao: '',
      duracao: '',
      classificacao: '14 anos',
      temporada: '',
    }
  });

  const [homeSettingsFormData, setHomeSettingsFormData] = useState({
    heroImageUrl: 'https://blogger.googleusercontent.com/img/a/AVvXsEhElA3KqcSpB1S-r4XP-FkCjJEjxjOLu0stZo9jyNzaKsom_FKQtibjmxUTU-WyYpJvyCAqWk-gCSF9-TC0X8AihtdD8nz6UTpM_PLcqEY1wUGxVm4RPqqASBiIgM-RuB5dtoYwf4BlLAoMa0zEFDUiL2wLcODiESPk7Y6RltvXOR7579sZqUb_t4gtcn2O=s910',
    manifestoText: 'Olhares da Cena é um espaço de crítica, reflexão e memória dedicado às artes da cena, onde o acontecimento teatral encontra o pensamento, o olhar e a palavra.',
    manifestoCaption: 'Olhares da Cena • Arquivo Crítico Teatral'
  });

  const [siteStats, setSiteStats] = useState<SiteStats>(() => getLocalSiteStats());
  const [customViewCountInput, setCustomViewCountInput] = useState<string>(() => String(getLocalSiteStats().totalViews));

  useEffect(() => {
    let isMounted = true;
    getSiteStats().then((s) => {
      if (isMounted && s) {
        setSiteStats(s);
        setCustomViewCountInput(String(s.totalViews));
      }
    }).catch(() => {});

    const unsubStats = subscribeToSiteStats((s) => {
      if (isMounted && s) {
        setSiteStats(s);
        setCustomViewCountInput(String(s.totalViews));
      }
    });
    return () => {
      isMounted = false;
      unsubStats();
    };
  }, []);

  useEffect(() => {
    const fetchSettings = async () => {
      const settings = await getHomeSettings();
      if (settings) {
        const oldPhrase = 'A crítica de teatro não é um tribunal de julgamentos sumários, mas o prolongamento da experiência sensível do palco através da escrita e do debate rigoroso.';
        const isOld = !settings.manifestoText || settings.manifestoText.trim() === oldPhrase.trim();
        setHomeSettingsFormData({
          heroImageUrl: (settings.heroImageUrl && !settings.heroImageUrl.includes('unsplash.com') && !settings.heroImageUrl.includes('postimg.cc'))
            ? settings.heroImageUrl
            : 'https://blogger.googleusercontent.com/img/a/AVvXsEhElA3KqcSpB1S-r4XP-FkCjJEjxjOLu0stZo9jyNzaKsom_FKQtibjmxUTU-WyYpJvyCAqWk-gCSF9-TC0X8AihtdD8nz6UTpM_PLcqEY1wUGxVm4RPqqASBiIgM-RuB5dtoYwf4BlLAoMa0zEFDUiL2wLcODiESPk7Y6RltvXOR7579sZqUb_t4gtcn2O=s910',
          manifestoText: isOld
            ? 'Olhares da Cena é um espaço de crítica, reflexão e memória dedicado às artes da cena, onde o acontecimento teatral encontra o pensamento, o olhar e a palavra.'
            : settings.manifestoText,
          manifestoCaption: settings.manifestoCaption || 'Olhares da Cena • Arquivo Crítico Teatral'
        });
      }
    };
    fetchSettings();
  }, []);

  const handleSaveHomeSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccessMessage(null);
    try {
      await saveHomeSettings(homeSettingsFormData);
      setSaveSuccessMessage('Página inicial atualizada com sucesso!');
      setTimeout(() => setSaveSuccessMessage(null), 3000);
      showNotification('Página inicial atualizada', 'success');
    } catch (err) {
      console.error(err);
      showNotification('Erro ao atualizar a página', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  // Category management states & memos
  const [categoriaFormOpen, setCategoriaFormOpen] = useState(false);
  const [editingCategoriaId, setEditingCategoriaId] = useState<string | null>(null);
  const [categoriaFormData, setCategoriaFormData] = useState({
    nome: '',
    descricao: '',
    ordem: 1,
  });
  const [savingCategoria, setSavingCategoria] = useState(false);
  const [categoriaDeleteModal, setCategoriaDeleteModal] = useState<{ id: string; nome: string; count: number } | null>(null);

  const categoriasList: CategoriaItem[] = useMemo(() => {
    if (categorias && categorias.length > 0) {
      return [...categorias].sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
    }
    return CATEGORIAS_PADRAO_ITEMS;
  }, [categorias]);

  const activeCategoryNames = useMemo(() => {
    const list = categoriasList.map(c => c.nome);
    if (formData?.categoria && !list.includes(formData.categoria)) {
      return [...list, formData.categoria];
    }
    return list;
  }, [categoriasList, formData?.categoria]);

  const handleOpenNewCategoria = () => {
    setEditingCategoriaId(null);
    setCategoriaFormData({
      nome: '',
      descricao: '',
      ordem: (categoriasList.length || 0) + 1,
    });
    setCategoriaFormOpen(true);
  };

  const handleEditCategoria = (cat: CategoriaItem) => {
    setEditingCategoriaId(cat.id);
    setCategoriaFormData({
      nome: cat.nome,
      descricao: cat.descricao || '',
      ordem: cat.ordem ?? 1,
    });
    setCategoriaFormOpen(true);
  };

  const handleSaveCategoria = async (e: React.FormEvent) => {
    e.preventDefault();
    const nome = categoriaFormData.nome.trim();
    if (!nome) return;

    setSavingCategoria(true);
    try {
      const saved = await saveCategoriaToDb({
        id: editingCategoriaId || undefined,
        nome,
        descricao: categoriaFormData.descricao.trim(),
        ordem: Number(categoriaFormData.ordem) || 1,
      });

      const updated = [...categoriasList];
      const idx = updated.findIndex(c => c.id === saved.id);
      if (idx >= 0) {
        updated[idx] = saved;
      } else {
        updated.push(saved);
      }
      updated.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));

      if (onCategoriasChange) {
        onCategoriasChange(updated);
      }

      showNotification(
        editingCategoriaId ? 'Categoria atualizada com sucesso!' : 'Nova categoria criada com sucesso!',
        'success'
      );
      setCategoriaFormOpen(false);
      setEditingCategoriaId(null);
    } catch (err) {
      console.error('Erro ao salvar categoria:', err);
      showNotification('Erro ao salvar categoria', 'error');
    } finally {
      setSavingCategoria(false);
    }
  };

  const handleConfirmDeleteCategoria = async () => {
    if (!categoriaDeleteModal) return;
    const catId = categoriaDeleteModal.id;
    try {
      await deleteCategoriaFromDb(catId);
      const updated = categoriasList.filter(c => c.id !== catId);
      if (onCategoriasChange) {
        onCategoriasChange(updated);
      }
      showNotification(`Categoria "${categoriaDeleteModal.nome}" excluída com sucesso`, 'success');
      setCategoriaDeleteModal(null);
    } catch (err) {
      console.error('Erro ao excluir categoria:', err);
      showNotification('Erro ao excluir categoria', 'error');
    }
  };

  // Dashboard Metrics
  const stats = useMemo(() => {
    const total = criticas.length;
    const published = criticas.filter(c => c.publicada).length;
    const drafts = total - published;
    const sorted = [...criticas].sort((a, b) => new Date(b.dataPublicacao).getTime() - new Date(a.dataPublicacao).getTime());
    const lastPublished = sorted.find(c => c.publicada);
    const uniqueCategories = new Set(criticas.map(c => c.categoria)).size;

    return {
      total,
      published,
      drafts,
      lastPublishedDate: lastPublished ? formatDateBr(lastPublished.dataPublicacao) : 'Nenhuma',
      lastPublishedTitle: lastPublished?.titulo || '—',
      totalCategories: uniqueCategories || categoriasList.length,
    };
  }, [criticas, categoriasList]);

  // Filtered list for table
  const tableCriticas = useMemo(() => {
    return criticas
      .filter(c => {
        if (statusFilter === 'published') return c.publicada;
        if (statusFilter === 'draft') return !c.publicada;
        return true;
      })
      .filter(c => {
        if (!searchTable.trim()) return true;
        const term = searchTable.toLowerCase();
        return (
          c.titulo.toLowerCase().includes(term) ||
          c.categoria.toLowerCase().includes(term) ||
          c.nomeEspetaculo?.toLowerCase().includes(term) ||
          c.cidade?.toLowerCase().includes(term)
        );
      })
      .sort((a, b) => new Date(b.dataPublicacao).getTime() - new Date(a.dataPublicacao).getTime());
  }, [criticas, searchTable, statusFilter]);

  // Handle Form Open for New
  const handleOpenNewCritica = () => {
    setEditingCriticaId(null);
    setSaveSuccessMessage(null);
    setIsSaving(false);
    setFormData({
      titulo: '',
      slug: '',
      resumo: '',
      conteudo: '',
      autor: currentUser.displayName || 'Marcelo Manique',
      categoria: 'Teatro',
      tags: 'teatro, critica, 2026',
      dataPublicacao: new Date().toISOString().split('T')[0],
      imagemPrincipal: '',
      legendaImagemPrincipal: '',
      imagensAdicionais: [],
      publicada: true,
      destaque: false,
      nomeEspetaculo: '',
      companhia: '',
      cidade: 'Porto Alegre',
      estado: 'RS',
      fichaTecnica: {
        elenco: '',
        direcao: '',
        texto: '',
        dramaturgia: '',
        cenografia: '',
        iluminacao: '',
        figurino: '',
        trilhaSonora: '',
        producao: '',
        duracao: '',
        classificacao: '14 anos',
        temporada: '',
      }
    });
    setActiveView('nova-critica');
  };

  // Handle Form Open for Edit
  const handleOpenEditCritica = (critica: Critica) => {
    setEditingCriticaId(critica.id);
    setSaveSuccessMessage(null);
    setIsSaving(false);
    setFormData({
      titulo: critica.titulo || '',
      slug: critica.slug || '',
      resumo: critica.resumo || '',
      conteudo: critica.conteudo || '',
      autor: critica.autor || currentUser?.displayName || 'Editor(a)',
      categoria: critica.categoria || 'Teatro',
      tags: (critica.tags || []).join(', '),
      dataPublicacao: critica.dataPublicacao || new Date().toISOString().split('T')[0],
      imagemPrincipal: critica.imagemPrincipal || '',
      legendaImagemPrincipal: critica.legendaImagemPrincipal || '',
      imagensAdicionais: critica.imagens || [],
      publicada: critica.publicada || false,
      destaque: Boolean(critica.destaque),
      nomeEspetaculo: critica.nomeEspetaculo || '',
      companhia: critica.companhia || '',
      cidade: critica.cidade || '',
      estado: critica.estado || '',
      fichaTecnica: {
        elenco: critica.fichaTecnica?.elenco || '',
        direcao: critica.fichaTecnica?.direcao || '',
        texto: critica.fichaTecnica?.texto || '',
        dramaturgia: critica.fichaTecnica?.dramaturgia || '',
        cenografia: critica.fichaTecnica?.cenografia || '',
        iluminacao: critica.fichaTecnica?.iluminacao || '',
        figurino: critica.fichaTecnica?.figurino || '',
        trilhaSonora: critica.fichaTecnica?.trilhaSonora || '',
        producao: critica.fichaTecnica?.producao || '',
        duracao: critica.fichaTecnica?.duracao || '',
        classificacao: critica.fichaTecnica?.classificacao || '',
        temporada: critica.fichaTecnica?.temporada || '',
      }
    });
    setActiveView('editar-critica');
  };

  // Pagina Handlers
  const filteredPaginas = useMemo(() => {
    return paginas.filter(p => {
      if (!searchTable.trim()) return true;
      const term = searchTable.toLowerCase();
      return p.titulo.toLowerCase().includes(term) || p.slug.toLowerCase().includes(term);
    }).sort((a, b) => new Date(b.dataCriacao).getTime() - new Date(a.dataCriacao).getTime());
  }, [paginas, searchTable]);

  const handleOpenNewPagina = () => {
    setEditingPaginaId(null);
    setSaveSuccessMessage(null);
    setIsSaving(false);
    setPaginaFormData({
      titulo: '',
      slug: '',
      resumo: '',
      conteudo: '',
      imagemPrincipal: '',
      publicada: true,
      mostrarNoHeader: false,
      ordemHeader: 0,
      mostrarNoFooter: false,
      ordemFooter: 0,
    });
    setActiveView('nova-pagina');
  };

  const handleOpenEditPagina = (pagina: Pagina) => {
    setEditingPaginaId(pagina.id);
    setSaveSuccessMessage(null);
    setIsSaving(false);
    setPaginaFormData({
      titulo: pagina.titulo || '',
      slug: pagina.slug || '',
      resumo: pagina.resumo || '',
      conteudo: pagina.conteudo || '',
      imagemPrincipal: pagina.imagemPrincipal || '',
      publicada: pagina.publicada || false,
      mostrarNoHeader: pagina.mostrarNoHeader || false,
      ordemHeader: pagina.ordemHeader || 0,
      mostrarNoFooter: pagina.mostrarNoFooter || false,
      ordemFooter: pagina.ordemFooter || 0,
    });
    setActiveView('editar-pagina');
  };

  const handleSavePagina = async (asDraft = false) => {
    if (!paginaFormData.titulo.trim()) {
      showNotification('O título da página é obrigatório.', 'error');
      return;
    }

    const finalSlug = paginaFormData.slug.trim() || generateSlug(paginaFormData.titulo);

    setIsSaving(true);
    setSaveSuccessMessage(null);

    try {
      const isNew = !editingPaginaId;
      const id = editingPaginaId || crypto.randomUUID();

      const newPagina: Pagina = {
        id,
        titulo: paginaFormData.titulo.trim(),
        slug: finalSlug,
        resumo: paginaFormData.resumo.trim(),
        conteudo: paginaFormData.conteudo,
        imagemPrincipal: paginaFormData.imagemPrincipal.trim() || undefined,
        publicada: asDraft ? false : paginaFormData.publicada,
        dataCriacao: isNew ? new Date().toISOString() : paginas.find(p => p.id === id)?.dataCriacao || new Date().toISOString(),
        dataAtualizacao: new Date().toISOString(),
        mostrarNoHeader: paginaFormData.mostrarNoHeader,
        ordemHeader: paginaFormData.ordemHeader,
        mostrarNoFooter: paginaFormData.mostrarNoFooter,
        ordemFooter: paginaFormData.ordemFooter,
      };

      const savedPagina = await savePaginaToDb(newPagina);

      let updatedPaginas;
      if (isNew) {
        updatedPaginas = [savedPagina, ...paginas];
      } else {
        updatedPaginas = paginas.map(p => p.id === savedPagina.id ? savedPagina : p);
      }
      onPaginasChange?.(updatedPaginas);

      if (isNew) {
        setEditingPaginaId(savedPagina.id);
      }

      setSaveSuccessMessage(`Página "${savedPagina.titulo}" ${asDraft ? 'salva como rascunho' : 'publicada'} com sucesso!`);
      showNotification('Página salva com sucesso!', 'success');
      setTimeout(() => setSaveSuccessMessage(null), 3000);
      
    } catch (err) {
      console.error(err);
      showNotification('Erro ao salvar a página. Tente novamente.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeletePagina = async () => {
    if (!paginaToDelete) return;
    
    try {
      await deletePaginaFromDb(paginaToDelete.id);
      const updatedList = paginas.filter(p => p.id !== paginaToDelete.id);
      onPaginasChange?.(updatedList);
      showNotification('Página excluída com sucesso.', 'success');
    } catch (err) {
      console.error(err);
      showNotification('Erro ao excluir página.', 'error');
    } finally {
      setDeletePaginaModalOpen(false);
      setPaginaToDelete(null);
      if (activeView === 'editar-pagina') {
        setActiveView('paginas');
      }
    }
  };

  // Save Critique Form
  const handleSaveCritica = async (asDraft = false) => {
    if (!formData.titulo.trim()) {
      showNotification('O título da crítica é obrigatório.', 'error');
      return;
    }

    const finalSlug = formData.slug.trim() || generateSlug(formData.titulo);
    const parsedTags = formData.tags
      .split(',')
      .map(t => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    const newCritica: Critica = {
      id: editingCriticaId || `critica-${finalSlug}-${Date.now().toString().slice(-4)}`,
      titulo: formData.titulo.trim(),
      slug: finalSlug,
      resumo: formData.resumo.trim(),
      conteudo: formData.conteudo.trim(),
      autor: formData.autor.trim() || 'Equipe Olhares da Cena',
      categoria: formData.categoria,
      tags: parsedTags,
      dataPublicacao: formData.dataPublicacao,
      imagemPrincipal: formData.imagemPrincipal.trim(),
      legendaImagemPrincipal: formData.legendaImagemPrincipal.trim(),
      imagens: formData.imagensAdicionais.filter(Boolean),
      publicada: asDraft ? false : formData.publicada,
      destaque: formData.destaque,
      nomeEspetaculo: formData.nomeEspetaculo.trim() || formData.titulo.trim(),
      companhia: formData.companhia.trim(),
      cidade: formData.cidade.trim(),
      estado: formData.estado.trim(),
      fichaTecnica: formData.fichaTecnica,
    };

    try {
      setIsSaving(true);
      setSaveSuccessMessage(null);

      await saveCriticaToDb(newCritica);
      
      // Update in-memory state
      const updatedList = [...criticas];
      const existingIdx = updatedList.findIndex(c => c.id === newCritica.id);
      if (existingIdx >= 0) {
        updatedList[existingIdx] = newCritica;
      } else {
        updatedList.unshift(newCritica);
      }
      onCriticasChange(updatedList);

      const quotaWarning = isFirestoreQuotaExceeded();
      const msg = quotaWarning
        ? (editingCriticaId 
            ? 'Crítica atualizada no banco! (Nota: Cota de leitura diária atingida; novos visitantes carregarão a crítica após o reset diário ou upgrade).' 
            : 'Crítica criada e salva no banco! (Nota: Cota de leitura diária atingida; novos visitantes carregarão a crítica após o reset diário ou upgrade).')
        : (editingCriticaId 
            ? 'Crítica atualizada com sucesso!' 
            : (asDraft ? 'Rascunho salvo com sucesso!' : 'Crítica criada com sucesso!'));
      
      setSaveSuccessMessage(msg);
      showNotification(msg, 'success');

      // Allow user to see the success state on the button and form before returning to table
      setTimeout(() => {
        setIsSaving(false);
        setSaveSuccessMessage(null);
        setActiveView('criticas');
      }, 1400);

    } catch (err: any) {
      console.error('Error saving critique:', err);
      setIsSaving(false);
      showNotification('Erro ao salvar crítica. Verifique sua conexão e tente novamente.', 'error');
    }
  };

  // Toggle publish status
  const handleTogglePublish = async (critica: Critica) => {
    const updated: Critica = {
      ...critica,
      publicada: !critica.publicada,
    };
    try {
      await saveCriticaToDb(updated);
      const updatedList = criticas.map(c => c.id === updated.id ? updated : c);
      onCriticasChange(updatedList);
      showNotification(`Crítica ${updated.publicada ? 'publicada' : 'despublicada'} com sucesso.`);
    } catch {
      showNotification('Erro ao alterar status de publicação.', 'error');
    }
  };

  // Delete flow with confirmation modal
  const handleRequestDelete = (critica: Critica) => {
    setCriticaToDelete(critica);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!criticaToDelete) return;
    try {
      await deleteCriticaFromDb(criticaToDelete.id);
      const updatedList = criticas.filter(c => c.id !== criticaToDelete.id);
      onCriticasChange(updatedList);
      showNotification(`Crítica "${criticaToDelete.titulo}" excluída com sucesso.`);
    } catch {
      showNotification('Erro ao excluir crítica.', 'error');
    } finally {
      setDeleteModalOpen(false);
      setCriticaToDelete(null);
    }
  };

  const handleLogout = async () => {
    await logoutAdminUser();
    onNavigate('/');
  };

  const handleSeedData = async () => {
    await seedDatabaseIfEmpty();
    showNotification('Base de dados sincronizada com críticas iniciais!');
  };

  const handleUpdateViewsCount = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = parseInt(customViewCountInput, 10);
    if (isNaN(count) || count < 0) {
      showNotification('Digite um número válido para as visualizações.', 'error');
      return;
    }
    const success = await updateSiteTotalViews(count);
    if (success) {
      showNotification('Contador de visualizações atualizado com sucesso!');
    } else {
      showNotification('Erro ao atualizar contador no banco de dados.', 'error');
    }
  };

  // Sites Interessantes State & Handlers
  const [sites, setSites] = useState<SiteInteressante[]>(() => sitesInteressantes || []);

  useEffect(() => {
    if (sitesInteressantes) {
      setSites(sitesInteressantes);
    }
  }, [sitesInteressantes]);

  const [siteFormOpen, setSiteFormOpen] = useState(false);
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [siteFormData, setSiteFormData] = useState<{
    titulo: string;
    url: string;
    descricao: string;
    ordem: number;
    ativo: boolean;
  }>({
    titulo: '',
    url: '',
    descricao: '',
    ordem: 0,
    ativo: true,
  });

  const [deleteSiteModalOpen, setDeleteSiteModalOpen] = useState(false);
  const [siteToDelete, setSiteToDelete] = useState<SiteInteressante | null>(null);

  const handleOpenNewSite = () => {
    setEditingSiteId(null);
    setSiteFormData({
      titulo: '',
      url: '',
      descricao: '',
      ordem: sites.length,
      ativo: true,
    });
    setSiteFormOpen(true);
  };

  const handleEditSite = (site: SiteInteressante) => {
    setEditingSiteId(site.id);
    setSiteFormData({
      titulo: site.titulo,
      url: site.url,
      descricao: site.descricao || '',
      ordem: site.ordem ?? 0,
      ativo: site.ativo !== false,
    });
    setSiteFormOpen(true);
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteFormData.titulo.trim()) {
      showNotification('Preencha o nome/título do site.', 'error');
      return;
    }
    let formattedUrl = siteFormData.url.trim();
    if (!formattedUrl) {
      showNotification('Preencha a URL do site.', 'error');
      return;
    }
    if (!formattedUrl.startsWith('http://') && !formattedUrl.startsWith('https://')) {
      formattedUrl = 'https://' + formattedUrl;
    }

    try {
      const siteToSave: SiteInteressante = {
        id: editingSiteId || `site-${Date.now()}`,
        titulo: siteFormData.titulo.trim(),
        url: formattedUrl,
        descricao: siteFormData.descricao.trim() || undefined,
        ordem: Number(siteFormData.ordem) || 0,
        ativo: siteFormData.ativo,
        criadoEm: editingSiteId ? (sites.find(s => s.id === editingSiteId)?.criadoEm || new Date().toISOString()) : new Date().toISOString(),
        atualizadoEm: new Date().toISOString(),
      };

      await saveSiteInteressanteToDb(siteToSave);
      
      const updatedList = editingSiteId 
        ? sites.map(s => s.id === editingSiteId ? siteToSave : s)
        : [...sites, siteToSave];
      
      setSites(updatedList);
      onSitesChange?.(updatedList);
      setSiteFormOpen(false);
      setEditingSiteId(null);
      showNotification(editingSiteId ? 'Site atualizado com sucesso!' : 'Site interessante adicionado com sucesso!');
    } catch {
      showNotification('Erro ao salvar site interessante.', 'error');
    }
  };

  const handleToggleSiteAtivo = async (site: SiteInteressante) => {
    try {
      const updated: SiteInteressante = {
        ...site,
        ativo: !site.ativo,
        atualizadoEm: new Date().toISOString(),
      };
      await saveSiteInteressanteToDb(updated);
      const updatedList = sites.map(s => s.id === site.id ? updated : s);
      setSites(updatedList);
      onSitesChange?.(updatedList);
      showNotification(`Site ${updated.ativo ? 'ativado' : 'desativado'} com sucesso.`);
    } catch {
      showNotification('Erro ao alterar status do site.', 'error');
    }
  };

  const handleRequestDeleteSite = (site: SiteInteressante) => {
    setSiteToDelete(site);
    setDeleteSiteModalOpen(true);
  };

  const handleConfirmDeleteSite = async () => {
    if (!siteToDelete) return;
    try {
      await deleteSiteInteressanteFromDb(siteToDelete.id);
      const updatedList = sites.filter(s => s.id !== siteToDelete.id);
      setSites(updatedList);
      onSitesChange?.(updatedList);
      showNotification(`Site "${siteToDelete.titulo}" excluído com sucesso.`);
    } catch {
      showNotification('Erro ao excluir site.', 'error');
    } finally {
      setDeleteSiteModalOpen(false);
      setSiteToDelete(null);
    }
  };

  // ==========================================
  // PRÊMIO OLHARES DA CENA STATE & HANDLERS (15 ESPAÇOS)
  // ==========================================
  const [premios, setPremios] = useState<PremioOlhares[]>(() => {
    if (premiosOlhares && premiosOlhares.length > 0) return premiosOlhares;
    return getLocalPremiosOlhares();
  });

  useEffect(() => {
    if (premiosOlhares && premiosOlhares.length > 0) {
      setPremios(premiosOlhares);
    }
  }, [premiosOlhares]);

  const [savingPremioIndex, setSavingPremioIndex] = useState<number | null>(null);
  const [savingAllPremios, setSavingAllPremios] = useState(false);
  const [premioImageMode, setPremioImageMode] = useState<Record<number, 'url' | 'upload'>>({});
  const [deletePremioModalOpen, setDeletePremioModalOpen] = useState(false);
  const [premioToDelete, setPremioToDelete] = useState<PremioOlhares | null>(null);

  const handleAddPremio = async () => {
    const nextOrdem = premios.length > 0 ? Math.max(...premios.map(p => p.ordem || 0)) + 1 : 1;
    const newPremio: PremioOlhares = {
      id: `premio-${Date.now()}`,
      ordem: nextOrdem,
      titulo: 'Novo Prêmio',
      subtitulo: '',
      link: '',
      links: [{ url: '', titulo: '' }],
      imagem: '',
      descricao: '',
      ativo: true,
      atualizadoEm: new Date().toISOString(),
    };

    const nextPremios = [...premios, newPremio];
    setPremios(nextPremios);
    onPremiosChange?.(nextPremios);

    try {
      await savePremioOlharesToDb(newPremio);
      showNotification('Novo prêmio adicionado com sucesso!');
    } catch {
      showNotification('Novo prêmio adicionado localmente.');
    }

    setTimeout(() => {
      const el = document.getElementById(`admin-premio-slot-${nextPremios.length}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
  };

  const handleAddLinkToPremio = (premioIdx: number) => {
    setPremios((prev) => {
      const updated = [...prev];
      const item = updated[premioIdx];
      if (!item) return prev;

      const currentLinks = Array.isArray(item.links) && item.links.length > 0
        ? [...item.links]
        : (item.link ? [{ url: item.link, titulo: '' }] : []);

      currentLinks.push({ url: '', titulo: '' });
      updated[premioIdx] = {
        ...item,
        links: currentLinks,
        link: currentLinks[0]?.url || item.link || '',
      };
      return updated;
    });
  };

  const handleUpdatePremioLink = (premioIdx: number, linkIdx: number, field: 'url' | 'titulo', value: string) => {
    setPremios((prev) => {
      const updated = [...prev];
      const item = updated[premioIdx];
      if (!item) return prev;

      const currentLinks = Array.isArray(item.links) && item.links.length > 0
        ? [...item.links]
        : (item.link ? [{ url: item.link, titulo: '' }] : [{ url: '', titulo: '' }]);

      if (!currentLinks[linkIdx]) {
        currentLinks[linkIdx] = { url: '', titulo: '' };
      }
      currentLinks[linkIdx] = { ...currentLinks[linkIdx], [field]: value };

      const firstValidUrl = currentLinks.find(l => l.url.trim())?.url || currentLinks[0]?.url || '';

      updated[premioIdx] = {
        ...item,
        links: currentLinks,
        link: firstValidUrl,
      };
      return updated;
    });
  };

  const handleRemovePremioLink = (premioIdx: number, linkIdx: number) => {
    setPremios((prev) => {
      const updated = [...prev];
      const item = updated[premioIdx];
      if (!item) return prev;

      const currentLinks = Array.isArray(item.links) && item.links.length > 0
        ? [...item.links]
        : (item.link ? [{ url: item.link, titulo: '' }] : []);

      currentLinks.splice(linkIdx, 1);
      const firstValidUrl = currentLinks[0]?.url || '';

      updated[premioIdx] = {
        ...item,
        links: currentLinks,
        link: firstValidUrl,
      };
      return updated;
    });
  };

  const handleRequestDeletePremio = (premio: PremioOlhares) => {
    setPremioToDelete(premio);
    setDeletePremioModalOpen(true);
  };

  const handleConfirmDeletePremio = async () => {
    if (!premioToDelete) return;
    try {
      await deletePremioOlharesFromDb(premioToDelete.id);
      const nextPremios = premios.filter(p => p.id !== premioToDelete.id);
      setPremios(nextPremios);
      onPremiosChange?.(nextPremios);
      showNotification(`Prêmio "${premioToDelete.titulo || 'selecionado'}" excluído com sucesso.`);
    } catch {
      showNotification('Erro ao excluir prêmio.', 'error');
    } finally {
      setDeletePremioModalOpen(false);
      setPremioToDelete(null);
    }
  };

  const handleUpdatePremioField = (index: number, field: keyof PremioOlhares, value: any) => {
    setPremios((prev) => {
      const updated = [...prev];
      if (updated[index]) {
        updated[index] = { ...updated[index], [field]: value };
      }
      return updated;
    });
  };

  const handleSaveSinglePremio = async (index: number) => {
    const item = premios[index];
    if (!item) return;
    setSavingPremioIndex(index);
    try {
      const saved = await savePremioOlharesToDb(item);
      const nextPremios = [...premios];
      nextPremios[index] = saved;
      setPremios(nextPremios);
      onPremiosChange?.(nextPremios);
      showNotification(`Prêmio "${item.titulo || 'selecionado'}" salvo com sucesso!`);
    } catch {
      showNotification(`Erro ao salvar prêmio "${item.titulo || ''}".`, 'error');
    } finally {
      setSavingPremioIndex(null);
    }
  };

  const handleSaveAllPremios = async () => {
    setSavingAllPremios(true);
    try {
      const savedList = await saveAllPremiosOlharesToDb(premios);
      setPremios(savedList);
      onPremiosChange?.(savedList);
      showNotification('Todos os prêmios foram salvos com sucesso!');
    } catch {
      showNotification('Erro ao salvar prêmios.', 'error');
    } finally {
      setSavingAllPremios(false);
    }
  };

  const handlePremioFileUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showNotification('A imagem deve ter no máximo 5MB.', 'error');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, { maxWidth: 800, maxHeight: 800, quality: 0.72 });
      handleUpdatePremioField(index, 'imagem', compressed);
      showNotification('Imagem otimizada e anexada com sucesso!');
    } catch {
      showNotification('Erro ao processar imagem.', 'error');
    }
  };

  return (
    <div id="admin-dashboard-page" className="min-h-screen bg-black text-white flex flex-col md:flex-row">
      
      {/* =========================================================================
          1. SIDEBAR NAVIGATION
         ========================================================================= */}
      
      {/* Mobile Top bar */}
      <div className="md:hidden flex items-center justify-between p-4 bg-zinc-950 border-b border-zinc-800">
        <Logo size="sm" />
        <button
          onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
          className="p-2 text-zinc-300 hover:text-white"
        >
          {mobileSidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile backdrop overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-30 md:hidden animate-in fade-in"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <aside className={`
        fixed inset-y-0 left-0 z-40 w-64 bg-zinc-950 border-r border-zinc-850 flex flex-col justify-between transition-transform duration-300
        md:translate-x-0 md:sticky md:top-0 md:h-screen flex-shrink-0 overflow-y-auto
        ${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        <div className="p-6 space-y-6 flex-1 overflow-y-auto">
          {/* Logo Brand */}
          <div className="border-b border-zinc-850 pb-5">
            <Logo size="sm" />
            <div className="mt-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-400">
                Painel Administrativo
              </span>
            </div>
            <div className="text-[11px] font-mono text-zinc-300 truncate mt-1">
              {currentUser.email}
            </div>
          </div>

          {/* Nav Items with scroll support */}
          <nav className="space-y-1.5 text-xs font-mono uppercase tracking-wider">
            <button
              id="admin-nav-dashboard"
              onClick={() => { setActiveView('dashboard'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'dashboard' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>DASHBOARD</span>
            </button>

            <button
              id="admin-nav-criticas"
              onClick={() => { setActiveView('criticas'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'criticas' || activeView === 'editar-critica' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>CRÍTICAS</span>
            </button>

            <button
              id="admin-nav-nova-critica"
              onClick={() => { handleOpenNewCritica(); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'nova-critica' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <PlusCircle className="w-4 h-4" />
              <span>NOVA CRÍTICA</span>
            </button>

            <div className="h-px w-full bg-zinc-800 my-2"></div>

            <button
              id="admin-nav-paginas"
              onClick={() => { setActiveView('paginas'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'paginas' || activeView === 'editar-pagina' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <FileCode2 className="w-4 h-4" />
              <span>PÁGINAS</span>
            </button>

            <button
              id="admin-nav-nova-pagina"
              onClick={() => { handleOpenNewPagina(); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'nova-pagina' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <PlusCircle className="w-4 h-4" />
              <span>NOVA PÁGINA</span>
            </button>

            <div className="h-px w-full bg-zinc-800 my-2"></div>

            <button
              id="admin-nav-categorias"
              onClick={() => { setActiveView('categorias'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'categorias' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <Tags className="w-4 h-4" />
              <span>CATEGORIAS</span>
            </button>

            <button
              id="admin-nav-sites-interessantes"
              onClick={() => { setActiveView('sites-interessantes'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'sites-interessantes' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <Globe className="w-4 h-4" />
              <span>SITES INTERESSANTES</span>
            </button>

            <button
              id="admin-nav-premios-olhares"
              onClick={() => { setActiveView('premios-olhares'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'premios-olhares' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <Trophy className="w-4 h-4 text-amber-400" />
              <span>PRÊMIO OLHARES</span>
            </button>

            <button
              id="admin-nav-midia"
              onClick={() => { setActiveView('midia'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'midia' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>MÍDIA / IMAGENS</span>
            </button>

            <button
              id="admin-nav-home-settings"
              onClick={() => { setActiveView('home-settings'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'home-settings' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>PÁGINA INICIAL</span>
            </button>

            <button
              id="admin-nav-config"
              onClick={() => { setActiveView('configuracoes'); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors cursor-pointer ${
                activeView === 'configuracoes' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>CONFIGURAÇÕES</span>
            </button>
          </nav>
        </div>

        {/* Bottom Actions */}
        <div className="p-6 border-t border-zinc-850 space-y-2 flex-shrink-0 bg-zinc-950 sticky bottom-0">
          <button
            onClick={() => onNavigate('/')}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-mono uppercase tracking-wider text-zinc-400 hover:text-white bg-black border border-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer"
          >
            <span>VER SITE PÚBLICO</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            id="admin-logout-btn"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-mono uppercase tracking-wider text-red-400 hover:text-red-300 hover:bg-red-950/30 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>SAIR DO PAINEL</span>
          </button>
        </div>
      </aside>

      {/* =========================================================================
          2. MAIN CONTENT & FOOTER COLUMN
         ========================================================================= */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-black">
        <main className="flex-1 p-4 sm:p-8 lg:p-10">
          <div className="w-full max-w-7xl mx-auto">
            
            {/* Notification Toast */}
            {notification && (
              <div className={`fixed top-6 right-6 z-50 p-4 border max-w-md shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-3 ${
                notification.type === 'success' ? 'bg-zinc-950 border-white text-white' : 'bg-red-950 border-red-700 text-red-100'
              }`}>
                {notification.type === 'success' ? <CheckCircle className="w-5 h-5 text-white" /> : <AlertCircle className="w-5 h-5 text-red-400" />}
                <span className="text-xs font-mono">{notification.message}</span>
              </div>
            )}

            {/* Quota Exceeded Informational Banner */}
            {isFirestoreQuotaExceeded() && (
              <div className="mb-6 p-4 sm:p-5 bg-amber-950/40 border border-amber-600/70 text-amber-200 text-xs shadow-xl space-y-2.5">
                <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-amber-300">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Aviso: Limite Diário de Leituras Gratuitas do Firestore Atingido</span>
                </div>
                <p className="text-amber-200/90 leading-relaxed font-sans text-xs">
                  Este banco gratuito do Firestore atingiu a cota diária de 50.000 unidades de leitura (cada 4 KiB lidos conta 1 unidade — imagens em base64 multiplicam esse consumo). A cota reseta à meia-noite (00:00 PT / 05:00 de Brasília) ou pode ser liberada fazendo upgrade no console do Firebase. Certifique-se também de republicar o site para ativar o novo cache IndexedDB e o controle de versão.
                </p>
                <div className="pt-1">
                  <a 
                    href="https://console.firebase.google.com/project/olhares-e28d7/firestore/databases/ai-studio-olharesdacena-26028441-3228-4d24-b28c-8596020c22ad/data?openUpgradeDialog=true" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold underline text-amber-300 hover:text-white"
                  >
                    <span>Abrir console do Firebase para verificar cota ou habilitar plano Blaze</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}

        {/* ==========================================================
            VIEW: DASHBOARD
           ========================================================== */}
        {activeView === 'dashboard' && (
          <div className="space-y-10 animate-in fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  Visão Geral do Editorial
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Gerenciamento de críticas, reflexões cênicas e estatísticas da plataforma.
                </p>
              </div>

              <button
                id="dashboard-new-critica-btn"
                onClick={handleOpenNewCritica}
                className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer self-start sm:self-auto"
              >
                <PlusCircle className="w-4 h-4" />
                <span>NOVA CRÍTICA</span>
              </button>
            </div>

            {/* Metrics 7-Card Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-4">
              <div className="p-5 bg-zinc-950 border border-zinc-850 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-mono tracking-widest text-amber-400">
                    VISITAS DO SITE
                  </span>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                </div>
                <p className="font-serif text-3xl font-bold text-white">
                  {siteStats.totalViews.toLocaleString('pt-BR')}
                </p>
                <p className="text-[10px] font-mono text-zinc-500 flex items-center gap-1">
                  <Eye className="w-3 h-3 text-emerald-400" />
                  <span>Em tempo real</span>
                </p>
              </div>

              <div className="p-5 bg-zinc-950 border border-zinc-850 space-y-1">
                <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-500">
                  TOTAL DE CRÍTICAS
                </span>
                <p className="font-serif text-3xl font-bold text-white">
                  {stats.total}
                </p>
              </div>

              <div className="p-5 bg-zinc-950 border border-zinc-850 space-y-1">
                <span className="text-[10px] uppercase font-mono tracking-widest text-emerald-400">
                  PUBLICADAS
                </span>
                <p className="font-serif text-3xl font-bold text-white">
                  {stats.published}
                </p>
              </div>

              <div className="p-5 bg-zinc-950 border border-zinc-850 space-y-1">
                <span className="text-[10px] uppercase font-mono tracking-widest text-amber-400">
                  RASCUNHOS
                </span>
                <p className="font-serif text-3xl font-bold text-white">
                  {stats.drafts}
                </p>
              </div>

              <div className="p-5 bg-zinc-950 border border-zinc-850 space-y-1">
                <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-500">
                  CATEGORIAS
                </span>
                <p className="font-serif text-3xl font-bold text-white">
                  {stats.totalCategories}
                </p>
              </div>

              <div 
                onClick={() => setActiveView('sites-interessantes')}
                className="p-5 bg-zinc-950 border border-zinc-850 space-y-1 hover:border-zinc-700 cursor-pointer transition-colors"
                title="Ver Sites Interessantes"
              >
                <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-400 flex items-center justify-between">
                  <span>SITES</span>
                  <Globe className="w-3 h-3 text-zinc-500" />
                </span>
                <p className="font-serif text-3xl font-bold text-white">
                  {sites.length}
                </p>
                <p className="text-[10px] font-mono text-zinc-500">
                  {sites.filter(s => s.ativo).length} ativos
                </p>
              </div>

              <div 
                onClick={() => setActiveView('premios-olhares')}
                className="p-5 bg-zinc-950 border border-zinc-850 space-y-1 hover:border-amber-500/50 cursor-pointer transition-colors"
                title="Gerenciar 15 Prêmios Olhares da Cena"
              >
                <span className="text-[10px] uppercase font-mono tracking-widest text-amber-400 flex items-center justify-between">
                  <span>PRÊMIOS</span>
                  <Trophy className="w-3 h-3 text-amber-400" />
                </span>
                <p className="font-serif text-3xl font-bold text-white">
                  {premios.length}
                </p>
                <p className="text-[10px] font-mono text-zinc-500">
                  {premios.filter(p => (p.links && p.links.some(l => l.url && l.url.trim())) || (p.link && p.link.trim())).length}/{premios.length} com links
                </p>
              </div>

              <div className="p-5 bg-zinc-950 border border-zinc-850 space-y-1">
                <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-500">
                  ÚLTIMA PUBLICAÇÃO
                </span>
                <p className="font-mono text-xs text-white truncate pt-1">
                  {stats.lastPublishedDate}
                </p>
                <p className="font-serif text-xs text-zinc-400 truncate">
                  {stats.lastPublishedTitle}
                </p>
              </div>
            </div>

            {/* Recent Critiques Table on Dashboard */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-850 pb-3">
                <h3 className="font-display uppercase tracking-wider text-xs font-bold text-white">
                  CRÍTICAS RECENTES NO SISTEMA
                </h3>
                <button
                  onClick={() => setActiveView('criticas')}
                  className="text-xs font-mono uppercase text-zinc-400 hover:text-white tracking-wider"
                >
                  Ver Todas ({criticas.length}) →
                </button>
              </div>

              <div className="border border-zinc-850 bg-zinc-950 overflow-x-auto">
                <table className="w-full text-left text-xs font-sans">
                  <thead className="bg-zinc-900 border-b border-zinc-800 text-[10px] uppercase font-mono tracking-widest text-zinc-400">
                    <tr>
                      <th className="p-3.5">Título / Espetáculo</th>
                      <th className="p-3.5 whitespace-nowrap">Categoria</th>
                      <th className="p-3.5 whitespace-nowrap">Data</th>
                      <th className="p-3.5 whitespace-nowrap">Status</th>
                      <th className="p-3.5 text-right whitespace-nowrap">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900">
                    {criticas.slice(0, 5).map((critica) => (
                      <tr key={critica.id} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="p-3.5 min-w-[240px]">
                          <div className="font-serif font-bold text-sm text-white uppercase">
                            {critica.titulo}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            {critica.nomeEspetaculo} • {critica.cidade || 'RS'}
                          </div>
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span className="px-2 py-0.5 bg-black border border-zinc-800 text-[10px] uppercase font-mono">
                            {critica.categoria}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                          {formatDateBr(critica.dataPublicacao)}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 border ${
                            critica.publicada ? 'border-emerald-800 bg-emerald-950/40 text-emerald-300' : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                          }`}>
                            {critica.publicada ? 'Publicada' : 'Rascunho'}
                          </span>
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap space-x-2">
                          <button
                            onClick={() => handleOpenEditCritica(critica)}
                            className="p-1.5 bg-zinc-900 hover:bg-white hover:text-black border border-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                            title="Editar crítica"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onSelectCritica(critica.slug)}
                            className="p-1.5 bg-zinc-900 hover:bg-white hover:text-black border border-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                            title="Ver crítica pública"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==========================================================
            VIEW: CRÍTICAS TABLE & MANAGEMENT
           ========================================================== */}
        {activeView === 'criticas' && (
          <div className="space-y-6 animate-in fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  Gerenciamento de Críticas
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Crie, edite, publique, despublique e organize todo o acervo do Olhares da Cena.
                </p>
              </div>

              <button
                id="table-new-critica-btn"
                onClick={handleOpenNewCritica}
                className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer self-start sm:self-auto"
              >
                <PlusCircle className="w-4 h-4" />
                <span>+ NOVA CRÍTICA</span>
              </button>
            </div>

            {/* Filter and Search Table Bar */}
            <div className="p-4 bg-zinc-950 border border-zinc-850 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchTable}
                  onChange={(e) => setSearchTable(e.target.value)}
                  placeholder="Filtrar por título, categoria, espetáculo..."
                  className="w-full bg-black text-white pl-9 pr-3 py-2 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 text-xs font-mono">
                <button
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-2 border uppercase tracking-wider ${
                    statusFilter === 'all' ? 'bg-white text-black font-bold border-white' : 'bg-black text-zinc-400 border-zinc-800'
                  }`}
                >
                  Todas ({criticas.length})
                </button>
                <button
                  onClick={() => setStatusFilter('published')}
                  className={`px-3 py-2 border uppercase tracking-wider ${
                    statusFilter === 'published' ? 'bg-white text-black font-bold border-white' : 'bg-black text-zinc-400 border-zinc-800'
                  }`}
                >
                  Publicadas
                </button>
                <button
                  onClick={() => setStatusFilter('draft')}
                  className={`px-3 py-2 border uppercase tracking-wider ${
                    statusFilter === 'draft' ? 'bg-white text-black font-bold border-white' : 'bg-black text-zinc-400 border-zinc-800'
                  }`}
                >
                  Rascunhos
                </button>
              </div>
            </div>

            {/* Main Table */}
            <div className="border border-zinc-850 bg-zinc-950 overflow-x-auto">
              <table className="w-full text-left text-xs font-sans">
                <thead className="bg-zinc-900 border-b border-zinc-800 text-[10px] uppercase font-mono tracking-widest text-zinc-400">
                  <tr>
                    <th className="p-3.5 whitespace-nowrap">Mídia</th>
                    <th className="p-3.5">Título</th>
                    <th className="p-3.5 whitespace-nowrap">Categoria</th>
                    <th className="p-3.5 whitespace-nowrap">Data</th>
                    <th className="p-3.5 whitespace-nowrap">Status</th>
                    <th className="p-3.5 text-right whitespace-nowrap">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {tableCriticas.map((critica) => (
                    <tr key={critica.id} className="hover:bg-zinc-900/40 transition-colors">
                      <td className="p-3.5 w-16">
                        <img
                          src={critica.imagemPrincipal}
                          alt={critica.titulo}
                          className="w-12 h-12 object-cover border border-zinc-800 bg-black"
                          onError={(e) => {
                            (e.target as HTMLElement).style.opacity = '0.3';
                          }}
                        />
                      </td>
                      <td className="p-3.5 min-w-[260px]">
                        <div className="font-serif font-bold text-sm text-white uppercase">
                          {critica.titulo}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-light line-clamp-1 mt-0.5">
                          {critica.resumo}
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono mt-1">
                          slug: /{critica.slug}
                        </div>
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 bg-black border border-zinc-800 text-[10px] uppercase font-mono text-zinc-300">
                          {critica.categoria}
                        </span>
                      </td>
                      <td className="p-3.5 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                        {formatDateBr(critica.dataPublicacao)}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <button
                          onClick={() => handleTogglePublish(critica)}
                          className={`inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2.5 py-1 border transition-colors cursor-pointer ${
                            critica.publicada 
                              ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50' 
                              : 'border-amber-700 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50'
                          }`}
                          title="Clique para alternar Publicada / Rascunho"
                        >
                          {critica.publicada ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>Publicada</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3 text-amber-400" />
                              <span>Rascunho</span>
                            </>
                          )}
                        </button>
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap space-x-1.5">
                        <button
                          onClick={() => handleOpenEditCritica(critica)}
                          className="px-2.5 py-1.5 bg-zinc-900 hover:bg-white hover:text-black border border-zinc-800 text-zinc-200 transition-colors uppercase font-mono text-[10px] cursor-pointer"
                          title="Editar"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => onSelectCritica(critica.slug)}
                          className="px-2.5 py-1.5 bg-zinc-900 hover:bg-white hover:text-black border border-zinc-800 text-zinc-200 transition-colors uppercase font-mono text-[10px] cursor-pointer"
                          title="Visualizar no site"
                        >
                          Ver
                        </button>
                        <button
                          onClick={() => handleRequestDelete(critica)}
                          className="p-1.5 bg-zinc-900 hover:bg-red-900 text-zinc-400 hover:text-white border border-zinc-800 transition-colors cursor-pointer"
                          title="Excluir crítica"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {tableCriticas.length === 0 && (
                <div className="p-12 text-center text-zinc-500 font-mono text-xs">
                  Nenhuma crítica encontrada com os filtros atuais.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==========================================================
            VIEW: CREATE / EDIT CRITICA FORM
           ========================================================== */}
        {(activeView === 'nova-critica' || activeView === 'editar-critica') && (
          <div className="space-y-8 max-w-5xl animate-in fade-in pb-16">
            
            {/* Form Top Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <button
                  onClick={() => setActiveView('criticas')}
                  disabled={isSaving}
                  className="text-xs uppercase font-mono text-zinc-500 hover:text-white mb-2 cursor-pointer flex items-center gap-1 disabled:opacity-50"
                >
                  ← Voltar para a lista de críticas
                </button>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  {editingCriticaId ? 'Editar Crítica' : 'Criar Nova Crítica'}
                </h1>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSaveCritica(true)}
                  className="px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 uppercase font-mono text-xs tracking-wider cursor-pointer disabled:opacity-50 transition-colors"
                >
                  Salvar Rascunho
                </button>
                <button
                  type="button"
                  id="admin-save-publish-btn"
                  disabled={isSaving}
                  onClick={() => handleSaveCritica(false)}
                  className={`px-6 py-2.5 font-bold uppercase font-mono text-xs tracking-wider transition-all duration-200 cursor-pointer flex items-center gap-2 ${
                    saveSuccessMessage
                      ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
                      : isSaving
                      ? 'bg-zinc-300 text-black opacity-80 cursor-wait'
                      : 'bg-white text-black hover:bg-zinc-200'
                  }`}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-black" />
                      <span>SALVANDO...</span>
                    </>
                  ) : saveSuccessMessage ? (
                    <>
                      <CheckCheck className="w-4 h-4 text-black" />
                      <span>{saveSuccessMessage}</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{editingCriticaId ? 'Salvar Alterações' : 'Salvar e Publicar Crítica'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Success Banner */}
            {saveSuccessMessage && (
              <div className="p-4 bg-emerald-950/80 border border-emerald-500 text-emerald-100 text-xs font-mono flex items-center gap-3 animate-in fade-in shadow-lg">
                <CheckCircle className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                <span className="font-bold text-sm tracking-wide">{saveSuccessMessage}</span>
              </div>
            )}

            {/* Form Fields */}
            <div className="space-y-8">
              
              {/* Section 1: Informações Principais */}
              <div className="p-6 bg-zinc-950 border border-zinc-850 space-y-4">
                <h3 className="font-display uppercase tracking-wider text-xs font-bold text-white border-b border-zinc-900 pb-2">
                  1. INFORMAÇÕES EDITORIAIS PRINCIPAIS
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="md:col-span-2">
                    <label className="block uppercase font-mono text-zinc-300 mb-1 font-semibold">
                      Título da Crítica * (Ex: O INSPETOR GERAL (RS))
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.titulo}
                      onChange={(e) => {
                        const newTitle = e.target.value;
                        setFormData(prev => ({
                          ...prev,
                          titulo: newTitle,
                          slug: editingCriticaId ? prev.slug : generateSlug(newTitle),
                          nomeEspetaculo: prev.nomeEspetaculo || newTitle.replace(/\s*\([^)]*\)/g, '').trim()
                        }));
                      }}
                      placeholder="Ex: O INSPETOR GERAL (RS)"
                      className="w-full bg-black text-white p-3 border border-zinc-800 text-sm font-serif font-bold uppercase focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Slug da URL amigável (/criticas/slug)
                    </label>
                    <input
                      type="text"
                      value={formData.slug}
                      onChange={(e) => setFormData(prev => ({ ...prev, slug: generateSlug(e.target.value) }))}
                      placeholder="o-inspetor-geral-rs"
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 font-mono text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Autor da Crítica
                    </label>
                    <input
                      type="text"
                      value={formData.autor}
                      onChange={(e) => setFormData(prev => ({ ...prev, autor: e.target.value }))}
                      placeholder="Marcelo Manique"
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Categoria
                    </label>
                    <select
                      value={formData.categoria}
                      onChange={(e) => setFormData(prev => ({ ...prev, categoria: e.target.value as CategoriaTipo }))}
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 uppercase font-mono text-xs focus:border-white focus:outline-none cursor-pointer"
                    >
                      {activeCategoryNames.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Data de Publicação
                    </label>
                    <input
                      type="date"
                      value={formData.dataPublicacao}
                      onChange={(e) => setFormData(prev => ({ ...prev, dataPublicacao: e.target.value }))}
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 font-mono text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Resumo / Chamada Editorial (Excerpt)
                    </label>
                    <textarea
                      rows={3}
                      value={formData.resumo}
                      onChange={(e) => setFormData(prev => ({ ...prev, resumo: e.target.value }))}
                      placeholder="Breve parágrafo de introdução e impacto da crítica para os cards da home e cabeçalho..."
                      className="w-full bg-black text-white p-3 border border-zinc-800 font-serif text-sm focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Tags (separadas por vírgula)
                    </label>
                    <input
                      type="text"
                      value={formData.tags}
                      onChange={(e) => setFormData(prev => ({ ...prev, tags: e.target.value }))}
                      placeholder="teatro, gogol, comedia, rio-grande-do-sul, 2026"
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 font-mono text-xs focus:border-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Imagens */}
              <div className="p-6 bg-zinc-950 border border-zinc-850 space-y-4">
                <h3 className="font-display uppercase tracking-wider text-xs font-bold text-white border-b border-zinc-900 pb-2">
                  2. IMAGEM PRINCIPAL & FOTOGRAFIAS DE CENA
                </h3>

                <ImageUploadManager
                  label="Imagem Principal da Crítica"
                  value={formData.imagemPrincipal}
                  onChange={(url) => setFormData(prev => ({ ...prev, imagemPrincipal: url }))}
                  caption={formData.legendaImagemPrincipal}
                  onCaptionChange={(cap) => setFormData(prev => ({ ...prev, legendaImagemPrincipal: cap }))}
                  helperText="Esta imagem será destacada no cabeçalho da matéria e nos cards do site."
                />
              </div>

              {/* Section 3: Rich Text Editor */}
              <div className="p-6 bg-zinc-950 border border-zinc-850 space-y-4">
                <h3 className="font-display uppercase tracking-wider text-xs font-bold text-white border-b border-zinc-900 pb-2">
                  3. TEXTO COMPLETO DA CRÍTICA (EDITOR RICO)
                </h3>

                <RichTextEditor
                  value={formData.conteudo}
                  onChange={(val) => setFormData(prev => ({ ...prev, conteudo: val }))}
                  minHeight="450px"
                  draftKey={`olhares_draft_critica_${editingCriticaId || 'new'}`}
                  label="3. TEXTO COMPLETO DA CRÍTICA (EDITOR RICO)"
                  helperText="Barra de formatação completa: fontes, tamanhos, títulos, negrito, itálico, cores, imagens, vídeos do YouTube, tabelas e modo HTML (<>)."
                />
              </div>

              {/* Section 4: Informações do Espetáculo */}
              <div className="p-6 bg-zinc-950 border border-zinc-850 space-y-4">
                <h3 className="font-display uppercase tracking-wider text-xs font-bold text-white border-b border-zinc-900 pb-2">
                  4. DADOS DO ESPETÁCULO (OPCIONAL)
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Nome do Espetáculo
                    </label>
                    <input
                      type="text"
                      value={formData.nomeEspetaculo}
                      onChange={(e) => setFormData(prev => ({ ...prev, nomeEspetaculo: e.target.value }))}
                      placeholder="O Inspetor Geral"
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Companhia / Grupo Teatral
                    </label>
                    <input
                      type="text"
                      value={formData.companhia}
                      onChange={(e) => setFormData(prev => ({ ...prev, companhia: e.target.value }))}
                      placeholder="Cia. Dramática do Sul"
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Cidade
                    </label>
                    <input
                      type="text"
                      value={formData.cidade}
                      onChange={(e) => setFormData(prev => ({ ...prev, cidade: e.target.value }))}
                      placeholder="Porto Alegre"
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block uppercase font-mono text-zinc-400 mb-1">
                      Estado (Sigla)
                    </label>
                    <input
                      type="text"
                      value={formData.estado}
                      onChange={(e) => setFormData(prev => ({ ...prev, estado: e.target.value.toUpperCase() }))}
                      placeholder="RS"
                      maxLength={2}
                      className="w-full bg-black text-white p-2.5 border border-zinc-800 uppercase font-mono text-xs focus:border-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 5: Publicação & Destaque */}
              <div className="p-6 bg-zinc-950 border border-zinc-850 space-y-4">
                <h3 className="font-display uppercase tracking-wider text-xs font-bold text-white border-b border-zinc-900 pb-2">
                  5. STATUS E VISIBILIDADE
                </h3>

                <div className="flex flex-col sm:flex-row gap-6 text-xs font-mono">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.publicada}
                      onChange={(e) => setFormData(prev => ({ ...prev, publicada: e.target.checked }))}
                      className="w-4 h-4 rounded-none bg-black border-zinc-700 text-white focus:ring-0"
                    />
                    <span className="text-zinc-200 uppercase tracking-wider">
                      Publicada (Visível para o público no portal)
                    </span>
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.destaque}
                      onChange={(e) => setFormData(prev => ({ ...prev, destaque: e.target.checked }))}
                      className="w-4 h-4 rounded-none bg-black border-zinc-700 text-white focus:ring-0"
                    />
                    <span className="text-zinc-200 uppercase tracking-wider">
                      Destaque na Página Inicial (Hero / Lead)
                    </span>
                  </label>
                </div>
              </div>

              {/* Bottom Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-zinc-850">
                <div className="text-xs font-mono text-zinc-500">
                  {saveSuccessMessage ? (
                    <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                      <CheckCircle className="w-4 h-4" /> {saveSuccessMessage}
                    </span>
                  ) : (
                    <span>* Campos obrigatórios: Título</span>
                  )}
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setActiveView('criticas')}
                    className="px-5 py-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white uppercase font-mono text-xs tracking-wider cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveCritica(false)}
                    className={`px-8 py-3 font-bold uppercase font-mono text-xs tracking-widest transition-all duration-200 cursor-pointer flex items-center gap-2 ${
                      saveSuccessMessage
                        ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
                        : isSaving
                        ? 'bg-zinc-300 text-black opacity-80 cursor-wait'
                        : 'bg-white text-black hover:bg-zinc-200'
                    }`}
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-black" />
                        <span>SALVANDO...</span>
                      </>
                    ) : saveSuccessMessage ? (
                      <>
                        <CheckCheck className="w-4 h-4 text-black" />
                        <span>{saveSuccessMessage}</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>{editingCriticaId ? 'Salvar Alterações' : 'Salvar e Publicar Crítica'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ==========================================================
            VIEW: PÁGINAS TABLE & MANAGEMENT
           ========================================================== */}
        {activeView === 'paginas' && (
          <div className="space-y-6 animate-in fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  Gerenciamento de Páginas
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Crie, edite e organize páginas institucionais dinâmicas (ex: Sobre, Contato).
                </p>
              </div>

              <button
                onClick={handleOpenNewPagina}
                className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer self-start sm:self-auto"
              >
                <PlusCircle className="w-4 h-4" />
                Nova Página
              </button>
            </div>

            {/* Table Area */}
            <div className="border border-zinc-850 bg-black overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-zinc-950/80 border-b border-zinc-850">
                    <tr>
                      <th className="p-4 font-mono text-[10px] uppercase tracking-widest text-zinc-500 font-medium">Página</th>
                      <th className="p-4 font-mono text-[10px] uppercase tracking-widest text-zinc-500 font-medium whitespace-nowrap">Header / Footer</th>
                      <th className="p-4 font-mono text-[10px] uppercase tracking-widest text-zinc-500 font-medium whitespace-nowrap">Status</th>
                      <th className="p-4 font-mono text-[10px] uppercase tracking-widest text-zinc-500 font-medium text-right whitespace-nowrap">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900">
                    {filteredPaginas.map((pagina) => (
                      <tr key={pagina.id} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="p-4 min-w-[220px]">
                          <div className="font-serif font-bold text-sm text-white uppercase">{pagina.titulo}</div>
                          <div className="text-[10px] text-zinc-500 font-mono mt-0.5">/{pagina.slug}</div>
                        </td>
                        <td className="p-4 font-mono text-[10px] text-zinc-400 space-y-1">
                          {pagina.mostrarNoHeader && <div className="text-emerald-400">Header (Ordem: {pagina.ordemHeader || 0})</div>}
                          {pagina.mostrarNoFooter && <div className="text-blue-400">Footer (Ordem: {pagina.ordemFooter || 0})</div>}
                          {!pagina.mostrarNoHeader && !pagina.mostrarNoFooter && <span>Nenhum menu</span>}
                        </td>
                        <td className="p-4">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 border ${
                            pagina.publicada ? 'border-emerald-800 bg-emerald-950/40 text-emerald-300' : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                          }`}>
                            {pagina.publicada ? 'Publicada' : 'Rascunho'}
                          </span>
                        </td>
                        <td className="p-4 text-right space-x-2">
                          <button
                            onClick={() => handleOpenEditPagina(pagina)}
                            className="p-2 bg-zinc-900 hover:bg-white hover:text-black border border-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                            title="Editar página"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              setPaginaToDelete(pagina);
                              setDeletePaginaModalOpen(true);
                            }}
                            className="p-2 bg-zinc-900 hover:bg-red-500 hover:text-white hover:border-red-500 border border-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                            title="Excluir página"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {filteredPaginas.length === 0 && (
                  <div className="p-12 text-center text-zinc-500 font-mono text-xs uppercase tracking-widest">
                    Nenhuma página encontrada.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==========================================================
            VIEW: CREATE / EDIT PAGINA FORM
           ========================================================== */}
        {(activeView === 'nova-pagina' || activeView === 'editar-pagina') && (
          <div className="space-y-8 max-w-5xl animate-in fade-in pb-16">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  {activeView === 'editar-pagina' ? 'Editar Página' : 'Nova Página Dinâmica'}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => handleSavePagina(true)}
                  disabled={isSaving}
                  className="px-4 py-2.5 bg-zinc-900 text-white border border-zinc-700 font-bold uppercase tracking-wider text-[11px] hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Salvar Rascunho
                </button>
                <button
                  onClick={() => handleSavePagina(false)}
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Publicar Página
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-mono text-zinc-400 uppercase tracking-widest mb-1.5">Título da Página *</label>
                    <input
                      type="text"
                      required
                      value={paginaFormData.titulo}
                      onChange={(e) => setPaginaFormData({ ...paginaFormData, titulo: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-800 text-white p-3 font-serif text-lg focus:border-white focus:outline-none transition-colors"
                      placeholder="Ex: Sobre o Projeto"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-zinc-400 uppercase tracking-widest mb-1.5">URL Slug (Opcional - Gerado automaticamente)</label>
                    <div className="flex">
                      <span className="bg-zinc-900 border border-zinc-800 border-r-0 text-zinc-500 p-3 font-mono text-xs flex items-center">
                        olharesdacena.com/
                      </span>
                      <input
                        type="text"
                        value={paginaFormData.slug}
                        onChange={(e) => setPaginaFormData({ ...paginaFormData, slug: generateSlug(e.target.value) })}
                        className="w-full bg-zinc-950 border border-zinc-800 text-white p-3 font-mono text-xs focus:border-white focus:outline-none transition-colors"
                        placeholder="sobre-o-projeto"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <RichTextEditor
                    value={paginaFormData.conteudo}
                    onChange={(val) => setPaginaFormData({ ...paginaFormData, conteudo: val })}
                    minHeight="500px"
                    draftKey={`olhares_draft_pagina_${editingPaginaId || 'new'}`}
                    label="CONTEÚDO PRINCIPAL DA PÁGINA INSTITUCIONAL"
                    helperText="Editor de texto completo com barra de formatação estilo Blogger."
                  />
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-zinc-950 border border-zinc-850 p-5 space-y-5">
                  <h3 className="font-mono text-xs uppercase tracking-[0.2em] text-white border-b border-zinc-900 pb-2">Status & Menus</h3>
                  
                  <label className="flex items-center gap-3 cursor-pointer group">
                    <div className={`w-5 h-5 flex items-center justify-center border transition-colors ${paginaFormData.publicada ? 'bg-white border-white' : 'bg-black border-zinc-700 group-hover:border-zinc-500'}`}>
                      {paginaFormData.publicada && <Check className="w-3.5 h-3.5 text-black" />}
                    </div>
                    <input 
                      type="checkbox" 
                      className="hidden" 
                      checked={paginaFormData.publicada} 
                      onChange={(e) => setPaginaFormData({ ...paginaFormData, publicada: e.target.checked })} 
                    />
                    <span className="text-sm text-zinc-300 select-none font-medium uppercase tracking-wider">
                      Página Publicada
                    </span>
                  </label>

                  <div className="pt-4 border-t border-zinc-900 space-y-4">
                    <div>
                      <label className="flex items-center gap-3 cursor-pointer group mb-2">
                        <div className={`w-5 h-5 flex items-center justify-center border transition-colors ${paginaFormData.mostrarNoHeader ? 'bg-white border-white' : 'bg-black border-zinc-700 group-hover:border-zinc-500'}`}>
                          {paginaFormData.mostrarNoHeader && <Check className="w-3.5 h-3.5 text-black" />}
                        </div>
                        <input 
                          type="checkbox" 
                          className="hidden" 
                          checked={paginaFormData.mostrarNoHeader} 
                          onChange={(e) => setPaginaFormData({ ...paginaFormData, mostrarNoHeader: e.target.checked })} 
                        />
                        <span className="text-sm text-zinc-300 select-none font-medium uppercase tracking-wider">
                          Mostrar no Header
                        </span>
                      </label>
                      {paginaFormData.mostrarNoHeader && (
                        <div className="pl-8">
                          <label className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-1">Ordem (Header)</label>
                          <input
                            type="number"
                            value={paginaFormData.ordemHeader}
                            onChange={(e) => setPaginaFormData({ ...paginaFormData, ordemHeader: parseInt(e.target.value) || 0 })}
                            className="w-full bg-zinc-900 border border-zinc-800 text-white p-2 font-mono text-xs focus:border-white focus:outline-none"
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="flex items-center gap-3 cursor-pointer group mb-2">
                        <div className={`w-5 h-5 flex items-center justify-center border transition-colors ${paginaFormData.mostrarNoFooter ? 'bg-white border-white' : 'bg-black border-zinc-700 group-hover:border-zinc-500'}`}>
                          {paginaFormData.mostrarNoFooter && <Check className="w-3.5 h-3.5 text-black" />}
                        </div>
                        <input 
                          type="checkbox" 
                          className="hidden" 
                          checked={paginaFormData.mostrarNoFooter} 
                          onChange={(e) => setPaginaFormData({ ...paginaFormData, mostrarNoFooter: e.target.checked })} 
                        />
                        <span className="text-sm text-zinc-300 select-none font-medium uppercase tracking-wider">
                          Mostrar no Footer
                        </span>
                      </label>
                      {paginaFormData.mostrarNoFooter && (
                        <div className="pl-8">
                          <label className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-1">Ordem (Footer)</label>
                          <input
                            type="number"
                            value={paginaFormData.ordemFooter}
                            onChange={(e) => setPaginaFormData({ ...paginaFormData, ordemFooter: parseInt(e.target.value) || 0 })}
                            className="w-full bg-zinc-900 border border-zinc-800 text-white p-2 font-mono text-xs focus:border-white focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-950 border border-zinc-850 p-5 space-y-4">
                  <h3 className="font-mono text-xs uppercase tracking-[0.2em] text-white border-b border-zinc-900 pb-2">Resumo (Opcional)</h3>
                  <textarea
                    value={paginaFormData.resumo}
                    onChange={(e) => setPaginaFormData({ ...paginaFormData, resumo: e.target.value })}
                    className="w-full bg-black border border-zinc-800 text-white p-3 font-serif text-sm focus:border-white focus:outline-none transition-colors min-h-[100px] resize-y"
                    placeholder="Subtítulo ou introdução curta..."
                  />
                </div>

                <div className="bg-zinc-950 border border-zinc-850 p-5 space-y-4">
                  <h3 className="font-mono text-xs uppercase tracking-[0.2em] text-white border-b border-zinc-900 pb-2">Imagem de Cabeçalho</h3>
                  <ImageUploadManager
                    label="Imagem Principal da Página"
                    value={paginaFormData.imagemPrincipal}
                    onChange={(url) => setPaginaFormData({ ...paginaFormData, imagemPrincipal: url })}
                    helperText="Opcional. Imagem que aparecerá no cabeçalho da página."
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==========================================================
            VIEW: CATEGORIAS (GERENCIAMENTO EDITÁVEL)
           ========================================================== */}
        {activeView === 'categorias' && (
          <div className="space-y-8 max-w-5xl animate-in fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  Categorias Editoriais
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Gerenciamento de eixos temáticos e linguagens para catalogação e filtragem das críticas no portal.
                </p>
              </div>

              {!categoriaFormOpen && (
                <button
                  id="btn-add-categoria"
                  onClick={handleOpenNewCategoria}
                  className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer self-start sm:self-auto"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>NOVA CATEGORIA</span>
                </button>
              )}
            </div>

            {/* Formulario de Criar / Editar Categoria */}
            {categoriaFormOpen && (
              <form onSubmit={handleSaveCategoria} className="bg-zinc-950 border border-zinc-800 p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between border-b border-zinc-850 pb-4">
                  <h3 className="font-serif text-lg sm:text-xl font-bold uppercase text-white">
                    {editingCategoriaId ? 'Editar Categoria' : 'Adicionar Nova Categoria'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => { setCategoriaFormOpen(false); setEditingCategoriaId(null); }}
                    className="text-xs font-mono text-zinc-400 hover:text-white uppercase cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div className="sm:col-span-2 space-y-2">
                    <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                      Nome da Categoria <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={categoriaFormData.nome}
                      onChange={(e) => setCategoriaFormData(prev => ({ ...prev, nome: e.target.value }))}
                      placeholder="Ex: Teatro, Dança, Palhaçaria, Performance..."
                      className="w-full bg-black text-white p-3 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                      Ordem de Exibição
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={categoriaFormData.ordem}
                      onChange={(e) => setCategoriaFormData(prev => ({ ...prev, ordem: parseInt(e.target.value) || 1 }))}
                      className="w-full bg-black text-white p-3 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3 space-y-2">
                    <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                      Descrição (Opcional)
                    </label>
                    <input
                      type="text"
                      value={categoriaFormData.descricao}
                      onChange={(e) => setCategoriaFormData(prev => ({ ...prev, descricao: e.target.value }))}
                      placeholder="Breve descrição da linha curatorial ou linguagem artística..."
                      className="w-full bg-black text-white p-3 border border-zinc-800 text-xs focus:border-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-850">
                  <button
                    type="button"
                    onClick={() => { setCategoriaFormOpen(false); setEditingCategoriaId(null); }}
                    className="px-5 py-2.5 text-xs uppercase tracking-wider text-zinc-400 hover:text-white border border-zinc-800 hover:border-zinc-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingCategoria}
                    className="px-6 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {savingCategoria ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{editingCategoriaId ? 'Salvar Alterações' : 'Criar Categoria'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Grid de Categorias */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {categoriasList.map(cat => {
                const count = criticas.filter(c => c.categoria?.toLowerCase() === cat.nome.toLowerCase()).length;
                return (
                  <div key={cat.id} className="p-5 bg-zinc-950 border border-zinc-850 flex flex-col justify-between space-y-4 hover:border-zinc-700 transition-colors">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-display font-bold uppercase text-sm text-white tracking-wide">
                          {cat.nome}
                        </h4>
                        <span className="text-[10px] font-mono px-2 py-0.5 bg-zinc-900 text-zinc-400 border border-zinc-800">
                          #{cat.ordem ?? '-'}
                        </span>
                      </div>
                      {cat.descricao && (
                        <p className="text-xs text-zinc-400 mt-2 font-light line-clamp-2 leading-relaxed">
                          {cat.descricao}
                        </p>
                      )}
                      <p className="text-[11px] font-mono text-zinc-500 mt-3 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                        <span>{count} {count === 1 ? 'crítica catalogada' : 'críticas catalogadas'}</span>
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-zinc-900 gap-2">
                      <button
                        onClick={() => {
                          setStatusFilter('all');
                          setSearchTable(cat.nome);
                          setActiveView('criticas');
                        }}
                        className="text-[11px] font-mono uppercase text-zinc-400 hover:text-white border border-zinc-800 hover:border-zinc-600 px-2.5 py-1.5 transition-colors cursor-pointer"
                        title="Ver críticas desta categoria"
                      >
                        Ver críticas
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleEditCategoria(cat)}
                          className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition-colors cursor-pointer"
                          title="Editar categoria"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setCategoriaDeleteModal({ id: cat.id, nome: cat.nome, count })}
                          className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition-colors cursor-pointer"
                          title="Excluir categoria"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal de Confirmação de Exclusão */}
            <ModalConfirm
              isOpen={categoriaDeleteModal !== null}
              title={`Excluir Categoria: ${categoriaDeleteModal?.nome || ''}`}
              message={
                categoriaDeleteModal && categoriaDeleteModal.count > 0
                  ? `Atenção: Existem ${categoriaDeleteModal.count} crítica(s) associada(s) à categoria "${categoriaDeleteModal.nome}". Ao excluir, as críticas permanecerão intactas no acervo, mas a categoria será removida dos filtros e menus.`
                  : `Tem certeza que deseja excluir a categoria "${categoriaDeleteModal?.nome || ''}"? Esta ação não poderá ser desfeita.`
              }
              confirmText="Excluir Categoria"
              cancelText="Cancelar"
              onConfirm={handleConfirmDeleteCategoria}
              onCancel={() => setCategoriaDeleteModal(null)}
            />
          </div>
        )}

        {/* ==========================================================
            VIEW: SITES INTERESSANTES
           ========================================================== */}
        {activeView === 'sites-interessantes' && (
          <div className="space-y-8 max-w-5xl animate-in fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  Sites Interessantes
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Gerenciamento de referências e portais cênicos exibidos nas páginas de críticas (lateral no computador e rodapé no celular).
                </p>
              </div>

              {!siteFormOpen && (
                <button
                  id="btn-add-site-interessante"
                  onClick={handleOpenNewSite}
                  className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer self-start sm:self-auto"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>NOVO SITE</span>
                </button>
              )}
            </div>

            {/* Form if open */}
            {siteFormOpen && (
              <form onSubmit={handleSaveSite} className="bg-zinc-950 border border-zinc-800 p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between border-b border-zinc-850 pb-4">
                  <h3 className="font-serif text-lg sm:text-xl font-bold uppercase text-white">
                    {editingSiteId ? 'Editar Site Interessante' : 'Adicionar Novo Site Interessante'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => { setSiteFormOpen(false); setEditingSiteId(null); }}
                    className="text-xs font-mono text-zinc-400 hover:text-white uppercase cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                      Nome / Título do Site <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={siteFormData.titulo}
                      onChange={(e) => setSiteFormData({ ...siteFormData, titulo: e.target.value })}
                      placeholder="Ex: Revista Questão de Crítica"
                      className="w-full bg-black border border-zinc-800 p-3 text-white text-sm focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                      Link / URL <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={siteFormData.url}
                      onChange={(e) => setSiteFormData({ ...siteFormData, url: e.target.value })}
                      placeholder="https://exemplo.com.br"
                      className="w-full bg-black border border-zinc-800 p-3 text-white text-sm font-mono focus:border-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                    Descrição Curta (Opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={siteFormData.descricao}
                    onChange={(e) => setSiteFormData({ ...siteFormData, descricao: e.target.value })}
                    placeholder="Breve nota sobre o portal ou projeto..."
                    className="w-full bg-black border border-zinc-800 p-3 text-white text-sm focus:border-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
                  <div className="space-y-2">
                    <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                      Ordem de Exibição
                    </label>
                    <input
                      type="number"
                      value={siteFormData.ordem}
                      onChange={(e) => setSiteFormData({ ...siteFormData, ordem: parseInt(e.target.value, 10) || 0 })}
                      className="w-full sm:w-32 bg-black border border-zinc-800 p-3 text-white text-sm font-mono focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-3 pt-6">
                    <label className="flex items-center gap-2.5 cursor-pointer text-sm font-mono">
                      <input
                        type="checkbox"
                        checked={siteFormData.ativo}
                        onChange={(e) => setSiteFormData({ ...siteFormData, ativo: e.target.checked })}
                        className="w-4 h-4 bg-black border-zinc-700 text-white rounded focus:ring-0 focus:ring-offset-0 cursor-pointer"
                      />
                      <span className="text-zinc-200 uppercase tracking-wider text-xs">Exibir este site (Ativo)</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-850">
                  <button
                    type="button"
                    onClick={() => { setSiteFormOpen(false); setEditingSiteId(null); }}
                    className="px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-mono uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-white hover:bg-zinc-200 text-black text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    {editingSiteId ? 'Salvar Alterações' : 'Cadastrar Site'}
                  </button>
                </div>
              </form>
            )}

            {/* Sites List */}
            {sites.length === 0 ? (
              <div className="p-12 border border-zinc-900 bg-zinc-950 text-center space-y-4">
                <Globe className="w-12 h-12 text-zinc-600 mx-auto" />
                <h3 className="font-serif text-xl text-white font-bold uppercase">
                  Nenhum site cadastrado ainda
                </h3>
                <p className="text-zinc-400 text-xs sm:text-sm max-w-md mx-auto font-light leading-relaxed">
                  Conforme solicitado, a lista de sites interessantes inicia sem nenhum link cadastrado. Você pode começar a adicionar sites e referências teatrais clicando no botão abaixo.
                </p>
                <button
                  onClick={handleOpenNewSite}
                  className="mt-2 px-6 py-2.5 bg-white text-black font-semibold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors cursor-pointer"
                >
                  Adicionar Primeiro Site
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="text-xs font-mono text-zinc-400 uppercase tracking-wider">
                  {sites.length} {sites.length === 1 ? 'Site Cadastrado' : 'Sites Cadastrados'}
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {sites.map((site) => {
                    const faviconSrc = site.favicon || (site.url ? `https://www.google.com/s2/favicons?domain=${new URL(site.url.startsWith('http') ? site.url : `https://${site.url}`).hostname.replace(/^www\./i, '')}&sz=64` : '');
                    
                    return (
                    <div
                      key={site.id}
                      className="p-5 bg-zinc-950 border border-zinc-850 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors hover:border-zinc-700"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        {/* Favicon Icon */}
                        <div className="w-8 h-8 rounded bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0 mt-0.5 overflow-hidden p-1">
                          {faviconSrc ? (
                            <img
                              src={faviconSrc}
                              alt=""
                              className="w-5 h-5 object-contain rounded-sm"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.style.display = 'none';
                                const parent = target.parentElement;
                                if (parent && !parent.querySelector('svg')) {
                                  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                                  svg.setAttribute('class', 'w-4 h-4 text-zinc-500');
                                  svg.setAttribute('viewBox', '0 0 24 24');
                                  svg.setAttribute('fill', 'none');
                                  svg.setAttribute('stroke', 'currentColor');
                                  svg.setAttribute('stroke-width', '2');
                                  svg.innerHTML = '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>';
                                  parent.appendChild(svg);
                                }
                              }}
                            />
                          ) : (
                            <Globe className="w-4 h-4 text-zinc-500" />
                          )}
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2.5">
                            <h4 className="font-serif font-bold text-base text-white truncate">
                              {site.titulo}
                            </h4>
                            <span className={`px-2 py-0.5 text-[10px] uppercase font-mono tracking-wider border ${
                              site.ativo 
                                ? 'border-emerald-800 text-emerald-400 bg-emerald-950/40' 
                                : 'border-zinc-800 text-zinc-500 bg-zinc-900'
                            }`}>
                              {site.ativo ? 'Ativo' : 'Oculto'}
                            </span>
                          </div>
                          {site.descricao && (
                            <p className="text-xs text-zinc-400 line-clamp-1">
                              {site.descricao}
                            </p>
                          )}
                          <a
                            href={site.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-500 hover:text-white truncate transition-colors"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">{site.url}</span>
                          </a>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <button
                          onClick={() => handleToggleSiteAtivo(site)}
                          className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-mono uppercase tracking-wider border border-zinc-800 transition-colors cursor-pointer"
                          title={site.ativo ? 'Ocultar site' : 'Ativar site'}
                        >
                          {site.ativo ? 'Ocultar' : 'Ativar'}
                        </button>
                        <button
                          onClick={() => handleEditSite(site)}
                          className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-mono uppercase tracking-wider border border-zinc-800 transition-colors cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleRequestDeleteSite(site)}
                          className="p-1.5 bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-400 border border-zinc-800 hover:border-red-800 transition-colors cursor-pointer"
                          title="Excluir site"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )})}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==========================================================
            VIEW: PRÊMIO OLHARES DA CENA (GESTÃO DINÂMICA)
           ========================================================== */}
        {activeView === 'premios-olhares' && (
          <div className="space-y-8 max-w-6xl animate-in fade-in">
            {/* Header & Global Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[10px] font-mono uppercase tracking-wider mb-2">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <span>{premios.length} {premios.length === 1 ? 'Prêmio Catalogado' : 'Prêmios Catalogados'}</span>
                </div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  Prêmio Olhares da Cena
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Configure o título, link e imagem para cada um dos prêmios. Adicione novos prêmios ou exclua os que desejar.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  id="btn-admin-add-premio"
                  onClick={handleAddPremio}
                  className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-bold uppercase tracking-wider text-xs transition-colors flex items-center gap-2 cursor-pointer shadow-md shadow-amber-500/20"
                  title="Criar um novo prêmio"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Adicionar Prêmio</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/premio-olhares-da-cena')}
                  className="px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-mono uppercase tracking-wider transition-colors flex items-center gap-2 cursor-pointer"
                  title="Abrir página pública do prêmio"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ver no Site</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveAllPremios}
                  disabled={savingAllPremios}
                  className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {savingAllPremios ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>SALVANDO...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>SALVAR TODOS ({premios.length})</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* List of Award Slots */}
            <div className="space-y-6">
              {premios.map((premio, idx) => {
                const mode = premioImageMode[idx] || 'url';
                const isSavingThis = savingPremioIndex === idx;

                return (
                  <div
                    key={premio.id || `premio-slot-${idx}`}
                    id={`admin-premio-slot-${idx + 1}`}
                    className="p-6 bg-zinc-950 border border-zinc-850 hover:border-zinc-700 transition-all space-y-6"
                  >
                    {/* Slot Header Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-850 pb-4">
                      <div className="flex items-center gap-3">
                        <span className="px-3 py-1 bg-black border border-amber-500/40 text-amber-300 font-mono text-xs font-bold uppercase tracking-widest">
                          PRÊMIO
                        </span>
                        <h3 className="font-serif text-lg font-bold text-white uppercase">
                          {premio.titulo || 'Novo Prêmio'}
                        </h3>
                      </div>

                      <div className="flex items-center gap-3 sm:gap-4">
                        {/* Active toggle */}
                        <label className="flex items-center gap-2 text-xs font-mono cursor-pointer text-zinc-300">
                          <input
                            type="checkbox"
                            checked={premio.ativo}
                            onChange={(e) => handleUpdatePremioField(idx, 'ativo', e.target.checked)}
                            className="w-4 h-4 bg-black border-zinc-700 text-white rounded cursor-pointer"
                          />
                          <span>Exibir no Site</span>
                        </label>

                        {/* Save single slot */}
                        <button
                          type="button"
                          onClick={() => handleSaveSinglePremio(idx)}
                          disabled={isSavingThis}
                          className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 text-xs font-mono uppercase tracking-wider transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isSavingThis ? (
                            <Loader2 className="w-3 h-3 animate-spin text-amber-400" />
                          ) : (
                            <Check className="w-3 h-3 text-amber-400" />
                          )}
                          <span>{isSavingThis ? 'Salvando...' : 'Salvar este'}</span>
                        </button>

                        {/* Delete single slot */}
                        <button
                          type="button"
                          onClick={() => handleRequestDeletePremio(premio)}
                          className="p-1.5 bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-400 border border-zinc-800 hover:border-red-800 text-xs transition-colors cursor-pointer"
                          title="Excluir este prêmio"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inputs Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Left: Texts and Link */}
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                            Título / Categoria do Prêmio <span className="text-red-400">*</span>
                          </label>
                          <input
                            type="text"
                            value={premio.titulo}
                            onChange={(e) => handleUpdatePremioField(idx, 'titulo', e.target.value)}
                            placeholder="Ex: Melhor Espetáculo, Melhor Direção..."
                            className="w-full bg-black border border-zinc-800 p-2.5 text-white text-sm focus:border-amber-400 focus:outline-none"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                            Subtítulo / Categoria (Opcional)
                          </label>
                          <input
                            type="text"
                            value={premio.subtitulo || ''}
                            onChange={(e) => handleUpdatePremioField(idx, 'subtitulo', e.target.value)}
                            placeholder="Ex: Temporada 2025 • Vencedor Oficial"
                            className="w-full bg-black border border-zinc-800 p-2.5 text-white text-sm focus:border-amber-400 focus:outline-none"
                          />
                        </div>

                        {/* Multiple Links Manager */}
                        <div className="space-y-3 pt-2 border-t border-zinc-900">
                          <div className="flex items-center justify-between">
                            <label className="text-xs uppercase font-mono tracking-wider text-zinc-300 flex items-center gap-1.5">
                              <LinkIcon className="w-3.5 h-3.5 text-amber-400" />
                              <span>Links do Prêmio {((premio.links && premio.links.length > 0) ? premio.links : (premio.link ? [1] : [])).length > 0 ? `(${((premio.links && premio.links.length > 0) ? premio.links : [1]).length})` : ''}</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => handleAddLinkToPremio(idx)}
                              className="px-2.5 py-1 bg-zinc-900 hover:bg-amber-400 hover:text-black text-amber-400 border border-zinc-800 hover:border-amber-400 text-[10px] font-mono uppercase tracking-wider transition-colors flex items-center gap-1.5 cursor-pointer font-bold"
                            >
                              <PlusCircle className="w-3 h-3" />
                              <span>+ Adicionar Link</span>
                            </button>
                          </div>

                          <div className="space-y-2.5">
                            {(() => {
                              const currentLinks = (Array.isArray(premio.links) && premio.links.length > 0)
                                ? premio.links
                                : (premio.link ? [{ url: premio.link, titulo: '' }] : [{ url: '', titulo: '' }]);

                              return currentLinks.map((linkItem, linkIdx) => (
                                <div key={linkIdx} className="p-2.5 bg-black border border-zinc-850 hover:border-zinc-750 transition-colors space-y-2">
                                  <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                                    <span className="font-semibold text-amber-400 flex items-center gap-1">
                                      <span>Link {linkIdx + 1}</span>
                                      {linkIdx === 0 && (
                                        <span className="text-[9px] text-zinc-500 font-normal">(Principal)</span>
                                      )}
                                    </span>
                                    {currentLinks.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePremioLink(idx, linkIdx)}
                                        className="text-zinc-500 hover:text-red-400 flex items-center gap-1 text-[10px] cursor-pointer transition-colors"
                                        title="Remover este link"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Remover</span>
                                      </button>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                    <div className="sm:col-span-5">
                                      <input
                                        type="text"
                                        value={linkItem.titulo || ''}
                                        onChange={(e) => handleUpdatePremioLink(idx, linkIdx, 'titulo', e.target.value)}
                                        placeholder="Nome/Rótulo (ex: Crítica)"
                                        className="w-full bg-zinc-950 border border-zinc-800 p-2 text-white text-xs focus:border-amber-400 focus:outline-none"
                                      />
                                    </div>
                                    <div className="sm:col-span-7">
                                      <input
                                        type="text"
                                        value={linkItem.url}
                                        onChange={(e) => handleUpdatePremioLink(idx, linkIdx, 'url', e.target.value)}
                                        placeholder="URL (ex: /criticas/slug ou https://...)"
                                        className="w-full bg-zinc-950 border border-zinc-800 p-2 text-white text-xs font-mono focus:border-amber-400 focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                </div>
                              ));
                            })()}
                          </div>

                          <p className="text-[11px] font-mono text-zinc-500">
                            Adicione múltiplos links por prêmio (ex: críticas no site, matérias, vídeos do espetáculo, redes sociais).
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs uppercase font-mono tracking-wider text-zinc-300">
                            Descrição / Justificativa (Opcional)
                          </label>
                          <textarea
                            rows={2}
                            value={premio.descricao || ''}
                            onChange={(e) => handleUpdatePremioField(idx, 'descricao', e.target.value)}
                            placeholder="Breve texto sobre o espetáculo, indicação ou premiado..."
                            className="w-full bg-black border border-zinc-800 p-2.5 text-white text-sm focus:border-amber-400 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Right: Image Manager (URL or Upload) */}
                      <div className="space-y-3 bg-black/50 border border-zinc-850 p-4">
                        <div className="flex items-center justify-between">
                          <label className="text-xs uppercase font-mono tracking-wider text-zinc-300 flex items-center gap-2">
                            <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                            <span>Imagem do Prêmio</span>
                          </label>

                          {/* URL vs Upload Toggle */}
                          <div className="flex items-center border border-zinc-800 bg-black text-[10px] font-mono">
                            <button
                              type="button"
                              onClick={() => setPremioImageMode(prev => ({ ...prev, [idx]: 'url' }))}
                              className={`px-2.5 py-1 uppercase transition-colors cursor-pointer ${
                                mode === 'url' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              URL
                            </button>
                            <button
                              type="button"
                              onClick={() => setPremioImageMode(prev => ({ ...prev, [idx]: 'upload' }))}
                              className={`px-2.5 py-1 uppercase transition-colors cursor-pointer ${
                                mode === 'upload' ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              Upload
                            </button>
                          </div>
                        </div>

                        {/* Image input based on mode */}
                        {mode === 'url' ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={premio.imagem}
                              onChange={(e) => handleUpdatePremioField(idx, 'imagem', e.target.value)}
                              placeholder="https://exemplo.com/imagem.jpg"
                              className="w-full bg-black border border-zinc-800 p-2 text-white text-xs font-mono focus:border-amber-400 focus:outline-none"
                            />
                            <p className="text-[10px] font-mono text-zinc-500">
                              Cole a URL direta da imagem (JPG, PNG, WebP).
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <label className="flex flex-col items-center justify-center border border-dashed border-zinc-700 hover:border-amber-400 p-4 bg-zinc-950 cursor-pointer transition-colors text-center">
                              <Upload className="w-5 h-5 text-zinc-400 mb-1" />
                              <span className="text-xs text-zinc-300 font-mono">Clique para selecionar imagem</span>
                              <span className="text-[10px] text-zinc-500 font-mono mt-0.5">PNG, JPG, WebP até 5MB</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handlePremioFileUpload(idx, e)}
                                className="hidden"
                              />
                            </label>
                          </div>
                        )}

                        {/* Preview Box */}
                        <div className="relative aspect-video w-full bg-zinc-900 border border-zinc-800 overflow-hidden flex items-center justify-center">
                          {premio.imagem ? (
                            <>
                              <img
                                src={premio.imagem}
                                alt={premio.titulo}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => handleUpdatePremioField(idx, 'imagem', '')}
                                className="absolute top-2 right-2 p-1.5 bg-black/80 hover:bg-red-950 text-zinc-400 hover:text-red-400 border border-zinc-700 text-xs transition-colors cursor-pointer"
                                title="Remover imagem"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <div className="text-center p-4 text-zinc-600">
                              <ImageIcon className="w-8 h-8 mx-auto mb-1 stroke-[1.2] text-zinc-700" />
                              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                                Sem imagem adicionada
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Add New Award Card / Button at bottom of list */}
              <button
                type="button"
                id="btn-admin-add-premio-bottom"
                onClick={handleAddPremio}
                className="w-full py-5 border border-dashed border-zinc-800 hover:border-amber-400/80 hover:bg-amber-500/5 text-zinc-400 hover:text-amber-300 font-mono text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 cursor-pointer group"
              >
                <PlusCircle className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
                <span>+ Adicionar Novo Prêmio</span>
              </button>
            </div>

            {/* Bottom Save All Banner */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-6 bg-zinc-950 border border-zinc-800">
              <div>
                <h4 className="font-serif text-base font-bold text-white uppercase">
                  Pronto para salvar os {premios.length} prêmios?
                </h4>
                <p className="text-xs font-mono text-zinc-400">
                  Clique para sincronizar todas as informações e imagens com o banco de dados.
                </p>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleAddPremio}
                  className="flex-1 sm:flex-none px-4 py-3 bg-zinc-900 hover:bg-zinc-800 text-amber-400 border border-zinc-800 font-mono text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Adicionar Mais Um</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveAllPremios}
                  disabled={savingAllPremios}
                  className="flex-1 sm:flex-none px-6 py-3 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {savingAllPremios ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>SALVANDO...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>SALVAR TODOS ({premios.length})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==========================================================
            VIEW: MÍDIA / IMAGENS
           ========================================================== */}
        {activeView === 'midia' && (
          <div className="space-y-6 max-w-5xl animate-in fade-in">
            <div className="border-b border-zinc-850 pb-6">
              <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                Galeria de Mídia e Imagens de Cena
              </h1>
              <p className="text-xs font-mono text-zinc-400 mt-1">
                Imagens cadastradas no acervo do Olhares da Cena.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {criticas.map(c => (
                <div key={c.id} className="border border-zinc-850 bg-zinc-950 overflow-hidden space-y-1.5 p-2">
                  <img
                    src={c.imagemPrincipal}
                    alt={c.titulo}
                    className="w-full h-32 object-cover grayscale hover:grayscale-0 transition-all duration-300"
                  />
                  <p className="text-[10px] font-mono text-zinc-300 truncate uppercase font-semibold">
                    {c.titulo}
                  </p>
                  <p className="text-[9px] font-mono text-zinc-500 truncate">
                    {c.cidade || 'RS'} • {c.categoria}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==========================================================
            VIEW: HOME SETTINGS
           ========================================================== */}
        {activeView === 'home-settings' && (
          <form onSubmit={handleSaveHomeSettings} className="space-y-8 max-w-5xl animate-in fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-850 pb-6">
              <div>
                <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                  Página Inicial
                </h1>
                <p className="text-xs font-mono text-zinc-400 mt-1">
                  Personalize o banner principal e o manifesto editorial do portal.
                </p>
              </div>
              <div className="flex items-center gap-4">
                {saveSuccessMessage && (
                  <span className="text-xs font-mono text-emerald-400 flex items-center gap-1.5 animate-in fade-in">
                    <CheckCircle className="w-4 h-4" /> {saveSuccessMessage}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-6 py-2.5 bg-white text-black font-bold uppercase tracking-widest text-xs hover:bg-zinc-200 transition-colors disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? 'SALVANDO...' : 'SALVAR ALTERAÇÕES'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-zinc-950 border border-zinc-850 p-6 space-y-6">
                  <h3 className="font-mono text-xs uppercase tracking-[0.2em] text-white border-b border-zinc-900 pb-3">
                    Manifesto Editorial
                  </h3>
                  
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-2">
                      Texto do Manifesto (Citação)
                    </label>
                    <textarea
                      required
                      value={homeSettingsFormData.manifestoText}
                      onChange={(e) => setHomeSettingsFormData(prev => ({ ...prev, manifestoText: e.target.value }))}
                      placeholder="Ex: Olhares da Cena é um espaço de crítica, reflexão e memória..."
                      className="w-full h-32 bg-zinc-900 border border-zinc-800 text-white p-4 font-serif text-lg focus:border-white focus:outline-none resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-2">
                      Assinatura / Legenda
                    </label>
                    <input
                      type="text"
                      required
                      value={homeSettingsFormData.manifestoCaption}
                      onChange={(e) => setHomeSettingsFormData(prev => ({ ...prev, manifestoCaption: e.target.value }))}
                      placeholder="Ex: Olhares da Cena • Arquivo Crítico"
                      className="w-full bg-zinc-900 border border-zinc-800 text-white p-3 font-mono text-xs focus:border-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-zinc-950 border border-zinc-850 p-6 space-y-6">
                  <h3 className="font-mono text-xs uppercase tracking-[0.2em] text-white border-b border-zinc-900 pb-3">
                    Imagem de Destaque (Banner)
                  </h3>
                  <div className="space-y-4">
                    {homeSettingsFormData.heroImageUrl && (
                      <div className="relative bg-black border border-zinc-800 overflow-hidden group flex items-center justify-center p-2">
                        <img 
                          src={homeSettingsFormData.heroImageUrl} 
                          alt="Banner Preview" 
                          className="w-full h-auto max-h-48 object-contain"
                        />
                      </div>
                    )}
                    <ImageUploadManager
                      label="Banner da Página Inicial"
                      value={homeSettingsFormData.heroImageUrl}
                      onChange={(url) => setHomeSettingsFormData(prev => ({ ...prev, heroImageUrl: url }))}
                      helperText="Escolha a imagem que será exibida no topo da página inicial."
                    />
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* ==========================================================
            VIEW: CONFIGURAÇÕES
           ========================================================== */}
        {activeView === 'configuracoes' && (
          <div className="space-y-8 max-w-4xl animate-in fade-in">
            <div className="border-b border-zinc-850 pb-6">
              <h1 className="font-serif text-3xl font-bold uppercase text-white tracking-tight">
                Configurações do Sistema
              </h1>
              <p className="text-xs font-mono text-zinc-400 mt-1">
                Status da infraestrutura, persistência de dados e sessão editorial.
              </p>
            </div>

            <div className="p-6 bg-zinc-950 border border-zinc-850 space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
                <div className="flex items-center gap-3">
                  <Database className="w-5 h-5 text-emerald-400" />
                  <div>
                    <h3 className="font-mono text-sm uppercase text-white font-bold">
                      Banco de Dados & Nuvem
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Conexão com a base de dados em nuvem do portal.
                    </p>
                  </div>
                </div>

                <span className="px-3 py-1 bg-emerald-950/60 border border-emerald-800 text-emerald-300 text-[10px] uppercase font-mono font-bold">
                  CONECTADO
                </span>
              </div>

              <div className="space-y-3 text-xs font-mono text-zinc-300">
                <div className="flex justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-500">Servidor / Portal:</span>
                  <span className="text-white">olhares-e28d7</span>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-500">Status do Banco de Dados:</span>
                  <span className="text-emerald-400">Produção Ativa (Sincronizado)</span>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-500">Usuário Conectado:</span>
                  <span className="text-white">{currentUser.email}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-900">
                  <span className="text-zinc-500">Armazenamento Local (Cache):</span>
                  <span className="text-emerald-400">Ativo para respostas ultrarrápidas</span>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-900 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs uppercase font-mono text-white font-semibold">
                    Sincronizar Dados Iniciais
                  </h4>
                  <p className="text-[11px] text-zinc-500 font-light">
                    Carrega ou restaura as críticas de exemplo de referência caso o banco esteja vazio.
                  </p>
                </div>
                <button
                  onClick={handleSeedData}
                  className="px-4 py-2 bg-zinc-900 hover:bg-white hover:text-black border border-zinc-700 text-white font-mono text-xs uppercase cursor-pointer transition-colors"
                >
                  Sincronizar Banco de Dados
                </button>
              </div>
            </div>

            {/* View Counter Management Card */}
            <div className="p-6 bg-zinc-950 border border-zinc-850 space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
                <div className="flex items-center gap-3">
                  <Eye className="w-5 h-5 text-amber-400" />
                  <div>
                    <h3 className="font-mono text-sm uppercase text-white font-bold">
                      Contador de Visualizações do Site
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Métrica oficial exibida na página inicial do portal Olhares da Cena.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span className="text-[10px] uppercase font-mono text-emerald-400 font-bold">
                    Ao Vivo
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-zinc-900/60 border border-zinc-800 space-y-1">
                  <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-400">
                    Contagem Atual Registrada
                  </span>
                  <p className="font-serif text-3xl font-bold text-white">
                    {siteStats.totalViews.toLocaleString('pt-BR')}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-500">
                    Sincronizado via Cloud Firestore
                  </p>
                </div>

                <div className="p-4 bg-zinc-900/60 border border-zinc-800 space-y-1">
                  <span className="text-[10px] uppercase font-mono tracking-widest text-zinc-400">
                    Último Registro
                  </span>
                  <p className="font-mono text-xs text-zinc-300 pt-2">
                    {siteStats.lastViewAt ? new Date(siteStats.lastViewAt).toLocaleString('pt-BR') : 'Sem registros'}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-500">
                    Incrementado automaticamente a cada visita
                  </p>
                </div>
              </div>

              <form onSubmit={handleUpdateViewsCount} className="pt-4 border-t border-zinc-900 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-[10px] font-mono text-zinc-400 uppercase tracking-widest">
                    Ajustar / Redefinir Total de Visualizações Reais
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomViewCountInput('1');
                      updateSiteTotalViews(1).then(() => {
                        showNotification('Contador redefinido para 1 (visita deste dispositivo)!');
                      });
                    }}
                    className="text-[10px] font-mono text-amber-400 hover:text-amber-300 underline cursor-pointer"
                  >
                    Redefinir para 1 (visita atual)
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="number"
                    min="0"
                    value={customViewCountInput}
                    onChange={(e) => setCustomViewCountInput(e.target.value)}
                    className="flex-1 bg-zinc-900 border border-zinc-800 text-white p-2.5 font-mono text-sm focus:border-white focus:outline-none"
                    placeholder="Ex: 1"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-white text-black font-bold uppercase tracking-wider text-xs hover:bg-zinc-200 transition-colors cursor-pointer"
                  >
                    Salvar Número Real
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500 font-light">
                  A contagem é protegida por filtro de dispositivo único: visitas repetidas e atualizações de página pelo mesmo aparelho não aumentam a métrica.
                </p>
              </form>
            </div>
          </div>
        )}

          </div>
        </main>

        {/* Admin Bottom Footer Credit Bar */}
        <footer id="admin-footer" className="border-t border-zinc-900 bg-zinc-950 py-6 px-4 sm:px-8 text-xs text-zinc-400 mt-auto">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span>© {new Date().getFullYear()} Olhares da Cena — Painel Administrativo</span>
              <span className="hidden sm:inline text-zinc-700">•</span>
              <a
                id="admin-footer-author-credit"
                href="https://bwwebdesign.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-zinc-400 hover:text-white transition-all group"
              >
                <span>Produzido por</span>
                <span className="font-semibold text-amber-400 hover:text-amber-300 transition-colors underline decoration-amber-400/50 hover:decoration-amber-300 underline-offset-4 tracking-wide">
                  BW Bernardo Web Design
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-amber-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </a>
            </div>
            <span className="text-[11px] text-zinc-400 font-mono">v2.5 • Produção Editorial</span>
          </div>
        </footer>
      </div>

      {/* Delete Confirmation Modal for Critica */}
      <ModalConfirm
        isOpen={deleteModalOpen}
        title="Excluir Crítica"
        message={`Tem certeza que deseja excluir permanentemente a crítica "${criticaToDelete?.titulo}"? Esta ação removerá o artigo do banco de dados e do portal público.`}
        confirmText="Sim, Excluir Crítica"
        cancelText="Cancelar"
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteModalOpen(false);
          setCriticaToDelete(null);
        }}
      />

      {/* Delete Confirmation Modal for Pagina */}
      <ModalConfirm
        isOpen={deletePaginaModalOpen}
        title="Excluir Página"
        message={`Tem certeza que deseja excluir permanentemente a página "${paginaToDelete?.titulo}"? Esta ação removerá a página do banco de dados e do portal público.`}
        confirmText="Sim, Excluir Página"
        cancelText="Cancelar"
        onConfirm={handleConfirmDeletePagina}
        onCancel={() => {
          setDeletePaginaModalOpen(false);
          setPaginaToDelete(null);
        }}
      />

      {/* Delete Confirmation Modal for Site Interessante */}
      <ModalConfirm
        isOpen={deleteSiteModalOpen}
        title="Excluir Site Interessante"
        message={`Tem certeza que deseja remover o site "${siteToDelete?.titulo}"? Ele deixará de ser exibido na lista de referências do site.`}
        confirmText="Sim, Excluir Site"
        cancelText="Cancelar"
        onConfirm={handleConfirmDeleteSite}
        onCancel={() => {
          setDeleteSiteModalOpen(false);
          setSiteToDelete(null);
        }}
      />

      {/* Delete Confirmation Modal for Premio Olhares */}
      <ModalConfirm
        isOpen={deletePremioModalOpen}
        title="Excluir Prêmio"
        message={`Tem certeza que deseja remover o prêmio "${premioToDelete?.titulo || 'selecionado'}"? Ele deixará de ser exibido na lista de prêmios.`}
        confirmText="Sim, Excluir Prêmio"
        cancelText="Cancelar"
        onConfirm={handleConfirmDeletePremio}
        onCancel={() => {
          setDeletePremioModalOpen(false);
          setPremioToDelete(null);
        }}
      />

    </div>
  );
};
