import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../utils/http';
import {
  assignWeddingAcquisition,
  deleteAdSpend,
  deleteFgPartner,
  getAcquisitionDashboardData,
  saveAdSpend,
  saveFgPartner
} from '../../../services/acquisition';
import { handleAdminApiError, parseAdminJsonBody, resolveAdminApiAuth } from '../../../services/admin-api';

export const prerender = false;

export const GET: APIRoute = async ({ request, url, locals, cookies }) => {
  try {
    const auth = await resolveAdminApiAuth(request, locals, cookies);
    if (auth instanceof Response) return auth;

    const startDate = url.searchParams.get('startDate');
    const endDate = url.searchParams.get('endDate');
    const includeDraft = url.searchParams.get('includeDraft') !== 'false';
    const data = await getAcquisitionDashboardData({
      startDate,
      endDate,
      includeDraft,
      runtimeEnv: auth.runtimeEnv
    });
    return jsonResponse({ success: true, ...data });
  } catch (error) {
    return handleAdminApiError(error, 'Failed to load acquisition data.');
  }
};

export const POST: APIRoute = async ({ request, locals, cookies }) => {
  try {
    const auth = await resolveAdminApiAuth(request, locals, cookies);
    if (auth instanceof Response) return auth;

    const body = await parseAdminJsonBody(request);
    const kind = String(body.kind || '').trim();

    if (kind === 'ad_spend') {
      const spend = await saveAdSpend({
        id: body.id ? String(body.id) : null,
        platform: String(body.platform || ''),
        spendDate: String(body.spendDate || ''),
        periodEnd: body.periodEnd ? String(body.periodEnd) : null,
        campaignName: body.campaignName ? String(body.campaignName) : null,
        landingTarget: body.landingTarget ? String(body.landingTarget) : null,
        amount: body.amount !== undefined && body.amount !== null ? (body.amount as string | number) : '',
        taxAmount: (body.taxAmount ?? 0) as string | number,
        leadsCount: body.leadsCount !== undefined && body.leadsCount !== null ? (body.leadsCount as string | number) : null,
        notes: body.notes ? String(body.notes) : null,
        createdBy: auth.actorName,
        runtimeEnv: auth.runtimeEnv
      });
      return jsonResponse({ success: true, item: spend }, body.id ? 200 : 201);
    }

    if (kind === 'fg_partner') {
      const partner = await saveFgPartner({
        id: body.id ? String(body.id) : null,
        name: String(body.name || ''),
        instagramUrl: body.instagramUrl ? String(body.instagramUrl) : null,
        whatsapp: body.whatsapp ? String(body.whatsapp) : null,
        logoUrl: body.logoUrl ? String(body.logoUrl) : null,
        logoColorMode: body.logoColorMode === 'white' ? 'white' : 'original',
        defaultLabel: body.defaultLabel ? String(body.defaultLabel) : null,
        notes: body.notes ? String(body.notes) : null,
        isActive: body.isActive !== false,
        runtimeEnv: auth.runtimeEnv
      });
      return jsonResponse({ success: true, item: partner }, body.id ? 200 : 201);
    }

    if (kind === 'assign_wedding') {
      await assignWeddingAcquisition({
        weddingId: String(body.weddingId || ''),
        channel: body.channel ? String(body.channel) : null,
        platform: body.platform ? String(body.platform) : null,
        fgPartnerId: body.fgPartnerId ? String(body.fgPartnerId) : null,
        fgPartnerNewName: body.fgPartnerNewName ? String(body.fgPartnerNewName) : null,
        fgCommission: (body.fgCommission ?? 0) as string | number,
        campaign: body.campaign ? String(body.campaign) : null,
        runtimeEnv: auth.runtimeEnv
      });
      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: 'Unsupported kind.' }, 400);
  } catch (error) {
    return handleAdminApiError(error, 'Failed to process acquisition update.');
  }
};

export const DELETE: APIRoute = async ({ request, url, locals, cookies }) => {
  try {
    const auth = await resolveAdminApiAuth(request, locals, cookies);
    if (auth instanceof Response) return auth;

    const kind = url.searchParams.get('kind') || '';
    const id = url.searchParams.get('id') || '';

    if (kind === 'ad_spend') {
      await deleteAdSpend(id, auth.runtimeEnv);
      return jsonResponse({ success: true });
    }

    if (kind === 'fg_partner') {
      await deleteFgPartner(id, auth.runtimeEnv);
      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: 'Unsupported kind.' }, 400);
  } catch (error) {
    return handleAdminApiError(error, 'Failed to delete item.');
  }
};
