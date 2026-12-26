import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User, IUser } from '../database/models/auth.models';
import { AppError } from '../common/AppError';
import { asyncHandler } from '../common/asyncHandler';
import { ROLE_PERMISSIONS, UserRole } from '../common/permissions';

export interface AuthRequest extends Request {
  user?: IUser;
}

export const protect = asyncHandler(async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : undefined;

  if (!token) {
    return next(new AppError('Authentication required. Please log in.', 401));
  }

  let decoded: { id: string; role: UserRole };
  try {
    decoded = jwt.verify(token, env.jwtAccessSecret) as { id: string; role: UserRole };
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('Access token expired. Please refresh your session.', 401));
    }
    return next(new AppError('Invalid authentication token.', 401));
  }

  const user = await User.findById(decoded.id);
  if (!user || !user.isActive) {
    return next(new AppError('User account is inactive or no longer exists.', 401));
  }

  req.user = user;
  next();
});

export const optionalAuth = asyncHandler(async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, env.jwtAccessSecret) as { id: string };
      const user = await User.findById(decoded.id);
      if (user && user.isActive) req.user = user;
    } catch {
      // Public endpoint ignores invalid optional token
    }
  }
  next();
});

export const authorizeRoles = (...roles: UserRole[]) => (req: AuthRequest, _res: Response, next: NextFunction) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError('Forbidden: insufficient role privileges.', 403));
  }
  next();
};

export const requirePermission = (permission: string) => (req: AuthRequest, _res: Response, next: NextFunction) => {
  if (!req.user) return next(new AppError('Authentication required.', 401));
  const rolePerms = ROLE_PERMISSIONS[req.user.role] || [];
  const customPerms = req.user.permissions || [];
  if (!rolePerms.includes(permission) && !customPerms.includes(permission)) {
    return next(new AppError(`Forbidden: missing permission '${permission}'.`, 403));
  }
  next();
};

export const getBranchScope = (user?: IUser, requestedBranchId?: string): string | undefined => {
  if (!user) return requestedBranchId;
  if (user.role === 'super_admin') return requestedBranchId || undefined;
  if (user.role === 'hospital_admin' || user.role === 'receptionist' || user.role === 'doctor') {
    if (!user.assignedBranch) {
      throw new AppError('Staff account is not assigned to a hospital branch.', 403);
    }
    return user.assignedBranch.toString();
  }
  return requestedBranchId;
};

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
