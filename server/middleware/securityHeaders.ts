import { Request, Response, NextFunction } from 'express';
import helmet, { HelmetOptions } from 'helmet';

/**
 * NMW.1F.C.1144.7EA — Perfil centralizado de cabeçalhos HTTP de segurança baseado no Helmet.
 * Referência: https://github.com/helmetjs/helmet
 *
 * Mantém compatibilidade total com:
 * - Incorporação de preview via CSP frame-ancestors (sem X-Frame-Options)
 * - Popups de autenticação Firebase Auth (COOP: same-origin-allow-popups)
 * - Mídia incorporada e PDFs de origem (COEP: false, CORP: cross-origin)
 * - Chamadas de vídeo e áudio do chat comunitário (Permissions-Policy: camera=(self), microphone=(self))
 */
export const CSP_FRAME_ANCESTORS_DIRECTIVE =
  "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog https://*.gstatic.com https://*.withgoogle.com https://*.run.app http://localhost:* http://127.0.0.1:*";

export const PERMISSIONS_POLICY_DIRECTIVE =
  'camera=(self), microphone=(self), geolocation=(), payment=()';

export const SECURITY_HEADERS_PROFILE = {
  updateId: 'NMW.1F.C.1144.7EA',
  referenceUrl: 'https://github.com/helmetjs/helmet',
  hstsMaxAgeSeconds: 31536000,
  referrerPolicy: 'strict-origin-when-cross-origin',
  crossOriginOpenerPolicy: 'same-origin-allow-popups',
  crossOriginResourcePolicy: 'cross-origin',
  permissionsPolicy: PERMISSIONS_POLICY_DIRECTIVE,
  frameAncestors: CSP_FRAME_ANCESTORS_DIRECTIVE,
  noStorePrefixes: ['/api/v1/auth', '/api/v1/security'],
} as const;

export function buildHelmetConfig(): HelmetOptions {
  return {
    contentSecurityPolicy: false, // Mantém compatibilidade com SPA/Vite; frame-ancestors aplicado separadamente
    crossOriginEmbedderPolicy: false, // Necessário para YouTube/PDFs/ativos externos
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Preserva Firebase Auth popups
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Permite previews e ativos estáticos/PDFs
    dnsPrefetchControl: { allow: false },
    frameguard: false, // Substituído por CSP frame-ancestors compatível com iframe do preview
    hsts: {
      maxAge: SECURITY_HEADERS_PROFILE.hstsMaxAgeSeconds,
      includeSubDomains: true,
    },
    ieNoOpen: true,
    noSniff: true,
    originAgentCluster: true,
    permittedCrossDomainPolicies: { permittedPolicies: 'none' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xssFilter: true, // Helmet v8 emite X-XSS-Protection: 0 (recomendação moderna)
  };
}

export function isNoStoreSensitivePath(pathname: string): boolean {
  const normalized = (pathname || '').toLowerCase();
  return SECURITY_HEADERS_PROFILE.noStorePrefixes.some(
    prefix => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

/**
 * Middleware Express que aplica Helmet endurecido, diretiva CSP frame-ancestors,
 * Permissions-Policy e bloqueio de cache em rotas sensíveis de autenticação e segurança.
 */
export function securityHeadersMiddleware() {
  const helmetHandler = helmet(buildHelmetConfig());

  return (req: Request, res: Response, next: NextFunction) => {
    helmetHandler(req, res, (err?: unknown) => {
      if (err) return next(err);

      res.removeHeader('X-Frame-Options');
      res.setHeader('Content-Security-Policy', CSP_FRAME_ANCESTORS_DIRECTIVE);
      res.setHeader('Referrer-Policy', SECURITY_HEADERS_PROFILE.referrerPolicy);
      res.setHeader('Permissions-Policy', PERMISSIONS_POLICY_DIRECTIVE);
      res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

      if (isNoStoreSensitivePath(req.path)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }

      next();
    });
  };
}
