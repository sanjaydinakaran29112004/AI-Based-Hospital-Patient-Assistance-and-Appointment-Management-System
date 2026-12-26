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

const router = Router();

const feedbackCreateSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(2).max(1000),
  appointment: z.string().optional(),
  branch: z.string().optional(),
});

const ticketCreateSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  category: z.enum(['Appointment', 'Billing', 'Account', 'General']).optional().default('General'),
  priority: z.enum(['Low', 'Medium', 'High']).optional().default('Medium'),
  branch: z.string().optional(),
  message: z.string().trim().max(2000).optional(),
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
  const filter = req.query.includeInactive === 'true' ? {} : { isActive: true };
  const faqs = await FAQ.find(filter).sort({ displayOrder: 1, createdAt: -1 });
  res.status(200).json({ success: true, data: faqs });
}));
router.post('/faqs', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req, res) => {
  const faq = await FAQ.create(req.body);
  res.status(201).json({ success: true, data: faq });
}));
router.delete('/faqs/:id', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req, res) => {
  await FAQ.findByIdAndDelete(req.params.id);
  res.status(200).json({ success: true, message: 'FAQ deleted' });
}));

// --- Knowledge Base ---
router.get('/knowledge-base', asyncHandler(async (_req, res) => {
  const items = await KnowledgeBase.find({ isActive: true }).sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: items });
}));
router.post('/knowledge-base', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req, res) => {
  const item = await KnowledgeBase.create(req.body);
  res.status(201).json({ success: true, data: item });
}));
router.delete('/knowledge-base/:id', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req, res) => {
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
router.get('/feedback', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const filter: any = {};
  if (req.user!.role === 'patient') {
    const p = await Patient.findOne({ user: req.user!._id });
    filter.patient = p ? p._id : null;
  } else if (req.user!.role === 'hospital_admin') {
    filter.branch = getBranchScope(req.user);
  } else if (req.user!.role !== 'super_admin') {
    return next(new AppError('Forbidden: insufficient privileges to view feedback.', 403));
  }
  const items = await Feedback.find(filter)
    .populate({ path: 'patient', populate: { path: 'user', select: 'name' } })
    .populate('branch', 'name')
    .sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: items });
}));
router.post('/feedback', protect, authorizeRoles('patient'), validateBody(feedbackCreateSchema), asyncHandler(async (req: AuthRequest, res, next) => {
  const patient = await Patient.findOne({ user: req.user!._id });
  if (!patient) return next(new AppError('Patient profile not found.', 404));
  const { rating, comment, appointment, branch } = req.body;
  const item = await Feedback.create({
    rating,
    comment,
    ...(appointment && { appointment }),
    ...(branch && { branch }),
    patient: patient._id,
  });
  res.status(201).json({ success: true, message: 'Feedback submitted', data: item });
}));
router.patch('/feedback/:id/status', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res, next) => {
  const status = String(req.body.status || '');
  if (!['Pending Review', 'Approved', 'Archived'].includes(status)) {
    return next(new AppError('Invalid feedback status.', 400));
  }
  const fb = await Feedback.findById(req.params.id);
  if (!fb) return next(new AppError('Feedback not found.', 404));
  if (req.user!.role === 'hospital_admin') {
    const branchScope = getBranchScope(req.user);
    if (fb.branch && fb.branch.toString() !== branchScope) {
      return next(new AppError('Forbidden: feedback belongs to another branch.', 403));
    }
  }
  fb.status = status as any;
  await fb.save();
  res.status(200).json({ success: true, message: 'Feedback status updated', data: fb });
}));

// --- Support Tickets ---
router.get('/tickets', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const filter: any = {};
  if (req.user!.role === 'patient') {
    filter.user = req.user!._id;
  } else if (req.user!.role === 'hospital_admin' || req.user!.role === 'receptionist') {
    filter.branch = getBranchScope(req.user);
  } else if (req.user!.role !== 'super_admin') {
    return next(new AppError('Forbidden: insufficient privileges to view support tickets.', 403));
  }
  const tickets = await SupportTicket.find(filter).populate('user', 'name email').sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: tickets });
}));
router.post('/tickets', protect, validateBody(ticketCreateSchema), asyncHandler(async (req: AuthRequest, res) => {
  const { subject, category, priority, branch, message } = req.body;
  const ticket = await SupportTicket.create({
    subject,
    category,
    priority,
    branch: branch || req.user?.assignedBranch || undefined,
    user: req.user!._id,
  });
  if (message) {
    await TicketMessage.create({ ticket: ticket._id, sender: req.user!._id, message });
  }
  res.status(201).json({ success: true, message: 'Support ticket created', data: ticket });
}));
router.get('/tickets/:id', protect, asyncHandler(async (req: AuthRequest, res, next) => {
  const ticket = await SupportTicket.findById(req.params.id).populate('user', 'name email');
  if (!ticket) return next(new AppError('Support ticket not found.', 404));
  if (req.user!.role === 'patient' && ticket.user._id.toString() !== req.user!._id.toString()) {
    return next(new AppError('Forbidden.', 403));
  }
  if ((req.user!.role === 'hospital_admin' || req.user!.role === 'receptionist') && ticket.branch) {
    if (ticket.branch.toString() !== getBranchScope(req.user)) {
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
  if (req.user!.role === 'patient' && ticket.user.toString() !== req.user!._id.toString()) {
    return next(new AppError('Forbidden.', 403));
  }
  if ((req.user!.role === 'hospital_admin' || req.user!.role === 'receptionist') && ticket.branch) {
    if (ticket.branch.toString() !== getBranchScope(req.user)) {
      return next(new AppError('Forbidden.', 403));
    }
  }
  const reply = await TicketMessage.create({ ticket: ticket._id, sender: req.user!._id, message: msgText });
  res.status(201).json({ success: true, data: reply });
}));
router.patch('/tickets/:id/status', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (req: AuthRequest, res, next) => {
  const status = String(req.body.status || '');
  if (!['Open', 'In Progress', 'Resolved', 'Closed'].includes(status)) {
    return next(new AppError('Invalid ticket status.', 400));
  }
  const ticket = await SupportTicket.findById(req.params.id);
  if (!ticket) return next(new AppError('Support ticket not found.', 404));
  if (req.user!.role === 'hospital_admin' && ticket.branch && ticket.branch.toString() !== getBranchScope(req.user)) {
    return next(new AppError('Forbidden.', 403));
  }
  ticket.status = status as any;
  if (req.body.assignedTo) ticket.assignedTo = req.body.assignedTo;
  await ticket.save();
  res.status(200).json({ success: true, message: 'Ticket status updated', data: ticket });
}));

// --- Audit Logs, Roles, Settings, Website Content ---
router.get('/audit-logs', protect, authorizeRoles('super_admin'), asyncHandler(async (_req, res) => {
  const logs = await AuditLog.find().populate('actor', 'name email role').sort({ createdAt: -1 }).limit(100);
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
      HospitalBranch.countDocuments({ isActive: true }),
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
