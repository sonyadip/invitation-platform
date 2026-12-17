/**
 * Safely sanitizes strings to prevent cross-site scripting (XSS).
 * Replaces critical HTML characters with safe entity representations.
 */
export function sanitizeHTML(input: string): string {
  if (!input) return '';
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;')
    .trim();
}

/**
 * Validates RSVP inputs on the server/API layer.
 * Enforces field lengths, data types, and bounds.
 */
export function validateRSVPInput(
  name: string,
  status: string,
  countStr: string | number,
  maxCount: number = 50
) {
  const cleanName = String(name || '').trim().slice(0, 80);
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Guest name is required (2 - 80 characters).');
  }

  if (status !== 'attending' && status !== 'declined' && status !== 'tentative') {
    throw new Error('Invalid attendance status.');
  }

  const ceiling = Number.isInteger(maxCount) && maxCount >= 1 && maxCount <= 50 ? maxCount : 50;
  const count = parseInt(countStr as string, 10);
  if (isNaN(count) || count < 1 || count > ceiling) {
    throw new Error(`Guest count must be a number between 1 and ${ceiling}.`);
  }

  return {
    name: cleanName,
    status: status as 'attending' | 'declined' | 'tentative',
    count
  };
}

/**
 * Securely hashes passwords using the standard Web Crypto API.
 * This runs natively on both Node.js v20+ and Cloudflare Edge runtimes without external dependencies.
 */
export async function hashPasswordSHA256(password: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(password);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Normalizes an external link or Instagram handle into a safe http(s) URL.
 * Rejects dangerous protocols such as javascript: or data:.
 */
export function formatSafeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('@')) {
    const handle = trimmed.slice(1).trim().replace(/^\/+|\/+$/g, '');
    return handle ? `https://www.instagram.com/${handle}` : null;
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?:[/?#].*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Strips active scriptable elements and attributes from SVG markup before storage.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = String(rawSvg || '').trim();
  if (!/<svg[\s>/]/i.test(trimmed)) {
    throw new Error('Invalid SVG file: missing <svg> root element.');
  }

  const cleaned = trimmed
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|meta)\b[^>]*\/>/gi, '')
    .replace(/[\s/]+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*?(?=\s|\/?>))/gi, ' ')
    .replace(
      /[\s/]+(?:[a-z0-9_-]+:)?(?:href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data:(?:text\/html|image\/svg\+xml))[^"]*"|'\s*(?:javascript|vbscript|data:(?:text\/html|image\/svg\+xml))[^']*'|[^\s>]*?(?:javascript|vbscript|data:(?:text\/html|image\/svg\+xml))[^\s>]*?(?=\s|\/?>))/gi,
      ' '
    )
    .replace(/(?:javascript|vbscript):/gi, '');

  if (!/<svg[\s>]/i.test(cleaned)) {
    throw new Error('Invalid SVG file.');
  }

  return cleaned;
}
