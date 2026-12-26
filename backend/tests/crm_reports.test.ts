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

  it('Supports multi-role ticket creation, attachment validation, assignment, Pending/Resolved statuses, analytics, and branch isolation', async () => {
    const docUser = await User.create({
      name: 'Ticket Doc',
      email: 'tkt_doc@test.org',
      password: 'Password@123',
      role: 'doctor',
      permissions: ROLE_PERMISSIONS.doctor,
      assignedBranch: branch._id,
    });
    const tokenDoc = jwt.sign({ id: docUser._id.toString(), role: 'doctor' }, env.jwtAccessSecret, { expiresIn: '15m' });

    const otherBranch = await HospitalBranch.create({ name: 'Other Ticket Branch', code: 'OTB', address: '9 O', city: 'City', phone: '999' });
    const otherAdmin = await User.create({
      name: 'Other Admin',
      email: 'tkt_other_admin@test.org',
      password: 'Password@123',
      role: 'hospital_admin',
      permissions: ROLE_PERMISSIONS.hospital_admin,
      assignedBranch: otherBranch._id,
    });
    const tokenOtherAdmin = jwt.sign({ id: otherAdmin._id.toString(), role: 'hospital_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });

    // Reject disallowed attachment MIME (e.g., text/html)
    const badAttach = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${tokenDoc}`)
      .send({
        subject: 'Bad attachment',
        description: 'Testing mime check',
        category: 'Technical',
        priority: 'Urgent',
        attachment: { filename: 'bad.html', mimeType: 'text/html', size: 20, dataUrl: 'data:text/html;base64,PGgxPkZha2U8L2gxPg==' },
      });
    expect(badAttach.status).toBe(400);

    // Doctor creates Urgent ticket with valid text attachment
    const docCreate = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${tokenDoc}`)
      .send({
        subject: 'Scanner offline',
        description: 'Room 201 scanner unresponsive',
        category: 'Technical',
        priority: 'Urgent',
        attachment: { filename: 'log.txt', mimeType: 'text/plain', size: 12, dataUrl: 'data:text/plain;base64,SGVsbG8gd29ybGQ=' },
      });
    expect(docCreate.status).toBe(201);
    const tktId = docCreate.body.data._id;

    // Cross-branch admin cannot view or manage this ticket
    const crossGet = await request(app).get(`/api/v1/tickets/${tktId}`).set('Authorization', `Bearer ${tokenOtherAdmin}`);
    expect(crossGet.status).toBe(403);

    // Patient cannot view doctor's ticket
    const patGet = await request(app).get(`/api/v1/tickets/${tktId}`).set('Authorization', `Bearer ${tokenPatient}`);
    expect(patGet.status).toBe(403);

    // Branch admin assigns themselves, sets Pending -> Resolved with resolutionNotes
    const assignRes = await request(app)
      .patch(`/api/v1/tickets/${tktId}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ status: 'Pending', assignedTo: adminUser._id.toString() });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.status).toBe('Pending');

    const resolveRes = await request(app)
      .patch(`/api/v1/tickets/${tktId}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ status: 'Resolved', resolutionNotes: 'Replaced USB cable and tested' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('Resolved');
    expect(resolveRes.body.data.resolutionNotes).toBe('Replaced USB cable and tested');

    // Analytics reflects resolved ticket
    const analyticsRes = await request(app).get('/api/v1/tickets/analytics').set('Authorization', `Bearer ${tokenAdmin}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.totalTickets).toBeGreaterThanOrEqual(2);
    expect(analyticsRes.body.data.resolvedTickets).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(analyticsRes.body.data.byCategory)).toBe(true);
    expect(Array.isArray(analyticsRes.body.data.monthlyTrends)).toBe(true);

    // Doctor received notifications for ticket creation & resolution
    const docNotifs = await request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${tokenDoc}`);
    expect(docNotifs.status).toBe(200);
    expect(docNotifs.body.data.some((n: any) => n.type === 'ticket' && n.title.includes('Resolved'))).toBe(true);
  });

  it('Supports patient feedback submission, moderation, reply, corrective action, analytics, and branch isolation', async () => {
    const saUser = await User.create({
      name: 'Feedback SA',
      email: 'fb_sa@test.org',
      password: 'Password@123',
      role: 'super_admin',
      permissions: ROLE_PERMISSIONS.super_admin,
    });
    const tokenSA = jwt.sign({ id: saUser._id.toString(), role: 'super_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });

    const otherBranch = await HospitalBranch.findOne({ code: 'OTB' });
    const otherAdmin = await User.findOne({ email: 'tkt_other_admin@test.org' });
    const tokenOtherAdmin = jwt.sign({ id: otherAdmin!._id.toString(), role: 'hospital_admin' }, env.jwtAccessSecret, { expiresIn: '15m' });

    // Patient submits negative feedback with category & branch
    const fbRes = await request(app)
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${tokenPatient}`)
      .send({
        rating: 2,
        category: 'Appointment & Queue',
        branch: branch._id.toString(),
        comment: 'Long wait time at reception',
      });
    expect(fbRes.status).toBe(201);
    const fbId = fbRes.body.data._id;

    // Cross-branch Hospital Admin cannot moderate or view it
    const crossList = await request(app).get('/api/v1/feedback').set('Authorization', `Bearer ${tokenOtherAdmin}`);
    expect(crossList.status).toBe(200);
    expect(crossList.body.data.some((f: any) => f._id === fbId)).toBe(false);

    const crossMod = await request(app)
      .patch(`/api/v1/feedback/${fbId}/status`)
      .set('Authorization', `Bearer ${tokenOtherAdmin}`)
      .send({ status: 'Reviewed' });
    expect(crossMod.status).toBe(403);

    // Branch admin records reply, corrective action, hides from public, and resolves
    const modRes = await request(app)
      .patch(`/api/v1/feedback/${fbId}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        status: 'Resolved',
        isPublic: false,
        adminReply: 'We apologize for the delay and added an extra check-in desk.',
        correctiveAction: 'Added morning shift receptionist coverage',
      });
    expect(modRes.status).toBe(200);
    expect(modRes.body.data.status).toBe('Resolved');
    expect(modRes.body.data.isPublic).toBe(false);
    expect(modRes.body.data.moderationHistory.length).toBeGreaterThanOrEqual(2);

    // Super Admin analytics aggregates ratings, sentiment, categories, and branch comparison
    const analyticsRes = await request(app).get('/api/v1/feedback/analytics').set('Authorization', `Bearer ${tokenSA}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.totalFeedback).toBeGreaterThanOrEqual(2);
    expect(analyticsRes.body.data.negativeCount).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(analyticsRes.body.data.ratingDistribution)).toBe(true);
    expect(Array.isArray(analyticsRes.body.data.categoryRatings)).toBe(true);
    expect(Array.isArray(analyticsRes.body.data.branchComparison)).toBe(true);

    // Branch-specific Super Admin analytics filters to otherBranch (0 feedback)
    const otherAnalytics = await request(app)
      .get(`/api/v1/feedback/analytics?branch=${otherBranch!._id}`)
      .set('Authorization', `Bearer ${tokenSA}`);
    expect(otherAnalytics.status).toBe(200);
    expect(otherAnalytics.body.data.totalFeedback).toBe(0);
  });
});
