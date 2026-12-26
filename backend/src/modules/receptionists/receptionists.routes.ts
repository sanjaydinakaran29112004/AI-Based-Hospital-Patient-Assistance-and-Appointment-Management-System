import { Router } from 'express';
import { z } from 'zod';
import { Receptionist, HospitalBranch } from '../../database/models/org.models';
import { User, RefreshToken } from '../../database/models/auth.models';
import { AuditLog } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, requirePermission, getBranchScope, escapeRegex, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { ROLE_PERMISSIONS } from '../../common/permissions';

const router = Router();

const createReceptionistSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6).optional(),
  phone: z.string().trim().max(30).optional().default(''),
  branch: z.string().optional(),
  deskNumber: z.string().trim().max(60).optional().default('Front Desk 1'),
  shift: z.enum(['Morning', 'Evening', 'Night']).optional().default('Morning'),
});

const updateReceptionistSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  branch: z.string().optional(),
  deskNumber: z.string().trim().max(60).optional(),
  shift: z.enum(['Morning', 'Evening', 'Night']).optional(),
});

router.get(
  '/',
  protect,
  requirePermission('receptionist:manage'),
  asyncHandler(async (req: AuthRequest, res) => {
    const search = String(req.query.search || '').trim();
    const includeInactive = req.query.includeInactive === 'true';
    const branchScope = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);

    const filter: any = {};
    if (!includeInactive) filter.isActive = true;
    if (branchScope) filter.branch = branchScope;

    if (search) {
      const safe = escapeRegex(search);
      const matchingUsers = await User.find({
        role: 'receptionist',
        $or: [{ name: { $regex: safe, $options: 'i' } }, { email: { $regex: safe, $options: 'i' } }],
      }).select('_id');
      filter.$or = [{ user: { $in: matchingUsers.map((u) => u._id) } }, { employeeCode: { $regex: safe, $options: 'i' } }];
    }

    const receptionists = await Receptionist.find(filter)
      .populate('user', 'name email phone isActive createdAt')
      .populate('branch', 'name code city')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: receptionists.length, data: receptionists });
  })
);

router.get(
  '/:id',
  protect,
  requirePermission('receptionist:manage'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const receptionist = await Receptionist.findById(req.params.id)
      .populate('user', 'name email phone isActive')
      .populate('branch', 'name code');
    if (!receptionist) return next(new AppError('Receptionist not found.', 404));

    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (receptionist.branch._id.toString() !== branchScope) {
        return next(new AppError('Forbidden: receptionist belongs to another branch.', 403));
      }
    }

    res.status(200).json({ success: true, data: receptionist });
  })
);

router.post(
  '/',
  protect,
  requirePermission('receptionist:manage'),
  validateBody(createReceptionistSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const { name, email, password, phone, branch, deskNumber, shift } = req.body;
    const scopedBranch = req.user!.role === 'super_admin' ? branch : getBranchScope(req.user, branch);
    if (!scopedBranch) return next(new AppError('Valid branch is required.', 400));

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return next(new AppError('A user with this email already exists.', 409));

    const branchDoc = await HospitalBranch.findById(scopedBranch);
    if (!branchDoc) return next(new AppError('Hospital branch not found.', 404));

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password: password || 'Reception@123',
      role: 'receptionist',
      permissions: ROLE_PERMISSIONS.receptionist,
      assignedBranch: branchDoc._id,
      phone,
    });

    const receptionist = await Receptionist.create({
      user: user._id,
      branch: branchDoc._id,
      deskNumber,
      shift,
    });

    await AuditLog.create({
      actor: req.user!._id,
      actorRole: req.user!.role,
      action: 'RECEPTIONIST_CREATED',
      targetModel: 'Receptionist',
      targetId: receptionist._id.toString(),
      branch: branchDoc._id,
      details: `Created ${receptionist.employeeCode} (${name})`,
    });

    const populated = await Receptionist.findById(receptionist._id)
      .populate('user', 'name email phone isActive')
      .populate('branch', 'name code');
    res.status(201).json({ success: true, message: 'Receptionist created successfully', data: populated });
  })
);

router.put(
  '/:id',
  protect,
  requirePermission('receptionist:manage'),
  validateBody(updateReceptionistSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const receptionist = await Receptionist.findById(req.params.id);
    if (!receptionist) return next(new AppError('Receptionist not found.', 404));

    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (receptionist.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: receptionist belongs to another branch.', 403));
      }
    }

    const { name, phone, branch, deskNumber, shift } = req.body;
    if (name || phone !== undefined) {
      await User.findByIdAndUpdate(receptionist.user, { ...(name && { name }), ...(phone !== undefined && { phone }) });
    }
    if (branch && req.user!.role === 'super_admin') {
      receptionist.branch = branch;
      await User.findByIdAndUpdate(receptionist.user, { assignedBranch: branch });
    }
    if (deskNumber) receptionist.deskNumber = deskNumber;
    if (shift) receptionist.shift = shift;
    await receptionist.save();

    const updated = await Receptionist.findById(receptionist._id)
      .populate('user', 'name email phone isActive')
      .populate('branch', 'name code');
    res.status(200).json({ success: true, message: 'Receptionist updated successfully', data: updated });
  })
);

router.patch(
  '/:id/toggle-status',
  protect,
  requirePermission('receptionist:manage'),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const receptionist = await Receptionist.findById(req.params.id);
    if (!receptionist) return next(new AppError('Receptionist not found.', 404));

    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (receptionist.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: receptionist belongs to another branch.', 403));
      }
    }

    receptionist.isActive = !receptionist.isActive;
    await receptionist.save();
    await User.findByIdAndUpdate(receptionist.user, { isActive: receptionist.isActive });
    if (!receptionist.isActive) {
      await RefreshToken.updateMany({ user: receptionist.user, revokedAt: null }, { revokedAt: new Date() });
    }

    res.status(200).json({
      success: true,
      message: `Receptionist ${receptionist.isActive ? 'activated' : 'deactivated'}`,
      data: receptionist,
    });
  })
);

export default router;
