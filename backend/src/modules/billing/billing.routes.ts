import { Router } from 'express';
import { z } from 'zod';
import { Invoice, PaymentRecord } from '../../database/models/billing.models';
import { Appointment } from '../../database/models/clinical.models';
import { Doctor, Patient } from '../../database/models/org.models';
import { AuditLog } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { createAndEmitNotification } from '../../services/notification.service';

const router = Router();

const createInvoiceSchema = z.object({
  appointmentId: z.string().min(1),
  serviceCharges: z.coerce.number().min(0).max(50000).optional().default(0),
});

const payInvoiceSchema = z.object({
  method: z.enum(['Cash', 'Card (Simulated)', 'UPI (Simulated)', 'Insurance']).optional().default('Card (Simulated)'),
});

router.get(
  '/invoices',
  protect,
  asyncHandler(async (req: AuthRequest, res) => {
    const filter: any = {};
    if (req.user!.role === 'patient') {
      const p = await Patient.findOne({ user: req.user!._id });
      filter.patient = p ? p._id : null;
    } else if (req.user!.role === 'doctor') {
      const doc = await Doctor.findOne({ user: req.user!._id });
      if (!doc) {
        return res.status(200).json({ success: true, count: 0, data: [] });
      }
      const aptIds = await Appointment.find({ doctor: doc._id, branch: doc.branch }).distinct('_id');
      filter.branch = doc.branch;
      filter.appointment = { $in: aptIds };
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

router.get(
  '/invoices/:id',
  protect,
  asyncHandler(async (req: AuthRequest, res, next) => {
    const invoice: any = await Invoice.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email' } })
      .populate('appointment', 'appointmentRefId appointmentDate timeSlot doctor')
      .populate('branch', 'name code');

    if (!invoice) return next(new AppError('Invoice not found.', 404));

    if (req.user!.role === 'patient') {
      if (invoice.patient?.user?._id?.toString() !== req.user!._id.toString()) {
        return next(new AppError('Forbidden: you can only view your own invoices.', 403));
      }
    } else if (req.user!.role === 'doctor') {
      const doc = await Doctor.findOne({ user: req.user!._id });
      if (
        !doc ||
        invoice.branch?._id?.toString() !== doc.branch.toString() ||
        invoice.appointment?.doctor?.toString() !== doc._id.toString()
      ) {
        return next(new AppError('Forbidden: you can only view invoices for your assigned branch appointments.', 403));
      }
    } else if (req.user!.role !== 'super_admin') {
      const branchScope = getBranchScope(req.user);
      if (invoice.branch?._id?.toString() !== branchScope) {
        return next(new AppError('Forbidden: invoice belongs to another branch.', 403));
      }
    }

    const payments = await PaymentRecord.find({ invoice: invoice._id }).sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: { ...invoice.toObject(), payments } });
  })
);

router.post(
  '/invoices/:id/pay',
  protect,
  authorizeRoles('receptionist', 'hospital_admin', 'super_admin'),
  validateBody(payInvoiceSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { method } = req.body;
    const existingInvoice: any = await Invoice.findById(req.params.id).populate('patient');
    if (!existingInvoice) return next(new AppError('Invoice not found.', 404));

    if (req.user!.role !== 'super_admin') {
      const branchScope = getBranchScope(req.user);
      if (existingInvoice.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: cannot process payment for another branch.', 403));
      }
    }

    const invoice: any = await Invoice.findOneAndUpdate(
      { _id: req.params.id, paymentStatus: { $ne: 'Paid' } },
      { status: 'Paid', paymentStatus: 'Paid' },
      { new: true }
    ).populate('patient');

    if (!invoice) {
      return next(new AppError('Invoice is already paid.', 400));
    }

    const payment = await PaymentRecord.create({
      invoice: invoice._id,
      amount: invoice.totalAmount,
      method,
      transactionRef: `SIM-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      status: 'Paid',
      isSimulated: true,
      recordedBy: req.user!._id,
    });

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'INVOICE_PAID',
      targetModel: 'Invoice',
      targetId: invoice._id.toString(),
      branch: invoice.branch,
      details: `Recorded ${method} payment for ${invoice.invoiceNumber} ($${invoice.totalAmount})`,
    });

    await createAndEmitNotification({
      userId: invoice.patient.user.toString(),
      title: 'Payment Recorded (Simulated)',
      message: `Invoice ${invoice.invoiceNumber} ($${invoice.totalAmount}) has been marked as Paid.`,
      type: 'billing',
      entityType: 'Invoice',
      entityId: invoice._id.toString(),
    });

    res.status(200).json({ success: true, message: 'Payment recorded successfully', data: { invoice, payment } });
  })
);

router.post(
  '/invoices',
  protect,
  authorizeRoles('receptionist', 'hospital_admin', 'super_admin'),
  validateBody(createInvoiceSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { appointmentId, serviceCharges } = req.body;
    const appointment: any = await Appointment.findById(appointmentId).populate('doctor', 'consultationFee');
    if (!appointment) return next(new AppError('Appointment not found.', 404));

    if (req.user!.role !== 'super_admin') {
      const branchScope = getBranchScope(req.user);
      if (appointment.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: appointment belongs to another branch.', 403));
      }
    }

    const existing = await Invoice.findOne({ appointment: appointment._id });
    if (existing) return next(new AppError('An invoice already exists for this appointment.', 409));

    const fee = appointment.doctor?.consultationFee || 80;
    const invoice = await Invoice.create({
      branch: appointment.branch,
      appointment: appointment._id,
      patient: appointment.patient,
      consultationFee: fee,
      serviceCharges,
      totalAmount: fee + serviceCharges,
      status: 'Issued',
      paymentStatus: 'Pending',
      isSimulated: true,
      issuedBy: req.user!._id,
    });

    res.status(201).json({ success: true, message: 'Invoice created', data: invoice });
  })
);

router.patch(
  '/invoices/:id/cancel',
  protect,
  authorizeRoles('receptionist', 'hospital_admin', 'super_admin'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return next(new AppError('Invoice not found.', 404));

    if (req.user!.role !== 'super_admin') {
      const branchScope = getBranchScope(req.user);
      if (invoice.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: invoice belongs to another branch.', 403));
      }
    }

    if (invoice.paymentStatus === 'Paid') {
      return next(new AppError('Cannot cancel a paid invoice.', 400));
    }

    invoice.status = 'Cancelled';
    await invoice.save();
    res.status(200).json({ success: true, message: 'Invoice cancelled', data: invoice });
  })
);

export default router;
