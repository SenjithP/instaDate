import { verifyAndConsumeReauthToken } from '../../services/reauthentication.service.js';
import { ForbiddenError, GoneError, NotFoundError } from '../../utils/errors.js';
import { exportRepository, processExportJob } from './export.worker.js';

export const exportService = {
  async requestExport(
    userId: string,
    reauthToken: string,
    sessionId?: string
  ) {
    await verifyAndConsumeReauthToken(
      userId,
      reauthToken,
      'EXPORT_DATA',
      sessionId
    );

    const { record, created } = await exportRepository.createOrGetActive(userId);
    if (created) {
      setImmediate(() => {
        void processExportJob(record.id);
      });
    }

    return {
      exportId: record.id,
      status: record.status,
      expiresAt: record.expiresAt.toISOString(),
      createdAt: record.createdAt.toISOString(),
    };
  },

  async getExportStatus(userId: string, exportId: string) {
    const record = await exportRepository.findById(exportId);
    if (!record) {
      throw new NotFoundError('Export request not found', 'EXPORT_NOT_FOUND');
    }
    if (record.userId !== userId) {
      throw new ForbiddenError('Not authorized to access this export', 'FORBIDDEN');
    }
    if (record.expiresAt <= new Date() && record.status !== 'EXPIRED') {
      await exportRepository.updateById(record.id, { status: 'EXPIRED' });
      return {
        exportId: record.id,
        status: 'EXPIRED' as const,
        expiresAt: record.expiresAt.toISOString(),
        createdAt: record.createdAt.toISOString(),
      };
    }
    return {
      exportId: record.id,
      status: record.status,
      expiresAt: record.expiresAt.toISOString(),
      createdAt: record.createdAt.toISOString(),
      ...(record.errorMessage ? { errorMessage: record.errorMessage } : {}),
    };
  },

  async downloadExport(userId: string, exportId: string) {
    const record = await exportRepository.findById(exportId);
    if (!record) {
      throw new NotFoundError('Export request not found', 'EXPORT_NOT_FOUND');
    }
    if (record.userId !== userId) {
      throw new ForbiddenError('Not authorized to download this export', 'FORBIDDEN');
    }
    if (record.expiresAt <= new Date() || record.status === 'EXPIRED') {
      await exportRepository.updateById(record.id, { status: 'EXPIRED' });
      throw new GoneError('This export download link has expired', 'EXPORT_EXPIRED');
    }
    if (record.status !== 'READY' || !record.payloadJson) {
      throw new NotFoundError('Export is not ready yet', 'EXPORT_NOT_READY');
    }
    return {
      filename: `purpleflag-export-${record.id}.json`,
      payloadJson: record.payloadJson,
    };
  },
};
