import type { APIRoute } from 'astro';
import { getPlatformAnalyticsOverview } from '../../../services/dashboard-report';
import { jsonResponse } from '../../../utils/http';
import { getSessionFromCookies } from '../../../utils/session';

export const prerender = false;

/**
 * Returns aggregated platform-wide invitation analytics across all overview categories
 * (Engagement/Trend, Template Performance, RSVP Sentiment & Top Slugs) for the selected period.
 * Strictly gated to admin sessions.
 */
export const GET: APIRoute = async ({ url, locals, cookies }) => {
  try {
    const session = locals.session || (await getSessionFromCookies(cookies));
    if (session?.role !== 'admin') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const days = url.searchParams.get('days');
    const preset = url.searchParams.get('preset');
    const start = url.searchParams.get('start');
    const end = url.searchParams.get('end');

    let overview;
    try {
      overview = await getPlatformAnalyticsOverview({ days, preset, start, end });
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Invalid analytics period parameters';
      if (msg.includes('YYYY-MM-DD') || msg.includes('maksimal 366')) {
        return jsonResponse({ error: msg }, 400);
      }
      throw err;
    }

    return new Response(JSON.stringify({ ok: true, overview }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, max-age=15'
      }
    });
  } catch (error: any) {
    console.error('Overview analytics API error:', error);
    return jsonResponse({ error: error?.message || 'Failed to load platform analytics overview' }, 500);
  }
};
