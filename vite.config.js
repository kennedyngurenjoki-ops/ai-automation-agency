export default {
  server: {
    host: '127.0.0.1', port: 3000, strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:4000', '/healthz': 'http://127.0.0.1:4000' }
  },
  build: { outDir: 'dist', sourcemap: false }
};
