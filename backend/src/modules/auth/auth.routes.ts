import { Router } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { User, RefreshToken } from '../../database/models/auth.models';
import { Patient, Doctor, Receptionist } from '../../database/models/org.models';
import { AuditLog } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { ROLE_PERMISSIONS, UserRole } from '../../common/permissions';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: () => env.nodeEnv === 'test',
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts. Please try again later.' },
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required.'),
});

const logoutSchema = z.object({
  refreshToken: z.string().optional(),
});

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

const signAccessToken = (id: string, role: UserRole) =>
  jwt.sign({ id, role, jti: crypto.randomUUID() }, env.jwtAccessSecret, { expiresIn: env.jwtAccessExpiresIn as any });

const signRefreshToken = (id: string, role: UserRole) =>
  jwt.sign({ id, role, jti: crypto.randomUUID() }, env.jwtRefreshSecret, { expiresIn: env.jwtRefreshExpiresIn as any });

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  phone: z.string().optional(),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).optional(),
  primaryBranch: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

router.post(
  '/register',
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res, next) => {
    const { name, email, password, phone, gender, bloodGroup, primaryBranch } = req.body;
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return next(new AppError('An account with this email already exists.', 409));

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
      phone: phone || '',
    });

    const patient = await Patient.create({
      user: user._id,
      gender: gender || 'Prefer not to say',
      bloodGroup: bloodGroup || 'Unknown',
      ...(primaryBranch && { primaryBranch }),
    });

    const accessToken = signAccessToken(user._id.toString(), user.role);
    const refreshToken = signRefreshToken(user._id.toString(), user.role);
    await RefreshToken.create({
      user: user._id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await AuditLog.create({
      actor: user._id,
      actorRole: 'patient',
      action: 'PATIENT_REGISTERED',
      targetModel: 'Patient',
      targetId: patient._id.toString(),
      details: `Registered patient ${user.email}`,
    });

    res.status(201).json({
      success: true,
      message: 'Patient registration successful',
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        patientId: patient._id,
        patientCode: patient.patientCode,
      },
    });
  })
);

router.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res, next) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return next(new AppError('Invalid email or password.', 401));
    }
    if (!user.isActive) {
      return next(new AppError('Account is deactivated. Contact hospital administration.', 403));
    }

    user.lastLogin = new Date();
    await user.save({ validateBeforeSave: false });

    let profileMeta: Record<string, any> = {};
    if (user.role === 'patient') {
      const p = await Patient.findOne({ user: user._id });
      if (p) profileMeta = { patientId: p._id, patientCode: p.patientCode };
    } else if (user.role === 'doctor') {
      const d = await Doctor.findOne({ user: user._id }).populate('department', 'name').populate('branch', 'name code');
      if (d) profileMeta = { doctorId: d._id, doctorCode: d.doctorCode, branch: d.branch, department: d.department, ...(d.avatarUrl && { avatarUrl: d.avatarUrl }) };
    } else if (user.role === 'receptionist') {
      const r = await Receptionist.findOne({ user: user._id }).populate('branch', 'name code');
      if (r) profileMeta = { receptionistId: r._id, branch: r.branch };
    }

    const accessToken = signAccessToken(user._id.toString(), user.role);
    const refreshToken = signRefreshToken(user._id.toString(), user.role);
    await RefreshToken.create({
      user: user._id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    res.status(200).json({
      success: true,
      message: 'Login successful',
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: user.permissions?.length ? user.permissions : ROLE_PERMISSIONS[user.role],
        assignedBranch: user.assignedBranch,
        phone: user.phone,
        ...profileMeta,
      },
    });
  })
);

router.post(
  '/refresh',
  validateBody(refreshTokenSchema),
  asyncHandler(async (req, res, next) => {
    const { refreshToken } = req.body;

    let decoded: { id: string; role: UserRole };
    try {
      decoded = jwt.verify(refreshToken, env.jwtRefreshSecret) as { id: string; role: UserRole };
    } catch {
      return next(new AppError('Invalid or expired refresh token.', 401));
    }

    const tokenDoc = await RefreshToken.findOne({ tokenHash: hashToken(refreshToken), revokedAt: null });
    if (!tokenDoc || tokenDoc.expiresAt.getTime() < Date.now()) {
      return next(new AppError('Refresh token has been revoked or expired.', 401));
    }

    const user = await User.findById(decoded.id);
    if (!user || !user.isActive) {
      return next(new AppError('User account is inactive or no longer exists.', 401));
    }

    const newAccessToken = signAccessToken(decoded.id, user.role);
    const newRefreshToken = signRefreshToken(decoded.id, user.role);
    const newHash = hashToken(newRefreshToken);

    tokenDoc.revokedAt = new Date();
    tokenDoc.replacedByTokenHash = newHash;
    await tokenDoc.save();

    await RefreshToken.create({
      user: decoded.id,
      tokenHash: newHash,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    res.status(200).json({ success: true, accessToken: newAccessToken, refreshToken: newRefreshToken });
  })
);

router.post(
  '/logout',
  validateBody(logoutSchema),
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    if (refreshToken) {
      await RefreshToken.findOneAndUpdate({ tokenHash: hashToken(refreshToken) }, { revokedAt: new Date() });
    }
    res.status(200).json({ success: true, message: 'Logged out successfully' });
  })
);

router.get(
  '/me',
  protect,
  asyncHandler(async (req: AuthRequest, res) => {
    const user = req.user!;
    let profileMeta: Record<string, any> = {};
    if (user.role === 'patient') {
      const p = await Patient.findOne({ user: user._id });
      if (p) profileMeta = { patientId: p._id, patientCode: p.patientCode };
    } else if (user.role === 'doctor') {
      const d = await Doctor.findOne({ user: user._id }).populate('department', 'name').populate('branch', 'name code');
      if (d) profileMeta = { doctorId: d._id, doctorCode: d.doctorCode, branch: d.branch, department: d.department, ...(d.avatarUrl && { avatarUrl: d.avatarUrl }) };
    } else if (user.role === 'receptionist') {
      const r = await Receptionist.findOne({ user: user._id }).populate('branch', 'name code');
      if (r) profileMeta = { receptionistId: r._id, branch: r.branch };
    }

    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: user.permissions?.length ? user.permissions : ROLE_PERMISSIONS[user.role],
        assignedBranch: user.assignedBranch,
        phone: user.phone,
        ...profileMeta,
      },
    });
  })
);

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
});

router.put(
  '/profile',
  protect,
  asyncHandler(async (req: AuthRequest, res, next) => {
    if (req.body && ('email' in req.body || 'role' in req.body)) {
      return next(new AppError('Email address and role cannot be modified.', 400));
    }

    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(new AppError(parsed.error.issues[0]?.message || 'Valid full name is required.', 400));
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user!._id,
      { name: parsed.data.name },
      { new: true, runValidators: true }
    );
    if (!updatedUser) return next(new AppError('User not found.', 404));

    let profileMeta: Record<string, any> = {};
    if (updatedUser.role === 'patient') {
      const p = await Patient.findOne({ user: updatedUser._id });
      if (p) profileMeta = { patientId: p._id, patientCode: p.patientCode };
    } else if (updatedUser.role === 'doctor') {
      const d = await Doctor.findOne({ user: updatedUser._id }).populate('department', 'name').populate('branch', 'name code');
      if (d) profileMeta = { doctorId: d._id, doctorCode: d.doctorCode, branch: d.branch, department: d.department, ...(d.avatarUrl && { avatarUrl: d.avatarUrl }) };
    } else if (updatedUser.role === 'receptionist') {
      const r = await Receptionist.findOne({ user: updatedUser._id }).populate('branch', 'name code');
      if (r) profileMeta = { receptionistId: r._id, branch: r.branch };
    }

    await AuditLog.create({
      actor: updatedUser._id,
      actorRole: updatedUser.role,
      action: 'PROFILE_UPDATED',
      targetModel: 'User',
      targetId: updatedUser._id.toString(),
      branch: updatedUser.assignedBranch || null,
      details: `Updated display name to ${updatedUser.name}`,
    });

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user: {
        id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        permissions: updatedUser.permissions?.length ? updatedUser.permissions : ROLE_PERMISSIONS[updatedUser.role],
        assignedBranch: updatedUser.assignedBranch,
        phone: updatedUser.phone,
        ...profileMeta,
      },
    });
  })
);

export default router;
