import { Router } from 'express';
import { z } from 'zod';
import { Department } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, requirePermission, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';

const router = Router();

const deptCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(15).transform((v) => v.toUpperCase()),
  description: z.string().trim().min(3).max(500),
  location: z.string().trim().max(120).optional().default('Main Building, Floor 1'),
  consultationFeeRange: z.string().trim().max(60).optional().default('$50 - $150'),
  branches: z.array(z.string()).optional().default([]),
});

const deptUpdateSchema = deptCreateSchema.partial();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const filter: any = includeInactive ? {} : { isActive: true };
    if (req.query.branch) filter.branches = req.query.branch;
    const departments = await Department.find(filter).populate('branches', 'name code').sort({ name: 1 });
    res.status(200).json({ success: true, count: departments.length, data: departments });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res, next) => {
    const department = await Department.findById(req.params.id).populate('branches', 'name code city');
    if (!department) return next(new AppError('Department not found.', 404));
    res.status(200).json({ success: true, data: department });
  })
);

router.post(
  '/',
  protect,
  requirePermission('department:manage'),
  validateBody(deptCreateSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const payload = { ...req.body };
    if (req.user!.role === 'hospital_admin') {
      payload.branches = [getBranchScope(req.user)];
    }
    const department = await Department.create(payload);
    res.status(201).json({ success: true, message: 'Department created successfully', data: department });
  })
);

router.put(
  '/:id',
  protect,
  requirePermission('department:manage'),
  validateBody(deptUpdateSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const existing = await Department.findById(req.params.id);
    if (!existing) return next(new AppError('Department not found.', 404));
    const payload = { ...req.body };
    if (req.user!.role === 'hospital_admin') {
      const branchScope = getBranchScope(req.user);
      if (existing.branches.length > 0 && !existing.branches.some((b: any) => b.toString() === branchScope)) {
        return next(new AppError('Forbidden: department does not belong to your branch.', 403));
      }
      delete payload.branches;
    }
    const department = await Department.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
    res.status(200).json({ success: true, message: 'Department updated successfully', data: department });
  })
);

router.patch(
  '/:id/toggle-status',
  protect,
  requirePermission('department:manage'),
  asyncHandler(async (req, res, next) => {
    const department = await Department.findById(req.params.id);
    if (!department) return next(new AppError('Department not found.', 404));
    department.isActive = !department.isActive;
    await department.save();
    res.status(200).json({
      success: true,
      message: `Department ${department.isActive ? 'activated' : 'deactivated'}. Historical records preserved.`,
      data: department,
    });
  })
);

export default router;
