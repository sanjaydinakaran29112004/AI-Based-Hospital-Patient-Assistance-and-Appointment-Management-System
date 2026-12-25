import { Request, Response, NextFunction } from 'express';
import { AppError } from '../common/AppError';
import { env } from '../config/env';
import { logger } from '../config/logger';

export const notFoundHandler = (req: Request, _res: Response, next: NextFunction) => {
  next(new AppError(`Route not found: ${req.originalUrl}`, 404));
};

export const errorHandler = (err: any, _req: Request, res: Response, _next: NextFunction) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';

  if (err.code === 11000) {
    statusCode = 409;
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes('doctor') && keys.includes('appointmentDate') && keys.includes('timeSlot')) {
      message = 'This time slot has already been booked. Please select another available slot.';
    } else if (keys.includes('email')) {
      message = 'An account with this email address already exists.';
    } else {
      message = `Duplicate value for field(s): ${keys.join(', ')}`;
    }
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((e: any) => e.message)
      .join(', ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier format for ${err.path}`;
  }

  if (statusCode >= 500) {
    logger.error(message, { stack: err.stack });
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(env.nodeEnv === 'development' && { stack: err.stack }),
  });
};
