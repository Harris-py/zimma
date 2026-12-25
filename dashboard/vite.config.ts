import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    port: 5173, strictPort: true,
    fs: {allow: ['.', '../data', '../shared', '../app/modules/zimma-guard/android/src']},
    proxy: {'/api': {target: 'http://127.0.0.1:4200'}}
  },
  // The finished screens, as the demo shows them.
  preview: {port: 5173, strictPort: true, proxy: {'/api': {target: 'http://127.0.0.1:4200'}, '/zimma.apk': {target: 'http://127.0.0.1:4200'}}}
})
