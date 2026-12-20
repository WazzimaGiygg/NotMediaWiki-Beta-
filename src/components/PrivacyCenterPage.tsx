import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cookie,
  Download,
  Flag,
  Globe,
  Mail,
  Scale,
  Send,
  Shield,
  UserCheck,
} from 'lucide-react';
import type { DataRemovalRequest, UserSession } from '../types';
import {
  CONSENT_CATEGORY_META,
  CONTROLLER_NAME,
  COOKIE_POLICY_VERSION,
  ConsentCategory,
  DPO_EMAIL,
  DSA_CATEGORY_LABELS,
  DsaLegalFramework,
  DsaNoticeCategory,
  LEGAL_BASES_MATRIX,
  PRIVACY_POLICY_VERSION,
  PrivacyConsentState,
  STORAGE_INVENTORY,
  buildAcceptAllConsent,
  buildDataPortabilityBundle,
  buildRejectNonEssentialConsent,
  createDefaultConsentState,
  detectVisitorJurisdiction,
  downloadJsonFile,
  generateProtocolCode,
  loadStoredConsent,
  saveStoredConsent,
} from '../services/privacyComplianceService';
import {
  auth,
  createDsaNoticeInFirestore,
  savePrivacyConsentToFirestore,
} from '../firebase';
import { useLgpdRequests } from '../context/LgpdRequestsContext';

export type PrivacyCenterTab =
  | 'politica'
  | 'direitos'
  | 'cookies'
  | 'leis'
  | 'denuncia';

export interface PrivacyCenterPageProps {
  currentUser: UserSession | null;
  initialTab?: PrivacyCenterTab;
  onBackToHome: () => void;
  onNavigateLgpdArticle?: () => void;
}

const TAB_ITEMS: Array<{
  id: PrivacyCenterTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'politica', label: 'Política de Privacidade', icon: Shield },
  { id: 'direitos', label: 'Seus Direitos (LGPD / RGPD)', icon: UserCheck },
  { id: 'cookies', label: 'Cookies e Armazenamento', icon: Cookie },
  { id: 'leis', label: 'Marco Civil & Leis Europeias', icon: Globe },
  { id: 'denuncia', label: 'Denunciar Conteúdo (DSA)', icon: Flag },
];

export const PrivacyCenterPage: React.FC<PrivacyCenterPageProps> = ({
  currentUser,
  initialTab = 'politica',
  onBackToHome,
  onNavigateLgpdArticle,
}) => {
  const [activeTab, setActiveTab] = useState<PrivacyCenterTab>(initialTab);
  const [consent, setConsent] = useState<PrivacyConsentState>(() =>
    createDefaultConsentState('privacy_center', 'GLOBAL')
  );
  const [consentFeedback, setConsentFeedback] = useState<string | null>(null);

  // Rights request form (Art. 18 LGPD / Arts. 15-22 RGPD)
  const [rightName, setRightName] = useState(currentUser?.username || '');
  const [rightEmail, setRightEmail] = useState(currentUser?.email || '');
  const [rightType, setRightType] = useState<DataRemovalRequest['legalBasis']>('LGPD_Art18');
  const [rightTarget, setRightTarget] = useState('Conta pessoal / histórico');
  const [rightDescription, setRightDescription] = useState('');
  const [rightSubmitting, setRightSubmitting] = useState(false);
  const [rightProtocol, setRightProtocol] = useState<string | null>(null);
  const [rightError, setRightError] = useState<string | null>(null);

  // DSA Art. 16 / Marco Civil Art. 21 Notice-and-Action form
  const [dsaName, setDsaName] = useState(currentUser?.username || '');
  const [dsaEmail, setDsaEmail] = useState(currentUser?.email || '');
  const [dsaCategory, setDsaCategory] = useState<DsaNoticeCategory>('dados_pessoais');
  const [dsaFramework, setDsaFramework] = useState<DsaLegalFramework>('MISTO');
  const [dsaTarget, setDsaTarget] = useState('');
  const [dsaDescription, setDsaDescription] = useState('');
  const [dsaGoodFaith, setDsaGoodFaith] = useState(false);
  const [dsaSubmitting, setDsaSubmitting] = useState(false);
  const [dsaReceipt, setDsaReceipt] = useState<string | null>(null);
  const [dsaError, setDsaError] = useState<string | null>(null);

  const lgpdCtx = useLgpdRequests();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const stored = loadStoredConsent();
    if (stored) {
      setConsent(stored);
    } else {
      setConsent(createDefaultConsentState('privacy_center', detectVisitorJurisdiction()));
    }
  }, []);

  useEffect(() => {
    if (currentUser?.username && !rightName) setRightName(currentUser.username);
    if (currentUser?.email && !rightEmail) setRightEmail(currentUser.email);
    if (currentUser?.username && !dsaName) setDsaName(currentUser.username);
    if (currentUser?.email && !dsaEmail) setDsaEmail(currentUser.email);
  }, [currentUser, dsaEmail, dsaName, rightEmail, rightName]);

  const persistConsent = async (next: PrivacyConsentState, message: string) => {
    const saved = saveStoredConsent(next);
    setConsent(saved);
    setConsentFeedback(message);

    const uid = auth.currentUser?.uid;
    if (uid) {
      savePrivacyConsentToFirestore({
        userId: uid,
        policyVersion: saved.policyVersion,
        cookieVersion: saved.cookieVersion,
        necessary: true,
        preferences: saved.preferences,
        analytics: saved.analytics,
        securityTelemetry: saved.securityTelemetry,
        jurisdiction: saved.jurisdiction,
        source: 'privacy_center',
        decidedAt: saved.decidedAt,
        updatedAt: saved.updatedAt,
      }).catch(err => {
        console.warn('Firestore consent sync notice:', err);
      });
    }
  };

  const handleToggleConsent = (cat: ConsentCategory) => {
    if (cat === 'necessary') return;
    setConsent(prev => ({ ...prev, [cat]: !prev[cat] }));
    setConsentFeedback(null);
  };

  const handleExportData = () => {
    const bundle = buildDataPortabilityBundle({
      user: currentUser,
      consent: loadStoredConsent() || consent,
      requests: lgpdCtx.requests,
    });
    const safeName = (currentUser?.username || 'visitante').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadJsonFile(`dados-pessoais-${safeName}-${dateStamp}.json`, bundle);
  };

  const handleSubmitRightRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRightError(null);
    setRightProtocol(null);

    if (!rightName.trim() || rightDescription.trim().length < 10) {
      setRightError('Informe seu nome (ou pseudônimo) e descreva o pedido com pelo menos 10 caracteres.');
      return;
    }

    setRightSubmitting(true);
    try {
      if (auth.currentUser) {
        const created = await lgpdCtx.createRequest({
          requesterNameOrAlias: rightName.trim(),
          requesterEmail: rightEmail.trim() || undefined,
          legalBasis: rightType,
          targetSlug: rightTarget.trim() || 'Conta pessoal',
          description: rightDescription.trim(),
        });
        setRightProtocol(
          `Protocolo ${created.protocolNumber} registrado com sucesso no banco de dados e encaminhado ao Encarregado (DPO).`
        );
      } else {
        const proto = generateProtocolCode('LGPD');
        setRightProtocol(
          `Protocolo local ${proto} gerado. Para registro direto autenticado, entre com sua conta ou envie este protocolo ao DPO (${DPO_EMAIL}).`
        );
      }
      setRightDescription('');
    } catch (err) {
      setRightError(
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar o pedido. Tente novamente ou contate o DPO.'
      );
    } finally {
      setRightSubmitting(false);
    }
  };

  const handleSubmitDsaNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setDsaError(null);
    setDsaReceipt(null);

    if (!dsaName.trim() || !dsaTarget.trim() || dsaDescription.trim().length < 10) {
      setDsaError(
        'Preencha seu nome/identificação, o artigo ou URL alvo e uma justificativa com pelo menos 10 caracteres.'
      );
      return;
    }
    if (!dsaGoodFaith) {
      setDsaError(
        'Confirme a declaração de boa-fé exigida pelo Art. 16(2)(d) da Lei dos Serviços Digitais (DSA).'
      );
      return;
    }

    const protocolNumber = generateProtocolCode('DSA');
    setDsaSubmitting(true);
    try {
      if (auth.currentUser) {
        await createDsaNoticeInFirestore({
          protocolNumber,
          reporterName: dsaName.trim(),
          reporterEmail: dsaEmail.trim() || undefined,
          category: dsaCategory,
          legalFramework: dsaFramework,
          targetUrlOrSlug: dsaTarget.trim(),
          description: dsaDescription.trim(),
          goodFaithConfirmed: true,
        });
        setDsaReceipt(
          `Notificação ${protocolNumber} gravada e enviada para análise humana motivada (Statement of Reasons — DSA Art. 17).`
        );
      } else {
        setDsaReceipt(
          `Protocolo ${protocolNumber} gerado. Faça login para gravação direta na fila ou encaminhe ao Encarregado (${DPO_EMAIL}) citando este número.`
        );
      }
      setDsaTarget('');
      setDsaDescription('');
      setDsaGoodFaith(false);
    } catch (err) {
      setDsaError(
        err instanceof Error
          ? err.message
          : 'Falha ao enviar notificação. Você também pode encaminhar diretamente ao DPO.'
      );
    } finally {
      setDsaSubmitting(false);
    }
  };

  return (
    <div
      data-testid="privacy-center-page"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6"
    >
      {/* Header */}
      <header className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Versão {PRIVACY_POLICY_VERSION} · Cookies {COOKIE_POLICY_VERSION} · Encarregado (DPO):{' '}
            <a
              href={`mailto:${DPO_EMAIL}`}
              className="text-blue-700 dark:text-blue-400 hover:underline font-mono"
            >
              {DPO_EMAIL}
            </a>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
            <Scale className="w-5 h-5 text-slate-700 dark:text-slate-300 shrink-0" />
            <span>Central de Privacidade, LGPD, Marco Civil e Leis Europeias</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            Transparência sobre dados tratados, consentimento granular de cookies, direitos do titular (LGPD e RGPD), regras do Marco Civil da Internet e canal público de notificação de conteúdo ilícito (DSA e Art. 21 MCI).
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToHome}
          className="px-3.5 py-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Voltar ao Início</span>
        </button>
      </header>

      {/* Segmented Navigation Tabs */}
      <nav
        aria-label="Seções da Central de Privacidade"
        className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto"
      >
        {TAB_ITEMS.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`privacy-tab-${tab.id}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold border border-slate-200 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Tab 1: Política de Privacidade (LGPD & RGPD) */}
      {activeTab === 'politica' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-6 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Controlador
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {CONTROLLER_NAME}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Operação editorial livre sob licença CC BY-SA 4.0 e GNU GPL v3.0.
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Encarregado (DPO)
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono break-all">
                {DPO_EMAIL}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prazo de resposta: até 48h úteis (máx. legal 15 dias LGPD / 30 dias RGPD).
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Guarda Legal & Transferências
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                180 dias (MCI Art. 15)
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Infraestrutura Google Cloud / Firebase com criptografia TLS e Cláusulas-Padrão (SCCs).
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Matriz de Bases Legais e Retenção (LGPD Art. 7º e RGPD Art. 6º)
            </h2>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Finalidade</th>
                    <th className="py-2.5 px-3">Dados tratados</th>
                    <th className="py-2.5 px-3">Base LGPD / RGPD</th>
                    <th className="py-2.5 px-3">Retenção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {LEGAL_BASES_MATRIX.map(row => (
                    <tr key={row.purpose} className="align-top">
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                        {row.purpose}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                        {row.dataProcessed}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 space-y-1">
                        <div>{row.lgpdBasis}</div>
                        <div className="text-slate-500 dark:text-slate-400">{row.gdprBasis}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 tabular-nums">
                        {row.retention}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Proteção de Crianças e Adolescentes
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Em observância ao Art. 14 da LGPD e ao Art. 8º do RGPD, o tratamento de dados pessoais de menores observa o princípio do melhor interesse, minimização estrita e exige autorização de responsável legal quando aplicável.
              </p>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Decisões Automatizadas e Revisão Humana
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Escores anti-spam e correlações técnicas (CheckUser) jamais aplicam sanções definitivas sozinhos: todo bloqueio ou remoção exige revisão humana fundamentada (Art. 20 LGPD, Art. 22 RGPD e Art. 17 DSA) com direito a recurso.
              </p>
            </div>
          </div>

          {onNavigateLgpdArticle && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Consulte também a documentação editorial e investigações públicas sobre privacidade.
              </span>
              <button
                type="button"
                onClick={onNavigateLgpdArticle}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Ler artigo institucional sobre LGPD e privacidade
              </button>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Seus Direitos (Art. 18 LGPD / Arts. 15–22 RGPD) */}
      {activeTab === 'direitos' && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSubmitRightRequest}
            className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Exercer Direitos do Titular (Art. 18 LGPD · Arts. 15–22 RGPD)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Solicite confirmação, acesso, retificação, anonimização, exclusão, oposição ou revisão humana de decisão automatizada.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nome ou pseudônimo *
                </span>
                <input
                  type="text"
                  value={rightName}
                  onChange={e => setRightName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  E-mail para resposta (sigiloso)
                </span>
                <input
                  type="email"
                  value={rightEmail}
                  onChange={e => setRightEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tipo de solicitação / fundamento
                </span>
                <select
                  value={rightType}
                  onChange={e => setRightType(e.target.value as DataRemovalRequest['legalBasis'])}
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                >
                  <option value="LGPD_Art18">Acesso, retificação ou exclusão (Art. 18 LGPD / Arts. 15–17 RGPD)</option>
                  <option value="Doxxing">Remoção de dados pessoais expostos / doxxing</option>
                  <option value="MarcoCivil_Art21">Remoção urgente de violação íntima (Art. 21 MCI)</option>
                  <option value="Judicial">Ordem judicial ou revisão legal</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Conta, artigo ou revisão alvo
                </span>
                <input
                  type="text"
                  value={rightTarget}
                  onChange={e => setRightTarget(e.target.value)}
                  placeholder="Ex.: Conta pessoal ou título do artigo"
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                />
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Descrição detalhada *
              </span>
              <textarea
                rows={4}
                value={rightDescription}
                onChange={e => setRightDescription(e.target.value)}
                placeholder="Descreva qual direito deseja exercer (ex.: cópia, correção, eliminação, portabilidade ou revisão humana Art. 20 LGPD / Art. 22 RGPD)."
                required
                className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
              />
            </label>

            {rightError && (
              <div className="p-2.5 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200">
                {rightError}
              </div>
            )}

            {rightProtocol && (
              <div className="p-2.5 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{rightProtocol}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <a
                href={`mailto:${DPO_EMAIL}?subject=${encodeURIComponent('Solicitação LGPD/RGPD - Art. 18')}`}
                className="text-xs text-slate-600 dark:text-slate-400 hover:underline flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Enviar diretamente ao DPO</span>
              </a>

              <button
                type="submit"
                disabled={rightSubmitting}
                className="px-4 py-2 rounded bg-slate-900 dark:bg-slate-100 hover:opacity-90 text-xs font-semibold text-white dark:text-slate-900 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{rightSubmitting ? 'Registrando...' : 'Enviar Solicitação'}</span>
              </button>
            </div>
          </form>

          <aside className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Portabilidade de Dados (JSON)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Baixe agora uma cópia estruturada e legível por máquina com seu perfil da sessão atual, consentimento registrado e pedidos vinculados (Art. 18, V LGPD e Art. 20 RGPD).
              </p>
            </div>

            <button
              type="button"
              data-testid="export-portability-json-btn"
              onClick={handleExportData}
              className="w-full px-4 py-2 rounded border border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar meus dados (JSON)</span>
            </button>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Direitos garantidos
              </div>
              <ul className="space-y-1 list-disc pl-4">
                <li>Confirmação e acesso gratuito aos dados</li>
                <li>Correção de dados incompletos ou inexatos</li>
                <li>Anonimização, bloqueio ou eliminação</li>
                <li>Revogação de consentimento a qualquer momento</li>
                <li>Revisão humana de decisões automatizadas</li>
                <li>Reclamação à ANPD (Brasil) ou autoridade UE</li>
              </ul>
            </div>
          </aside>
        </section>
      )}

      {/* Tab 3: Cookies e Armazenamento (ePrivacy) */}
      {activeTab === 'cookies' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Gerenciador de Cookies e Armazenamento Local (ePrivacy)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Nenhum cookie ou armazenamento não essencial é ativado sem consentimento prévio explícito (opt-in).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  persistConsent(
                    buildRejectNonEssentialConsent('privacy_center', detectVisitorJurisdiction()),
                    'Preferências atualizadas: apenas itens estritamente necessários permanecem ativos.'
                  )
                }
                className="px-3 py-1.5 rounded border border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer whitespace-nowrap"
              >
                Rejeitar não essenciais
              </button>
              <button
                type="button"
                onClick={() =>
                  persistConsent(
                    {
                      ...consent,
                      necessary: true,
                      source: 'privacy_center',
                      jurisdiction: detectVisitorJurisdiction(),
                      updatedAt: new Date().toISOString(),
                    },
                    'Preferências de cookies salvas com sucesso.'
                  )
                }
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer whitespace-nowrap"
              >
                Salvar preferências
              </button>
              <button
                type="button"
                onClick={() =>
                  persistConsent(
                    buildAcceptAllConsent('privacy_center', detectVisitorJurisdiction()),
                    'Todas as categorias opcionais foram habilitadas.'
                  )
                }
                className="px-3 py-1.5 rounded bg-slate-900 dark:bg-slate-100 hover:opacity-90 text-xs font-semibold text-white dark:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                Aceitar todos
              </button>
            </div>
          </div>

          {consentFeedback && (
            <div className="p-2.5 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{consentFeedback}</span>
            </div>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
            {CONSENT_CATEGORY_META.map(cat => {
              const checked = cat.required ? true : Boolean(consent[cat.id]);
              return (
                <div key={cat.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {cat.title}
                      <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
                        · {cat.required ? 'Obrigatório' : checked ? 'Permitido' : 'Desativado'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {cat.description}
                    </p>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {cat.lawRef}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={cat.title}
                    disabled={cat.required}
                    onClick={() => handleToggleConsent(cat.id)}
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors mt-1 ${
                      cat.required
                        ? 'bg-emerald-600 border-emerald-600 cursor-not-allowed opacity-80'
                        : checked
                          ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 cursor-pointer'
                          : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600 cursor-pointer'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white dark:bg-slate-950 transition-transform ${
                        checked ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inventário Técnico de Chaves e Armazenamento
            </h3>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                  <tr>
                    <th className="py-2 px-3">Chave / Mecanismo</th>
                    <th className="py-2 px-3">Categoria</th>
                    <th className="py-2 px-3">Finalidade</th>
                    <th className="py-2 px-3">Retenção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {STORAGE_INVENTORY.map(item => (
                    <tr key={item.key} className="align-top">
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-900 dark:text-slate-100">
                        {item.key}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {item.category === 'necessary'
                          ? 'Essencial'
                          : item.category === 'preferences'
                            ? 'Preferências'
                            : item.category === 'analytics'
                              ? 'Estatísticas'
                              : 'Segurança'}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                        {item.purpose}
                      </td>
                      <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                        {item.retention}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Tab 4: Marco Civil & Leis Europeias */}
      {activeTab === 'leis' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Alinhamento ao Marco Civil da Internet e às Leis Europeias da Informação
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Resumo executivo das salvaguardas jurídicas e técnicas adotadas para usuários no Brasil e na União Europeia.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <article className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Brasil · Lei nº 12.965/2014
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Marco Civil da Internet
              </h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Neutralidade de rede e vedação à censura prévia (Arts. 3º e 19), sigilo de registros e dados pessoais (Arts. 7º, 10 e 11), guarda controlada de logs de acesso por 180 dias (Art. 15) e procedimento de indisponibilização célere para violação de intimidade (Art. 21).
              </p>
            </article>

            <article className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                União Europeia · Reg. (UE) 2016/679
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                RGPD / GDPR (Proteção de Dados)
              </h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Minimização de dados e limitação de finalidade (Art. 5º), consentimento granular opt-in (Art. 6º e 7º), acesso, retificação, apagamento e portabilidade em JSON (Arts. 15–20) e garantia de intervenção humana contra decisões puramente automatizadas (Art. 22).
              </p>
            </article>

            <article className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                União Europeia · Reg. (UE) 2022/2065
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                DSA — Lei dos Serviços Digitais
              </h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Políticas transparentes de moderação (Art. 14), canal público Notice-and-Action para denúncia de conteúdo ilícito (Art. 16), obrigação de Exposição de Motivos clara (Statement of Reasons, Art. 17) e recurso interno revisado por humanos (Art. 20).
              </p>
            </article>

            <article className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                União Europeia · 2002/58/CE & 2022/2555
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Diretivas ePrivacy e NIS2
              </h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Consentimento prévio para armazenamento não essencial e confidencialidade de metadados (ePrivacy), somados à gestão de riscos cibernéticos, controle de privilégio mínimo, autenticação 2FA obrigatória e trilha de auditoria imutável (NIS2).
              </p>
            </article>

            <article className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                União Europeia · Reg. (UE) 2024/1689
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                AI Act — Transparência sobre IA e Bots
              </h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Identificação explícita de bots automatizados e de qualquer ação assistida por inteligência artificial ou classificação algorítmica, assegurando supervisão humana e explicabilidade proporcional.
              </p>
            </article>

            <article className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                União Europeia · Carta de Direitos Fundamentais
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Arts. 7, 8, 11 e 47 (Equilíbrio de Direitos)
              </h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Ponderação expressa entre vida privada (Art. 7º), proteção de dados (Art. 8º), liberdade de expressão e informação enciclopédica (Art. 11) e devido processo legal/contraditório em qualquer disputa (Art. 47).
              </p>
            </article>
          </div>
        </section>
      )}

      {/* Tab 5: Denunciar Conteúdo Ilegal (DSA Art. 16 / Marco Civil Art. 21) */}
      {activeTab === 'denuncia' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6">
          <form onSubmit={handleSubmitDsaNotice} className="space-y-4 max-w-3xl">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Notificação de Conteúdo Ilegal (Notice-and-Action · DSA Art. 16 / MCI Art. 21)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Utilize este canal para notificar conteúdo que viole leis brasileiras ou europeias, dados pessoais expostos, direitos autorais ou imagens íntimas sem consentimento. Cada decisão gera uma Exposição de Motivos revisável (DSA Art. 17 e 20).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nome do notificante *
                </span>
                <input
                  type="text"
                  value={dsaName}
                  onChange={e => setDsaName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  E-mail para retorno (sigiloso)
                </span>
                <input
                  type="email"
                  value={dsaEmail}
                  onChange={e => setDsaEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Categoria da violação
                </span>
                <select
                  value={dsaCategory}
                  onChange={e => setDsaCategory(e.target.value as DsaNoticeCategory)}
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                >
                  {(Object.keys(DSA_CATEGORY_LABELS) as DsaNoticeCategory[]).map(key => (
                    <option key={key} value={key}>
                      {DSA_CATEGORY_LABELS[key]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Base normativa principal
                </span>
                <select
                  value={dsaFramework}
                  onChange={e => setDsaFramework(e.target.value as DsaLegalFramework)}
                  className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
                >
                  <option value="MISTO">LGPD + Marco Civil + DSA/RGPD (Misto)</option>
                  <option value="LGPD">LGPD (Lei nº 13.709/2018)</option>
                  <option value="MARCO_CIVIL">Marco Civil da Internet (Lei nº 12.965/2014)</option>
                  <option value="DSA_UE">DSA — Lei dos Serviços Digitais (UE 2022/2065)</option>
                  <option value="RGPD_UE">RGPD / GDPR (UE 2016/679)</option>
                </select>
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Artigo, revisão ou URL exata *
              </span>
              <input
                type="text"
                value={dsaTarget}
                onChange={e => setDsaTarget(e.target.value)}
                placeholder="Ex.: #/wiki/Titulo_do_Artigo ou link exato"
                required
                className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Explicação fundamentada *
              </span>
              <textarea
                rows={4}
                value={dsaDescription}
                onChange={e => setDsaDescription(e.target.value)}
                placeholder="Explique por que o conteúdo é ilegal ou viola direitos, indicando o trecho exato."
                required
                className="w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-slate-500"
              />
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={dsaGoodFaith}
                onChange={e => setDsaGoodFaith(e.target.checked)}
                className="mt-0.5 accent-slate-900 dark:accent-slate-100"
              />
              <span>
                Declaro de boa-fé que as informações e alegações contidas nesta notificação são precisas e completas (DSA Art. 16(2)(d)).
              </span>
            </label>

            {dsaError && (
              <div className="p-2.5 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200">
                {dsaError}
              </div>
            )}

            {dsaReceipt && (
              <div className="p-2.5 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{dsaReceipt}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Decisões são passíveis de recurso interno (DSA Art. 20) e revisão judicial.
              </span>

              <button
                type="submit"
                data-testid="submit-dsa-notice-btn"
                disabled={dsaSubmitting}
                className="px-4 py-2 rounded bg-slate-900 dark:bg-slate-100 hover:opacity-90 text-xs font-semibold text-white dark:text-slate-900 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{dsaSubmitting ? 'Enviando...' : 'Enviar Notificação'}</span>
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
};

export default PrivacyCenterPage;
