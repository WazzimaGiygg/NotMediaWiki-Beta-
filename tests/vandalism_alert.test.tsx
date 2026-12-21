import { describe, it, expect } from 'vitest';
import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import {
  MANAGED_FEATURE_EXTENSIONS,
  isFeatureExtensionEnabled,
} from '../src/extensions';
import {
  detectPossibleVandalism,
  generateVandalismAlertProtocol,
  getVandalismAlertConfig,
  hasPossibleVandalismTemplate,
  prependPossibleVandalismTemplate,
  vandalismAlertExtension,
} from '../src/extensions/vandalismAlertExtension';
import { BUILTIN_MEDIAWIKI_TEMPLATES } from '../src/data/defaultTemplates';
import { expandWikitextTemplates, findBuiltinTemplate } from '../src/utils/templateEngine';
import { sanitizeWikiHtml } from '../src/utils/htmlSanitizer';
import { vandalismAlertSchema } from '../server/validation/schemas';

describe('Extensão VandalismAlert (ext-vandalism-alert)', () => {
  it('está registrada e habilitada por padrão em DEFAULT_EXTENSIONS e MANAGED_FEATURE_EXTENSIONS', () => {
    const ext = DEFAULT_EXTENSIONS.find(e => e.id === 'ext-vandalism-alert');
    expect(ext).toBeDefined();
    expect(ext?.enabled).toBe(true);
    expect(ext?.category).toBe('security');
    expect(MANAGED_FEATURE_EXTENSIONS.some(e => e.id === 'ext-vandalism-alert')).toBe(true);
    expect(isFeatureExtensionEnabled('vandalismAlert', DEFAULT_EXTENSIONS)).toBe(true);
    expect(
      isFeatureExtensionEnabled('vandalismAlert', [{ id: 'ext-vandalism-alert', enabled: false }])
    ).toBe(false);

    const cfg = getVandalismAlertConfig(DEFAULT_EXTENSIONS);
    expect(cfg.isActive).toBe(true);
    expect(cfg.allowIgnore).toBe(true);
    expect(cfg.autoInsertTemplate).toBe(true);
    expect(cfg.notifyAdminCentral).toBe(true);
    expect(cfg.templateName).toBe('Possível vandalismo');
  });

  it('registra e renderiza a predefinição {{Possível vandalismo}} com segurança', () => {
    expect(BUILTIN_MEDIAWIKI_TEMPLATES.some(t => t.id === 'tpl-possivel-vandalismo')).toBe(true);
    expect(findBuiltinTemplate('Possível vandalismo')?.id).toBe('tpl-possivel-vandalismo');
    expect(findBuiltinTemplate('Vandalismo suspeito')?.id).toBe('tpl-possivel-vandalismo');

    const result = expandWikitextTemplates(
      '{{Possível vandalismo|motivo=Esvaziamento da página|autor=EditorTeste|data=2026-12-21|protocolo=VND-2026-ABCD|gravidade=critica}}',
      { pageTitle: 'Artigo Teste' }
    );
    expect(result.wikitext).toContain('Possível vandalismo em revisão pela Central dos Administradores');
    expect(result.wikitext).toContain('data-vandalism-protocol="VND-2026-ABCD"');
    expect(result.wikitext).toContain('EditorTeste');

    const safe = sanitizeWikiHtml(result.wikitext);
    expect(safe).toContain('wiki-template-possible-vandalism');
    expect(safe).toContain('VND-2026-ABCD');
  });

  it('detecta remoção massiva, ofensas, spam de caracteres e termos personalizados', () => {
    const cfg = getVandalismAlertConfig([
      {
        ...vandalismAlertExtension,
        config: vandalismAlertExtension.config.map(p =>
          p.key === '$wgVandalismAlertCustomPatterns' ? { ...p, value: 'termo_proibido_wiki' } : p
        ),
      },
    ]);

    const prevLong = 'Texto enciclopédico legítimo e bem estruturado. '.repeat(10);
    const blanking = detectPossibleVandalism(
      {
        articleSlug: 'Historia',
        articleTitle: 'História',
        wikitext: 'apaguei',
        previousWikitext: prevLong,
      },
      cfg
    );
    expect(blanking.isSuspected).toBe(true);
    expect(blanking.byteDropPercent).toBeGreaterThan(90);
    expect(blanking.severity).toBe('critica');

    const offensive = detectPossibleVandalism(
      {
        articleSlug: 'Ciencia',
        articleTitle: 'Ciência',
        wikitext: 'Este artigo é um lixo completo hackeado por alguém.',
      },
      cfg
    );
    expect(offensive.isSuspected).toBe(true);
    expect(offensive.riskScore).toBeGreaterThanOrEqual(80);

    const repeatedChars = detectPossibleVandalism(
      {
        articleSlug: 'Teste',
        articleTitle: 'Teste',
        wikitext: 'kkkkkkkkkkkkkkkkkkkk',
      },
      cfg
    );
    expect(repeatedChars.isSuspected).toBe(true);

    const customHit = detectPossibleVandalism(
      {
        articleSlug: 'Custom',
        articleTitle: 'Custom',
        wikitext: 'Inserindo termo_proibido_wiki neste parágrafo.',
      },
      cfg
    );
    expect(customHit.isSuspected).toBe(true);

    const clean = detectPossibleVandalism(
      {
        articleSlug: 'Fisica',
        articleTitle: 'Física',
        wikitext:
          'A física é a ciência natural que estuda a matéria, sua constituição fundamental e seu movimento.',
        previousWikitext: 'A física é a ciência natural que estuda a matéria.',
      },
      cfg
    );
    expect(clean.isSuspected).toBe(false);
    expect(clean.riskScore).toBe(0);
  });

  it('não gera falso positivo por causa da própria predefinição {{Possível vandalismo}}', () => {
    const cleanWithTag =
      '{{Possível vandalismo|motivo=Remoção anterior|autor=Outro|data=2026-12-21|protocolo=VND-2026-1111|gravidade=alta}}\n\nA astronomia estuda os corpos celestes e fenômenos do universo observável.';
    const res = detectPossibleVandalism({
      articleSlug: 'Astronomia',
      articleTitle: 'Astronomia',
      wikitext: cleanWithTag,
    });
    expect(res.isSuspected).toBe(false);
  });

  it('adiciona a predefinição de forma idempotente e sanitiza delimitadores wikitext', () => {
    const protocol = generateVandalismAlertProtocol();
    expect(protocol).toMatch(/^VND-\d{4}-[A-Z0-9]{4}$/);

    const tagged = prependPossibleVandalismTemplate('Conteúdo da página', {
      reason: 'Motivo com | pipe e {chaves}',
      author: 'Editor1',
      protocol,
      severity: 'alta',
      date: '2026-12-21',
    });

    expect(hasPossibleVandalismTemplate(tagged)).toBe(true);
    expect(tagged).toContain(`protocolo=${protocol}`);
    expect(tagged).toContain('Conteúdo da página');
    expect(tagged.startsWith('{{Possível vandalismo|')).toBe(true);
    expect(tagged).not.toContain('pipe e {chaves}');

    // Idempotência: aplicar novamente não duplica a predefinição
    const taggedTwice = prependPossibleVandalismTemplate(tagged, {
      reason: 'Outro motivo',
      author: 'Editor2',
      protocol: 'VND-2026-ZZZZ',
      severity: 'critica',
    });
    expect(taggedTwice).toBe(tagged);
  });

  it('valida o payload do servidor com vandalismAlertSchema', () => {
    expect(
      vandalismAlertSchema.safeParse({
        protocol: 'VND-2026-AB12',
        articleSlug: 'Historia',
        articleTitle: 'História',
        authorName: 'EditorTeste',
        riskScore: 85,
        severity: 'critica',
        byteDropPercent: 95,
        reasons: ['Esvaziamento quase total da página.'],
        matchedPatterns: ['esvaziamento_total'],
        templateInserted: true,
        excerpt: 'apaguei',
      }).success
    ).toBe(true);

    expect(
      vandalismAlertSchema.safeParse({
        protocol: 'VND-2026-AB12',
        articleSlug: 'Historia',
        articleTitle: 'História',
        authorName: 'EditorTeste',
        riskScore: 150,
        severity: 'invalida',
      }).success
    ).toBe(false);
  });
});
