import { defineConfig } from '@playwright/test';
import { config } from './shared';

// Drives the real Lab UI and saves the code it generates into e2e/generated/.
export default defineConfig(config('lab', './lab'));
