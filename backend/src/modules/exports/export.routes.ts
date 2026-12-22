import { Router } from 'express';
import { z } from 'zod';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { exportService } from './export.service.js';

const requestExportSchema = z.object({
  reauthToken: z.string().trim().min(1, 'Fresh identity confirmation is required'),
});

export function createExportsRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.post(
    '/',
    validate({ body: requestExportSchema }),
    asyncHandler(async (req, res) => {
      const data = await exportService.requestExport(
        req.auth!.userId,
        req.body.reauthToken,
        req.auth?.sessionId
      );
      res.status(201).json({ success: true, data });
    })
  );

  router.get(
    '/:exportId',
    asyncHandler(async (req, res) => {
      const exportId = String(req.params.exportId ?? '');
      const data = await exportService.getExportStatus(req.auth!.userId, exportId);
      res.status(200).json({ success: true, data });
    })
  );

  router.get(
    '/:exportId/download',
    asyncHandler(async (req, res) => {
      const exportId = String(req.params.exportId ?? '');
      const file = await exportService.downloadExport(req.auth!.userId, exportId);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${file.filename}"`
      );
      res.status(200).json({
        success: true,
        data: JSON.parse(file.payloadJson) as Record<string, unknown>,
      });
    })
  );

  return router;
}
