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
import { DoctorSchedule, AppointmentStatusHistory } from '../src/database/models/clinical.models';

describe('Phase 3 Scheduling & Rescheduling Tests', () => {
  let branch: any;
  let dept: any;
  let doctorUser: any;
  let doctor: any;
  let patientUser: any;
  let patient: any;
  let tokenDoctor: string;
  let tokenPatient: string;

  const futureDate = (daysAhead: number) => {
    const d = new Date(Date.now() + daysAhead * 86400000);
    return d.toISOString().slice(0, 10);
  };

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branch = await HospitalBranch.create({ name: 'Sched Branch', code: 'SCH', address: '1 St', city: 'City', phone: '111' });
    dept = await Department.create({ name: 'Ortho', code: 'ORT', description: 'Bones', branches: [branch._id] });

    doctorUser = await User.create({
      name: 'Sched Doc',
      email: 'scheddoc@test.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branch._id,
    });
    doctor = await Doctor.create({
      user: doctorUser._id,
      branch: branch._id,
      department: dept._id,
      specialization: 'Ortho',
      qualification: 'MD',
      consultationFee: 90,
    });

    patientUser = await User.create({
      name: 'Sched Pat',
      email: 'schedpat@test.org',
      password: 'Password@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
    });
    patient = await Patient.create({ user: patientUser._id, primaryBranch: branch._id });

    for (let day = 0; day < 7; day++) {
      await DoctorSchedule.create({
        doctor: doctor._id,
        branch: branch._id,
        dayOfWeek: day,
        startTime: '09:00',
        endTime: '17:00',
        breakStart: '13:00',
        breakEnd: '14:00',
        slotDurationMinutes: 30,
      });
    }

    tokenDoctor = jwt.sign({ id: doctorUser._id.toString(), role: 'doctor' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenPatient = jwt.sign({ id: patientUser._id.toString(), role: 'patient' }, env.jwtAccessSecret, { expiresIn: '15m' });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Doctor can mark an unavailable date exception, blocking slots and bookings', async () => {
    const offDate = futureDate(2);
    const addRes = await request(app)
      .post(`/api/v1/schedules/${doctor._id}/exceptions`)
      .set('Authorization', `Bearer ${tokenDoctor}`)
      .send({ date: offDate, reason: 'Medical Conference' });
    expect(addRes.status).toBe(201);

    const slotsRes = await request(app).get(`/api/v1/schedules/${doctor._id}/slots?date=${offDate}`);
    expect(slotsRes.status).toBe(200);
    expect(slotsRes.body.slots).toEqual([]);

    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPatient}`)
      .send({ doctorId: doctor._id.toString(), appointmentDate: offDate, timeSlot: '10:00', reasonForVisit: 'Knee check' });
    expect(bookRes.status).toBe(400);

    const delRes = await request(app)
      .delete(`/api/v1/schedules/${doctor._id}/exceptions/${addRes.body.data._id}`)
      .set('Authorization', `Bearer ${tokenDoctor}`);
    expect(delRes.status).toBe(200);
  });

  it('Patient can book, reschedule to a valid slot, and release previous slot', async () => {
    const date1 = futureDate(3);
    const date2 = futureDate(4);

    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tokenPatient}`)
      .send({ doctorId: doctor._id.toString(), appointmentDate: date1, timeSlot: '09:00', reasonForVisit: 'Initial visit' });
    expect(bookRes.status).toBe(201);
    const aptId = bookRes.body.data._id;

    const resched = await request(app)
      .patch(`/api/v1/appointments/${aptId}/reschedule`)
      .set('Authorization', `Bearer ${tokenPatient}`)
      .send({ appointmentDate: date2, timeSlot: '14:30', reason: 'Schedule conflict' });
    expect(resched.status).toBe(200);
    expect(resched.body.data.appointmentDate).toBe(date2);
    expect(resched.body.data.timeSlot).toBe('14:30');

    // Old slot on date1 should now be available again
    const slotsDate1 = await request(app).get(`/api/v1/schedules/${doctor._id}/slots?date=${date1}`);
    const slot0900 = slotsDate1.body.slots.find((s: any) => s.time === '09:00');
    expect(slot0900.available).toBe(true);

    const history = await AppointmentStatusHistory.find({ appointment: aptId });
    expect(history.length).toBeGreaterThanOrEqual(2);
  });
});
