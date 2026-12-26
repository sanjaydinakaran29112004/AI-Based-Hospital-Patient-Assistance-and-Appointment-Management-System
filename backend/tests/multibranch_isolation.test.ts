import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hospital_management_test';
process.env.NODE_ENV = 'test';

import app from '../src/app';
import { env } from '../src/config/env';
import { ROLE_PERMISSIONS } from '../src/common/permissions';
import { User } from '../src/database/models/auth.models';
import { HospitalBranch, Department, Doctor, Patient, Receptionist } from '../src/database/models/org.models';
import { FAQ } from '../src/database/models/support.models';

describe('Multi-Branch Data Isolation Across All 3 Branches & 5 Roles', () => {
  let branchA: any;
  let branchB: any;
  let branchC: any;
  let deptA: any;
  let deptB: any;
  let tokenSA: string;
  let tokenAdminA: string;
  let tokenRecA: string;
  let docB: any;
  let patA: any;
  let patB: any;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branchA = await HospitalBranch.create({ name: 'Central Campus', code: 'CENT', address: '1 C', city: 'Metro', phone: '101' });
    branchB = await HospitalBranch.create({ name: 'North Wing', code: 'NRTH', address: '2 N', city: 'Metro', phone: '102' });
    branchC = await HospitalBranch.create({ name: 'Westside Clinic', code: 'WEST', address: '3 W', city: 'Metro', phone: '103' });

    deptA = await Department.create({ name: 'Central Cardio', code: 'CCARD', description: 'Cardio', branches: [branchA._id] });
    deptB = await Department.create({ name: 'North Neuro', code: 'NNEUR', description: 'Neuro', branches: [branchB._id] });

    const sa = await User.create({ name: 'SA', email: 'mb_sa@test.org', password: 'Password@123', role: 'super_admin', permissions: ROLE_PERMISSIONS.super_admin });
    const adminA = await User.create({ name: 'Admin A', email: 'mb_aa@test.org', password: 'Password@123', role: 'hospital_admin', permissions: ROLE_PERMISSIONS.hospital_admin, assignedBranch: branchA._id });
    const recAUser = await User.create({ name: 'Rec A', email: 'mb_ra@test.org', password: 'Password@123', role: 'receptionist', permissions: ROLE_PERMISSIONS.receptionist, assignedBranch: branchA._id });
    await Receptionist.create({ user: recAUser._id, branch: branchA._id });

    const docAUser = await User.create({ name: 'Doc A', email: 'mb_da@test.org', password: 'Password@123', role: 'doctor', permissions: ROLE_PERMISSIONS.doctor, assignedBranch: branchA._id });
    await Doctor.create({ user: docAUser._id, branch: branchA._id, department: deptA._id, specialization: 'Cardio', qualification: 'MD', consultationFee: 100 });

    const docBUser = await User.create({ name: 'Doc B', email: 'mb_db@test.org', password: 'Password@123', role: 'doctor', permissions: ROLE_PERMISSIONS.doctor, assignedBranch: branchB._id });
    docB = await Doctor.create({ user: docBUser._id, branch: branchB._id, department: deptB._id, specialization: 'Neuro', qualification: 'MD', consultationFee: 120 });

    const patAUser = await User.create({ name: 'Pat A', email: 'mb_pa@test.org', password: 'Password@123', role: 'patient', permissions: ROLE_PERMISSIONS.patient });
    patA = await Patient.create({ user: patAUser._id, primaryBranch: branchA._id });

    const patBUser = await User.create({ name: 'Pat B', email: 'mb_pb@test.org', password: 'Password@123', role: 'patient', permissions: ROLE_PERMISSIONS.patient });
    patB = await Patient.create({ user: patBUser._id, primaryBranch: branchB._id });

    await FAQ.create({ question: 'Global FAQ', answer: 'Global', branch: null });
    await FAQ.create({ question: 'Branch B FAQ', answer: 'North Only', branch: branchB._id });

    tokenSA = jwt.sign({ id: sa._id.toString(), role: 'super_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenAdminA = jwt.sign({ id: adminA._id.toString(), role: 'hospital_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenRecA = jwt.sign({ id: recAUser._id.toString(), role: 'receptionist' }, env.jwtAccessSecret, { expiresIn: '15m' });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Super Admin sees consolidated branchComparison in All Branches mode and isolated stats when branch is selected', async () => {
    const allRes = await request(app).get('/api/v1/dashboard/stats').set('Authorization', `Bearer ${tokenSA}`);
    expect(allRes.status).toBe(200);
    expect(allRes.body.stats.totalBranches).toBe(3);
    expect(allRes.body.branchComparison).toHaveLength(3);

    const centRes = await request(app).get(`/api/v1/dashboard/stats?branch=${branchA._id}`).set('Authorization', `Bearer ${tokenSA}`);
    expect(centRes.status).toBe(200);
    expect(centRes.body.stats.totalBranches).toBe(1);
    expect(centRes.body.stats.activeDoctors).toBe(1);
    expect(centRes.body.stats.totalPatients).toBe(1);
    expect(centRes.body.branchComparison).toHaveLength(0);
  });

  it('Hospital Admin cannot bypass assignedBranch via manipulated branch query or edit another branch department/FAQ', async () => {
    const spoofRes = await request(app).get(`/api/v1/patients?branch=${branchB._id}&limit=50`).set('Authorization', `Bearer ${tokenAdminA}`);
    expect(spoofRes.status).toBe(200);
    expect(spoofRes.body.data.every((p: any) => p._id === patA._id.toString())).toBe(true);
    expect(spoofRes.body.data.some((p: any) => p._id === patB._id.toString())).toBe(false);

    const deptEdit = await request(app)
      .put(`/api/v1/departments/${deptB._id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ name: 'Hijacked' });
    expect(deptEdit.status).toBe(403);

    const faqB = await FAQ.findOne({ branch: branchB._id });
    const faqDel = await request(app).delete(`/api/v1/faqs/${faqB!._id}`).set('Authorization', `Bearer ${tokenAdminA}`);
    expect(faqDel.status).toBe(403);
  });

  it('Receptionist in Branch A cannot book with a Doctor in Branch B', async () => {
    const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const res = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenRecA}`)
      .send({
        patientId: patA._id.toString(),
        doctorId: docB._id.toString(),
        appointmentDate: date,
        timeSlot: '10:00',
        reasonForVisit: 'Cross-branch attempt',
      });
    expect(res.status).toBe(403);
  });

  it('Public FAQ endpoint returns global FAQs by default and includes branch FAQs when branch is selected', async () => {
    const publicRes = await request(app).get('/api/v1/faqs');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.some((f: any) => f.question === 'Global FAQ')).toBe(true);
    expect(publicRes.body.data.some((f: any) => f.question === 'Branch B FAQ')).toBe(false);

    const branchBRes = await request(app).get(`/api/v1/faqs?branch=${branchB._id}`);
    expect(branchBRes.status).toBe(200);
    expect(branchBRes.body.data.some((f: any) => f.question === 'Global FAQ')).toBe(true);
    expect(branchBRes.body.data.some((f: any) => f.question === 'Branch B FAQ')).toBe(true);

    const allRes = await request(app).get('/api/v1/faqs?scope=all');
    expect(allRes.status).toBe(200);
    expect(allRes.body.data).toHaveLength(2);
  });

  it('Super Admin creates a new branch with Hospital Admin atomically and non-SuperAdmin is rejected', async () => {
    const payload = {
      name: 'MedCare South Campus',
      code: 'STH',
      email: 'south@medcare.org',
      phone: '555-0190',
      address: '450 Healthcare Blvd',
      city: 'Metro',
      state: 'NY',
      pinCode: '10001',
      isActive: true,
      operatingHours: 'Mon-Sat 08:00-20:00',
      departmentIds: [deptA._id.toString()],
      adminName: 'Anita Verma',
      adminEmail: 'anita.south@medcare.org',
      adminPhone: '555-0191',
      adminUsername: 'anita.south',
      adminPassword: 'Password@123',
      adminConfirmPassword: 'Password@123',
    };

    const nonSa = await request(app)
      .post('/api/v1/branches/with-admin')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send(payload);
    expect(nonSa.status).toBe(403);

    const createRes = await request(app)
      .post('/api/v1/branches/with-admin')
      .set('Authorization', `Bearer ${tokenSA}`)
      .send(payload);
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.branch.code).toBe('STH');
    expect(createRes.body.data.admin.role).toBe('hospital_admin');
    expect(createRes.body.data.admin.password).toBeUndefined();

    const newBranchId = createRes.body.data.branch._id;
    expect(createRes.body.data.admin.assignedBranch).toBe(newBranchId);

    // Duplicate branch code should fail cleanly with 409 without creating an orphan admin
    const dupRes = await request(app)
      .post('/api/v1/branches/with-admin')
      .set('Authorization', `Bearer ${tokenSA}`)
      .send({ ...payload, name: 'Other Name', adminEmail: 'other_admin@medcare.org', adminUsername: 'other.admin' });
    expect(dupRes.status).toBe(409);
    const orphanAdmin = await User.findOne({ email: 'other_admin@medcare.org' });
    expect(orphanAdmin).toBeNull();

    // New admin can log in and receives hospital_admin role + assignedBranch
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'anita.south@medcare.org', password: 'Password@123' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('hospital_admin');
    expect(loginRes.body.user.assignedBranch).toBe(newBranchId);

    // Branch details endpoint returns branch, admin, and assigned department
    const detailsRes = await request(app)
      .get(`/api/v1/branches/${newBranchId}/details`)
      .set('Authorization', `Bearer ${tokenSA}`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.body.data.admins).toHaveLength(1);
    expect(detailsRes.body.data.departments.some((d: any) => d._id === deptA._id.toString())).toBe(true);

    // Hospital Admin A cannot view South Campus branch details
    const crossDetails = await request(app)
      .get(`/api/v1/branches/${newBranchId}/details`)
      .set('Authorization', `Bearer ${tokenAdminA}`);
    expect(crossDetails.status).toBe(403);
  });

  it('Dashboard analytics endpoint returns role-scoped & branch-isolated chart datasets for all ranges', async () => {
    const saAll = await request(app).get('/api/v1/dashboard/analytics?range=12m').set('Authorization', `Bearer ${tokenSA}`);
    expect(saAll.status).toBe(200);
    expect(saAll.body.charts.branchPatientComparison.length).toBeGreaterThanOrEqual(3);
    expect(saAll.body.charts.staffDistribution.length).toBeGreaterThanOrEqual(3);

    const saCent = await request(app).get(`/api/v1/dashboard/analytics?range=30d&branch=${branchA._id}`).set('Authorization', `Bearer ${tokenSA}`);
    expect(saCent.status).toBe(200);
    expect(saCent.body.charts.branchPatientComparison).toHaveLength(1);
    expect(saCent.body.charts.branchPatientComparison[0].name).toBe('CENT');

    const haRes = await request(app).get(`/api/v1/dashboard/analytics?range=7d&branch=${branchB._id}`).set('Authorization', `Bearer ${tokenAdminA}`);
    expect(haRes.status).toBe(200);
    expect(Array.isArray(haRes.body.charts.dailyRegistrations)).toBe(true);
    expect(Array.isArray(haRes.body.charts.doctorAvailability)).toBe(true);

    const recRes = await request(app).get('/api/v1/dashboard/analytics?range=today').set('Authorization', `Bearer ${tokenRecA}`);
    expect(recRes.status).toBe(200);
    expect(Array.isArray(recRes.body.charts.queueStats)).toBe(true);

    const tokenPatA = jwt.sign({ id: patA.user.toString(), role: 'patient' }, env.jwtAccessSecret, { expiresIn: '15m' });
    const patRes = await request(app).get('/api/v1/dashboard/analytics?range=30d').set('Authorization', `Bearer ${tokenPatA}`);
    expect(patRes.status).toBe(200);
    expect(Array.isArray(patRes.body.charts.billingSummary)).toBe(true);
  });
});
