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
import { DoctorSchedule } from '../src/database/models/clinical.models';

describe('User Creation Cross-Module Integration Tests (All 5 Roles)', () => {
  let branch: any;
  let dept: any;
  let superAdminUser: any;
  let tokenSuperAdmin: string;

  const futureWeekday = () => {
    const d = new Date(Date.now() + 2 * 86400000);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return d.toISOString().slice(0, 10);
  };

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branch = await HospitalBranch.create({ name: 'Integration Branch', code: 'INT', address: '1 Main', city: 'Metro', phone: '555-0100' });
    dept = await Department.create({ name: 'Cardiology', code: 'CARD', description: 'Heart', branches: [branch._id] });

    superAdminUser = await User.create({
      name: 'Root Super Admin',
      email: 'root_sa@test.org',
      password: 'Password@123',
      role: 'super_admin',
      permissions: ROLE_PERMISSIONS.super_admin,
    });
    tokenSuperAdmin = jwt.sign({ id: superAdminUser._id.toString(), role: 'super_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Rejects incomplete doctor creation without leaving an orphaned User record', async () => {
    const badRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        name: 'Incomplete Doc',
        email: 'incomplete_doc@test.org',
        password: 'Password@123',
        role: 'doctor',
        assignedBranch: branch._id.toString(),
      });
    expect(badRes.status).toBe(400);
    const orphan = await User.findOne({ email: 'incomplete_doc@test.org' });
    expect(orphan).toBeNull();
  });

  it('Integrates Doctor, Patient, Receptionist, Hospital Admin, and Super Admin across all modules', async () => {
    // 1. Create Doctor via /users
    const docCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        name: 'Dr. Integration One',
        email: 'doc_int@test.org',
        password: 'Password@123',
        role: 'doctor',
        assignedBranch: branch._id.toString(),
        department: dept._id.toString(),
        specialization: 'Cardiology',
        qualification: 'MBBS, MD',
        experienceYears: 8,
        consultationFee: 120,
      });
    expect(docCreate.status).toBe(201);
    expect(docCreate.body.profile).toBeTruthy();
    const docProfileId = docCreate.body.profile._id;
    const docUserId = docCreate.body.data._id;

    // Default Mon-Fri schedules created
    const schedules = await DoctorSchedule.find({ doctor: docProfileId });
    expect(schedules).toHaveLength(5);

    // Appears in Doctor directory / Patient Find Doctors
    const docsList = await request(app).get('/api/v1/doctors');
    expect(docsList.status).toBe(200);
    expect(docsList.body.data.some((d: any) => d._id === docProfileId)).toBe(true);

    // Doctor can log in and view profile & dashboard
    const docLogin = await request(app).post('/api/v1/auth/login').send({ email: 'doc_int@test.org', password: 'Password@123' });
    expect(docLogin.status).toBe(200);
    expect(docLogin.body.user.role).toBe('doctor');
    const docToken = docLogin.body.accessToken;

    const docMe = await request(app).get('/api/v1/doctors/me/profile').set('Authorization', `Bearer ${docToken}`);
    expect(docMe.status).toBe(200);
    expect(docMe.body.data._id).toBe(docProfileId);

    const docDash = await request(app).get('/api/v1/dashboard/stats').set('Authorization', `Bearer ${docToken}`);
    expect(docDash.status).toBe(200);

    // 2. Create Patient via /users
    const patCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        name: 'Patient Integration One',
        email: 'pat_int@test.org',
        password: 'Password@123',
        role: 'patient',
        assignedBranch: branch._id.toString(),
        gender: 'Female',
        bloodGroup: 'A+',
      });
    expect(patCreate.status).toBe(201);
    const patProfileId = patCreate.body.profile._id;

    const patLogin = await request(app).post('/api/v1/auth/login').send({ email: 'pat_int@test.org', password: 'Password@123' });
    expect(patLogin.status).toBe(200);
    expect(patLogin.body.user.role).toBe('patient');
    const patToken = patLogin.body.accessToken;

    const patMe = await request(app).get('/api/v1/patients/me').set('Authorization', `Bearer ${patToken}`);
    expect(patMe.status).toBe(200);
    expect(patMe.body.data._id).toBe(patProfileId);

    // 3. Create Receptionist via /users
    const recCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        name: 'Receptionist Integration',
        email: 'rec_int@test.org',
        password: 'Password@123',
        role: 'receptionist',
        assignedBranch: branch._id.toString(),
        deskNumber: 'Desk 3',
        shift: 'Morning',
      });
    expect(recCreate.status).toBe(201);
    const recProfileId = recCreate.body.profile._id;

    const recList = await request(app).get('/api/v1/receptionists').set('Authorization', `Bearer ${tokenSuperAdmin}`);
    expect(recList.status).toBe(200);
    expect(recList.body.data.some((r: any) => r._id === recProfileId)).toBe(true);

    const recLogin = await request(app).post('/api/v1/auth/login').send({ email: 'rec_int@test.org', password: 'Password@123' });
    expect(recLogin.status).toBe(200);
    expect(recLogin.body.user.role).toBe('receptionist');
    const recToken = recLogin.body.accessToken;

    // Receptionist sees the new Patient in dropdown API & books appointment with the new Doctor
    const recPatients = await request(app).get('/api/v1/patients?limit=200').set('Authorization', `Bearer ${recToken}`);
    expect(recPatients.status).toBe(200);
    expect(recPatients.body.data.some((p: any) => p._id === patProfileId)).toBe(true);

    const aptDate = futureWeekday();
    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: patProfileId,
        doctorId: docProfileId,
        appointmentDate: aptDate,
        timeSlot: '09:00',
        reasonForVisit: 'Integration checkup',
        bookingType: 'Walk-In',
      });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.status).toBe('Confirmed');
    const aptId = bookRes.body.data._id;

    // Doctor sees the appointment and transitions Confirmed -> In Progress -> Completed
    const docApts = await request(app).get('/api/v1/appointments').set('Authorization', `Bearer ${docToken}`);
    expect(docApts.status).toBe(200);
    expect(docApts.body.data.some((a: any) => a._id === aptId)).toBe(true);

    const startRes = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${docToken}`)
      .send({ status: 'In Progress' });
    expect(startRes.status).toBe(200);

    const completeRes = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${docToken}`)
      .send({ status: 'Completed' });
    expect(completeRes.status).toBe(200);

    // 4. Create Hospital Admin via /users
    const haCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        name: 'Hospital Admin Integration',
        email: 'ha_int@test.org',
        password: 'Password@123',
        role: 'hospital_admin',
        assignedBranch: branch._id.toString(),
      });
    expect(haCreate.status).toBe(201);
    const haLogin = await request(app).post('/api/v1/auth/login').send({ email: 'ha_int@test.org', password: 'Password@123' });
    expect(haLogin.status).toBe(200);
    expect(haLogin.body.user.role).toBe('hospital_admin');

    // 5. Create Super Admin via /users
    const saCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        name: 'Second Super Admin',
        email: 'sa2_int@test.org',
        password: 'Password@123',
        role: 'super_admin',
      });
    expect(saCreate.status).toBe(201);
    const saLogin = await request(app).post('/api/v1/auth/login').send({ email: 'sa2_int@test.org', password: 'Password@123' });
    expect(saLogin.status).toBe(200);
    expect(saLogin.body.user.role).toBe('super_admin');

    // 6. Deactivating Doctor user syncs Doctor.isActive=false, blocks login, and preserves appointment history
    const toggleDoc = await request(app)
      .patch(`/api/v1/users/${docUserId}/toggle-status`)
      .set('Authorization', `Bearer ${tokenSuperAdmin}`);
    expect(toggleDoc.status).toBe(200);

    const docRecord = await Doctor.findById(docProfileId);
    expect(docRecord?.isActive).toBe(false);

    const blockedLogin = await request(app).post('/api/v1/auth/login').send({ email: 'doc_int@test.org', password: 'Password@123' });
    expect(blockedLogin.status).toBe(403);

    const activeDocs = await request(app).get('/api/v1/doctors');
    expect(activeDocs.body.data.some((d: any) => d._id === docProfileId)).toBe(false);
  });

  it('Completes legacy doctor-role user profile via admin complete-profile and doctor self complete-profile', async () => {
    const legacyAdminTarget = await User.create({
      name: 'Legacy Admin Doc',
      email: 'legacy_admin_doc@test.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
    });

    const usersList = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${tokenSuperAdmin}`);
    expect(usersList.status).toBe(200);
    const listedLegacy = usersList.body.data.find((u: any) => u._id === legacyAdminTarget._id.toString());
    expect(listedLegacy.profileCompleted).toBe(false);

    const adminComplete = await request(app)
      .post(`/api/v1/users/${legacyAdminTarget._id}/complete-profile`)
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        assignedBranch: branch._id.toString(),
        department: dept._id.toString(),
        specialization: 'Cardiology',
        qualification: 'MBBS, MD',
      });
    expect(adminComplete.status).toBe(201);

    const docsAfterAdmin = await request(app).get('/api/v1/doctors');
    expect(docsAfterAdmin.body.data.some((d: any) => d.user?._id === legacyAdminTarget._id.toString())).toBe(true);

    const legacySelfTarget = await User.create({
      name: 'Legacy Self Doc',
      email: 'legacy_self_doc@test.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
    });
    const selfToken = jwt.sign({ id: legacySelfTarget._id.toString(), role: 'doctor' }, env.jwtAccessSecret, { expiresIn: '15m' });

    const selfComplete = await request(app)
      .post('/api/v1/doctors/me/complete-profile')
      .set('Authorization', `Bearer ${selfToken}`)
      .send({
        branch: branch._id.toString(),
        department: dept._id.toString(),
        specialization: 'Cardiology',
        qualification: 'MBBS',
      });
    expect(selfComplete.status).toBe(201);

    const docsAfterSelf = await request(app).get('/api/v1/doctors');
    expect(docsAfterSelf.body.data.some((d: any) => d.user?._id === legacySelfTarget._id.toString())).toBe(true);
  });
});
