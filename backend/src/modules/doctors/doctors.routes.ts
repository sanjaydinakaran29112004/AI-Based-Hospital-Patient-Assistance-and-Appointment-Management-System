import { Router } from 'express';
import { z } from 'zod';
import { Doctor, Department, HospitalBranch } from '../../database/models/org.models';
import { User, RefreshToken } from '../../database/models/auth.models';
import { DoctorSchedule } from '../../database/models/clinical.models';
import { AuditLog } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, requirePermission, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { ROLE_PERMISSIONS } from '../../common/permissions';

const router = Router();

const createDoctorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6).optional(),
  phone: z.string().trim().max(30).optional().default(''),
  department: z.string().min(1),
  branch: z.string().optional(),
  specialization: z.string().trim().min(2).max(120),
  qualification: z.string().trim().min(2).max(120),
  experienceYears: z.coerce.number().int().min(0).max(70).optional().default(5),
  consultationFee: z.coerce.number().min(0).max(10000).optional().default(90),
  roomNumber: z.string().trim().max(40).optional().default('Room 201'),
  bio: z.string().trim().max(1000).optional().default(''),
});

const updateDoctorSelfSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  qualification: z.string().trim().min(2).max(120).optional(),
  experienceYears: z.coerce.number().int().min(0).max(70).optional(),
  bio: z.string().trim().max(1000).optional(),
  roomNumber: z.string().trim().max(40).optional(),
  isAvailable: z.boolean().optional(),
});

const updateDoctorAdminSchema = updateDoctorSelfSchema.extend({
  specialization: z.string().trim().min(2).max(120).optional(),
  consultationFee: z.coerce.number().min(0).max(10000).optional(),
  department: z.string().optional(),
  branch: z.string().optional(),
});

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
  validateBody(updateDoctorSelfSchema),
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

const completeDoctorSelfSchema = z.object({
  branch: z.string().min(1),
  department: z.string().min(1),
  specialization: z.string().trim().min(2).max(120),
  qualification: z.string().trim().min(2).max(120),
  experienceYears: z.coerce.number().int().min(0).max(70).optional().default(5),
  consultationFee: z.coerce.number().min(0).max(10000).optional().default(90),
  roomNumber: z.string().trim().max(40).optional().default('Room 201'),
  bio: z.string().trim().max(1000).optional().default(''),
});

router.post(
  '/me/complete-profile',
  protect,
  authorizeRoles('doctor'),
  validateBody(completeDoctorSelfSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const existingDoc = await Doctor.findOne({ user: req.user!._id });
    if (existingDoc) return next(new AppError('Doctor profile already exists.', 409));

    const { branch, department, specialization, qualification, experienceYears, consultationFee, roomNumber, bio } = req.body;
    const [branchDoc, deptDoc] = await Promise.all([HospitalBranch.findById(branch), Department.findById(department)]);
    if (!branchDoc || !deptDoc) return next(new AppError('Valid branch and department are required.', 400));

    await User.findByIdAndUpdate(req.user!._id, { assignedBranch: branchDoc._id });

    const doctor = await Doctor.create({
      user: req.user!._id,
      branch: branchDoc._id,
      department: deptDoc._id,
      specialization,
      qualification,
      experienceYears,
      consultationFee,
      roomNumber,
      bio,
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

    const populated = await Doctor.findById(doctor._id)
      .populate('user', 'name email phone')
      .populate('department', 'name code')
      .populate('branch', 'name code city');

    res.status(201).json({ success: true, message: 'Doctor profile completed', data: populated });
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
  validateBody(createDoctorSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { name, email, password, phone, department, branch, specialization, qualification, experienceYears, consultationFee, roomNumber, bio } = req.body;
    const scopedBranch = req.user!.role === 'super_admin' ? branch : getBranchScope(req.user, branch);
    if (!scopedBranch) return next(new AppError('Valid branch is required.', 400));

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
      phone,
    });

    const doctor = await Doctor.create({
      user: user._id,
      branch: branchDoc._id,
      department: deptDoc._id,
      specialization,
      qualification,
      experienceYears,
      consultationFee,
      roomNumber,
      bio,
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

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'DOCTOR_CREATED',
      targetModel: 'Doctor',
      targetId: doctor._id.toString(),
      branch: branchDoc._id,
      details: `Created Dr. ${name} (${doctor.doctorCode})`,
    });

    const populated = await Doctor.findById(doctor._id)
      .populate('user', 'name email phone isActive')
      .populate('department', 'name code')
      .populate('branch', 'name code');

    res.status(201).json({ success: true, message: 'Doctor created successfully', data: populated });
  })
);

router.put(
  '/:id',
  protect,
  requirePermission('doctor:manage'),
  validateBody(updateDoctorAdminSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) return next(new AppError('Doctor not found.', 404));

    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (doctor.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: doctor belongs to another branch.', 403));
      }
    }

    const { name, phone, specialization, qualification, experienceYears, consultationFee, roomNumber, bio, isAvailable, department, branch } = req.body;
    if (name || phone !== undefined) {
      await User.findByIdAndUpdate(doctor.user, { ...(name && { name }), ...(phone !== undefined && { phone }) });
    }
    if (department) doctor.department = department;
    if (branch && req.user!.role === 'super_admin') {
      doctor.branch = branch;
      await User.findByIdAndUpdate(doctor.user, { assignedBranch: branch });
    }
    if (specialization) doctor.specialization = specialization;
    if (qualification) doctor.qualification = qualification;
    if (experienceYears !== undefined) doctor.experienceYears = experienceYears;
    if (consultationFee !== undefined) doctor.consultationFee = consultationFee;
    if (roomNumber) doctor.roomNumber = roomNumber;
    if (bio !== undefined) doctor.bio = bio;
    if (isAvailable !== undefined) doctor.isAvailable = isAvailable;
    await doctor.save();

    const updated = await Doctor.findById(doctor._id)
      .populate('user', 'name email phone isActive')
      .populate('department', 'name code')
      .populate('branch', 'name code');
    res.status(200).json({ success: true, message: 'Doctor updated successfully', data: updated });
  })
);

router.patch(
  '/:id/toggle-status',
  protect,
  requirePermission('doctor:manage'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) return next(new AppError('Doctor not found.', 404));

    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (doctor.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: doctor belongs to another branch.', 403));
      }
    }

    doctor.isActive = !doctor.isActive;
    doctor.isAvailable = doctor.isActive;
    await doctor.save();
    await User.findByIdAndUpdate(doctor.user, { isActive: doctor.isActive });
    if (!doctor.isActive) {
      await RefreshToken.updateMany({ user: doctor.user, revokedAt: null }, { revokedAt: new Date() });
    }
    res.status(200).json({
      success: true,
      message: `Doctor ${doctor.isActive ? 'activated' : 'deactivated'}. Historical records preserved.`,
      data: doctor,
    });
  })
);

export default router;
