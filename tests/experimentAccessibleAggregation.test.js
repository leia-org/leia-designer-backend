import { describe, expect, test, vi } from 'vitest';
import mongoose from 'mongoose';

vi.mock('../src/models/Experiment.js', () => ({
  default: {
    aggregate: vi.fn().mockResolvedValue([]),
  },
}));

import Experiment from '../src/models/Experiment.js';
import repository from '../src/repositories/v1/ExperimentRepository.js';

describe('accessible experiment aggregation', () => {
  test('casts the authenticated owner id to ObjectId for the aggregation match', async () => {
    const userId = new mongoose.Types.ObjectId().toString();

    await repository.findAccessible(userId, false, undefined, undefined, undefined, undefined, undefined, 'lastUpdated', 'desc');

    const pipeline = Experiment.aggregate.mock.calls[0][0];
    const ownerFilter = pipeline[1].$match.$and[0].$or[0].user;
    expect(ownerFilter).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(ownerFilter.toString()).toBe(userId);
  });

  test('filters modes on the embedded experiment LEIA configuration', async () => {
    Experiment.aggregate.mockClear();
    await repository.findAccessible('owner', false, undefined, undefined, undefined, true, undefined);

    const pipeline = Experiment.aggregate.mock.calls[0][0];
    expect(pipeline[1].$match.$and).toContainEqual({
      'leias.configuration.mode': 'standard',
    });
    expect(pipeline[1].$match.$and).not.toContainEqual({
      'leias.leia.configuration.mode': 'standard',
    });
  });
});
