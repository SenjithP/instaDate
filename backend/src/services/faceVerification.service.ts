import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { env } from '../config/env.js';
import { fetchWithDeadline } from '../utils/providerRequest.js';
import { getRequestAbortSignal, throwIfRequestAborted } from '../utils/requestDeadline.js';
import { logger } from '../config/logger.js';
import { BadRequestError, ServiceUnavailableError } from '../utils/errors.js';

export interface VerificationMediaTarget {
  url: string;
  type: 'image' | 'video';
}

export type FaceVerificationOutcome =
  | {
      verified: true;
      confidenceScore: number;
      matchedPhotoCount: number;
    }
  | {
      verified: false;
      reason: string;
      confidenceScore?: number;
    };

export interface VerifySelfieInput {
  selfieBuffer: Buffer;
  gesture: 'VICTORY' | 'THUMB_UP' | 'OPEN_PALM';
  media: VerificationMediaTarget[];
  threshold: number;
  minMatchedPhotos: number;
  clientGestureConfidence?: number;
}

export interface FaceVerificationService {
  readonly providerName: string;
  verifySelfieAgainstMedia(
    input: VerifySelfieInput
  ): Promise<FaceVerificationOutcome>;
}

const MAX_SELFIE_BYTES = 5 * 1024 * 1024;

export function deriveVerificationTargetUrl(
  item: VerificationMediaTarget
): string {
  if (item.type !== 'video') {
    return item.url;
  }

  // Convert Cloudinary video delivery URL to an automatic keyframe JPEG thumbnail
  if (item.url.includes('/video/upload/')) {
    const withTransform = item.url.replace(
      '/video/upload/',
      '/video/upload/so_auto,f_jpg,q_auto/'
    );
    return withTransform.replace(/\.(mp4|mov|webm|mkv)(\?.*)?$/i, '.jpg$2');
  }

  return item.url;
}

export function decodeBase64Selfie(raw: string): Buffer {
  const cleaned = raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleaned) {
    throw new BadRequestError('Selfie image data is required', 'INVALID_SELFIE');
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length < 32 || buffer.length > MAX_SELFIE_BYTES) {
    throw new BadRequestError(
      'Selfie image must be a valid photo under 5MB',
      'INVALID_SELFIE'
    );
  }

  const isJpeg =
    buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  if (!isJpeg && !isPng) {
    throw new BadRequestError(
      'Selfie must be a valid JPEG or PNG image',
      'INVALID_SELFIE'
    );
  }

  return buffer;
}

interface FaceApiDetection {
  descriptor: Float32Array;
}

interface FaceApiTask {
  withFaceLandmarks(): {
    withFaceDescriptors(): Promise<FaceApiDetection[]>;
  };
}

interface FaceApiModule {
  tf: {
    setBackend(backend: string): Promise<boolean>;
    ready(): Promise<void>;
    tensor3d(
      values: Uint8Array,
      shape: [number, number, number],
      dtype: 'int32'
    ): unknown;
    dispose(tensor: unknown): void;
  };
  nets: {
    ssdMobilenetv1: { loadFromDisk(dir: string): Promise<void> };
    faceLandmark68Net: { loadFromDisk(dir: string): Promise<void> };
    faceRecognitionNet: { loadFromDisk(dir: string): Promise<void> };
  };
  detectAllFaces(input: unknown): FaceApiTask;
  euclideanDistance(a: Float32Array, b: Float32Array): number;
}

let faceApiPromise: Promise<FaceApiModule> | null = null;

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = (async () => {
      const distPath = path.resolve(
        'node_modules/@vladmandic/face-api/dist/face-api.node-wasm.js'
      );
      const modelDir = path.resolve('node_modules/@vladmandic/face-api/model');

      const imported = (await import(pathToFileURL(distPath).href)) as {
        default?: FaceApiModule;
      } & Partial<FaceApiModule>;
      const faceapi = (imported.default ?? imported) as FaceApiModule;

      await faceapi.tf.setBackend('wasm');
      await faceapi.tf.ready();

      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromDisk(modelDir),
        faceapi.nets.faceLandmark68Net.loadFromDisk(modelDir),
        faceapi.nets.faceRecognitionNet.loadFromDisk(modelDir),
      ]);

      return faceapi;
    })();
  }
  return faceApiPromise;
}

type Fingers = Record<string, { curl: string; direction: string }>;
export function matchesGesture(hand: Fingers, expected: VerifySelfieInput['gesture']): boolean {
  const straight = (name: string) => hand[name]?.curl === 'none';
  const mostlyStraight = (name: string) =>
    hand[name]?.curl === 'none' || hand[name]?.curl === 'half';
  const folded = (name: string) => ['half', 'full'].includes(hand[name]?.curl ?? '');
  const fingers = ['index', 'middle', 'ring', 'pinky'];
  switch (expected) {
    case 'OPEN_PALM':
      return (
        fingers.filter(straight).length >= 3 &&
        fingers.every(mostlyStraight) &&
        mostlyStraight('thumb')
      );
    case 'VICTORY':
      return (
        straight('index') &&
        straight('middle') &&
        fingers.slice(2).filter(folded).length >= 1
      );
    case 'THUMB_UP':
      return (
        straight('thumb') &&
        /Up/i.test(hand.thumb?.direction ?? '') &&
        fingers.filter(folded).length >= 3
      );
    default:
      return false;
  }
}

// Human caches detections between frames by default. Disable frame reuse and
// serialize inference so a previous request can never supply another user's hand.
let inferenceQueue = Promise.resolve();
let localModelsRegistered = false;
async function loadGestureModel() {
  const root = path.resolve('node_modules/@vladmandic/human');
  const lib = await import(pathToFileURL(path.join(root, 'dist/human.node-wasm.js')).href);
  const Human = lib.Human ?? lib.default.Human;
  const detector = new Human({
    backend: 'wasm', wasmPath: path.resolve('node_modules/@tensorflow/tfjs-backend-wasm/dist') + path.sep,
    modelBasePath: pathToFileURL(path.join(root, 'models')).href + '/',
    cacheSensitivity: 0, filter: { enabled: false }, body: { enabled: false },
    gesture: { enabled: false }, hand: { enabled: true, rotation: true, minConfidence: 0.25, skipFrames: 0, skipTime: 0, maxDetected: 4 },
    face: { enabled: true, detector: { maxDetected: 2, skipFrames: 0, skipTime: 0 },
      mesh: { enabled: false }, iris: { enabled: false }, emotion: { enabled: false },
      description: { enabled: false }, antispoof: { enabled: true, skipFrames: 0, skipTime: 0 },
      liveness: { enabled: true, skipFrames: 0, skipTime: 0 } },
  });
  if (!localModelsRegistered) {
    const prefix = pathToFileURL(path.join(root, 'models')).href + '/';
    detector.tf.io.registerLoadRouter((url: string) => {
      if (typeof url !== 'string' || !url.startsWith(prefix) || !/^[a-z0-9-]+\.json$/.test(url.slice(prefix.length))) return null;
      return { load: async () => {
        const manifest = JSON.parse(await readFile(new URL(url), 'utf8'));
        const specs = [];
        const parts = [];
        for (const group of manifest.weightsManifest) {
          specs.push(...group.weights);
          for (const name of group.paths) {
            if (!/^[a-z0-9-]+\.bin$/.test(name)) throw new Error('Unexpected model file');
            parts.push(await readFile(new URL(name, url)));
          }
        }
        return { ...manifest, weightSpecs: specs, weightData: Uint8Array.from(Buffer.concat(parts)).buffer };
      } };
    });
    localModelsRegistered = true;
  }
  await detector.load();
  return detector;
}
let gestureModel: ReturnType<typeof loadGestureModel> | undefined;
export function checkLiveGesture(image: { rgb: Uint8Array; height: number; width: number }, expected: VerifySelfieInput['gesture']) {
  const task = inferenceQueue.then(async () => {
    const model = await (gestureModel ??= loadGestureModel());
    const tensor = model.tf.tensor3d(image.rgb, [image.height, image.width, 3], 'float32');
    try {
      const result = await model.detect(tensor);
      if (result.error) throw new Error('Liveness inference failed');
      const face = result.face[0];
      const matchingHand = result.hand.find(
        (h: { score: number; landmarks: Fingers }) =>
          h.score >= 0.3 && matchesGesture(h.landmarks, expected)
      );
      const bestHand = result.hand[0];
      const passed =
        result.face.length === 1 &&
        Boolean(face && matchingHand) &&
        face!.live >= 0.5 &&
        face!.real >= 0.5;
      if (!passed) {
        logger.info(
          {
            expected,
            faceCount: result.face.length,
            handCount: result.hand.length,
            live: face?.live,
            real: face?.real,
            handScore: bestHand?.score,
            thumb: bestHand?.landmarks?.thumb,
          },
          'Local gesture/liveness check did not pass'
        );
      }
      return passed;
    } finally {
      tensor.dispose();
    }
  });
  inferenceQueue = task.then(() => {}, () => { gestureModel = undefined; });
  return task;
}

let ageModel: ReturnType<typeof loadAgeModel> | undefined;
async function loadAgeModel() {
  const root = path.resolve('node_modules/@vladmandic/human');
  const lib = await import(pathToFileURL(path.join(root, 'dist/human.node-wasm.js')).href);
  const Human = lib.Human ?? lib.default.Human;
  const detector = new Human({
    backend: 'wasm',
    wasmPath: path.resolve('node_modules/@tensorflow/tfjs-backend-wasm/dist') + path.sep,
    modelBasePath: pathToFileURL(path.join(root, 'models')).href + '/',
    cacheSensitivity: 0, filter: { enabled: false }, body: { enabled: false },
    gesture: { enabled: false }, hand: { enabled: false },
    face: {
      enabled: true,
      detector: { maxDetected: 2, skipFrames: 0, skipTime: 0 },
      mesh: { enabled: false }, iris: { enabled: false }, emotion: { enabled: false },
      description: { enabled: true, skipFrames: 0, skipTime: 0 },
      antispoof: { enabled: true, skipFrames: 0, skipTime: 0 },
      liveness: { enabled: true, skipFrames: 0, skipTime: 0 },
    },
  });
  await detector.load();
  return detector;
}

export async function estimateAgeAndLiveness(selfieBuffer: Buffer): Promise<{
  ok: boolean;
  reason?: string;
  estimatedAge?: number;
  liveScore?: number;
  realScore?: number;
}> {
  const decoded = decodeImageToRgb(selfieBuffer);
  if (!decoded) {
    return { ok: false, reason: 'Could not decode selfie image. Please capture a clear JPEG or PNG photo.' };
  }
  const task = inferenceQueue.then(async () => {
    const model = await (ageModel ??= loadAgeModel());
    const tensor = model.tf.tensor3d(decoded.rgb, [decoded.height, decoded.width, 3], 'float32');
    try {
      const result = await model.detect(tensor);
      if (result.error) throw new Error('Age estimation inference failed');
      if (result.face.length === 0) {
        return { ok: false, reason: 'No face detected. Please center your face in good lighting.' };
      }
      if (result.face.length > 1) {
        return { ok: false, reason: 'Multiple faces detected. Please ensure only you are in the frame.' };
      }
      const face = result.face[0]!;
      if (face.live < 0.75 || face.real < 0.75) {
        return {
          ok: false,
          reason: 'Live selfie check did not pass. Please use your real camera in good lighting without a screen.',
          liveScore: face.live,
          realScore: face.real,
        };
      }
      return {
        ok: true,
        estimatedAge: typeof face.age === 'number' && Number.isFinite(face.age) ? face.age : undefined,
        liveScore: face.live,
        realScore: face.real,
      };
    } finally {
      tensor.dispose();
    }
  });
  inferenceQueue = task.then(() => {}, () => { ageModel = undefined; });
  return task;
}

function readJpegExifOrientation(buffer: Buffer): number {
  if (buffer.length < 12 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return 1;
  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) break;
    const marker = buffer[offset + 1]!;
    offset += 2;
    if (marker === 0xd9 || marker === 0xda) break;
    const segLen = buffer.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buffer.length) break;
    if (marker === 0xe1 && segLen >= 14 && buffer.toString('ascii', offset + 2, offset + 8) === 'Exif\0\0') {
      const tiff = offset + 8;
      const little = buffer.toString('ascii', tiff, tiff + 2) === 'II';
      const u16 = (o: number) => (little ? buffer.readUInt16LE(o) : buffer.readUInt16BE(o));
      const u32 = (o: number) => (little ? buffer.readUInt32LE(o) : buffer.readUInt32BE(o));
      const ifd0 = tiff + u32(tiff + 4);
      if (ifd0 + 2 <= offset + segLen) {
        const count = u16(ifd0);
        for (let i = 0; i < count; i += 1) {
          const entry = ifd0 + 2 + i * 12;
          if (entry + 12 > offset + segLen) break;
          if (u16(entry) === 0x0112) {
            const val = u16(entry + 8);
            return val >= 1 && val <= 8 ? val : 1;
          }
        }
      }
      return 1;
    }
    offset += segLen;
  }
  return 1;
}

function applyExifOrientation(
  rgba: Uint8Array,
  width: number,
  height: number,
  orientation: number
): { rgba: Uint8Array; width: number; height: number } {
  if (orientation <= 1 || orientation > 8) return { rgba, width, height };
  const swapped = orientation >= 5;
  const outW = swapped ? height : width;
  const outH = swapped ? width : height;
  const out = new Uint8Array(outW * outH * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let nx = x;
      let ny = y;
      switch (orientation) {
        case 2: nx = width - 1 - x; break;
        case 3: nx = width - 1 - x; ny = height - 1 - y; break;
        case 4: ny = height - 1 - y; break;
        case 5: nx = y; ny = x; break;
        case 6: nx = height - 1 - y; ny = x; break;
        case 7: nx = height - 1 - y; ny = width - 1 - x; break;
        case 8: nx = y; ny = width - 1 - x; break;
      }
      const sp = (y * width + x) * 4;
      const dp = (ny * outW + nx) * 4;
      out[dp] = rgba[sp]!;
      out[dp + 1] = rgba[sp + 1]!;
      out[dp + 2] = rgba[sp + 2]!;
      out[dp + 3] = rgba[sp + 3]!;
    }
  }
  return { rgba: out, width: outW, height: outH };
}

function decodeImageToRgb(buffer: Buffer): {
  rgb: Uint8Array;
  width: number;
  height: number;
  avgBrightness: number;
} | null {
  try {
    let rgba: Uint8Array;
    let width: number;
    let height: number;

    const isJpeg =
      buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;

    if (isJpeg) {
      const orientation = readJpegExifOrientation(buffer);
      const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
      const oriented = applyExifOrientation(decoded.data, decoded.width, decoded.height, orientation);
      rgba = oriented.rgba;
      width = oriented.width;
      height = oriented.height;
    } else if (isPng) {
      const decoded = PNG.sync.read(buffer);
      rgba = new Uint8Array(decoded.data);
      width = decoded.width;
      height = decoded.height;
    } else {
      return null;
    }

    // Downsample large photos to max 480px on the longest edge for fast inference
    const maxDim = Math.max(width, height);
    const step = maxDim > 480 ? Math.ceil(maxDim / 480) : 1;
    const outW = Math.floor(width / step);
    const outH = Math.floor(height / step);
    const rgb = new Uint8Array(outW * outH * 3);

    let lumaSum = 0;
    let outIdx = 0;
    for (let y = 0; y < outH; y += 1) {
      const srcY = y * step;
      for (let x = 0; x < outW; x += 1) {
        const srcX = x * step;
        const srcIdx = (srcY * width + srcX) * 4;
        const r = rgba[srcIdx] ?? 0;
        const g = rgba[srcIdx + 1] ?? 0;
        const b = rgba[srcIdx + 2] ?? 0;
        rgb[outIdx] = r;
        rgb[outIdx + 1] = g;
        rgb[outIdx + 2] = b;
        outIdx += 3;
        lumaSum += 0.299 * r + 0.587 * g + 0.114 * b;
      }
    }

    return {
      rgb,
      width: outW,
      height: outH,
      avgBrightness: lumaSum / Math.max(1, outW * outH),
    };
  } catch {
    return null;
  }
}

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'res.cloudinary.com'
    ) {
      return null;
    }

    throwIfRequestAborted();
    const { response, body: arrayBuf } = await fetchWithDeadline(
      'CloudinaryMediaFetch',
      parsed.toString(),
      { redirect: 'error', signal: getRequestAbortSignal() ?? null },
      3_000,
      async (r) => (r.ok ? r.arrayBuffer() : null)
    );
    if (!response.ok || !arrayBuf) return null;
    return Buffer.from(arrayBuf);
  } catch {
    return null;
  }
}

/**
 * 100% free local verification provider using @vladmandic/face-api (128-dim FaceNet embeddings).
 */
export class LocalFaceVerificationProvider implements FaceVerificationService {
  readonly providerName = 'local';

  async verifySelfieAgainstMedia(
    input: VerifySelfieInput
  ): Promise<FaceVerificationOutcome> {
    const decodedSelfie = decodeImageToRgb(input.selfieBuffer);
    if (!decodedSelfie) {
      return {
        verified: false,
        reason: 'Could not decode selfie photo. Please try again.',
      };
    }

    if (decodedSelfie.avgBrightness < 32) {
      return {
        verified: false,
        reason: 'Photo too blurry or dark',
      };
    }

    if (!await checkLiveGesture(decodedSelfie, input.gesture)) {
      return { verified: false, reason: 'Show the requested hand gesture beside your face in good lighting.' };
    }

    const faceapi = await getFaceApi();

    const selfieTensor = faceapi.tf.tensor3d(
      decodedSelfie.rgb,
      [decodedSelfie.height, decodedSelfie.width, 3],
      'int32'
    );
    let selfieDetections: FaceApiDetection[];
    try {
      selfieDetections = await faceapi
        .detectAllFaces(selfieTensor)
        .withFaceLandmarks()
        .withFaceDescriptors();
    } finally {
      faceapi.tf.dispose(selfieTensor);
    }

    if (selfieDetections.length === 0) {
      return {
        verified: false,
        reason:
          'No face detected in your selfie. Please center your face in good lighting.',
      };
    }
    if (selfieDetections.length > 1) {
      return {
        verified: false,
        reason: 'Multiple faces detected',
      };
    }

    const selfieDescriptor = selfieDetections[0]?.descriptor;
    if (!selfieDescriptor || selfieDescriptor.length === 0) {
      return {
        verified: false,
        reason: 'Photo too blurry or dark',
      };
    }

    const targetUrls = input.media.map(deriveVerificationTargetUrl);
    const refBuffers = await Promise.all(targetUrls.map(fetchImageBuffer));
    const scores: number[] = [];

    for (const refBuffer of refBuffers) {
      if (!refBuffer || refBuffer.length < 32) continue;
      const decodedRef = decodeImageToRgb(refBuffer);
      if (!decodedRef) continue;

      const refTensor = faceapi.tf.tensor3d(
        decodedRef.rgb,
        [decodedRef.height, decodedRef.width, 3],
        'int32'
      );
      try {
        const refDetections = await faceapi
          .detectAllFaces(refTensor)
          .withFaceLandmarks()
          .withFaceDescriptors();
        // Only count clear solo profile photos
        if (refDetections.length !== 1) continue;
        const refDescriptor = refDetections[0]?.descriptor;
        if (!refDescriptor || refDescriptor.length === 0) continue;

        const distance = faceapi.euclideanDistance(selfieDescriptor, refDescriptor);
        // Map FaceNet Euclidean distance (0.60 cutoff) to [0, 1] similarity (0.75 threshold)
        const similarity = Math.max(0, Math.min(1, 1 - distance / 2.4));
        scores.push(similarity);
      } finally {
        faceapi.tf.dispose(refTensor);
      }
    }

    if (scores.length === 0) {
      return {
        verified: false,
        reason: "Face didn't match your profile photos",
      };
    }

    const matchedCount = scores.filter((s) => s >= input.threshold).length;
    const bestScore = Math.max(...scores);

    logger.info(
      {
        provider: this.providerName,
        scores: scores.map((s) => Number(s.toFixed(4))),
        matchedCount,
        threshold: input.threshold,
      },
      'Face verification comparison completed'
    );

    if (matchedCount >= input.minMatchedPhotos) {
      return {
        verified: true,
        confidenceScore: Number(bestScore.toFixed(4)),
        matchedPhotoCount: matchedCount,
      };
    }

    return {
      verified: false,
      reason: "Face didn't match your profile photos",
      confidenceScore: Number(bestScore.toFixed(4)),
    };
  }
}

/**
 * Face++ Free Tier REST API provider (FACE_VERIFICATION_PROVIDER=faceplusplus).
 */
export class FacePlusPlusVerificationProvider implements FaceVerificationService {
  readonly providerName = 'faceplusplus';

  private getCredentials(): { apiKey: string; apiSecret: string } {
    if (!env.FACEPLUSPLUS_API_KEY || !env.FACEPLUSPLUS_API_SECRET) {
      throw new ServiceUnavailableError(
        'Face++ API credentials are not configured',
        'FACE_VERIFICATION_NOT_CONFIGURED'
      );
    }
    return {
      apiKey: env.FACEPLUSPLUS_API_KEY,
      apiSecret: env.FACEPLUSPLUS_API_SECRET,
    };
  }

  async verifySelfieAgainstMedia(
    input: VerifySelfieInput
  ): Promise<FaceVerificationOutcome> {
    const { apiKey, apiSecret } = this.getCredentials();
    const selfieBase64 = input.selfieBuffer.toString('base64');

    const detectForm = new URLSearchParams({
      api_key: apiKey,
      api_secret: apiSecret,
      image_base64: selfieBase64,
      return_attributes: 'blur',
    });

    throwIfRequestAborted();
    const { response: detectRes, body: detectData } = await fetchWithDeadline(
      'FacePlusPlus',
      'https://api-us.faceplusplus.com/facepp/v3/detect',
      {
        method: 'POST',
        signal: getRequestAbortSignal() ?? null,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: detectForm.toString(),
      },
      8_000,
      async (r) =>
        (r.ok
          ? ((await r.json().catch(() => ({}))) as {
              faces?: Array<{
                face_token: string;
                attributes?: { blur?: { blurness?: { value?: number } } };
              }>;
            })
          : {})
    );

    if (!detectRes.ok) {
      throw new ServiceUnavailableError(
        'Face verification service is temporarily unavailable',
        'FACE_VERIFICATION_UNAVAILABLE'
      );
    }

    const faces = detectData.faces ?? [];
    if (faces.length === 0) {
      return {
        verified: false,
        reason: 'No face detected in your selfie. Please center your face in good lighting.',
      };
    }
    if (faces.length > 1) {
      return {
        verified: false,
        reason: 'Multiple faces detected',
      };
    }

    const blurVal = faces[0]!.attributes?.blur?.blurness?.value ?? 0;
    if (blurVal > 70) {
      return {
        verified: false,
        reason: 'Photo too blurry or dark',
      };
    }

    const targetUrls = input.media.map(deriveVerificationTargetUrl);
    let matchedCount = 0;
    let bestScore = 0;

    for (const imageUrl of targetUrls) {
      const compareForm = new URLSearchParams({
        api_key: apiKey,
        api_secret: apiSecret,
        face_token1: faces[0]!.face_token,
        image_url2: imageUrl,
      });

      throwIfRequestAborted();
      const { response: compareRes, body: compareData } = await fetchWithDeadline(
        'FacePlusPlusCompare',
        'https://api-us.faceplusplus.com/facepp/v3/compare',
        {
          method: 'POST',
          signal: getRequestAbortSignal() ?? null,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: compareForm.toString(),
        },
        8_000,
        async (r) =>
          (r.ok
            ? ((await r.json().catch(() => ({}))) as {
                confidence?: number;
                faces2?: unknown[];
              })
            : {})
      );

      if (!compareRes.ok) continue;
      if ((compareData.faces2?.length ?? 0) !== 1) continue;

      const normalized = (compareData.confidence ?? 0) / 100;
      bestScore = Math.max(bestScore, normalized);
      if (normalized >= input.threshold) {
        matchedCount += 1;
      }
    }

    if (matchedCount >= input.minMatchedPhotos) {
      return {
        verified: true,
        confidenceScore: Number(bestScore.toFixed(4)),
        matchedPhotoCount: matchedCount,
      };
    }

    return {
      verified: false,
      reason: "Face didn't match your profile photos",
      confidenceScore: Number(bestScore.toFixed(4)),
    };
  }
}

/**
 * AWS Rekognition adapter (FACE_VERIFICATION_PROVIDER=rekognition).
 */
export class RekognitionFaceVerificationProvider
  implements FaceVerificationService
{
  readonly providerName = 'rekognition';

  async verifySelfieAgainstMedia(
    input: VerifySelfieInput
  ): Promise<FaceVerificationOutcome> {
    if (
      !env.AWS_REGION ||
      !env.AWS_ACCESS_KEY_ID ||
      !env.AWS_SECRET_ACCESS_KEY
    ) {
      throw new ServiceUnavailableError(
        'AWS Rekognition credentials are not configured',
        'FACE_VERIFICATION_NOT_CONFIGURED'
      );
    }

    try {
      const sdkName = '@aws-sdk/client-rekognition';
      const rekognitionModule = (await import(sdkName)) as {
        RekognitionClient: new (cfg: Record<string, unknown>) => {
          send(cmd: unknown): Promise<Record<string, unknown>>;
        };
        DetectFacesCommand: new (input: Record<string, unknown>) => unknown;
        CompareFacesCommand: new (input: Record<string, unknown>) => unknown;
      };

      const client = new rekognitionModule.RekognitionClient({
        region: env.AWS_REGION,
        credentials: {
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
        },
      });

      const detectResult = (await client.send(
        new rekognitionModule.DetectFacesCommand({
          Image: { Bytes: input.selfieBuffer },
          Attributes: ['DEFAULT'],
        })
      )) as {
        FaceDetails?: Array<{ Quality?: { Brightness?: number; Sharpness?: number } }>;
      };

      const detectedFaces = detectResult.FaceDetails ?? [];
      if (detectedFaces.length === 0) {
        return {
          verified: false,
          reason:
            'No face detected in your selfie. Please center your face in good lighting.',
        };
      }
      if (detectedFaces.length > 1) {
        return {
          verified: false,
          reason: 'Multiple faces detected',
        };
      }

      const quality = detectedFaces[0]?.Quality;
      if (
        (quality?.Brightness !== undefined && quality.Brightness < 20) ||
        (quality?.Sharpness !== undefined && quality.Sharpness < 20)
      ) {
        return {
          verified: false,
          reason: 'Photo too blurry or dark',
        };
      }

      const targetUrls = input.media.map(deriveVerificationTargetUrl);
      let matchedCount = 0;
      let bestScore = 0;

      for (const url of targetUrls) {
        const refBuffer = await fetchImageBuffer(url);
        if (!refBuffer) continue;

        const compareResult = (await client.send(
          new rekognitionModule.CompareFacesCommand({
            SourceImage: { Bytes: input.selfieBuffer },
            TargetImage: { Bytes: refBuffer },
            SimilarityThreshold: Math.round(input.threshold * 100),
          })
        )) as {
          FaceMatches?: Array<{ Similarity?: number }>;
          UnmatchedFaces?: unknown[];
        };

        const matches = compareResult.FaceMatches ?? [];
        const unmatched = compareResult.UnmatchedFaces ?? [];
        if (matches.length + unmatched.length !== 1) continue;

        const sim = (matches[0]?.Similarity ?? 0) / 100;
        bestScore = Math.max(bestScore, sim);
        if (sim >= input.threshold) {
          matchedCount += 1;
        }
      }

      if (matchedCount >= input.minMatchedPhotos) {
        return {
          verified: true,
          confidenceScore: Number(bestScore.toFixed(4)),
          matchedPhotoCount: matchedCount,
        };
      }

      return {
        verified: false,
        reason: "Face didn't match your profile photos",
        confidenceScore: Number(bestScore.toFixed(4)),
      };
    } catch (err) {
      if (err instanceof ServiceUnavailableError) {
        throw err;
      }
      logger.error({ err }, 'AWS Rekognition verification failed');
      throw new ServiceUnavailableError(
        'AWS Rekognition SDK is unavailable or failed to process verification',
        'FACE_VERIFICATION_UNAVAILABLE'
      );
    }
  }
}

function createConfiguredProvider(): FaceVerificationService {
  switch (env.FACE_VERIFICATION_PROVIDER) {
    case 'faceplusplus':
      return new FacePlusPlusVerificationProvider();
    case 'rekognition':
      return new RekognitionFaceVerificationProvider();
    case 'local':
    default:
      return new LocalFaceVerificationProvider();
  }
}

const defaultFaceVerificationService: FaceVerificationService =
  createConfiguredProvider();
let activeFaceVerificationService: FaceVerificationService =
  defaultFaceVerificationService;

export function getFaceVerificationService(): FaceVerificationService {
  if (activeFaceVerificationService === defaultFaceVerificationService &&
      !(activeFaceVerificationService instanceof LocalFaceVerificationProvider)) {
    const provider = activeFaceVerificationService;
    return {
      providerName: provider.providerName,
      async verifySelfieAgainstMedia(input) {
        const image = decodeImageToRgb(input.selfieBuffer);
        if (!image || image.avgBrightness < 32 || !await checkLiveGesture(image, input.gesture)) {
          return { verified: false, reason: 'Show the requested gesture beside your face in good lighting.' };
        }
        return provider.verifySelfieAgainstMedia(input);
      },
    };
  }
  return activeFaceVerificationService;
}

export function setFaceVerificationService(
  custom: FaceVerificationService | null
): void {
  if (env.NODE_ENV !== 'test') throw new Error('Provider overrides require test mode');
  activeFaceVerificationService = custom ?? defaultFaceVerificationService;
}
