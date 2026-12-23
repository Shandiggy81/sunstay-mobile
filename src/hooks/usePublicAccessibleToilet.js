import { useEffect, useState } from 'react';
import { nearestAccessibleToilet } from '../utils/publicToilets.js';

// Loaded once, on the first venue card, as its own chunk: the home screen
// never pays for the toilet data.
let rowsPromise = null;
function loadRows() {
    rowsPromise ??= import('../data/publicAccessibleToilets.json')
        // This particular extract is prefiltered by Accessible=true in buildPublicToilets.mjs.
        .then(module => module.default.map(row => [...row, true]))
        .catch(() => { rowsPromise = null; return null; });
    return rowsPromise;
}

/** Nearest accessible public toilet within 500 m of the venue, or null. */
export function usePublicAccessibleToilet(venue) {
    const lat = venue?.lat;
    const lng = venue?.lng;
    const [result, setResult] = useState(null);
    useEffect(() => {
        let live = true;
        loadRows().then(rows => {
            if (live && rows) setResult({ lat, lng, toilet: nearestAccessibleToilet({ lat, lng }, rows) });
        });
        return () => { live = false; };
    }, [lat, lng]);
    return result && result.lat === lat && result.lng === lng ? result.toilet : null;
}
