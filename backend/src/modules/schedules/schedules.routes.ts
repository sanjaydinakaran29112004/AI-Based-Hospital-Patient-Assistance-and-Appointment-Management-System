import { Router } from 'express';
import { z } from 'zod';
import { DoctorSchedule, ScheduleException, Appointment } from '../../database/models/clinical.models';
import { Doctor } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { generateTimeSlots } from '../../common/slotGenerator';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';

const router = Router();

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const updateScheduleSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(timeRegex, 'Start time must be HH:MM'),
  endTime: z.string().regex(timeRegex, 'End time must be HH:MM'),
  breakStart: z.string().regex(timeRegex, 'Break start must be HH:MM').optional().default('13:00'),
  breakEnd: z.string().regex(timeRegex, 'Break end must be HH:MM').optional().default('14:00'),
  slotDurationMinutes: z.coerce.number().int().refine((v) => [15, 20, 30, 45, 60].includes(v)).optional().default(30),
  maxAppointmentsPerSession: z.coerce.number().int().min(1).max(100).optional().default(20),
  isActive: z.boolean().optional().default(true),
});

const exceptionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  reason: z.string().trim().min(2).max(200).optional().default('Unavailable'),
  isFullDayOff: z.boolean().optional().default(true),
});

const getLocalTodayAndTime = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return { todayStr: `${y}-${m}-${d}`, nowTime: `${hh}:${mm}` };
};

router.get(
  '/:doctorId',
  asyncHandler(async (req, res, next) => {
    const doctor = await Doctor.findById(req.params.doctorId);
    if (!doctor) return next(new AppError('Doctor not found.', 404));
    const schedules = await DoctorSchedule.find({ doctor: doctor._id }).sort({ dayOfWeek: 1 });
    res.status(200).json({ success: true, data: schedules });
  })
);

router.get(
  '/:doctorId/exceptions',
  asyncHandler(async (req, res, next) => {
    const doctor = await Doctor.findById(req.params.doctorId);
    if (!doctor) return next(new AppError('Doctor not found.', 404));
    const exceptions = await ScheduleException.find({ doctor: doctor._id }).sort({ date: 1 });
    res.status(200).json({ success: true, data: exceptions });
  })
);

router.post(
  '/:doctorId/exceptions',
  protect,
  authorizeRoles('doctor', 'hospital_admin', 'super_admin'),
  validateBody(exceptionSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { doctorId } = req.params;
    const { date, reason, isFullDayOff } = req.body;

    const doctor = await Doctor.findById(doctorId);
    if (!doctor) return next(new AppError('Doctor not found.', 404));

    if (req.user!.role === 'doctor' && doctor.user.toString() !== req.user!._id.toString()) {
      return next(new AppError('Doctors can only manage their own unavailable dates.', 403));
    }
    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (doctor.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: doctor belongs to another branch.', 403));
      }
    }

    const exception = await ScheduleException.findOneAndUpdate(
      { doctor: doctor._id, date },
      { doctor: doctor._id, date, reason, isFullDayOff },
      { upsert: true, new: true, runValidators: true }
    );
    res.status(201).json({ success: true, message: 'Unavailable date saved', data: exception });
  })
);

router.delete(
  '/:doctorId/exceptions/:exceptionId',
  protect,
  authorizeRoles('doctor', 'hospital_admin', 'super_admin'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const doctor = await Doctor.findById(req.params.doctorId);
    if (!doctor) return next(new AppError('Doctor not found.', 404));

    if (req.user!.role === 'doctor' && doctor.user.toString() !== req.user!._id.toString()) {
      return next(new AppError('Doctors can only manage their own unavailable dates.', 403));
    }
    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (doctor.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: doctor belongs to another branch.', 403));
      }
    }

    const deleted = await ScheduleException.findOneAndDelete({
      _id: req.params.exceptionId,
      doctor: doctor._id,
    });
    if (!deleted) return next(new AppError('Schedule exception not found.', 404));
    res.status(200).json({ success: true, message: 'Unavailable date removed' });
  })
);

router.get(
  '/:doctorId/slots',
  asyncHandler(async (req, res, next) => {
    const { doctorId } = req.params;
    const date = String(req.query.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return next(new AppError('Valid date in YYYY-MM-DD format is required.', 400));
    }

    const { todayStr, nowTime } = getLocalTodayAndTime();
    if (date < todayStr) {
      return res.status(200).json({ success: true, date, slots: [], message: 'Past dates cannot be booked.' });
    }

    const doctor = await Doctor.findById(doctorId);
    if (!doctor || !doctor.isActive || !doctor.isAvailable) {
      return next(new AppError('Doctor is not available for booking.', 404));
    }

    const exception = await ScheduleException.findOne({ doctor: doctorId, date, isFullDayOff: true });
    if (exception) {
      return res.status(200).json({ success: true, date, slots: [], message: `Doctor unavailable: ${exception.reason}` });
    }

    const [y, m, d] = date.split('-').map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

    const schedule = await DoctorSchedule.findOne({ doctor: doctorId, dayOfWeek, isActive: true });
    if (!schedule) {
      return res.status(200).json({ success: true, date, slots: [], message: 'No clinic hours scheduled for this day.' });
    }

    const allSlots = generateTimeSlots(
      schedule.startTime,
      schedule.endTime,
      schedule.slotDurationMinutes,
      schedule.breakStart,
      schedule.breakEnd
    );

    const booked = await Appointment.find({
      doctor: doctorId,
      appointmentDate: date,
      status: { $in: ['Pending', 'Confirmed', 'Checked In', 'Waiting', 'In Progress', 'Completed'] },
    }).select('timeSlot');

    const bookedSet = new Set(booked.map((b) => b.timeSlot));
    const slots = allSlots.map((time) => ({
      time,
      available: !bookedSet.has(time) && (date > todayStr || time > nowTime),
    }));

    res.status(200).json({ success: true, date, dayOfWeek, slots });
  })
);

router.put(
  '/:doctorId',
  protect,
  authorizeRoles('doctor', 'hospital_admin', 'super_admin'),
  validateBody(updateScheduleSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { doctorId } = req.params;
    const { dayOfWeek, startTime, endTime, breakStart, breakEnd, slotDurationMinutes, maxAppointmentsPerSession, isActive } = req.body;

    const doctor = await Doctor.findById(doctorId);
    if (!doctor) return next(new AppError('Doctor not found.', 404));

    if (req.user!.role === 'doctor' && doctor.user.toString() !== req.user!._id.toString()) {
      return next(new AppError('Doctors can only manage their own schedule.', 403));
    }
    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (doctor.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: doctor belongs to another branch.', 403));
      }
    }

    if (startTime >= endTime) {
      return next(new AppError('Start time must be earlier than end time.', 400));
    }

    const updated = await DoctorSchedule.findOneAndUpdate(
      { doctor: doctorId, dayOfWeek },
      {
        doctor: doctorId,
        branch: doctor.branch,
        dayOfWeek,
        startTime,
        endTime,
        breakStart,
        breakEnd,
        slotDurationMinutes,
        maxAppointmentsPerSession,
        isActive,
      },
      { upsert: true, new: true, runValidators: true }
    );

    res.status(200).json({ success: true, message: 'Schedule updated successfully', data: updated });
  })
);

export default router;
