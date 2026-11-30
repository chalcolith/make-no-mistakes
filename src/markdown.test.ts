import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  escapeHtml,
  renderCompletionMarkdown,
  renderInline,
  renderStatusMarkdown,
  sanitizeUrl,
} from "./markdown.ts";

describe("markdown escaping and URL sanitization", () => {
  it("escapes all raw HTML characters", () => {
    assert.equal(escapeHtml(`<script a="1" b='2'>&</script>`), "&lt;script a=&quot;1&quot; b=&#39;2&#39;&gt;&amp;&lt;/script&gt;");
  });

  it("allows safe URLs and rejects javascript/data/vbscript/control URLs", () => {
    assert.equal(sanitizeUrl("https://example.com/a?b=1&c=2"), "https://example.com/a?b=1&c=2");
    assert.equal(sanitizeUrl("http://localhost:4317/"), "http://localhost:4317/");
    assert.equal(sanitizeUrl("mailto:team@example.com"), "mailto:team@example.com");
    assert.equal(sanitizeUrl("/docs/plan.md"), "/docs/plan.md");
    assert.equal(sanitizeUrl("./status.md"), "./status.md");
    assert.equal(sanitizeUrl("../README.md"), "../README.md");
    assert.equal(sanitizeUrl("#section-1"), "#section-1");
    assert.equal(sanitizeUrl("docs/guide.md"), "docs/guide.md");

    assert.equal(sanitizeUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeUrl("JAVASCRIPT:alert(1)"), null);
    assert.equal(sanitizeUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(sanitizeUrl("vbscript:msgbox(1)"), null);
    assert.equal(sanitizeUrl("java\tscript:alert(1)"), null);
    assert.equal(sanitizeUrl(""), null);
  });
});

describe("renderInline", () => {
  it("renders emphasis, strikethrough, inline code, escapes, and preserves snake_case", () => {
    assert.equal(
      renderInline("**bold** *em* ***both*** ~~del~~ `a < b && *raw*` foo_bar_baz _italic_"),
      "<strong>bold</strong> <em>em</em> <strong><em>both</em></strong> <del>del</del> <code>a &lt; b &amp;&amp; *raw*</code> foo_bar_baz <em>italic</em>",
    );
    assert.equal(renderInline("``tick ` inside``"), "<code>tick ` inside</code>");
    assert.equal(renderInline("\\*literal\\*"), "*literal*");
    assert.equal(
      renderInline("**Layer `R0` sealed (`3/3`):** [`code`](https://example.com)"),
      '<strong>Layer <code>R0</code> sealed (<code>3/3</code>):</strong> <a href="https://example.com" target="_blank" rel="noopener noreferrer"><code>code</code></a>',
    );
  });

  it("renders safe links including balanced-paren URLs and strips unsafe link schemes cleanly", () => {
    assert.equal(
      renderInline("[Docs](https://example.com/a_(b)) and [Local](./a.md) and [Bad](javascript:alert(1))"),
      '<a href="https://example.com/a_(b)" target="_blank" rel="noopener noreferrer">Docs</a> and <a href="./a.md">Local</a> and Bad',
    );
  });
});

describe("renderStatusMarkdown", () => {
  it("renders headings ###-######, lists, nested lists, blockquotes, code blocks, tables, and hr", () => {
    const md = `### Wave Summary

#### Sub-details

First paragraph with **bold** and \`inline_code\`.

- Item one
  - Nested bullet
- Item two

1. Step one
2. Step two

> Quoted note with *emphasis*
>
> - Quoted list item

\`\`\`bash
# comment with hash should stay literal
echo "<hi>"
\`\`\`

| Metric | Value | Note |
| :--- | :---: | ---: |
| Coverage | **98%** | ok \\| verified |

---`;
    const html = renderStatusMarkdown(md);
    assert.ok(html.includes("<h3>Wave Summary</h3>"));
    assert.ok(html.includes("<h4>Sub-details</h4>"));
    assert.ok(html.includes("<p>First paragraph with <strong>bold</strong> and <code>inline_code</code>.</p>"));
    assert.ok(html.includes("<ul><li>Item one<ul><li>Nested bullet</li></ul></li><li>Item two</li></ul>"));
    assert.ok(html.includes("<ol><li>Step one</li><li>Step two</li></ol>"));
    assert.ok(html.includes("<blockquote><p>Quoted note with <em>emphasis</em></p>\n<ul><li>Quoted list item</li></ul></blockquote>"));
    assert.ok(html.includes('<pre><code class="lang-bash"># comment with hash should stay literal\necho &quot;&lt;hi&gt;&quot;</code></pre>'));
    assert.ok(html.includes('<table><thead><tr><th style="text-align:left">Metric</th><th style="text-align:center">Value</th><th style="text-align:right">Note</th></tr></thead>'));
    assert.ok(html.includes('<td style="text-align:right">ok | verified</td>'));
    assert.ok(html.includes("<hr>"));
  });

  it("never renders # or ## as h1/h2 and strictly escapes raw HTML XSS payloads", () => {
    const md = `# Not H1
## Not H2
### Real H3

<script>alert("xss")</script>
<img src=x onerror="alert(1)">
[click](javascript:alert(2))`;
    const html = renderStatusMarkdown(md);
    assert.equal(html.includes("<h1"), false);
    assert.equal(html.includes("<h2"), false);
    assert.ok(html.includes("<h3>Real H3</h3>"));
    assert.equal(html.includes("<script>"), false);
    assert.equal(html.includes("<img"), false);
    assert.equal(html.includes("javascript:"), false);
    assert.ok(html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
    assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  });

  it("renderCompletionMarkdown restricts headings to ####-###### and escapes XSS", () => {
    const md = `# Not H1
## Not H2
### Not H3
#### Real H4
##### Real H5

Passed **64/64** tests (\`8.1x\` at 8x) with <script>bad()</script> and [x](javascript:alert(1)).`;
    const html = renderCompletionMarkdown(md);
    assert.equal(html.includes("<h1"), false);
    assert.equal(html.includes("<h2"), false);
    assert.equal(html.includes("<h3"), false);
    assert.ok(html.includes("<h4>Real H4</h4>"));
    assert.ok(html.includes("<h5>Real H5</h5>"));
    assert.ok(html.includes("<strong>64/64</strong>"));
    assert.equal(html.includes("<script>"), false);
    assert.equal(html.includes("javascript:"), false);
  });
});
