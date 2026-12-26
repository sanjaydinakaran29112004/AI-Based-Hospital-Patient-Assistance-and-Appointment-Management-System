import { Router } from 'express';
import { z } from 'zod';
import { Patient } from '../../database/models/org.models';
import { User, RefreshToken } from '../../database/models/auth.models';
import { Appointment } from '../../database/models/clinical.models';
import { Doctor } from '../../database/models/org.models';
import { AuditLog } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, getBranchScope, escapeRegex, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { ROLE_PERMISSIONS } from '../../common/permissions';

const router = Router();

const patientSelfUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).optional(),
  address: z.string().trim().max(300).optional(),
  emergencyContactName: z.string().trim().max(120).optional(),
  emergencyContactPhone: z.string().trim().max(30).optional(),
  allergies: z.string().trim().max(300).optional(),
});

const walkInSchema = z.object({
  name: z.string().trim().min(2, 'Patient name is required').max(120),
  email: z.string().email('Valid email is required'),
  phone: z.string().trim().max(30).optional().default(''),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional().default('Prefer not to say'),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).optional().default('Unknown'),
  address: z.string().trim().max(300).optional().default(''),
  allergies: z.string().trim().max(300).optional().default('None reported'),
});

router.get(
  '/me',
  protect,
  authorizeRoles('patient'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const patient = await Patient.findOne({ user: req.user!._id })
      .populate('user', 'name email phone')
      .populate('primaryBranch', 'name code');
    if (!patient) return next(new AppError('Patient profile not found.', 404));
    res.status(200).json({ success: true, data: patient });
  })
);

router.put(
  '/me',
  protect,
  authorizeRoles('patient'),
  validateBody(patientSelfUpdateSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { name, phone, dateOfBirth, gender, bloodGroup, address, emergencyContactName, emergencyContactPhone, allergies } = req.body;
    const patient = await Patient.findOne({ user: req.user!._id });
    if (!patient) return next(new AppError('Patient profile not found.', 404));

    if (name || phone !== undefined) {
      await User.findByIdAndUpdate(req.user!._id, { ...(name && { name }), ...(phone !== undefined && { phone }) });
    }
    if (dateOfBirth !== undefined) patient.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : undefined;
    if (gender) patient.gender = gender;
    if (bloodGroup) patient.bloodGroup = bloodGroup;
    if (address !== undefined) patient.address = address;
    if (emergencyContactName !== undefined) patient.emergencyContactName = emergencyContactName;
    if (emergencyContactPhone !== undefined) patient.emergencyContactPhone = emergencyContactPhone;
    if (allergies !== undefined) patient.allergies = allergies;
    await patient.save();

    const updated = await Patient.findById(patient._id).populate('user', 'name email phone');
    res.status(200).json({ success: true, message: 'Patient profile updated', data: updated });
  })
);

// Walk-in registration with duplicate detection (Receptionist & Admin)
router.post(
  '/walk-in',
  protect,
  authorizeRoles('receptionist', 'hospital_admin', 'super_admin'),
  validateBody(walkInSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { name, email, phone, gender, bloodGroup, address, allergies } = req.body;
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      const existingPatient = await Patient.findOne({ user: existing._id }).populate('user', 'name email phone');
      return res.status(409).json({
        success: false,
        duplicateDetected: true,
        message: 'A patient with this email already exists in the directory.',
        existingPatient,
      });
    }

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password: `WalkIn@${Math.floor(100000 + Math.random() * 900000)}`,
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
      phone,
    });

    const patient = await Patient.create({
      user: user._id,
      primaryBranch: req.user?.assignedBranch || undefined,
      gender,
      bloodGroup,
      address,
      allergies,
      isWalkIn: true,
    });

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'WALKIN_PATIENT_REGISTERED',
      targetModel: 'Patient',
      targetId: patient._id.toString(),
      branch: req.user?.assignedBranch || null,
      details: `Walk-in ${patient.patientCode}`,
    });

    const populated = await Patient.findById(patient._id).populate('user', 'name email phone');
    res.status(201).json({ success: true, message: 'Walk-in patient registered', data: populated });
  })
);

router.get(
  '/',
  protect,
  authorizeRoles('super_admin', 'hospital_admin', 'receptionist'),
  asyncHandler(async (req: AuthRequest, res) => {
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.max(1, Math.min(200, Number(req.query.limit || 10)));

    const userFilter: any = { role: 'patient' };
    if (search) {
      const safe = escapeRegex(search);
      userFilter.$or = [
        { name: { $regex: safe, $options: 'i' } },
        { email: { $regex: safe, $options: 'i' } },
        { phone: { $regex: safe, $options: 'i' } },
      ];
    }

    const matchingUsers = await User.find(userFilter).select('_id');
    const query: any = { user: { $in: matchingUsers.map((u) => u._id) } };

    if (req.user!.role === 'hospital_admin' || req.user!.role === 'receptionist') {
      query.primaryBranch = getBranchScope(req.user);
    } else if (req.query.branch) {
      query.primaryBranch = req.query.branch;
    }

    const total = await Patient.countDocuments(query);
    const patients = await Patient.find(query)
      .populate('user', 'name email phone isActive createdAt')
      .populate('primaryBranch', 'name code')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.status(200).json({
      success: true,
      data: patients,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  })
);

router.get(
  '/:id',
  protect,
  authorizeRoles('super_admin', 'hospital_admin', 'receptionist', 'doctor'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const patient = await Patient.findById(req.params.id)
      .populate('user', 'name email phone isActive createdAt')
      .populate('primaryBranch', 'name code');
    if (!patient) return next(new AppError('Patient not found.', 404));

    if (req.user!.role === 'doctor') {
      const doc = await Doctor.findOne({ user: req.user!._id });
      const hasApt = doc ? await Appointment.exists({ doctor: doc._id, patient: patient._id }) : null;
      if (!hasApt) return next(new AppError('Forbidden: patient has no appointments assigned to you.', 403));
    } else if (req.user!.role !== 'super_admin') {
      const branchScope = getBranchScope(req.user);
      if (patient.primaryBranch && patient.primaryBranch._id.toString() !== branchScope) {
        return next(new AppError('Forbidden: patient belongs to another branch.', 403));
      }
    }

    const appointments = await Appointment.find({ patient: patient._id })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate('department', 'name')
      .sort({ appointmentDate: -1 })
      .limit(15);

    res.status(200).json({ success: true, data: { ...patient.toObject(), appointments } });
  })
);

router.put(
  '/:id',
  protect,
  authorizeRoles('super_admin', 'hospital_admin', 'receptionist'),
  validateBody(patientSelfUpdateSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return next(new AppError('Patient not found.', 404));

    if (req.user!.role !== 'super_admin') {
      const branchScope = getBranchScope(req.user);
      if (patient.primaryBranch && patient.primaryBranch.toString() !== branchScope) {
        return next(new AppError('Forbidden: patient belongs to another branch.', 403));
      }
    }

    const { name, phone, dateOfBirth, gender, bloodGroup, address, emergencyContactName, emergencyContactPhone, allergies } = req.body;
    if (name || phone !== undefined) {
      await User.findByIdAndUpdate(patient.user, { ...(name && { name }), ...(phone !== undefined && { phone }) });
    }
    if (dateOfBirth !== undefined) patient.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : undefined;
    if (gender) patient.gender = gender;
    if (bloodGroup) patient.bloodGroup = bloodGroup;
    if (address !== undefined) patient.address = address;
    if (emergencyContactName !== undefined) patient.emergencyContactName = emergencyContactName;
    if (emergencyContactPhone !== undefined) patient.emergencyContactPhone = emergencyContactPhone;
    if (allergies !== undefined) patient.allergies = allergies;
    await patient.save();

    const updated = await Patient.findById(patient._id)
      .populate('user', 'name email phone isActive')
      .populate('primaryBranch', 'name code');
    res.status(200).json({ success: true, message: 'Patient updated successfully', data: updated });
  })
);

router.patch(
  '/:id/toggle-status',
  protect,
  authorizeRoles('super_admin', 'hospital_admin'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return next(new AppError('Patient not found.', 404));

    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (patient.primaryBranch && patient.primaryBranch.toString() !== branchScope) {
        return next(new AppError('Forbidden: patient belongs to another branch.', 403));
      }
    }

    const user = await User.findById(patient.user);
    if (!user) return next(new AppError('User account not found.', 404));
    user.isActive = !user.isActive;
    await user.save({ validateBeforeSave: false });
    if (!user.isActive) {
      await RefreshToken.updateMany({ user: user._id, revokedAt: null }, { revokedAt: new Date() });
    }

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: user.isActive ? 'PATIENT_ACTIVATED' : 'PATIENT_DEACTIVATED',
      targetModel: 'Patient',
      targetId: patient._id.toString(),
      branch: patient.primaryBranch || null,
    });

    res.status(200).json({ success: true, message: `Patient ${user.isActive ? 'activated' : 'deactivated'}`, data: { isActive: user.isActive } });
  })
);

export default router;
