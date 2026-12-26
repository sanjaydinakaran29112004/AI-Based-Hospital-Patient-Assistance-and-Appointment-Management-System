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
import { DoctorSchedule, Appointment, QueueToken } from '../src/database/models/clinical.models';
import { Invoice } from '../src/database/models/billing.models';
import { AIConversation } from '../src/database/models/support.models';

describe('Phase 2 Security & Authorization Tests', () => {
  let branchA: any;
  let branchB: any;
  let dept: any;
  let doctorAUser: any;
  let doctorA: any;
  let doctorBUser: any;
  let doctorB: any;
  let patient1User: any;
  let patient1: any;
  let patient2User: any;
  let patient2: any;
  let receptionAUser: any;

  let tokenPatient1: string;
  let tokenPatient2: string;
  let tokenDoctorA: string;
  let tokenReceptionA: string;

  let invoiceBranchA: any;
  let invoiceBranchB: any;
  let aptBranchB: any;
  let queueBranchB: any;

  const signToken = (id: string, role: string) =>
    jwt.sign({ id, role }, env.jwtAccessSecret, { expiresIn: '15m' });

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branchA = await HospitalBranch.create({ name: 'Test Branch A', code: 'TBA', address: '1 A St', city: 'City', phone: '111' });
    branchB = await HospitalBranch.create({ name: 'Test Branch B', code: 'TBB', address: '2 B St', city: 'City', phone: '222' });
    dept = await Department.create({ name: 'Cardiology Test', code: 'CARDT', description: 'Heart', branches: [branchA._id, branchB._id] });

    doctorAUser = await User.create({
      name: 'Doc A',
      email: 'doca@test.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branchA._id,
    });
    doctorA = await Doctor.create({
      user: doctorAUser._id,
      branch: branchA._id,
      department: dept._id,
      specialization: 'Cardio',
      qualification: 'MD',
      consultationFee: 100,
    });

    doctorBUser = await User.create({
      name: 'Doc B',
      email: 'docb@test.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branchB._id,
    });
    doctorB = await Doctor.create({
      user: doctorBUser._id,
      branch: branchB._id,
      department: dept._id,
      specialization: 'Cardio',
      qualification: 'MD',
      consultationFee: 120,
    });

    patient1User = await User.create({
      name: 'Patient One',
      email: 'pat1@test.org',
      password: 'Password@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
    });
    patient1 = await Patient.create({ user: patient1User._id, primaryBranch: branchA._id });

    patient2User = await User.create({
      name: 'Patient Two',
      email: 'pat2@test.org',
      password: 'Password@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
    });
    patient2 = await Patient.create({ user: patient2User._id, primaryBranch: branchB._id });

    receptionAUser = await User.create({
      name: 'Reception A',
      email: 'reca@test.org',
      password: 'Password@123',
      role: 'receptionist',
      permissions: ROLE_PERMISSIONS.receptionist,
      assignedBranch: branchA._id,
    });
    await Receptionist.create({ user: receptionAUser._id, branch: branchA._id });

    await DoctorSchedule.create({
      doctor: doctorA._id,
      branch: branchA._id,
      dayOfWeek: new Date(Date.now() + 86400000).getUTCDay(),
      startTime: '09:00',
      endTime: '17:00',
      slotDurationMinutes: 30,
    });

    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const aptBranchA = await Appointment.create({
      branch: branchA._id,
      patient: patient1._id,
      doctor: doctorA._id,
      department: dept._id,
      appointmentDate: tomorrow,
      timeSlot: '09:00',
      status: 'Completed',
      reasonForVisit: 'Checkup',
    });

    aptBranchB = await Appointment.create({
      branch: branchB._id,
      patient: patient2._id,
      doctor: doctorB._id,
      department: dept._id,
      appointmentDate: tomorrow,
      timeSlot: '10:00',
      status: 'Waiting',
      reasonForVisit: 'Checkup B',
    });

    queueBranchB = await QueueToken.create({
      tokenNumber: 'T-001',
      queueDate: tomorrow,
      branch: branchB._id,
      doctor: doctorB._id,
      appointment: aptBranchB._id,
      patient: patient2._id,
      status: 'Waiting',
    });

    invoiceBranchA = await Invoice.create({
      branch: branchA._id,
      appointment: aptBranchA._id,
      patient: patient1._id,
      consultationFee: 100,
      totalAmount: 100,
      status: 'Issued',
      paymentStatus: 'Pending',
    });

    invoiceBranchB = await Invoice.create({
      branch: branchB._id,
      appointment: aptBranchB._id,
      patient: patient2._id,
      consultationFee: 120,
      totalAmount: 120,
      status: 'Issued',
      paymentStatus: 'Pending',
    });

    await AIConversation.create({
      user: patient1User._id,
      sessionId: `user-${patient1User._id.toString()}`,
      userMessage: 'Private patient 1 query',
      botResponse: 'Private response',
    });
    await AIConversation.create({
      user: null,
      sessionId: 'visitor-session-1234567890',
      userMessage: 'Anon visitor query',
      botResponse: 'Anon response',
    });

    tokenPatient1 = signToken(patient1User._id.toString(), 'patient');
    tokenPatient2 = signToken(patient2User._id.toString(), 'patient');
    tokenDoctorA = signToken(doctorAUser._id.toString(), 'doctor');
    tokenReceptionA = signToken(receptionAUser._id.toString(), 'receptionist');
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('2.1 Patient cannot mark any invoice as paid directly (403)', async () => {
    const res1 = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceBranchA._id}/pay`)
      .set('Authorization', `Bearer ${tokenPatient1}`)
      .send({ method: 'Card (Simulated)' });
    expect(res1.status).toBe(403);

    const res2 = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceBranchB._id}/pay`)
      .set('Authorization', `Bearer ${tokenPatient1}`)
      .send({ method: 'Card (Simulated)' });
    expect(res2.status).toBe(403);
  });

  it('2.1 Patient cannot view another patient invoice via GET /billing/invoices/:id (403)', async () => {
    const res = await request(app)
      .get(`/api/v1/billing/invoices/${invoiceBranchB._id}`)
      .set('Authorization', `Bearer ${tokenPatient1}`);
    expect(res.status).toBe(403);

    const ownRes = await request(app)
      .get(`/api/v1/billing/invoices/${invoiceBranchA._id}`)
      .set('Authorization', `Bearer ${tokenPatient1}`);
    expect(ownRes.status).toBe(200);
  });

  it('2.1 Receptionist cannot pay invoice from another branch (403), but can pay own branch (200)', async () => {
    const crossBranch = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceBranchB._id}/pay`)
      .set('Authorization', `Bearer ${tokenReceptionA}`)
      .send({ method: 'Cash' });
    expect(crossBranch.status).toBe(403);

    const ownBranch = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceBranchA._id}/pay`)
      .set('Authorization', `Bearer ${tokenReceptionA}`)
      .send({ method: 'Cash' });
    expect(ownBranch.status).toBe(200);
    expect(ownBranch.body.data.invoice.paymentStatus).toBe('Paid');
  });

  it('2.4 Doctor sees only own branch/assigned invoices, not other branches', async () => {
    const res = await request(app)
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokenDoctorA}`);
    expect(res.status).toBe(200);
    const ids = res.body.data.map((inv: any) => inv._id.toString());
    expect(ids).toContain(invoiceBranchA._id.toString());
    expect(ids).not.toContain(invoiceBranchB._id.toString());
  });

  it('2.5 Receptionist cannot read or modify another branch appointment (403)', async () => {
    const getRes = await request(app)
      .get(`/api/v1/appointments/${aptBranchB._id}`)
      .set('Authorization', `Bearer ${tokenReceptionA}`);
    expect(getRes.status).toBe(403);

    const patchRes = await request(app)
      .patch(`/api/v1/appointments/${aptBranchB._id}/status`)
      .set('Authorization', `Bearer ${tokenReceptionA}`)
      .send({ status: 'Cancelled', cancellationReason: 'Test' });
    expect(patchRes.status).toBe(403);
  });

  it('2.5 Doctor and Receptionist cannot update another doctor/branch queue token (403)', async () => {
    const docRes = await request(app)
      .patch(`/api/v1/queue/${queueBranchB._id}/status`)
      .set('Authorization', `Bearer ${tokenDoctorA}`)
      .send({ status: 'In Progress' });
    expect(docRes.status).toBe(403);

    const recRes = await request(app)
      .patch(`/api/v1/queue/${queueBranchB._id}/status`)
      .set('Authorization', `Bearer ${tokenReceptionA}`)
      .send({ status: 'In Progress' });
    expect(recRes.status).toBe(403);
  });

  it('2.5 Patient cannot force Walk-In auto-confirmation on POST /appointments', async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const res = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPatient1}`)
      .send({
        doctorId: doctorA._id.toString(),
        appointmentDate: tomorrow,
        timeSlot: '11:00',
        reasonForVisit: 'Attempt auto-confirm bypass',
        bookingType: 'Walk-In',
      });
    expect(res.status).toBe(201);
    expect(res.body.data.bookingType).toBe('Online');
    expect(res.body.data.status).toBe('Pending');
  });

  it('2.3 AI chat history isolates authenticated users and rejects shared default anonymous sessionIds', async () => {
    const sharedAnon = await request(app).get('/api/v1/ai/history?sessionId=public-session');
    expect(sharedAnon.status).toBe(400);

    const p2History = await request(app)
      .get('/api/v1/ai/history')
      .set('Authorization', `Bearer ${tokenPatient2}`);
    expect(p2History.status).toBe(200);
    expect(p2History.body.data).toHaveLength(0);

    const p1History = await request(app)
      .get('/api/v1/ai/history')
      .set('Authorization', `Bearer ${tokenPatient1}`);
    expect(p1History.status).toBe(200);
    expect(p1History.body.data).toHaveLength(1);
    expect(p1History.body.data[0].userMessage).toBe('Private patient 1 query');
  });

  it('2.7 Mass assignment blocked on POST /feedback (status remains Pending Review)', async () => {
    const res = await request(app)
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${tokenPatient1}`)
      .send({ rating: 5, comment: 'Great care', status: 'Approved' });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('Pending Review');
  });
});
