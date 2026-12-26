import { Router } from 'express';
import { z } from 'zod';
import {
  Appointment,
  AppointmentStatusHistory,
  CheckIn,
  Counter,
  DoctorSchedule,
  ScheduleException,
  QueueToken,
} from '../../database/models/clinical.models';
import { Doctor, Patient } from '../../database/models/org.models';
import { Invoice } from '../../database/models/billing.models';
import { AuditLog, HospitalSettings } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { generateTimeSlots } from '../../common/slotGenerator';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { createAndEmitNotification } from '../../services/notification.service';
import { emitToBranch } from '../../sockets/socketServer';

const router = Router();

const VALID_TRANSITIONS: Record<string, string[]> = {
  Pending: ['Confirmed', 'Checked In', 'Cancelled'],
  Confirmed: ['Checked In', 'In Progress', 'Cancelled', 'No Show'],
  'Checked In': ['Waiting', 'In Progress', 'Cancelled'],
  Waiting: ['In Progress', 'Cancelled', 'No Show'],
  'In Progress': ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
  'No Show': [],
};

const bookSchema = z.object({
  doctorId: z.string().min(1),
  patientId: z.string().optional(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  reasonForVisit: z.string().trim().min(3).max(500),
  bookingType: z.enum(['Online', 'Walk-In']).optional(),
});

router.post(
  '/',
  protect,
  validateBody(bookSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { doctorId, patientId, appointmentDate, timeSlot, reasonForVisit, bookingType } = req.body;

    let targetPatient: any = null;
    if (req.user!.role === 'patient') {
      targetPatient = await Patient.findOne({ user: req.user!._id }).populate('user', 'name');
    } else if (['receptionist', 'hospital_admin', 'super_admin'].includes(req.user!.role) && patientId) {
      targetPatient = await Patient.findById(patientId).populate('user', 'name');
    } else {
      return next(new AppError('Valid patient context is required.', 400));
    }

    if (!targetPatient) return next(new AppError('Patient profile not found.', 404));

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (appointmentDate < todayStr || (appointmentDate === todayStr && timeSlot <= nowTime)) {
      return next(new AppError('Past-date or past-time appointments are not allowed.', 400));
    }

    const settings = await HospitalSettings.findOne();
    const maxDaily = settings?.maxDailyBookingsPerPatient || 3;
    const activeTodayCount = await Appointment.countDocuments({
      patient: targetPatient._id,
      appointmentDate,
      status: { $in: ['Pending', 'Confirmed', 'Checked In', 'Waiting', 'In Progress'] },
    });
    if (activeTodayCount >= maxDaily) {
      return next(new AppError(`Maximum of ${maxDaily} active bookings per day exceeded for this patient.`, 400));
    }

    const doctor = await Doctor.findById(doctorId).populate('user', 'name');
    if (!doctor || !doctor.isActive || !doctor.isAvailable) {
      return next(new AppError('Selected doctor is not available.', 400));
    }

    const exception = await ScheduleException.findOne({ doctor: doctor._id, date: appointmentDate, isFullDayOff: true });
    if (exception) {
      return next(new AppError(`Doctor is unavailable on ${appointmentDate}: ${exception.reason}`, 400));
    }

    if (req.user!.role === 'receptionist' || req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (doctor.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: cannot book appointments for doctors in another branch.', 403));
      }
    }

    const effectiveBookingType = req.user!.role === 'patient' ? 'Online' : (bookingType || 'Online');

    const [y, m, d] = appointmentDate.split('-').map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const schedule = await DoctorSchedule.findOne({ doctor: doctor._id, dayOfWeek, isActive: true });
    if (!schedule) {
      return next(new AppError('Doctor is not scheduled to work on the selected date.', 400));
    }

    const validSlots = generateTimeSlots(
      schedule.startTime,
      schedule.endTime,
      schedule.slotDurationMinutes,
      schedule.breakStart,
      schedule.breakEnd
    );
    if (!validSlots.includes(timeSlot)) {
      return next(new AppError('Selected time slot is outside doctor schedule or during break.', 400));
    }

    const existing = await Appointment.findOne({
      doctor: doctor._id,
      appointmentDate,
      timeSlot,
      status: { $in: ['Pending', 'Confirmed', 'Checked In', 'Waiting', 'In Progress', 'Completed'] },
    });
    if (existing) {
      return next(new AppError('This time slot is already booked. Please pick another slot.', 409));
    }

    const appointment = await Appointment.create({
      branch: doctor.branch,
      patient: targetPatient._id,
      doctor: doctor._id,
      department: doctor.department,
      appointmentDate,
      timeSlot,
      status: effectiveBookingType === 'Walk-In' ? 'Confirmed' : 'Pending',
      bookingType: effectiveBookingType,
      reasonForVisit,
    });

    await AppointmentStatusHistory.create({
      appointment: appointment._id,
      fromStatus: '',
      toStatus: appointment.status,
      changedBy: req.user!._id,
      note: `Booked (${appointment.bookingType})`,
    });

    await Promise.all([
      createAndEmitNotification({
        userId: targetPatient.user._id.toString(),
        title: 'Appointment Booked',
        message: `Appointment ${appointment.appointmentRefId} with Dr. ${(doctor.user as any).name} on ${appointmentDate} at ${timeSlot} is ${appointment.status}.`,
        type: 'appointment',
        entityType: 'Appointment',
        entityId: appointment._id.toString(),
      }),
      createAndEmitNotification({
        userId: (doctor.user as any)._id.toString(),
        title: 'New Appointment',
        message: `New appointment ${appointment.appointmentRefId} scheduled for ${appointmentDate} at ${timeSlot}.`,
        type: 'appointment',
        entityType: 'Appointment',
        entityId: appointment._id.toString(),
      }),
    ]);

    emitToBranch(doctor.branch.toString(), 'appointment:created', {
      appointmentRefId: appointment.appointmentRefId,
      appointmentDate,
      timeSlot,
    });

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'APPOINTMENT_CREATED',
      targetModel: 'Appointment',
      targetId: appointment._id.toString(),
      branch: doctor.branch,
      details: `Ref ${appointment.appointmentRefId}`,
    });

    res.status(201).json({ success: true, message: 'Appointment booked successfully', data: appointment });
  })
);

router.get(
  '/',
  protect,
  asyncHandler(async (req: AuthRequest, res) => {
    const { status, date, branch, page = '1', limit = '25' } = req.query;
    const filter: any = {};

    if (req.user!.role === 'patient') {
      const p = await Patient.findOne({ user: req.user!._id });
      filter.patient = p ? p._id : null;
      filter.hiddenFromPatient = { $ne: true };
    } else if (req.user!.role === 'doctor') {
      const d = await Doctor.findOne({ user: req.user!._id });
      filter.doctor = d ? d._id : null;
    } else {
      const scopedBranch = getBranchScope(req.user, branch ? String(branch) : undefined);
      if (scopedBranch) filter.branch = scopedBranch;
    }

    if (status && status !== 'All') filter.status = status;
    if (date) filter.appointmentDate = date;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Math.min(100, Number(limit) || 25));

    const [total, appointments] = await Promise.all([
      Appointment.countDocuments(filter),
      Appointment.find(filter)
        .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone' } })
        .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
        .populate('department', 'name code')
        .populate('branch', 'name code')
        .sort({ appointmentDate: -1, timeSlot: 1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
    ]);

    res.status(200).json({
      success: true,
      count: appointments.length,
      pagination: { total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) },
      data: appointments,
    });
  })
);

router.delete(
  '/my-history',
  protect,
  authorizeRoles('patient'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const patient = await Patient.findOne({ user: req.user!._id });
    if (!patient) return next(new AppError('Patient profile not found.', 404));

    const result = await Appointment.updateMany(
      { patient: patient._id, hiddenFromPatient: { $ne: true } },
      { $set: { hiddenFromPatient: true, hiddenFromPatientAt: new Date() } }
    );

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'PATIENT_CLEARED_APPOINTMENT_HISTORY',
      targetModel: 'Patient',
      targetId: patient._id.toString(),
      branch: patient.primaryBranch || null,
      details: `Hidden ${result.modifiedCount} appointment(s) from patient portal`,
    });

    res.status(200).json({
      success: true,
      message:
        result.modifiedCount > 0
          ? `Removed ${result.modifiedCount} appointment(s) from your appointment history.`
          : 'Your appointment history is already empty.',
      deletedCount: result.modifiedCount,
    });
  })
);

router.get(
  '/:id',
  protect,
  asyncHandler(async (req: AuthRequest, res, next) => {
    const appointment: any = await Appointment.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email phone' } })
      .populate('department', 'name code')
      .populate('branch', 'name code address');

    if (!appointment) return next(new AppError('Appointment not found.', 404));

    if (req.user!.role === 'patient' && appointment.patient.user._id.toString() !== req.user!._id.toString()) {
      return next(new AppError('Not authorized to view this appointment.', 403));
    }
    if (req.user!.role === 'doctor' && appointment.doctor.user._id.toString() !== req.user!._id.toString()) {
      return next(new AppError('Not authorized to view this appointment.', 403));
    }
    if (req.user!.role === 'receptionist' || req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (appointment.branch?._id?.toString() !== branchScope) {
        return next(new AppError('Forbidden: appointment belongs to another branch.', 403));
      }
    }

    const [history, queueToken, invoice] = await Promise.all([
      AppointmentStatusHistory.find({ appointment: appointment._id }).sort({ createdAt: 1 }),
      QueueToken.findOne({ appointment: appointment._id }),
      Invoice.findOne({ appointment: appointment._id }),
    ]);

    res.status(200).json({
      success: true,
      data: { ...appointment.toObject(), statusHistory: history, queueToken, invoice },
    });
  })
);

router.patch(
  '/:id/status',
  protect,
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { status, cancellationReason, adminNotes } = req.body;
    const appointment: any = await Appointment.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } });

    if (!appointment) return next(new AppError('Appointment not found.', 404));

    if (req.user!.role === 'patient') {
      if (appointment.patient.user._id.toString() !== req.user!._id.toString()) {
        return next(new AppError('Forbidden.', 403));
      }
      if (status !== 'Cancelled') {
        return next(new AppError('Patients can only cancel their appointments.', 403));
      }
    }

    if (req.user!.role === 'doctor' && appointment.doctor.user._id.toString() !== req.user!._id.toString()) {
      return next(new AppError('Doctors can only manage assigned appointments.', 403));
    }
    if (req.user!.role === 'receptionist' || req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (appointment.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: cannot modify appointments from another branch.', 403));
      }
    }

    const allowedNext = VALID_TRANSITIONS[appointment.status] || [];
    if (!allowedNext.includes(status)) {
      return next(new AppError(`Invalid state transition from '${appointment.status}' to '${status}'.`, 400));
    }

    if (status === 'Cancelled' && !cancellationReason?.trim()) {
      return next(new AppError('Cancellation reason is required.', 400));
    }

    const prevStatus = appointment.status;
    appointment.status = status;
    if (cancellationReason) appointment.cancellationReason = cancellationReason;
    if (adminNotes) appointment.adminNotes = adminNotes;
    if (status === 'Checked In') appointment.checkedInAt = new Date();
    if (status === 'Completed') appointment.completedAt = new Date();
    await appointment.save();

    await AppointmentStatusHistory.create({
      appointment: appointment._id,
      fromStatus: prevStatus,
      toStatus: status,
      changedBy: req.user!._id,
      note: cancellationReason || adminNotes || `Transitioned to ${status}`,
    });

    // Check-in creates CheckIn record & QueueToken atomically
    if (status === 'Checked In') {
      await CheckIn.findOneAndUpdate(
        { appointment: appointment._id },
        { appointment: appointment._id, branch: appointment.branch, checkedInBy: req.user!._id },
        { upsert: true }
      );
      let existingToken = await QueueToken.findOne({ appointment: appointment._id });
      if (!existingToken) {
        const counter = await Counter.findByIdAndUpdate(
          `queue:${appointment.branch.toString()}:${appointment.appointmentDate}`,
          { $inc: { seq: 1 } },
          { upsert: true, new: true }
        );
        const seqNum = counter?.seq || 1;
        const tokenNumber = `T-${String(seqNum).padStart(3, '0')}`;
        const waitingCount = await QueueToken.countDocuments({
          branch: appointment.branch,
          queueDate: appointment.appointmentDate,
          status: 'Waiting',
        });
        existingToken = await QueueToken.create({
          tokenNumber,
          queueDate: appointment.appointmentDate,
          branch: appointment.branch,
          doctor: appointment.doctor._id,
          appointment: appointment._id,
          patient: appointment.patient._id,
          status: 'Waiting',
          estimatedWaitMinutes: (waitingCount + 1) * 10,
        });
      }
      appointment.status = 'Waiting';
      await appointment.save();
      await AppointmentStatusHistory.create({
        appointment: appointment._id,
        fromStatus: 'Checked In',
        toStatus: 'Waiting',
        changedBy: req.user!._id,
        note: `Issued queue token ${existingToken.tokenNumber}`,
      });
    }

    if (status === 'In Progress') {
      let token = await QueueToken.findOne({ appointment: appointment._id });
      if (!token) {
        const counter = await Counter.findByIdAndUpdate(
          `queue:${appointment.branch.toString()}:${appointment.appointmentDate}`,
          { $inc: { seq: 1 } },
          { upsert: true, new: true }
        );
        const tokenNumber = `T-${String(counter?.seq || 1).padStart(3, '0')}`;
        token = await QueueToken.create({
          tokenNumber,
          queueDate: appointment.appointmentDate,
          branch: appointment.branch,
          doctor: appointment.doctor._id,
          appointment: appointment._id,
          patient: appointment.patient._id,
          status: 'In Progress',
          estimatedWaitMinutes: 0,
          calledAt: new Date(),
        });
      } else {
        token.status = 'In Progress';
        token.calledAt = token.calledAt || new Date();
        await token.save();
      }
      emitToBranch(appointment.branch.toString(), 'queue:updated', {
        tokenId: token._id,
        tokenNumber: token.tokenNumber,
        status: 'In Progress',
      });
    }

    if (status === 'Cancelled') {
      await QueueToken.findOneAndUpdate(
        { appointment: appointment._id, status: { $in: ['Waiting', 'In Progress'] } },
        { status: 'Cancelled' }
      );
    }

    // Completion auto-generates Invoice if not already issued
    if (status === 'Completed') {
      await QueueToken.findOneAndUpdate(
        { appointment: appointment._id },
        { status: 'Completed', completedAt: new Date() }
      );
      const existingInv = await Invoice.findOne({ appointment: appointment._id });
      if (!existingInv) {
        const fee = appointment.doctor.consultationFee || 80;
        await Invoice.create({
          branch: appointment.branch,
          appointment: appointment._id,
          patient: appointment.patient._id,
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

    await createAndEmitNotification({
      userId: appointment.patient.user._id.toString(),
      title: `Appointment ${appointment.status}`,
      message: `Your appointment (${appointment.appointmentRefId}) is now ${appointment.status}.`,
      type: 'appointment',
      entityType: 'Appointment',
      entityId: appointment._id.toString(),
    });

    emitToBranch(appointment.branch.toString(), 'appointment:updated', {
      id: appointment._id,
      status: appointment.status,
    });

    res.status(200).json({ success: true, message: `Appointment updated to ${appointment.status}`, data: appointment });
  })
);

const rescheduleSchema = z.object({
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  reason: z.string().trim().max(300).optional(),
});

router.patch(
  '/:id/reschedule',
  protect,
  validateBody(rescheduleSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { appointmentDate, timeSlot, reason } = req.body;
    const appointment: any = await Appointment.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } });

    if (!appointment) return next(new AppError('Appointment not found.', 404));

    if (req.user!.role === 'patient' && appointment.patient.user._id.toString() !== req.user!._id.toString()) {
      return next(new AppError('Forbidden.', 403));
    }
    if (req.user!.role === 'doctor' && appointment.doctor.user._id.toString() !== req.user!._id.toString()) {
      return next(new AppError('Doctors can only reschedule assigned appointments.', 403));
    }
    if (req.user!.role === 'receptionist' || req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (appointment.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: appointment belongs to another branch.', 403));
      }
    }

    if (!['Pending', 'Confirmed'].includes(appointment.status)) {
      return next(new AppError(`Cannot reschedule appointment in '${appointment.status}' status.`, 400));
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (appointmentDate < todayStr || (appointmentDate === todayStr && timeSlot <= nowTime)) {
      return next(new AppError('Cannot reschedule to a past date or time.', 400));
    }

    const doctor = await Doctor.findById(appointment.doctor._id);
    if (!doctor || !doctor.isActive || !doctor.isAvailable) {
      return next(new AppError('Doctor is not available for rescheduling.', 400));
    }

    const exception = await ScheduleException.findOne({ doctor: doctor._id, date: appointmentDate, isFullDayOff: true });
    if (exception) {
      return next(new AppError(`Doctor is unavailable on ${appointmentDate}: ${exception.reason}`, 400));
    }

    const [y, m, d] = appointmentDate.split('-').map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const schedule = await DoctorSchedule.findOne({ doctor: doctor._id, dayOfWeek, isActive: true });
    if (!schedule) {
      return next(new AppError('Doctor is not scheduled to work on the selected date.', 400));
    }

    const validSlots = generateTimeSlots(
      schedule.startTime,
      schedule.endTime,
      schedule.slotDurationMinutes,
      schedule.breakStart,
      schedule.breakEnd
    );
    if (!validSlots.includes(timeSlot)) {
      return next(new AppError('Selected time slot is outside doctor schedule or during break.', 400));
    }

    const conflict = await Appointment.findOne({
      _id: { $ne: appointment._id },
      doctor: doctor._id,
      appointmentDate,
      timeSlot,
      status: { $in: ['Pending', 'Confirmed', 'Checked In', 'Waiting', 'In Progress', 'Completed'] },
    });
    if (conflict) {
      return next(new AppError('Selected time slot is already booked.', 409));
    }

    const prevSchedule = `${appointment.appointmentDate} ${appointment.timeSlot}`;
    appointment.appointmentDate = appointmentDate;
    appointment.timeSlot = timeSlot;
    await appointment.save();

    await AppointmentStatusHistory.create({
      appointment: appointment._id,
      fromStatus: appointment.status,
      toStatus: appointment.status,
      changedBy: req.user!._id,
      note: `Rescheduled from ${prevSchedule} to ${appointmentDate} ${timeSlot}${reason ? ` (${reason})` : ''}`,
    });

    await Promise.all([
      createAndEmitNotification({
        userId: appointment.patient.user._id.toString(),
        title: 'Appointment Rescheduled',
        message: `Appointment ${appointment.appointmentRefId} moved to ${appointmentDate} at ${timeSlot}.`,
        type: 'appointment',
        entityType: 'Appointment',
        entityId: appointment._id.toString(),
      }),
      createAndEmitNotification({
        userId: appointment.doctor.user._id.toString(),
        title: 'Appointment Rescheduled',
        message: `Appointment ${appointment.appointmentRefId} moved to ${appointmentDate} at ${timeSlot}.`,
        type: 'appointment',
        entityType: 'Appointment',
        entityId: appointment._id.toString(),
      }),
    ]);

    emitToBranch(appointment.branch.toString(), 'appointment:updated', {
      id: appointment._id,
      status: appointment.status,
      appointmentDate,
      timeSlot,
    });

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'APPOINTMENT_RESCHEDULED',
      targetModel: 'Appointment',
      targetId: appointment._id.toString(),
      branch: appointment.branch,
      details: `${prevSchedule} -> ${appointmentDate} ${timeSlot}`,
    });

    res.status(200).json({ success: true, message: 'Appointment rescheduled successfully', data: appointment });
  })
);

export default router;
