import mongoose, { Schema, Document } from 'mongoose';
import bcrypt from 'bcryptjs';
import { UserRole } from '../../common/permissions';

export interface IUser extends Document {
  name: string;
  email: string;
  username?: string;
  password: string;
  role: UserRole;
  permissions: string[];
  assignedBranch?: mongoose.Types.ObjectId;
  phone: string;
  isActive: boolean;
  lastLogin?: Date;
  comparePassword(candidate: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    username: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
    password: { type: String, required: true, minlength: 6, select: false },
    role: {
      type: String,
      enum: ['super_admin', 'hospital_admin', 'doctor', 'receptionist', 'patient'],
      default: 'patient',
      required: true,
    },
    permissions: { type: [String], default: [] },
    assignedBranch: { type: Schema.Types.ObjectId, ref: 'HospitalBranch', default: null },
    phone: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    lastLogin: { type: Date },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, assignedBranch: 1 });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function (candidate: string): Promise<boolean> {
  return bcrypt.compare(candidate, this.password);
};

export const User = mongoose.model<IUser>('User', userSchema);

const refreshTokenSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByTokenHash: { type: String, default: null },
  },
  { timestamps: true }
);
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);

const roleSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    description: { type: String, default: '' },
    permissions: { type: [String], default: [] },
  },
  { timestamps: true }
);
export const RoleModel = mongoose.model('Role', roleSchema);

const permissionSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    description: { type: String, default: '' },
    module: { type: String, default: 'general' },
  },
  { timestamps: true }
);
export const PermissionModel = mongoose.model('Permission', permissionSchema);
