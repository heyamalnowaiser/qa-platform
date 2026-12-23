import { defineConfig } from '@playwright/test';
import { config } from './shared';

// Runs the code the Lab produced for the parity cases. Some of these tests are
// meant to fail; scripts/check-parity.mjs compares each result with the Lab's verdict.
export default defineConfig(config('parity', './parity'));
