import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { swaggerSpec } from './config/swagger';
import { notFoundHandler, errorHandler } from './middleware/error.middleware';

import authRoutes from './modules/auth/auth.routes';
import branchRoutes from './modules/branches/branches.routes';
import departmentRoutes from './modules/departments/departments.routes';
import doctorRoutes from './modules/doctors/doctors.routes';
import patientRoutes from './modules/patients/patients.routes';
import receptionistRoutes from './modules/receptionists/receptionists.routes';
import scheduleRoutes from './modules/schedules/schedules.routes';
import appointmentRoutes from './modules/appointments/appointments.routes';
import queueRoutes from './modules/queue/queue.routes';
import billingRoutes from './modules/billing/billing.routes';
import aiRoutes from './modules/ai/ai.routes';
import crmRoutes from './modules/crm/crm.routes';

const app = express();

app.use(helmet());
app.use(cors({ origin: env.frontendUrl, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/v1', apiLimiter);

app.get('/api/v1/health', (_req, res) => {
  res.status(200).json({
    success: true,
    service: 'hospital-enterprise-backend',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/branches', branchRoutes);
app.use('/api/v1/departments', departmentRoutes);
app.use('/api/v1/doctors', doctorRoutes);
app.use('/api/v1/patients', patientRoutes);
app.use('/api/v1/receptionists', receptionistRoutes);
app.use('/api/v1/schedules', scheduleRoutes);
app.use('/api/v1/appointments', appointmentRoutes);
app.use('/api/v1/queue', queueRoutes);
app.use('/api/v1/billing', billingRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1', crmRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
