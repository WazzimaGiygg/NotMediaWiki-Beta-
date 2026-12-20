import React, { useEffect, useState } from 'react';
import { Cookie, Settings2, ShieldCheck, X } from 'lucide-react';
import type { UserSession } from '../types';
import {
  CONSENT_CATEGORY_META,
  ConsentCategory,
  OPEN_PRIVACY_PREFERENCES_EVENT,
  PrivacyConsentState,
  buildAcceptAllConsent,
  buildRejectNonEssentialConsent,
  createDefaultConsentState,
  detectVisitorJurisdiction,
  loadStoredConsent,
  saveStoredConsent,
} from '../services/privacyComplianceService';
import { auth, savePrivacyConsentToFirestore } from '../firebase';

export interface PrivacyConsentBannerProps {
  currentUser: UserSession | null;
  onOpenPrivacyCenter?: (tab?: 'politica' | 'cookies' | 'direitos' | 'leis' | 'denuncia') => void;
  defaultOpenForTest?: boolean;
}

export const PrivacyConsentBanner: React.FC<PrivacyConsentBannerProps> = ({
  currentUser,
  onOpenPrivacyCenter,
  defaultOpenForTest = false,
}) => {
  const [showBanner, setShowBanner] = useState<boolean>(defaultOpenForTest);
  const [showModal, setShowModal] = useState<boolean>(false);
  const [draft, setDraft] = useState<PrivacyConsentState>(() =>
    createDefaultConsentState('banner', 'GLOBAL')
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    const existing = loadStoredConsent();
    if (existing) {
      setDraft(existing);
      if (!defaultOpenForTest) setShowBanner(false);
    } else {
      setDraft(createDefaultConsentState('banner', detectVisitorJurisdiction()));
      setShowBanner(true);
    }

    const handleOpenPreferences = () => {
      const latest = loadStoredConsent();
      setDraft(
        latest || createDefaultConsentState('privacy_center', detectVisitorJurisdiction())
      );
      setSaveMessage(null);
      setShowModal(true);
    };

    window.addEventListener(OPEN_PRIVACY_PREFERENCES_EVENT, handleOpenPreferences);
    return () => {
      window.removeEventListener(OPEN_PRIVACY_PREFERENCES_EVENT, handleOpenPreferences);
    };
  }, [defaultOpenForTest]);

  const persistConsent = (next: PrivacyConsentState) => {
    const saved = saveStoredConsent(next);
    setDraft(saved);
    setShowBanner(false);
    setShowModal(false);
    setSaveMessage(null);

    const uid = auth.currentUser?.uid || currentUser?.id;
    if (auth.currentUser?.uid && uid === auth.currentUser.uid) {
      savePrivacyConsentToFirestore({
        userId: uid,
        policyVersion: saved.policyVersion,
        cookieVersion: saved.cookieVersion,
        necessary: true,
        preferences: saved.preferences,
        analytics: saved.analytics,
        securityTelemetry: saved.securityTelemetry,
        jurisdiction: saved.jurisdiction,
        source: saved.source,
        decidedAt: saved.decidedAt,
        updatedAt: saved.updatedAt,
      }).catch(err => {
        console.warn('Privacy consent sync notice:', err);
      });
    }
  };

  const handleRejectNonEssential = () => {
    persistConsent(
      buildRejectNonEssentialConsent(
        showModal ? 'privacy_center' : 'banner',
        detectVisitorJurisdiction()
      )
    );
  };

  const handleAcceptAll = () => {
    persistConsent(
      buildAcceptAllConsent(
        showModal ? 'privacy_center' : 'banner',
        detectVisitorJurisdiction()
      )
    );
  };

  const handleSaveCustom = () => {
    persistConsent({
      ...draft,
      necessary: true,
      source: 'privacy_center',
      jurisdiction: detectVisitorJurisdiction(),
      updatedAt: new Date().toISOString(),
    });
  };

  const toggleCategory = (category: ConsentCategory) => {
    if (category === 'necessary') return;
    setDraft(prev => ({
      ...prev,
      [category]: !prev[category],
    }));
  };

  if (!showBanner && !showModal) {
    return null;
  }

  return (
    <>
      {showBanner && !showModal && (
        <div
          role="region"
          data-testid="privacy-consent-banner"
          aria-label="Aviso de privacidade e consentimento de cookies"
          className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/98 dark:bg-slate-950/98 backdrop-blur-sm shadow-lg"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <Cookie className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5" />
              <p className="text-[11px] sm:text-xs text-slate-700 dark:text-slate-300 leading-snug">
                Usamos armazenamento essencial para segurança e autenticação e, somente com seu consentimento explícito, preferências e estatísticas anônimas — conforme <strong>LGPD</strong>, <strong>Marco Civil</strong>, <strong>RGPD</strong> e <strong>ePrivacy</strong>.{' '}
                <button
                  type="button"
                  onClick={() => onOpenPrivacyCenter?.('politica')}
                  className="text-blue-700 dark:text-blue-400 hover:underline font-medium cursor-pointer whitespace-nowrap"
                >
                  Ler Política de Privacidade
                </button>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="consent-customize-btn"
                onClick={() => {
                  setSaveMessage(null);
                  setShowModal(true);
                }}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Personalizar</span>
              </button>
              <button
                type="button"
                data-testid="consent-reject-btn"
                onClick={handleRejectNonEssential}
                className="px-3 py-1.5 rounded border border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                Rejeitar não essenciais
              </button>
              <button
                type="button"
                data-testid="consent-accept-btn"
                onClick={handleAcceptAll}
                className="px-3 py-1.5 rounded border border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 hover:opacity-90 text-xs font-semibold text-white dark:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
              >
                Aceitar todos
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="privacy-preferences-modal"
          aria-labelledby="privacy-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h2
                  id="privacy-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Preferências de Privacidade e Cookies</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  LGPD (Lei 13.709/18) · Marco Civil (Lei 12.965/14) · RGPD / ePrivacy (UE)
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar preferências de privacidade"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              {CONSENT_CATEGORY_META.map(cat => {
                const checked = cat.required ? true : Boolean(draft[cat.id]);
                return (
                  <div key={cat.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {cat.title}
                        {cat.required && (
                          <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
                            · Sempre ativo
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {cat.description}
                      </p>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {cat.lawRef}
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={cat.title}
                      disabled={cat.required}
                      onClick={() => toggleCategory(cat.id)}
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors mt-0.5 ${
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

              {saveMessage && (
                <div className="pt-3 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  {saveMessage}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  onOpenPrivacyCenter?.('politica');
                }}
                className="text-xs text-blue-700 dark:text-blue-400 hover:underline font-medium cursor-pointer"
              >
                Abrir Central de Privacidade
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRejectNonEssential}
                  className="px-3 py-1.5 rounded border border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Rejeitar não essenciais
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustom}
                  className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Salvar escolhas
                </button>
                <button
                  type="button"
                  onClick={handleAcceptAll}
                  className="px-3 py-1.5 rounded bg-slate-900 dark:bg-slate-100 hover:opacity-90 text-xs font-semibold text-white dark:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Aceitar todos
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default PrivacyConsentBanner;
