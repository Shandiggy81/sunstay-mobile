import { useLayoutEffect, useRef } from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import HomeSheetMode from './HomeSheetMode.jsx';
import HomePopover from './HomePopover.jsx';
import DataBadge from './DataBadge.jsx';
import SiteLinks from './SiteLinks.jsx';
import { ChevronUp, Info } from 'lucide-react';
import { homeSummaryLabel, slimClause } from '../utils/mapHomeSummary.js';

export function HomeDiscoveryInfo({ experienceContext, dataLabel, captionBadge, cozy }) {
    return <div className="ss-home-info-line"><span>Melbourne time · sun is modelled</span>
        <HomePopover label="About this map" className="ss-home-info" trigger={<Info size={18} aria-hidden="true" />}>
            <p>{experienceContext}</p><p>{dataLabel}</p>
            <p>Sun hours on café rows are direct sun at the venue's mapped point on a clear day.</p>
            {captionBadge && <DataBadge {...captionBadge} />}
            {cozy && <p>Cosy filter on</p>}
            <p><a className="ss-home-credit" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather data by Open-Meteo.com</a></p>
            <SiteLinks />
        </HomePopover>
    </div>;
}

export default function HomeSheetSummary({ mode, onModeChange, count, clause, clauseIcon = 'sun', onExpand, slim = false }) {
    const row = useRef(null);
    const peek = Boolean(onExpand);
    useLayoutEffect(() => {
        if (!peek) return;
        const sheet = row.current.closest('.ss-home-sheet-peek');
        const home = sheet.closest('.ss-map-first-home');
        // Measure only the UI peek; map resize, camera and lifecycle stay untouched.
        const measure = () => home.style.setProperty('--home-peek-height', `${sheet.getBoundingClientRect().height}px`);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(sheet);
        return () => { observer.disconnect(); home.style.removeProperty('--home-peek-height'); };
    }, [peek]);
    const words = slim ? slimClause(clause) : clause;
    // The {' '} keeps the count and clause apart for the Label in Name check; flex layout doesn't draw it.
    const copy = <><span className="ss-home-count">{mode === 'after-dark' ? "Tonight's events" : count}</span>
        {mode === 'sun' && words && <>{' '}<span className="ss-home-sun-clause"><ClayIcon name={clauseIcon} size={18} />{words}</span></>}</>;
    return <div ref={row} className={`ss-home-summary-row${slim ? ' ss-home-summary-row--slim' : ''}`}>
        {onExpand ? <button type="button" className="ss-home-summary-copy" aria-label={homeSummaryLabel({ mode, count, clause: words })}
            onClick={event => { event.stopPropagation(); onExpand(); }}>{copy}{slim && <ChevronUp size={20} aria-hidden="true" />}</button>
            : <div className="ss-home-summary-copy" role="heading" aria-level={2} aria-describedby={mode === 'sun' ? 'home-list-context' : undefined} id="mobile-discovery-results" tabIndex={-1}>{copy}</div>}
        {!slim && <HomeSheetMode mode={mode} onChange={onModeChange} />}
    </div>;
}
