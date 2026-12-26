import { Router } from 'express';
import { z } from 'zod';
import { HospitalBranch, Department } from '../../database/models/org.models';
import { User } from '../../database/models/auth.models';
import { AuditLog } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, requirePermission, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { ROLE_PERMISSIONS } from '../../common/permissions';

const router = Router();

const branchCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(12).transform((v) => v.toUpperCase()),
  address: z.string().trim().min(3).max(250),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().max(100).optional().default(''),
  pinCode: z.string().trim().max(20).optional().default(''),
  phone: z.string().trim().min(3).max(40),
  email: z.string().email().optional().or(z.literal('')).default(''),
  operatingHours: z.string().trim().max(120).optional().default('Mon-Sat 08:00-20:00, Sun 09:00-14:00'),
  isEmergency24x7: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

const branchWithAdminSchema = z.object({
  name: z.string().trim().min(2, 'Branch name is required').max(120),
  code: z.string().trim().min(2, 'Branch code is required').max(12).transform((v) => v.toUpperCase()),
  email: z.string().email('Valid branch email is required'),
  phone: z.string().trim().min(3, 'Contact number is required').max(40),
  address: z.string().trim().min(3, 'Complete address is required').max(250),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'State is required').max(100),
  pinCode: z.string().trim().min(3, 'PIN code is required').max(20),
  isActive: z.boolean().optional().default(true),
  operatingHours: z.string().trim().max(120).optional().default('Mon-Sat 08:00-20:00, Sun 09:00-14:00'),
  departmentIds: z.array(z.string()).optional().default([]),
  adminName: z.string().trim().min(2, 'Admin full name is required').max(120),
  adminEmail: z.string().email('Valid admin email is required'),
  adminPhone: z.string().trim().min(3, 'Admin mobile number is required').max(40),
  adminUsername: z.string().trim().min(3, 'Username must be at least 3 characters').max(60).transform((v) => v.toLowerCase()),
  adminPassword: z.string().min(6, 'Password must be at least 6 characters'),
  adminConfirmPassword: z.string().min(6, 'Confirm password is required'),
});

const branchUpdateSchema = branchCreateSchema.partial();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const branches = await HospitalBranch.find(includeInactive ? {} : { isActive: true }).sort({ name: 1 });
    res.status(200).json({ success: true, count: branches.length, data: branches });
  })
);

router.get(
  '/:id/details',
  protect,
  authorizeRoles('super_admin', 'hospital_admin'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const branch = await HospitalBranch.findById(req.params.id);
    if (!branch) return next(new AppError('Branch not found.', 404));
    if (req.user!.role === 'hospital_admin' && req.user!.assignedBranch?.toString() !== branch._id.toString()) {
      return next(new AppError('Forbidden: cannot access another branch.', 403));
    }
    const [admins, departments] = await Promise.all([
      User.find({ assignedBranch: branch._id, role: 'hospital_admin' }).select('name email username phone isActive createdAt'),
      Department.find({ branches: branch._id, isActive: true }).select('name code'),
    ]);
    res.status(200).json({ success: true, data: { branch, admins, departments } });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res, next) => {
    const branch = await HospitalBranch.findById(req.params.id);
    if (!branch) return next(new AppError('Branch not found.', 404));
    res.status(200).json({ success: true, data: branch });
  })
);

router.post(
  '/with-admin',
  protect,
  authorizeRoles('super_admin'),
  validateBody(branchWithAdminSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const {
      name,
      code,
      email,
      phone,
      address,
      city,
      state,
      pinCode,
      isActive,
      operatingHours,
      departmentIds,
      adminName,
      adminEmail,
      adminPhone,
      adminUsername,
      adminPassword,
      adminConfirmPassword,
    } = req.body;

    if (adminPassword !== adminConfirmPassword) {
      return next(new AppError('Admin password and confirm password do not match.', 400));
    }

    const [dupBranch, dupEmail, dupUsername] = await Promise.all([
      HospitalBranch.findOne({ $or: [{ code }, { name }] }),
      User.findOne({ email: adminEmail.toLowerCase() }),
      User.findOne({ username: adminUsername.toLowerCase() }),
    ]);

    if (dupBranch) {
      return next(
        new AppError(
          dupBranch.code === code
            ? `Branch code '${code}' already exists.`
            : `Branch name '${name}' already exists.`,
          409
        )
      );
    }
    if (dupEmail) {
      return next(new AppError('An account with this administrator email already exists.', 409));
    }
    if (dupUsername) {
      return next(new AppError(`Username '${adminUsername}' is already taken.`, 409));
    }

    let createdBranch: any = null;
    let createdAdmin: any = null;

    try {
      createdBranch = await HospitalBranch.create({
        name,
        code,
        email,
        phone,
        address,
        city,
        state,
        pinCode,
        isActive,
        operatingHours,
      });

      createdAdmin = await User.create({
        name: adminName,
        email: adminEmail.toLowerCase(),
        username: adminUsername.toLowerCase(),
        password: adminPassword,
        phone: adminPhone,
        role: 'hospital_admin',
        permissions: ROLE_PERMISSIONS.hospital_admin,
        assignedBranch: createdBranch._id,
        isActive: true,
      });

      if (departmentIds.length > 0) {
        await Department.updateMany(
          { _id: { $in: departmentIds } },
          { $addToSet: { branches: createdBranch._id } }
        );
      }
    } catch (err) {
      if (createdAdmin) await User.findByIdAndDelete(createdAdmin._id);
      if (createdBranch) {
        await Department.updateMany(
          { branches: createdBranch._id },
          { $pull: { branches: createdBranch._id } }
        );
        await HospitalBranch.findByIdAndDelete(createdBranch._id);
      }
      throw err;
    }

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'BRANCH_AND_ADMIN_CREATED',
      targetModel: 'HospitalBranch',
      targetId: createdBranch._id.toString(),
      branch: createdBranch._id,
      details: `Created branch ${createdBranch.name} (${createdBranch.code}) with admin ${createdAdmin.email}`,
    });

    const safeAdmin = await User.findById(createdAdmin._id).select('name email username phone role assignedBranch isActive');
    res.status(201).json({
      success: true,
      message: 'Branch and Hospital Admin created successfully',
      data: { branch: createdBranch, admin: safeAdmin },
    });
  })
);

router.post(
  '/',
  protect,
  requirePermission('branch:manage'),
  validateBody(branchCreateSchema),
  asyncHandler(async (req, res) => {
    const branch = await HospitalBranch.create(req.body);
    res.status(201).json({ success: true, message: 'Branch created successfully', data: branch });
  })
);

router.put(
  '/:id',
  protect,
  requirePermission('branch:manage'),
  validateBody(branchUpdateSchema),
  asyncHandler(async (req, res, next) => {
    const branch = await HospitalBranch.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!branch) return next(new AppError('Branch not found.', 404));
    res.status(200).json({ success: true, message: 'Branch updated successfully', data: branch });
  })
);

router.patch(
  '/:id/toggle-status',
  protect,
  requirePermission('branch:manage'),
  asyncHandler(async (req, res, next) => {
    const branch = await HospitalBranch.findById(req.params.id);
    if (!branch) return next(new AppError('Branch not found.', 404));
    branch.isActive = !branch.isActive;
    await branch.save();
    res.status(200).json({ success: true, message: `Branch ${branch.isActive ? 'activated' : 'deactivated'}`, data: branch });
  })
);

export default router;
