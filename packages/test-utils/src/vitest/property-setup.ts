// Setup file of the `prop` project: applies FC_NUM_RUNS and FC_SEED to every property.
// fast-check prints the seed and path of a failing run by itself; shrinking stays on.
import * as fc from 'fast-check';
import { inject } from 'vitest';
import type {} from './settings.ts';

fc.configureGlobal({ ...fc.readConfigureGlobal(), ...inject('fastCheck') });
