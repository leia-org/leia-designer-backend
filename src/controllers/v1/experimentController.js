import ExperimentService from '../../services/v1/ExperimentService.js';
import LeiaService from '../../services/v1/LeiaService.js';
import WorkbenchService from '../../services/v1/WorkbenchService.js';
import {
  createExperimentValidator,
  updateExperimentNameValidator,
  leiaConfigValidator,
  createExperimentReplicationValidator,
  updateExperimentStagesValidator,
  stagedLeiaConfigValidator,
} from '../../validators/v1/experimentValidator.js';
import { hasStageReferences, stageError } from '../../utils/activityStages.js';
import { validateBoolean, validateVisibility, isMongoIdQueryValid } from '../../validators/queryValidator.js';

export const createExperiment = async (req, res, next) => {
  try {
    const value = await createExperimentValidator.validateAsync(req.body, { abortEarly: false });
    value.user = req.auth?.payload?.id;
    const newExperiment = await ExperimentService.create(value);
    res.status(201).json(newExperiment);
  } catch (err) {
    next(err);
  }
};

export const getExperimentById = async (req, res, next) => {
  try {
    const experimentId = req.params.id;
    const experiment = await ExperimentService.findByIdPopulated(experimentId);
    if (!experiment) {
      const error = new Error('Experiment not found');
      error.statusCode = 404;
      throw error;
    }
    if (experiment.isPublished || experiment.user.id == req.auth?.payload?.id || req.auth?.payload?.role === 'admin') {
      res.json(experiment);
    } else {
      const error = new Error('Unauthorized: You do not have permission to access this experiment');
      error.statusCode = 403;
      throw error;
    }
  } catch (err) {
    next(err);
  }
};

export const getAccessibleExperiments = async (req, res, next) => {
  const typeSortField = ['name', 'lastUpdated', 'created','#leias', 'status' ];
  const typeDirection = ['asc', 'desc'];
  try {
    const { lastActivityId, text, ownedOnly, published, standard, transcription, lastValue, orderBy } = req.query;
    const [sortField, direction] = typeof orderBy === 'string' ? orderBy.split(',') : [];
    if ((lastActivityId !== undefined && !isMongoIdQueryValid(lastActivityId)) ||
        (text !== undefined && typeof text !== 'string') ||
        (ownedOnly !== undefined && !['true', 'false'].includes(ownedOnly)) ||
        (published !== undefined && !['true', 'false'].includes(published)) ||
        (standard !== undefined && !['true', 'false'].includes(standard)) ||
        (transcription !== undefined && !['true', 'false'].includes(transcription)) ||
        (orderBy !== undefined && typeof orderBy !== 'string') ||
        (sortField !== undefined && typeof sortField !== 'string') ||
        (sortField !== undefined && !typeSortField.includes(sortField)) ||
        (direction !== undefined && typeof direction !== 'string') ||
        (direction !== undefined && !typeDirection.includes(direction))) {
      const error = new Error('Invalid activity filter');
      error.statusCode = 400;
      throw error;
    }
    res.json(await ExperimentService.findAccessible(
      req.auth.payload.id,
      ownedOnly === 'true',
      lastActivityId,
      text,
      published,
      standard,
      transcription,
      sortField,
      direction,
      lastValue,
    ));
  } catch (err) {
    next(err);
  }
};

export const getAllExperiments = async (req, res, next) => {
  try {
    const lastActivityId = req.query.lastActivityId;
    const text = req.query.text;
    if (lastActivityId && !isMongoIdQueryValid(lastActivityId)) {
      const error = new Error('Invalid lastActivityId format');
      error.statusCode = 400;
      throw error;
    }
    const experiments = await ExperimentService.findAll(lastActivityId, text);
    res.json(experiments);
  } catch (err) {
    next(err);
  }
};

export const checkExperimentNameExists = async (req, res, next) => {
  try {
    const exists = await ExperimentService.checkNameExists(req.params.name);
    res.json({ exists });
  } catch (err) {
    next(err);
  }
};

export const getAllExperimentsByUser = async (req, res, next) => {
  try {
    const visibility = validateVisibility(req.query.visibility);
    const populated = validateBoolean(req.query.populated, false);
    const userId = req.auth?.payload?.id;
    const {lastActivityId, text} = req.query;

    if (lastActivityId && !isMongoIdQueryValid(lastActivityId)) {
          const error = new Error('Invalid lastActivityId format');
          error.statusCode = 400;
          throw error;
        }
        
    const experiments = await ExperimentService.findByUserId(userId, visibility, populated, lastActivityId, text);
    res.json(experiments);
  } catch (err) {
    next(err);
  }
};

export const updateExperimentName = async (req, res, next) => {
  try {
    const value = await updateExperimentNameValidator.validateAsync(req.body, { abortEarly: false });

    const userId = req.auth?.payload?.id;
    const experimentId = req.params.id;
    await ExperimentService.checkEditable(experimentId, userId);

    const updatedExperiment = await ExperimentService.updateName(experimentId, value.name);
    res.json(updatedExperiment);
  } catch (err) {
    next(err);
  }
};

export const updateExperimentStages = async (req, res, next) => {
  try {
    const { stages } = await updateExperimentStagesValidator.validateAsync(req.body);
    await ExperimentService.checkEditable(req.params.id, req.auth.payload.id);
    res.json(await ExperimentService.updateStages(req.params.id, stages));
  } catch (err) {
    next(err);
  }
};

export const addExperimentLeia = async (req, res, next) => {
  try {
    const value = await stagedLeiaConfigValidator.validateAsync(req.body, { abortEarly: false });

    const userId = req.auth?.payload?.id;
    const experimentId = req.params.id;
    await ExperimentService.checkEditable(experimentId, userId);

    const updatedExperiment = await ExperimentService.addLeia(experimentId, value, {
      userId, role: req.auth?.payload?.role,
    });
    res.json(updatedExperiment);
  } catch (err) {
    next(err);
  }
};

export const updateExperimentLeia = async (req, res, next) => {
  try {
    const value = await leiaConfigValidator.validateAsync(req.body, { abortEarly: false });

    const userId = req.auth?.payload?.id;
    const experimentId = req.params.id;
    await ExperimentService.checkEditable(experimentId, userId);

    const updatedExperiment = await ExperimentService.updateLeia(experimentId, req.params.leiaId, value);
    res.json(updatedExperiment);
  } catch (err) {
    next(err);
  }
};

export const deleteExperimentLeia = async (req, res, next) => {
  try {
    const userId = req.auth?.payload?.id;
    const experimentId = req.params.id;
    await ExperimentService.checkEditable(experimentId, userId);

    const updatedExperiment = await ExperimentService.deleteLeia(experimentId, req.params.leiaId);
    res.json(updatedExperiment);
  } catch (err) {
    next(err);
  }
};

export const publishExperiment = async (req, res, next) => {
  try {
    const userId = req.auth?.payload?.id;
    const experimentId = req.params.id;
    await ExperimentService.checkEditable(experimentId, userId);

    const updatedExperiment = await ExperimentService.publish(experimentId);
    res.json(updatedExperiment);
  } catch (err) {
    next(err);
  }
};

export const deleteExperimentById = async (req, res, next) => {
  try {
    const userId = req.auth?.payload?.id;
    const experimentId = req.params.id;
    await ExperimentService.checkEditable(experimentId, userId);

    const deletedExperiment = await ExperimentService.deleteById(experimentId);
    res.json(deletedExperiment);
  } catch (err) {
    next(err);
  }
};
export const createExperimentReplication = async (req, res, next) => {
  try {
    const value = await createExperimentReplicationValidator.validateAsync(req.body, { abortEarly: false });
    const userId = req.auth?.payload?.id;
    const existsActivity = await ExperimentService.checkNameExists(value.leiaName);
    if (existsActivity) {
      return res.status(409).json({ error: 'Activity name already exists' });
    }
    const existsReplication = await WorkbenchService.replicationNameExists(value.leiaName, req.headers.authorization);
    if (existsReplication) {
      return res.status(409).json({ error: 'Replication name already exists' });
    }
    const role = req.auth?.payload?.role;
    const leia = await LeiaService.findById(value.leiaId, { role, userId });
    if (!leia) throw stageError('LEIA not found', 404);
    if (hasStageReferences(leia)) throw stageError('The first stage cannot use previous stage references');
    if (role === 'admin') {
      ExperimentService.assertPublishedLeias([{ id: value.leiaId, leia }]);
    }
    const newExperiment = await ExperimentService.create({
      name: value.leiaName,
      user: userId,
      leias: [{ leia: value.leiaId }],
      isPublished: role === 'admin'
    });
    const newReplication = await WorkbenchService.createReplication(newExperiment.id, value.leiaName, req.headers.authorization);
    res.status(201).json({ experiment: newExperiment, replication: newReplication });
  } catch (err) {
    next(err);
  }
};
