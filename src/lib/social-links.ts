export type SocialKind = "twitter" | "telegram" | "website";

const HOSTS = { twitter: ["x.com", "twitter.com"], telegram: ["t.me", "telegram.me"] };
const PROFILE_BASE = { twitter: "https://x.com/", telegram: "https://t.me/" };

/** Returns a safe https URL, "" for empty input, or null when the value is not acceptable. */
export function normalizeSocial(kind: SocialKind, value: string): string | null {
  const text = value.trim();
  if (!text) return "";
  if (kind !== "website" && /^@?[A-Za-z0-9_]{1,32}$/.test(text))
    return PROFILE_BASE[kind] + text.replace(/^@/, "");
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || !url.hostname.includes(".")) return null;
    if (kind !== "website" && !HOSTS[kind].includes(url.hostname.replace(/^www\./, "")))
      return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}
