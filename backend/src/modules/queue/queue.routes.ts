import { Router } from 'express';
import { QueueToken, Appointment } from '../../database/models/clinical.models';
import { Doctor, Patient } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { emitToBranch, emitToUser } from '../../sockets/socketServer';
import { createAndEmitNotification } from '../../services/notification.service';

const router = Router();

router.get(
  '/',
  protect,
  asyncHandler(async (req: AuthRequest, res) => {
    const queueDate = String(req.query.date || new Date().toISOString().slice(0, 10));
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
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { status } = req.body;
    if (!['Waiting', 'In Progress', 'Completed', 'Cancelled'].includes(status)) {
      return next(new AppError('Invalid queue token status.', 400));
    }

    const token: any = await QueueToken.findById(req.params.id).populate({
      path: 'patient',
      populate: { path: 'user', select: 'name' },
    });
    if (!token) return next(new AppError('Queue token not found.', 404));

    token.status = status;
    if (status === 'In Progress') token.calledAt = new Date();
    if (status === 'Completed') token.completedAt = new Date();
    await token.save();

    await Appointment.findByIdAndUpdate(token.appointment, {
      status: status === 'In Progress' ? 'In Progress' : status === 'Completed' ? 'Completed' : status === 'Cancelled' ? 'Cancelled' : 'Waiting',
    });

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
