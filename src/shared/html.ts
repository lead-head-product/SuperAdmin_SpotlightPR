/**
 * Server-safe HTML sanitizer for article content.
 * Allowlist approach — strips scripts, event handlers, unsafe URLs, etc.
 */

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "h1",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "a",
  "img",
  "figure",
  "figcaption",
  "code",
  "pre",
  "hr",
  "span",
  "div",
]);

const VOID_TAGS = new Set(["br", "img", "hr"]);

const GLOBAL_ATTRS = new Set(["class", "id"]);

const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "title", "target", "rel"]),
  img: new Set(["src", "alt", "title", "width", "height", "loading"]),
  div: new Set(["role", "aria-label"]),
  span: new Set([]),
  figure: new Set([]),
  figcaption: new Set([]),
};

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("#") || trimmed.startsWith("/")) return true;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("mailto:")) {
    return !/[\s\0]/.test(trimmed) && !lower.includes("javascript:");
  }
  return false;
}

function parseAttributes(raw: string, tag: string): string {
  const allowed = new Set([...GLOBAL_ATTRS, ...(TAG_ATTRS[tag] ?? [])]);
  const result: string[] = [];
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  const found = new Map<string, string>();

  while ((match = attrRe.exec(raw)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    if (name.startsWith("on")) continue;
    if (!allowed.has(name)) continue;
    found.set(name, value);
  }

  if (tag === "a") {
    const href = found.get("href");
    if (!href || !isSafeUrl(href)) {
      found.delete("href");
    } else {
      const target = found.get("target");
      if (target === "_blank") {
        found.set("rel", "noopener noreferrer");
      } else {
        found.delete("target");
      }
    }
  }

  if (tag === "img") {
    const src = found.get("src");
    if (!src || !isSafeUrl(src)) return "";
    if (!found.has("alt")) found.set("alt", "");
    found.set("loading", found.get("loading") || "lazy");
  }

  for (const [name, value] of found) {
    if (name === "href" || name === "src") {
      if (!isSafeUrl(value)) continue;
    }
    result.push(`${name}="${escapeAttr(value)}"`);
  }

  return result.length ? " " + result.join(" ") : "";
}

/**
 * Sanitize HTML to a strict allowlist. Returns empty string for empty input.
 */
export function sanitizeHtml(dirty: string): string {
  if (!dirty || typeof dirty !== "string") return "";

  // Remove dangerous constructs first
  const html = dirty
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[\s\S]*?>/gi, "")
    .replace(/<form[\s\S]*?>[\s\S]*?<\/form>/gi, "")
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  const tokenRe = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)/g;
  let out = "";
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(html)) !== null) {
    if (match[3] !== undefined) {
      out += escapeText(decodeEntities(match[3]));
      continue;
    }

    const tag = match[1].toLowerCase();
    const full = match[0];
    const isClose = full.startsWith("</");
    const selfClosing = full.endsWith("/>") || VOID_TAGS.has(tag);

    if (!ALLOWED_TAGS.has(tag)) continue;

    if (isClose) {
      if (!VOID_TAGS.has(tag)) out += `</${tag}>`;
      continue;
    }

    const attrs = parseAttributes(match[2] || "", tag);
    if (tag === "img" && !attrs.includes("src=")) continue;

    if (VOID_TAGS.has(tag) || selfClosing) {
      out += `<${tag}${attrs}>`;
    } else {
      out += `<${tag}${attrs}>`;
    }
  }

  return out.trim();
}

/** Convert a very simple TipTap JSON doc to HTML (subset used by this CMS). */
export function tiptapJsonToHtml(doc: unknown): string {
  if (!doc || typeof doc !== "object") return "";
  const node = doc as TiptapNode;
  if (node.type !== "doc" || !Array.isArray(node.content)) return "";
  return sanitizeHtml(node.content.map(renderNode).join(""));
}

interface TiptapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapNode[];
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
}

function renderNode(node: TiptapNode): string {
  switch (node.type) {
    case "paragraph":
      return `<p>${renderChildren(node)}</p>`;
    case "heading": {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 2, 1), 3);
      return `<h${level}>${renderChildren(node)}</h${level}>`;
    }
    case "bulletList":
      return `<ul>${renderChildren(node)}</ul>`;
    case "orderedList":
      return `<ol>${renderChildren(node)}</ol>`;
    case "listItem":
      return `<li>${renderChildren(node)}</li>`;
    case "blockquote":
      return `<blockquote>${renderChildren(node)}</blockquote>`;
    case "hardBreak":
      return "<br>";
    case "horizontalRule":
      return "<hr>";
    case "image": {
      const src = String(node.attrs?.src || "");
      const alt = String(node.attrs?.alt || "");
      const title = node.attrs?.title ? String(node.attrs.title) : "";
      if (!src || !isSafeUrl(src)) return "";
      const titleAttr = title ? ` title="${escapeAttr(title)}"` : "";
      return `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}"${titleAttr} loading="lazy">`;
    }
    case "text":
      return renderText(node);
    default:
      return renderChildren(node);
  }
}

function renderChildren(node: TiptapNode): string {
  if (!node.content?.length) return "";
  return node.content.map(renderNode).join("");
}

function renderText(node: TiptapNode): string {
  let text = escapeText(node.text || "");
  if (!node.marks?.length) return text;

  for (const mark of node.marks) {
    switch (mark.type) {
      case "bold":
        text = `<strong>${text}</strong>`;
        break;
      case "italic":
        text = `<em>${text}</em>`;
        break;
      case "code":
        text = `<code>${text}</code>`;
        break;
      case "link": {
        const href = String(mark.attrs?.href || "");
        if (!href || !isSafeUrl(href)) break;
        const target = mark.attrs?.target === "_blank" ? ' target="_blank" rel="noopener noreferrer"' : "";
        text = `<a href="${escapeAttr(href)}"${target}>${text}</a>`;
        break;
      }
      default:
        break;
    }
  }
  return text;
}
