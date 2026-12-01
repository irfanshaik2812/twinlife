export const DEFAULT_SUPABASE_URL = 'https://hohpqvjyviscjodnigvw.supabase.co';

/**
 * Normalizes a Supabase project URL strictly to its origin root (scheme + host [+ port]),
 * stripping any accidentally appended paths such as /rest/v1/, /auth/v1/, query strings,
 * hashes, surrounding quotes, or trailing slashes.
 *
 * Examples:
 *  - "https://hohpqvjyviscjodnigvw.supabase.co/rest/v1/" -> "https://hohpqvjyviscjodnigvw.supabase.co"
 *  - "https://hohpqvjyviscjodnigvw.supabase.co/auth/v1/signup" -> "https://hohpqvjyviscjodnigvw.supabase.co"
 *  - "hohpqvjyviscjodnigvw.supabase.co" -> "https://hohpqvjyviscjodnigvw.supabase.co"
 */
export function normalizeSupabaseUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  const cleaned = String(rawUrl)
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
  if (!cleaned) return '';

  const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(withProtocol);
    const isLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';

    const hasDot = parsed.hostname.includes('.');
    if (!hasDot && !isLocalHost) {
      return '';
    }

    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalHost)) {
      return '';
    }

    // parsed.origin is strictly Scheme + Host [+ Port]. It NEVER contains any path segments (/rest/v1, /auth/v1)
    return parsed.origin;
  } catch {
    return '';
  }
}

export function resolveSupabaseUrl(rawUrl?: string | null): string {
  return normalizeSupabaseUrl(rawUrl) || DEFAULT_SUPABASE_URL;
}

export function buildSupabaseAuthEndpoint(baseUrl: string, endpointPath: string): string {
  const root = resolveSupabaseUrl(baseUrl);
  const normalizedPath = `/${endpointPath.replace(/^\/+/, '').replace(/\/{2,}/g, '/')}`;
  return `${root}${normalizedPath}`;
}

/**
 * Sanitizes any Supabase request URL to prevent path duplication such as:
 * - /rest/v1/auth/v1 -> /auth/v1
 * - /rest/v1/rest/v1 -> /rest/v1
 * - duplicate slashes in path
 */
export function sanitizeSupabaseRequestUrl(rawRequestUrl: string): string {
  if (!rawRequestUrl) return '';
  try {
    const urlObj = new URL(rawRequestUrl);
    // Correct duplicated /rest/v1/auth/v1 paths
    let fixedPath = urlObj.pathname
      .replace(/\/rest\/v1\/+auth\/v1(\/|$)/g, '/auth/v1$1')
      .replace(/\/rest\/v1\/+rest\/v1(\/|$)/g, '/rest/v1$1')
      .replace(/\/{2,}/g, '/');

    urlObj.pathname = fixedPath;
    return urlObj.toString();
  } catch {
    return rawRequestUrl
      .replace(/\/rest\/v1\/+auth\/v1(\/|$)/g, '/auth/v1$1')
      .replace(/\/rest\/v1\/+rest\/v1(\/|$)/g, '/rest/v1$1');
  }
}

/**
 * Creates a fetch implementation for Supabase client that ensures all outgoing
 * request URLs are strictly canonical with no invalid/duplicated paths, and logs
 * sanitized diagnostic information without exposing any sensitive tokens or secrets.
 */
export function createSafeSupabaseFetch(): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let rawUrl = '';
    if (typeof input === 'string') {
      rawUrl = input;
    } else if (input instanceof URL) {
      rawUrl = input.toString();
    } else if (input && typeof (input as Request).url === 'string') {
      rawUrl = (input as Request).url;
    }

    const sanitizedUrl = sanitizeSupabaseRequestUrl(rawUrl);

    let nextInput: RequestInfo | URL = sanitizedUrl;
    if (input instanceof Request) {
      // Re-create Request with sanitized URL if path changed
      if (sanitizedUrl !== rawUrl) {
        nextInput = new Request(sanitizedUrl, input);
      } else {
        nextInput = input;
      }
    }

    return fetch(nextInput, init);
  };
}
