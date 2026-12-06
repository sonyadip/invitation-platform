import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

export type RuntimeEnv = Record<string, any>;

export interface R2BucketBinding {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | Blob | string,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
      };
    }
  ): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
}

const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

function getEnv(name: string, runtimeEnv?: RuntimeEnv): string {
  const runtimeVal = runtimeEnv?.[name];
  if (typeof runtimeVal === 'string' && runtimeVal.trim()) return runtimeVal;
  const procVal = typeof process !== 'undefined' ? process.env[name] : '';
  if (procVal) return procVal;
  const metaVal = (import.meta as any).env?.[name];
  return typeof metaVal === 'string' ? metaVal : '';
}

function getR2Binding(runtimeEnv?: RuntimeEnv): R2BucketBinding | null {
  const candidate = runtimeEnv?.MEDIA_BUCKET;
  if (candidate && typeof candidate.put === 'function' && typeof candidate.delete === 'function') {
    return candidate as R2BucketBinding;
  }
  return null;
}

function getR2Config(runtimeEnv?: RuntimeEnv) {
  const accountId = getEnv('R2_ACCOUNT_ID', runtimeEnv);
  const accessKeyId = getEnv('R2_ACCESS_KEY_ID', runtimeEnv);
  const secretAccessKey = getEnv('R2_SECRET_ACCESS_KEY', runtimeEnv);
  const bucketName = getEnv('R2_BUCKET_NAME', runtimeEnv) || 'senadda-media';
  const publicUrl = (getEnv('R2_PUBLIC_URL', runtimeEnv) || 'https://media.senadda.id').replace(/\/$/, '');
  const useR2Raw = getEnv('USE_R2_STORAGE', runtimeEnv).trim().toLowerCase();
  const disabled = useR2Raw === 'false' || useR2Raw === '0';
  const binding = getR2Binding(runtimeEnv);
  const hasS3Credentials = Boolean(accountId && accessKeyId && secretAccessKey);
  const configured = !disabled && (Boolean(binding) || hasS3Credentials);

  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl, binding, hasS3Credentials, configured };
}

/**
 * Checks whether Cloudflare R2 uploads are available via Worker binding or S3 credentials.
 */
export function isR2StorageConfigured(runtimeEnv?: RuntimeEnv): boolean {
  return getR2Config(runtimeEnv).configured;
}

/**
 * Only allows Supabase Storage fallback when explicitly opted out of R2.
 */
export function isSupabaseFallbackAllowed(runtimeEnv?: RuntimeEnv): boolean {
  const useR2Raw = getEnv('USE_R2_STORAGE', runtimeEnv).trim().toLowerCase();
  const fallbackRaw = getEnv('ALLOW_SUPABASE_STORAGE_FALLBACK', runtimeEnv).trim().toLowerCase();
  return useR2Raw === 'false' || useR2Raw === '0' || fallbackRaw === 'true';
}

/**
 * Rejects payloads containing Supabase Storage public URLs when R2 is enforced.
 * Existing legacy URLs already saved on a record can be exempted via `allowedUrls`.
 */
export function findSupabaseStorageUrl(
  value: unknown,
  allowedUrls?: ReadonlySet<string>
): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (allowedUrls && allowedUrls.has(trimmed)) return null;
    return /https?:\/\/[^/\s]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(trimmed)
      ? trimmed
      : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findSupabaseStorageUrl(item, allowedUrls);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const val of Object.values(value as Record<string, unknown>)) {
      const hit = findSupabaseStorageUrl(val, allowedUrls);
      if (hit) return hit;
    }
  }
  return null;
}

/**
 * Extracts the R2 object key from a public CDN media URL (e.g. https://media.senadda.id/...).
 */
export function extractR2Key(url: string | null | undefined, runtimeEnv?: RuntimeEnv): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const cfg = getR2Config(runtimeEnv);
  try {
    const parsedUrl = new URL(trimmed);
    const parsedPublic = new URL(cfg.publicUrl);
    if (parsedUrl.origin.toLowerCase() !== parsedPublic.origin.toLowerCase()) return null;
    const basePath = parsedPublic.pathname.replace(/\/+$/, '');
    let pathname = parsedUrl.pathname;
    if (basePath && pathname.startsWith(basePath)) {
      pathname = pathname.slice(basePath.length);
    }
    const cleanKey = decodeURIComponent(pathname).replace(/^\/+/, '');
    return cleanKey || null;
  } catch {
    return null;
  }
}

let s3ClientInstance: S3Client | null = null;
let s3ClientKey = '';

export function getR2Client(runtimeEnv?: RuntimeEnv): S3Client {
  const cfg = getR2Config(runtimeEnv);
  if (!cfg.hasS3Credentials) {
    throw new Error('Cloudflare R2 S3 credentials are not configured in environment variables.');
  }

  const key = `${cfg.accountId}::${cfg.accessKeyId}::${cfg.secretAccessKey}`;
  if (!s3ClientInstance || s3ClientKey !== key) {
    s3ClientInstance = new S3Client({
      region: 'auto',
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey
      }
    });
    s3ClientKey = key;
  }
  return s3ClientInstance;
}

export async function uploadToR2(
  path: string,
  data: ArrayBuffer | Uint8Array | Buffer,
  contentType: string,
  runtimeEnv?: RuntimeEnv
): Promise<string> {
  const cfg = getR2Config(runtimeEnv);
  const normalizedKey = path.replace(/^\/+/, '');

  if (cfg.binding) {
    const payload = data instanceof ArrayBuffer ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    await cfg.binding.put(normalizedKey, payload, {
      httpMetadata: {
        contentType,
        cacheControl: IMMUTABLE_CACHE_CONTROL
      }
    });
    return `${cfg.publicUrl}/${normalizedKey}`;
  }

  const client = getR2Client(runtimeEnv);
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data as any);

  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucketName,
      Key: normalizedKey,
      Body: body,
      ContentType: contentType,
      CacheControl: IMMUTABLE_CACHE_CONTROL
    })
  );

  return `${cfg.publicUrl}/${normalizedKey}`;
}

export async function deleteFromR2(
  path: string,
  runtimeEnv?: RuntimeEnv
): Promise<void> {
  const cfg = getR2Config(runtimeEnv);
  const normalizedKey = path.replace(/^\/+/, '');
  if (!normalizedKey) return;

  if (cfg.binding) {
    await cfg.binding.delete(normalizedKey);
    return;
  }

  const client = getR2Client(runtimeEnv);
  await client.send(
    new DeleteObjectCommand({
      Bucket: cfg.bucketName,
      Key: normalizedKey
    })
  );
}
