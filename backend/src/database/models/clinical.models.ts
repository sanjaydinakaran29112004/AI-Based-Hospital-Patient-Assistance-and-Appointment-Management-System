import mongoose, { Schema } from 'mongoose';

const doctorScheduleSchema = new Schema(
  {
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', required: true },
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    breakStart: { type: String, default: '13:00' },
    breakEnd: { type: String, default: '14:00' },
    slotDurationMinutes: { type: Number, default: 30, enum: [15, 20, 30, 45, 60] },
    maxAppointmentsPerSession: { type: Number, default: 20 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
doctorScheduleSchema.index({ doctor: 1, dayOfWeek: 1 }, { unique: true });
export const DoctorSchedule = mongoose.model('DoctorSchedule', doctorScheduleSchema);

const scheduleExceptionSchema = new Schema(
  {
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    date: { type: String, required: true },
    reason: { type: String, default: 'Unavailable' },
    isFullDayOff: { type: Boolean, default: true },
  },
  { timestamps: true }
);
scheduleExceptionSchema.index({ doctor: 1, date: 1 }, { unique: true });
export const ScheduleException = mongoose.model('ScheduleException', scheduleExceptionSchema);

export const APPOINTMENT_STATUSES = [
  'Pending',
  'Confirmed',
  'Checked In',
  'Waiting',
  'In Progress',
  'Completed',
  'Cancelled',
  'No Show',
] as const;

const appointmentSchema = new Schema(
  {
    appointmentRefId: { type: String, unique: true, trim: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', required: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    appointmentDate: { type: String, required: true },
    timeSlot: { type: String, required: true },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: 'Pending' },
    bookingType: { type: String, enum: ['Online', 'Walk-In'], default: 'Online' },
    reasonForVisit: { type: String, required: true, trim: true, maxlength: 500 },
    cancellationReason: { type: String, default: '', trim: true },
    adminNotes: { type: String, default: '', trim: true },
    checkedInAt: { type: Date },
    completedAt: { type: Date },
    hiddenFromPatient: { type: Boolean, default: false },
    hiddenFromPatientAt: { type: Date },
  },
  { timestamps: true }
);

// Database-level atomic double-booking protection for active appointments
appointmentSchema.index(
  { doctor: 1, appointmentDate: 1, timeSlot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['Pending', 'Confirmed', 'Checked In', 'Waiting', 'In Progress', 'Completed'] },
    },
  }
);
appointmentSchema.index({ branch: 1, appointmentDate: 1, status: 1 });
appointmentSchema.index({ patient: 1, appointmentDate: -1 });

appointmentSchema.pre('save', function (next) {
  if (!this.appointmentRefId) {
    const datePart = (this.appointmentDate || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
    const rand = Math.floor(1000 + Math.random() * 9000);
    this.appointmentRefId = `APT-${datePart}-${rand}`;
  }
  next();
});
export const Appointment = mongoose.model('Appointment', appointmentSchema);

const appointmentStatusHistorySchema = new Schema(
  {
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
    fromStatus: { type: String, default: '' },
    toStatus: { type: String, enum: APPOINTMENT_STATUSES, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    note: { type: String, default: '' },
  },
  { timestamps: true }
);
appointmentStatusHistorySchema.index({ appointment: 1, createdAt: 1 });
export const AppointmentStatusHistory = mongoose.model('AppointmentStatusHistory', appointmentStatusHistorySchema);

const checkInSchema = new Schema(
  {
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', required: true },
    checkedInBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    checkedInAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
export const CheckIn = mongoose.model('CheckIn', checkInSchema);

const queueTokenSchema = new Schema(
  {
    tokenNumber: { type: String, required: true },
    queueDate: { type: String, required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', required: true },
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    appointment: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    status: { type: String, enum: ['Waiting', 'In Progress', 'Completed', 'Cancelled'], default: 'Waiting' },
    estimatedWaitMinutes: { type: Number, default: 15 },
    calledAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true }
);
queueTokenSchema.index({ branch: 1, doctor: 1, queueDate: 1 });
queueTokenSchema.index({ branch: 1, queueDate: 1, tokenNumber: 1 }, { unique: true });
export const QueueToken = mongoose.model('QueueToken', queueTokenSchema);

const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});
export const Counter = mongoose.model('Counter', counterSchema);
