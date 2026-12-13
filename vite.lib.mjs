export default {
  publicDir: false,
  build: {
    outDir: 'dist/lib',
    emptyOutDir: true,
    lib: {
      entry: 'src/index.ts',
      formats: ['es', 'iife'],
      name: 'PulseChart',
      fileName: (f) => (f === 'es' ? 'pulsechart.js' : 'pulsechart.global.js'),
    },
  },
};
