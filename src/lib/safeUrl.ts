/**
 * Safely parses and validates external URLs for frontend rendering.
 * Only allows http: and https: protocols to prevent XSS (javascript:, data:, vbscript:, etc.).
 */
export function safeExternalUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const clean = String(url).trim();
  if (!clean) return undefined;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL format
  }
  return undefined;
}

/**
 * Validates telephone numbers for tel: links.
 * Only allows digits, plus, parentheses, spaces, and hyphens.
 */
export function safePhoneUrl(phone?: string): string | undefined {
  if (!phone) return undefined;
  const clean = String(phone).trim();
  if (!clean) return undefined;
  const digitsOnly = clean.replace(/[^+\d() -]/g, '');
  if (!/^[+\d() -]+$/.test(digitsOnly)) return undefined;
  const rawDigits = digitsOnly.replace(/[^\d+]/g, '');
  if (rawDigits.length < 5) return undefined;
  return `tel:${rawDigits}`;
}