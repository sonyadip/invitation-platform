import type { APIRoute } from 'astro';
import { getPlatformAnalyticsOverview } from '../../../services/dashboard-report';
import { jsonResponse } from '../../../utils/http';
import { getSessionFromCookies } from '../../../utils/session';

export const prerender = false;

/**
 * Returns aggregated platform-wide invitation analytics for the Admin Overview panel.
 * Strictly gated to admin sessions.
 */
export const GET: APIRoute = async ({ url, locals, cookies }) => {
  try {
    const session = locals.session || (await getSessionFromCookies(cookies));
    if (session?.role !== 'admin') {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const days = url.searchParams.get('days');
    const overview = await getPlatformAnalyticsOverview(days);
    return jsonResponse({ ok: true, overview });
  } catch (error: any) {
    console.error('Overview analytics API error:', error);
    return jsonResponse({ error: error?.message || 'Failed to load platform analytics overview' }, 500);
  }
};
