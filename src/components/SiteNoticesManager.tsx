import React, { useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Cloud,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  OctagonAlert,
  Info,
  Pencil,
  Trash2,
  Power,
  Eye,
  X,
  CalendarClock,
  ExternalLink,
} from 'lucide-react';
import { SiteNotice, SiteNoticeSeverity, UserSession } from '../types';
import { api } from '../api';
import { FIRESTORE_DATABASE_ID } from '../firebaseConfig';
import { GlobalSiteNoticeBanner } from './GlobalSiteNoticeBanner';
import {
  SITE_NOTICE_SEVERITY_META,
  getSiteNoticeScheduleState,
  isSiteNoticeCurrentlyActive,
  sanitizeSiteNoticeUrl,
  sortSiteNotices,
} from '../utils/siteNotice';

interface SiteNoticesManagerProps {
  currentUser?: UserSession | null;
}

interface NoticeFormState {
  id?: string;
  createdAt?: string;
  title: string;
  message: string;
  severity: SiteNoticeSeverity;
  enabled: boolean;
  dismissible: boolean;
  priority: number;
  linkLabel: string;
  linkUrl: string;
  startsAt: string;
  endsAt: string;
}

const EMPTY_FORM: NoticeFormState = {
  title: '',
  message: '',
  severity: 'info',
  enabled: true,
  dismissible: true,
  priority: 100,
  linkLabel: '',
  linkUrl: '',
  startsAt: '',
  endsAt: '',
};

function toDateTimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromDateTimeLocalValue(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString();
}

const SEVERITY_ICON: Record<SiteNoticeSeverity, React.ComponentType<{ className?: string }>> = {
  info: Info,
  warning: AlertTriangle,
  critical: OctagonAlert,
  success: CheckCircle2,
};

const SEVERITY_TEXT_COLOR: Record<SiteNoticeSeverity, string> = {
  info: 'text-sky-700 dark:text-sky-300',
  warning: 'text-amber-700 dark:text-amber-300',
  critical: 'text-rose-700 dark:text-rose-300',
  success: 'text-emerald-700 dark:text-emerald-300',
};

export const SiteNoticesManager: React.FC<SiteNoticesManagerProps> = ({ currentUser }) => {
  const [notices, setNotices] = useState<SiteNotice[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'scheduled' | 'inactive'>('all');

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [formState, setFormState] = useState<NoticeFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setFeedback({ message, type });
    setTimeout(() => {
      setFeedback(prev => (prev?.message === message ? null : prev));
    }, 5000);
  };

  const loadNotices = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await api.getSiteNotices(true);
      setNotices(sortSiteNotices(list));
      setLastSyncTime(new Date().toLocaleTimeString('pt-BR'));
    } catch (err: any) {
      const msg = err?.message || 'Erro ao carregar avisos globais do Firebase.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotices();

    let unsub: (() => void) | undefined;
    try {
      unsub = api.subscribeSiteNotices(
        cloudList => {
          setNotices(sortSiteNotices(cloudList));
          setLastSyncTime(new Date().toLocaleTimeString('pt-BR'));
          setLoading(false);
        },
        err => {
          console.warn('SiteNotices real-time subscription notice:', err);
        }
      );
    } catch {
      // Non-fatal in unit tests / offline contexts
    }

    return () => {
      if (typeof unsub === 'function') {
        try {
          unsub();
        } catch {
          // Ignore unsubscribe errors
        }
      }
    };
  }, []);

  const stats = useMemo(() => {
    const now = new Date();
    let active = 0;
    let scheduled = 0;
    let inactive = 0;

    for (const notice of notices) {
      const state = getSiteNoticeScheduleState(notice, now);
      if (state === 'active') active++;
      else if (state === 'scheduled') scheduled++;
      else inactive++;
    }

    return {
      total: notices.length,
      active,
      scheduled,
      inactive,
    };
  }, [notices]);

  const activePreviewList = useMemo(() => {
    const now = new Date();
    return sortSiteNotices(notices).filter(n => isSiteNoticeCurrentlyActive(n, now));
  }, [notices]);

  const filteredNotices = useMemo(() => {
    const now = new Date();
    const q = searchQuery.trim().toLowerCase();

    return notices.filter(notice => {
      const matchesSearch =
        !q ||
        notice.title.toLowerCase().includes(q) ||
        notice.message.toLowerCase().includes(q) ||
        notice.updatedBy.toLowerCase().includes(q);

      const state = getSiteNoticeScheduleState(notice, now);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && state === 'active') ||
        (statusFilter === 'scheduled' && state === 'scheduled') ||
        (statusFilter === 'inactive' && (state === 'inactive' || state === 'expired'));

      return matchesSearch && matchesStatus;
    });
  }, [notices, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setFormState(EMPTY_FORM);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (notice: SiteNotice) => {
    setFormState({
      id: notice.id,
      createdAt: notice.createdAt,
      title: notice.title,
      message: notice.message,
      severity: notice.severity,
      enabled: notice.enabled,
      dismissible: notice.dismissible,
      priority: notice.priority,
      linkLabel: notice.linkLabel || '',
      linkUrl: notice.linkUrl || '',
      startsAt: toDateTimeLocalValue(notice.startsAt),
      endsAt: toDateTimeLocalValue(notice.endsAt),
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const title = formState.title.trim();
    const message = formState.message.trim();
    if (!title) {
      setFormError('Informe um título para o aviso global.');
      return;
    }
    if (!message) {
      setFormError('Informe a mensagem do aviso global.');
      return;
    }

    if (formState.linkUrl.trim() && !sanitizeSiteNoticeUrl(formState.linkUrl)) {
      setFormError('URL do link inválida. Use https://, http:// ou uma rota interna começando com #/.');
      return;
    }

    const startsIso = fromDateTimeLocalValue(formState.startsAt);
    const endsIso = fromDateTimeLocalValue(formState.endsAt);
    if (startsIso && endsIso && Date.parse(startsIso) > Date.parse(endsIso)) {
      setFormError('A data de início deve ser anterior à data de término.');
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await api.saveSiteNotice(
        {
          id: formState.id,
          createdAt: formState.createdAt,
          title,
          message,
          severity: formState.severity,
          enabled: formState.enabled,
          dismissible: formState.dismissible,
          priority: Number(formState.priority) || 0,
          linkLabel: formState.linkLabel.trim() || undefined,
          linkUrl: formState.linkUrl.trim() || undefined,
          startsAt: startsIso || undefined,
          endsAt: endsIso || undefined,
        },
        currentUser
      );

      setNotices(prev =>
        sortSiteNotices([saved, ...prev.filter(item => item.id !== saved.id)])
      );
      setIsModalOpen(false);
      setFormState(EMPTY_FORM);
      showToast(
        formState.id
          ? `Aviso global "${saved.title}" atualizado no Firebase.`
          : `Aviso global "${saved.title}" publicado no Firebase.`,
        'success'
      );
    } catch (err: any) {
      setFormError(err?.message || 'Não foi possível salvar o aviso global.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleEnabled = async (notice: SiteNotice) => {
    setBusyNoticeId(notice.id);
    try {
      const updated = await api.saveSiteNotice(
        {
          ...notice,
          enabled: !notice.enabled,
        },
        currentUser
      );
      setNotices(prev => sortSiteNotices(prev.map(item => (item.id === updated.id ? updated : item))));
      showToast(
        `Aviso "${updated.title}" ${updated.enabled ? 'ativado' : 'desativado'} em todas as páginas da wiki.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Erro ao alterar status do aviso.', 'error');
    } finally {
      setBusyNoticeId(null);
    }
  };

  const handleConfirmDelete = async (notice: SiteNotice) => {
    setBusyNoticeId(notice.id);
    try {
      await api.deleteSiteNotice(notice.id, currentUser);
      setNotices(prev => prev.filter(item => item.id !== notice.id));
      setConfirmDeleteId(null);
      showToast(`Aviso global "${notice.title}" removido do Firebase.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao excluir aviso global.', 'error');
    } finally {
      setBusyNoticeId(null);
    }
  };

  const modalPreviewNotice: SiteNotice = {
    id: formState.id || 'preview_notice',
    title: formState.title.trim() || 'Título do Aviso Global',
    message: formState.message.trim() || 'Pré-visualização do comunicado que será exibido no topo da wiki.',
    severity: formState.severity,
    enabled: true,
    dismissible: formState.dismissible,
    linkLabel: formState.linkLabel.trim() || undefined,
    linkUrl: sanitizeSiteNoticeUrl(formState.linkUrl) || undefined,
    priority: Number(formState.priority) || 100,
    updatedBy: currentUser?.username || 'Administrador',
    updatedByUid: currentUser?.id || 'preview',
    createdAt: formState.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return (
    <div data-testid="sitenotices-manager" className="space-y-6">
      {/* Header & Summary Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Avisos Globais (SiteNotice)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Configure banners institucionais exibidos no topo de todas as páginas da wiki para leitores, editores e administradores.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openCreateModal}
              data-testid="create-sitenotice-btn"
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Novo Aviso Global</span>
            </button>

            <button
              type="button"
              onClick={loadNotices}
              disabled={loading}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* Firestore Metadata Strip */}
        <div className="mt-3.5 p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
            <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span className="font-semibold">Coleção Firestore:</span>
            <code className="text-[11px] font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
              /site_notices
            </code>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono hidden sm:inline">
              ({FIRESTORE_DATABASE_ID})
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
            <span>
              Operador: <strong>{currentUser?.username || 'Administrador'}</strong>
            </span>
            {lastSyncTime && (
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Sinc: {lastSyncTime}
              </span>
            )}
          </div>
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total cadastrados</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {stats.total}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Ativos no topo</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {stats.active}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Agendados</div>
            <div className="text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-0.5">
              {stats.scheduled}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Inativos / expirados</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
              {stats.inactive}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div
          role="status"
          className={`p-3 rounded text-xs flex items-center justify-between border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
              : feedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
              : 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-100'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar mensagem"
            className="text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Live Preview of Currently Active Banners */}
      {activePreviewList.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Pré-visualização ao vivo (exibida para todos os usuários no topo da wiki)</span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {activePreviewList.length} ativo(s)
            </span>
          </div>
          <GlobalSiteNoticeBanner previewNotices={activePreviewList} />
        </div>
      )}

      {/* Search & Status Filter */}
      <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filtrar por título, mensagem ou administrador..."
            aria-label="Filtrar avisos globais"
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="sitenotice-status-filter" className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Situação:
          </label>
          <select
            id="sitenotice-status-filter"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
          >
            <option value="all">Todos</option>
            <option value="active">Ativos agora</option>
            <option value="scheduled">Agendados</option>
            <option value="inactive">Inativos / Expirados</option>
          </select>
        </div>
      </div>

      {/* Notices Ledger */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {loadError ? (
          <div className="p-8 text-center space-y-3 text-xs">
            <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" aria-hidden="true" />
            <p className="font-semibold text-slate-800 dark:text-slate-100">{loadError}</p>
            <button
              type="button"
              onClick={loadNotices}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : loading && notices.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Carregando avisos globais do Cloud Firestore...
          </div>
        ) : filteredNotices.length === 0 ? (
          <div className="p-8 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
            <Megaphone className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Nenhum aviso global configurado
            </p>
            <p>
              Crie um novo aviso global para comunicar manutenções, eleições comunitárias ou diretrizes em todas as páginas.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredNotices.map(notice => {
              const SeverityIcon = SEVERITY_ICON[notice.severity] || Info;
              const severityMeta = SITE_NOTICE_SEVERITY_META[notice.severity] || SITE_NOTICE_SEVERITY_META.info;
              const scheduleState = getSiteNoticeScheduleState(notice);
              const isBusy = busyNoticeId === notice.id;
              const isConfirmingDelete = confirmDeleteId === notice.id;

              const statusLabel =
                scheduleState === 'active'
                  ? 'Ativo no topo'
                  : scheduleState === 'scheduled'
                  ? 'Agendado'
                  : scheduleState === 'expired'
                  ? 'Expirado'
                  : 'Desativado';

              const statusColor =
                scheduleState === 'active'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : scheduleState === 'scheduled'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400';

              return (
                <div
                  key={notice.id}
                  data-testid={`sitenotice-row-${notice.id}`}
                  className="p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`inline-flex items-center gap-1 font-semibold ${SEVERITY_TEXT_COLOR[notice.severity]}`}>
                        <SeverityIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{severityMeta.label}</span>
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        Prioridade {notice.priority}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {notice.dismissible ? 'Dispensável pelo leitor' : 'Fixo (não dispensável)'}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {notice.title}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                      {notice.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        Atualizado por <strong className="text-slate-700 dark:text-slate-200">{notice.updatedBy}</strong>
                      </span>
                      <span className="font-mono tabular-nums">
                        {new Date(notice.updatedAt).toLocaleString('pt-BR')}
                      </span>
                      {notice.linkUrl && (
                        <span className="inline-flex items-center gap-1 font-mono text-blue-700 dark:text-blue-400">
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          <span>{notice.linkLabel ? `${notice.linkLabel} (${notice.linkUrl})` : notice.linkUrl}</span>
                        </span>
                      )}
                      {(notice.startsAt || notice.endsAt) && (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <CalendarClock className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {notice.startsAt ? `De ${new Date(notice.startsAt).toLocaleString('pt-BR')}` : ''}
                            {notice.startsAt && notice.endsAt ? ' ' : ''}
                            {notice.endsAt ? `Até ${new Date(notice.endsAt).toLocaleString('pt-BR')}` : ''}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleEnabled(notice)}
                      data-testid={`toggle-sitenotice-${notice.id}`}
                      className={`px-2.5 py-1.5 rounded text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                        notice.enabled
                          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{notice.enabled ? 'Desativar' : 'Ativar'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(notice)}
                      data-testid={`edit-sitenotice-${notice.id}`}
                      className="px-2.5 py-1.5 rounded text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Editar</span>
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleConfirmDelete(notice)}
                          data-testid={`confirm-delete-sitenotice-${notice.id}`}
                          className="px-2.5 py-1.5 rounded text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(notice.id)}
                        data-testid={`delete-sitenotice-${notice.id}`}
                        className="px-2.5 py-1.5 rounded text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Excluir</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sitenotice-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
        >
          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xl max-w-2xl w-full overflow-hidden my-6">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/70">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h3 id="sitenotice-modal-title" className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {formState.id ? 'Editar Aviso Global (SiteNotice)' : 'Criar Novo Aviso Global (SiteNotice)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Fechar janela"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveNotice} className="p-5 space-y-4 text-xs">
              {formError && (
                <div
                  role="alert"
                  className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Live Preview inside Modal */}
              <div className="border border-slate-200 dark:border-slate-800 rounded overflow-hidden">
                <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  Pré-visualização do banner no topo das páginas
                </div>
                <GlobalSiteNoticeBanner previewNotices={[modalPreviewNotice]} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="sn-title" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Título do Aviso <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="sn-title"
                    type="text"
                    required
                    maxLength={160}
                    value={formState.title}
                    onChange={e => setFormState(prev => ({ ...prev, title: e.target.value }))}
                    placeholder="Ex: Janela de Manutenção Programada"
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="sn-severity" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nível / Tom
                  </label>
                  <select
                    id="sn-severity"
                    value={formState.severity}
                    onChange={e => setFormState(prev => ({ ...prev, severity: e.target.value as SiteNoticeSeverity }))}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 text-slate-900 dark:text-slate-100 outline-none cursor-pointer"
                  >
                    <option value="info">Informativo (Azul)</option>
                    <option value="warning">Alerta Comunitário (Âmbar)</option>
                    <option value="critical">Crítico / Manutenção (Vermelho)</option>
                    <option value="success">Comunicado Positivo (Verde)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="sn-message" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mensagem Global <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="sn-message"
                  rows={3}
                  required
                  maxLength={1000}
                  value={formState.message}
                  onChange={e => setFormState(prev => ({ ...prev, message: e.target.value }))}
                  placeholder="Descreva o comunicado que aparecerá no topo de todas as páginas..."
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="sn-link-label" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Texto do Link (opcional)
                  </label>
                  <input
                    id="sn-link-label"
                    type="text"
                    maxLength={80}
                    value={formState.linkLabel}
                    onChange={e => setFormState(prev => ({ ...prev, linkLabel: e.target.value }))}
                    placeholder="Ex: Ler política completa"
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="sn-link-url" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    URL de Destino (https:// ou rota #/...)
                  </label>
                  <input
                    id="sn-link-url"
                    type="text"
                    maxLength={500}
                    value={formState.linkUrl}
                    onChange={e => setFormState(prev => ({ ...prev, linkUrl: e.target.value }))}
                    placeholder="Ex: #/wiki/MediaWiki ou https://wazzimagiygg.com"
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="sn-priority" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prioridade (0–1000)
                  </label>
                  <input
                    id="sn-priority"
                    type="number"
                    min={0}
                    max={1000}
                    value={formState.priority}
                    onChange={e => setFormState(prev => ({ ...prev, priority: Number(e.target.value) }))}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="sn-starts-at" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Início Programado (opcional)
                  </label>
                  <input
                    id="sn-starts-at"
                    type="datetime-local"
                    value={formState.startsAt}
                    onChange={e => setFormState(prev => ({ ...prev, startsAt: e.target.value }))}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="sn-ends-at" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Término Programado (opcional)
                  </label>
                  <input
                    id="sn-ends-at"
                    type="datetime-local"
                    value={formState.endsAt}
                    onChange={e => setFormState(prev => ({ ...prev, endsAt: e.target.value }))}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200 font-medium">
                  <input
                    type="checkbox"
                    checked={formState.enabled}
                    onChange={e => setFormState(prev => ({ ...prev, enabled: e.target.checked }))}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Exibir aviso globalmente (Ativo)</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200 font-medium">
                  <input
                    type="checkbox"
                    checked={formState.dismissible}
                    onChange={e => setFormState(prev => ({ ...prev, dismissible: e.target.checked }))}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Permitir que usuários dispensem o banner</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="submit-sitenotice-btn"
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isSubmitting ? 'Salvando...' : formState.id ? 'Salvar Alterações' : 'Publicar Aviso Global'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
