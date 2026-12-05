import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ServiceUnavailableError } from '../utils/errors.js';

export type StorageResourceType = 'image' | 'video';

export interface CreateSignedUploadInput {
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

export interface StorageService {
  isConfigured(): boolean;
  createSignedUpload(input: CreateSignedUploadInput): SignedUploadResult;
  deleteAsset(publicId: string, resourceType: StorageResourceType): Promise<void>;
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
  ): Promise<void> {
    if (!this.isConfigured()) {
      logger.debug(
        { publicId, resourceType },
        'Skipping Cloudinary asset cleanup because credentials are not configured'
      );
      return;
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

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        }
      );

      if (!response.ok) {
        logger.warn(
          { publicId, resourceType, status: response.status },
          'Cloudinary asset cleanup returned non-OK status'
        );
      }
    } catch (err) {
      logger.warn(
        { err, publicId, resourceType },
        'Cloudinary asset cleanup failed'
      );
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
