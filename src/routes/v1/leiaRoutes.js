import express from 'express';
import {
  createLeia,
  createNewLeiaVersion,
  getLeiaById,
  existsLeiaByName,
  getLeiasByQuery,
  getLeiaByNameAndVersion,
  getLeiasByName,
  deleteLeiaById,
  publishLeia,
  updateLeiaLabels
} from '../../controllers/v1/leiaController.js';
import { requireAdmin, requireJwtAuthentication, requireAuthentication } from '../../middlewares/auth.js';

const router = express.Router();

// POST
router.post('/version', requireJwtAuthentication, createNewLeiaVersion);
router.post('/', requireJwtAuthentication, createLeia);

// PATCH
router.patch('/:id/publish', requireJwtAuthentication, requireAdmin, publishLeia);
router.patch('/:id/labels', requireJwtAuthentication, updateLeiaLabels);

// GET
router.get('/exists/:name', requireAuthentication, existsLeiaByName);
router.get('/name/:name', requireAuthentication, getLeiasByName);
router.get('/name/:name/version/:version', requireAuthentication, getLeiaByNameAndVersion);
router.get('/', requireAuthentication, getLeiasByQuery);
router.get('/:id', requireAuthentication, getLeiaById);

// DELETE
router.delete('/:id', requireJwtAuthentication, deleteLeiaById);

export default router;
