import mongoose, { Schema } from 'mongoose';

const invoiceSchema = new Schema(
  {
    invoiceNumber: { type: String, unique: true, trim: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', required: true },
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    consultationFee: { type: Number, required: true, min: 0 },
    serviceCharges: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['Draft', 'Issued', 'Paid', 'Cancelled', 'Refunded'], default: 'Issued' },
    paymentStatus: { type: String, enum: ['Pending', 'Paid', 'Failed', 'Refunded', 'Partially Refunded'], default: 'Pending' },
    isSimulated: { type: Boolean, default: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

invoiceSchema.pre('save', function (next) {
  if (!this.invoiceNumber) {
    this.invoiceNumber = `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
  }
  next();
});
invoiceSchema.index({ appointment: 1 }, { unique: true });
invoiceSchema.index({ patient: 1, createdAt: -1 });
invoiceSchema.index({ branch: 1, paymentStatus: 1 });
export const Invoice = mongoose.model('Invoice', invoiceSchema);

const paymentRecordSchema = new Schema(
  {
    invoice: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ['Cash', 'Card (Simulated)', 'UPI (Simulated)', 'Insurance'], default: 'Card (Simulated)' },
    transactionRef: { type: String, required: true },
    status: { type: String, enum: ['Pending', 'Paid', 'Failed', 'Refunded'], default: 'Paid' },
    isSimulated: { type: Boolean, default: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);
export const PaymentRecord = mongoose.model('PaymentRecord', paymentRecordSchema);
