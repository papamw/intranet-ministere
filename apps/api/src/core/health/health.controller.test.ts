import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller.js';

describe('GET /api/health', () => {
  it('répond status ok', async () => {
    const mod = await Test.createTestingModule({ controllers: [HealthController] }).compile();
    expect(mod.get(HealthController).check()).toEqual({ status: 'ok' });
  });
});
