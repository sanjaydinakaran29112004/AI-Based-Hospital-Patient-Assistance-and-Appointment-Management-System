import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hospital_management_test';
process.env.NODE_ENV = 'test';

import app from '../src/app';
import { ROLE_PERMISSIONS } from '../src/common/permissions';
import { User } from '../src/database/models/auth.models';

describe('Final End-to-End Acceptance Suite (All 5 Roles & 22 Workflows)', () => {
  let superAdminToken = '';
  let superAdminRefresh = '';
  let branchId = '';
  let deptId = '';
  let hospitalAdminToken = '';
  let doctorId = '';
  let doctorToken = '';
  let receptionistToken = '';
  let patientId = '';
  let patientToken = '';
  let appointmentId = '';
  let queueTokenId = '';
  let invoiceId = '';

  const futureDate = (daysAhead: number) => new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    await User.create({
      name: 'Accept Super Admin',
      email: 'super@accept.org',
      password: 'Password@123',
      role: 'super_admin',
      permissions: ROLE_PERMISSIONS.super_admin,
    });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Super Admin logs in, creates Branch, Department, and Hospital Admin', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'super@accept.org', password: 'Password@123' });
    expect(login.status).toBe(200);
    superAdminToken = login.body.accessToken;
    superAdminRefresh = login.body.refreshToken;

    const br = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Acceptance Campus', code: 'ACC', address: '100 Health Way', city: 'Metro', phone: '555-0001' });
    expect(br.status).toBe(201);
    branchId = br.body.data._id;

    const dept = await request(app)
      .post('/api/v1/departments')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Cardiology', code: 'CARD', description: 'Heart Care', branches: [branchId] });
    expect(dept.status).toBe(201);
    deptId = dept.body.data._id;

    const adm = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Branch Admin', email: 'badmin@accept.org', password: 'Password@123', role: 'hospital_admin', assignedBranch: branchId });
    expect(adm.status).toBe(201);

    const admLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'badmin@accept.org', password: 'Password@123' });
    expect(admLogin.status).toBe(200);
    hospitalAdminToken = admLogin.body.accessToken;

    // Hospital Admin cannot create a Branch (403)
    const forbiddenBr = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${hospitalAdminToken}`)
      .send({ name: 'Unauth', code: 'UN', address: 'X', city: 'Y', phone: '1' });
    expect(forbiddenBr.status).toBe(403);
  });

  it('Hospital Admin creates Doctor & Receptionist; Doctor sets schedule & leave', async () => {
    const docRes = await request(app)
      .post('/api/v1/doctors')
      .set('Authorization', `Bearer ${hospitalAdminToken}`)
      .send({
        name: 'Dr. Heart',
        email: 'doctor@accept.org',
        password: 'Password@123',
        department: deptId,
        specialization: 'Cardiology',
        qualification: 'MD',
        consultationFee: 140,
      });
    expect(docRes.status).toBe(201);
    doctorId = docRes.body.data._id;

    const recRes = await request(app)
      .post('/api/v1/receptionists')
      .set('Authorization', `Bearer ${hospitalAdminToken}`)
      .send({ name: 'Front Desk', email: 'rec@accept.org', password: 'Password@123', deskNumber: 'Desk 1', shift: 'Morning' });
    expect(recRes.status).toBe(201);

    const docLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'doctor@accept.org', password: 'Password@123' });
    expect(docLogin.status).toBe(200);
    doctorToken = docLogin.body.accessToken;

    const recLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'rec@accept.org', password: 'Password@123' });
    expect(recLogin.status).toBe(200);
    receptionistToken = recLogin.body.accessToken;

    // Doctor updates schedule for every day of week so test date is always open
    for (let day = 0; day < 7; day++) {
      const sRes = await request(app)
        .put(`/api/v1/schedules/${doctorId}`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ dayOfWeek: day, startTime: '09:00', endTime: '17:00', slotDurationMinutes: 30, isActive: true });
      expect(sRes.status).toBe(200);
    }

    const excRes = await request(app)
      .post(`/api/v1/schedules/${doctorId}/exceptions`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ date: futureDate(6), reason: 'Annual Leave' });
    expect(excRes.status).toBe(201);
  });

  it('Patient registers, logs in, discovers doctors, books, reschedules, and Receptionist books walk-in', async () => {
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Alice Patient', email: 'alice@accept.org', password: 'Password@123', primaryBranch: branchId });
    expect(reg.status).toBe(201);
    patientId = reg.body.user.patientId;
    patientToken = reg.body.accessToken;

    const disc = await request(app).get(`/api/v1/doctors?department=${deptId}`);
    expect(disc.status).toBe(200);
    expect(disc.body.data).toHaveLength(1);

    const d1 = futureDate(2);
    const d2 = futureDate(3);

    const book = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ doctorId, appointmentDate: d1, timeSlot: '09:30', reasonForVisit: 'Chest checkup' });
    expect(book.status).toBe(201);
    appointmentId = book.body.data._id;

    const resched = await request(app)
      .patch(`/api/v1/appointments/${appointmentId}/reschedule`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ appointmentDate: d2, timeSlot: '10:30', reason: 'Time change' });
    expect(resched.status).toBe(200);

    // Receptionist books a walk-in appointment on behalf of patient
    const walkInBook = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({ patientId, doctorId, appointmentDate: d2, timeSlot: '11:00', reasonForVisit: 'Walk-in follow-up', bookingType: 'Walk-In' });
    expect(walkInBook.status).toBe(201);
    expect(walkInBook.body.data.status).toBe('Confirmed');
  });

  it('Check-in -> Queue Token -> Doctor Consultation -> Completion -> Invoice -> Payment -> Receipt -> Notifications', async () => {
    const d2 = futureDate(3);

    const checkIn = await request(app)
      .patch(`/api/v1/appointments/${appointmentId}/status`)
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({ status: 'Checked In' });
    expect(checkIn.status).toBe(200);
    expect(checkIn.body.data.status).toBe('Waiting');

    const qList = await request(app)
      .get(`/api/v1/queue?date=${d2}`)
      .set('Authorization', `Bearer ${doctorToken}`);
    expect(qList.status).toBe(200);
    expect(qList.body.data).toHaveLength(1);
    queueTokenId = qList.body.data[0]._id;

    const callRes = await request(app)
      .patch(`/api/v1/queue/${queueTokenId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'In Progress' });
    expect(callRes.status).toBe(200);

    const compRes = await request(app)
      .patch(`/api/v1/queue/${queueTokenId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'Completed' });
    expect(compRes.status).toBe(200);

    const invList = await request(app)
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(invList.status).toBe(200);
    expect(invList.body.data).toHaveLength(1);
    invoiceId = invList.body.data[0]._id;

    // Patient cannot pay directly (403)
    const patPay = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/pay`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ method: 'Card (Simulated)' });
    expect(patPay.status).toBe(403);

    // Receptionist records payment (200)
    const recPay = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/pay`)
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({ method: 'Card (Simulated)' });
    expect(recPay.status).toBe(200);

    const receipt = await request(app)
      .get(`/api/v1/billing/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(receipt.status).toBe(200);
    expect(receipt.body.data.payments).toHaveLength(1);

    const notifs = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(notifs.status).toBe(200);
    expect(notifs.body.data.length).toBeGreaterThanOrEqual(3);
  });

  it('AI Assistance, Demand Forecasting, No-Show Prediction, Feedback, Tickets, Reports, and Logout', async () => {
    const aiChat = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ message: 'Which cardiology doctors are available?' });
    expect(aiChat.status).toBe(200);
    expect(aiChat.body.data.aiServiceAvailable).toBe(true);
    expect(aiChat.body.data.botResponse).toContain('Dr. Heart');

    const demand = await request(app)
      .post('/api/v1/ai/demand-forecast')
      .set('Authorization', `Bearer ${hospitalAdminToken}`)
      .send({ dayOfWeek: 1, departmentId: deptId, branchId });
    expect(demand.status).toBe(200);
    expect(demand.body.mlAvailable).toBe(true);

    const noshow = await request(app)
      .post('/api/v1/ai/no-show-risk')
      .set('Authorization', `Bearer ${hospitalAdminToken}`)
      .send({ appointmentId });
    expect(noshow.status).toBe(200);
    expect(noshow.body.mlAvailable).toBe(true);

    const fb = await request(app)
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ rating: 5, comment: 'Excellent experience', branch: branchId });
    expect(fb.status).toBe(201);

    const tkt = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ subject: 'Receipt question', category: 'Billing', branch: branchId, message: 'Can I get a copy?' });
    expect(tkt.status).toBe(201);

    const reply = await request(app)
      .post(`/api/v1/tickets/${tkt.body.data._id}/reply`)
      .set('Authorization', `Bearer ${hospitalAdminToken}`)
      .send({ message: 'Available in My Invoices.' });
    expect(reply.status).toBe(201);

    const rep = await request(app)
      .get('/api/v1/reports/summary')
      .set('Authorization', `Bearer ${hospitalAdminToken}`);
    expect(rep.status).toBe(200);
    expect(rep.body.data.totals.patients).toBe(1);

    const dash = await request(app)
      .get('/api/v1/dashboard/stats')
      .set('Authorization', `Bearer ${hospitalAdminToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.stats.operationalRevenue).toBe(140);

    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: superAdminRefresh });
    expect(logout.status).toBe(200);
  });
});
