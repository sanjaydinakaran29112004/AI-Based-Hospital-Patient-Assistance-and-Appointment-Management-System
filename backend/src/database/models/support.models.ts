import mongoose, { Schema } from 'mongoose';

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: { type: String, enum: ['appointment', 'queue', 'billing', 'ticket', 'system'], default: 'appointment' },
    isRead: { type: Boolean, default: false },
    entityType: { type: String, default: '' },
    entityId: { type: String, default: '' },
  },
  { timestamps: true }
);
notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
export const Notification = mongoose.model('Notification', notificationSchema);

const notificationPreferenceSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    emailEnabled: { type: Boolean, default: true },
    inAppEnabled: { type: Boolean, default: true },
    appointmentReminders: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const NotificationPreference = mongoose.model('NotificationPreference', notificationPreferenceSchema);

const faqSchema = new Schema(
  {
    question: { type: String, required: true, trim: true },
    answer: { type: String, required: true, trim: true },
    category: { type: String, default: 'General', trim: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', default: null },
    isActive: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);
export const FAQ = mongoose.model('FAQ', faqSchema);

const knowledgeBaseSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true, trim: true },
    category: { type: String, default: 'Hospital Policy', trim: true },
    sourceRef: { type: String, default: 'MedCare Admin Policy' },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const KnowledgeBase = mongoose.model('KnowledgeBase', knowledgeBaseSchema);

const aiConversationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    sessionId: { type: String, default: 'public-session' },
    userMessage: { type: String, required: true },
    predictedIntent: { type: String, default: 'unknown_query' },
    confidence: { type: Number, default: 0 },
    botResponse: { type: String, required: true },
    modelVersion: { type: String, default: 'v2.0.0' },
    aiServiceAvailable: { type: Boolean, default: true },
  },
  { timestamps: true }
);
aiConversationSchema.index({ createdAt: -1 });
export const AIConversation = mongoose.model('AIConversation', aiConversationSchema);

const aiModelMetadataSchema = new Schema(
  {
    modelName: { type: String, required: true },
    modelVersion: { type: String, required: true },
    datasetVersion: { type: String, required: true },
    accuracy: { type: Number },
    metrics: { type: Schema.Types.Mixed },
    trainedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
export const AIModelMetadata = mongoose.model('AIModelMetadata', aiModelMetadataSchema);

const feedbackSchema = new Schema(
  {
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', default: null },
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', default: null },
    department: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', default: null },
    category: {
      type: String,
      enum: ['Doctor Consultation', 'Nursing & Staff', 'Appointment & Queue', 'Billing', 'Facilities', 'General'],
      default: 'General',
    },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['Pending Review', 'Reviewed', 'Approved', 'Resolved', 'Hidden', 'Archived'],
      default: 'Pending Review',
    },
    isPublic: { type: Boolean, default: true },
    adminReply: { type: String, default: '', trim: true, maxlength: 1000 },
    correctiveAction: { type: String, default: '', trim: true, maxlength: 1000 },
    moderationHistory: [
      {
        action: { type: String, required: true },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        byName: { type: String, default: '' },
        note: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);
export const Feedback = mongoose.model('Feedback', feedbackSchema);

const supportTicketSchema = new Schema(
  {
    ticketRef: { type: String, unique: true, trim: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch' },
    subject: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true, maxlength: 4000 },
    category: { type: String, enum: ['Appointment', 'Billing', 'Account', 'Technical', 'General'], default: 'General' },
    priority: { type: String, enum: ['Low', 'Medium', 'High', 'Urgent'], default: 'Medium' },
    status: { type: String, enum: ['Open', 'In Progress', 'Pending', 'Resolved', 'Closed'], default: 'Open' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    resolutionNotes: { type: String, default: '', trim: true, maxlength: 2000 },
    resolvedAt: { type: Date, default: null },
    attachment: {
      filename: { type: String, default: '' },
      mimeType: { type: String, default: '' },
      size: { type: Number, default: 0 },
      dataUrl: { type: String, default: '' },
    },
    history: [
      {
        action: { type: String, required: true },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        byName: { type: String, default: '' },
        note: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);
supportTicketSchema.pre('save', function (next) {
  if (!this.ticketRef) {
    this.ticketRef = `TKT-${Math.floor(10000 + Math.random() * 90000)}`;
  }
  next();
});
export const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);

const ticketMessageSchema = new Schema(
  {
    ticket: { type: Schema.Types.ObjectId, ref: 'SupportTicket', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);
export const TicketMessage = mongoose.model('TicketMessage', ticketMessageSchema);

const auditLogSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    actorRole: { type: String, default: 'system' },
    action: { type: String, required: true },
    targetModel: { type: String, default: '' },
    targetId: { type: String, default: '' },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', default: null },
    details: { type: String, default: '' },
  },
  { timestamps: true }
);
auditLogSchema.index({ createdAt: -1 });
export const AuditLog = mongoose.model('AuditLog', auditLogSchema);

const hospitalSettingsSchema = new Schema(
  {
    hospitalName: { type: String, default: 'MedCare General Hospital' },
    supportEmail: { type: String, default: 'support@medcarehospital.org' },
    emergencyPhone: { type: String, default: '+1 (555) 911-0000' },
    defaultSlotDurationMinutes: { type: Number, default: 30 },
    maxDailyBookingsPerPatient: { type: Number, default: 3 },
    retentionDays: { type: Number, default: 365 },
  },
  { timestamps: true }
);
export const HospitalSettings = mongoose.model('HospitalSettings', hospitalSettingsSchema);

const websiteContentSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const WebsiteContent = mongoose.model('WebsiteContent', websiteContentSchema);
