import * as Sentry from '@sentry/react'
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
// Latin normal faces; preserve browser matching for 900 and synthetic italics.
import '@fontsource/plus-jakarta-sans/latin-400.css'
import '@fontsource/plus-jakarta-sans/latin-600.css'
import '@fontsource/plus-jakarta-sans/latin-700.css'
import '@fontsource/plus-jakarta-sans/latin-800.css'
import './index.css'
import './styles/weather-bg.css'
import App from './App.jsx'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'
import { ERROR_REPORT_DATA, trimBreadcrumb } from './utils/errorReportPrivacy.js'
import { loadPart } from './utils/loadPart.js'
import { watchSessionCrashes } from './utils/sessionCrashWatch.js'
import { sentryEnvironment, sentryRelease } from './utils/sentryEnvironment.js'

// Public client DSN. Set VITE_SENTRY_DSN, or replace this placeholder.
// The placeholder stays disabled so it does not send. A real DSN turns on
// GlobalHandlers for unhandled errors and promise rejections.
const SENTRY_DSN_PLACEHOLDER = 'https://examplePublicKey@o0.ingest.sentry.io/0'
const sentryDsn = import.meta.env.VITE_SENTRY_DSN || SENTRY_DSN_PLACEHOLDER

Sentry.init({
    dsn: sentryDsn,
    enabled: sentryDsn !== SENTRY_DSN_PLACEHOLDER,
    // Deploy previews and branch deploys report under their own environment.
    environment: sentryEnvironment(__NETLIFY_CONTEXT__, import.meta.env.MODE),
    release: sentryRelease(__COMMIT_REF__),
    dataCollection: ERROR_REPORT_DATA,
    beforeBreadcrumb: trimBreadcrumb,
    integrations: [
        Sentry.globalHandlersIntegration({
            onerror: true,
            onunhandledrejection: true,
        }),
    ],
})

// Safari reloads a tab it killed for memory without a pagehide. Report that
// so a return of the iOS crash shows up in Sentry, not just on a phone.
// A tab cleared while it sat in the background is normal iOS behaviour, so
// it is logged separately at info level instead of as a crash.
let sessionStorageRef = null
try { sessionStorageRef = window.sessionStorage } catch { sessionStorageRef = null }
watchSessionCrashes({
    storage: sessionStorageRef,
    target: window,
    doc: document,
    report: (kind) => {
        if (kind === 'foreground') {
            Sentry.captureMessage('Abnormal Session Termination (Possible Jetsam Kill)', {
                level: 'fatal',
                tags: { type: 'oom_crash', page_state: 'foreground' },
            })
        } else {
            Sentry.captureMessage('Background tab evicted', {
                level: 'info',
                tags: { type: 'background_eviction', page_state: 'background' },
            })
        }
    },
})

const container = document.getElementById('root')
const showBookingPreview = new URLSearchParams(window.location.search).get('bookingPreview') === '1'
const BookingPreview = lazy(() => loadPart(() => import('./components/BookingPreview.jsx')))

try {
    const root = createRoot(container)
    root.render(
        <StrictMode>
            {/* framer-motion ignores the device's reduce-motion setting unless told to
                follow it. "user" does, so every motion component in the app skips its
                movement when the guest has asked for less motion. */}
            <MotionConfig reducedMotion="user">
                <AppErrorBoundary>
                    {showBookingPreview
                        ? <Suspense fallback={<p role="status">Opening the SunStay booking preview…</p>}><BookingPreview /></Suspense>
                        : <App />}
                </AppErrorBoundary>
            </MotionConfig>
        </StrictMode>,
    )
} catch (e) {
    console.error("Critical Boot Error:", e)
    Sentry.captureException(e)
    document.body.innerHTML = `
        <main style="max-width: 400px; margin: 20vh auto 0; padding: 24px; text-align: center; color: #0f172a;">
            <h1 style="font-size: 24px; font-weight: 800;">SunStay didn't start</h1>
            <p style="margin: 8px 0 20px;">Reload the page to try again.</p>
            <button type="button" class="ss-action ss-action--primary">Reload</button>
        </main>
    `
    document.body.querySelector('button').onclick = () => window.location.reload()
}
