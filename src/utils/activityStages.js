const referencePattern = /{{\s*previousStage\b([^{}]*)}}/g;
const anyPreviousStagePattern = /{{\s*previousStage\b[^{}]*}}/;
export const PREVIOUS_STAGE_TEST_ERROR =
  'LEIAs that reference previousStage cannot be tested in Designer. Add this LEIA to a staged activity and test it in Workbench.';
export const STAGE_OUTPUTS = ['conversation', 'submitedSolution', 'problem'];
export const PREVIOUS_STAGE_PROBLEM_FIELDS = [
  'description',
  'details',
  'personaBackground',
  'solution',
  'initialSolution',
  'solutionFormat',
  'evaluationPrompt',
  'process',
];
const supportedOutputs = new Map([
  ['.outputs.conversation', 'conversation'],
  ['.outputs.submitedSolution', 'submitedSolution'],
  ...PREVIOUS_STAGE_PROBLEM_FIELDS.map((field) => [`.leia.problem.${field}`, 'problem']),
]);
const outputLabels = {
  conversation: 'conversation',
  submitedSolution: 'submitted solution',
  problem: 'problem',
};

export function stageError(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function getStageTemplates(leia) {
  return [
    leia?.spec?.behaviour?.spec?.description || '',
    leia?.spec?.rubric?.spec?.evaluationPrompt || '',
  ];
}

export function hasAnyPreviousStageReference(leia) {
  return getStageTemplates(leia).some(
    (template) => typeof template === 'string' && anyPreviousStagePattern.test(template)
  );
}

export function getStageReferences(leia) {
  const templates = getStageTemplates(leia);
  const outputs = new Set();
  for (const template of templates) {
    const references = [...template.matchAll(referencePattern)];
    for (const [, path] of references) {
      const output = supportedOutputs.get(path.trimEnd());
      if (!output) {
        throw stageError(`Unsupported previous stage reference: previousStage${path.trimEnd()}`);
      }
      outputs.add(output);
    }
  }
  return outputs;
}

export function hasStageReferences(leia) {
  return getStageReferences(leia).size > 0;
}

export function getStageOutputSource(stage, output) {
  return stage?.outputSources?.[output] ?? null;
}

export function hasTranscriptionMessages(entry) {
  const messages = entry?.configuration?.data?.messages;
  return (
    Array.isArray(messages) &&
    messages.some((message) => typeof message?.text === 'string' && message.text.trim().length > 0)
  );
}

export function validateActivityStages(stages, leias, validateMulti, ready = false) {
  if (!Array.isArray(stages) || !stages.length) {
    throw stageError('An activity requires at least one stage and unique stage IDs');
  }
  const positions = new Map(stages.map(({ id }, index) => [id, index]));
  if (positions.size !== stages.length) {
    throw stageError('An activity requires at least one stage and unique stage IDs');
  }
  if (leias.some((entry) => !positions.has(entry.stageId))) {
    throw stageError('Move or remove the LEIAs before removing their stage');
  }

  for (const [index, stage] of stages.entries()) {
    const number = index + 1;
    const entries = leias.filter((entry) => entry.stageId === stage.id);
    if (ready && !entries.length) throw stageError(`Stage ${number} requires at least one LEIA`);
    const referencedOutputs = new Set();
    for (const entry of entries) {
      const entryRefs = getStageReferences(entry.leia);
      if (entryRefs.size > 0 && entry.configuration?.mode === 'transcription') {
        throw stageError(
          `Stage ${number} cannot use transcription mode because it uses outputs from an earlier stage`
        );
      }
      for (const output of entryRefs) {
        referencedOutputs.add(output);
      }
    }
    if (referencedOutputs.size > 0 && index === 0) {
      throw stageError('The first stage cannot use previous stage references');
    }
    const configuredSources = STAGE_OUTPUTS.map((output) => stage.outputSources?.[output]).filter(Boolean);
    for (const sourceId of configuredSources) {
      if (!(positions.get(sourceId) < index)) {
        throw stageError(`The source of stage ${number} must be an earlier stage`);
      }
    }
    const conversationSourceId = getStageOutputSource(stage, 'conversation');
    if (ready && referencedOutputs.has('conversation') && conversationSourceId) {
      const sourceIndex = positions.get(conversationSourceId);
      const sourceEntries = leias.filter((entry) => entry.stageId === conversationSourceId);
      if (
        sourceEntries.some(
          (entry) => entry.configuration?.mode === 'transcription' && !hasTranscriptionMessages(entry)
        )
      ) {
        throw stageError(
          `Stage ${sourceIndex + 1} requires non-empty transcription chat messages because stage ${number} uses its conversation`
        );
      }
    }
    if (ready) {
      for (const output of referencedOutputs) {
        if (!getStageOutputSource(stage, output)) {
          throw stageError(`Select an earlier stage for ${outputLabels[output]} in stage ${number}`);
        }
      }
    }
    if (stage.orchestration.mode === 'multi') validateMulti(entries, stage.orchestration);
  }
}
