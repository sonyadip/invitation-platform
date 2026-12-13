import type { APIRoute } from 'astro';
import { supabase } from '../../../lib/supabase';
import { hashPasswordSHA256 } from '../../../utils/security';
import { setSessionCookie } from '../../../utils/session';
import { logActivity } from '../../../services/activity-log';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, redirect, locals }) => {
  const formData = await request.formData();
  const username = String(formData.get('username') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  const source = String(formData.get('source') || '').trim().toLowerCase();
  const isFromLoginPage = source === 'login';
  const isSecure = import.meta.env.PROD;
  const runtimeEnv = locals.runtime?.env;

  const failRedirect = (type: 'admin' | 'client') => {
    if (isFromLoginPage) {
      const params = new URLSearchParams({ error: '1' });
      if (username) params.set('username', username);
      else if (type === 'admin') params.set('login', 'admin');
      return redirect(`/login?${params.toString()}`);
    }
    return redirect(`/?login=${type}&error=1`);
  };
  
  if (!username || !password) {
    return failRedirect('admin');
  }

  if (username === 'admin') {
    const dashboardPassword = runtimeEnv?.DASHBOARD_PASSWORD ||
                              import.meta.env.DASHBOARD_PASSWORD ||
                              (typeof process !== 'undefined' ? process.env.DASHBOARD_PASSWORD : '') || '';
    
    if (password === dashboardPassword) {
      await setSessionCookie(cookies, { role: 'admin' }, isSecure);
      const hashed = await hashPasswordSHA256(password);
      cookies.set('dashboard_unlocked', hashed, {
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax'
      });

      await logActivity({
        actor_type: 'admin',
        actor_name: 'Admin',
        action: 'auth.login',
        entity_type: 'auth',
        description: 'Admin successfully logged in to Dashboard.'
      }, runtimeEnv);

      return redirect('/dashboard');
    }

    await logActivity({
      actor_type: 'admin',
      actor_name: 'Admin',
      action: 'auth.login_failed',
      entity_type: 'auth',
      description: 'Failed admin login attempt (invalid password).'
    }, runtimeEnv);
    
    return failRedirect('admin');
  }

  const { data: wedding, error } = await supabase
    .from('weddings')
    .select('id, slug, bride_name, groom_name, client_password_hash')
    .eq('slug', username)
    .is('deleted_at', null)
    .single();

  if (error || !wedding || !wedding.client_password_hash) {
    await logActivity({
      wedding_id: wedding?.id || null,
      slug: wedding?.slug || null,
      actor_type: 'client',
      actor_name: wedding ? `Client (${wedding.bride_name} & ${wedding.groom_name})` : username,
      action: 'auth.login_failed',
      entity_type: 'auth',
      description: wedding
        ? `Failed login attempt for client '${wedding.slug}' (account password not initialized).`
        : `Failed login attempt for unknown account '${username}'.`,
      metadata: wedding ? { reason: 'password_not_initialized' } : { attempted_username: username }
    }, runtimeEnv);

    return failRedirect('client');
  }

  const enteredHash = await hashPasswordSHA256(password);
  
  if (enteredHash === wedding.client_password_hash) {
    await setSessionCookie(cookies, {
      role: 'client',
      slug: username,
      weddingId: wedding.id
    }, isSecure);

    await logActivity({
      wedding_id: wedding.id,
      slug: wedding.slug,
      actor_type: 'client',
      actor_name: `Client (${wedding.bride_name} & ${wedding.groom_name})`,
      action: 'auth.login',
      entity_type: 'auth',
      description: `Client '${wedding.slug}' successfully logged in to client dashboard.`
    }, runtimeEnv);

    return redirect(`/dashboard/${username}`);
  }

  await logActivity({
    wedding_id: wedding.id,
    slug: wedding.slug,
    actor_type: 'client',
    actor_name: `Client (${wedding.bride_name} & ${wedding.groom_name})`,
    action: 'auth.login_failed',
    entity_type: 'auth',
    description: `Failed login attempt for client '${wedding.slug}' (invalid password).`
  }, runtimeEnv);

  return failRedirect('client');
};
