import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hospital_management_test';
process.env.NODE_ENV = 'test';

import app from '../src/app';
import { env } from '../src/config/env';
import { ROLE_PERMISSIONS } from '../src/common/permissions';
import { User } from '../src/database/models/auth.models';
import { HospitalBranch, Department, Doctor, Patient } from '../src/database/models/org.models';
import { DoctorSchedule, Appointment, QueueToken } from '../src/database/models/clinical.models';
import { Invoice } from '../src/database/models/billing.models';

describe('Appointment Status Transition & Doctor Start/Complete Regression Tests', () => {
  let branch: any;
  let dept: any;
  let doctor1User: any;
  let doctor1: any;
  let doctor2User: any;
  let doctor2: any;
  let patientUser: any;
  let patient: any;
  let tokenDoc1: string;
  let tokenDoc2: string;
  let tokenPat: string;

  const futureDate = (daysAhead: number) => new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branch = await HospitalBranch.create({ name: 'Trans Branch', code: 'TRN', address: '1 St', city: 'City', phone: '111' });
    dept = await Department.create({ name: 'Cardio', code: 'CRD', description: 'Heart', branches: [branch._id] });

    doctor1User = await User.create({
      name: 'Dr. One',
      email: 'doc1@trans.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branch._id,
    });
    doctor1 = await Doctor.create({
      user: doctor1User._id,
      branch: branch._id,
      department: dept._id,
      specialization: 'Cardio',
      qualification: 'MD',
      consultationFee: 120,
    });

    doctor2User = await User.create({
      name: 'Dr. Two',
      email: 'doc2@trans.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branch._id,
    });
    doctor2 = await Doctor.create({
      user: doctor2User._id,
      branch: branch._id,
      department: dept._id,
      specialization: 'Cardio',
      qualification: 'MD',
      consultationFee: 120,
    });

    patientUser = await User.create({
      name: 'Pat One',
      email: 'pat@trans.org',
      password: 'Password@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
    });
    patient = await Patient.create({ user: patientUser._id, primaryBranch: branch._id });

    for (let day = 0; day < 7; day++) {
      await DoctorSchedule.create({
        doctor: doctor1._id,
        branch: branch._id,
        dayOfWeek: day,
        startTime: '09:00',
        endTime: '17:00',
        slotDurationMinutes: 30,
      });
    }

    tokenDoc1 = jwt.sign({ id: doctor1User._id.toString(), role: 'doctor' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenDoc2 = jwt.sign({ id: doctor2User._id.toString(), role: 'doctor' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenPat = jwt.sign({ id: patientUser._id.toString(), role: 'patient' }, env.jwtAccessSecret, { expiresIn: '15m' });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Pending -> Confirmed -> In Progress (Start) -> Completed (Complete) works, syncs queue & single invoice, and blocks replay', async () => {
    const date = futureDate(2);
    const book = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPat}`)
      .send({ doctorId: doctor1._id.toString(), appointmentDate: date, timeSlot: '09:00', reasonForVisit: 'Checkup' });
    expect(book.status).toBe(201);
    const aptId = book.body.data._id;

    // 1. Pending -> Confirmed
    const confirm = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenDoc1}`)
      .send({ status: 'Confirmed' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.status).toBe('Confirmed');

    // Unauthorized doctor cannot Start another doctor's appointment
    const unauthStart = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenDoc2}`)
      .send({ status: 'In Progress' });
    expect(unauthStart.status).toBe(403);

    // 2. Confirmed -> In Progress (Start button)
    const start = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenDoc1}`)
      .send({ status: 'In Progress' });
    expect(start.status).toBe(200);
    expect(start.body.data.status).toBe('In Progress');

    const queueTok = await QueueToken.findOne({ appointment: aptId });
    expect(queueTok).toBeTruthy();
    expect(queueTok?.status).toBe('In Progress');

    // 3. In Progress -> Completed (Complete button)
    const complete = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenDoc1}`)
      .send({ status: 'Completed' });
    expect(complete.status).toBe(200);
    expect(complete.body.data.status).toBe('Completed');

    const persisted = await Appointment.findById(aptId);
    expect(persisted?.status).toBe('Completed');

    const invoices = await Invoice.find({ appointment: aptId });
    expect(invoices).toHaveLength(1);

    // Completed appointment cannot be started again
    const restart = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenDoc1}`)
      .send({ status: 'In Progress' });
    expect(restart.status).toBe(400);
  });

  it('Cancelled appointment cannot be started', async () => {
    const date = futureDate(3);
    const book = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPat}`)
      .send({ doctorId: doctor1._id.toString(), appointmentDate: date, timeSlot: '10:00', reasonForVisit: 'Follow-up' });
    expect(book.status).toBe(201);
    const aptId = book.body.data._id;

    const cancel = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenDoc1}`)
      .send({ status: 'Cancelled', cancellationReason: 'Unavailable' });
    expect(cancel.status).toBe(200);

    const startCancelled = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenDoc1}`)
      .send({ status: 'In Progress' });
    expect(startCancelled.status).toBe(400);
  });

  it('Patient can soft-clear own appointment history without affecting other patients, admins, or invoices', async () => {
    const patBUser = await User.create({
      name: 'Patient B',
      email: 'patb_clear@test.org',
      password: 'Password@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
    });
    const patB = await Patient.create({ user: patBUser._id, primaryBranch: branch._id });
    const tokenPatB = jwt.sign({ id: patBUser._id.toString(), role: 'patient' }, env.jwtAccessSecret, { expiresIn: '15m' });

    const adminUser = await User.create({
      name: 'Branch Admin',
      email: 'admin_clear@test.org',
      password: 'Password@123',
      role: 'hospital_admin',
      permissions: ROLE_PERMISSIONS.hospital_admin,
      assignedBranch: branch._id,
    });
    const tokenAdmin = jwt.sign({ id: adminUser._id.toString(), role: 'hospital_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });

    const date = futureDate(4);
    const bookB = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPatB}`)
      .send({ doctorId: doctor1._id.toString(), appointmentDate: date, timeSlot: '09:00', reasonForVisit: 'Patient B checkup' });
    expect(bookB.status).toBe(201);

    // Non-patient cannot call my-history clear
    const docClear = await request(app)
      .delete('/api/v1/appointments/my-history')
      .set('Authorization', `Bearer ${tokenDoc1}`);
    expect(docClear.status).toBe(403);

    // Patient A clears their own history
    const clearRes = await request(app)
      .delete('/api/v1/appointments/my-history')
      .set('Authorization', `Bearer ${tokenPat}`);
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.deletedCount).toBeGreaterThanOrEqual(2);

    // Patient A sees 0 appointments
    const listPatA = await request(app)
      .get('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPat}`);
    expect(listPatA.status).toBe(200);
    expect(listPatA.body.data).toHaveLength(0);

    // Patient B's appointments remain untouched
    const listPatB = await request(app)
      .get('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPatB}`);
    expect(listPatB.status).toBe(200);
    expect(listPatB.body.data).toHaveLength(1);

    // Hospital Admin still sees all preserved appointment records and invoices remain intact
    const listAdmin = await request(app)
      .get('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenAdmin}`);
    expect(listAdmin.status).toBe(200);
    expect(listAdmin.body.data.length).toBeGreaterThanOrEqual(3);

    const invoices = await Invoice.find({ patient: patient._id });
    expect(invoices.length).toBeGreaterThanOrEqual(1);
  });
});
