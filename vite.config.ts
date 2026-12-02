import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { target: 'es2022' },          // pdf.js يحتاج top-level await
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
})
