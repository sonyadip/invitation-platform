import type { InvitationSettings, Wedding } from '../types';
import type { SessionPayload } from '../utils/session';
import { hashPasswordSHA256 } from '../utils/security';
import { isLocalHost } from '../utils/analytics';

export function resolveInvitationIdentifier(url: URL, slug?: string) {
  const host = url.host;
  const hostname = url.hostname;
  const isLocal = isLocalHost(hostname);
  const isCloudflarePreview =
    host.endsWith('.pages.dev') ||
    host.endsWith('.workers.dev');
    
  const isMainDomain = host === 'senadda.id' || host === 'www.senadda.id';
  
  const isDomain = !isLocal && !isCloudflarePreview && !isMainDomain;

  return {
    identifier: isDomain ? host : (slug || ''),
    isDomain
  };
}

export function getClientIp(request: Request, clientAddress?: string): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-real-ip') ||
    clientAddress ||
    '127.0.0.1'
  );
}

export function getUnlockCookieName(weddingId: string): string {
  return `invitation_unlocked_${weddingId}`;
}

export async function isInvitationUnlocked(
  cookies: AstroCookiesLike,
  weddingId: string,
  accessPassword: string | null
): Promise<boolean> {
  const cookieName = getUnlockCookieName(weddingId);
  const hashedAccess = await hashPasswordSHA256(accessPassword || '');
  return cookies.has(cookieName) && cookies.get(cookieName)?.value === hashedAccess;
}

export async function handlePasswordUnlock(input: {
  request: Request;
  cookies: AstroCookiesLike;
  url: URL;
  weddingId: string;
  accessPassword: string | null;
}): Promise<{ errorMessage: string; success?: boolean; redirectUrl?: string }> {
  if (input.request.method !== 'POST') {
    return { errorMessage: '' };
  }

  try {
    const formData = await input.request.formData();
    const action = formData.get('action');
    if (action !== 'unlock') return { errorMessage: '' };

    const enteredPassword = formData.get('password') as string;
    const hashedEntered = await hashPasswordSHA256(enteredPassword || '');
    const hashedAccess = await hashPasswordSHA256(input.accessPassword || '');

    if (hashedEntered !== hashedAccess) {
      return { errorMessage: 'Kata sandi akses tidak sesuai.' };
    }

    const isSecure = input.url.protocol === 'https:';
    input.cookies.set(getUnlockCookieName(input.weddingId), hashedEntered, {
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax'
    });

    return {
      errorMessage: '',
      success: true,
      redirectUrl: `${input.url.pathname}${input.url.search}`
    };
  } catch (err) {
    console.error('Password gate processing error:', err);
    return { errorMessage: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

/**
 * Allows the invitation owner (logged-in client) or superadmin to bypass owner-level restrictions
 * such as expired state preview and Private Link gate.
 */
export function canBypassInvitationRestrictions(
  session: SessionPayload | null | undefined,
  wedding: Pick<Wedding, 'id' | 'slug'>
): boolean {
  if (!session) return false;
  if (session.role === 'admin') return true;
  if (session.role === 'client') {
    if (session.weddingId) {
      return session.weddingId === wedding.id;
    }
    return Boolean(session.slug && session.slug.toLowerCase() === wedding.slug.toLowerCase());
  }
  return false;
}

export const canBypassExpiredInvitation = canBypassInvitationRestrictions;

export function getInvitationAccessState(
  settings: InvitationSettings,
  isUnlocked: boolean,
  now = new Date(),
  canBypassExpired = false
) {
  const isMaintenance = settings.maintenance_mode;
  const isExpiredRaw = Boolean(settings.expiration_date && new Date(settings.expiration_date) < now);
  const isExpired = isExpiredRaw && !canBypassExpired;
  const isPasswordLocked = Boolean(settings.password_protection_enabled && settings.access_password) && !isUnlocked;

  return {
    isMaintenance,
    isExpired,
    isExpiredRaw,
    isPasswordLocked
  };
}

interface AstroCookiesLike {
  has(name: string): boolean;
  get(name: string): { value: string } | undefined;
  set(
    name: string,
    value: string,
    options: {
      path: string;
      maxAge: number;
      httpOnly: boolean;
      secure: boolean;
      sameSite: 'strict' | 'lax' | 'none';
    }
  ): void;
}
