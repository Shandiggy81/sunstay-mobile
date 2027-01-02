import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { preconnectTags } from './src/utils/preconnect.js'

// Adds <link rel="preconnect"> for Mapbox and Supabase (src/utils/preconnect.js).
function preconnect() {
    let env = {}
    return {
        name: 'sunstay-preconnect',
        configResolved(config) { env = config.env },
        // Only the app has a map and venues; the other pages need neither connection.
        transformIndexHtml: (html, { path }) => (path === '/index.html' ? preconnectTags(env) : []),
    }
}

// Each page is its own file, served without the .html: /join, /privacy, /terms. Netlify shows
// 404.html, with a 404 status, for any address that is not a page or a file.
const PAGES = ['index', 'join', 'privacy', 'terms', '404'];

export default defineConfig({
    base: '/',
    appType: 'mpa', // No router: an unknown address is a 404 here too, not the home page.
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
            input: Object.fromEntries(PAGES.map(name => [name, `${name}.html`])),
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
