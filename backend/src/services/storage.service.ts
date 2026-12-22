import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { fetchWithDeadline } from '../utils/providerRequest.js';
import { getRequestAbortSignal } from '../utils/requestDeadline.js';
import { BadRequestError, ServiceUnavailableError } from '../utils/errors.js';

export type StorageResourceType = 'image' | 'video';

export interface CreateSignedUploadInput {
  authenticated?: boolean;
  folder: string;
  resourceType: StorageResourceType;
}

export interface SignedUploadResult {
  signature: string;
  timestamp: number;
  cloudName: string;
  apiKey: string;
  folder: string;
  resourceType: StorageResourceType;
  uploadUrl: string;
  expiresAt: number;
}

export interface AssetDeletionResult {
  publicId: string;
  status: 'deleted' | 'not_found' | 'skipped_unconfigured' | 'failed';
}

export interface StorageService {
  isConfigured(): boolean;
  createSignedUpload(input: CreateSignedUploadInput): SignedUploadResult;
  deleteAsset(
    publicId: string,
    resourceType: StorageResourceType
  ): Promise<AssetDeletionResult>;
}

function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1')
    .update(`${sorted}${apiSecret}`)
    .digest('hex');
}

// Confirm the resource with Cloudinary rather than trusting a URL supplied by the client.
export async function verifyPrivateEvidence(userId: string, url: string): Promise<void> {
  const invalid = () => new BadRequestError('Invalid or unowned appeal evidence.', 'INVALID_EVIDENCE');
  const cloud = env.CLOUDINARY_CLOUD_NAME;
  const prefix = 'https://res.cloudinary.com/' + cloud + '/image/authenticated/';
  if (!cloud || !url.startsWith(prefix)) throw invalid();
  const match = /^v([0-9]+)\/(meetnow\/verification-appeals\/([a-zA-Z0-9_-]+)\/[a-zA-Z0-9_-]+)\.(jpg|jpeg|webp|png)$/.exec(url.slice(prefix.length));
  if (!match || match[3] !== userId || !match[2]) throw invalid();
  const auth = Buffer.from(env.CLOUDINARY_API_KEY + ':' + env.CLOUDINARY_API_SECRET).toString('base64');
  const response = await fetch('https://api.cloudinary.com/v1_1/' + cloud +
    '/resources/image/authenticated/' + encodeURIComponent(match[2]), {
    headers: { Authorization: 'Basic ' + auth }, redirect: 'error', signal: AbortSignal.timeout(5000)
  });
  if (response.status === 404) throw invalid();
  if (!response.ok) throw new ServiceUnavailableError('Cannot confirm private evidence.', 'EVIDENCE_UNAVAILABLE');
  const data = await response.json() as Record<string, unknown>;
  if (data.public_id !== match[2] || data.type !== 'authenticated' || data.resource_type !== 'image' ||
      data.secure_url !== url || typeof data.bytes !== 'number' || data.bytes <= 0 ||
      data.bytes > env.MEDIA_MAX_IMAGE_SIZE_MB * 1024 * 1024) throw invalid();
}

export class CloudinaryStorageService implements StorageService {
  isConfigured(): boolean {
    return env.hasCloudinary;
  }

  createSignedUpload(input: CreateSignedUploadInput): SignedUploadResult {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableError(
        'Cloud media storage is not configured. Please set valid Cloudinary credentials.',
        'STORAGE_NOT_CONFIGURED'
      );
    }

    const cloudName = env.CLOUDINARY_CLOUD_NAME!;
    const apiKey = env.CLOUDINARY_API_KEY!;
    const apiSecret = env.CLOUDINARY_API_SECRET!;
    const timestamp = Math.floor(Date.now() / 1000);

    const signature = signCloudinaryParams(
      {
        folder: input.folder,
        ...(input.authenticated ? { type: 'authenticated' } : {}),
        timestamp,
      },
      apiSecret
    );

    return {
      signature,
      timestamp,
      cloudName,
      apiKey,
      folder: input.folder,
      resourceType: input.resourceType,
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${input.resourceType}/upload`,
      expiresAt: timestamp + env.MEDIA_UPLOAD_SIGNATURE_TTL_SECONDS,
    };
  }

  async deleteAsset(
    publicId: string,
    resourceType: StorageResourceType
  ): Promise<AssetDeletionResult> {
    if (!this.isConfigured()) {
      logger.debug(
        { publicId, resourceType },
        'Skipping Cloudinary asset cleanup because credentials are not configured'
      );
      return { publicId, status: 'skipped_unconfigured' };
    }

    const cloudName = env.CLOUDINARY_CLOUD_NAME!;
    const apiKey = env.CLOUDINARY_API_KEY!;
    const apiSecret = env.CLOUDINARY_API_SECRET!;
    const timestamp = Math.floor(Date.now() / 1000);

    const signature = signCloudinaryParams(
      {
        public_id: publicId,
        timestamp,
      },
      apiSecret
    );

    try {
      const form = new URLSearchParams({
        public_id: publicId,
        api_key: apiKey,
        timestamp: String(timestamp),
        signature,
      });

      const { response, body: payload } = await fetchWithDeadline(
        'CloudinaryDestroy',
        `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
        {
          method: 'POST',
          signal: getRequestAbortSignal() ?? null,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        },
        8_000,
        async (r) =>
          (r.ok
            ? ((await r.json().catch(() => ({}))) as { result?: string })
            : {})
      );

      if (response.status === 404) {
        return { publicId, status: 'not_found' };
      }

      if (!response.ok) {
        logger.warn(
          { publicId, resourceType, status: response.status },
          'Cloudinary asset cleanup returned non-OK status'
        );
        return { publicId, status: 'failed' };
      }

      if (payload.result === 'ok') {
        return { publicId, status: 'deleted' };
      }
      if (payload.result === 'not found') {
        return { publicId, status: 'not_found' };
      }

      logger.warn(
        { publicId, resourceType, result: payload.result },
        'Cloudinary asset cleanup returned unexpected result'
      );
      return { publicId, status: 'failed' };
    } catch (err) {
      logger.warn(
        { err, publicId, resourceType },
        'Cloudinary asset cleanup failed'
      );
      return { publicId, status: 'failed' };
    }
  }
}

const defaultStorageService: StorageService = new CloudinaryStorageService();
let activeStorageService: StorageService = defaultStorageService;

export function getStorageService(): StorageService {
  return activeStorageService;
}

export function setStorageService(custom: StorageService | null): void {
  activeStorageService = custom ?? defaultStorageService;
}
