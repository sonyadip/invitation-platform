import type { APIRoute } from 'astro';
import { logActivity } from '../../../services/activity-log';
import { clearSessionCookies, getSessionFromCookies } from '../../../utils/session';

export const prerender = false;

const doLogout = async ({ cookies, redirect, locals }: Parameters<APIRoute>[0]) => {
  const session = await getSessionFromCookies(cookies);
  const authRole = session?.role || cookies.get('auth_role')?.value;
  const authSlug = session?.slug || cookies.get('auth_slug')?.value;

  if (authRole) {
    const isClient = authRole !== 'admin';
    await logActivity({
      wedding_id: isClient ? (session?.weddingId || null) : null,
      slug: isClient ? (authSlug || null) : null,
      actor_type: isClient ? 'client' : 'admin',
      actor_name: isClient ? (authSlug || 'Client') : 'Admin',
      action: 'auth.logout',
      entity_type: 'auth',
      description: `${isClient ? `Client '${authSlug || 'unknown'}'` : 'Admin'} logged out.`
    }, locals.runtime?.env);
  }

  clearSessionCookies(cookies);
  return redirect('/');
};

export const GET: APIRoute = doLogout;
export const POST: APIRoute = doLogout;
