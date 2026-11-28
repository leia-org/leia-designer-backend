import { describe, expect, test } from 'vitest';
import {
  stageOrchestrationValidator,
  updateExperimentOrchestrationValidator,
  updateExperimentStagesValidator,
} from '../src/validators/v1/experimentValidator.js';

describe('experiment orchestration validation', () => {
  test('accepts a text MultiLEIA virtual graph configuration', async () => {
    const value = await stageOrchestrationValidator.validateAsync({
      mode: 'multi',
      maxInternalTurns: 2,
      openingLeiaId: '507f1f77bcf86cd799439011',
      problemLeiaId: '507f1f77bcf86cd799439012',
      sharedTask: 'Elicit the requirements collaboratively.',
    });

    expect(value.mode).toBe('multi');
    expect(value.maxInternalTurns).toBe(2);
    expect(value.problemLeiaId).toBe('507f1f77bcf86cd799439012');
  });

  test('rejects an unbounded number of internal turns', async () => {
    await expect(
      stageOrchestrationValidator.validateAsync({
        mode: 'multi',
        maxInternalTurns: 20,
        openingLeiaId: '507f1f77bcf86cd799439011',
        sharedTask: '',
      })
    ).rejects.toThrow();
  });

  test('allows one to eight routed LEIA messages independently of actor count', async () => {
    const one = await stageOrchestrationValidator.validateAsync({
      mode: 'multi',
      maxInternalTurns: 1,
      openingLeiaId: '507f1f77bcf86cd799439011',
      problemLeiaId: '507f1f77bcf86cd799439012',
      sharedTask: '',
    });
    const eight = await stageOrchestrationValidator.validateAsync({
      mode: 'multi',
      maxInternalTurns: 8,
      openingLeiaId: '507f1f77bcf86cd799439011',
      problemLeiaId: '507f1f77bcf86cd799439012',
      sharedTask: '',
    });

    expect(one.maxInternalTurns).toBe(1);
    expect(eight.maxInternalTurns).toBe(8);
  });

  test('accepts problem output sources and preserves the orchestration validator exports', async () => {
    const orchestration = {
      mode: 'single',
      maxInternalTurns: 2,
      openingLeiaId: null,
      problemLeiaId: null,
      sharedTask: '',
    };
    expect(await stageOrchestrationValidator.validateAsync(orchestration)).toEqual(
      await updateExperimentOrchestrationValidator.validateAsync(orchestration)
    );

    const { stages } = await updateExperimentStagesValidator.validateAsync({
      stages: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          outputSources: {
            conversation: null,
            submitedSolution: null,
            problem: '550e8400-e29b-41d4-a716-446655440001',
          },
          orchestration,
        },
      ],
    });

    expect(stages[0].outputSources.problem).toBe('550e8400-e29b-41d4-a716-446655440001');
  });

  test('defaults omitted stage problem output sources to null', async () => {
    const { stages } = await updateExperimentStagesValidator.validateAsync({
      stages: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          orchestration: { mode: 'single' },
        },
      ],
    });

    expect(stages[0].outputSources).toEqual({ conversation: null, submitedSolution: null, problem: null });
  });
});
