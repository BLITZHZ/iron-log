import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const isCapacitorBuild = process.env.CAPACITOR_BUILD === 'true'

export default defineConfig({
  base: isCapacitorBuild ? './' : '/iron-log/',
  plugins: [
    react(),
    ...(!isCapacitorBuild
      ? [
          VitePWA({
            registerType: 'autoUpdate',
            manifest: {
              name: 'IRON LOG — Тренировочный дневник',
              short_name: 'IRON LOG',
              description: 'Личный дневник тренировок',
              theme_color: '#111318',
              background_color: '#111318',
              display: 'standalone',
              start_url: '/iron-log/',
              scope: '/iron-log/',
              icons: [
                {
  src: '/iron-log/iron-log-icon.png',
  sizes: '512x512',
  type: 'image/png',
  purpose: 'any',
},
              ],
            },
          }),
        ]
      : []),
  ],
})