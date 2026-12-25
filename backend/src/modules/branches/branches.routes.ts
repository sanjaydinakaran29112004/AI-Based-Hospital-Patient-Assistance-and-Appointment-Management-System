import { Router } from 'express';
import { HospitalBranch } from '../../database/models/org.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, requirePermission } from '../../middleware/auth.middleware';

const router = Router();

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
  asyncHandler(async (req, res) => {
    const branch = await HospitalBranch.create(req.body);
    res.status(201).json({ success: true, message: 'Branch created successfully', data: branch });
  })
);

router.put(
  '/:id',
  protect,
  requirePermission('branch:manage'),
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
