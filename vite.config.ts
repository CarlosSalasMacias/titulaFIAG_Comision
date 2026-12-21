import { defineConfig } from 'vitest/config';

// El sitio se publica en https://<usuario>.github.io/titulaFIAG_Comision/
export default defineConfig({
  base: '/titulaFIAG_Comision/',
  build: { outDir: 'dist', sourcemap: false },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 30000,
  },
});
