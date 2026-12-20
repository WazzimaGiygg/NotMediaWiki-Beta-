import sanitizeHtml from 'sanitize-html';

export const PARSOID_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'p', 'a', 'span', 'div', 'center', 'b', 'i', 'strong', 'em', 'strike', 'code', 'pre',
    'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'blockquote', 'cite', 'sub', 'sup', 'br', 'hr', 'img', 'section', 'figure', 'figcaption',
  ],
  allowedAttributes: {
    '*': ['class', 'id', 'title', 'align', 'style', 'data-*', 'role', 'tabindex', 'aria-label', 'aria-hidden'],
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan', 'scope'],
  },
  allowedStyles: {
    '*': {
      'text-align': [/^(?:left|right|center|justify|start|end)$/i],
      'max-width': [/^\d{1,4}(?:\.\d+)?(?:px|%|rem)$/i],
      width: [/^(?:0|100%|\d{1,4}(?:\.\d+)?(?:px|%|rem))$/i],
      height: [/^(?:0|\d{1,4}(?:\.\d+)?(?:px|%|rem))$/i],
      'aspect-ratio': [/^\d+\s*\/\s*\d+$/],
      display: [/^(?:block|inline-block|flex)$/i],
      'margin-left': [/^\d{1,3}px$/i],
      'border-top': [/^\d{1,2}px\s+solid\s+transparent$/i],
      'border-bottom': [/^\d{1,2}px\s+solid\s+transparent$/i],
      'border-left': [/^\d{1,2}px\s+solid\s+#[0-9a-f]{3,6}$/i],
    },
  },
  allowedSchemes: ['http', 'https', 'mailto'],
};

const escapeServerHtml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export interface TocItem {
  id: string;
  level: number;
  text: string;
  number: string;
}

export interface ParseResult {
  html: string;
  toc: TocItem[];
  categories: string[];
  internalLinks: string[];
  externalLinks: string[];
  references: string[];
  ast: any[];
  parseTimeMs: number;
}

export class ParsoidService {
  /**
   * Transforms Wikitext markup into semantic HTML5, TOC, references and AST
   */
  public parse(wikitext: string, pageTitle: string = 'Page'): ParseResult {
    const startTime = performance.now();
    const categories: string[] = [];
    const internalLinks: string[] = [];
    const externalLinks: string[] = [];
    const references: string[] = [];
    const toc: TocItem[] = [];
    const ast: any[] = [];

    let processed = wikitext || '';

    // Mask <nowiki>, <syntaxhighlight>, <source>, <pre>, and fenced code blocks before stripping comments/categories
    const maskedCodeBlocks: string[] = [];
    const maskCode = (block: string): string => {
      const idx = maskedCodeBlocks.length;
      maskedCodeBlocks.push(block);
      return `@@SERVER_PARSOID_CODE_${idx}@@`;
    };
    processed = processed
      .replace(/<nowiki>([\s\S]*?)<\/nowiki>/gi, full => maskCode(full))
      .replace(/<(?:syntaxhighlight|source)(?:\s+lang=["']?([a-zA-Z0-9_-]+)["']?)?>([\s\S]*?)<\/(?:syntaxhighlight|source)>/gi, full => maskCode(full))
      .replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, full => maskCode(full))
      .replace(/<pre(?:\s+class=["']?([^"'>]+)["']?)?>([\s\S]*?)<\/pre>/gi, full => maskCode(full))
      .replace(/<!--[\s\S]*?-->/g, '');

    processed = processed.replace(/__HIDDENCAT__/g, '');

    // 1. Extract and process Categories: [[Category:Foo]] / [[Categoria:Foo|SortKey]]
    processed = processed.replace(/\[\[\s*(?:Category|Categoria)\s*:([^\]]+)\]\]/gi, (_, cat) => {
      const pipeIdx = cat.indexOf('|');
      const cleanCat = (pipeIdx === -1 ? cat : cat.slice(0, pipeIdx))
        .replace(/_/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const sortKey = pipeIdx === -1 ? undefined : cat.slice(pipeIdx + 1).trim();
      if (!cleanCat) return '';
      if (!categories.some(c => c.toLowerCase() === cleanCat.toLowerCase())) {
        categories.push(cleanCat);
      }
      ast.push({ type: 'Category', name: cleanCat, ...(sortKey !== undefined ? { sortKey } : {}) });
      return '';
    });

    // 2. Extract <ref> tags (supporting <ref>, <ref name="...">, <ref name="..." />, <ref group="...">)
    let refCounter = 1;
    const namedRefs = new Map<string, { index: number; text: string; group?: string; count: number }>();

    processed = processed.replace(/<ref(?:\s+([^>]*?))?(?:\/>|>([\s\S]*?)<\/ref>)/gi, (_, rawAttrs, content) => {
      let name: string | undefined;
      let group: string | undefined;

      if (rawAttrs) {
        const nameMatch = rawAttrs.match(/name\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s/>]+))/i);
        if (nameMatch) {
          name = (nameMatch[1] || nameMatch[2] || nameMatch[3]).trim();
        }
        const groupMatch = rawAttrs.match(/group\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s/>]+))/i);
        if (groupMatch) {
          group = (groupMatch[1] || groupMatch[2] || groupMatch[3]).trim();
        }
      }

      const trimmed = content ? content.trim() : '';
      let refIdx: number;
      let refText: string;
      let occurrence = 0;

      if (name && namedRefs.has(name)) {
        const existing = namedRefs.get(name)!;
        refIdx = existing.index;
        refText = existing.text || trimmed;
        if (!existing.text && trimmed) {
          existing.text = trimmed;
        }
        existing.count += 1;
        occurrence = existing.count;
      } else {
        refIdx = refCounter++;
        refText = trimmed;
        if (name) {
          namedRefs.set(name, { index: refIdx, text: trimmed, group, count: 0 });
        }
        references.push(refText);
      }

      const refAnchorId = occurrence === 0 ? `cite_ref-${refIdx}` : `cite_ref-${refIdx}_${occurrence}`;
      const noteAnchorId = `cite_note-${refIdx}`;

      ast.push({
        type: 'Reference',
        index: refIdx,
        name,
        group,
        text: refText,
        refId: refAnchorId,
        noteId: noteAnchorId,
        occurrence,
      });

      return `<sup class="reference" id="${refAnchorId}"><a href="#${noteAnchorId}" class="cite-ref-link text-blue-600 dark:text-blue-400 hover:underline font-mono text-xs" data-ref-index="${refIdx}">[${refIdx}]</a></sup>`;
    });

    // Remove standalone <references /> or {{reflist}} tags from inline content
    processed = processed.replace(/<references\s*\/?>/gi, '');
    processed = processed.replace(/\{\{reflist\}\}/gi, '');

    // 3. Process Infoboxes: {{Infobox ... }}
    processed = processed.replace(/\{\{Infobox\s+([a-zA-Z0-9_\-\s]+)\n([\s\S]*?)\n\}\}/gi, (_, type, body) => {
      const rows: { key: string; value: string }[] = [];
      const lines = body.split('\n');
      let currentKey = '';
      let currentValue = '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('|')) {
          if (currentKey) {
            rows.push({ key: currentKey, value: currentValue.trim() });
          }
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx !== -1) {
            currentKey = trimmed.substring(1, eqIdx).trim();
            currentValue = trimmed.substring(eqIdx + 1).trim();
          }
        } else if (currentKey) {
          currentValue += '\n' + trimmed;
        }
      }
      if (currentKey) {
        rows.push({ key: currentKey, value: currentValue.trim() });
      }

      ast.push({ type: 'Infobox', subType: type.trim(), rows });

      const labelMap: Record<string, string> = {
        developer: 'Desenvolvedor',
        desenvolvedor: 'Desenvolvedor',
        author: 'Autor',
        autor: 'Autor',
        maintainer: 'Mantenedor',
        mantenedor: 'Mantenedor',
        email: 'E-mail',
        'e-mail': 'E-mail',
        contact_email: 'E-mail de Contato',
        initial_release: 'Lançamento Inicial',
        latest_release_version: 'Versão Atual',
        version: 'Versão',
        versao: 'Versão',
        latest_release_date: 'Data da Versão',
        status: 'Status',
        programming_language: 'Linguagem',
        linguagem: 'Linguagem',
        operating_system: 'Sistema Operacional',
        sistema_operacional: 'Sistema Operacional',
        platform: 'Plataforma',
        plataforma: 'Plataforma',
        genre: 'Categoria',
        category: 'Categoria',
        categoria: 'Categoria',
        license: 'Licença',
        licenca: 'Licença',
        repository: 'Repositório',
        repositorio: 'Repositório',
        website: 'Site Oficial',
        site: 'Site Oficial',
        support_url: 'Suporte',
        suporte: 'Suporte',
        documentation: 'Documentação',
        key_characteristics: 'Características',
        tag: 'Tag Exclusiva',
        role: 'Função',
        papel: 'Função',
        funcao: 'Função',
        location: 'Localização',
        localizacao: 'Localização',
        languages: 'Idiomas',
        idiomas: 'Idiomas',
        joined: 'Membro desde',
        membro_desde: 'Membro desde',
        specialties: 'Especialidades',
        especialidades: 'Especialidades',
        interesses: 'Interesses',
        github: 'GitHub',
        social: 'Rede Social',
      };

      const titleRow = rows.find(r => ['name', 'nome'].includes(r.key.toLowerCase()) && r.value.trim());
      const logoRow = rows.find(r => ['logo', 'image', 'imagem'].includes(r.key.toLowerCase()) && r.value.trim());
      const captionRow = rows.find(r => ['caption', 'legenda'].includes(r.key.toLowerCase()) && r.value.trim());
      const infoboxTitle = titleRow?.value.trim() || pageTitle;

      let infoboxHtml = `<aside class="infobox float-right clear-right ml-6 mb-4 w-72 md:w-80 border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 rounded p-4 text-sm shadow-sm">`;
      infoboxHtml += `<div class="font-bold text-center text-base pb-2 mb-3 border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">${escapeServerHtml(infoboxTitle)}</div>`;

      if (logoRow && /^(https?:\/\/|\/assets\/)/i.test(logoRow.value.trim())) {
        const safeSrc = escapeServerHtml(logoRow.value.trim());
        infoboxHtml += `<div class="mb-3 flex flex-col items-center gap-1.5 pb-2 border-b border-slate-200/70 dark:border-slate-800/70">`;
        infoboxHtml += `<img src="${safeSrc}" alt="${escapeServerHtml(infoboxTitle)}" class="max-h-24 w-auto object-contain rounded" />`;
        if (captionRow) {
          infoboxHtml += `<span class="text-[11px] text-slate-500 dark:text-slate-400 text-center">${escapeServerHtml(captionRow.value.trim())}</span>`;
        }
        infoboxHtml += `</div>`;
      }

      infoboxHtml += `<table class="w-full text-xs border-collapse">`;
      for (const row of rows) {
        const lowerKey = row.key.toLowerCase().replace(/\s+/g, '_');
        if (['name', 'nome', 'logo', 'image', 'imagem', 'caption', 'legenda'].includes(lowerKey)) continue;
        if (!row.value || !row.value.trim()) continue;

        const prettyKey = escapeServerHtml(labelMap[lowerKey] || row.key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()));
        const trimmedVal = row.value.trim();
        let formattedVal: string;

        if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmedVal)) {
          const safeEmail = escapeServerHtml(trimmedVal);
          formattedVal = `<a href="mailto:${safeEmail}" class="text-blue-600 dark:text-blue-400 underline break-all">${safeEmail}</a>`;
        } else if (/^https?:\/\/[^\s<>"']+$/i.test(trimmedVal)) {
          const display = trimmedVal.replace(/^https?:\/\//i, '').replace(/\/$/, '');
          formattedVal = `<a href="${escapeServerHtml(trimmedVal)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 dark:text-blue-400 underline break-all">${escapeServerHtml(display)}</a>`;
        } else {
          const linkTokens: string[] = [];
          const masked = trimmedVal
            .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => escapeServerHtml((label || target).trim()))
            .replace(/\[(https?:\/\/[^\s\]"'<>]+)\s+([^\]]+)\]/g, (_, url, text) => {
              const idx = linkTokens.length;
              linkTokens.push(
                `<a href="${escapeServerHtml(url)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 dark:text-blue-400 underline">${escapeServerHtml(text)}</a>`
              );
              return `@@SRV_INFOBOX_TOK_${idx}@@`;
            });
          formattedVal = escapeServerHtml(masked).replace(/@@SRV_INFOBOX_TOK_(\d+)@@/g, (_, idx) => linkTokens[Number(idx)] || '');
        }

        infoboxHtml += `<tr class="border-b border-slate-100 dark:border-slate-800/60"><th class="text-left font-semibold py-1.5 pr-2 align-top text-slate-700 dark:text-slate-300 w-2/5">${prettyKey}</th><td class="py-1.5 text-slate-600 dark:text-slate-400 break-words">${formattedVal}</td></tr>`;
      }
      infoboxHtml += `</table></aside>`;
      return infoboxHtml;
    });

    // 4. Tables: {| class="wikitable" ... |}
    processed = processed.replace(/\{\|([\s\S]*?)\|\}/g, (_, tableContent) => {
      const rows = tableContent.split('\n|-');
      let tableHtml = `<div class="overflow-x-auto my-5"><table class="wikitable min-w-full text-left text-sm border border-slate-300 dark:border-slate-700 border-collapse">`;
      
      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];
        const lines = row.split('\n').filter((l: string) => l.trim().length > 0 && !l.trim().startsWith('class='));
        if (lines.length === 0) continue;

        tableHtml += `<tr class="border-b border-slate-200 dark:border-slate-700 hover:bg-slate-50/50 dark:hover:bg-slate-800/40">`;
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('!')) {
            // Header cells: ! Col 1 !! Col 2
            const headers = trimmed.substring(1).split('!!');
            for (const h of headers) {
              tableHtml += `<th class="bg-slate-100 dark:bg-slate-800 px-3 py-2 font-semibold text-slate-900 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700">${h.trim()}</th>`;
            }
          } else if (trimmed.startsWith('|')) {
            // Data cells: | Cell 1 || Cell 2
            const cells = trimmed.substring(1).split('||');
            for (const c of cells) {
              tableHtml += `<td class="px-3 py-2 text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700">${c.trim()}</td>`;
            }
          }
        }
        tableHtml += `</tr>`;
      }

      tableHtml += `</table></div>`;
      ast.push({ type: 'Table', rowsCount: rows.length });
      return tableHtml;
    });

    // 5. Headings: == H2 ==, === H3 ===, ==== H4 ====
    let sectionCounters = [0, 0, 0];
    processed = processed.replace(/^(={2,4})\s*([^=]+?)\s*\1[ \t]*$/gm, (_, levelMarks, headingText) => {
      const level = levelMarks.length; // 2, 3, or 4
      const cleanTitle = headingText.trim();
      const slugId = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

      if (level === 2) {
        sectionCounters[0]++;
        sectionCounters[1] = 0;
        sectionCounters[2] = 0;
        toc.push({ id: slugId, level: 2, text: cleanTitle, number: `${sectionCounters[0]}` });
      } else if (level === 3) {
        sectionCounters[1]++;
        sectionCounters[2] = 0;
        toc.push({ id: slugId, level: 3, text: cleanTitle, number: `${sectionCounters[0]}.${sectionCounters[1]}` });
      } else if (level === 4) {
        sectionCounters[2]++;
        toc.push({ id: slugId, level: 4, text: cleanTitle, number: `${sectionCounters[0]}.${sectionCounters[1]}.${sectionCounters[2]}` });
      }

      ast.push({ type: 'Heading', level, text: cleanTitle, id: slugId });

      if (level === 2) {
        return `<h2 id="${slugId}" class="group text-xl font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-1.5 mt-8 mb-3 flex items-center justify-between"><span>${cleanTitle}</span><a href="#${slugId}" class="opacity-0 group-hover:opacity-100 text-xs text-slate-400 hover:text-blue-500 ml-2">#</a></h2>`;
      } else if (level === 3) {
        return `<h3 id="${slugId}" class="text-lg font-medium text-slate-900 dark:text-slate-100 mt-6 mb-2">${cleanTitle}</h3>`;
      } else {
        return `<h4 id="${slugId}" class="text-base font-medium text-slate-800 dark:text-slate-200 mt-4 mb-2">${cleanTitle}</h4>`;
      }
    });

    // 6. Bold & Italics
    processed = processed
      .replace(/'''''([^']+)'''''/g, '<strong><em>$1</em></strong>')
      .replace(/'''([^']+)'''/g, '<strong>$1</strong>')
      .replace(/''([^']+)''/g, '<em>$1</em>');

    // 7. Internal Links: [[Target|Text]], [[Target]], or [[:Categoria:Foo]]
    processed = processed.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => {
      const rawTarget = target.trim();
      const linkTarget = rawTarget.replace(/^:/, '').trim();
      const displayLabel = (label || linkTarget).trim();
      internalLinks.push(linkTarget);
      ast.push({ type: 'InternalLink', target: linkTarget, label: displayLabel });

      // If user link
      if (linkTarget.startsWith('User:')) {
        return `<a href="#/user/${encodeURIComponent(linkTarget.replace('User:', ''))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeServerHtml(displayLabel)}</a>`;
      }
      return `<a href="#/wiki/${encodeURIComponent(linkTarget.replace(/ /g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeServerHtml(displayLabel)}</a>`;
    });

    // 8. External Links: [http://... Anchor text]
    processed = processed.replace(/\[(https?:\/\/[^\s"'<>]+)\s+([^\]]+)\]/g, (_, url, text) => {
      externalLinks.push(url);
      return `<a href="${escapeServerHtml(url)}" target="_blank" rel="noopener noreferrer" class="external-link text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5">${escapeServerHtml(text)} <span class="text-[10px] text-slate-400">↗</span></a>`;
    });

    // 9. Unordered & Ordered Lists
    processed = processed.replace(/^(\*{1,3})\s+(.+)$/gm, (_, stars, item) => {
      const indent = stars.length;
      return `<li class="ml-${indent * 4} list-disc text-slate-700 dark:text-slate-300 my-1">${item.trim()}</li>`;
    });

    processed = processed.replace(/^(#{1,3})\s+(.+)$/gm, (_, hashes, item) => {
      const indent = hashes.length;
      return `<li class="ml-${indent * 4} list-decimal text-slate-700 dark:text-slate-300 my-1">${item.trim()}</li>`;
    });

    // 10. Indented talk replies (like ::Great news!)
    processed = processed.replace(/^(:{1,4})\s*(.+)$/gm, (_, colons, text) => {
      const depth = colons.length * 16;
      return `<div class="border-l-2 border-slate-300 dark:border-slate-700 pl-3 my-2 text-slate-700 dark:text-slate-300" style="margin-left: ${depth}px;">${text.trim()}</div>`;
    });

    // Restore masked code blocks before step 11 formatting
    processed = processed.replace(/@@SERVER_PARSOID_CODE_(\d+)@@/g, (_, idx) => maskedCodeBlocks[Number(idx)] || '');

    // 11. Code blocks: <syntaxhighlight lang="...">, <source lang="...">, ```lang, <pre>, and inline `code`
    processed = processed.replace(/<(?:syntaxhighlight|source)(?:\s+lang=["']?([a-zA-Z0-9_-]+)["']?)?>([\s\S]*?)<\/(?:syntaxhighlight|source)>/gi, (_, lang, code) => {
      const language = (lang || 'javascript').toLowerCase();
      const cleanCode = code.replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<pre class="language-${language}"><code class="language-${language}">${cleanCode}</code></pre>`;
    });

    processed = processed.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const language = (lang || 'markup').toLowerCase();
      const cleanCode = code.replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<pre class="language-${language}"><code class="language-${language}">${cleanCode}</code></pre>`;
    });

    processed = processed.replace(/<pre(?:\s+class=["']?([^"'>]+)["']?)?>([\s\S]*?)<\/pre>/gi, (_, customClass, code) => {
      const langClass = customClass || 'language-none';
      const cleanCode = code.replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<pre class="${langClass}"><code class="${langClass}">${cleanCode}</code></pre>`;
    });

    processed = processed.replace(/`([^`]+)`/g, '<code class="bg-slate-100 text-pink-600 px-1.5 py-0.5 rounded text-xs font-mono">$1</code>');

    // 12. Paragraphs & Line Breaks
    const paragraphs = processed.split(/\n{2,}/);
    const htmlBlocks = paragraphs.map(p => {
      const trimmed = p.trim();
      if (!trimmed) return '';
      if (/^<(?:h[1-6]|p|aside|div|li|ul|ol|table|pre|blockquote|nav|section|center|figure|hr)(?:\s|>|\/)/i.test(trimmed)) {
        return trimmed;
      }
      return `<p class="leading-relaxed text-slate-800 dark:text-slate-300 mb-4 font-serif text-[16px]">${trimmed.replace(/\n/g, '<br/>')}</p>`;
    });

    let finalHtml = htmlBlocks.join('\n');

    // Append references list at the end if references were parsed
    if (references.length > 0 && !finalHtml.includes('id="references"')) {
      let refListHtml = `<div class="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800"><h3 class="text-sm font-semibold uppercase tracking-wider text-slate-500 mb-2">Sources & Citations</h3><ol class="space-y-1 text-xs text-slate-600 dark:text-slate-400">`;
      references.forEach((ref, idx) => {
        const num = idx + 1;
        refListHtml += `<li id="cite_note-${num}" class="flex items-start gap-2"><span class="text-slate-400 select-none">${num}.</span><span>${ref}</span></li>`;
      });
      refListHtml += `</ol></div>`;
      finalHtml += refListHtml;
    }

    const parseTimeMs = Math.round((performance.now() - startTime) * 100) / 100;

    const sanitizedHtml = sanitizeHtml(finalHtml, PARSOID_SANITIZE_OPTIONS);

    return {
      html: sanitizedHtml,
      toc,
      categories,
      internalLinks,
      externalLinks,
      references,
      ast,
      parseTimeMs,
    };
  }

  /**
   * Tokenizes wikitext into grammar nodes for AST visualizer
   */
  public tokenize(wikitext: string) {
    const tokens: Array<{ type: string; start: number; end: number; preview: string }> = [];
    const lines = wikitext.split('\n');
    let offset = 0;

    for (const line of lines) {
      if (line.match(/^={2,4}\s*.+\s*={2,4}$/)) {
        tokens.push({ type: 'HEADING', start: offset, end: offset + line.length, preview: line });
      } else if (line.startsWith('{{Infobox')) {
        tokens.push({ type: 'TEMPLATE_OPEN', start: offset, end: offset + line.length, preview: line });
      } else if (line.startsWith('{|')) {
        tokens.push({ type: 'TABLE_OPEN', start: offset, end: offset + line.length, preview: line });
      } else if (line.startsWith('*') || line.startsWith('#')) {
        tokens.push({ type: 'LIST_ITEM', start: offset, end: offset + line.length, preview: line });
      } else if (line.includes('[[')) {
        tokens.push({ type: 'WIKILINK', start: offset, end: offset + line.length, preview: line.substring(0, 40) });
      }
      offset += line.length + 1;
    }

    return tokens;
  }
}

export const parsoidService = new ParsoidService();
