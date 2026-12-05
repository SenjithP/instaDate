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
  signaturePayload: MediaUploadSignatureResponse;
  onProgress?: (progress: number) => void;
}

export async function uploadFileToCloudinary({
  fileUri,
  fileName,
  mimeType,
  signaturePayload,
  onProgress,
}: UploadToCloudinaryParams): Promise<CloudinaryUploadResult> {
  const formData = new FormData();

  if (Platform.OS === 'web') {
    const blobResponse = await fetch(fileUri);
    const blob = await blobResponse.blob();
    formData.append('file', blob, fileName);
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

  return new Promise<CloudinaryUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', signaturePayload.uploadUrl);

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
            reject(new Error('Upload succeeded without a media URL.'));
            return;
          }
          onProgress?.(1);
          resolve({
            publicId: parsed.public_id,
            url: finalUrl,
          });
          return;
        }

        reject(
          new Error(
            parsed.error?.message ?? 'Cloud upload failed. Please try again.'
          )
        );
      } catch {
        reject(new Error('Unexpected response from media storage.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading media.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Media upload timed out. Please retry.'));
    };

    xhr.send(formData);
  });
}
