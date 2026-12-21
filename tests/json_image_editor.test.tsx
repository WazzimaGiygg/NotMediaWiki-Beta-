import { describe, expect, it } from 'vitest';
import {
  buildJsonImageTemplateSnippet,
  compactPaintProjectForFirestore,
  createEmptyPaintProject,
  normalizePaintFileName,
  parseImportedPaintJson,
  sanitizeJsonImageId,
  sanitizeJsonImageWidth,
  sanitizePaintDataUrl,
  sanitizePaintHexColor,
  WAZZIMA_PAINT_JSON_SCHEMA,
} from '../src/utils/paintProject';
import { encodeImageDataToGifBlob } from '../src/utils/gifEncoder';
import { expandWikitextTemplates } from '../src/utils/templateEngine';
import { sanitizeWikiHtml } from '../src/utils/htmlSanitizer';
import { BUILTIN_MEDIAWIKI_TEMPLATES } from '../src/data/defaultTemplates';

describe('Editor de Imagens JSON (wazzima-paint-json/v1)', () => {
  it('cria e valida projeto vazio no schema oficial wazzima-paint-json/v1', () => {
    const project = createEmptyPaintProject('Pedro', 800, 520);
    expect(project.schema).toBe(WAZZIMA_PAINT_JSON_SCHEMA);
    expect(project.width).toBe(800);
    expect(project.height).toBe(520);
    expect(project.backgroundColor).toBe('#ffffff');
    expect(project.operations).toEqual([]);
  });

  it('importa JSON válido direto e encapsulado em { payload }', () => {
    const raw = JSON.stringify({
      payload: {
        schema: WAZZIMA_PAINT_JSON_SCHEMA,
        id: 'paint_demo_1',
        title: 'Fluxograma Wiki',
        author: 'WazzimaGiygg',
        width: 960,
        height: 540,
        backgroundColor: '#FFF',
        operations: [
          { kind: 'rect', color: '#1d4ed8', fillColor: '#bfdbfe', size: 2, fillMode: 'both', x: 10, y: 20, w: 100, h: 60 },
          { kind: 'stroke', tool: 'brush', color: '#000000', size: 4, points: [[1, 2], [10, 20]] },
          { kind: 'text', color: '#111111', fontFamily: 'Arial', fontSizePx: 18, bold: true, text: 'Olá', x: 30, y: 40 },
        ],
      },
    });
    const parsed = parseImportedPaintJson(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project.title).toBe('Fluxograma Wiki');
    expect(parsed.project.backgroundColor).toBe('#ffffff');
    expect(parsed.project.operations).toHaveLength(3);
  });

  it('rejeita JSON inválido, vazio ou com formato desconhecido e bloqueia data URLs inseguras', () => {
    expect(parseImportedPaintJson('').ok).toBe(false);
    expect(parseImportedPaintJson('{invalido').ok).toBe(false);
    expect(parseImportedPaintJson('{"foo":"bar"}').ok).toBe(false);
    expect(sanitizePaintDataUrl('data:text/html;base64,PHNjcmlwdD4=')).toBeUndefined();
    expect(sanitizePaintDataUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizePaintHexColor('red;background:url(x)', '#000000')).toBe('#000000');
  });

  it('compacta projeto removendo snapshot raster grande para caber no Firestore', () => {
    const proj = createEmptyPaintProject('Autor', 800, 520);
    proj.operations = [{ kind: 'line', color: '#000000', size: 2, x1: 0, y1: 0, x2: 100, y2: 100 }];
    proj.rasterSnapshotDataUrl = 'data:image/png;base64,' + 'A'.repeat(900_000);
    const compacted = compactPaintProjectForFirestore(proj, 850_000);
    expect(compacted.strippedSnapshot).toBe(true);
    expect(compacted.project.rasterSnapshotDataUrl).toBeUndefined();
    expect(compacted.sizeBytes).toBeLessThanOrEqual(850_000);
  });

  it('gera snippet {{ImagemJSON}} e sanitiza ID, largura e nome do arquivo', () => {
    expect(sanitizeJsonImageId('pimg_teste-01')).toBe('pimg_teste-01');
    expect(sanitizeJsonImageId('../evil<script>')).toBeNull();
    expect(sanitizeJsonImageWidth('640px')).toBe('640px');
    expect(sanitizeJsonImageWidth('9999px')).toBe('1600px');
    expect(sanitizeJsonImageWidth('50%')).toBe('50%');
    expect(normalizePaintFileName('Diagrama Árvore!.json', 'json')).toBe('Diagrama_Arvore.json');
    expect(
      buildJsonImageTemplateSnippet({
        id: 'pimg_abc_123',
        title: 'Meu Diagrama|Teste',
        width: '80%',
        align: 'esquerda',
      })
    ).toBe('{{ImagemJSON|id=pimg_abc_123|título=Meu Diagrama Teste|largura=80%|alinhamento=esquerda}}');
  });

  it('expande {{ImagemJSON}} com segurança e preserva o container em sanitizeWikiHtml', () => {
    const tpl = BUILTIN_MEDIAWIKI_TEMPLATES.find(t => t.id === 'tpl-imagem-json');
    expect(tpl).toBeDefined();

    const expanded = expandWikitextTemplates(
      '{{ImagemJSON|id=pimg_fluxo_01|título=Fluxo <script>alert(1)</script>|largura=640px|alinhamento=centro}}'
    );
    const safeHtml = sanitizeWikiHtml(expanded.wikitext);
    expect(safeHtml).toContain('data-json-image-id="pimg_fluxo_01"');
    expect(safeHtml).toContain('data-json-image-stage="true"');
    expect(safeHtml).toContain('max-width:640px');
    expect(safeHtml).not.toContain('<script>');

    const invalidExpanded = expandWikitextTemplates('{{ImagemJSON|id=bad"id<>}}');
    expect(invalidExpanded.wikitext).toContain('ID de imagem JSON inválido');

    const missingExpanded = expandWikitextTemplates('{{ImagemJSON}}');
    expect(missingExpanded.wikitext).toContain('Parâmetro ausente em {{ImagemJSON}}: id');

    const missingPlain = expandWikitextTemplates('{{ImagemJSON}}', { highlightDiagnostics: false });
    expect(missingPlain.wikitext).toContain('informe o identificador');
  });

  it('codifica ImageData em GIF89a válido', async () => {
    const data = new Uint8ClampedArray(2 * 2 * 4);
    data.fill(255);
    const blob = encodeImageDataToGifBlob({ width: 2, height: 2, data } as unknown as ImageData);
    expect(blob.type).toBe('image/gif');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 6))).toBe('GIF89a');
  });
});
