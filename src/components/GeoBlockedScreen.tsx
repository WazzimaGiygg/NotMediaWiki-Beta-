import React from 'react';
import { GlobeLock, ShieldAlert } from 'lucide-react';

interface GeoBlockedScreenProps {
  siteTitle: string;
  blockMessage: string;
  matchedCity?: string;
  matchedCidr?: string;
  detectedCity?: string;
  reason?: string;
}

export const GeoBlockedScreen: React.FC<GeoBlockedScreenProps> = ({
  siteTitle,
  blockMessage,
  matchedCity,
  matchedCidr,
  detectedCity,
  reason,
}) => {
  const blockedTarget = matchedCity || matchedCidr || detectedCity || "Santa Bárbara d'Oeste";

  return (
    <main
      role="main"
      aria-label="Conexão recusada por restrição geográfica de endereço IP"
      data-testid="geo-blocked-screen"
      className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 font-sans"
    >
      <section
        role="region"
        aria-label="Aviso de recusa de conexão por localização IP"
        className="max-w-lg w-full bg-slate-900 border border-rose-800/70 rounded-xl p-6 sm:p-8 space-y-5 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-rose-950 border border-rose-700/70 flex items-center justify-center text-rose-400 shrink-0">
            <GlobeLock className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              Extensão GeoIpBlocker (ext-geo-ip-blocker)
            </div>
            <h1 className="text-xl font-serif font-bold text-white mt-0.5">
              Conexão recusada
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-200 leading-relaxed">{blockMessage}</p>

        <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-3.5 space-y-1.5 text-xs font-mono text-slate-300">
          <div>
            <span className="text-slate-500">Plataforma:</span>{' '}
            <span className="text-slate-100 font-semibold">{siteTitle}</span>
          </div>
          <div>
            <span className="text-slate-500">Origem recusada:</span>{' '}
            <span className="text-rose-300">{blockedTarget}</span>
          </div>
          {reason && (
            <div className="text-slate-400 font-sans text-[11px] pt-0.5">{reason}</div>
          )}
        </div>

        <div className="pt-1 border-t border-slate-800 text-[11px] text-slate-400">
          Código HTTP 403 — A política ativa desta Wiki recusa conexões originadas desta localidade.
        </div>
      </section>
    </main>
  );
};
