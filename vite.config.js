import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { preconnectTags } from './src/utils/preconnect.js'
import { headersFile, inlineScripts, parseHeadersFile, securityHeaders } from './src/utils/securityHeaders.js'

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

// Writes the security headers (src/utils/securityHeaders.js) to _headers, which Netlify reads, and
// sends the same ones from `vite preview`, so the browser tests run under them.
function securityHeadersFile() {
    let config
    return {
        name: 'sunstay-security-headers',
        configResolved(resolved) { config = resolved },
        generateBundle: {
            order: 'post', // After Vite has written the pages, so the hashes match what is served.
            handler(_, bundle) {
                const scripts = Object.values(bundle).filter(file => file.fileName.endsWith('.html')).flatMap(file => inlineScripts(file.source))
                const scriptHashes = scripts.map(text => `sha256-${createHash('sha256').update(text).digest('base64')}`)
                const headers = securityHeaders({ env: config.env, context: process.env.CONTEXT, scriptHashes })
                this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(headers) })
            },
        },
        configurePreviewServer(server) {
            const headers = parseHeadersFile(readFileSync(resolve(config.root, config.build.outDir, '_headers'), 'utf8'))
            server.middlewares.use((req, res, next) => {
                for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
                next()
            })
        },
    }
}

// Each page is its own file, served without the .html: /join, /privacy, /terms. Netlify shows
// 404.html, with a 404 status, for any address that is not a page or a file.
const PAGES = ['index', 'join', 'privacy', 'terms', '404'];

export default defineConfig({
    base: '/',
    appType: 'mpa', // No router: an unknown address is a 404 here too, not the home page.
    envPrefix: ['VITE_'],
    plugins: [react(), preconnect(), securityHeadersFile()],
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
