import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../src/repositories/v1/LeiaRepository.js', () => ({
  default: { findById: vi.fn(), create: vi.fn() },
}));
vi.mock('../src/services/v1/PersonaService.js', () => ({ default: { findById: vi.fn(), publish: vi.fn() } }));
vi.mock('../src/services/v1/BehaviourService.js', () => ({ default: { findById: vi.fn(), publish: vi.fn() } }));
vi.mock('../src/services/v1/ProblemService.js', () => ({ default: { findById: vi.fn(), publish: vi.fn() } }));
vi.mock('../src/services/v1/ExperimentService.js', () => ({ default: {} }));
vi.mock('../src/services/v1/RubricService.js', () => ({
  default: { findById: vi.fn(), publish: vi.fn() },
}));
vi.mock('../src/utils/entity.js', () => ({
  canAccess: vi.fn(),
  createUnauthorizedError: vi.fn(),
  findEntity: vi.fn(async (identifier) => ({
    _id: `${identifier}-id`,
    toJSON: () => ({ id: `${identifier}-id`, isPublished: false, spec: {} }),
  })),
}));
vi.mock('../src/utils/leia.js', () => ({
  checkConstraints: vi.fn(),
  resolveExtensions: vi.fn((entities) => entities),
  resolveOverrides: vi.fn((entities) => entities),
  resolvePlaceholders: vi.fn((entities) => entities),
  synchronizeProcessTypes: vi.fn((entities) => entities),
}));
vi.mock('../src/utils/authClient.js', () => ({
  populateUserInEntity: vi.fn((entity) => entity),
}));

import PersonaService from '../src/services/v1/PersonaService.js';
import ProblemService from '../src/services/v1/ProblemService.js';
import BehaviourService from '../src/services/v1/BehaviourService.js';
import LeiaRepository from '../src/repositories/v1/LeiaRepository.js';
import RubricService from '../src/services/v1/RubricService.js';
import LeiaService from '../src/services/v1/LeiaService.js';

describe('LEIA rubric snapshot', () => {
  beforeEach(() => vi.clearAllMocks());

  test('resolves an accessible rubric and embeds it in the new LEIA', async () => {
    const context = { userId: 'user-1', role: 'instructor' };
    RubricService.findById.mockResolvedValue({
      _id: 'rubric-1',
      apiVersion: 'v1',
      metadata: { name: 'Interview rubric' },
      isPublished: true,
      spec: { sections: [{ title: 'General', weight: 100, levels: ['B'], criteria: [] }] },
    });
    LeiaRepository.create.mockImplementation(async (value) => value);

    const created = await LeiaService.create({
      apiVersion: 'v1',
      metadata: { name: 'Interview practice', version: '1.0.0' },
      spec: {
        persona: 'persona',
        behaviour: 'behaviour',
        problem: 'problem',
        rubric: 'rubric-1',
      },
    }, context);

    expect(RubricService.findById).toHaveBeenCalledWith('rubric-1', context);
    expect(created.spec.rubricId).toBe('rubric-1');
    expect(created.spec.rubric).toEqual({
      _id: 'rubric-1',
      apiVersion: 'v1',
      metadata: { name: 'Interview rubric' },
      spec: { sections: [{ title: 'General', weight: 100, levels: ['B'], criteria: [] }] },
    });
  });

  test('publishes an unpublished rubric when admin publishes the LEIA', async () => {
    const context = { userId: 'admin-1', role: 'admin' };
    RubricService.findById.mockResolvedValue({
      _id: 'rubric-2',
      apiVersion: 'v1',
      metadata: { name: 'Draft rubric' },
      isPublished: false,
      spec: { sections: [{ title: 'General', weight: 100, levels: ['B'], criteria: [] }] },
    });
    LeiaRepository.create.mockImplementation(async (value) => value);

    await LeiaService.create({
      apiVersion: 'v1',
      metadata: { name: 'Published LEIA', version: '1.0.0' },
      spec: {
        persona: 'persona',
        behaviour: 'behaviour',
        problem: 'problem',
        rubric: 'rubric-2',
      },
    }, context, true);

    expect(RubricService.publish).toHaveBeenCalledWith('rubric-2', context);
  });
});

describe('publishing an existing LEIA', () => {
  const admin = { role: 'admin', userId: 'another-user' };
  const services = [PersonaService, BehaviourService, ProblemService, RubricService];
  let leia;

  beforeEach(() => {
    vi.clearAllMocks();
    for (const service of services) service.findById.mockResolvedValue({ isPublished: false });
    leia = {
      user: 'owner',
      isPublished: false,
      spec: {
        personaId: 'p', behaviourId: 'b', problemId: 'q', rubricId: 'r',
        persona: { name: 'Original' }, behaviour: {}, problem: {}, rubric: { spec: {} },
      },
      markModified: vi.fn(),
      save: vi.fn(),
    };
    LeiaRepository.findById.mockResolvedValue(leia);
  });

  test.each(['advanced', 'instructor', undefined])('rejects role %s even for the owner', async (role) => {
    await expect(LeiaService.publish('id', { role, userId: 'owner' })).rejects.toMatchObject({ statusCode: 403 });
    expect(LeiaRepository.findById).not.toHaveBeenCalled();
  });

  test('publishes the referenced versions and preserves snapshot content', async () => {
    await LeiaService.publish('id', admin);
    services.forEach((service, i) => expect(service.publish).toHaveBeenCalledWith('pbqr'[i], admin));
    expect(leia.isPublished).toBe(true);
    expect(leia.spec.persona.name).toBe('Original');
    for (const key of ['persona', 'behaviour', 'problem']) {
      expect(leia.spec[key].isPublished).toBe(true);
      expect(leia.markModified).toHaveBeenCalledWith('spec.' + key + '.isPublished');
    }
    await LeiaService.publish('id', admin);
    expect(leia.save).toHaveBeenCalledTimes(1);
  });

  test('supports no rubric and skips public resources', async () => {
    delete leia.spec.rubric;
    delete leia.spec.rubricId;
    PersonaService.findById.mockResolvedValue({ isPublished: true });
    await LeiaService.publish('id', admin);
    expect(RubricService.findById).not.toHaveBeenCalled();
    expect(PersonaService.publish).not.toHaveBeenCalled();
    expect(leia.save).toHaveBeenCalledOnce();
  });

  test('checks all resources before publication', async () => {
    RubricService.findById.mockRejectedValueOnce(new Error('Missing rubric'));
    await expect(LeiaService.publish('id', admin)).rejects.toThrow('Missing rubric');
    for (const service of services) expect(service.publish).not.toHaveBeenCalled();
    expect(leia.save).not.toHaveBeenCalled();
  });
});
