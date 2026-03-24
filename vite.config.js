import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: [
      // Redirect bare `import ... from 'three'` (used by Three.js addons) to
      // the WebGPU build so PostProcessingUtils and other WebGPU-only symbols
      // are available.  The regex ensures sub-paths like 'three/tsl' or
      // 'three/webgpu' are NOT redirected.
      {
        find: /^three$/,
        replacement: 'three/webgpu',
      },
    ],
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier2d-compat'],
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});
