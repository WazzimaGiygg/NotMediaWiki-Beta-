import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Timer,
  X,
} from 'lucide-react';
import { UserTotpSecretRecord } from '../types';
import { formatTotpSecretForDisplay, getTotpRemainingSeconds } from '../utils/totp';
import {
  GoogleAuthenticatorMode,
  GoogleAuthenticatorUserIdentity,
  PreparedTotpEnrollment,
  TotpInspectionResult,
  completeTotpEnrollment,
  inspectGoogleAuthenticatorStatus,
  prepareTotpEnrollment,
  registerGoogleAuthenticatorGate,
  verifyExistingGoogleAuthenticator,
} from '../services/googleAuthenticator';

export interface GoogleAuthenticatorModalProps {
  initialOpen?: boolean;
  initialUser?: GoogleAuthenticatorUserIdentity | null;
  initialInspection?: TotpInspectionResult;
  initialPreparedEnrollment?: PreparedTotpEnrollment;
}

export const GoogleAuthenticatorModal: React.FC<GoogleAuthenticatorModalProps> = ({
  initialOpen = false,
  initialUser = null,
  initialInspection,
  initialPreparedEnrollment,
}) => {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [activeUser, setActiveUser] = useState<GoogleAuthenticatorUserIdentity | null>(initialUser);
  const [mode, setMode] = useState<GoogleAuthenticatorMode>(
    initialInspection?.mode ?? 'verify_existing'
  );
  const [secretRecord, setSecretRecord] = useState<UserTotpSecretRecord | null>(
    initialInspection?.secretRecord ?? null
  );
  const [prepared, setPrepared] = useState<PreparedTotpEnrollment | null>(
    initialPreparedEnrollment ?? null
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [codeInput, setCodeInput] = useState('');
  const [useBackupCodeMode, setUseBackupCodeMode] = useState(false);
  const [isLoadingState, setIsLoadingState] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    getTotpRemainingSeconds()
  );
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);
  const [savedBackupAck, setSavedBackupAck] = useState(false);

  const pendingResolverRef = useRef<((verified: boolean) => void) | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const settlePendingGate = useCallback((result: boolean) => {
    const resolver = pendingResolverRef.current;
    pendingResolverRef.current = null;
    setIsOpen(false);
    setCodeInput('');
    setErrorMessage(null);
    setUseBackupCodeMode(false);
    setSavedBackupAck(false);
    setCopiedSecret(false);
    setCopiedBackup(false);
    if (resolver) {
      resolver(result);
    }
  }, []);

  const handleCancel = useCallback(() => {
    settlePendingGate(false);
  }, [settlePendingGate]);

  const loadGateChallenge = useCallback(async (user: GoogleAuthenticatorUserIdentity) => {
    setActiveUser(user);
    setCodeInput('');
    setErrorMessage(null);
    setUseBackupCodeMode(false);
    setSavedBackupAck(false);
    setCopiedSecret(false);
    setCopiedBackup(false);
    setQrDataUrl('');
    setPrepared(null);
    setSecretRecord(null);
    setIsLoadingState(true);

    try {
      const inspection = await inspectGoogleAuthenticatorStatus(user);
      setMode(inspection.mode);
      setSecretRecord(inspection.secretRecord);

      if (inspection.mode === 'new_user_enroll' || inspection.mode === 'legacy_user_enroll') {
        const nextPrepared = prepareTotpEnrollment(user);
        setPrepared(nextPrepared);
        try {
          const url = await QRCode.toDataURL(nextPrepared.otpauthUri, {
            width: 220,
            margin: 1,
            color: {
              dark: '#0f172a',
              light: '#ffffff',
            },
          });
          setQrDataUrl(url);
        } catch {
          setQrDataUrl('');
        }
      }
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          'Não foi possível verificar o status do Google Autenticador. Tente novamente.'
      );
    } finally {
      setIsLoadingState(false);
    }
  }, []);

  useEffect(() => {
    const unregister = registerGoogleAuthenticatorGate(user => {
      return new Promise<boolean>(resolve => {
        if (pendingResolverRef.current) {
          pendingResolverRef.current(false);
        }
        pendingResolverRef.current = resolve;
        setIsOpen(true);
        void loadGateChallenge(user);
      });
    });

    return () => {
      unregister();
      if (pendingResolverRef.current) {
        const resolver = pendingResolverRef.current;
        pendingResolverRef.current = null;
        resolver(false);
      }
    };
  }, [loadGateChallenge]);

  useEffect(() => {
    if (!isOpen) return;
    setRemainingSeconds(getTotpRemainingSeconds());
    const timer = window.setInterval(() => {
      setRemainingSeconds(getTotpRemainingSeconds());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && !isLoadingState) {
      const focusTimer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(focusTimer);
    }
  }, [isOpen, isLoadingState, mode, useBackupCodeMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCancel, isOpen]);

  const handleCopyText = async (text: string, target: 'secret' | 'backup') => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      if (target === 'secret') {
        setCopiedSecret(true);
        window.setTimeout(() => setCopiedSecret(false), 2000);
      } else {
        setCopiedBackup(true);
        window.setTimeout(() => setCopiedBackup(false), 2000);
      }
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser || isSubmitting || isLoadingState) return;

    setErrorMessage(null);

    if (mode === 'new_user_enroll' || mode === 'legacy_user_enroll') {
      if (!prepared) {
        setErrorMessage('Chave de configuração ainda não foi gerada. Aguarde ou recarregue.');
        return;
      }
      if (!savedBackupAck) {
        setErrorMessage(
          'Confirme que você salvou sua chave ou códigos de recuperação antes de ativar.'
        );
        return;
      }

      setIsSubmitting(true);
      try {
        const res = await completeTotpEnrollment({
          user: activeUser,
          secretBase32: prepared.secretBase32,
          issuer: prepared.issuer,
          accountLabel: prepared.accountLabel,
          backupCodes: prepared.backupCodes,
          codeInput,
        });
        if (!res.ok) {
          setErrorMessage(res.error || 'Falha ao ativar Google Autenticador.');
          return;
        }
        settlePendingGate(true);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Erro ao salvar configuração do Google Autenticador.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!secretRecord) {
      setErrorMessage('Configuração 2FA da conta não encontrada.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await verifyExistingGoogleAuthenticator({
        user: activeUser,
        secretRecord,
        codeInput,
        allowBackupCode: true,
      });
      if (!res.ok) {
        setErrorMessage(res.error || 'Código de verificação inválido.');
        return;
      }
      settlePendingGate(true);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao validar o código do Google Autenticador.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) {
    return null;
  }

  const isEnrollmentMode = mode === 'new_user_enroll' || mode === 'legacy_user_enroll';
  const cycleProgressPercent = Math.max(0, Math.min(100, (remainingSeconds / 30) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-authenticator-modal-title"
      data-testid="google-authenticator-modal"
      className="fixed inset-0 z-[110] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto font-sans"
    >
      <div className="w-full max-w-[540px] max-h-[95dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl text-slate-900 dark:text-slate-100 my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="google-authenticator-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight truncate"
              >
                {mode === 'new_user_enroll'
                  ? 'Ativar Google Autenticador'
                  : mode === 'legacy_user_enroll'
                  ? 'Google Autenticador Obrigatório'
                  : 'Verificação Google Autenticador'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {activeUser?.email || activeUser?.displayName || 'Autenticação em duas etapas (TOTP)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cancelar autenticação em duas etapas e sair"
            title="Cancelar e Sair"
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {isLoadingState ? (
            <div
              data-testid="google-authenticator-loading"
              className="py-10 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300"
            >
              <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
              <p className="text-sm font-medium">
                Verificando proteção Google Autenticador da conta...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Context Banner */}
              {mode === 'new_user_enroll' && (
                <div
                  data-testid="google-auth-new-user-notice"
                  className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-100 flex items-start gap-2.5"
                >
                  <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold mb-0.5">Ativação obrigatória para novos usuários</p>
                    <p className="text-blue-800 dark:text-blue-200 leading-relaxed">
                      Para concluir seu primeiro login no site, escaneie o QR Code abaixo no app{' '}
                      <strong>Google Autenticador</strong> e digite o código de 6 dígitos.
                    </p>
                  </div>
                </div>
              )}

              {mode === 'legacy_user_enroll' && (
                <div
                  data-testid="google-auth-legacy-user-notice"
                  className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2.5"
                >
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold mb-0.5">
                      Conta antiga sem Google Autenticador configurado
                    </p>
                    <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
                      O uso do <strong>Google Autenticador</strong> agora é obrigatório para todos os usuários.
                      Ative-o nesta etapa para liberar o acesso à sua conta.
                    </p>
                  </div>
                </div>
              )}

              {mode === 'verify_existing' && (
                <div
                  data-testid="google-auth-verify-notice"
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 flex items-start gap-2.5"
                >
                  <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white mb-0.5">
                      Autenticação em duas etapas exigida
                    </p>
                    <p className="leading-relaxed">
                      {useBackupCodeMode
                        ? 'Informe um dos seus códigos de recuperação de uso único (ex: ABCD-EFGH).'
                        : 'Abra o aplicativo Google Autenticador no seu celular e informe o código atual de 6 dígitos.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Enrollment Section: QR Code + Secret + Backup Codes */}
              {isEnrollmentMode && prepared && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-4 items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div className="flex flex-col items-center justify-center">
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt="QR Code para Google Autenticador"
                          data-testid="google-auth-qr-image"
                          className="w-40 h-40 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs"
                        />
                      ) : (
                        <div className="w-40 h-40 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex flex-col items-center justify-center p-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
                          <Smartphone className="w-6 h-6 mb-1.5 text-blue-600" />
                          <span>Use a chave manual ao lado no Google Autenticador</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 min-w-0">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          1. Escaneie ou copie a chave secreta
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          No Google Autenticador, toque em <strong>+</strong> &gt;{' '}
                          <strong>Ler um código QR</strong> ou <strong>Inserir chave de configuração</strong>.
                        </p>
                      </div>

                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <code
                          data-testid="google-auth-manual-secret"
                          className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 break-all select-all"
                        >
                          {formatTotpSecretForDisplay(prepared.secretBase32)}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyText(prepared.secretBase32, 'secret')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {copiedSecret ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Backup codes */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Códigos de recuperação (uso único)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyText(prepared.backupCodes.join('\n'), 'backup')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {copiedBackup ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copiados</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar códigos</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div
                      data-testid="google-auth-backup-codes"
                      className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
                    >
                      {prepared.backupCodes.map(code => (
                        <div
                          key={code}
                          className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 select-all"
                        >
                          {code}
                        </div>
                      ))}
                    </div>

                    <label className="flex items-center gap-2 pt-1 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={savedBackupAck}
                        onChange={e => setSavedBackupAck(e.target.checked)}
                        data-testid="google-auth-backup-ack"
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Salvei meus códigos de recuperação em local seguro</span>
                    </label>
                  </div>
                </div>
              )}

              {/* TOTP Countdown & Code Input */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="google-auth-code-input"
                    className="font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {isEnrollmentMode
                      ? '2. Digite o código de 6 dígitos para ativar'
                      : useBackupCodeMode
                      ? 'Código de recuperação'
                      : 'Código de 6 dígitos do Google Autenticador'}
                  </label>
                  {!useBackupCodeMode && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <Timer className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Expira em {remainingSeconds}s</span>
                    </span>
                  )}
                </div>

                {!useBackupCodeMode && (
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        remainingSeconds <= 5 ? 'bg-amber-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${cycleProgressPercent}%` }}
                    />
                  </div>
                )}

                <input
                  ref={inputRef}
                  id="google-auth-code-input"
                  data-testid="google-auth-code-input"
                  type="text"
                  inputMode={useBackupCodeMode ? 'text' : 'numeric'}
                  autoComplete="one-time-code"
                  maxLength={useBackupCodeMode ? 16 : 6}
                  value={codeInput}
                  onChange={e => {
                    const val = useBackupCodeMode
                      ? e.target.value.toUpperCase()
                      : e.target.value.replace(/\D/g, '').slice(0, 6);
                    setCodeInput(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder={useBackupCodeMode ? 'XXXX-XXXX' : '000000'}
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-center font-mono text-2xl tracking-[0.35em] font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  data-testid="google-auth-error"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 font-medium"
                >
                  {errorMessage}
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancel}
                    data-testid="google-auth-cancel-btn"
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Cancelar e Sair
                  </button>
                  {mode === 'verify_existing' && (
                    <button
                      type="button"
                      onClick={() => {
                        setUseBackupCodeMode(prev => !prev);
                        setCodeInput('');
                        setErrorMessage(null);
                      }}
                      data-testid="google-auth-toggle-backup-btn"
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {useBackupCodeMode ? 'Usar código do app' : 'Usar código de recuperação'}
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !codeInput.trim()}
                  data-testid="google-auth-submit-btn"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verificando...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>
                        {isEnrollmentMode ? 'Ativar e Entrar' : 'Verificar e Entrar'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
