/**
 * Loads a part of the app that comes as its own file: the map, the sun report, the partner
 * preview, the rain and wind maps.
 *
 * After a release, a tab left open asks for a file the new build no longer has. The page is
 * then reloaded, which fetches the new release; the address keeps an open venue or report.
 * It reloads once per release, so it can never loop. Any other failure is a poor connection:
 * the part is asked for once more, then the caller shows its own message.
 */
const ENTRY = /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/;
const RELOADED_FOR = 'ss-reloaded-for';
const RETRY_AFTER_MS = 1500;

/** The app's first script, as a page's HTML names it. Every release gives it a new name. */
export const entryScript = html => ENTRY.exec(String(html ?? ''))?.[1] ?? null;

/** The newest release's first script when it isn't the one this page runs, else null. */
async function newerRelease({ doc, fetchPage }) {
    try {
        const running = doc.querySelector('script[type="module"][src]')?.getAttribute('src');
        const live = entryScript(await fetchPage());
        return running && live && live !== running ? live : null;
    } catch { return null; } // The site can't be reached, so a reload wouldn't help.
}

/** True the first time this tab reloads for a release. Without storage it can't tell, so never. */
function firstReloadFor(release, storage) {
    try {
        const store = storage ?? window.sessionStorage;
        if (store.getItem(RELOADED_FOR) === release) return false;
        store.setItem(RELOADED_FOR, release);
        return true;
    } catch { return false; }
}

/** Vite never asks again for a stylesheet that failed, so put it back. */
const restoreStyle = link => new Promise((resolve, reject) => {
    const fresh = link.cloneNode();
    fresh.onload = resolve;
    fresh.onerror = () => reject(new Error('A stylesheet did not load'));
    link.replaceWith(fresh);
});

const fetchHomePage = async () => {
    const response = await fetch('/', { cache: 'no-store' });
    return response.ok ? response.text() : null;
};

export async function loadPart(load, {
    doc = document, storage, fetchPage = fetchHomePage,
    reload = () => window.location.reload(), retryAfterMs = RETRY_AFTER_MS,
} = {}) {
    const failedStyles = [];
    const noteStyle = ({ target }) => { if (target?.rel === 'stylesheet') failedStyles.push(target); };
    doc.addEventListener('error', noteStyle, true);
    try {
        return await load();
    } catch {
        const release = await newerRelease({ doc, fetchPage });
        if (release && firstReloadFor(release, storage)) {
            reload();
            return new Promise(() => {}); // Keep the loading state until the page goes.
        }
        await new Promise(resolve => setTimeout(resolve, retryAfterMs));
        await Promise.all(failedStyles.splice(0).map(restoreStyle));
        return load();
    } finally {
        doc.removeEventListener('error', noteStyle, true);
    }
}
