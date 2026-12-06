import { describe, expect, test, vi, afterEach } from 'vitest';
vi.mock('../src/models/Experiment.js', () => ({
  default: { find: vi.fn(), aggregate: vi.fn() },
}));
import Experiment from '../src/models/Experiment.js';
import repository from '../src/repositories/v1/ExperimentRepository.js';
import { getAccessibleExperiments, getExperimentById } from '../src/controllers/v1/experimentController.js';
import service from '../src/services/v1/ExperimentService.js';
afterEach(() => vi.restoreAllMocks());
function results(rows) {
  Experiment.aggregate.mockClear();
  Experiment.aggregate.mockResolvedValue(rows);
}
describe('activity ownership', () => {
  test('queries own activities and foreign published activities', async () => {
    results([]);
    await repository.findAccessible('owner');
    const pipeline = Experiment.aggregate.mock.calls[0][0];
    expect(pipeline[1].$match.$and[0]).toEqual({ $or: [{ user: 'owner' }, { isPublished: true }] });
  });
  test('combines ownership, search and cursor before paginating', async () => {
    results(Array.from({ length: 11 }, (_, i) => ({
      _id: String(i).padStart(24, '0'),
      id: String(i).padStart(24, '0'),
    })));
    const page = await repository.findAccessible('owner', true, '012345678901234567890123', 'my activity');
    const pipeline = Experiment.aggregate.mock.calls[0][0];
    const conditions = pipeline[1].$match.$and;
    expect(conditions[0]).toEqual({ user: 'owner' });
    expect(conditions[1].name.test('My great activity')).toBe(true);
    expect(conditions[2]._id.$gt.toString()).toBe('012345678901234567890123');
    expect(pipeline[3].$limit).toBe(11);
    expect(page.experiments).toHaveLength(10);
    expect(page.nextCursor).toBe('000000000000000000000009');
  });
  test('final full page has no next cursor', async () => {
    results(Array.from({ length: 10 }, (_, i) => ({
      _id: String(i).padStart(24, '0'),
      id: String(i).padStart(24, '0'),
    })));
    expect((await repository.findAccessible('owner')).nextCursor).toBeNull();
  });
  test('uses authenticated user for ownership', async () => {
    const spy = vi.spyOn(service, 'findAccessible').mockResolvedValue({ experiments: [] });
    await getAccessibleExperiments({ auth: { payload: { id: 'owner' } }, query: { ownedOnly: 'true', userId: 'other' } }, { json: vi.fn() }, vi.fn());
    expect(spy).toHaveBeenCalledWith('owner', true, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
  });
  test.each([{ ownedOnly: 'invalid' }, { lastActivityId: 'invalid' }, { text: {} }])('rejects invalid filters %j', async (query) => {
    const next = vi.fn();
    await getAccessibleExperiments({ query }, {}, next);
    expect(next.mock.calls[0][0].statusCode).toBe(400);
  });
  test.each([true, false])('foreign read requires publication: %s', async (isPublished) => {
    vi.spyOn(service, 'findByIdPopulated').mockResolvedValue({ user: { id: 'other' }, isPublished });
    const next = vi.fn();
    const res = { json: vi.fn() };
    await getExperimentById({ params: { id: 'activity' }, auth: { payload: { id: 'owner' } } }, res, next);
    if (isPublished) expect(res.json).toHaveBeenCalled();
    else expect(next.mock.calls[0][0].statusCode).toBe(403);
  });
  test('foreign published activity remains uneditable', async () => {
    vi.spyOn(service, 'findById').mockResolvedValue({ user: { id: 'other' }, isPublished: true });
    await expect(service.checkEditable('activity', 'owner')).rejects.toMatchObject({ statusCode: 403 });
  });
});
