import type { APIRoute } from 'astro';
import { getSupabaseAdmin } from '../../../lib/supabase-admin';
import { supabase } from '../../../lib/supabase';
import { hashPasswordSHA256 } from '../../../utils/security';
import { verifySetupToken } from '../../../utils/token';
import { setSessionCookie } from '../../../utils/session';
import { logActivity } from '../../../services/activity-log';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, redirect, locals }) => {
  const formData = await request.formData();
  const token = String(formData.get('token') || '');
  const password = String(formData.get('password') || '');
  
  if (!token || !password || password.length < 6) {
    return redirect('/?error=invalid_setup_input');
  }

  const slug = await verifySetupToken(token);
  if (!slug) {
    return redirect('/?error=invalid_setup_link');
  }

  const { data: wedding, error: checkError } = await supabase
    .from('weddings')
    .select('id, slug, bride_name, groom_name, client_password_hash')
    .eq('slug', slug)
    .is('deleted_at', null)
    .single();

  if (checkError || !wedding) {
    return redirect('/?error=wedding_not_found');
  }

  if (wedding.client_password_hash) {
    return redirect('/?login=client&error=link_used');
  }

  const hashed = await hashPasswordSHA256(password);
  const supabaseAdmin = await getSupabaseAdmin(locals.runtime?.env);
  
  const { error: updateError } = await supabaseAdmin
    .from('weddings')
    .update({ client_password_hash: hashed })
    .eq('id', wedding.id);

  if (updateError) {
    console.error("Failed to setup password", updateError);
    return redirect('/?error=setup_failed');
  }

  await logActivity({
    wedding_id: wedding.id,
    slug: wedding.slug,
    actor_type: 'client',
    actor_name: `Client (${wedding.bride_name} & ${wedding.groom_name})`,
    action: 'auth.setup',
    entity_type: 'auth',
    description: `Client '${wedding.slug}' successfully claimed account and set up password.`
  }, locals.runtime?.env);

  const isSecure = import.meta.env.PROD;
  await setSessionCookie(cookies, {
    role: 'client',
    slug: slug,
    weddingId: wedding.id
  }, isSecure);
  
  return redirect(`/dashboard/${slug}`);
};
