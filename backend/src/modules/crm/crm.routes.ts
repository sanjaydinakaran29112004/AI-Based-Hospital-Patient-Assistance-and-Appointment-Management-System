import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  FAQ,
  KnowledgeBase,
  Notification,
  NotificationPreference,
  Feedback,
  SupportTicket,
  TicketMessage,
  AIConversation,
  AuditLog,
  HospitalSettings,
  WebsiteContent,
} from '../../database/models/support.models';
import { RoleModel, PermissionModel, User, RefreshToken } from '../../database/models/auth.models';
import { Patient, Doctor, Receptionist, Department, HospitalBranch } from '../../database/models/org.models';
import { Appointment, QueueToken, DoctorSchedule } from '../../database/models/clinical.models';
import { Invoice } from '../../database/models/billing.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { ROLE_PERMISSIONS } from '../../common/permissions';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';
import { createAndEmitNotification } from '../../services/notification.service';

const router = Router();

const feedbackCreateSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(2).max(1000),
  category: z.enum(['Doctor Consultation', 'Nursing & Staff', 'Appointment & Queue', 'Billing', 'Facilities', 'General']).optional().default('General'),
  doctor: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  appointment: z.string().optional().nullable(),
  branch: z.string().optional().nullable(),
});

const ALLOWED_ATTACHMENT_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain'];

const ticketCreateSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  description: z.string().trim().max(4000).optional(),
  category: z.enum(['Appointment', 'Billing', 'Account', 'Technical', 'General']).optional().default('General'),
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).optional().default('Medium'),
  branch: z.string().optional().nullable(),
  message: z.string().trim().max(4000).optional(),
  attachment: z
    .object({
      filename: z.string().trim().min(1).max(160),
      mimeType: z.string(),
      size: z.number().int().min(1).max(2 * 1024 * 1024),
      dataUrl: z.string().min(1),
    })
    .optional()
    .nullable(),
});

const settingsUpdateSchema = z.object({
  hospitalName: z.string().trim().min(2).max(120).optional(),
  supportEmail: z.string().email().optional(),
  emergencyPhone: z.string().trim().min(3).max(40).optional(),
  defaultSlotDurationMinutes: z.coerce.number().int().refine((v) => [15, 20, 30, 45, 60].includes(v)).optional(),
  maxDailyBookingsPerPatient: z.coerce.number().int().min(1).max(20).optional(),
  retentionDays: z.coerce.number().int().min(30).max(3650).optional(),
});

// --- FAQs ---
router.get('/faqs', asyncHandler(async (req, res) => {
  const filter: any = req.query.includeInactive === 'true' ? {} : { isActive: true };
  if (req.query.branch) {
    filter.$or = [{ branch: null }, { branch: { $exists: false } }, { branch: req.query.branch }];
  } else if (req.query.scope !== 'all') {
    filter.$or = [{ branch: null }, { branch: { $exists: false } }];
  }
  const faqs = await FAQ.find(filter).populate('branch', 'name code').sort({ displayOrder: 1, createdAt: -1 });
  res.status(200).json({ success: true, data: faqs });
}));
router.post('/faqs', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res) => {
  const branch = req.user!.role === 'hospital_admin' ? getBranchScope(req.user) : (req.body.branch || null);
  const faq = await FAQ.create({ ...req.body, branch });
  res.status(201).json({ success: true, data: faq });
}));
router.delete('/faqs/:id', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res, next) => {
  const existing = await FAQ.findById(req.params.id);
  if (!existing) return next(new AppError('FAQ not found.', 404));
  if (req.user!.role === 'hospital_admin' && existing.branch?.toString() !== getBranchScope(req.user)) {
    return next(new AppError('Forbidden: hospital admins can only delete FAQs belonging to their branch.', 403));
  }
  await FAQ.findByIdAndDelete(req.params.id);
  res.status(200).json({ success: true, message: 'FAQ deleted' });
}));

// --- Knowledge Base ---
router.get('/knowledge-base', asyncHandler(async (req, res) => {
  const filter: any = { isActive: true };
  if (req.query.branch) {
    filter.$or = [{ branch: null }, { branch: { $exists: false } }, { branch: req.query.branch }];
  } else if (req.query.scope !== 'all') {
    filter.$or = [{ branch: null }, { branch: { $exists: false } }];
  }
  const items = await KnowledgeBase.find(filter).populate('branch', 'name code').sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: items });
}));
router.post('/knowledge-base', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res) => {
  const branch = req.user!.role === 'hospital_admin' ? getBranchScope(req.user) : (req.body.branch || null);
  const item = await KnowledgeBase.create({ ...req.body, branch });
  res.status(201).json({ success: true, data: item });
}));
router.delete('/knowledge-base/:id', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res, next) => {
  const existing = await KnowledgeBase.findById(req.params.id);
  if (!existing) return next(new AppError('Knowledge base entry not found.', 404));
  if (req.user!.role === 'hospital_admin' && existing.branch?.toString() !== getBranchScope(req.user)) {
    return next(new AppError('Forbidden: hospital admins can only delete entries belonging to their branch.', 403));
  }
  await KnowledgeBase.findByIdAndDelete(req.params.id);
  res.status(200).json({ success: true, message: 'Knowledge base entry deleted' });
}));

// --- Notifications ---
router.get('/notifications', protect, asyncHandler(async (req: AuthRequest, res) => {
  const filter: any = { user: req.user!._id };
  if (req.query.unreadOnly === 'true') filter.isRead = false;
  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(50),
    Notification.countDocuments({ user: req.user!._id, isRead: false }),
  ]);
  res.status(200).json({ success: true, unreadCount, data: notifications });
}));
router.patch('/notifications/:id/read', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user!._id },
    { isRead: true },
    { new: true }
  );
  if (!notif) return next(new AppError('Notification not found.', 404));
  res.status(200).json({ success: true, data: notif });
}));
router.patch('/notifications/read-all', protect, asyncHandler(async (req: AuthRequest, res) => {
  await Notification.updateMany({ user: req.user!._id, isRead: false }, { isRead: true });
  res.status(200).json({ success: true, message: 'All notifications marked as read' });
}));
router.delete('/notifications/:id', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const deleted = await Notification.findOneAndDelete({ _id: req.params.id, user: req.user!._id });
  if (!deleted) return next(new AppError('Notification not found.', 404));
  res.status(200).json({ success: true, message: 'Notification deleted' });
}));
router.delete('/notifications', protect, asyncHandler(async (req: AuthRequest, res) => {
  await Notification.deleteMany({ user: req.user!._id });
  res.status(200).json({ success: true, message: 'All notifications cleared' });
}));
router.get('/notifications/preferences', protect, asyncHandler(async (req: AuthRequest, res) => {
  let pref = await NotificationPreference.findOne({ user: req.user!._id });
  if (!pref) pref = await NotificationPreference.create({ user: req.user!._id });
  res.status(200).json({ success: true, data: pref });
}));
router.put('/notifications/preferences', protect, asyncHandler(async (req: AuthRequest, res) => {
  const { emailEnabled, inAppEnabled, appointmentReminders } = req.body;
  const pref = await NotificationPreference.findOneAndUpdate(
    { user: req.user!._id },
    {
      ...(emailEnabled !== undefined && { emailEnabled: Boolean(emailEnabled) }),
      ...(inAppEnabled !== undefined && { inAppEnabled: Boolean(inAppEnabled) }),
      ...(appointmentReminders !== undefined && { appointmentReminders: Boolean(appointmentReminders) }),
    },
    { upsert: true, new: true }
  );
  res.status(200).json({ success: true, data: pref });
}));

// --- Feedback ---
router.get('/feedback/analytics', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res) => {
  const branchId = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
  const match: any = branchId ? { branch: new mongoose.Types.ObjectId(branchId) } : {};

  const [summaryAgg, ratingDist, monthlyTrends, categoryRatings, branchComparison] = await Promise.all([
    Feedback.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalFeedback: { $sum: 1 },
          averageRating: { $avg: '$rating' },
          positiveCount: { $sum: { $cond: [{ $gte: ['$rating', 4] }, 1, 0] } },
          neutralCount: { $sum: { $cond: [{ $eq: ['$rating', 3] }, 1, 0] } },
          negativeCount: { $sum: { $cond: [{ $lte: ['$rating', 2] }, 1, 0] } },
          pendingCount: { $sum: { $cond: [{ $eq: ['$status', 'Pending Review'] }, 1, 0] } },
          reviewedCount: { $sum: { $cond: [{ $in: ['$status', ['Reviewed', 'Approved', 'Resolved']] }, 1, 0] } },
        },
      },
    ]),
    Feedback.aggregate([
      { $match: match },
      { $group: { _id: '$rating', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, rating: { $concat: [{ $toString: '$_id' }, ' ★'] }, count: 1 } },
    ]),
    Feedback.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
          count: { $sum: 1 },
          avgRating: { $avg: '$rating' },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, period: '$_id', count: 1, avgRating: { $round: ['$avgRating', 2] } } },
    ]),
    Feedback.aggregate([
      { $match: match },
      { $group: { _id: '$category', count: { $sum: 1 }, avgRating: { $avg: '$rating' } } },
      { $project: { _id: 0, name: '$_id', count: 1, avgRating: { $round: ['$avgRating', 2] } } },
    ]),
    req.user!.role === 'super_admin' && !branchId
      ? Feedback.aggregate([
          { $match: { branch: { $ne: null } } },
          { $group: { _id: '$branch', count: { $sum: 1 }, avgRating: { $avg: '$rating' } } },
          { $lookup: { from: 'hospitalbranches', localField: '_id', foreignField: '_id', as: 'b' } },
          { $unwind: '$b' },
          { $project: { _id: 0, name: '$b.code', count: 1, avgRating: { $round: ['$avgRating', 2] } } },
        ])
      : Promise.resolve([]),
  ]);

  const s = summaryAgg[0] || {
    totalFeedback: 0,
    averageRating: 0,
    positiveCount: 0,
    neutralCount: 0,
    negativeCount: 0,
    pendingCount: 0,
    reviewedCount: 0,
  };

  res.status(200).json({
    success: true,
    data: {
      totalFeedback: s.totalFeedback,
      averageRating: Math.round((s.averageRating || 0) * 10) / 10,
      positiveCount: s.positiveCount,
      negativeCount: s.negativeCount,
      pendingCount: s.pendingCount,
      reviewedCount: s.reviewedCount,
      ratingDistribution: ratingDist,
      monthlyTrends,
      categoryRatings,
      branchComparison,
      sentimentBreakdown: [
        { name: 'Positive (4-5★)', value: s.positiveCount },
        { name: 'Neutral (3★)', value: s.neutralCount },
        { name: 'Negative (1-2★)', value: s.negativeCount },
      ].filter((x) => x.value > 0),
    },
  });
}));

router.get('/feedback', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const filter: any = {};
  if (req.user!.role === 'patient') {
    const p = await Patient.findOne({ user: req.user!._id });
    filter.patient = p ? p._id : null;
  } else if (req.user!.role === 'hospital_admin') {
    filter.branch = getBranchScope(req.user);
  } else if (req.user!.role === 'super_admin') {
    if (req.query.branch) filter.branch = req.query.branch;
  } else {
    return next(new AppError('Forbidden: insufficient privileges to view feedback.', 403));
  }

  if (req.query.rating && req.query.rating !== 'All') filter.rating = Number(req.query.rating);
  if (req.query.category && req.query.category !== 'All') filter.category = req.query.category;
  if (req.query.status && req.query.status !== 'All') filter.status = req.query.status;

  const sortMode = String(req.query.sort || 'newest');
  const sortObj: any =
    sortMode === 'oldest'
      ? { createdAt: 1 }
      : sortMode === 'highest'
      ? { rating: -1, createdAt: -1 }
      : sortMode === 'lowest'
      ? { rating: 1, createdAt: -1 }
      : { createdAt: -1 };

  let items = await Feedback.find(filter)
    .populate({ path: 'patient', populate: { path: 'user', select: 'name' } })
    .populate('branch', 'name code')
    .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
    .populate('department', 'name')
    .populate('appointment', 'appointmentRefId appointmentDate')
    .sort(sortObj);

  const search = String(req.query.search || '').trim().toLowerCase();
  if (search) {
    items = items.filter(
      (it: any) =>
        it.comment?.toLowerCase().includes(search) ||
        it.patient?.user?.name?.toLowerCase().includes(search) ||
        it.category?.toLowerCase().includes(search)
    );
  }

  res.status(200).json({ success: true, data: items });
}));

router.post('/feedback', protect, authorizeRoles('patient'), validateBody(feedbackCreateSchema), asyncHandler(async (req: AuthRequest, res, next) => {
  const patient = await Patient.findOne({ user: req.user!._id });
  if (!patient) return next(new AppError('Patient profile not found.', 404));
  const { rating, comment, category, doctor, department, appointment, branch } = req.body;

  let resolvedBranch: any = branch || patient.primaryBranch || null;
  let resolvedDoctor: any = doctor || null;
  let resolvedDepartment: any = department || null;

  if (appointment) {
    const apt = await Appointment.findOne({ _id: appointment, patient: patient._id });
    if (apt) {
      resolvedBranch = apt.branch || resolvedBranch;
      resolvedDoctor = resolvedDoctor || apt.doctor;
      resolvedDepartment = resolvedDepartment || apt.department;
    }
  } else if (doctor) {
    const doc = await Doctor.findById(doctor).select('branch department');
    if (doc) {
      resolvedBranch = doc.branch || resolvedBranch;
      resolvedDepartment = resolvedDepartment || doc.department;
    }
  }

  const item = await Feedback.create({
    rating,
    comment,
    category,
    ...(appointment && { appointment }),
    ...(resolvedDoctor && { doctor: resolvedDoctor }),
    ...(resolvedDepartment && { department: resolvedDepartment }),
    ...(resolvedBranch && { branch: resolvedBranch }),
    patient: patient._id,
    moderationHistory: [
      {
        action: 'Feedback Submitted',
        by: req.user!._id,
        byName: req.user!.name,
        note: `Rating: ${rating}/5, Category: ${category}`,
      },
    ],
  });
  res.status(201).json({ success: true, message: 'Feedback submitted', data: item });
}));

router.patch('/feedback/:id/status', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res, next) => {
  const status = req.body.status ? String(req.body.status) : '';
  const allowedStatuses = ['Pending Review', 'Reviewed', 'Approved', 'Resolved', 'Hidden', 'Archived'];
  if (status && !allowedStatuses.includes(status)) {
    return next(new AppError('Invalid feedback status.', 400));
  }
  const fb: any = await Feedback.findById(req.params.id).populate('patient');
  if (!fb) return next(new AppError('Feedback not found.', 404));
  if (req.user!.role === 'hospital_admin') {
    const branchScope = getBranchScope(req.user);
    if (!fb.branch || fb.branch.toString() !== branchScope) {
      return next(new AppError('Forbidden: feedback belongs to another branch.', 403));
    }
  }

  const notes: string[] = [];
  if (status && status !== fb.status) {
    notes.push(`Status: ${fb.status} → ${status}`);
    fb.status = status;
    if (status === 'Hidden') fb.isPublic = false;
    else if (status === 'Approved') fb.isPublic = true;
  }
  if (req.body.isPublic !== undefined) {
    fb.isPublic = Boolean(req.body.isPublic);
    notes.push(`Public display: ${fb.isPublic ? 'Visible' : 'Hidden'}`);
  }
  if (req.body.adminReply !== undefined) {
    fb.adminReply = String(req.body.adminReply || '').trim();
    if (fb.adminReply) notes.push('Admin reply recorded');
  }
  if (req.body.correctiveAction !== undefined) {
    fb.correctiveAction = String(req.body.correctiveAction || '').trim();
    if (fb.correctiveAction) notes.push('Corrective action recorded');
  }

  if (notes.length > 0) {
    fb.moderationHistory.push({
      action: 'Feedback Moderated',
      by: req.user!._id,
      byName: req.user!.name,
      note: notes.join(' • '),
    });
  }

  await fb.save();

  if (fb.patient?.user && (req.body.adminReply || status === 'Resolved')) {
    await createAndEmitNotification({
      userId: fb.patient.user.toString(),
      title: status === 'Resolved' ? 'Your Feedback Has Been Resolved' : 'Hospital Response to Your Feedback',
      message: fb.adminReply || `Thank you for your feedback. Status updated to ${fb.status}.`,
      type: 'system',
      entityType: 'Feedback',
      entityId: fb._id.toString(),
    });
  }

  res.status(200).json({ success: true, message: 'Feedback updated', data: fb });
}));

// --- Support Tickets ---
router.get('/tickets/analytics', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res) => {
  const branchId = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
  const match: any = branchId ? { branch: new mongoose.Types.ObjectId(branchId) } : {};

  const [statusCounts, byCategory, monthlyTrends, resolvedDocs] = await Promise.all([
    SupportTicket.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    SupportTicket.aggregate([{ $match: match }, { $group: { _id: '$category', count: { $sum: 1 } } }, { $project: { _id: 0, name: '$_id', count: 1 } }]),
    SupportTicket.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
          created: { $sum: 1 },
          resolved: { $sum: { $cond: [{ $in: ['$status', ['Resolved', 'Closed']] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, period: '$_id', created: 1, resolved: 1 } },
    ]),
    SupportTicket.find({ ...match, resolvedAt: { $ne: null } }).select('createdAt resolvedAt').lean(),
  ]);

  const countMap: Record<string, number> = {};
  let totalTickets = 0;
  for (const row of statusCounts) {
    countMap[row._id] = row.count;
    totalTickets += row.count;
  }

  let avgResolutionHours = 0;
  if (resolvedDocs.length > 0) {
    const totalMs = resolvedDocs.reduce((sum: number, d: any) => sum + Math.max(0, new Date(d.resolvedAt).getTime() - new Date(d.createdAt).getTime()), 0);
    avgResolutionHours = Math.round((totalMs / resolvedDocs.length / (1000 * 60 * 60)) * 10) / 10;
  }

  res.status(200).json({
    success: true,
    data: {
      totalTickets,
      openTickets: countMap['Open'] || 0,
      inProgressTickets: countMap['In Progress'] || 0,
      pendingTickets: countMap['Pending'] || 0,
      resolvedTickets: countMap['Resolved'] || 0,
      closedTickets: countMap['Closed'] || 0,
      avgResolutionHours,
      byCategory,
      monthlyTrends,
    },
  });
}));

router.get('/tickets/staff', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res) => {
  const branchId = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
  const filter: any = { isActive: true, role: { $in: ['hospital_admin', 'receptionist', 'super_admin'] } };
  if (req.user!.role === 'hospital_admin') {
    filter.role = { $in: ['hospital_admin', 'receptionist'] };
    filter.assignedBranch = branchId;
  } else if (branchId) {
    filter.$or = [{ assignedBranch: branchId }, { role: 'super_admin' }];
  }
  const staff = await User.find(filter).select('name email role assignedBranch').sort({ name: 1 });
  res.status(200).json({ success: true, data: staff });
}));

router.get('/tickets', protect, asyncHandler(async (req: AuthRequest, res) => {
  const filter: any = {};
  if (['patient', 'doctor', 'receptionist'].includes(req.user!.role)) {
    filter.user = req.user!._id;
  } else if (req.user!.role === 'hospital_admin') {
    filter.branch = getBranchScope(req.user);
  } else if (req.user!.role === 'super_admin') {
    if (req.query.branch) filter.branch = req.query.branch;
  }

  if (req.query.category && req.query.category !== 'All') filter.category = req.query.category;
  if (req.query.priority && req.query.priority !== 'All') filter.priority = req.query.priority;
  if (req.query.status && req.query.status !== 'All') filter.status = req.query.status;

  const tickets = await SupportTicket.find(filter)
    .populate('user', 'name email role')
    .populate('branch', 'name code')
    .populate('assignedTo', 'name email role')
    .sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: tickets });
}));

router.post('/tickets', protect, authorizeRoles('patient', 'doctor', 'receptionist', 'hospital_admin', 'super_admin'), validateBody(ticketCreateSchema), asyncHandler(async (req: AuthRequest, res, next) => {
  const { subject, description, category, priority, branch, message, attachment } = req.body;

  if (attachment) {
    if (!ALLOWED_ATTACHMENT_MIMES.includes(attachment.mimeType)) {
      return next(new AppError('Unsupported attachment file type. Allowed: PNG, JPG, WEBP, PDF, TXT.', 400));
    }
    if (!attachment.dataUrl.startsWith(`data:${attachment.mimeType};base64,`)) {
      return next(new AppError('Invalid attachment encoding.', 400));
    }
  }

  let effectiveBranch: any = null;
  if (['hospital_admin', 'doctor', 'receptionist'].includes(req.user!.role)) {
    effectiveBranch = getBranchScope(req.user);
  } else if (req.user!.role === 'patient') {
    if (branch) {
      effectiveBranch = branch;
    } else {
      const pat = await Patient.findOne({ user: req.user!._id }).select('primaryBranch');
      effectiveBranch = pat?.primaryBranch || null;
    }
  } else {
    effectiveBranch = branch || null;
  }

  const bodyText = (description || message || '').trim();
  const ticket = await SupportTicket.create({
    subject,
    description: bodyText,
    category,
    priority,
    branch: effectiveBranch || undefined,
    user: req.user!._id,
    ...(attachment && { attachment }),
    history: [
      {
        action: 'Ticket Created',
        by: req.user!._id,
        byName: req.user!.name,
        note: `Priority: ${priority}, Category: ${category}`,
      },
    ],
  });

  if (bodyText) {
    await TicketMessage.create({ ticket: ticket._id, sender: req.user!._id, message: bodyText });
  }

  await createAndEmitNotification({
    userId: req.user!._id.toString(),
    title: `Support Ticket Created (${ticket.ticketRef})`,
    message: `Your support ticket "${ticket.subject}" has been logged with ${priority} priority.`,
    type: 'ticket',
    entityType: 'SupportTicket',
    entityId: ticket._id.toString(),
  });

  res.status(201).json({ success: true, message: 'Support ticket created', data: ticket });
}));

router.get('/tickets/:id', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const ticket = await SupportTicket.findById(req.params.id)
    .populate('user', 'name email role')
    .populate('branch', 'name code')
    .populate('assignedTo', 'name email role');
  if (!ticket) return next(new AppError('Support ticket not found.', 404));

  if (['patient', 'doctor', 'receptionist'].includes(req.user!.role) && ticket.user._id.toString() !== req.user!._id.toString()) {
    return next(new AppError('Forbidden: you can only view your own tickets.', 403));
  }
  if (req.user!.role === 'hospital_admin') {
    if (!ticket.branch || ticket.branch._id.toString() !== getBranchScope(req.user)) {
      return next(new AppError('Forbidden: ticket belongs to another branch.', 403));
    }
  }
  const messages = await TicketMessage.find({ ticket: ticket._id }).populate('sender', 'name role').sort({ createdAt: 1 });
  res.status(200).json({ success: true, data: { ...ticket.toObject(), messages } });
}));

router.post('/tickets/:id/reply', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const msgText = String(req.body.message || '').trim();
  if (!msgText) return next(new AppError('Reply message is required.', 400));
  const ticket = await SupportTicket.findById(req.params.id);
  if (!ticket) return next(new AppError('Support ticket not found.', 404));

  if (['patient', 'doctor', 'receptionist'].includes(req.user!.role) && ticket.user.toString() !== req.user!._id.toString()) {
    return next(new AppError('Forbidden.', 403));
  }
  if (req.user!.role === 'hospital_admin') {
    if (!ticket.branch || ticket.branch.toString() !== getBranchScope(req.user)) {
      return next(new AppError('Forbidden: ticket belongs to another branch.', 403));
    }
  }

  const reply = await TicketMessage.create({ ticket: ticket._id, sender: req.user!._id, message: msgText });
  ticket.history.push({
    action: 'Reply Added',
    by: req.user!._id,
    byName: req.user!.name,
    note: msgText.slice(0, 140),
  });
  await ticket.save();

  if (ticket.user.toString() !== req.user!._id.toString()) {
    await createAndEmitNotification({
      userId: ticket.user.toString(),
      title: `New Reply on ${ticket.ticketRef}`,
      message: `${req.user!.name} replied to "${ticket.subject}".`,
      type: 'ticket',
      entityType: 'SupportTicket',
      entityId: ticket._id.toString(),
    });
  }

  res.status(201).json({ success: true, data: reply });
}));

router.patch('/tickets/:id/status', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res, next) => {
  const status = req.body.status ? String(req.body.status) : '';
  if (status && !['Open', 'In Progress', 'Pending', 'Resolved', 'Closed'].includes(status)) {
    return next(new AppError('Invalid ticket status.', 400));
  }
  const ticket = await SupportTicket.findById(req.params.id);
  if (!ticket) return next(new AppError('Support ticket not found.', 404));
  if (req.user!.role === 'hospital_admin') {
    if (!ticket.branch || ticket.branch.toString() !== getBranchScope(req.user)) {
      return next(new AppError('Forbidden: ticket belongs to another branch.', 403));
    }
  }

  const changes: string[] = [];
  const prevStatus = ticket.status;
  if (status && status !== ticket.status) {
    ticket.status = status as any;
    changes.push(`Status: ${prevStatus} → ${status}`);
    if (status === 'Resolved' && !ticket.resolvedAt) {
      ticket.resolvedAt = new Date();
    }
  }
  if (req.body.assignedTo !== undefined) {
    if (req.body.assignedTo) {
      const assignee = await User.findById(req.body.assignedTo).select('name role assignedBranch isActive');
      if (!assignee || !assignee.isActive) {
        return next(new AppError('Selected support staff member not found or inactive.', 400));
      }
      if (req.user!.role === 'hospital_admin' && assignee.assignedBranch?.toString() !== getBranchScope(req.user)) {
        return next(new AppError('Forbidden: cannot assign staff from another branch.', 403));
      }
      ticket.assignedTo = assignee._id;
      changes.push(`Assigned to ${assignee.name}`);
    } else {
      ticket.assignedTo = null;
      changes.push('Unassigned');
    }
  }
  if (req.body.resolutionNotes !== undefined) {
    ticket.resolutionNotes = String(req.body.resolutionNotes || '').trim();
    if (ticket.resolutionNotes) changes.push('Resolution notes updated');
  }

  if (changes.length > 0) {
    ticket.history.push({
      action: 'Ticket Updated',
      by: req.user!._id,
      byName: req.user!.name,
      note: changes.join(' • '),
    });
  }

  await ticket.save();

  if (status && status !== prevStatus) {
    await createAndEmitNotification({
      userId: ticket.user.toString(),
      title: status === 'Resolved' ? `Ticket Resolved (${ticket.ticketRef})` : `Ticket Status Updated (${ticket.ticketRef})`,
      message: `Ticket "${ticket.subject}" is now ${status}.${ticket.resolutionNotes ? ` Note: ${ticket.resolutionNotes}` : ''}`,
      type: 'ticket',
      entityType: 'SupportTicket',
      entityId: ticket._id.toString(),
    });
  }

  const populated = await SupportTicket.findById(ticket._id)
    .populate('user', 'name email role')
    .populate('branch', 'name code')
    .populate('assignedTo', 'name email role');
  res.status(200).json({ success: true, message: 'Ticket updated', data: populated });
}));

// --- Audit Logs, Roles, Settings, Website Content ---
router.get('/audit-logs', protect, authorizeRoles('super_admin'), asyncHandler(async (req, res) => {
  const filter: any = {};
  if (req.query.branch) filter.branch = req.query.branch;
  const logs = await AuditLog.find(filter).populate('actor', 'name email role').populate('branch', 'name code').sort({ createdAt: -1 }).limit(100);
  res.status(200).json({ success: true, data: logs });
}));
router.get('/roles', protect, authorizeRoles('super_admin'), asyncHandler(async (_req, res) => {
  const [roles, permissions] = await Promise.all([RoleModel.find(), PermissionModel.find()]);
  res.status(200).json({ success: true, data: { roles, permissions } });
}));
router.get('/users', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res) => {
  const branch = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
  const filter: any = {};
  if (branch) filter.assignedBranch = branch;
  if (req.user!.role === 'hospital_admin') filter.role = { $ne: 'super_admin' };
  const [users, docLinks, patLinks, recLinks] = await Promise.all([
    User.find(filter).populate('assignedBranch', 'name code').sort({ createdAt: -1 }).limit(100),
    Doctor.find().select('user').lean(),
    Patient.find().select('user').lean(),
    Receptionist.find().select('user').lean(),
  ]);
  const docSet = new Set(docLinks.map((d: any) => d.user.toString()));
  const patSet = new Set(patLinks.map((p: any) => p.user.toString()));
  const recSet = new Set(recLinks.map((r: any) => r.user.toString()));

  const enriched = users.map((u: any) => {
    const obj = u.toObject();
    const uid = u._id.toString();
    if (u.role === 'doctor') obj.profileCompleted = docSet.has(uid);
    else if (u.role === 'patient') obj.profileCompleted = patSet.has(uid);
    else if (u.role === 'receptionist') obj.profileCompleted = recSet.has(uid);
    else if (u.role === 'hospital_admin') obj.profileCompleted = Boolean(u.assignedBranch);
    else obj.profileCompleted = true;
    return obj;
  });

  res.status(200).json({ success: true, data: enriched });
}));

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(['super_admin', 'hospital_admin', 'doctor', 'receptionist', 'patient']),
  assignedBranch: z.string().optional().nullable(),
  phone: z.string().trim().max(30).optional().default(''),
  permissions: z.array(z.string()).optional(),
  // Doctor profile fields
  department: z.string().optional(),
  specialization: z.string().trim().max(120).optional(),
  qualification: z.string().trim().max(120).optional(),
  experienceYears: z.coerce.number().int().min(0).max(70).optional(),
  consultationFee: z.coerce.number().min(0).max(10000).optional(),
  roomNumber: z.string().trim().max(40).optional(),
  bio: z.string().trim().max(1000).optional(),
  // Receptionist profile fields
  deskNumber: z.string().trim().max(60).optional(),
  shift: z.enum(['Morning', 'Evening', 'Night']).optional(),
  // Patient profile fields
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).optional(),
  address: z.string().trim().max(300).optional(),
  allergies: z.string().trim().max(300).optional(),
  dateOfBirth: z.string().optional().nullable(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  role: z.enum(['super_admin', 'hospital_admin', 'doctor', 'receptionist', 'patient']).optional(),
  assignedBranch: z.string().optional().nullable(),
  permissions: z.array(z.string()).optional(),
});

router.post('/users', protect, authorizeRoles('super_admin', 'hospital_admin'), validateBody(createUserSchema), asyncHandler(async (req: AuthRequest, res, next) => {
  const {
    name,
    email,
    password,
    role,
    assignedBranch,
    phone,
    permissions,
    department,
    specialization,
    qualification,
    experienceYears,
    consultationFee,
    roomNumber,
    bio,
    deskNumber,
    shift,
    gender,
    bloodGroup,
    address,
    allergies,
    dateOfBirth,
  } = req.body;

  if (req.user!.role === 'hospital_admin' && role === 'super_admin') {
    return next(new AppError('Forbidden: hospital admins cannot create super_admin accounts.', 403));
  }

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) return next(new AppError('A user with this email already exists.', 409));

  const effectiveBranch =
    role === 'super_admin'
      ? null
      : req.user!.role === 'hospital_admin'
      ? getBranchScope(req.user)
      : (assignedBranch || null);

  // Upfront validation before creating any records so no orphaned User is ever created
  if (['hospital_admin', 'doctor', 'receptionist'].includes(role) && !effectiveBranch) {
    return next(new AppError(`Hospital branch is required for ${role.replace('_', ' ')} accounts.`, 400));
  }

  if (effectiveBranch) {
    const branchExists = await HospitalBranch.findById(effectiveBranch);
    if (!branchExists) return next(new AppError('Selected hospital branch was not found.', 400));
  }

  if (role === 'doctor') {
    if (!department) return next(new AppError('Department is required for doctor accounts.', 400));
    if (!specialization || specialization.trim().length < 2) {
      return next(new AppError('Specialization is required for doctor accounts.', 400));
    }
    if (!qualification || qualification.trim().length < 2) {
      return next(new AppError('Qualification is required for doctor accounts.', 400));
    }
    const deptExists = await Department.findById(department);
    if (!deptExists) return next(new AppError('Selected department was not found.', 400));
  }

  let createdUser: any = null;
  let createdProfile: any = null;

  try {
    createdUser = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role,
      assignedBranch: effectiveBranch,
      phone,
      permissions: permissions?.length ? permissions : ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS],
    });

    if (role === 'doctor') {
      createdProfile = await Doctor.create({
        user: createdUser._id,
        branch: effectiveBranch,
        department,
        specialization: specialization.trim(),
        qualification: qualification.trim(),
        experienceYears: experienceYears ?? 5,
        consultationFee: consultationFee ?? 90,
        roomNumber: roomNumber?.trim() || 'Room 201',
        bio: bio?.trim() || '',
      });

      const defaultDays = [1, 2, 3, 4, 5].map((dayOfWeek) => ({
        doctor: createdProfile._id,
        branch: effectiveBranch,
        dayOfWeek,
        startTime: '09:00',
        endTime: '17:00',
        breakStart: '13:00',
        breakEnd: '14:00',
        slotDurationMinutes: 30,
      }));
      await DoctorSchedule.insertMany(defaultDays);
    } else if (role === 'patient') {
      createdProfile = await Patient.create({
        user: createdUser._id,
        ...(effectiveBranch && { primaryBranch: effectiveBranch }),
        gender: gender || 'Prefer not to say',
        bloodGroup: bloodGroup || 'Unknown',
        address: address || '',
        allergies: allergies || 'None reported',
        ...(dateOfBirth && { dateOfBirth: new Date(dateOfBirth) }),
      });
    } else if (role === 'receptionist') {
      createdProfile = await Receptionist.create({
        user: createdUser._id,
        branch: effectiveBranch,
        deskNumber: deskNumber?.trim() || 'Front Desk 1',
        shift: shift || 'Morning',
      });
    }
  } catch (err) {
    // Compensating rollback to prevent orphaned records
    if (createdProfile && role === 'doctor') {
      await DoctorSchedule.deleteMany({ doctor: createdProfile._id });
      await Doctor.findByIdAndDelete(createdProfile._id);
    } else if (createdProfile && role === 'patient') {
      await Patient.findByIdAndDelete(createdProfile._id);
    } else if (createdProfile && role === 'receptionist') {
      await Receptionist.findByIdAndDelete(createdProfile._id);
    }
    if (createdUser) {
      await User.findByIdAndDelete(createdUser._id);
    }
    throw err;
  }

  await AuditLog.create({
    actor: req.user!._id,
    actorRole: req.user!.role,
    action: 'USER_CREATED',
    targetModel: 'User',
    targetId: createdUser._id.toString(),
    branch: effectiveBranch,
    details: `Created ${role} user ${createdUser.email}${createdProfile ? ` with linked profile ${createdProfile._id}` : ''}`,
  });

  const populatedUser = await User.findById(createdUser._id).populate('assignedBranch', 'name code');
  res.status(201).json({ success: true, data: populatedUser, profile: createdProfile });
}));

const completeProfileSchema = z.object({
  assignedBranch: z.string().optional().nullable(),
  department: z.string().optional(),
  specialization: z.string().trim().max(120).optional(),
  qualification: z.string().trim().max(120).optional(),
  experienceYears: z.coerce.number().int().min(0).max(70).optional(),
  consultationFee: z.coerce.number().min(0).max(10000).optional(),
  roomNumber: z.string().trim().max(40).optional(),
  deskNumber: z.string().trim().max(60).optional(),
  shift: z.enum(['Morning', 'Evening', 'Night']).optional(),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).optional(),
});

router.post('/users/:id/complete-profile', protect, authorizeRoles('super_admin', 'hospital_admin'), validateBody(completeProfileSchema), asyncHandler(async (req: AuthRequest, res, next) => {
  const target = await User.findById(req.params.id);
  if (!target) return next(new AppError('User not found.', 404));

  const effectiveBranch =
    req.user!.role === 'hospital_admin'
      ? getBranchScope(req.user)
      : (req.body.assignedBranch || target.assignedBranch?.toString() || null);

  if (req.user!.role === 'hospital_admin' && target.role === 'super_admin') {
    return next(new AppError('Forbidden.', 403));
  }

  let profile: any = null;
  if (target.role === 'doctor') {
    const existingDoc = await Doctor.findOne({ user: target._id });
    if (existingDoc) return next(new AppError('Doctor profile already exists for this user.', 409));

    const { department, specialization, qualification, experienceYears, consultationFee, roomNumber } = req.body;
    if (!effectiveBranch) return next(new AppError('Hospital branch is required for doctor profile.', 400));
    if (!department || !specialization?.trim() || !qualification?.trim()) {
      return next(new AppError('Department, specialization, and qualification are required.', 400));
    }
    const [branchDoc, deptDoc] = await Promise.all([HospitalBranch.findById(effectiveBranch), Department.findById(department)]);
    if (!branchDoc || !deptDoc) return next(new AppError('Valid branch and department are required.', 400));

    target.assignedBranch = branchDoc._id;
    await target.save({ validateBeforeSave: false });

    profile = await Doctor.create({
      user: target._id,
      branch: branchDoc._id,
      department: deptDoc._id,
      specialization: specialization.trim(),
      qualification: qualification.trim(),
      experienceYears: experienceYears ?? 5,
      consultationFee: consultationFee ?? 90,
      roomNumber: roomNumber?.trim() || 'Room 201',
      isActive: target.isActive,
      isAvailable: target.isActive,
    });

    const defaultDays = [1, 2, 3, 4, 5].map((dayOfWeek) => ({
      doctor: profile._id,
      branch: branchDoc._id,
      dayOfWeek,
      startTime: '09:00',
      endTime: '17:00',
      breakStart: '13:00',
      breakEnd: '14:00',
      slotDurationMinutes: 30,
    }));
    await DoctorSchedule.insertMany(defaultDays);
  } else if (target.role === 'receptionist') {
    const existingRec = await Receptionist.findOne({ user: target._id });
    if (existingRec) return next(new AppError('Receptionist profile already exists for this user.', 409));
    if (!effectiveBranch) return next(new AppError('Hospital branch is required.', 400));
    target.assignedBranch = effectiveBranch;
    await target.save({ validateBeforeSave: false });
    profile = await Receptionist.create({
      user: target._id,
      branch: effectiveBranch,
      deskNumber: req.body.deskNumber || 'Front Desk 1',
      shift: req.body.shift || 'Morning',
      isActive: target.isActive,
    });
  } else if (target.role === 'patient') {
    const existingPat = await Patient.findOne({ user: target._id });
    if (existingPat) return next(new AppError('Patient profile already exists for this user.', 409));
    profile = await Patient.create({
      user: target._id,
      ...(effectiveBranch && { primaryBranch: effectiveBranch }),
      gender: req.body.gender || 'Prefer not to say',
      bloodGroup: req.body.bloodGroup || 'Unknown',
    });
  }

  await AuditLog.create({
    actor: req.user!._id,
    actorRole: req.user!.role,
    action: 'USER_PROFILE_COMPLETED',
    targetModel: 'User',
    targetId: target._id.toString(),
    branch: effectiveBranch,
    details: `Completed ${target.role} profile for ${target.email}`,
  });

  res.status(201).json({ success: true, message: 'Role profile completed successfully', data: profile });
}));

router.put('/users/:id', protect, authorizeRoles('super_admin', 'hospital_admin'), validateBody(updateUserSchema), asyncHandler(async (req: AuthRequest, res, next) => {
  const target = await User.findById(req.params.id);
  if (!target) return next(new AppError('User not found.', 404));
  if (req.user!.role === 'hospital_admin') {
    const branchScope = getBranchScope(req.user);
    if (target.role === 'super_admin' || target.assignedBranch?.toString() !== branchScope) {
      return next(new AppError('Forbidden: cannot modify users outside your branch.', 403));
    }
    if (req.body.role === 'super_admin') {
      return next(new AppError('Forbidden: cannot elevate user to super_admin.', 403));
    }
  }
  const { name, phone, role, assignedBranch, permissions } = req.body;
  if (name) target.name = name;
  if (phone !== undefined) target.phone = phone;
  if (role && req.user!.role === 'super_admin') target.role = role;
  if (assignedBranch !== undefined && req.user!.role === 'super_admin') {
    target.assignedBranch = assignedBranch;
    if (target.role === 'doctor' && assignedBranch) {
      await Doctor.updateOne({ user: target._id }, { branch: assignedBranch });
      await DoctorSchedule.updateMany({ doctor: (await Doctor.findOne({ user: target._id }))?._id }, { branch: assignedBranch });
    } else if (target.role === 'receptionist' && assignedBranch) {
      await Receptionist.updateOne({ user: target._id }, { branch: assignedBranch });
    } else if (target.role === 'patient') {
      await Patient.updateOne({ user: target._id }, { primaryBranch: assignedBranch || undefined });
    }
  }
  if (permissions) target.permissions = permissions;
  await target.save();
  const updated = await User.findById(target._id).populate('assignedBranch', 'name code');
  res.status(200).json({ success: true, message: 'User updated', data: updated });
}));

router.patch('/users/:id/toggle-status', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res, next) => {
  const target = await User.findById(req.params.id);
  if (!target) return next(new AppError('User not found.', 404));
  if (target._id.toString() === req.user!._id.toString()) {
    return next(new AppError('Cannot deactivate your own active session account.', 400));
  }
  if (req.user!.role === 'hospital_admin') {
    const branchScope = getBranchScope(req.user);
    if (target.role === 'super_admin' || target.assignedBranch?.toString() !== branchScope) {
      return next(new AppError('Forbidden.', 403));
    }
  }
  target.isActive = !target.isActive;
  await target.save({ validateBeforeSave: false });

  if (target.role === 'doctor') {
    await Doctor.updateOne({ user: target._id }, { isActive: target.isActive, isAvailable: target.isActive });
  } else if (target.role === 'receptionist') {
    await Receptionist.updateOne({ user: target._id }, { isActive: target.isActive });
  }

  if (!target.isActive) {
    await RefreshToken.updateMany({ user: target._id, revokedAt: null }, { revokedAt: new Date() });
  }
  res.status(200).json({ success: true, message: `User ${target.isActive ? 'activated' : 'deactivated'}`, data: target });
}));
router.get('/settings', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (_req, res) => {
  let settings = await HospitalSettings.findOne();
  if (!settings) settings = await HospitalSettings.create({});
  res.status(200).json({ success: true, data: settings });
}));
router.put('/settings', protect, authorizeRoles('super_admin'), validateBody(settingsUpdateSchema), asyncHandler(async (req, res) => {
  let settings = await HospitalSettings.findOne();
  if (!settings) settings = await HospitalSettings.create(req.body);
  else Object.assign(settings, req.body);
  await settings.save();
  res.status(200).json({ success: true, message: 'Hospital settings updated', data: settings });
}));
router.get('/content', asyncHandler(async (_req, res) => {
  const content = await WebsiteContent.find({ isPublished: true });
  res.status(200).json({ success: true, data: content });
}));

// --- Dashboard Stats (All 5 Roles) ---
router.get('/dashboard/stats', protect, asyncHandler(async (req: AuthRequest, res) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const role = req.user!.role;

  if (role === 'super_admin' || role === 'hospital_admin' || role === 'receptionist') {
    const branchId = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
    const aptFilter: any = branchId ? { branch: branchId } : {};
    const docFilter: any = branchId ? { branch: branchId, isActive: true } : { isActive: true };

    const [
      totalPatients,
      activeDoctors,
      activeDepartments,
      totalBranches,
      todayAppointments,
      pendingAppointments,
      confirmedAppointments,
      waitingPatients,
      completedAppointments,
      cancelledAppointments,
      paidInvoices,
      recentAppointments,
    ] = await Promise.all([
      Patient.countDocuments(branchId ? { primaryBranch: branchId } : {}),
      Doctor.countDocuments(docFilter),
      Department.countDocuments(branchId ? { isActive: true, branches: branchId } : { isActive: true }),
      branchId ? Promise.resolve(1) : HospitalBranch.countDocuments({ isActive: true }),
      Appointment.countDocuments({ ...aptFilter, appointmentDate: todayStr }),
      Appointment.countDocuments({ ...aptFilter, status: 'Pending' }),
      Appointment.countDocuments({ ...aptFilter, status: 'Confirmed' }),
      QueueToken.countDocuments({ ...(branchId ? { branch: branchId } : {}), queueDate: todayStr, status: 'Waiting' }),
      Appointment.countDocuments({ ...aptFilter, status: 'Completed' }),
      Appointment.countDocuments({ ...aptFilter, status: 'Cancelled' }),
      Invoice.aggregate([
        {
          $match: {
            paymentStatus: 'Paid',
            ...(branchId ? { branch: new mongoose.Types.ObjectId(branchId) } : {}),
          },
        },
        { $group: { _id: null, totalRevenue: { $sum: '$totalAmount' } } },
      ]),
      Appointment.find(aptFilter)
        .populate({ path: 'patient', populate: { path: 'user', select: 'name' } })
        .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
        .populate('department', 'name')
        .populate('branch', 'name code')
        .sort({ createdAt: -1 })
        .limit(8),
    ]);

    let branchComparison: any[] = [];
    if (role === 'super_admin' && !branchId) {
      const branches = await HospitalBranch.find({ isActive: true }).select('name code city').lean();
      branchComparison = await Promise.all(
        branches.map(async (b: any) => {
          const [bPatients, bDoctors, bApts, bRev] = await Promise.all([
            Patient.countDocuments({ primaryBranch: b._id }),
            Doctor.countDocuments({ branch: b._id, isActive: true }),
            Appointment.countDocuments({ branch: b._id }),
            Invoice.aggregate([
              { $match: { branch: b._id, paymentStatus: 'Paid' } },
              { $group: { _id: null, total: { $sum: '$totalAmount' } } },
            ]),
          ]);
          return {
            branchId: b._id,
            name: b.name,
            code: b.code,
            city: b.city,
            patients: bPatients,
            activeDoctors: bDoctors,
            appointments: bApts,
            revenue: bRev[0]?.total || 0,
          };
        })
      );
    }

    return res.status(200).json({
      success: true,
      role,
      stats: {
        totalPatients,
        activeDoctors,
        activeDepartments,
        totalBranches,
        todayAppointments,
        pendingAppointments,
        confirmedAppointments,
        waitingPatients,
        completedAppointments,
        cancelledAppointments,
        operationalRevenue: paidInvoices[0]?.totalRevenue || 0,
      },
      recentAppointments,
      branchComparison,
    });
  }

  if (role === 'doctor') {
    const doc = await Doctor.findOne({ user: req.user!._id });
    if (!doc) return res.status(200).json({ success: true, role, stats: {}, recentAppointments: [] });

    const [todayAppointments, confirmedAppointments, waitingPatients, completedAppointments, cancelledAppointments, recentAppointments] =
      await Promise.all([
        Appointment.countDocuments({ doctor: doc._id, appointmentDate: todayStr }),
        Appointment.countDocuments({ doctor: doc._id, status: 'Confirmed' }),
        QueueToken.countDocuments({ doctor: doc._id, queueDate: todayStr, status: 'Waiting' }),
        Appointment.countDocuments({ doctor: doc._id, status: 'Completed' }),
        Appointment.countDocuments({ doctor: doc._id, status: 'Cancelled' }),
        Appointment.find({ doctor: doc._id })
          .populate({ path: 'patient', populate: { path: 'user', select: 'name phone' } })
          .populate('department', 'name')
          .sort({ appointmentDate: -1, timeSlot: 1 })
          .limit(8),
      ]);

    return res.status(200).json({
      success: true,
      role,
      stats: {
        todayAppointments,
        confirmedAppointments,
        waitingPatients,
        completedAppointments,
        cancelledAppointments,
      },
      recentAppointments,
    });
  }

  // Patient
  const pat = await Patient.findOne({ user: req.user!._id });
  if (!pat) return res.status(200).json({ success: true, role, stats: {}, recentAppointments: [] });

  const [upcomingAppointments, completedAppointments, unreadNotifications, recentAppointments] = await Promise.all([
    Appointment.countDocuments({
      patient: pat._id,
      appointmentDate: { $gte: todayStr },
      status: { $in: ['Pending', 'Confirmed', 'Checked In', 'Waiting'] },
    }),
    Appointment.countDocuments({ patient: pat._id, status: 'Completed' }),
    Notification.countDocuments({ user: req.user!._id, isRead: false }),
    Appointment.find({ patient: pat._id })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .populate('department', 'name')
      .populate('branch', 'name')
      .sort({ appointmentDate: -1, timeSlot: 1 })
      .limit(6),
  ]);

    res.status(200).json({
      success: true,
      role,
      stats: { upcomingAppointments, completedAppointments, unreadNotifications },
      recentAppointments,
    });
  })
);

// --- Role-Specific Interactive Dashboard Analytics ---
router.get('/dashboard/analytics', protect, asyncHandler(async (req: AuthRequest, res) => {
  const role = req.user!.role;
  const range = String(req.query.range || '30d');
  const now = new Date();
  const start = new Date(now);
  if (range === 'today') start.setHours(0, 0, 0, 0);
  else if (range === '7d') start.setDate(start.getDate() - 6);
  else if (range === '12m') start.setMonth(start.getMonth() - 11, 1);
  else start.setDate(start.getDate() - 29);

  const startDateStr = start.toISOString().slice(0, 10);
  const periodSliceLen = range === '12m' ? 7 : 10; // YYYY-MM vs YYYY-MM-DD
  const dateFormat = range === '12m' ? '%Y-%m' : '%Y-%m-%d';

  if (role === 'super_admin') {
    const branchId = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
    const branchObjId = branchId ? new mongoose.Types.ObjectId(branchId) : null;
    const aptMatch: any = { appointmentDate: { $gte: startDateStr }, ...(branchObjId && { branch: branchObjId }) };
    const invMatch: any = { paymentStatus: 'Paid', createdAt: { $gte: start }, ...(branchObjId && { branch: branchObjId }) };

    const [branches, aptTrends, revTrends, statusDist] = await Promise.all([
      HospitalBranch.find(branchObjId ? { _id: branchObjId } : { isActive: true }).select('name code').lean(),
      Appointment.aggregate([
        { $match: aptMatch },
        {
          $group: {
            _id: { $substrBytes: ['$appointmentDate', 0, periodSliceLen] },
            appointments: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, period: '$_id', appointments: 1, completed: 1 } },
      ]),
      Invoice.aggregate([
        { $match: invMatch },
        {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
            revenue: { $sum: '$totalAmount' },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, period: '$_id', revenue: 1 } },
      ]),
      Appointment.aggregate([
        { $match: aptMatch },
        { $group: { _id: '$status', value: { $sum: 1 } } },
        { $project: { _id: 0, name: '$_id', value: 1 } },
      ]),
    ]);

    const [branchPatientComparison, staffDistribution] = await Promise.all([
      Promise.all(
        branches.map(async (b: any) => ({
          name: b.code,
          fullName: b.name,
          patients: await Patient.countDocuments({ primaryBranch: b._id }),
          appointments: await Appointment.countDocuments({ branch: b._id, appointmentDate: { $gte: startDateStr } }),
        }))
      ),
      Promise.all(
        branches.map(async (b: any) => ({
          name: b.code,
          doctors: await Doctor.countDocuments({ branch: b._id, isActive: true }),
          receptionists: await Receptionist.countDocuments({ branch: b._id, isActive: true }),
        }))
      ),
    ]);

    return res.status(200).json({
      success: true,
      role,
      range,
      charts: { branchPatientComparison, appointmentTrends: aptTrends, revenueAnalytics: revTrends, statusDistribution: statusDist, staffDistribution },
    });
  }

  if (role === 'hospital_admin') {
    const branchId = getBranchScope(req.user);
    const branchObjId = new mongoose.Types.ObjectId(branchId!);
    const aptMatch: any = { branch: branchObjId, appointmentDate: { $gte: startDateStr } };

    const [dailyRegistrations, deptApts, statusDist, revenueTrends, activeAvailDocs, unavailDocs] = await Promise.all([
      Patient.aggregate([
        { $match: { primaryBranch: branchObjId, createdAt: { $gte: start } } },
        { $group: { _id: { $dateToString: { format: dateFormat, date: '$createdAt' } }, registrations: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, period: '$_id', registrations: 1 } },
      ]),
      Appointment.aggregate([
        { $match: aptMatch },
        { $group: { _id: '$department', appointments: { $sum: 1 } } },
        { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
        { $unwind: '$dept' },
        { $project: { _id: 0, name: '$dept.name', appointments: 1 } },
        { $sort: { appointments: -1 } },
      ]),
      Appointment.aggregate([
        { $match: aptMatch },
        { $group: { _id: '$status', value: { $sum: 1 } } },
        { $project: { _id: 0, name: '$_id', value: 1 } },
      ]),
      Invoice.aggregate([
        { $match: { branch: branchObjId, paymentStatus: 'Paid', createdAt: { $gte: start } } },
        { $group: { _id: { $dateToString: { format: dateFormat, date: '$createdAt' } }, revenue: { $sum: '$totalAmount' } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, period: '$_id', revenue: 1 } },
      ]),
      Doctor.countDocuments({ branch: branchObjId, isActive: true, isAvailable: true }),
      Doctor.countDocuments({ branch: branchObjId, isActive: true, isAvailable: false }),
    ]);

    return res.status(200).json({
      success: true,
      role,
      range,
      charts: {
        dailyRegistrations,
        departmentDistribution: deptApts,
        statusDistribution: statusDist,
        revenueTrends,
        doctorAvailability: [
          { name: 'Available', value: activeAvailDocs },
          { name: 'Unavailable', value: unavailDocs },
        ].filter((x) => x.value > 0),
      },
    });
  }

  if (role === 'doctor') {
    const doc = await Doctor.findOne({ user: req.user!._id });
    if (!doc) return res.status(200).json({ success: true, role, range, charts: {} });

    const aptMatch: any = { doctor: doc._id, appointmentDate: { $gte: startDateStr } };
    const [dailyConsultations, statusDist, consultationHistory] = await Promise.all([
      Appointment.aggregate([
        { $match: aptMatch },
        {
          $group: {
            _id: { $substrBytes: ['$appointmentDate', 0, periodSliceLen] },
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, period: '$_id', total: 1, completed: 1 } },
      ]),
      Appointment.aggregate([
        { $match: aptMatch },
        { $group: { _id: '$status', value: { $sum: 1 } } },
        { $project: { _id: 0, name: '$_id', value: 1 } },
      ]),
      QueueToken.aggregate([
        { $match: { doctor: doc._id, createdAt: { $gte: start } } },
        { $group: { _id: '$status', value: { $sum: 1 } } },
        { $project: { _id: 0, name: '$_id', value: 1 } },
      ]),
    ]);

    return res.status(200).json({
      success: true,
      role,
      range,
      charts: {
        dailyConsultations,
        weeklyVisitTrends: dailyConsultations,
        statusDistribution: statusDist,
        consultationHistory,
      },
    });
  }

  if (role === 'receptionist') {
    const branchId = getBranchScope(req.user);
    const branchObjId = new mongoose.Types.ObjectId(branchId!);
    const aptMatch: any = { branch: branchObjId, appointmentDate: { $gte: startDateStr } };

    const [dailyRegistrations, bookingTrends, queueStats, waitingCount, completedCount] = await Promise.all([
      Patient.aggregate([
        { $match: { primaryBranch: branchObjId, createdAt: { $gte: start } } },
        { $group: { _id: { $dateToString: { format: dateFormat, date: '$createdAt' } }, registrations: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, period: '$_id', registrations: 1 } },
      ]),
      Appointment.aggregate([
        { $match: aptMatch },
        {
          $group: {
            _id: { $substrBytes: ['$appointmentDate', 0, periodSliceLen] },
            online: { $sum: { $cond: [{ $eq: ['$bookingType', 'Online'] }, 1, 0] } },
            walkIn: { $sum: { $cond: [{ $eq: ['$bookingType', 'Walk-In'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, period: '$_id', online: 1, walkIn: 1 } },
      ]),
      QueueToken.aggregate([
        { $match: { branch: branchObjId, createdAt: { $gte: start } } },
        { $group: { _id: '$status', value: { $sum: 1 } } },
        { $project: { _id: 0, name: '$_id', value: 1 } },
      ]),
      Appointment.countDocuments({ ...aptMatch, status: { $in: ['Pending', 'Confirmed', 'Checked In', 'Waiting'] } }),
      Appointment.countDocuments({ ...aptMatch, status: 'Completed' }),
    ]);

    return res.status(200).json({
      success: true,
      role,
      range,
      charts: {
        dailyRegistrations,
        bookingTrends,
        waitingVsCompleted: [
          { name: 'Waiting / Active', value: waitingCount },
          { name: 'Completed', value: completedCount },
        ].filter((x) => x.value > 0),
        queueStats,
      },
    });
  }

  // Patient
  const pat = await Patient.findOne({ user: req.user!._id });
  if (!pat) return res.status(200).json({ success: true, role, range, charts: {} });

  const aptMatch: any = { patient: pat._id, hiddenFromPatient: { $ne: true }, appointmentDate: { $gte: startDateStr } };
  const [appointmentTimeline, upcomingOverview, visitHistory, billingSummary] = await Promise.all([
    Appointment.aggregate([
      { $match: aptMatch },
      {
        $group: {
          _id: { $substrBytes: ['$appointmentDate', 0, periodSliceLen] },
          appointments: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, period: '$_id', appointments: 1, completed: 1 } },
    ]),
    Appointment.aggregate([
      { $match: aptMatch },
      { $group: { _id: '$status', value: { $sum: 1 } } },
      { $project: { _id: 0, name: '$_id', value: 1 } },
    ]),
    Appointment.aggregate([
      { $match: { patient: pat._id, hiddenFromPatient: { $ne: true } } },
      { $group: { _id: '$department', visits: { $sum: 1 } } },
      { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
      { $unwind: '$dept' },
      { $project: { _id: 0, name: '$dept.name', visits: 1 } },
    ]),
    Invoice.aggregate([
      { $match: { patient: pat._id } },
      { $group: { _id: '$paymentStatus', amount: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
      { $project: { _id: 0, name: '$_id', amount: 1, count: 1 } },
    ]),
  ]);

  res.status(200).json({
    success: true,
    role,
    range,
    charts: { appointmentTimeline, upcomingOverview, visitHistory, billingSummary },
  });
}));

// --- Reports & Analytics ---
router.get('/reports/summary', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res) => {
  const branchId = getBranchScope(req.user, req.query.branch ? String(req.query.branch) : undefined);
  const startDate = req.query.startDate ? String(req.query.startDate) : '';
  const endDate = req.query.endDate ? String(req.query.endDate) : '';

  const aptMatch: any = {};
  if (branchId) aptMatch.branch = new mongoose.Types.ObjectId(branchId);
  if (startDate || endDate) {
    aptMatch.appointmentDate = {
      ...(startDate && { $gte: startDate }),
      ...(endDate && { $lte: endDate }),
    };
  }

  const invMatch: any = branchId ? { branch: new mongoose.Types.ObjectId(branchId) } : {};
  const queueMatch: any = branchId ? { branch: new mongoose.Types.ObjectId(branchId) } : {};

  const [
    statusBreakdown,
    departmentBreakdown,
    branchBreakdown,
    revenueSummary,
    queueSummary,
    aiTotal,
    patientCount,
    doctorCount,
  ] = await Promise.all([
    Appointment.aggregate([{ $match: aptMatch }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Appointment.aggregate([
      { $match: aptMatch },
      { $group: { _id: '$department', count: { $sum: 1 } } },
      { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
      { $unwind: '$dept' },
      { $project: { name: '$dept.name', count: 1 } },
      { $sort: { count: -1 } },
    ]),
    Appointment.aggregate([
      { $match: aptMatch },
      { $group: { _id: '$branch', count: { $sum: 1 } } },
      { $lookup: { from: 'hospitalbranches', localField: '_id', foreignField: '_id', as: 'branch' } },
      { $unwind: '$branch' },
      { $project: { name: '$branch.name', count: 1 } },
    ]),
    Invoice.aggregate([
      { $match: invMatch },
      { $group: { _id: '$paymentStatus', total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
    ]),
    QueueToken.aggregate([
      { $match: queueMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    AIConversation.countDocuments(),
    Patient.countDocuments(branchId ? { primaryBranch: branchId } : {}),
    Doctor.countDocuments(branchId ? { branch: branchId, isActive: true } : { isActive: true }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      statusBreakdown,
      departmentBreakdown,
      branchBreakdown,
      revenueSummary,
      queueSummary,
      aiSummary: { totalConversations: aiTotal },
      totals: { patients: patientCount, activeDoctors: doctorCount },
    },
  });
}));

export default router;
