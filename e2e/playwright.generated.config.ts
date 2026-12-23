import { defineConfig } from '@playwright/test';
import { config } from './shared';

// Runs the Playwright code that the Lab generated, exactly as it was produced.
export default defineConfig(config('generated', './generated'));
