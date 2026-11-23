import sanitize from "sanitize-html";

const allowedTags = [
  "p",
  "br",
  "a",
  "em",
  "strong",
  "i",
  "b",
  "u",
  "ul",
  "ol",
  "li",
  "h3",
  "h4",
  "blockquote",
];

export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return "";
  return sanitize(html, {
    allowedTags,
    allowedAttributes: { a: ["href", "target", "rel"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    parseStyleAttributes: false,
    transformTags: {
      a: sanitize.simpleTransform("a", {
        target: "_blank",
        rel: "noreferrer",
      }),
    },
  });
}
