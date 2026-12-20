import type React from 'react';
import { describe, it, expect } from 'vitest';
import {
  extractYouTubeVideoInfo,
  parseYouTubeTimestamp,
  sanitizeYouTubeWidth,
  activateYouTubeEmbedFromElement,
  handleYouTubeEmbedClick,
  handleYouTubeEmbedKeyDown,
} from '../src/utils/youtubeEmbed';
import {
  expandWikitextTemplates,
  findBuiltinTemplate,
} from '../src/utils/templateEngine';
import { sanitizeWikiHtml } from '../src/utils/htmlSanitizer';
import { BUILTIN_MEDIAWIKI_TEMPLATES } from '../src/data/defaultTemplates';
import { ParsoidService } from '../server/services/parsoid';

describe('Predefinição {{YouTube}}', () => {
  describe('parseYouTubeTimestamp & sanitizeYouTubeWidth', () => {
    it('converte segundos, formato h/m/s e MM:SS/HH:MM:SS corretamente', () => {
      expect(parseYouTubeTimestamp('90')).toBe(90);
      expect(parseYouTubeTimestamp('45s')).toBe(45);
      expect(parseYouTubeTimestamp('1m30s')).toBe(90);
      expect(parseYouTubeTimestamp('1h2m3s')).toBe(3723);
      expect(parseYouTubeTimestamp('01:30')).toBe(90);
      expect(parseYouTubeTimestamp('1:02:03')).toBe(3723);
      expect(parseYouTubeTimestamp('invalido')).toBe(0);
    });

    it('normaliza larguras CSS seguras e limita extremos', () => {
      expect(sanitizeYouTubeWidth('640')).toBe('640px');
      expect(sanitizeYouTubeWidth('560px')).toBe('560px');
      expect(sanitizeYouTubeWidth('80%')).toBe('80%');
      expect(sanitizeYouTubeWidth('42rem')).toBe('42rem');
      expect(sanitizeYouTubeWidth('50px')).toBe('200px');
      expect(sanitizeYouTubeWidth('9999px')).toBe('1280px');
      expect(sanitizeYouTubeWidth('expression(alert(1))')).toBe('100%');
    });
  });

  describe('extractYouTubeVideoInfo', () => {
    const sampleId = 'dQw4w9WgXcQ';

    it('aceita múltiplos formatos oficiais de URL do YouTube e ID bruto', () => {
      const inputs = [
        sampleId,
        `https://www.youtube.com/watch?v=${sampleId}`,
        `https://youtu.be/${sampleId}`,
        `https://www.youtube.com/shorts/${sampleId}`,
        `https://www.youtube.com/embed/${sampleId}`,
        `https://www.youtube.com/live/${sampleId}`,
        `https://m.youtube.com/watch?v=${sampleId}`,
        `https://music.youtube.com/watch?v=${sampleId}`,
        `https://www.youtube-nocookie.com/embed/${sampleId}`,
        `youtu.be/${sampleId}`,
      ];

      for (const input of inputs) {
        const info = extractYouTubeVideoInfo(input);
        expect(info, `falhou para ${input}`).not.toBeNull();
        expect(info?.videoId).toBe(sampleId);
        expect(info?.embedUrl).toContain(`https://www.youtube-nocookie.com/embed/${sampleId}`);
        expect(info?.thumbnailUrl).toBe(`https://i.ytimg.com/vi/${sampleId}/hqdefault.jpg`);
        expect(info?.watchUrl).toContain(`https://www.youtube.com/watch?v=${sampleId}`);
      }
    });

    it('extrai tempo inicial da URL e prioriza parâmetro explícito inicio', () => {
      const fromUrl = extractYouTubeVideoInfo(
        `https://www.youtube.com/watch?v=${sampleId}&t=1m30s`
      );
      expect(fromUrl?.startSeconds).toBe(90);
      expect(fromUrl?.embedUrl).toContain('start=90');

      const override = extractYouTubeVideoInfo(
        `https://www.youtube.com/watch?v=${sampleId}&start=15`,
        '02:05'
      );
      expect(override?.startSeconds).toBe(125);
      expect(override?.embedUrl).toContain('start=125');
    });

    it('rejeita URLs inválidas, domínios falsos e esquemas maliciosos', () => {
      const badInputs = [
        '',
        'abc123',
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        `https://evil.com/watch?v=${sampleId}`,
        `https://youtube.com.evil.com/watch?v=${sampleId}`,
        `https://www.youtube.com/watch?v=curto`,
      ];

      for (const bad of badInputs) {
        expect(extractYouTubeVideoInfo(bad), `deveria rejeitar ${bad}`).toBeNull();
      }
    });
  });

  describe('Catálogo e expansão Wikitext', () => {
    it('registra YouTube e aliases no catálogo integrado', () => {
      expect(BUILTIN_MEDIAWIKI_TEMPLATES.some(t => t.id === 'tpl-youtube')).toBe(true);
      expect(findBuiltinTemplate('YouTube')?.id).toBe('tpl-youtube');
      expect(findBuiltinTemplate('YT')?.id).toBe('tpl-youtube');
      expect(findBuiltinTemplate('Vídeo YouTube')?.id).toBe('tpl-youtube');
    });

    it('expande {{YouTube}} para card click-to-play seguro e preserva após sanitização cliente e servidor', () => {
      const result = expandWikitextTemplates(
        '{{YouTube|url=https://youtu.be/dQw4w9WgXcQ?t=1m30s|título=Aula de Teste|largura=640px}}',
        { pageTitle: 'Teste' }
      );

      expect(result.wikitext).toContain('data-youtube-id="dQw4w9WgXcQ"');
      expect(result.wikitext).toContain('data-youtube-start="90"');
      expect(result.wikitext).toContain('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
      expect(result.wikitext).toContain('data-youtube-trigger="true"');
      expect(result.wikitext).toContain('a partir de 1:30');
      expect(result.wikitext).not.toMatch(/<iframe\b/i);
      expect(result.wikitext).not.toMatch(/<script\b/i);
      expect(result.wikitext).not.toMatch(/<button\b/i);

      const clientSafe = sanitizeWikiHtml(result.wikitext);
      expect(clientSafe).toContain('data-youtube-id="dQw4w9WgXcQ"');
      expect(clientSafe).toContain('data-youtube-trigger="true"');
      expect(clientSafe).not.toMatch(/<iframe\b/i);

      const serverParsoid = new ParsoidService();
      const serverResult = serverParsoid.parse(result.wikitext, 'Teste');
      expect(serverResult.html).toContain('data-youtube-id="dQw4w9WgXcQ"');
      expect(serverResult.html).toContain('data-youtube-trigger="true"');
      expect(serverResult.html).toContain('role="button"');
      expect(serverResult.html).toContain('tabindex="0"');
      expect(serverResult.html).toContain('<figure');
      expect(serverResult.html).toContain('<figcaption');
      expect(serverResult.html).not.toMatch(/<iframe\b/i);
    });

    it('exibe aviso amigável quando URL está ausente ou inválida', () => {
      const missingDiag = expandWikitextTemplates('{{YouTube}}', { pageTitle: 'Teste' });
      expect(missingDiag.wikitext).toContain('Parâmetro ausente em {{YouTube}}: url');

      const missingFriendly = expandWikitextTemplates('{{YouTube}}', {
        pageTitle: 'Teste',
        highlightDiagnostics: false,
      });
      expect(missingFriendly.wikitext).toContain('Predefinição {{YouTube}}');

      const invalid = expandWikitextTemplates('{{YT|url=https://malicioso.example/video}}', {
        pageTitle: 'Teste',
      });
      expect(invalid.wikitext).toContain('URL do YouTube inválida');
    });

    it('suporta hidratação click-to-play via clique e teclado sem duplicar iframe', () => {
      const makeMockCard = (videoId: string, start: string, title: string) => {
        const createdIframes: Array<{
          src: string;
          title: string;
          allow: string;
          allowFullscreen: boolean;
          referrerPolicy: string;
          loading: string;
          className: string;
        }> = [];
        const stageAttrs = new Map<string, string>();
        const figureAttrs = new Map<string, string>([
          ['data-youtube-id', videoId],
          ['data-youtube-start', start],
          ['data-youtube-title', title],
        ]);
        const stage = {
          textContent: 'placeholder',
          getAttribute: (k: string) => stageAttrs.get(k) ?? null,
          setAttribute: (k: string, v: string) => {
            stageAttrs.set(k, v);
          },
          querySelector: (sel: string) =>
            sel === 'iframe' ? (createdIframes[0] ?? null) : null,
          appendChild: (node: (typeof createdIframes)[number]) => {
            createdIframes.push(node);
          },
        };
        const figure = {
          getAttribute: (k: string) => figureAttrs.get(k) ?? null,
          setAttribute: (k: string, v: string) => {
            figureAttrs.set(k, v);
          },
          closest: (sel: string) =>
            sel.includes('wiki-template-youtube') ? figure : null,
          querySelector: (sel: string) =>
            sel.includes('data-youtube-stage') ? stage : null,
        };
        const trigger = {
          closest: (sel: string) => {
            if (sel === 'a[data-youtube-external-link], figcaption a') return null;
            if (sel === '[data-youtube-trigger="true"]') return trigger;
            if (sel.includes('wiki-template-youtube')) return figure;
            return null;
          },
        };
        const externalLink = {
          closest: (sel: string) =>
            sel === 'a[data-youtube-external-link], figcaption a' ? externalLink : null,
        };
        return { figure, trigger, externalLink, createdIframes };
      };

      const prevDocument = globalThis.document;
      globalThis.document = {
        createElement: () => ({
          src: '',
          title: '',
          allow: '',
          allowFullscreen: false,
          referrerPolicy: '',
          loading: '',
          className: '',
        }),
      } as unknown as Document;

      try {
        // Clique no botão de reprodução
        const card1 = makeMockCard('dQw4w9WgXcQ', '45', 'Vídeo Demo');
        let prevented = false;
        let stopped = false;
        const handled = handleYouTubeEmbedClick({
          target: card1.trigger,
          preventDefault: () => {
            prevented = true;
          },
          stopPropagation: () => {
            stopped = true;
          },
        } as unknown as React.MouseEvent<HTMLElement>);

        expect(handled).toBe(true);
        expect(prevented).toBe(true);
        expect(stopped).toBe(true);
        expect(card1.createdIframes.length).toBe(1);
        expect(card1.createdIframes[0].src).toBe(
          'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&autoplay=1&start=45'
        );

        // Chamar novamente não deve duplicar
        expect(
          activateYouTubeEmbedFromElement(card1.figure as unknown as HTMLElement)
        ).toBe(true);
        expect(card1.createdIframes.length).toBe(1);

        // Teclado (Enter) ativa novo card
        const card2 = makeMockCard('dQw4w9WgXcQ', '0', 'Outro Vídeo');
        const keyHandled = handleYouTubeEmbedKeyDown({
          key: 'Enter',
          target: card2.trigger,
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.KeyboardEvent<HTMLElement>);
        expect(keyHandled).toBe(true);
        expect(card2.createdIframes.length).toBe(1);

        // Clique no link externo "Abrir no YouTube" não intercepta
        const card3 = makeMockCard('dQw4w9WgXcQ', '0', 'Link Externo');
        const linkHandled = handleYouTubeEmbedClick({
          target: card3.externalLink,
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.MouseEvent<HTMLElement>);
        expect(linkHandled).toBe(false);
        expect(card3.createdIframes.length).toBe(0);

        // ID inválido nunca monta iframe
        const badCard = makeMockCard('javascript:alert(1)', '0', 'Malicioso');
        expect(
          activateYouTubeEmbedFromElement(badCard.figure as unknown as HTMLElement)
        ).toBe(false);
        expect(badCard.createdIframes.length).toBe(0);
      } finally {
        globalThis.document = prevDocument;
      }
    });
  });
});
