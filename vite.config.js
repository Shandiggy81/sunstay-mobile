import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { preconnectTags } from './src/utils/preconnect.js'

// Adds <link rel="preconnect"> for Mapbox and Supabase (src/utils/preconnect.js).
function preconnect() {
    let env = {}
    return {
        name: 'sunstay-preconnect',
        configResolved(config) { env = config.env },
        // The /join page has no map or venues, so it needs neither connection.
        transformIndexHtml: (html, { path }) => (path === '/join.html' ? [] : preconnectTags(env)),
    }
}

export default defineConfig({
    base: '/',
    envPrefix: ['VITE_'],
    plugins: [react(), preconnect()],
    server: {
        port: 5173,
        open: true,
    },
    publicDir: 'public',
    // Netlify build context and commit for Sentry (src/utils/sentryEnvironment.js).
    define: {
        __NETLIFY_CONTEXT__: JSON.stringify(process.env.CONTEXT ?? ''),
        __COMMIT_REF__: JSON.stringify(process.env.COMMIT_REF ?? ''),
    },
    build: {
        rollupOptions: {
            input: { index: 'index.html', join: 'join.html' }, // join.html is served at /join
            output: {
                manualChunks(id) {
                    if (id.includes('node_modules/react-dom/') || id.includes('node_modules/react/')) return 'vendor';
                    if (id.includes('node_modules/mapbox-gl/')) return 'map';
                    if (id.includes('node_modules/framer-motion/')) return 'ui';
                    if (id.includes('node_modules/@xweather/mapsgl/')) return 'mapsgl';
                },
            },
        },
    },
})
