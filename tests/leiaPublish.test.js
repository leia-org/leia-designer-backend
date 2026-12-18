import { expect, test, vi } from 'vitest';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Leia from '../src/models/Leia.js';
import LeiaRepository from '../src/repositories/v1/LeiaRepository.js';
import PersonaRepository from '../src/repositories/v1/PersonaRepository.js';
import ProblemRepository from '../src/repositories/v1/ProblemRepository.js';
import BehaviourRepository from '../src/repositories/v1/BehaviourRepository.js';
import leiaRoutes from '../src/routes/v1/leiaRoutes.js';
import { auth } from '../src/middlewares/auth.js';
import errorHandler from '../src/middlewares/errorHandler.js';
import { listen } from './integration/support.js';

test('PATCH publish requires an admin JWT and persists only visibility changes', async () => {
  const app = express();
  app.use(auth, leiaRoutes, errorHandler);
  const http = await listen(app);
  try {
    const secret = 'publish-test-secret';
    vi.stubEnv('JWT_SECRET', secret);
    vi.stubEnv('JWT_ISSUER', '');
    vi.stubEnv('JWT_AUDIENCE', '');
    const id = () => new mongoose.Types.ObjectId();
    const leia = Leia.hydrate(new Leia({
      _id: id(), metadata: { name: 'Example' }, user: id(), isPublished: false,
      spec: {
        personaId: id(), problemId: id(), behaviourId: id(),
        persona: { isPublished: false }, problem: { isPublished: false }, behaviour: { isPublished: false },
      },
    }).toObject());
    const request = (role, key = leia.id) => fetch(http.url + '/' + key + '/publish', {
      method: 'PATCH',
      headers: role ? { Authorization: 'Bearer ' + jwt.sign({ id: String(id()), role }, secret) } : {},
    });
    const lookup = vi.spyOn(LeiaRepository, 'findById').mockResolvedValue(null);
    expect((await request()).status).toBe(401);
    expect((await request('advanced')).status).toBe(403);
    expect((await request('admin', 'bad-id')).status).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
    expect((await request('admin')).status).toBe(404);

    lookup.mockResolvedValue(leia);
    vi.spyOn(leia, 'save').mockResolvedValue(leia);
    for (const repository of [PersonaRepository, ProblemRepository, BehaviourRepository]) {
      vi.spyOn(repository, 'findById').mockResolvedValue({ isPublished: true });
    }
    const response = await request('admin');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: leia.id, isPublished: true });
    expect(leia.save).toHaveBeenCalledOnce();
    expect(leia.getChanges().$set).toEqual({
      isPublished: true,
      'spec.persona.isPublished': true,
      'spec.behaviour.isPublished': true,
      'spec.problem.isPublished': true,
    });
  } finally {
    await http.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  }
});
