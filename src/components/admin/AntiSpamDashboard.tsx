import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldBan,
  Save,
  RefreshCw,
  Trash2,
  Play,
  AlertTriangle,
  CheckCircle2,
  Link2Off,
  Clock,
  Lock,
  Search,
} from 'lucide-react';
import { UserSession } from '../../types';
import { useExtensions } from '../../context/ExtensionsContext';
import { api } from '../../api';
import { auth, hasBureaucratPrivileges } from '../../firebase';
import {
  analyzeSpamContent,
  AntiSpamPolicy,
  BUILTIN_MALICIOUS_DOMAINS,
  BUILTIN_URL_SHORTENERS,
  normalizeDomainToken,
  resolveThresholdForSensitivity,
  SpamAnalysisResult,
  SpamCheckContext,
  SpamSensitivity,
} from '../../utils/antiSpamEngine';
import {
  buildSpamBlacklistConfigParams,
  getAntiSpamPolicyFromExtensions,
  SpamIncidentRecord,
} from '../../extensions/antiSpamExtension';
import { RegulatoryDecisionNotice } from './RegulatoryDecisionNotice';

interface AntiSpamDashboardProps {
  currentUser: UserSession | null;
}

const CONTEXT_LABELS: Record<SpamCheckContext, string> = {
  article_edit: 'Edição de Artigo',
  article_create: 'Criação de Artigo',
  chat_message: 'Chat Comunitário',
  talk_post: 'Página de Discussão',
  article_rating: 'Avaliação de Artigo',
  unblock_appeal: 'Pedido de Desbloqueio',
  user_page_edit: 'Página de Usuário',
};

export const AntiSpamDashboard: React.FC<AntiSpamDashboardProps> = ({ currentUser }) => {
  const { extensions, saveExtension } = useExtensions();
  const canManage =
    hasBureaucratPrivileges(currentUser, auth.currentUser?.email) && Boolean(auth.currentUser);

  const resolvedPolicy = useMemo(() => getAntiSpamPolicyFromExtensions(extensions), [extensions]);

  const [policy, setPolicy] = useState<AntiSpamPolicy>(resolvedPolicy);
  const [domainsText, setDomainsText] = useState<string>(
    resolvedPolicy.customBlockedDomains.join(', ')
  );
  const [keywordsText, setKeywordsText] = useState<string>(
    resolvedPolicy.customBlockedKeywords.join(', ')
  );
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Server status & logs
  const [serverStats, setServerStats] = useState<{
    totalBlockedAttempts: number;
    recentBlockedAttempts: Array<{
      timestamp: string;
      context: SpamCheckContext;
      code: string;
      score: number;
      actor: string;
      reason: string;
    }>;
  }>({ totalBlockedAttempts: 0, recentBlockedAttempts: [] });
  const [firestoreIncidents, setFirestoreIncidents] = useState<SpamIncidentRecord[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  // Live Sandbox Simulator
  const [testContent, setTestContent] = useState(
    'Confira este link suspeito https://bit.ly/oferta-cripto para crypto giveaway grátis!!!'
  );
  const [testTitle, setTestTitle] = useState('Página de Teste');
  const [testContext, setTestContext] = useState<SpamCheckContext>('article_edit');
  const [testResult, setTestResult] = useState<SpamAnalysisResult | null>(null);

  useEffect(() => {
    setPolicy(resolvedPolicy);
    setDomainsText(resolvedPolicy.customBlockedDomains.join(', '));
    setKeywordsText(resolvedPolicy.customBlockedKeywords.join(', '));
  }, [resolvedPolicy]);

  const loadIncidentTelemetry = async () => {
    setIsLoadingLogs(true);
    try {
      const [statusRes, fbIncidents] = await Promise.all([
        api.getAntiSpamStatus().catch(() => null),
        api.fetchSpamIncidents(60).catch(() => []),
      ]);
      if (statusRes) {
        setServerStats({
          totalBlockedAttempts: Number(statusRes.totalBlockedAttempts || 0),
          recentBlockedAttempts: Array.isArray(statusRes.recentBlockedAttempts)
            ? statusRes.recentBlockedAttempts
            : [],
        });
      }
      setFirestoreIncidents(Array.isArray(fbIncidents) ? fbIncidents : []);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  useEffect(() => {
    loadIncidentTelemetry();
  }, []);

  const parseCsv = (raw: string, normalizeDomains = false) =>
    Array.from(
      new Set(
        raw
          .split(/[\n,;]+/)
          .map(item => (normalizeDomains ? normalizeDomainToken(item) : item.trim().toLowerCase()))
          .filter(Boolean)
      )
    );

  const handleSensitivityChange = (nextSensitivity: SpamSensitivity) => {
    setPolicy(prev => ({
      ...prev,
      sensitivity: nextSensitivity,
      scoreThreshold: resolveThresholdForSensitivity(nextSensitivity),
    }));
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      setFeedback({
        type: 'error',
        message: 'Apenas burocratas e administradores autenticados podem alterar políticas anti-spam.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    const nextPolicy: AntiSpamPolicy = {
      ...policy,
      customBlockedDomains: parseCsv(domainsText, true),
      customBlockedKeywords: parseCsv(keywordsText, false),
    };

    try {
      const spamExt = extensions.find(
        ext => ext.id === 'ext-spamblacklist' || ext.name.toLowerCase() === 'spamblacklist'
      );
      if (spamExt) {
        const strictRedirect = Boolean(
          spamExt.config.find(c => c.key === '$wgSpamStrictDomainEnforcement')?.value ?? true
        );
        await saveExtension({
          ...spamExt,
          enabled: nextPolicy.enabled,
          lastUpdated: new Date().toISOString().split('T')[0],
          config: buildSpamBlacklistConfigParams(nextPolicy, strictRedirect),
        });
      }

      await api.updateServerAntiSpamPolicy({
        enabled: nextPolicy.enabled,
        sensitivity: nextPolicy.sensitivity,
        scoreThreshold: nextPolicy.scoreThreshold,
        maxExternalLinksArticle: nextPolicy.maxExternalLinksArticle,
        maxExternalLinksChatOrTalk: nextPolicy.maxExternalLinksChatOrTalk,
        cooldownSecondsArticle: nextPolicy.cooldownSecondsArticle,
        cooldownSecondsChat: nextPolicy.cooldownSecondsChat,
        cooldownSecondsTalk: nextPolicy.cooldownSecondsTalk,
        maxActionsPerMinute: nextPolicy.maxActionsPerMinute,
        maxChatMessagesPerMinute: nextPolicy.maxChatMessagesPerMinute,
        duplicateWindowSeconds: nextPolicy.duplicateWindowSeconds,
        blockUrlShorteners: nextPolicy.blockUrlShorteners,
        blockRepetitiveFlood: nextPolicy.blockRepetitiveFlood,
        blockSpamKeywords: nextPolicy.blockSpamKeywords,
        exemptAdmins: nextPolicy.exemptAdmins,
        customBlockedDomains: nextPolicy.customBlockedDomains,
        customBlockedKeywords: nextPolicy.customBlockedKeywords,
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: 'Política Anti-Spam salva no Firebase Firestore e sincronizada com o servidor Express.',
      });
      loadIncidentTelemetry();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Erro ao salvar configuração anti-spam.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunSandboxTest = () => {
    const draftPolicy: AntiSpamPolicy = {
      ...policy,
      customBlockedDomains: parseCsv(domainsText, true),
      customBlockedKeywords: parseCsv(keywordsText, false),
    };
    const res = analyzeSpamContent(
      {
        content: testContent,
        title: testTitle,
        context: testContext,
        forceCheck: true,
      },
      draftPolicy
    );
    setTestResult(res);
  };

  const handleDeleteIncident = async (id: string) => {
    if (!canManage) return;
    try {
      await api.deleteSpamIncident(id);
      setFirestoreIncidents(prev => prev.filter(item => item.id !== id));
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Não foi possível excluir o registro.',
      });
    }
  };

  return (
    <div className="space-y-5" data-testid="antispam-dashboard">
      {/* Header Summary Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldBan className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Central de Proteção Anti-Spam (SpamBlacklist v3)
              </h2>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold ${
                  policy.enabled
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {policy.enabled ? 'ATIVO' : 'DESATIVADO'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Protege artigos, criação de páginas, chat comunitário, páginas de discussão, avaliações e formulários contra links maliciosos, floods repetitivos, bots de formulário (honeypot) e abuso de frequência.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center shrink-0">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] text-slate-400 uppercase font-semibold">Limiar</div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100 font-mono">
                {policy.scoreThreshold} pts
              </div>
            </div>
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] text-slate-400 uppercase font-semibold">Bloqueios (Srv)</div>
              <div className="text-sm font-bold text-rose-600 font-mono">
                {serverStats.totalBlockedAttempts}
              </div>
            </div>
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] text-slate-400 uppercase font-semibold">Incidentes (DB)</div>
              <div className="text-sm font-bold text-amber-600 font-mono">
                {firestoreIncidents.length}
              </div>
            </div>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 px-3 py-2 rounded border text-xs flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : feedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>

      <RegulatoryDecisionNotice context="bureaucrat_governance" variant="banner" compact />

      {/* Main Grid: Configuration & Live Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Policy Form */}
        <form
          onSubmit={handleSavePolicy}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 shadow-2xs"
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-blue-600" />
              <span>Políticas e Limites de Frequência</span>
            </h3>
            {!canManage && (
              <span className="text-[11px] text-amber-600 font-medium">
                Modo leitura (requer burocrata)
              </span>
            )}
          </div>

          {/* Sensitivity + Master Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sensibilidade do Filtro:
              </label>
              <select
                value={policy.sensitivity}
                disabled={!canManage}
                onChange={e => handleSensitivityChange(e.target.value as SpamSensitivity)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="permissive">Permissivo (Limiar 85 pts)</option>
                <option value="balanced">Balanceado (Limiar 60 pts - Recomendado)</option>
                <option value="strict">Rigoroso (Limiar 40 pts)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Pontuação Mínima de Bloqueio (20–150):
              </label>
              <input
                type="number"
                min={20}
                max={150}
                disabled={!canManage}
                value={policy.scoreThreshold}
                onChange={e =>
                  setPolicy(p => ({ ...p, scoreThreshold: Number(e.target.value) || 60 }))
                }
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Feature Switches */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
            {[
              { key: 'enabled' as const, label: 'Proteção Anti-Spam Global Ativa' },
              { key: 'blockUrlShorteners' as const, label: 'Bloquear Encurtadores (bit.ly, t.co, etc.)' },
              { key: 'blockRepetitiveFlood' as const, label: 'Bloquear Flood e Repetição de Texto' },
              { key: 'blockSpamKeywords' as const, label: 'Bloquear Termos de Golpe, Cassino & SEO' },
              { key: 'exemptAdmins' as const, label: 'Isentar Burocratas/Sysops de Cooldown' },
            ].map(toggle => (
              <label
                key={toggle.key}
                className="flex items-center gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={Boolean(policy[toggle.key])}
                  onChange={e =>
                    setPolicy(prev => ({ ...prev, [toggle.key]: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="font-medium text-slate-700 dark:text-slate-200">{toggle.label}</span>
              </label>
            ))}
          </div>

          {/* Numeric Thresholds */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Links máx. (Artigo)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                disabled={!canManage}
                value={policy.maxExternalLinksArticle}
                onChange={e =>
                  setPolicy(p => ({ ...p, maxExternalLinksArticle: Number(e.target.value) || 12 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Links máx. (Chat/Talk)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                disabled={!canManage}
                value={policy.maxExternalLinksChatOrTalk}
                onChange={e =>
                  setPolicy(p => ({ ...p, maxExternalLinksChatOrTalk: Number(e.target.value) || 0 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Cooldown Artigo (s)
              </label>
              <input
                type="number"
                min={0}
                max={300}
                disabled={!canManage}
                value={policy.cooldownSecondsArticle}
                onChange={e =>
                  setPolicy(p => ({ ...p, cooldownSecondsArticle: Number(e.target.value) || 0 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Cooldown Chat (s)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                disabled={!canManage}
                value={policy.cooldownSecondsChat}
                onChange={e =>
                  setPolicy(p => ({ ...p, cooldownSecondsChat: Number(e.target.value) || 0 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Cooldown Discussão (s)
              </label>
              <input
                type="number"
                min={0}
                max={300}
                disabled={!canManage}
                value={policy.cooldownSecondsTalk}
                onChange={e =>
                  setPolicy(p => ({ ...p, cooldownSecondsTalk: Number(e.target.value) || 0 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Edições / min
              </label>
              <input
                type="number"
                min={1}
                max={200}
                disabled={!canManage}
                value={policy.maxActionsPerMinute}
                onChange={e =>
                  setPolicy(p => ({ ...p, maxActionsPerMinute: Number(e.target.value) || 12 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Msgs Chat / min
              </label>
              <input
                type="number"
                min={1}
                max={200}
                disabled={!canManage}
                value={policy.maxChatMessagesPerMinute}
                onChange={e =>
                  setPolicy(p => ({ ...p, maxChatMessagesPerMinute: Number(e.target.value) || 20 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Anti-duplicação (s)
              </label>
              <input
                type="number"
                min={0}
                max={3600}
                disabled={!canManage}
                value={policy.duplicateWindowSeconds}
                onChange={e =>
                  setPolicy(p => ({ ...p, duplicateWindowSeconds: Number(e.target.value) || 0 }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
              />
            </div>
          </div>

          {/* Custom Blacklisted Domains & Keywords */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Domínios Bloqueados Customizados (vírgula ou linha):
              </label>
              <textarea
                rows={3}
                disabled={!canManage}
                value={domainsText}
                onChange={e => setDomainsText(e.target.value)}
                placeholder="ex: golpe-exemplo.xyz, phishing-site.top"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-[11px] outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Palavras-Chave / Frases Bloqueadas:
              </label>
              <textarea
                rows={3}
                disabled={!canManage}
                value={keywordsText}
                onChange={e => setKeywordsText(e.target.value)}
                placeholder="ex: compre seguidores, aposta dobrada"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-[11px] outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <RegulatoryDecisionNotice context="bureaucrat_governance" variant="pre_decision" />

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              Inclui {BUILTIN_MALICIOUS_DOMAINS.length} domínios maliciosos e {BUILTIN_URL_SHORTENERS.length} encurtadores nativos.
            </span>
            <button
              type="submit"
              disabled={!canManage || isSaving}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Salvando...' : 'Salvar Política Anti-Spam'}</span>
            </button>
          </div>
        </form>

        {/* Live Sandbox Tester */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Search className="w-4 h-4 text-purple-600" />
              <span>Simulador do Detector Anti-Spam</span>
            </h3>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Superfície:
                </label>
                <select
                  value={testContext}
                  onChange={e => setTestContext(e.target.value as SpamCheckContext)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                >
                  {Object.entries(CONTEXT_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Título (opcional):
                </label>
                <input
                  type="text"
                  value={testTitle}
                  onChange={e => setTestTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Conteúdo para Análise:
              </label>
              <textarea
                rows={4}
                value={testContent}
                onChange={e => setTestContent(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-[11px]"
              />
            </div>

            <button
              type="button"
              onClick={handleRunSandboxTest}
              className="w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Testar Pontuação Anti-Spam</span>
            </button>
          </div>

          {testResult && (
            <div
              data-testid="antispam-sandbox-result"
              className={`p-3 rounded-lg border text-xs space-y-2 ${
                testResult.blocked
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center gap-1.5">
                  {testResult.blocked ? (
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  )}
                  {testResult.blocked ? 'BLOQUEADO COMO SPAM' : 'APROVADO (LIMPO)'}
                </span>
                <span className="font-mono">
                  {testResult.score} / {testResult.threshold} pts
                </span>
              </div>
              <p className="text-[11px]">{testResult.reason}</p>
              {testResult.signals.length > 0 && (
                <ul className="space-y-1 pt-1 border-t border-current/15 text-[11px]">
                  {testResult.signals.map((sig, idx) => (
                    <li key={`${sig.code}-${idx}`} className="flex items-center justify-between gap-2">
                      <span>• {sig.label}</span>
                      <span className="font-mono font-semibold shrink-0">+{sig.weight}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Incident Audit Feed */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Link2Off className="w-4 h-4 text-rose-600" />
            <span>Registro de Bloqueios Anti-Spam ({firestoreIncidents.length + serverStats.recentBlockedAttempts.length})</span>
          </h3>
          <button
            type="button"
            onClick={loadIncidentTelemetry}
            disabled={isLoadingLogs}
            className="px-3 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>

        {firestoreIncidents.length === 0 && serverStats.recentBlockedAttempts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-800">
            Nenhum bloqueio de spam registrado recentemente. O escudo está monitorando ativamente todas as entradas.
          </div>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {firestoreIncidents.map(item => (
              <div
                key={item.id}
                className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-rose-700 dark:text-rose-400">
                      {item.code}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                      {CONTEXT_LABELS[item.context] || item.context}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {item.score}/{item.threshold} pts
                    </span>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(item.createdAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-200 font-medium">{item.reason}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    Autor: <strong>{item.actorName}</strong>
                    {item.targetSlug ? ` • Alvo: ${item.targetSlug}` : ''}
                    {item.matchedDomains.length > 0 ? ` • Domínios: ${item.matchedDomains.join(', ')}` : ''}
                  </div>
                  {item.excerpt && (
                    <div className="text-[11px] font-mono text-slate-500 bg-white dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 truncate">
                      {item.excerpt}
                    </div>
                  )}
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => handleDeleteIncident(item.id)}
                    title="Remover registro"
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
            {serverStats.recentBlockedAttempts.map((srv, idx) => (
              <div
                key={`srv-${srv.timestamp}-${idx}`}
                className="p-3 rounded border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                    [API] {srv.code}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {CONTEXT_LABELS[srv.context] || srv.context} • {srv.score} pts • {srv.actor}
                  </span>
                </div>
                <div className="text-slate-700 dark:text-slate-300">{srv.reason}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
