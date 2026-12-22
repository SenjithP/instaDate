import { model, Schema } from 'mongoose';

export type ExportStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'READY'
  | 'FAILED'
  | 'EXPIRED';

export interface DataExportRequestDoc {
  userId: string;
  status: ExportStatus;
  downloadToken: string;
  payloadJson?: string;
  expiresAt: Date;
  attempts: number;
  processingLeaseExpiresAt?: Date;
  processingOwnerId?: string;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const dataExportSchema = new Schema<DataExportRequestDoc>(
  {
    userId: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'PROCESSING', 'READY', 'FAILED', 'EXPIRED'],
      default: 'PENDING',
    },
    downloadToken: { type: String, required: true, unique: true },
    payloadJson: { type: String },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    processingLeaseExpiresAt: { type: Date },
    processingOwnerId: { type: String },
    errorMessage: { type: String },
  },
  { timestamps: true }
);

dataExportSchema.index({ userId: 1, createdAt: -1 });
dataExportSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
dataExportSchema.index(
  { userId: 1 },
  {
    name: 'uniq_active_export_per_user',
    unique: true,
    partialFilterExpression: {
      status: { $in: ['PENDING', 'PROCESSING', 'READY'] },
    },
  }
);

export const DataExportRequestModel = model<DataExportRequestDoc>(
  'DataExportRequest',
  dataExportSchema
);
