/**
 * Canonicalize the known Arabic/English spellings of the single supported tenant.
 * This is deliberately an allow-list, not fuzzy matching: unrelated universities
 * must never be accepted as Bahri.
 */
export function normalizeUniversityName(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\s\p{P}\p{S}_]+/gu, "");
}

export function isBahriUniversityName(value) {
  const normalized = normalizeUniversityName(value);
  return [
    "جامعهبحري",
    "بحري",
    "universityofbahri",
    "bahriuniversity"
  ].includes(normalized);
}
