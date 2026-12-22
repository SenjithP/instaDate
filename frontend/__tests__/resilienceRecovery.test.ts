import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as Location from 'expo-location';
import { acquireBoundedLocation, withLocationTimeout } from '../src/services/safeLocation';
import { DateModeCheckinSyncController } from '../src/utils/dateModeCheckinSync';
import { uploadFileToCloudinary } from '../src/services/cloudinaryUpload';
import { runRevocationRecoveryPass } from '../src/services/revocationRetryScheduler';
import { isInactiveSosError } from '../src/utils/sosDeliveryStatus';

jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4, BestForNavigation: 6 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(),
}));

describe('Release 1 — Frontend Resilience & Failure Recovery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Issue 2 & 13: acquireBoundedLocation resolves null promptly when GPS never responds', async () => {
    (Location.getCurrentPositionAsync as jest.Mock).mockImplementation(
      () => new Promise(() => {})
    );
    const result = await acquireBoundedLocation({ timeoutMs: 30 });
    expect(result).toBeNull();
  });

  test('Issue 4: DateModeCheckinSyncController triggers SOS immediately without waiting on hanging NEED_HELP check-in', async () => {
    const onSosRequested = jest.fn(async () => ({ sosEventId: 'sos-fast-1' }));
    const checkinMeetup = jest.fn(
      () => new Promise<{ meetup?: never }>(() => {})
    );

    const controller = new DateModeCheckinSyncController({
      getMeetup: async () => ({ id: 'meetup-1', status: 'IN_PROGRESS' }),
      checkinMeetup,
      onSosRequested,
      onStateChange: () => undefined,
    });
    controller.setSession('meetup-1', 'user-1');

    // Start submitNeedHelp without awaiting checkinMeetup resolution
    const helpPromise = controller.submitNeedHelp();
    await Promise.resolve();
    await Promise.resolve();

    expect(onSosRequested).toHaveBeenCalledTimes(1);
    expect(checkinMeetup).toHaveBeenCalledTimes(1);
    void helpPromise;
  });

  test('Issue 11: uploadFileToCloudinary sets xhr.timeout and rejects cleanly on timeout', async () => {
    const origXhr = globalThis.XMLHttpRequest;
    let capturedTimeout = 0;
    class MockXhr {
      timeout = 0;
      upload: { onprogress?: (e: unknown) => void } = {};
      onload?: () => void;
      onerror?: () => void;
      ontimeout?: () => void;
      open() {}
      abort() {}
      send() {
        capturedTimeout = this.timeout;
        setTimeout(() => this.ontimeout?.(), 10);
      }
    }
    globalThis.XMLHttpRequest = MockXhr as unknown as typeof XMLHttpRequest;
    try {
      await expect(
        uploadFileToCloudinary({
          fileUri: 'file:///photo.jpg',
          fileName: 'photo.jpg',
          mimeType: 'image/jpeg',
          timeoutMs: 1234,
          signaturePayload: {
            uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
            cloudName: 'demo',
            resourceType: 'image',
            expiresAt: Date.now() + 60_000,
            apiKey: 'k',
            timestamp: 1,
            signature: 's',
            folder: 'f',
          },
        })
      ).rejects.toThrow('Media upload timed out');
      expect(capturedTimeout).toBe(1234);
    } finally {
      globalThis.XMLHttpRequest = origXhr;
    }
  });

  test('Issue 15: runRevocationRecoveryPass executes safely when queues are empty', async () => {
    await expect(runRevocationRecoveryPass('user-res-1')).resolves.toBeUndefined();
  });

  test('Issue 11: withLocationTimeout bounds hanging permission requests', async () => {
    const res = await withLocationTimeout(new Promise<string>(() => {}), 25);
    expect(res).toBeNull();
  });
});

test('a cancelled alert is distinct from an offline failure', () => {
  expect(isInactiveSosError({ code: 'SOS_INACTIVE' })).toBe(true);
  expect(isInactiveSosError({ code: 'NETWORK_ERROR' })).toBe(false);
  expect(isInactiveSosError(null)).toBe(false);
});

