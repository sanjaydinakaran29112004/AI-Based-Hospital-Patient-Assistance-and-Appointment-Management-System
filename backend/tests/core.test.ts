import request from 'supertest';
import app from '../src/app';
import { generateTimeSlots } from '../src/common/slotGenerator';

describe('Core Enterprise Backend Tests', () => {
  it('generateTimeSlots skips break window accurately', () => {
    const slots = generateTimeSlots('12:00', '15:00', 30, '13:00', '14:00');
    expect(slots).toEqual(['12:00', '12:30', '14:00', '14:30']);
  });

  it('GET /api/v1/health returns 200 ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('ok');
  });

  it('GET /api/v1/appointments rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/appointments');
    expect(res.status).toBe(401);
  });
});
