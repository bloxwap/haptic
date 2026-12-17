import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const nodeTests = [
  'test/dependency.test.ts',
  'test/feedback.test.ts',
  'test/gate.test.ts',
  'test/lanes.test.ts',
  'test/native.test.ts',
  'test/presets.test.ts',
  'test/server.test.tsx',
];

export default defineConfig({
  resolve: {
    alias: {
      'expo-haptics': fileURLToPath(new URL('test/stubs/expo-haptics.ts', import.meta.url)),
      'react-native': fileURLToPath(new URL('test/stubs/react-native.ts', import.meta.url)),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      reporter: ['text', 'lcov', 'json-summary'],
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: nodeTests,
          setupFiles: ['test/setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: ['test/**/*.test.{ts,tsx}'],
          exclude: nodeTests,
          setupFiles: ['test/setup.ts'],
        },
      },
    ],
  },
});
