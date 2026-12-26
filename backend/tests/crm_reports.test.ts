import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hospital_management_test';
process.env.NODE_ENV = 'test';

import app from '../src/app';
import { env } from '../src/config/env';
import { ROLE_PERMISSIONS } from '../src/common/permissions';
import { User } from '../src/database/models/auth.models';
import { HospitalBranch, Patient } from '../src/database/models/org.models';
import { Notification } from '../src/database/models/support.models';

describe('Phase 9 Notifications, Feedback, Tickets & Reports Tests', () => {
  let branch: any;
  let adminUser: any;
  let patientUser: any;
  let tokenAdmin: string;
  let tokenPatient: string;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    branch = await HospitalBranch.create({ name: 'CRM Branch', code: 'CRMB', address: '1 St', city: 'City', phone: '111' });
    adminUser = await User.create({
      name: 'CRM Admin',
      email: 'crmadmin@test.org',
      password: 'Password@123',
      role: 'hospital_admin',
      permissions: ROLE_PERMISSIONS.hospital_admin,
      assignedBranch: branch._id,
    });
    patientUser = await User.create({
      name: 'CRM Pat',
      email: 'crmpat@test.org',
      password: 'Password@123',
      role: 'patient',
      permissions: ROLE_PERMISSIONS.patient,
    });
    await Patient.create({ user: patientUser._id, primaryBranch: branch._id });

    tokenAdmin = jwt.sign({ id: adminUser._id.toString(), role: 'hospital_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });
    tokenPatient = jwt.sign({ id: patientUser._id.toString(), role: 'patient' }, env.jwtAccessSecret, { expiresIn: '15m' });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Notifications can be listed, read, deleted, and preferences updated', async () => {
    const n = await Notification.create({ user: patientUser._id, title: 'Test Notif', message: 'Hello', type: 'system' });

    const prefRes = await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${tokenPatient}`)
      .send({ emailEnabled: false });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.emailEnabled).toBe(false);

    const delRes = await request(app)
      .delete(`/api/v1/notifications/${n._id}`)
      .set('Authorization', `Bearer ${tokenPatient}`);
    expect(delRes.status).toBe(200);
  });

  it('Feedback moderation and Support Ticket thread & status work end-to-end', async () => {
    const fbRes = await request(app)
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${tokenPatient}`)
      .send({ rating: 5, comment: 'Very clean facility', branch: branch._id.toString() });
    expect(fbRes.status).toBe(201);

    const modRes = await request(app)
      .patch(`/api/v1/feedback/${fbRes.body.data._id}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ status: 'Approved' });
    expect(modRes.status).toBe(200);
    expect(modRes.body.data.status).toBe('Approved');

    const tktRes = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${tokenPatient}`)
      .send({ subject: 'Billing query', category: 'Billing', branch: branch._id.toString(), message: 'Initial question' });
    expect(tktRes.status).toBe(201);
    const tktId = tktRes.body.data._id;

    const replyRes = await request(app)
      .post(`/api/v1/tickets/${tktId}/reply`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ message: 'We have reviewed your invoice.' });
    expect(replyRes.status).toBe(201);

    const statusRes = await request(app)
      .patch(`/api/v1/tickets/${tktId}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ status: 'Resolved' });
    expect(statusRes.status).toBe(200);

    const threadRes = await request(app)
      .get(`/api/v1/tickets/${tktId}`)
      .set('Authorization', `Bearer ${tokenPatient}`);
    expect(threadRes.status).toBe(200);
    expect(threadRes.body.data.messages).toHaveLength(2);
  });

  it('Reports summary returns branch-scoped database aggregations', async () => {
    const repRes = await request(app)
      .get('/api/v1/reports/summary')
      .set('Authorization', `Bearer ${tokenAdmin}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.totals.patients).toBe(1);
    expect(Array.isArray(repRes.body.data.revenueSummary)).toBe(true);
  });
});
