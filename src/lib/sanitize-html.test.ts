import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "./sanitize-html";

describe("sanitizeHtml", () => {
  it("keeps supported formatting and safe links", () => {
    expect(
      sanitizeHtml(
        '<p>Hello <strong>world</strong> <a href="https://example.com">read</a></p>'
      )
    ).toBe(
      '<p>Hello <strong>world</strong> <a href="https://example.com" target="_blank" rel="noreferrer">read</a></p>'
    );
  });

  it("removes active markup and unsafe attributes", () => {
    const html = sanitizeHtml(
      '<p onclick="alert(1)">Safe</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)" onclick="alert(1)">bad link</a>'
    );
    expect(html).toContain("<p>Safe</p>");
    expect(html).toContain("bad link");
    expect(html).not.toMatch(
      /script|img|onclick|onerror|javascript:|alert\(1\)/i
    );
  });

  it("escapes malformed and entity-encoded markup", () => {
    const html = sanitizeHtml(
      '<a href="jav&#x61;script:alert(1)">bad</a><p title="x" onmouseover="alert(1)">text</p>'
    );
    expect(html).not.toMatch(/javascript:|onmouseover|title=/i);
    expect(html).toContain("text");
  });
});
