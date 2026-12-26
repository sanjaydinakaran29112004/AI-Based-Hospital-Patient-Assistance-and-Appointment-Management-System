import mongoose, { Schema } from 'mongoose';

const hospitalBranchSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, trim: true, default: '' },
    pinCode: { type: String, trim: true, default: '' },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, default: '' },
    operatingHours: { type: String, default: 'Mon-Sat 08:00-20:00, Sun 09:00-14:00' },
    isEmergency24x7: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const HospitalBranch = mongoose.model('HospitalBranch', hospitalBranchSchema);

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, required: true, trim: true },
    location: { type: String, default: 'Main Building, Floor 1', trim: true },
    consultationFeeRange: { type: String, default: '$50 - $150' },
    branches: [{ type: Schema.Types.ObjectId, ref: 'HospitalBranch' }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const Department = mongoose.model('Department', departmentSchema);

const doctorSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', required: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    doctorCode: { type: String, unique: true, trim: true },
    specialization: { type: String, required: true, trim: true },
    qualification: { type: String, required: true, trim: true },
    experienceYears: { type: Number, default: 5, min: 0 },
    consultationFee: { type: Number, required: true, min: 0 },
    roomNumber: { type: String, default: 'Room 101', trim: true },
    bio: { type: String, default: '', trim: true },
    avatarUrl: { type: String, default: '' },
    isAvailable: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
doctorSchema.index({ branch: 1, department: 1, isActive: 1 });
doctorSchema.pre('save', function (next) {
  if (!this.doctorCode) {
    this.doctorCode = `DOC-${Math.floor(1000 + Math.random() * 9000)}`;
  }
  next();
});
export const Doctor = mongoose.model('Doctor', doctorSchema);

const patientSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    patientCode: { type: String, unique: true, trim: true },
    primaryBranch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch' },
    dateOfBirth: { type: Date },
    gender: { type: String, enum: ['Male', 'Female', 'Other', 'Prefer not to say'], default: 'Prefer not to say' },
    bloodGroup: { type: String, enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'], default: 'Unknown' },
    address: { type: String, default: '', trim: true },
    emergencyContactName: { type: String, default: '', trim: true },
    emergencyContactPhone: { type: String, default: '', trim: true },
    allergies: { type: String, default: 'None reported', trim: true },
    isWalkIn: { type: Boolean, default: false },
  },
  { timestamps: true }
);
patientSchema.pre('save', function (next) {
  if (!this.patientCode) {
    this.patientCode = `PAT-${Math.floor(100000 + Math.random() * 900000)}`;
  }
  next();
});
export const Patient = mongoose.model('Patient', patientSchema);

const receptionistSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    branch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', required: true },
    employeeCode: { type: String, unique: true, trim: true },
    deskNumber: { type: String, default: 'Front Desk 1' },
    shift: { type: String, enum: ['Morning', 'Evening', 'Night'], default: 'Morning' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
receptionistSchema.pre('save', function (next) {
  if (!this.employeeCode) {
    this.employeeCode = `REC-${Math.floor(1000 + Math.random() * 9000)}`;
  }
  next();
});
export const Receptionist = mongoose.model('Receptionist', receptionistSchema);
