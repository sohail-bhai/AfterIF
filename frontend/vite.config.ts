import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: { output: { manualChunks: { charts: ['recharts'], react: ['react', 'react-dom/client'] } } },
  },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: {
      // FastAPI compares the browser's Origin with the incoming Host on writes.
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false },
    },
  },
})
