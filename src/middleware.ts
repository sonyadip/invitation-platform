import { defineMiddleware } from 'astro:middleware';
import { isPreviewBotUserAgent } from './utils/analytics';
import { getSessionFromCookies } from './utils/session';
import { sendCriticalAlert } from './services/alerts';

function applyResponseHeaders(response: Response, requestId: string, startTime: number): Response {
  response.headers.set('X-Request-Id', requestId);
  response.headers.set('Server-Timing', `total;dur=${Date.now() - startTime}`);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return response;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const startTime = Date.now();
  const requestId = context.request.headers.get('x-request-id') || crypto.randomUUID();
  context.locals.requestId = requestId;

  const url = context.url;
  if (url.hostname === 'www.senadda.id') {
    return context.redirect(`https://senadda.id${url.pathname}${url.search}`, 301);
  }

  const pathname = url.pathname;
  const acceptHeader = context.request.headers.get('accept') || '';

  if (acceptHeader.includes('text/markdown') && (pathname === '/' || pathname === '')) {
    const markdown = `# Senadda - Undangan Pernikahan Digital

Selamat datang di Senadda, platform pembuatan undangan digital yang simple, clean, dan minimalis.

## Koleksi Template
- Memoire (Rp 300.000)
- Lumiere (Rp 300.000)
- Nocturne (Rp 300.000)
- Atelier (Rp 300.000)
- Serenade (Rp 300.000)
- Allure (Rp 300.000)
- Editorial (Rp 220.000)
- Deauville (Rp 220.000)
- Terre (Rp 150.000)
- Air (Rp 150.000)
- Noir (Rp 150.000)

## Konsultasi & Pemesanan
Silakan hubungi kami melalui WhatsApp untuk pemesanan.

## Dokumen Agen
Silakan merujuk ke [/llms.txt](/llms.txt) untuk konteks lengkap agen AI.
`;

    return applyResponseHeaders(
      new Response(markdown, {
        status: 200,
        headers: { 'Content-Type': 'text/markdown' }
      }),
      requestId,
      startTime
    );
  }

  const session = await getSessionFromCookies(context.cookies);
  context.locals.session = session;

  const method = context.request.method;
  const ua = context.request.headers.get('user-agent') || '';
  const edgeCache = typeof caches !== 'undefined' ? (caches as any).default : null;
  const isBotCacheCandidate =
    Boolean(edgeCache) &&
    !session &&
    (method === 'GET' || method === 'HEAD') &&
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/dashboard') &&
    !pathname.startsWith('/storage/') &&
    !pathname.startsWith('/_') &&
    !pathname.includes('.') &&
    isPreviewBotUserAgent(ua);

  let botCacheKey: Request | null = null;
  if (isBotCacheCandidate) {
    const cacheUrl = new URL(url.toString());
    cacheUrl.searchParams.set('__cf_bot_orient', /WhatsApp/i.test(ua) ? 'v' : 'l');
    botCacheKey = new Request(cacheUrl.toString(), { method: 'GET' });
    const cached = await edgeCache.match(botCacheKey).catch(() => null);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-Bot-Preview-Edge', 'HIT');
      if (method === 'HEAD') {
        cached.body?.cancel?.().catch(() => {});
        return applyResponseHeaders(
          new Response(null, { status: cached.status, statusText: cached.statusText, headers }),
          requestId,
          startTime
        );
      }
      return applyResponseHeaders(
        new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers }),
        requestId,
        startTime
      );
    }
  }

  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    const segments = pathname.split('/').filter(Boolean);
    const isRootDashboard = segments.length === 1;
    const subRoute = segments[1];

    if (isRootDashboard || subRoute === 'acquisition' || subRoute === 'activity' || subRoute === 'new' || subRoute === 'settings') {
      if (session?.role !== 'admin') {
        return context.redirect('/?login=admin');
      }
    } else {
      const slug = subRoute;
      const action = segments[2];

      if (session?.role === 'admin') {
      } else if (session?.role === 'client' && session.slug === slug) {
        if (action === 'edit' || action === 'revisions') {
          return context.redirect(`/dashboard/${slug}`);
        }
      } else {
        return context.redirect('/?login=client');
      }
    }
  }

  try {
    const rawResponse = await next();
    const shouldStoreBotCache = Boolean(
      method === 'GET' &&
      botCacheKey &&
      edgeCache &&
      rawResponse.status === 200 &&
      rawResponse.headers.get('X-Bot-Preview-Cache') === '1'
    );

    if (shouldStoreBotCache && botCacheKey) {
      const cleanHeaders = new Headers(rawResponse.headers);
      cleanHeaders.delete('X-Bot-Preview-Cache');
      const cacheHeaders = new Headers(cleanHeaders);
      cacheHeaders.set('Cache-Control', 'public, max-age=120, s-maxage=120');

      const finalResponse = new Response(rawResponse.body, {
        status: rawResponse.status,
        statusText: rawResponse.statusText,
        headers: cleanHeaders
      });
      const cacheResponse = new Response(finalResponse.clone().body, {
        status: rawResponse.status,
        statusText: rawResponse.statusText,
        headers: cacheHeaders
      });
      const putPromise = edgeCache.put(botCacheKey, cacheResponse).catch(() => {});
      if (context.locals.runtime?.waitUntil) {
        context.locals.runtime.waitUntil(putPromise);
      } else {
        await putPromise;
      }

      return applyResponseHeaders(finalResponse, requestId, startTime);
    }

    const response = applyResponseHeaders(rawResponse, requestId, startTime);
    const duration = Date.now() - startTime;

    if (response.status >= 500) {
      console.error(
        JSON.stringify({
          level: 'error',
          timestamp: new Date().toISOString(),
          requestId,
          status: response.status,
          method: context.request.method,
          path: pathname,
          durationMs: duration
        })
      );

      if (!pathname.startsWith('/api/health')) {
        sendCriticalAlert({
          title: `Server Error HTTP ${response.status}`,
          message: `Endpoint \`${context.request.method} ${pathname}\` merespons dengan status ${response.status}.`,
          level: 'error',
          requestId,
          metadata: { path: pathname, status: response.status, durationMs: duration }
        }).catch(() => {});
      }
    }

    return response;
  } catch (error: any) {
    const duration = Date.now() - startTime;
    console.error(
      JSON.stringify({
        level: 'fatal',
        timestamp: new Date().toISOString(),
        requestId,
        method: context.request.method,
        path: pathname,
        error: error?.message || String(error),
        stack: error?.stack,
        durationMs: duration
      })
    );

    sendCriticalAlert({
      title: 'Unhandled Exception (500)',
      message: `Terjadi unhandled exception pada \`${context.request.method} ${pathname}\`: ${error?.message || String(error)}`,
      level: 'fatal',
      requestId,
      metadata: { path: pathname, method: context.request.method, durationMs: duration }
    }).catch(() => {});

    const isHtml = acceptHeader.includes('text/html');
    if (isHtml) {
      return applyResponseHeaders(
        new Response(
          `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>500 - Terjadi Kesalahan Sistem</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:system-ui,-apple-system,sans-serif;background:#faf9f6;color:#1c1917;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;text-align:center}.box{background:#fff;padding:40px;border-radius:12px;border:1px solid #e7e5e4;max-width:480px;box-shadow:0 4px 6px -1px rgba(0,0,0,0.05)}h1{font-size:22px;margin-bottom:12px;color:#b91c1c}p{font-size:14px;color:#57534e;line-height:1.5}.ref{font-family:monospace;font-size:12px;color:#a8a29e;margin-top:20px}</style></head><body><div class="box"><h1>Terjadi Gangguan Sistem</h1><p>Mohon maaf, sistem sedang mengalami kendala teknis sementara. Silakan segarkan halaman dalam beberapa saat.</p><div class="ref">Ref ID: ${requestId}</div></div></body></html>`,
          {
            status: 500,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          }
        ),
        requestId,
        startTime
      );
    }

    return applyResponseHeaders(
      new Response(
        JSON.stringify({
          error: 'Internal Server Error',
          requestId,
          message: 'Terjadi gangguan sistem sementara.'
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        }
      ),
      requestId,
      startTime
    );
  }
});
