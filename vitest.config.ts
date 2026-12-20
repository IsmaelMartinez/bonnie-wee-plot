import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

const NODE_SUITES = [
  'src/__tests__/lib/**/*.test.{ts,tsx}',
  'src/__tests__/services/**/*.test.{ts,tsx}',
  'src/__tests__/api/**/*.test.{ts,tsx}',
]

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    exclude: ['node_modules', 'tests'], // Exclude playwright tests
    // Pure-logic suites run in plain Node, which is much cheaper to start than
    // jsdom. A file in these folders that needs a DOM opts back in with a
    // `// @vitest-environment jsdom` docblock.
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: NODE_SUITES,
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.{test,spec}.{ts,tsx}'],
          exclude: [...NODE_SUITES, 'node_modules', 'tests'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'src/__tests__/**',
        'src/types/**',
        'src/**/*.d.ts',
        '**/*.config.{ts,js,mjs}',
        'src/app/layout.tsx',
        'src/app/sw.ts',
        'src/app/serwist.ts',
      ],
      thresholds: {
        statements: 64,
        branches: 54,
        functions: 55,
        lines: 65,
      },
    }
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
})




