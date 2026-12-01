const SECRET_KEY = /(token|secret|password|passwd|api[-_]?key|authorization|cookie|credential)$/i;
const EMAIL = /[A-Za-z0-9._%+-]+@(?!users\.noreply\.|anthropic\.com)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Replaces every value stored under a credential-like key, at any depth. */
export function redactConfig(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactConfig);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      SECRET_KEY.test(key) && typeof entry !== "boolean" && typeof entry !== "number" ? "<removido>" : redactConfig(entry),
    ]),
  );
}

const escape = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Removes e-mails, then swaps whole private names (any case), longest first so none is cut in half. */
export function sanitize(text: string, replacements: Record<string, string>): string {
  const terms = Object.keys(replacements).sort((a, b) => b.length - a.length);
  const swapped = terms.reduce(
    (out, term) => out.replace(new RegExp(`(?<![A-Za-z0-9])${escape(term)}(?![A-Za-z0-9])`, "gi"), replacements[term]),
    text.replace(EMAIL, "<email>"),
  );
  return swapped;
}
