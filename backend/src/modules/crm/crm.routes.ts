import { Router } from 'express';
import {
  FAQ,
  KnowledgeBase,
  Notification,
  Feedback,
  SupportTicket,
  TicketMessage,
  AuditLog,
  HospitalSettings,
  WebsiteContent,
} from '../../database/models/support.models';
import { RoleModel, PermissionModel, User } from '../../database/models/auth.models';
import { Patient, Doctor, Department, HospitalBranch } from '../../database/models/org.models';
import { Appointment, QueueToken } from '../../database/models/clinical.models';
import { Invoice } from '../../database/models/billing.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';

const router = Router();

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

// --- Feedback ---
router.get('/feedback', protect, asyncHandler(async (req: AuthRequest, res) => {
  const filter: any = {};
  if (req.user!.role === 'patient') {
    const p = await Patient.findOne({ user: req.user!._id });
    filter.patient = p ? p._id : null;
  }
  const items = await Feedback.find(filter)
    .populate({ path: 'patient', populate: { path: 'user', select: 'name' } })
    .populate('branch', 'name')
    .sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: items });
}));
router.post('/feedback', protect, authorizeRoles('patient'), asyncHandler(async (req: AuthRequest, res, next) => {
  const patient = await Patient.findOne({ user: req.user!._id });
  if (!patient) return next(new AppError('Patient profile not found.', 404));
  const item = await Feedback.create({ ...req.body, patient: patient._id });
  res.status(201).json({ success: true, message: 'Feedback submitted', data: item });
}));

// --- Support Tickets ---
router.get('/tickets', protect, asyncHandler(async (req: AuthRequest, res) => {
  const filter: any = {};
  if (req.user!.role === 'patient') filter.user = req.user!._id;
  const tickets = await SupportTicket.find(filter).populate('user', 'name email').sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: tickets });
}));
router.post('/tickets', protect, asyncHandler(async (req: AuthRequest, res) => {
  const ticket = await SupportTicket.create({ ...req.body, user: req.user!._id });
  if (req.body.message) {
    await TicketMessage.create({ ticket: ticket._id, sender: req.user!._id, message: req.body.message });
  }
  res.status(201).json({ success: true, message: 'Support ticket created', data: ticket });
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
  const users = await User.find(filter).populate('assignedBranch', 'name code').sort({ createdAt: -1 }).limit(100);
  res.status(200).json({ success: true, data: users });
}));
router.get('/settings', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (_req, res) => {
  let settings = await HospitalSettings.findOne();
  if (!settings) settings = await HospitalSettings.create({});
  res.status(200).json({ success: true, data: settings });
}));
router.put('/settings', protect, authorizeRoles('super_admin'), asyncHandler(async (req, res) => {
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
      Patient.countDocuments(),
      Doctor.countDocuments(docFilter),
      Department.countDocuments({ isActive: true }),
      HospitalBranch.countDocuments({ isActive: true }),
      Appointment.countDocuments({ ...aptFilter, appointmentDate: todayStr }),
      Appointment.countDocuments({ ...aptFilter, status: 'Pending' }),
      Appointment.countDocuments({ ...aptFilter, status: 'Confirmed' }),
      QueueToken.countDocuments({ ...(branchId ? { branch: branchId } : {}), queueDate: todayStr, status: 'Waiting' }),
      Appointment.countDocuments({ ...aptFilter, status: 'Completed' }),
      Appointment.countDocuments({ ...aptFilter, status: 'Cancelled' }),
      Invoice.aggregate([
        ...(branchId ? [{ $match: { paymentStatus: 'Paid' } }] : [{ $match: { paymentStatus: 'Paid' } }]),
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
router.get('/reports/summary', protect, authorizeRoles('super_admin', 'hospital_admin'), asyncHandler(async (_req, res) => {
  const [statusBreakdown, departmentBreakdown, branchBreakdown] = await Promise.all([
    Appointment.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Appointment.aggregate([
      { $group: { _id: '$department', count: { $sum: 1 } } },
      { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
      { $unwind: '$dept' },
      { $project: { name: '$dept.name', count: 1 } },
      { $sort: { count: -1 } },
    ]),
    Appointment.aggregate([
      { $group: { _id: '$branch', count: { $sum: 1 } } },
      { $lookup: { from: 'hospitalbranches', localField: '_id', foreignField: '_id', as: 'branch' } },
      { $unwind: '$branch' },
      { $project: { name: '$branch.name', count: 1 } },
    ]),
  ]);

  // TODO: [INTERN TASK 09] Add comparative date-range filters and authorized CSV/PDF export
  res.status(200).json({
    success: true,
    data: { statusBreakdown, departmentBreakdown, branchBreakdown },
  });
}));

export default router;
