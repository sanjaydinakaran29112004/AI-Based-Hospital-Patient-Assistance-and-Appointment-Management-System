import { Router } from 'express';
import { DoctorSchedule, ScheduleException, Appointment } from '../../database/models/clinical.models';
import { Doctor } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { generateTimeSlots } from '../../common/slotGenerator';
import { protect, authorizeRoles, AuthRequest } from '../../middleware/auth.middleware';

const router = Router();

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
  '/:doctorId/slots',
  asyncHandler(async (req, res, next) => {
    const { doctorId } = req.params;
    const date = String(req.query.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return next(new AppError('Valid date in YYYY-MM-DD format is required.', 400));
    }

    const todayStr = new Date().toISOString().slice(0, 10);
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
    const slots = allSlots.map((time) => ({ time, available: !bookedSet.has(time) }));

    res.status(200).json({ success: true, date, dayOfWeek, slots });
  })
);

router.put(
  '/:doctorId',
  protect,
  authorizeRoles('doctor', 'hospital_admin', 'super_admin'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { doctorId } = req.params;
    const { dayOfWeek, startTime, endTime, breakStart, breakEnd, slotDurationMinutes, isActive } = req.body;

    const doctor = await Doctor.findById(doctorId);
    if (!doctor) return next(new AppError('Doctor not found.', 404));

    if (req.user!.role === 'doctor' && doctor.user.toString() !== req.user!._id.toString()) {
      return next(new AppError('Doctors can only manage their own schedule.', 403));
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
        breakStart: breakStart || '13:00',
        breakEnd: breakEnd || '14:00',
        slotDurationMinutes: slotDurationMinutes || 30,
        isActive: isActive !== undefined ? isActive : true,
      },
      { upsert: true, new: true, runValidators: true }
    );

    res.status(200).json({ success: true, message: 'Schedule updated successfully', data: updated });
  })
);

// TODO: [INTERN TASK 05] Add recurring holiday/leave exception endpoints
export default router;
