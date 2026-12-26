import mongoose from 'mongoose';
import request from 'supertest';

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hospital_management_test';
process.env.NODE_ENV = 'test';

import app from '../src/app';
import { ROLE_PERMISSIONS, UserRole } from '../src/common/permissions';
import { User } from '../src/database/models/auth.models';

describe('Global Profile Update & Immutability Tests (All 5 Roles)', () => {
  const roles: UserRole[] = ['super_admin', 'hospital_admin', 'doctor', 'receptionist', 'patient'];

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await mongoose.connection.dropDatabase();

    for (const role of roles) {
      await User.create({
        name: `Initial ${role}`,
        email: `${role}@profiletest.org`,
        password: 'Password@123',
        role,
        permissions: ROLE_PERMISSIONS[role],
      });
    }
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  it('Rejects unauthenticated profile update with 401', async () => {
    const res = await request(app).put('/api/v1/auth/profile').send({ name: 'Hacker' });
    expect(res.status).toBe(401);
  });

  it.each(roles)('Role %s can update own name, persists on /auth/me, and blocks email/role modification', async (role) => {
    const email = `${role}@profiletest.org`;
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password@123' });
    expect(login.status).toBe(200);
    const token = login.body.accessToken;

    // Attempt email modification -> rejected (400)
    const emailAttempt = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: `Updated ${role}`, email: 'hijack@profiletest.org' });
    expect(emailAttempt.status).toBe(400);

    // Attempt role modification -> rejected (400)
    const roleAttempt = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: `Updated ${role}`, role: 'super_admin' });
    expect(roleAttempt.status).toBe(400);

    // Valid name update -> 200
    const newName = `Verified ${role} Name`;
    const updateRes = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: newName });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.user.name).toBe(newName);
    expect(updateRes.body.user.email).toBe(email);
    expect(updateRes.body.user.role).toBe(role);

    // Verify persistence via GET /auth/me
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.name).toBe(newName);
    expect(meRes.body.user.email).toBe(email);
    expect(meRes.body.user.role).toBe(role);
  });
});
