import { Router } from 'express';
import { z } from 'zod';
import { HospitalBranch } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, requirePermission } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';

const router = Router();

const branchCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(12).transform((v) => v.toUpperCase()),
  address: z.string().trim().min(3).max(250),
  city: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(3).max(40),
  email: z.string().email().optional().or(z.literal('')).default(''),
  operatingHours: z.string().trim().max(120).optional().default('Mon-Sat 08:00-20:00, Sun 09:00-14:00'),
  isEmergency24x7: z.boolean().optional().default(true),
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
  '/:id',
  asyncHandler(async (req, res, next) => {
    const branch = await HospitalBranch.findById(req.params.id);
    if (!branch) return next(new AppError('Branch not found.', 404));
    res.status(200).json({ success: true, data: branch });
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
