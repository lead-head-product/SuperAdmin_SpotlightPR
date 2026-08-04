import { describe, expect, it } from "vitest";
import { sanitizeHtml, tiptapJsonToHtml } from "./html";
import { isValidSlug, slugify } from "./slug";

describe("sanitizeHtml", () => {
  it("strips script tags", () => {
    expect(sanitizeHtml('<p>Hi</p><script>alert(1)</script>')).toBe("<p>Hi</p>");
  });

  it("removes event handlers", () => {
    expect(sanitizeHtml('<p onclick="alert(1)">x</p>')).toBe("<p>x</p>");
  });

  it("allows safe links and forces rel on target=_blank", () => {
    const out = sanitizeHtml('<a href="https://example.com" target="_blank">link</a>');
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it("blocks javascript: urls", () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).toBe("<a>x</a>");
  });

  it("allows images with safe src", () => {
    const out = sanitizeHtml('<img src="/media/x.webp" alt="A">');
    expect(out).toContain('src="/media/x.webp"');
    expect(out).toContain('alt="A"');
  });
});

describe("tiptapJsonToHtml", () => {
  it("renders paragraphs, headings, and images", () => {
    const html = tiptapJsonToHtml({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Hello" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
        { type: "image", attrs: { src: "https://example.com/a.webp", alt: "Alt" } },
      ],
    });
    expect(html).toContain("<p>Hello</p>");
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain('src="https://example.com/a.webp"');
  });
});

describe("slugify", () => {
  it("creates kebab case", () => {
    expect(slugify("How to Make a Logo like Google")).toBe("how-to-make-a-logo-like-google");
  });

  it("validates slugs", () => {
    expect(isValidSlug("how-to-make-a-logo")).toBe(true);
    expect(isValidSlug("How-To")).toBe(false);
    expect(isValidSlug("blog/foo")).toBe(false);
  });
});
