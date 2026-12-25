import { Router } from 'express';
import { Doctor, Department, HospitalBranch } from '../../database/models/org.models';
import { User } from '../../database/models/auth.models';
import { DoctorSchedule } from '../../database/models/clinical.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, requirePermission, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { ROLE_PERMISSIONS } from '../../common/permissions';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search = '', department, branch, includeInactive = 'false' } = req.query;
    const filter: any = {};
    if (includeInactive !== 'true') filter.isActive = true;
    if (department) filter.department = department;
    if (branch) filter.branch = branch;

    let doctors = await Doctor.find(filter)
      .populate('user', 'name email phone isActive')
      .populate('department', 'name code')
      .populate('branch', 'name code city')
      .sort({ createdAt: -1 });

    if (typeof search === 'string' && search.trim()) {
      const term = search.trim().toLowerCase();
      doctors = doctors.filter(
        (d: any) =>
          d.user?.name?.toLowerCase().includes(term) ||
          d.specialization?.toLowerCase().includes(term) ||
          d.department?.name?.toLowerCase().includes(term)
      );
    }

    res.status(200).json({ success: true, count: doctors.length, data: doctors });
  })
);

router.get(
  '/me/profile',
  protect,
  authorizeRoles('doctor'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const doctor = await Doctor.findOne({ user: req.user!._id })
      .populate('user', 'name email phone')
      .populate('department', 'name code')
      .populate('branch', 'name code city');
    if (!doctor) return next(new AppError('Doctor profile not found.', 404));
    res.status(200).json({ success: true, data: doctor });
  })
);

router.put(
  '/me/profile',
  protect,
  authorizeRoles('doctor'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { name, phone, qualification, experienceYears, bio, roomNumber, isAvailable } = req.body;
    const doctor = await Doctor.findOne({ user: req.user!._id });
    if (!doctor) return next(new AppError('Doctor profile not found.', 404));

    if (name || phone !== undefined) {
      await User.findByIdAndUpdate(req.user!._id, { ...(name && { name }), ...(phone !== undefined && { phone }) });
    }
    if (qualification) doctor.qualification = qualification;
    if (experienceYears !== undefined) doctor.experienceYears = experienceYears;
    if (bio !== undefined) doctor.bio = bio;
    if (roomNumber) doctor.roomNumber = roomNumber;
    if (isAvailable !== undefined) doctor.isAvailable = isAvailable;
    await doctor.save();

    res.status(200).json({ success: true, message: 'Doctor profile updated', data: doctor });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res, next) => {
    const doctor = await Doctor.findById(req.params.id)
      .populate('user', 'name email phone isActive')
      .populate('department', 'name code description')
      .populate('branch', 'name code address city phone');
    if (!doctor) return next(new AppError('Doctor not found.', 404));

    const schedules = await DoctorSchedule.find({ doctor: doctor._id, isActive: true }).sort({ dayOfWeek: 1 });
    res.status(200).json({ success: true, data: { ...doctor.toObject(), schedules } });
  })
);

router.post(
  '/',
  protect,
  requirePermission('doctor:manage'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { name, email, password, phone, department, branch, specialization, qualification, experienceYears, consultationFee, roomNumber, bio } = req.body;
    const scopedBranch = getBranchScope(req.user, branch) || branch;

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return next(new AppError('A user with this email already exists.', 409));

    const [deptDoc, branchDoc] = await Promise.all([Department.findById(department), HospitalBranch.findById(scopedBranch)]);
    if (!deptDoc || !branchDoc) return next(new AppError('Valid department and branch are required.', 400));

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password: password || 'Doctor@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branchDoc._id,
      phone: phone || '',
    });

    const doctor = await Doctor.create({
      user: user._id,
      branch: branchDoc._id,
      department: deptDoc._id,
      specialization,
      qualification,
      experienceYears: experienceYears || 5,
      consultationFee: consultationFee || 90,
      roomNumber: roomNumber || 'Room 201',
      bio: bio || '',
    });

    const defaultDays = [1, 2, 3, 4, 5].map((dayOfWeek) => ({
      doctor: doctor._id,
      branch: branchDoc._id,
      dayOfWeek,
      startTime: '09:00',
      endTime: '17:00',
      breakStart: '13:00',
      breakEnd: '14:00',
      slotDurationMinutes: 30,
    }));
    await DoctorSchedule.insertMany(defaultDays);

    res.status(201).json({ success: true, message: 'Doctor created successfully', data: doctor });
  })
);

router.patch(
  '/:id/toggle-status',
  protect,
  requirePermission('doctor:manage'),
  asyncHandler(async (req, res, next) => {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) return next(new AppError('Doctor not found.', 404));
    doctor.isActive = !doctor.isActive;
    doctor.isAvailable = doctor.isActive;
    await doctor.save();
    await User.findByIdAndUpdate(doctor.user, { isActive: doctor.isActive });
    res.status(200).json({
      success: true,
      message: `Doctor ${doctor.isActive ? 'activated' : 'deactivated'}. Historical records preserved.`,
      data: doctor,
    });
  })
);

export default router;
