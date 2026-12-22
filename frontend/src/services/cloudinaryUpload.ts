import { Platform } from 'react-native';
import type { MediaUploadSignatureResponse } from './authApi';

export interface CloudinaryUploadResult {
  publicId: string;
  url: string;
}

export interface UploadToCloudinaryParams {
  fileUri: string;
  fileName: string;
  mimeType: string;
  signaturePayload: MediaUploadSignatureResponse & { type?: string };
  timeoutMs?: number;
  signal?: AbortSignal;
  uploadType?: 'authenticated';
  onProgress?: (progress: number) => void;
}

export async function uploadFileToCloudinary({
  fileUri,
  fileName,
  mimeType,
  signaturePayload,
  timeoutMs = 30_000,
  signal,
  uploadType,
  onProgress,
}: UploadToCloudinaryParams): Promise<CloudinaryUploadResult> {
  if (signal?.aborted) {
    throw new Error('Upload cancelled.');
  }

  const formData = new FormData();

  if (Platform.OS === 'web') {
    const fetchController = new AbortController();
    const fetchTimer = setTimeout(() => fetchController.abort(), timeoutMs);
    try {
      const blobResponse = await fetch(fileUri, { signal: fetchController.signal });
      const blob = await blobResponse.blob();
      formData.append('file', blob, fileName);
    } finally {
      clearTimeout(fetchTimer);
    }
  } else {
    formData.append('file', {
      uri: fileUri,
      name: fileName,
      type: mimeType,
    } as unknown as Blob);
  }

  formData.append('api_key', signaturePayload.apiKey);
  formData.append('timestamp', String(signaturePayload.timestamp));
  formData.append('signature', signaturePayload.signature);
  formData.append('folder', signaturePayload.folder);
  if (uploadType) {
    formData.append('type', uploadType);
  }

  if (typeof XMLHttpRequest === 'undefined') {
    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const res = await fetch(signaturePayload.uploadUrl, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        throw new Error(
          errPayload.error?.message ?? 'Cloud upload failed. Please try again.'
        );
      }
      const parsed = (await res.json()) as {
        public_id?: string;
        secure_url?: string;
        url?: string;
      };
      const finalUrl = parsed.secure_url ?? parsed.url;
      if (!finalUrl) {
        throw new Error('Upload succeeded without a media URL.');
      }
      onProgress?.(1);
      return {
        publicId: parsed.public_id ?? '',
        url: finalUrl,
      };
    } catch (err) {
      if (timedOut) {
        throw new Error('Media upload timed out. Please retry.');
      }
      if (signal?.aborted) {
        throw new Error('Upload cancelled.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  return new Promise<CloudinaryUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => {
      xhr.abort();
      finish(() => reject(new Error('Upload cancelled.')));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', signaturePayload.uploadUrl);
    xhr.timeout = timeoutMs;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const ratio = Math.min(1, Math.max(0, event.loaded / event.total));
        onProgress?.(ratio);
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          public_id?: string;
          secure_url?: string;
          url?: string;
          error?: { message?: string };
        };

        if (xhr.status >= 200 && xhr.status < 300 && parsed.public_id) {
          const finalUrl = parsed.secure_url ?? parsed.url;
          if (!finalUrl) {
            finish(() => reject(new Error('Upload succeeded without a media URL.')));
            return;
          }
          onProgress?.(1);
          finish(() =>
            resolve({
              publicId: parsed.public_id!,
              url: finalUrl,
            })
          );
          return;
        }

        finish(() =>
          reject(
            new Error(
              parsed.error?.message ?? 'Cloud upload failed. Please try again.'
            )
          )
        );
      } catch {
        finish(() => reject(new Error('Unexpected response from media storage.')));
      }
    };

    xhr.onerror = () => {
      finish(() => reject(new Error('Network error while uploading media.')));
    };

    xhr.ontimeout = () => {
      finish(() => reject(new Error('Media upload timed out. Please retry.')));
    };

    xhr.send(formData);
  });
}
