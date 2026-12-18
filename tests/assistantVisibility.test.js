import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { auth } from '../src/middlewares/auth.js';
import Persona from '../src/models/Persona.js';
import Behaviour from '../src/models/Behaviour.js';
import Problem from '../src/models/Problem.js';
import personas from '../src/routes/v1/personaRoutes.js';
import behaviours from '../src/routes/v1/behaviourRoutes.js';
import problems from '../src/routes/v1/problemRoutes.js';
import { listen } from './integration/support.js';

let http;
beforeAll(async () => {
  vi.stubEnv('JWT_SECRET', 'assistant-test-secret');
  vi.stubEnv('JWT_ISSUER', '');
  vi.stubEnv('JWT_AUDIENCE', '');
  const app = express();
  app.use(auth);
  app.use('/api/v1/personas', personas);
  app.use('/api/v1/behaviours', behaviours);
  app.use('/api/v1/problems', problems);
  http = await listen(app);
});

afterAll(async () => {
  await http?.close();
  vi.unstubAllEnvs();
});

for (const [path, model] of [['personas', Persona], ['behaviours', Behaviour], ['problems', Problem]]) {
  test.each(['admin', 'advanced'])('Assistant catalog ' + path + ' for %s', async role => {
    const user = new mongoose.Types.ObjectId();
    const token = jwt.sign({ id: user.toString(), role }, process.env.JWT_SECRET);
    // Capture the final BSON filter after Mongoose casts the authenticated user's id.
    const find = vi.spyOn(model.collection, 'find').mockReturnValue({ toArray: async () => [] });
    try {
      const query = path === 'behaviours' ? 'visibility=all&process=all' : 'visibility=all';
      const response = await fetch(`${http.url}/api/v1/${path}?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual([]);
      expect(find).toHaveBeenCalledTimes(1);
      expect(find.mock.calls[0][0]).toEqual(role === 'admin' ? {} : {
        $or: [{ isPublished: true }, { user }],
      });
    } finally {
      find.mockRestore();
    }
  });
}
