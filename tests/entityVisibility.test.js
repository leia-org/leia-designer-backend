import { expect, test } from 'vitest';
import mongoose from 'mongoose';
import { applyVisibilityFilters } from '../src/utils/entity.js';

test('private searches include legacy resources and retain ownership restrictions', () => {
  const owner = new mongoose.Types.ObjectId();
  const query = {};
  expect(applyVisibilityFilters(query, owner.toString(), 'private')).toBe(true);
  expect(query).toEqual({ user: owner, isPublished: { $ne: true } });
  expect(applyVisibilityFilters({}, null, 'private')).toBe(false);

  const adminQuery = {};
  expect(applyVisibilityFilters(adminQuery, owner.toString(), 'private', true)).toBe(true);
  expect(adminQuery).toEqual({ isPublished: { $ne: true } });
});

test('public searches still require explicit publication', () => {
  const query = {};
  expect(applyVisibilityFilters(query, null, 'public')).toBe(true);
  expect(query).toEqual({ isPublished: true });
});
