const sanitizeHtml = require("sanitize-html");

// Allows what the Quill toolbar produces, nothing else.
// null/undefined pass through (partial updates); any other non-string becomes "", which "required" rejects.
module.exports = (html) =>
  html == null
    ? html
    : sanitizeHtml(typeof html === "string" ? html : "", {
        allowedTags: ["p", "br", "strong", "em", "s", "u", "b", "i", "a", "ol", "ul", "li", "h1", "h2", "h3", "span", "blockquote", "pre", "code"],
        allowedAttributes: { a: ["href", "target", "rel"] },
        // Quill's formatting classes only, so posts cannot borrow the app's CSS
        allowedClasses: { "*": [/^ql-(align|indent|direction)-[a-z0-9]+$/] },
        transformTags: { a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer nofollow" }) },
        allowedSchemes: ["http", "https", "mailto"],
      });
