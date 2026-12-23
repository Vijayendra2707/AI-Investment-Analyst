// Formatting helpers. All return "—" for missing values so the UI never invents numbers.

export const DASH = "—";

function isNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function formatPrice(value: number | null | undefined, currency?: string | null): string {
  if (!isNum(value)) return DASH;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return value.toFixed(2);
  }
}

export function formatCompact(value: number | null | undefined, currency?: string | null): string {
  if (!isNum(value)) return DASH;
  const options: Intl.NumberFormatOptions = {
    notation: "compact",
    // Explicit, because engines disagree on the default for currencies ($3.6T vs $3.60T).
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  };
  if (currency) {
    options.style = "currency";
    options.currency = currency;
  }
  try {
    return new Intl.NumberFormat("en-US", options).format(value);
  } catch {
    return new Intl.NumberFormat("en-US", { notation: "compact" }).format(value);
  }
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (!isNum(value)) return DASH;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(value);
}

/** value is a ratio (0.25 = 25%) */
export function formatRatioPercent(value: number | null | undefined, digits = 1): string {
  if (!isNum(value)) return DASH;
  return `${(value * 100).toFixed(digits)}%`;
}

/** value is already a percentage (3.9 = 3.9%) */
export function formatSignedPercent(value: number | null | undefined, digits = 2): string {
  if (!isNum(value)) return DASH;
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatSigned(value: number | null | undefined, digits = 2): string {
  if (!isNum(value)) return DASH;
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}`;
}

export function formatDate(value: string | number | null | undefined, withYear = true): string {
  if (value === null || value === undefined || value === "") return DASH;
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(timestamp);
}

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Only allow http(s) links from external content. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function trendClass(value: number | null | undefined): string {
  if (!isNum(value) || value === 0) return "text-muted-foreground";
  return value > 0 ? "text-positive" : "text-negative";
}
