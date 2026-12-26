import mongoose, { Schema } from 'mongoose';

const billingTransactionSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    transactionType: { type: String, required: true, enum: ['CREDIT', 'DEBIT', 'REFUND'] },
    amount: { type: Number, required: true },
    currency: { type: String, required: true, default: 'USD' },
    status: { type: String, required: true, enum: ['PENDING', 'COMPLETED', 'FAILED'], default: 'PENDING' },
    externalId: { type: String }, // Stripe/provider ID
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, versionKey: false }
);

billingTransactionSchema.index({ userId: 1, createdAt: -1 });

export const BillingTransactionModel = mongoose.model('BillingTransaction', billingTransactionSchema);
