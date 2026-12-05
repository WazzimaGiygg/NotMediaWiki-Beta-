import React, { useState } from 'react';
import { Scale, Shield, Globe, ChevronDown, ChevronUp, Info } from 'lucide-react';

export type BureaucratDecisionContext =
  | 'general'
  | 'checkuser'
  | 'ban_moderation'
  | 'arbitration'
  | 'unblock'
  | 'data_removal'
  | 'blp_ethics'
  | 'bureaucrat_governance';

export interface RegulatoryDecisionNoticeProps {
  context?: BureaucratDecisionContext;
  variant?: 'banner' | 'pre_decision';
  requireAcknowledgment?: boolean;
  acknowledged?: boolean;
  onAcknowledgedChange?: (checked: boolean) => void;
  compact?: boolean;
}

const CONTEXT_GUIDANCE: Record<
  BureaucratDecisionContext,
  { title: string; directive: string }
> = {
  general: {
    title: 'Conformidade Obrigatória Antes de Decisões Burocráticas',
    directive:
      'Toda deliberação administrativa deve observar finalidade legítima, proporcionalidade, transparência motivada e revisão humana fundamentada.',
  },
  checkuser: {
    title: 'Normas Aplicáveis à Verificação CheckUser e Cruzamento de Contas',
    directive:
      'Escores algorítmicos são meros indícios: é obrigatória a revisão humana antes de sancionar (Art. 20 LGPD e Art. 22 RGPD/GDPR), com sigilo absoluto de dados telemáticos e IPs mascarados (Arts. 10, 11 e 15 Marco Civil) e exposição de motivos proporcional (Art. 17 DSA).',
  },
  ban_moderation: {
    title: 'Normas Aplicáveis a Bloqueios, Alteração de Papéis e Exclusão de Contas',
    directive:
      'Qualquer suspensão, alteração de privilégio ou remoção exige motivação específica e objetiva (Statement of Reasons — Art. 17 DSA), preservação de canal de recurso (Art. 20 DSA), respeito à liberdade de expressão (Art. 19 Marco Civil) e minimização de dados cadastrais (Art. 6º LGPD e Art. 5º RGPD).',
  },
  arbitration: {
    title: 'Normas Aplicáveis a Votos e Acórdãos do Conselho de Arbitragem',
    directive:
      'Pareceres e sanções arbitrais devem registrar fundamentação clara, proporcional ao risco e livre de censura prévia (Art. 19 Marco Civil), assegurando contraditório, devido processo (Art. 47 Carta UE e Art. 20 DSA) e sigilo de dados pessoais nos autos (Art. 46 LGPD e RGPD Art. 5º).',
  },
  unblock: {
    title: 'Normas Aplicáveis à Reavaliação e Despacho de Desbloqueio',
    directive:
      'Pedidos de revisão concretizam o direito à reanálise humana e ao recurso interno (Art. 20 LGPD, Art. 22 RGPD e Art. 20 DSA). Indeferimentos devem apontar exatamente a regra descumprida e os fundamentos proporcionais da manutenção da medida.',
  },
  data_removal: {
    title: 'Normas Aplicáveis à Supressão (Oversight / RevDel) e Pedidos LGPD',
    directive:
      'Ponderar o direito de eliminação/apagamento do titular (Art. 18 LGPD e Art. 17 RGPD) com a liberdade de expressão e reserva judicial do Marco Civil (Arts. 19 e 21), preservando exclusivamente logs de auditoria em cofre sigiloso por 6 meses (Art. 15 Marco Civil).',
  },
  blp_ethics: {
    title: 'Normas Aplicáveis a Biografias de Pessoas Vivas (WP:BLP)',
    directive:
      'Em conflitos envolvendo honra, imagem e intimidade, aplicar minimização estrita de dados pessoais e sensíveis (Arts. 6º e 11 LGPD; Arts. 5º e 9º RGPD), equilibrando interesse público informativo (Art. 11 Carta UE) e retificação ou remoção cautelar proporcional.',
  },
  bureaucrat_governance: {
    title: 'Normas Aplicáveis a Governança de Extensões, Domínios e Anti-Spam',
    directive:
      'Mudanças globais de segurança, bloqueios preventivos e políticas automatizadas devem respeitar a proporcionalidade cibernética (Diretiva NIS2 e Art. 46 LGPD), confidencialidade de metadados (Diretiva ePrivacy) e neutralidade sem restrição arbitrária (Art. 3º Marco Civil e Art. 14 DSA).',
  },
};

export const REGULATORY_PILLARS = [
  {
    id: 'lgpd',
    title: 'LGPD (Lei nº 13.709/2018)',
    badge: 'Brasil',
    summary:
      'Princípios da finalidade, adequação, necessidade e não discriminação (Art. 6º); base legal explícita (Art. 7º); direitos de acesso, correção, anonimização e eliminação (Art. 18); revisão humana de decisões automatizadas (Art. 20) e segurança da informação (Art. 46).',
  },
  {
    id: 'marco_civil',
    title: 'Marco Civil da Internet (Lei nº 12.965/2014)',
    badge: 'Brasil',
    summary:
      'Proteção à privacidade e vedação à censura prévia (Arts. 3º e 19); sigilo, inviolabilidade e guarda controlada de registros de acesso por 180 dias apenas sob sigilo (Arts. 10, 11 e 15); remoção especial sem ordem judicial em violação íntima (Art. 21).',
  },
  {
    id: 'eu_norms',
    title: 'Normas Europeias da Informação (UE)',
    badge: 'RGPD • DSA • NIS2',
    summary:
      'RGPD/GDPR (Reg. UE 2016/679): minimização e limitação de finalidade (Art. 5º), apagamento (Art. 17) e intervenção humana obrigatória contra decisões puramente automatizadas (Art. 22). DSA (Reg. UE 2022/2065): fundamentação obrigatória de restrições (Statement of Reasons, Art. 17) e direito a recurso (Art. 20). Diretiva NIS2 (2022/2555), ePrivacy e Carta da UE (Arts. 7, 8, 11 e 47): sigilo de metadados e devido processo.',
  },
] as const;

export const RegulatoryDecisionNotice: React.FC<RegulatoryDecisionNoticeProps> = ({
  context = 'general',
  variant = 'banner',
  requireAcknowledgment = false,
  acknowledged = false,
  onAcknowledgedChange,
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(variant === 'banner' && !compact);
  const ctxMeta = CONTEXT_GUIDANCE[context] || CONTEXT_GUIDANCE.general;

  if (variant === 'pre_decision') {
    return (
      <div
        data-testid={`regulatory-pre-decision-${context}`}
        className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-[11px] text-slate-700 space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <Scale className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900">
                Aviso Regulatório Pré-Decisão — {ctxMeta.title}
              </div>
              <p className="text-slate-700 leading-relaxed mt-0.5">{ctxMeta.directive}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded(prev => !prev)}
            className="text-[10px] font-semibold text-blue-700 hover:text-blue-900 underline shrink-0 flex items-center gap-0.5 cursor-pointer"
          >
            <span>{expanded ? 'Ocultar normas' : 'Ver normas (LGPD / MCI / UE)'}</span>
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10px]">
          <div className="bg-white/90 border border-blue-200/80 rounded px-2 py-1.5">
            <strong className="text-blue-900 block">LGPD (Lei 13.709/18)</strong>
            <span>Arts. 6º, 7º, 18, 20 (revisão humana) e 46</span>
          </div>
          <div className="bg-white/90 border border-indigo-200/80 rounded px-2 py-1.5">
            <strong className="text-indigo-900 block">Marco Civil (Lei 12.965/14)</strong>
            <span>Arts. 3º, 10, 11, 15 (sigilo 180d), 19 e 21</span>
          </div>
          <div className="bg-white/90 border border-amber-200/80 rounded px-2 py-1.5">
            <strong className="text-amber-900 block">Normas Europeias (UE)</strong>
            <span>RGPD Arts. 5/17/22 • DSA Arts. 14/17/20 • NIS2</span>
          </div>
        </div>

        {expanded && (
          <div className="space-y-1.5 pt-1 border-t border-blue-200/70">
            {REGULATORY_PILLARS.map(pillar => (
              <div
                key={pillar.id}
                className="bg-white/90 border border-slate-200 rounded p-2 text-[10px] leading-relaxed text-slate-700"
              >
                <strong className="text-slate-900">{pillar.title}:</strong> {pillar.summary}
              </div>
            ))}
          </div>
        )}

        {requireAcknowledgment && onAcknowledgedChange && (
          <label className="flex items-start gap-2 pt-1.5 border-t border-blue-200/80 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={e => onAcknowledgedChange(e.target.checked)}
              className="mt-0.5 rounded border-blue-400 text-blue-700 focus:ring-blue-500"
            />
            <span className="text-[11px] font-medium text-slate-900 leading-snug">
              Confirmo que avaliei esta medida à luz da <strong>LGPD</strong>, do{' '}
              <strong>Marco Civil da Internet</strong> e das{' '}
              <strong>Normas Europeias da Informação (RGPD, DSA e NIS2)</strong>, assegurando proporcionalidade e motivação explícita antes de decidir.
            </span>
          </label>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid={`regulatory-banner-${context}`}
      className="bg-gradient-to-r from-slate-50 via-blue-50/60 to-amber-50/40 border border-blue-200/90 rounded-lg p-3.5 text-xs shadow-2xs space-y-2.5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="p-1.5 rounded-md bg-blue-100 text-blue-800 border border-blue-200 shrink-0 mt-0.5">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
              <span>{ctxMeta.title}</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                LGPD • Marco Civil • Normas Europeias (RGPD / DSA / NIS2)
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">{ctxMeta.directive}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded(prev => !prev)}
          className="px-2.5 py-1 bg-white hover:bg-blue-50 text-blue-800 border border-blue-200 rounded text-[11px] font-semibold flex items-center gap-1 shrink-0 self-start sm:self-center cursor-pointer transition-colors"
        >
          <Info className="w-3.5 h-3.5" />
          <span>{expanded ? 'Recolher Diretrizes Legais' : 'Consultar Diretrizes Legais'}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5 pt-1">
          {REGULATORY_PILLARS.map(pillar => (
            <div
              key={pillar.id}
              className="bg-white/95 border border-slate-200 rounded-lg p-3 space-y-1.5 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 flex items-center gap-1.5">
                  {pillar.id === 'lgpd' ? (
                    <Shield className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : pillar.id === 'marco_civil' ? (
                    <Scale className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>{pillar.title}</span>
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                  {pillar.badge}
                </span>
              </div>
              <p className="text-slate-600 leading-relaxed">{pillar.summary}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RegulatoryDecisionNotice;
