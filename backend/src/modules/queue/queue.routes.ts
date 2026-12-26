import { Router } from 'express';
import { z } from 'zod';
import { QueueToken, Appointment, AppointmentStatusHistory } from '../../database/models/clinical.models';
import { Doctor, Patient } from '../../database/models/org.models';
import { Invoice } from '../../database/models/billing.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { emitToBranch, emitToUser } from '../../sockets/socketServer';
import { createAndEmitNotification } from '../../services/notification.service';

const router = Router();

const QUEUE_TRANSITIONS: Record<string, string[]> = {
  Waiting: ['In Progress', 'Cancelled'],
  'In Progress': ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

const updateQueueStatusSchema = z.object({
  status: z.enum(['Waiting', 'In Progress', 'Completed', 'Cancelled']),
});

const getLocalDateStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

router.get(
  '/',
  protect,
  asyncHandler(async (req: AuthRequest, res) => {
    const queueDate = String(req.query.date || getLocalDateStr());
    const filter: any = { queueDate };

    if (req.user!.role === 'doctor') {
      const doc = await Doctor.findOne({ user: req.user!._id });
      filter.doctor = doc ? doc._id : null;
    } else if (req.user!.role === 'patient') {
      const pat = await Patient.findOne({ user: req.user!._id });
      filter.patient = pat ? pat._id : null;
    } else {
      const branch = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
      if (branch) filter.branch = branch;
      if (req.query.doctor) filter.doctor = req.query.doctor;
    }

    if (req.query.status && req.query.status !== 'All') {
      filter.status = req.query.status;
    }

    const tokens = await QueueToken.find(filter)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate('branch', 'name code')
      .populate('appointment', 'appointmentRefId timeSlot status')
      .sort({ createdAt: 1 });

    res.status(200).json({ success: true, queueDate, count: tokens.length, data: tokens });
  })
);

router.patch(
  '/:id/status',
  protect,
  authorizeRoles('doctor', 'receptionist', 'hospital_admin', 'super_admin'),
  validateBody(updateQueueStatusSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { status } = req.body;

    const token: any = await QueueToken.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name' } })
      .populate('doctor', 'consultationFee');
    if (!token) return next(new AppError('Queue token not found.', 404));

    if (req.user!.role === 'doctor') {
      const doc = await Doctor.findOne({ user: req.user!._id });
      if (!doc || token.doctor._id.toString() !== doc._id.toString()) {
        return next(new AppError('Forbidden: doctors can only manage their own queue tokens.', 403));
      }
    } else if (req.user!.role !== 'super_admin') {
      const branchScope = getBranchScope(req.user);
      if (token.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: queue token belongs to another branch.', 403));
      }
    }

    const allowed = QUEUE_TRANSITIONS[token.status] || [];
    if (!allowed.includes(status)) {
      return next(new AppError(`Invalid queue transition from '${token.status}' to '${status}'.`, 400));
    }

    token.status = status;
    if (status === 'In Progress') token.calledAt = new Date();
    if (status === 'Completed') token.completedAt = new Date();
    await token.save();

    const apt = await Appointment.findById(token.appointment);
    if (apt) {
      const prevAptStatus = apt.status;
      apt.status = status === 'In Progress' ? 'In Progress' : status === 'Completed' ? 'Completed' : 'Cancelled';
      if (status === 'Completed') apt.completedAt = new Date();
      await apt.save();

      await AppointmentStatusHistory.create({
        appointment: apt._id,
        fromStatus: prevAptStatus,
        toStatus: apt.status,
        changedBy: req.user!._id,
        note: `Updated via queue token ${token.tokenNumber} (${status})`,
      });

      if (status === 'Completed') {
        const existingInv = await Invoice.findOne({ appointment: apt._id });
        if (!existingInv) {
          const fee = token.doctor?.consultationFee || 80;
          await Invoice.create({
            branch: apt.branch,
            appointment: apt._id,
            patient: apt.patient,
            consultationFee: fee,
            serviceCharges: 0,
            totalAmount: fee,
            status: 'Issued',
            paymentStatus: 'Pending',
            isSimulated: true,
            issuedBy: req.user!._id,
          });
        }
      }
    }

    await createAndEmitNotification({
      userId: token.patient.user._id.toString(),
      title: `Queue Token ${token.tokenNumber}`,
      message: `Your queue token ${token.tokenNumber} status is now: ${status}.`,
      type: 'queue',
      entityType: 'QueueToken',
      entityId: token._id.toString(),
    });

    emitToBranch(token.branch.toString(), 'queue:updated', {
      tokenId: token._id,
      tokenNumber: token.tokenNumber,
      status,
    });
    emitToUser(token.patient.user._id.toString(), 'queue:updated', {
      tokenNumber: token.tokenNumber,
      status,
    });

    res.status(200).json({ success: true, message: `Token ${token.tokenNumber} updated to ${status}`, data: token });
  })
);

export default router;
