import { Router } from 'express';
import { Department } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, requirePermission } from '../../middleware/auth.middleware';

const router = Router();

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
  asyncHandler(async (req, res) => {
    const department = await Department.create(req.body);
    res.status(201).json({ success: true, message: 'Department created successfully', data: department });
  })
);

router.put(
  '/:id',
  protect,
  requirePermission('department:manage'),
  asyncHandler(async (req, res, next) => {
    const department = await Department.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!department) return next(new AppError('Department not found.', 404));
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
