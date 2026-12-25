import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => ({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    outDir: 'dist/client',
    ...(mode === 'standalone'
      ? {
          // One script and one stylesheet for opening the HTML directly from disk.
          modulePreload: false,
          cssCodeSplit: false,
          rollupOptions: { output: { inlineDynamicImports: true } },
        }
      : {
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (id.includes('/node_modules/@radix-ui/')) return 'radix'
                if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
              },
            },
          },
        }),
  },
  server: {
    host: '127.0.0.1',
    allowedHosts: ['terminal.local'],
    warmup: { clientFiles: ['./src/main.tsx'] },
  },
  plugins: [react(), tailwindcss()],
}))
