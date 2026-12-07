import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'local-portfolio-activity',
      async configureServer(server) {
        const { configureActivity } = await import('./server/devActivity')
        configureActivity(server)
      },
    },
  ],
})
