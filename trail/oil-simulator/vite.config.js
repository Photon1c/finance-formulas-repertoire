import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0', // Expose server to all network interfaces
    port: 5173, // Default Vite port
    strictPort: false, // Try next available port if 5173 is taken
  },
})
