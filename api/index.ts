import type { IncomingMessage, ServerResponse } from 'http';
import app from '../server/app.js';

function normalizeVercelApiUrl(req: IncomingMessage): void {
  const rawUrl = req.url || '/';
  if (rawUrl.startsWith('/api/v1') || rawUrl.startsWith('/api.php') || rawUrl.startsWith('/w/')) {
    return;
  }
  const qIdx = rawUrl.indexOf('?');
  if (qIdx !== -1) {
    const queryStr = rawUrl.slice(qIdx + 1);
    const params = new URLSearchParams(queryStr);
    const rewrittenPath = params.get('path') || params.get('__path');
    if (rewrittenPath) {
      params.delete('path');
      params.delete('__path');
      const cleanSubpath = rewrittenPath.replace(/^\/+/, '');
      const remaining = params.toString();
      req.url = `/api/${cleanSubpath}${remaining ? `?${remaining}` : ''}`;
    }
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    normalizeVercelApiUrl(req);
    return (app as any)(req, res);
  } catch (err: any) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: err?.message || 'Erro interno no servidor de API' }));
    }
  }
}
