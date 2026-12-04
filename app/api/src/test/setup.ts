// Vitest setup for the API workspace, run before each test file.
// Loads .env so database tests can find DATABASE_URL, and closes the pool so workers can exit.
import '../load-env';
import { afterAll } from 'vitest';
import { closeDb } from '../db/client';

afterAll(() => closeDb());
