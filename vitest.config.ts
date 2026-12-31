import path from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * NMW.1F.C.1143.7EA — Configuração otimizada do Vitest para NotMediaWiki.
 * Referência: https://github.com/vitest-dev/vitest
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve('.'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['node_modules/**', 'dist/**', 'e2e/**'],
    testTimeout: 15000,
    hookTimeout: 15000,
    clearMocks: true,
    restoreMocks: true,
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      include: ['src/**/*.{ts,tsx}', 'server/**/*.ts'],
      exclude: ['src/**/*.d.ts', 'tests/**', 'dist/**'],
    },
  },
});
