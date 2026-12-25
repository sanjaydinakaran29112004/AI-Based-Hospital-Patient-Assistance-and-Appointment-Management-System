import { Router } from 'express';
import axios from 'axios';
import { env } from '../../config/env';
import { Department, Doctor, HospitalBranch, Patient } from '../../database/models/org.models';
import { Appointment } from '../../database/models/clinical.models';
import { AIConversation, KnowledgeBase } from '../../database/models/support.models';
import { asyncHandler } from '../../common/asyncHandler';
import { optionalAuth, protect, authorizeRoles, AuthRequest } from '../../middleware/auth.middleware';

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

router.post(
  '/chat',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const { message, sessionId = 'public-session' } = req.body;
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ success: false, message: 'Message is required.' });
    }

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
        } else if (intent === 'doctor_search' || intent === 'doctor_availability' || intent === 'doctor_specialization') {
          const docs = await Doctor.find({ isActive: true, isAvailable: true })
            .populate('user', 'name')
            .populate('department', 'name')
            .limit(5);
          if (docs.length) {
            botResponse = `Available specialists include: ${docs.map((d: any) => `Dr. ${d.user?.name} (${d.department?.name}, $${d.consultationFee})`).join('; ')}. Use Find a Doctor to view live time slots.`;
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
              if (semRes.data?.matched && semRes.data.score >= 0.25) {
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
      sessionId,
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
    const filter = req.user ? { user: req.user._id } : { sessionId: String(req.query.sessionId || 'public-session') };
    const history = await AIConversation.find(filter).sort({ createdAt: 1 }).limit(50);
    res.status(200).json({ success: true, count: history.length, data: history });
  })
);

export default router;
