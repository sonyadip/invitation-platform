import type { APIRoute } from 'astro';

export const prerender = false;

const IMMUTABLE_CACHE_HEADER = 'public, max-age=31536000, s-maxage=31536000, stale-while-revalidate=86400, immutable';
const EDGE_CACHE_HEADER = 'public, max-age=31536000, stale-while-revalidate=86400';

function getSupabaseUrl(runtimeEnv?: Record<string, any>): string {
  const url =
    (typeof runtimeEnv?.SUPABASE_URL === 'string' ? runtimeEnv.SUPABASE_URL : '') ||
    (typeof process !== 'undefined' ? process.env.SUPABASE_URL : '') ||
    (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.SUPABASE_URL : '') ||
    '';
  return url.replace(/\/+$/, '');
}

async function handleProxyRequest(
  request: Request,
  path: string | undefined,
  locals: App.Locals,
  isHead = false
): Promise<Response> {
  if (!path || path.includes('..') || path.includes('\\') || /^https?:/i.test(path)) {
    return new Response('Invalid asset path', { status: 400 });
  }

  const supabaseUrl = getSupabaseUrl(locals.runtime?.env);
  if (!supabaseUrl) {
    return new Response('Supabase URL configuration is missing', { status: 500 });
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${supabaseUrl}/storage/v1/object/public/${path}${incomingUrl.search}`;
  const hasRange = request.headers.has('range');
  const edgeCache = typeof caches !== 'undefined' ? (caches as any).default : null;
  const cacheKey = edgeCache && !hasRange ? new Request(incomingUrl.toString(), { method: 'GET' }) : null;

  if (cacheKey) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-Edge-Cache', 'HIT');
      if (isHead) {
        cached.body?.cancel?.().catch(() => {});
        return new Response(null, {
          status: cached.status,
          statusText: cached.statusText,
          headers
        });
      }
      return new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers
      });
    }
  }

  const forwardHeaders = new Headers();
  const forwardHeaderKeys = hasRange
    ? ['range', 'accept', 'accept-encoding']
    : ['accept', 'accept-encoding'];

  for (const key of forwardHeaderKeys) {
    const val = request.headers.get(key);
    if (val) forwardHeaders.set(key, val);
  }

  try {
    const upstreamResponse = await fetch(targetUrl, {
      method: isHead && !cacheKey ? 'HEAD' : 'GET',
      headers: forwardHeaders,
      cf: {
        cacheEverything: true,
        cacheTtl: 31536000
      }
    } as any);

    if (!upstreamResponse.ok && upstreamResponse.status !== 206) {
      const errorHeaders = new Headers(upstreamResponse.headers);
      errorHeaders.set('Cache-Control', 'public, max-age=300, s-maxage=300');
      errorHeaders.set('CDN-Cache-Control', 'public, max-age=300');
      errorHeaders.set('Cloudflare-CDN-Cache-Control', 'public, max-age=300');
      return new Response(isHead ? null : upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers: errorHeaders
      });
    }

    const responseHeaders = new Headers();
    const copyKeys = [
      'content-type',
      'content-length',
      'content-range',
      'accept-ranges',
      'etag',
      'last-modified'
    ];

    for (const key of copyKeys) {
      const val = upstreamResponse.headers.get(key);
      if (val) responseHeaders.set(key, val);
    }

    responseHeaders.set('Cache-Control', IMMUTABLE_CACHE_HEADER);
    responseHeaders.set('CDN-Cache-Control', EDGE_CACHE_HEADER);
    responseHeaders.set('Cloudflare-CDN-Cache-Control', EDGE_CACHE_HEADER);
    responseHeaders.set('Access-Control-Allow-Origin', '*');

    const finalResponse = new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders
    });

    if (cacheKey && upstreamResponse.status === 200) {
      const putPromise = edgeCache.put(cacheKey, finalResponse.clone()).catch(() => {});
      if (locals.runtime?.waitUntil) {
        locals.runtime.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    }

    if (isHead) {
      finalResponse.body?.cancel?.().catch(() => {});
      return new Response(null, {
        status: finalResponse.status,
        statusText: finalResponse.statusText,
        headers: responseHeaders
      });
    }

    return finalResponse;
  } catch (error: any) {
    console.error('Storage CDN proxy error:', error);
    return new Response('Failed to retrieve asset from storage proxy', {
      status: 502,
      headers: {
        'Cache-Control': 'public, max-age=300, s-maxage=300',
        'CDN-Cache-Control': 'public, max-age=300',
        'Cloudflare-CDN-Cache-Control': 'public, max-age=300'
      }
    });
  }
}

export const GET: APIRoute = async ({ params, request, locals }) => {
  return handleProxyRequest(request, params.path, locals, false);
};

export const HEAD: APIRoute = async ({ params, request, locals }) => {
  return handleProxyRequest(request, params.path, locals, true);
};

export const OPTIONS: APIRoute = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range, If-None-Match, If-Modified-Since',
      'Access-Control-Max-Age': '86400'
    }
  });
};
