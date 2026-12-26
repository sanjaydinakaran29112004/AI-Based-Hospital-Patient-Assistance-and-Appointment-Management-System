import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hospital_management_test';
process.env.NODE_ENV = 'test';

import app from '../src/app';
import { env } from '../src/config/env';
import { ROLE_PERMISSIONS } from '../src/common/permissions';
import { User } from '../src/database/models/auth.models';
import { HospitalBranch, Department } from '../src/database/models/org.models';

describe('Phase 4 & 5 Patient, Doctor & Receptionist Management Tests', () => {
  let branchA: any;
  let branchB: any;
  let dept: any;
  let adminAUser: any;
  let tokenAdminA: string;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branchA = await HospitalBranch.create({ name: 'People Branch A', code: 'PBA', address: '1 A', city: 'City', phone: '111' });
    branchB = await HospitalBranch.create({ name: 'People Branch B', code: 'PBB', address: '2 B', city: 'City', phone: '222' });
    dept = await Department.create({ name: 'General', code: 'GEN', description: 'General', branches: [branchA._id, branchB._id] });

    adminAUser = await User.create({
      name: 'Admin A',
      email: 'admina@test.org',
      password: 'Password@123',
      role: 'hospital_admin',
      permissions: ROLE_PERMISSIONS.hospital_admin,
      assignedBranch: branchA._id,
    });
    tokenAdminA = jwt.sign({ id: adminAUser._id.toString(), role: 'hospital_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Branch Admin can create, edit, and toggle a doctor in their branch', async () => {
    const createRes = await request(app)
      .post('/api/v1/doctors')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({
        name: 'Dr. Jane Smith',
        email: 'jane@test.org',
        department: dept._id.toString(),
        specialization: 'General',
        qualification: 'MD',
        consultationFee: 110,
      });
    expect(createRes.status).toBe(201);
    const docId = createRes.body.data._id;

    const editRes = await request(app)
      .put(`/api/v1/doctors/${docId}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ consultationFee: 135, roomNumber: 'Room 305' });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.consultationFee).toBe(135);

    const toggleRes = await request(app)
      .patch(`/api/v1/doctors/${docId}/toggle-status`)
      .set('Authorization', `Bearer ${tokenAdminA}`);
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.data.isActive).toBe(false);
  });

  it('Branch Admin can create, list, edit, and toggle a receptionist, scoped to their branch', async () => {
    const createRes = await request(app)
      .post('/api/v1/receptionists')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ name: 'Rec One', email: 'rec1@test.org', deskNumber: 'Desk 3', shift: 'Evening' });
    expect(createRes.status).toBe(201);
    const recId = createRes.body.data._id;

    const listRes = await request(app)
      .get('/api/v1/receptionists')
      .set('Authorization', `Bearer ${tokenAdminA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const editRes = await request(app)
      .put(`/api/v1/receptionists/${recId}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ shift: 'Night', deskNumber: 'Desk 4' });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.shift).toBe('Night');

    const toggleRes = await request(app)
      .patch(`/api/v1/receptionists/${recId}/toggle-status`)
      .set('Authorization', `Bearer ${tokenAdminA}`);
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.data.isActive).toBe(false);
  });

  it('Staff can register walk-in patient, detect duplicate, view detail, and edit', async () => {
    const walkInRes = await request(app)
      .post('/api/v1/patients/walk-in')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ name: 'Walk In Pat', email: 'walkin@test.org', bloodGroup: 'O+' });
    expect(walkInRes.status).toBe(201);
    const patId = walkInRes.body.data._id;

    const dupRes = await request(app)
      .post('/api/v1/patients/walk-in')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ name: 'Walk In Pat', email: 'walkin@test.org' });
    expect(dupRes.status).toBe(409);

    const getRes = await request(app)
      .get(`/api/v1/patients/${patId}`)
      .set('Authorization', `Bearer ${tokenAdminA}`);
    expect(getRes.status).toBe(200);

    const putRes = await request(app)
      .put(`/api/v1/patients/${patId}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ allergies: 'Penicillin' });
    expect(putRes.status).toBe(200);
    expect(putRes.body.data.allergies).toBe('Penicillin');
  });

  it('Receptionist fetches branch-scoped patients with limit=200 and searches by name/email/phone', async () => {
    const recUser = await User.create({
      name: 'Rec List Tester',
      email: 'reclist@test.org',
      password: 'Password@123',
      role: 'receptionist',
      permissions: ROLE_PERMISSIONS.receptionist,
      assignedBranch: branchA._id,
    });
    const tokenRec = jwt.sign({ id: recUser._id.toString(), role: 'receptionist' }, env.jwtAccessSecret, { expiresIn: '15m' });

    const adminBUser = await User.create({
      name: 'Admin B',
      email: 'adminb_pat@test.org',
      password: 'Password@123',
      role: 'hospital_admin',
      permissions: ROLE_PERMISSIONS.hospital_admin,
      assignedBranch: branchB._id,
    });
    const tokenAdminB = jwt.sign({ id: adminBUser._id.toString(), role: 'hospital_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });

    await request(app)
      .post('/api/v1/patients/walk-in')
      .set('Authorization', `Bearer ${tokenAdminB}`)
      .send({ name: 'Branch B Only Patient', email: 'branchb_pat@test.org', phone: '9998887777' });

    const listRes = await request(app)
      .get('/api/v1/patients?limit=200')
      .set('Authorization', `Bearer ${tokenRec}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((p: any) => p.user?.email === 'walkin@test.org')).toBe(true);
    expect(listRes.body.data.some((p: any) => p.user?.email === 'branchb_pat@test.org')).toBe(false);

    const searchRes = await request(app)
      .get('/api/v1/patients?search=walkin@test.org&limit=200')
      .set('Authorization', `Bearer ${tokenRec}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.length).toBe(1);
    expect(searchRes.body.data[0].user.name).toBe('Walk In Pat');
  });
});
