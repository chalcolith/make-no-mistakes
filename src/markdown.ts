// Safe, dependency-free Markdown-to-HTML renderer for `## Status` and
// `## Completion log` panels. Allows general Markdown (paragraphs, nested
// sub-headings, emphasis, strikethrough, inline & fenced code, lists,
// blockquotes, GFM tables, safe links, horizontal rules) while strictly
// escaping all raw HTML and disallowing unsafe URL schemes and headings above
// the section's allowed minimum level.

export function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Permits http(s), mailto, fragment (#), or relative paths without a scheme.
// Rejects javascript:, data:, vbscript:, and control/whitespace-obfuscated URLs.
export function sanitizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "" || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("./") ||
    trimmed.startsWith("../") ||
    trimmed.startsWith("#")
  ) {
    return trimmed;
  }
  // Relative path with no scheme before the first path/query/fragment delimiter.
  const firstDelim = trimmed.search(/[/?#]/);
  const head = firstDelim < 0 ? trimmed : trimmed.slice(0, firstDelim);
  if (!head.includes(":")) return trimmed;
  return null;
}

function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replaceAll("\\|", "|"));
}

function parseTableSeparator(line: string): ("left" | "center" | "right" | "")[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !/^:?-+:?$/.test(trimmed)) return null;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return null;
  const aligns: ("left" | "center" | "right" | "")[] = [];
  for (const c of cells) {
    if (!/^:?-{3,}:?$/.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) aligns.push("center");
    else if (c.endsWith(":")) aligns.push("right");
    else if (c.startsWith(":")) aligns.push("left");
    else aligns.push("");
  }
  return aligns;
}

function formatTextSegment(raw: string): string {
  // Handle markdown backslash escapes before HTML escaping via null-byte placeholders.
  const escapedChars: string[] = [];
  let text = raw.replace(/\\([\\`*_{}[\]()#+\-.!|~])/g, (_, ch: string) => {
    const idx = escapedChars.length;
    escapedChars.push(escapeHtml(ch));
    return `\u0000E${idx}\u0000`;
  });

  text = escapeHtml(text);

  // Links: [label](url) with balanced-parenthesis URL support (e.g. Wikipedia links).
  const links: string[] = [];
  let rebuilt = "";
  let pos = 0;
  while (pos < text.length) {
    if (text[pos] === "[") {
      const closeBracket = text.indexOf("]", pos + 1);
      if (closeBracket > pos + 1 && text[closeBracket + 1] === "(") {
        let j = closeBracket + 2;
        let depth = 1;
        while (j < text.length && depth > 0) {
          if (text[j] === "(") depth++;
          else if (text[j] === ")") depth--;
          if (depth > 0) j++;
        }
        if (depth === 0) {
          const label = text.slice(pos + 1, closeBracket);
          const dest = text.slice(closeBracket + 2, j).trim();
          const urlPart = dest.replace(/\s+&quot;[^&]*&quot;$/, "");
          const rawUrl = urlPart
            .replaceAll("&amp;", "&")
            .replaceAll("&lt;", "<")
            .replaceAll("&gt;", ">")
            .replaceAll("&quot;", '"')
            .replaceAll("&#39;", "'");
          const safe = sanitizeUrl(rawUrl);
          const renderedLabel = formatEmphasis(label);
          const idx = links.length;
          if (safe === null) {
            links.push(renderedLabel);
          } else {
            const external = /^https?:\/\//i.test(safe);
            const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
            links.push(`<a href="${escapeHtml(safe)}"${attrs}>${renderedLabel}</a>`);
          }
          rebuilt += `\u0000L${idx}\u0000`;
          pos = j + 1;
          continue;
        }
      }
    }
    rebuilt += text[pos++];
  }
  text = rebuilt;

  text = formatEmphasis(text);
  text = text.replace(/\u0000L(\d+)\u0000/g, (_, i: string) => links[Number(i)]);
  text = text.replace(/\u0000E(\d+)\u0000/g, (_, i: string) => escapedChars[Number(i)]);
  return text;
}

function formatEmphasis(text: string): string {
  let out = text;
  out = out.replace(/~~([^~]+?)~~/g, "<del>$1</del>");
  out = out.replace(/\*\*\*([^*]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  out = out.replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^\w])__([^_]+?)__(?=[^\w]|$)/g, "$1<strong>$2</strong>");
  out = out.replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
  out = out.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, "$1<em>$2</em>");
  return out;
}

export function renderInline(raw: string): string {
  // Replace inline code spans (`...` or ``...``) with placeholders first so
  // their contents stay verbatim while surrounding emphasis/links still match.
  const codes: string[] = [];
  let tokenized = "";
  let i = 0;
  let plainStart = 0;
  const len = raw.length;
  while (i < len) {
    if (raw[i] === "`") {
      let tickLen = 1;
      while (i + tickLen < len && raw[i + tickLen] === "`") tickLen++;
      const fence = "`".repeat(tickLen);
      const close = raw.indexOf(fence, i + tickLen);
      if (close >= 0) {
        if (i > plainStart) tokenized += raw.slice(plainStart, i);
        let code = raw.slice(i + tickLen, close);
        if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim() !== "") {
          code = code.slice(1, -1);
        }
        const idx = codes.length;
        codes.push(`<code>${escapeHtml(code)}</code>`);
        tokenized += `\u0000C${idx}\u0000`;
        i = close + tickLen;
        plainStart = i;
        continue;
      }
      i += tickLen;
      continue;
    }
    i++;
  }
  if (plainStart < len) tokenized += raw.slice(plainStart);
  return formatTextSegment(tokenized).replace(/\u0000C(\d+)\u0000/g, (_, k: string) => codes[Number(k)]);
}

const FENCE_OPEN = /^(\s*)(`{3,}|~{3,})([^\n]*)$/;
const HEADING_LINE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const HR_LINE = /^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$|^\s*(?:_\s*){3,}$/;
const UL_ITEM = /^(\s*)([-*+])\s+(.*)$/;
const OL_ITEM = /^(\s*)(\d+)[.)]\s+(.*)$/;

function matchAllowedHeading(line: string, minHeadingLevel: number): { level: number; text: string } | null {
  const m = HEADING_LINE.exec(line);
  if (!m) return null;
  const level = m[1].length;
  if (level < minHeadingLevel || level > 6) return null;
  return { level, text: m[2] };
}

function isBlockStart(lines: string[], idx: number, minHeadingLevel: number): boolean {
  const line = lines[idx];
  if (line.trim() === "") return true;
  if (FENCE_OPEN.test(line)) return true;
  if (matchAllowedHeading(line, minHeadingLevel) !== null) return true;
  if (HR_LINE.test(line)) return true;
  if (/^\s*>/.test(line)) return true;
  if (UL_ITEM.test(line) || OL_ITEM.test(line)) return true;
  if (idx + 1 < lines.length && line.includes("|") && parseTableSeparator(lines[idx + 1]) !== null) {
    return true;
  }
  return false;
}

function renderList(
  lines: string[],
  start: number,
  baseIndent: number,
  ordered: boolean,
): { html: string; next: number } {
  const tag = ordered ? "ol" : "ul";
  const items: string[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      // Peek ahead: if next non-empty line continues this list at the same indent, keep going.
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === "") j++;
      if (j >= lines.length) break;
      const mNext = ordered ? OL_ITEM.exec(lines[j]) : UL_ITEM.exec(lines[j]);
      if (!mNext || mNext[1].length !== baseIndent) break;
      i = j;
      continue;
    }
    const m = ordered ? OL_ITEM.exec(lines[i]) : UL_ITEM.exec(lines[i]);
    if (!m || m[1].length !== baseIndent) break;

    const itemLines: string[] = [m[3]];
    i++;
    let nestedHtml = "";
    while (i < lines.length) {
      const cur = lines[i];
      if (cur.trim() === "") break;
      const ulM = UL_ITEM.exec(cur);
      const olM = OL_ITEM.exec(cur);
      if (ulM) {
        if (ulM[1].length > baseIndent) {
          const sub = renderList(lines, i, ulM[1].length, false);
          nestedHtml += sub.html;
          i = sub.next;
          continue;
        }
        break;
      }
      if (olM) {
        if (olM[1].length > baseIndent) {
          const sub = renderList(lines, i, olM[1].length, true);
          nestedHtml += sub.html;
          i = sub.next;
          continue;
        }
        break;
      }
      if (/^\s{2,}/.test(cur)) {
        itemLines.push(cur.trim());
        i++;
        continue;
      }
      break;
    }
    items.push(`<li>${renderInline(itemLines.join(" "))}${nestedHtml}</li>`);
  }
  return { html: `<${tag}>${items.join("")}</${tag}>`, next: i };
}

export function renderMarkdown(markdown: string, minHeadingLevel = 3): string {
  const normalized = markdown.replaceAll("\r\n", "\n").trim();
  if (normalized === "") return "";
  const lines = normalized.split("\n");
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Fenced code block.
    const fenceM = FENCE_OPEN.exec(line);
    if (fenceM) {
      const fenceChar = fenceM[2][0];
      const fenceLen = fenceM[2].length;
      const langRaw = fenceM[3].trim().split(/\s+/)[0] ?? "";
      const langSafe = /^[A-Za-z0-9_+-]+$/.test(langRaw) ? langRaw : "";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const closeM = /^\s*(`{3,}|~{3,})\s*$/.exec(lines[i]);
        if (closeM && closeM[1][0] === fenceChar && closeM[1].length >= fenceLen) {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      const cls = langSafe ? ` class="lang-${langSafe}"` : "";
      blocks.push(`<pre><code${cls}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Allowed sub-headings (minHeadingLevel through ###### only).
    const headM = matchAllowedHeading(line, minHeadingLevel);
    if (headM) {
      blocks.push(`<h${headM.level}>${renderInline(headM.text)}</h${headM.level}>`);
      i++;
      continue;
    }

    // Horizontal rule.
    if (HR_LINE.test(line)) {
      blocks.push("<hr>");
      i++;
      continue;
    }

    // Blockquote.
    if (/^\s*>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push(`<blockquote>${renderMarkdown(quoteLines.join("\n"), minHeadingLevel)}</blockquote>`);
      continue;
    }

    // GFM table.
    if (i + 1 < lines.length && line.includes("|")) {
      const aligns = parseTableSeparator(lines[i + 1]);
      if (aligns !== null) {
        const headers = splitTableRow(line);
        const cols = Math.max(headers.length, aligns.length);
        const alignAttr = (c: number) => (aligns[c] ? ` style="text-align:${aligns[c]}"` : "");
        const thead = `<thead><tr>${Array.from({ length: cols }, (_, c) => `<th${alignAttr(c)}>${renderInline(headers[c] ?? "")}</th>`).join("")}</tr></thead>`;
        const bodyRows: string[] = [];
        i += 2;
        while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
          const cells = splitTableRow(lines[i]);
          bodyRows.push(
            `<tr>${Array.from({ length: cols }, (_, c) => `<td${alignAttr(c)}>${renderInline(cells[c] ?? "")}</td>`).join("")}</tr>`,
          );
          i++;
        }
        const tbody = bodyRows.length > 0 ? `<tbody>${bodyRows.join("")}</tbody>` : "";
        blocks.push(`<table>${thead}${tbody}</table>`);
        continue;
      }
    }

    // Unordered or ordered list.
    const ulM = UL_ITEM.exec(line);
    if (ulM) {
      const list = renderList(lines, i, ulM[1].length, false);
      blocks.push(list.html);
      i = list.next;
      continue;
    }
    const olM = OL_ITEM.exec(line);
    if (olM) {
      const list = renderList(lines, i, olM[1].length, true);
      blocks.push(list.html);
      i = list.next;
      continue;
    }

    // Paragraph.
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length && !isBlockStart(lines, i, minHeadingLevel)) {
      paraLines.push(lines[i]);
      i++;
    }
    const renderedPara = paraLines
      .map((l, idx) => {
        const hardBreak = idx + 1 < paraLines.length && (l.endsWith("  ") || l.endsWith("\\"));
        const cleaned = hardBreak ? l.replace(/(?:  |\\)$/, "") : l;
        return renderInline(cleaned.trim()) + (hardBreak ? "<br>" : idx + 1 < paraLines.length ? " " : "");
      })
      .join("");
    blocks.push(`<p>${renderedPara}</p>`);
  }

  return blocks.join("\n");
}

export function renderStatusMarkdown(markdown: string): string {
  return renderMarkdown(markdown, 3);
}

export function renderCompletionMarkdown(markdown: string): string {
  return renderMarkdown(markdown, 4);
}
