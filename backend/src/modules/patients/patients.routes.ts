import { Router } from 'express';
import { Patient } from '../../database/models/org.models';
import { User } from '../../database/models/auth.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, AuthRequest } from '../../middleware/auth.middleware';
import { ROLE_PERMISSIONS } from '../../common/permissions';

const router = Router();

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
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { name, phone, dateOfBirth, gender, bloodGroup, address, emergencyContactName, emergencyContactPhone, allergies } = req.body;
    const patient = await Patient.findOne({ user: req.user!._id });
    if (!patient) return next(new AppError('Patient profile not found.', 404));

    if (name || phone !== undefined) {
      await User.findByIdAndUpdate(req.user!._id, { ...(name && { name }), ...(phone !== undefined && { phone }) });
    }
    if (dateOfBirth !== undefined) patient.dateOfBirth = dateOfBirth || undefined;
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
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { name, email, phone, gender, bloodGroup, address } = req.body;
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
      password: 'WalkIn@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
      phone: phone || '',
    });

    const patient = await Patient.create({
      user: user._id,
      primaryBranch: req.user?.assignedBranch || undefined,
      gender: gender || 'Prefer not to say',
      bloodGroup: bloodGroup || 'Unknown',
      address: address || '',
      isWalkIn: true,
    });

    const populated = await Patient.findById(patient._id).populate('user', 'name email phone');
    res.status(201).json({ success: true, message: 'Walk-in patient registered', data: populated });
  })
);

router.get(
  '/',
  protect,
  authorizeRoles('super_admin', 'hospital_admin', 'receptionist'),
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.max(1, Math.min(50, Number(req.query.limit || 10)));

    const userFilter: any = { role: 'patient' };
    if (search) {
      userFilter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }

    const matchingUsers = await User.find(userFilter).select('_id');
    const query = { user: { $in: matchingUsers.map((u) => u._id) } };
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

router.patch(
  '/:id/toggle-status',
  protect,
  authorizeRoles('super_admin', 'hospital_admin'),
  asyncHandler(async (req, res, next) => {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return next(new AppError('Patient not found.', 404));
    const user = await User.findById(patient.user);
    if (!user) return next(new AppError('User account not found.', 404));
    user.isActive = !user.isActive;
    await user.save({ validateBeforeSave: false });
    res.status(200).json({ success: true, message: `Patient ${user.isActive ? 'activated' : 'deactivated'}`, data: { isActive: user.isActive } });
  })
);

export default router;
