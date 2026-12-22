import { env } from '../../config/env.js';
import { CloudinaryStorageService } from '../../services/storage.service.js';
import { BadRequestError, ServiceUnavailableError } from '../../utils/errors.js';

const storageService = new CloudinaryStorageService();

export type EvidenceCategory = 'safety-evidence' | 'moderation-appeals';

export const MAX_EVIDENCE_ITEMS = 5;
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'webp', 'png', 'pdf']);

export type EvidenceValidatorFn = (
  userId: string,
  url: string,
  category: EvidenceCategory
) => Promise<void>;

let testEvidenceValidator: EvidenceValidatorFn | null = null;

export function setEvidenceValidatorForTests(fn: EvidenceValidatorFn | null): void {
  testEvidenceValidator = fn;
}

export const evidenceService = {
  createUploadSignature(userId: string, category: EvidenceCategory) {
    return storageService.createSignedUpload({
      authenticated: true,
      folder: `meetnow/${category}/${userId}`,
      resourceType: 'image',
    });
  },

  async validateEvidenceUrls(
    userId: string,
    urls: string[] | undefined,
    category: EvidenceCategory
  ): Promise<string[]> {
    if (!urls || urls.length === 0) return [];
    if (urls.length > MAX_EVIDENCE_ITEMS) {
      throw new BadRequestError(
        `At most ${MAX_EVIDENCE_ITEMS} evidence files may be attached`,
        'TOO_MANY_EVIDENCE_FILES'
      );
    }

    const deduped = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)));
    for (const url of deduped) {
      if (testEvidenceValidator) {
        await testEvidenceValidator(userId, url, category);
        continue;
      }

      const cloud = env.CLOUDINARY_CLOUD_NAME;
      if (!cloud || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
        throw new ServiceUnavailableError(
          'Evidence validation requires configured media storage',
          'STORAGE_NOT_CONFIGURED'
        );
      }

      const prefix = `https://res.cloudinary.com/${cloud}/image/authenticated/`;
      if (!url.startsWith(prefix)) {
        throw new BadRequestError('Invalid or unowned evidence URL', 'INVALID_EVIDENCE');
      }

      const match =
        /^v([0-9]+)\/(meetnow\/(safety-evidence|moderation-appeals)\/([a-zA-Z0-9_-]+)\/[a-zA-Z0-9_-]+)\.(jpg|jpeg|webp|png|pdf)$/.exec(
          url.slice(prefix.length)
        );
      if (
        !match ||
        !match[2] ||
        !match[5] ||
        match[3] !== category ||
        match[4] !== userId ||
        !ALLOWED_EXTENSIONS.has(match[5].toLowerCase())
      ) {
        throw new BadRequestError(
          'Evidence file must belong to the submitting user and use a supported format',
          'INVALID_EVIDENCE'
        );
      }

      const auth = Buffer.from(
        `${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`
      ).toString('base64');
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloud}/resources/image/authenticated/${encodeURIComponent(
          match[2]
        )}`,
        {
          headers: { Authorization: `Basic ${auth}` },
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        }
      );
      if (response.status === 404) {
        throw new BadRequestError('Evidence file not found in storage', 'INVALID_EVIDENCE');
      }
      if (!response.ok) {
        throw new ServiceUnavailableError(
          'Cannot confirm uploaded evidence',
          'EVIDENCE_UNAVAILABLE'
        );
      }
      const data = (await response.json()) as Record<string, unknown>;
      const maxBytes = env.MEDIA_MAX_IMAGE_SIZE_MB * 1024 * 1024;
      if (
        data.public_id !== match[2] ||
        data.type !== 'authenticated' ||
        data.resource_type !== 'image' ||
        data.secure_url !== url ||
        typeof data.bytes !== 'number' ||
        data.bytes <= 0 ||
        data.bytes > maxBytes
      ) {
        throw new BadRequestError(
          'Evidence file failed size or ownership validation',
          'INVALID_EVIDENCE'
        );
      }
    }

    return deduped;
  },
};
