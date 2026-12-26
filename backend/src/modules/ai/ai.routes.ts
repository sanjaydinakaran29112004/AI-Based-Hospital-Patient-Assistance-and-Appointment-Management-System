import { Router } from 'express';
import axios from 'axios';
import { z } from 'zod';
import { env } from '../../config/env';
import { Department, Doctor, HospitalBranch, Patient } from '../../database/models/org.models';
import { Appointment, QueueToken } from '../../database/models/clinical.models';
import { Invoice } from '../../database/models/billing.models';
import { AIConversation, HospitalSettings, KnowledgeBase } from '../../database/models/support.models';
import { AppError } from '../../common/AppError';
import { asyncHandler } from '../../common/asyncHandler';
import { optionalAuth, protect, authorizeRoles, getBranchScope, AuthRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate.middleware';

const router = Router();

const aiHeaders = { 'x-internal-key': env.aiInternalKey };

router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    try {
      const response = await axios.get(`${env.aiServiceUrl}/health`, { timeout: 3000, headers: aiHeaders });
      res.status(200).json({ success: true, available: true, aiService: response.data });
    } catch {
      res.status(200).json({ success: true, available: false, message: 'Python AI service unreachable' });
    }
  })
);

const DISALLOWED_SHARED_SESSIONS = new Set(['public-session', 'enterprise-web', 'default', 'anonymous']);

router.post(
  '/chat',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const { message, sessionId } = req.body;
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ success: false, message: 'Message is required.' });
    }
    const cleanSessionId =
      typeof sessionId === 'string' && sessionId.trim().length >= 16 && !DISALLOWED_SHARED_SESSIONS.has(sessionId.trim())
        ? sessionId.trim()
        : `anon-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;

    let intent = 'service_unavailable';
    let confidence = 0;
    let botResponse =
      'The AI Assistant is temporarily unavailable. You can still browse departments, check doctor availability, and book appointments directly.';
    let modelVersion = 'v2.0.0';
    let aiServiceAvailable = true;
    let metadata: Record<string, any> = {};

    try {
      const aiRes = await axios.post(
        `${env.aiServiceUrl}/predict`,
        { message: message.trim() },
        { timeout: 5000, headers: aiHeaders }
      );
      intent = aiRes.data.intent;
      confidence = aiRes.data.confidence;
      botResponse = aiRes.data.response;
      modelVersion = aiRes.data.model_version || 'v2.0.0';

      if (!aiRes.data.is_medical_disclaimer) {
        if (intent === 'department_information') {
          const depts = await Department.find({ isActive: true }).select('name consultationFeeRange');
          if (depts.length) {
            botResponse = `We offer ${depts.length} active clinical departments: ${depts.map((d) => d.name).join(', ')}.`;
            metadata.departments = depts;
          }
        } else if (intent === 'hospital_branches') {
          const branches = await HospitalBranch.find({ isActive: true }).select('name city address phone');
          if (branches.length) {
            botResponse = `MedCare operates ${branches.length} branches: ${branches.map((b) => `${b.name} (${b.city})`).join('; ')}.`;
          }
        } else if (intent === 'hospital_working_hours' || intent === 'hospital_location' || intent === 'contact_information') {
          const [branches, settings] = await Promise.all([
            HospitalBranch.find({ isActive: true }).select('name address city phone operatingHours').limit(3),
            HospitalSettings.findOne(),
          ]);
          if (intent === 'hospital_working_hours' && branches.length) {
            botResponse = `OPD hours: ${branches.map((b) => `${b.name}: ${b.operatingHours}`).join(' | ')}. Emergency helpline (${settings?.emergencyPhone || '+1 (555) 911-0000'}) operates 24/7.`;
          } else if (intent === 'hospital_location' && branches.length) {
            botResponse = `MedCare locations: ${branches.map((b) => `${b.name} — ${b.address}, ${b.city}`).join(' | ')}.`;
          } else if (intent === 'contact_information' && branches.length) {
            botResponse = `Front Desk: ${branches[0].phone} | Support Email: ${settings?.supportEmail || 'support@medcarehospital.org'} | 24/7 Emergency: ${settings?.emergencyPhone || '+1 (555) 911-0000'}.`;
          }
        } else if (intent === 'doctor_search' || intent === 'doctor_availability' || intent === 'doctor_specialization') {
          const loweredMsg = message.toLowerCase();
          const allDepts = await Department.find({ isActive: true }).select('_id name');
          const matchedDept = allDepts.find((d) => loweredMsg.includes(d.name.toLowerCase()));
          const docFilter: any = { isActive: true, isAvailable: true };
          if (matchedDept) docFilter.department = matchedDept._id;

          let docs = await Doctor.find(docFilter)
            .populate('user', 'name')
            .populate('department', 'name')
            .populate('branch', 'name')
            .limit(8);

          const nameMatches = docs.filter((d: any) =>
            loweredMsg.includes((d.user?.name || '').toLowerCase())
          );
          if (nameMatches.length) docs = nameMatches;

          if (docs.length) {
            botResponse = `Available specialists${matchedDept ? ` in ${matchedDept.name}` : ''}: ${docs.slice(0, 5).map((d: any) => `Dr. ${d.user?.name} (${d.department?.name}, ${d.branch?.name}, $${d.consultationFee})`).join('; ')}. Use Find a Doctor to view live time slots.`;
          }
        } else if (intent === 'consultation_fees') {
          const docs = await Doctor.find({ isActive: true }).select('consultationFee');
          if (docs.length) {
            const fees = docs.map((d) => d.consultationFee);
            botResponse = `Consultation fees range from $${Math.min(...fees)} to $${Math.max(...fees)} depending on the department and specialist.`;
          }
        } else if (intent === 'appointment_status' && req.user?.role === 'patient') {
          const patient = await Patient.findOne({ user: req.user._id });
          if (patient) {
            const latest: any = await Appointment.findOne({ patient: patient._id })
              .sort({ createdAt: -1 })
              .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } });
            if (latest) {
              botResponse = `Your latest appointment (${latest.appointmentRefId}) with Dr. ${latest.doctor?.user?.name} on ${latest.appointmentDate} at ${latest.timeSlot} is currently '${latest.status}'.`;
            }
          }
        } else if (intent === 'queue_status' && req.user?.role === 'patient') {
          const patient = await Patient.findOne({ user: req.user._id });
          if (patient) {
            const token: any = await QueueToken.findOne({ patient: patient._id, status: { $in: ['Waiting', 'In Progress'] } })
              .sort({ createdAt: -1 })
              .populate('branch', 'name');
            if (token) {
              botResponse = `Your active queue token is ${token.tokenNumber} at ${token.branch?.name} (Status: ${token.status}, Est. Wait: ${token.estimatedWaitMinutes} mins).`;
            }
          }
        } else if (intent === 'billing_information' && req.user?.role === 'patient') {
          const patient = await Patient.findOne({ user: req.user._id });
          if (patient) {
            const pendingCount = await Invoice.countDocuments({ patient: patient._id, paymentStatus: 'Pending' });
            botResponse = `You currently have ${pendingCount} pending invoice(s). View full details and receipts in 'My Invoices' in your Patient Portal.`;
          }
        } else if (intent === 'unknown_query' || intent === 'general_faqs') {
          // Semantic Knowledge Retrieval fallback via Python AI
          const kbItems = await KnowledgeBase.find({ isActive: true }).select('title content sourceRef');
          if (kbItems.length) {
            try {
              const semRes = await axios.post(
                `${env.aiServiceUrl}/semantic-search`,
                { query: message.trim(), documents: kbItems },
                { timeout: 4000, headers: aiHeaders }
              );
              if (semRes.data?.matched && semRes.data.score >= 0.20) {
                botResponse = `${semRes.data.content} (Source: ${semRes.data.source_ref})`;
                metadata.semanticScore = semRes.data.score;
              }
            } catch {
              // Keep base response
            }
          }
        }
      }
    } catch {
      aiServiceAvailable = false;
    }

    const saved = await AIConversation.create({
      user: req.user ? req.user._id : null,
      sessionId: req.user ? `user-${req.user._id.toString()}` : cleanSessionId,
      userMessage: message.trim(),
      predictedIntent: intent,
      confidence,
      botResponse,
      modelVersion,
      aiServiceAvailable,
    });

    res.status(200).json({
      success: true,
      data: {
        id: saved._id,
        sessionId: req.user ? undefined : cleanSessionId,
        userMessage: saved.userMessage,
        botResponse: saved.botResponse,
        intent: saved.predictedIntent,
        confidence: saved.confidence,
        modelVersion: saved.modelVersion,
        aiServiceAvailable,
        metadata,
        createdAt: saved.createdAt,
      },
    });
  })
);

router.post(
  '/doctor-discovery',
  asyncHandler(async (req, res) => {
    const { departmentId, branchId, maxFee } = req.body;
    const filter: any = { isActive: true, isAvailable: true };
    if (departmentId) filter.department = departmentId;
    if (branchId) filter.branch = branchId;
    if (maxFee) filter.consultationFee = { $lte: Number(maxFee) };

    const candidates = await Doctor.find(filter)
      .populate('user', 'name')
      .populate('department', 'name')
      .populate('branch', 'name city')
      .lean();

    try {
      const rankRes = await axios.post(
        `${env.aiServiceUrl}/doctor-discovery`,
        {
          doctors: candidates.map((c: any) => ({
            id: c._id.toString(),
            experienceYears: c.experienceYears,
            consultationFee: c.consultationFee,
            isAvailable: c.isAvailable,
          })),
          maxFee: maxFee ? Number(maxFee) : null,
        },
        { timeout: 3000, headers: aiHeaders }
      );
      const scoreMap = new Map<string, number>(
        (rankRes.data.ranked || []).map((r: any) => [r.id, r.relevance_score])
      );
      const rankedDoctors = candidates
        .map((c: any) => ({ ...c, relevanceScore: scoreMap.get(c._id.toString()) ?? 0.5 }))
        .sort((a, b) => b.relevanceScore - a.relevanceScore);

      return res.status(200).json({ success: true, data: rankedDoctors });
    } catch {
      return res.status(200).json({ success: true, data: candidates });
    }
  })
);

router.get(
  '/analytics',
  protect,
  authorizeRoles('super_admin', 'hospital_admin'),
  asyncHandler(async (_req, res) => {
    const [totalConversations, intentBreakdown] = await Promise.all([
      AIConversation.countDocuments(),
      AIConversation.aggregate([
        { $group: { _id: '$predictedIntent', count: { $sum: 1 }, avgConfidence: { $avg: '$confidence' } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    let modelMetrics = null;
    try {
      const mRes = await axios.get(`${env.aiServiceUrl}/metrics`, { timeout: 3000, headers: aiHeaders });
      modelMetrics = mRes.data;
    } catch {
      // AI service offline
    }

    res.status(200).json({
      success: true,
      data: { totalConversations, intentBreakdown, modelMetrics },
    });
  })
);

router.get(
  '/history',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    if (req.user) {
      const history = await AIConversation.find({ user: req.user._id }).sort({ createdAt: 1 }).limit(50);
      return res.status(200).json({ success: true, count: history.length, data: history });
    }
    const sid = String(req.query.sessionId || '').trim();
    if (!sid || sid.length < 16 || DISALLOWED_SHARED_SESSIONS.has(sid)) {
      return res.status(400).json({
        success: false,
        message: 'A valid visitor sessionId (min 16 characters) is required for anonymous chat history.',
      });
    }
    const history = await AIConversation.find({ user: null, sessionId: sid }).sort({ createdAt: 1 }).limit(50);
    res.status(200).json({ success: true, count: history.length, data: history });
  })
);

const demandForecastSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  departmentId: z.string().optional(),
  branchId: z.string().optional(),
});

router.post(
  '/demand-forecast',
  protect,
  authorizeRoles('super_admin', 'hospital_admin'),
  validateBody(demandForecastSchema),
  asyncHandler(async (req: AuthRequest, res) => {
    const { dayOfWeek, departmentId, branchId } = req.body;
    const scopedBranch = getBranchScope(req.user, branchId);

    const [departments, branches, historicalTotal] = await Promise.all([
      Department.find({ isActive: true }).select('_id').sort({ name: 1 }),
      HospitalBranch.find({ isActive: true }).select('_id').sort({ name: 1 }),
      Appointment.countDocuments({
        ...(scopedBranch && { branch: scopedBranch }),
        ...(departmentId && { department: departmentId }),
      }),
    ]);

    const deptIndex = departmentId
      ? Math.max(0, departments.findIndex((d) => d._id.toString() === departmentId))
      : 0;
    const branchIndex = scopedBranch
      ? Math.max(0, branches.findIndex((b) => b._id.toString() === scopedBranch))
      : 0;

    try {
      const mlRes = await axios.post(
        `${env.aiServiceUrl}/demand-forecast`,
        { dayOfWeek, deptIndex, branchIndex },
        { timeout: 3000, headers: aiHeaders }
      );
      return res.status(200).json({
        success: true,
        mlAvailable: true,
        data: {
          predictedAppointments: mlRes.data.predicted_appointments,
          mode: mlRes.data.mode,
          historicalAppointmentsCount: historicalTotal,
          note: 'Estimate generated by GradientBoosting baseline model. Not a guaranteed operational volume.',
        },
      });
    } catch {
      return res.status(200).json({
        success: true,
        mlAvailable: false,
        data: {
          predictedAppointments: null,
          mode: 'unavailable',
          historicalAppointmentsCount: historicalTotal,
          note: 'AI demand forecasting service is currently unavailable.',
        },
      });
    }
  })
);

const noshowSchema = z.object({
  appointmentId: z.string().min(1),
});

router.post(
  '/no-show-risk',
  protect,
  authorizeRoles('super_admin', 'hospital_admin', 'receptionist', 'doctor'),
  validateBody(noshowSchema),
  asyncHandler(async (req: AuthRequest, res, next) => {
    const appointment: any = await Appointment.findById(req.body.appointmentId).populate('doctor', 'user');
    if (!appointment) return next(new AppError('Appointment not found.', 404));

    if (req.user!.role === 'doctor' && appointment.doctor?.user?.toString() !== req.user!._id.toString()) {
      return next(new AppError('Forbidden.', 403));
    }
    if (req.user!.role === 'hospital_admin' || req.user!.role === 'receptionist') {
      const branchScope = getBranchScope(req.user);
      if (appointment.branch.toString() !== branchScope) {
        return next(new AppError('Forbidden: appointment belongs to another branch.', 403));
      }
    }

    const priorNoshows = await Appointment.countDocuments({
      patient: appointment.patient,
      status: 'No Show',
    });
    const created = appointment.createdAt ? new Date(appointment.createdAt) : new Date();
    const aptDate = new Date(`${appointment.appointmentDate}T00:00:00Z`);
    const leadDays = Math.max(0, Math.round((aptDate.getTime() - created.getTime()) / 86400000));
    const dayOfWeek = aptDate.getUTCDay();
    const slotHour = Number(String(appointment.timeSlot || '10:00').split(':')[0]) || 10;

    try {
      const mlRes = await axios.post(
        `${env.aiServiceUrl}/no-show-risk`,
        { leadDays, dayOfWeek, slotHour, priorNoshows },
        { timeout: 3000, headers: aiHeaders }
      );
      return res.status(200).json({
        success: true,
        mlAvailable: true,
        data: {
          riskProbability: mlRes.data.risk_probability,
          priorNoshows,
          leadDays,
          disclaimer: mlRes.data.disclaimer || 'Estimate only. Never use to deny or penalize patient care.',
        },
      });
    } catch {
      return res.status(200).json({
        success: true,
        mlAvailable: false,
        data: {
          riskProbability: null,
          priorNoshows,
          leadDays,
          disclaimer: 'AI no-show prediction service is currently unavailable.',
        },
      });
    }
  })
);

export default router;
