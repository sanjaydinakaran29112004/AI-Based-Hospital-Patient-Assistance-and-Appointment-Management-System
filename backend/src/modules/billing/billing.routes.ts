import { Router } from 'express';
import { Invoice, PaymentRecord } from '../../database/models/billing.models';
import { Patient } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { createAndEmitNotification } from '../../services/notification.service';

const router = Router();

router.get(
  '/invoices',
  protect,
  asyncHandler(async (req: AuthRequest, res) => {
    const filter: any = {};
    if (req.user!.role === 'patient') {
      const p = await Patient.findOne({ user: req.user!._id });
      filter.patient = p ? p._id : null;
    } else {
      const branch = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
      if (branch) filter.branch = branch;
    }

    const invoices = await Invoice.find(filter)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email' } })
      .populate('appointment', 'appointmentRefId appointmentDate timeSlot')
      .populate('branch', 'name code')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: invoices.length, data: invoices });
  })
);

router.post(
  '/invoices/:id/pay',
  protect,
  authorizeRoles('receptionist', 'hospital_admin', 'super_admin', 'patient'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { method = 'Card (Simulated)' } = req.body;
    const invoice: any = await Invoice.findById(req.params.id).populate('patient');
    if (!invoice) return next(new AppError('Invoice not found.', 404));

    if (invoice.paymentStatus === 'Paid') {
      return next(new AppError('Invoice is already paid.', 400));
    }

    const payment = await PaymentRecord.create({
      invoice: invoice._id,
      amount: invoice.totalAmount,
      method,
      transactionRef: `SIM-${Date.now()}`,
      status: 'Paid',
      isSimulated: true,
      recordedBy: req.user!._id,
    });

    invoice.status = 'Paid';
    invoice.paymentStatus = 'Paid';
    await invoice.save();

    await createAndEmitNotification({
      userId: invoice.patient.user.toString(),
      title: 'Payment Recorded (Simulated)',
      message: `Invoice ${invoice.invoiceNumber} ($${invoice.totalAmount}) has been marked as Paid.`,
      type: 'billing',
      entityType: 'Invoice',
      entityId: invoice._id.toString(),
    });

    res.status(200).json({ success: true, message: 'Simulated payment recorded', data: { invoice, payment } });
  })
);

export default router;
