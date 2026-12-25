import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

const transporter =
  env.smtpUser && env.smtpPass
    ? nodemailer.createTransport({
        host: env.smtpHost,
        port: env.smtpPort,
        auth: { user: env.smtpUser, pass: env.smtpPass },
      })
    : null;

export async function sendEmailFoundation(to: string, subject: string, text: string) {
  if (!transporter) {
    logger.debug(`[Email Foundation - Dev Log] To: ${to} | Subject: ${subject}`);
    return { delivered: false, simulated: true };
  }
  await transporter.sendMail({
    from: '"MedCare General Hospital" <noreply@medcarehospital.org>',
    to,
    subject,
    text,
  });
  return { delivered: true, simulated: false };
}

// TODO: [INTERN TASK 07] Add scheduled appointment reminder jobs, email templates, and delivery status tracking
