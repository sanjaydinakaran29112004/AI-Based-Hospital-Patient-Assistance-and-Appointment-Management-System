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
import { DoctorSchedule, Appointment, AppointmentStatusHistory } from '../src/database/models/clinical.models';
import { Invoice } from '../src/database/models/billing.models';

describe('Phase 6 Queue & Billing Integration Tests', () => {
  let branch: any;
  let dept: any;
  let doctorUser: any;
  let doctor: any;
  let patientUser: any;
  let patient: any;
  let recUser: any;
  let tokenRec: string;
  let tokenDoc: string;
  let tokenPat: string;

  const futureDate = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branch = await HospitalBranch.create({ name: 'QB Branch', code: 'QBB', address: '1 St', city: 'City', phone: '111' });
    dept = await Department.create({ name: 'Neuro', code: 'NEU', description: 'Brain', branches: [branch._id] });

    doctorUser = await User.create({
      name: 'QB Doc',
      email: 'qbdoc@test.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branch._id,
    });
    doctor = await Doctor.create({
      user: doctorUser._id,
      branch: branch._id,
      department: dept._id,
      specialization: 'Neuro',
      qualification: 'MD',
      consultationFee: 150,
    });

    patientUser = await User.create({
      name: 'QB Pat',
      email: 'qbpat@test.org',
      password: 'Password@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
    });
    patient = await Patient.create({ user: patientUser._id, primaryBranch: branch._id });

    recUser = await User.create({
      name: 'QB Rec',
      email: 'qbrec@test.org',
      password: 'Password@123',
      role: 'receptionist',
      permissions: ROLE_PERMISSIONS.receptionist,
      assignedBranch: branch._id,
    });
    await Receptionist.create({ user: recUser._id, branch: branch._id });

    const d = futureDate();
    const [y, m, day] = d.split('-').map(Number);
    await DoctorSchedule.create({
      doctor: doctor._id,
      branch: branch._id,
      dayOfWeek: new Date(Date.UTC(y, m - 1, day)).getUTCDay(),
      startTime: '09:00',
      endTime: '17:00',
      slotDurationMinutes: 30,
    });

    tokenRec = jwt.sign({ id: recUser._id.toString(), role: 'receptionist' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenDoc = jwt.sign({ id: doctorUser._id.toString(), role: 'doctor' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenPat = jwt.sign({ id: patientUser._id.toString(), role: 'patient' }, env.jwtAccessSecret, { expiresIn: '15m' });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Check-in -> Queue Call -> Queue Complete auto-generates Invoice & records payment receipt', async () => {
    const date = futureDate();
    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPat}`)
      .send({ doctorId: doctor._id.toString(), appointmentDate: date, timeSlot: '10:00', reasonForVisit: 'Migraine' });
    expect(bookRes.status).toBe(201);
    const aptId = bookRes.body.data._id;

    // Receptionist checks in patient -> atomic T-001 queue token
    const checkInRes = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${tokenRec}`)
      .send({ status: 'Checked In' });
    expect(checkInRes.status).toBe(200);
    expect(checkInRes.body.data.status).toBe('Waiting');

    const queueList = await request(app)
      .get(`/api/v1/queue?date=${date}`)
      .set('Authorization', `Bearer ${tokenDoc}`);
    expect(queueList.status).toBe(200);
    expect(queueList.body.data).toHaveLength(1);
    const tokenId = queueList.body.data[0]._id;
    expect(queueList.body.data[0].tokenNumber).toBe('T-001');

    // Doctor calls patient
    const callRes = await request(app)
      .patch(`/api/v1/queue/${tokenId}/status`)
      .set('Authorization', `Bearer ${tokenDoc}`)
      .send({ status: 'In Progress' });
    expect(callRes.status).toBe(200);

    // Doctor completes via queue -> must auto-generate Invoice & update Appointment
    const compRes = await request(app)
      .patch(`/api/v1/queue/${tokenId}/status`)
      .set('Authorization', `Bearer ${tokenDoc}`)
      .send({ status: 'Completed' });
    expect(compRes.status).toBe(200);

    const updatedApt = await Appointment.findById(aptId);
    expect(updatedApt?.status).toBe('Completed');
    expect(updatedApt?.completedAt).toBeTruthy();

    const hist = await AppointmentStatusHistory.find({ appointment: aptId });
    expect(hist.length).toBeGreaterThanOrEqual(4);

    const inv = await Invoice.findOne({ appointment: aptId });
    expect(inv).toBeTruthy();
    expect(inv?.totalAmount).toBe(150);

    // Receptionist records Cash payment -> receipt shows PaymentRecord
    const payRes = await request(app)
      .post(`/api/v1/billing/invoices/${inv!._id}/pay`)
      .set('Authorization', `Bearer ${tokenRec}`)
      .send({ method: 'Cash' });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.invoice.paymentStatus).toBe('Paid');

    const receiptRes = await request(app)
      .get(`/api/v1/billing/invoices/${inv!._id}`)
      .set('Authorization', `Bearer ${tokenPat}`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.payments).toHaveLength(1);
    expect(receiptRes.body.data.payments[0].method).toBe('Cash');
  });
});
