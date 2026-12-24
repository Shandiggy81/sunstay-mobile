import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { SUN_MOMENTS, quickStayDate } from '../utils/stayRanking.js';
import { selectedStayDateLabel } from '../utils/discoveryExperience.js';
import ClayIcon from './common/ClayIcon.jsx';
export default function StaySunPicker({ moment, date, onMoment, onDate, compareCount, onCompare }) {
  const [datesOpen, setDatesOpen] = useState(false);
  const row = useRef(null);
  const comparing = compareCount > 0;
  const wasComparing = useRef(comparing);
  const reducedMotion = useReducedMotion();
  // On a phone "Compare (1/3)" arrives past the right edge, so the row slides along to show it.
  useEffect(() => {
    if (comparing && !wasComparing.current) row.current?.scrollTo({ left: row.current.scrollWidth, behavior: reducedMotion ? 'instant' : 'smooth' });
    wasComparing.current = comparing;
  }, [comparing, reducedMotion]);
  return <div className="ss-stay-picker" onPointerDownCapture={e => e.stopPropagation()}>
    <div ref={row} className="ss-stay-row ss-swipe-row">
      <div className="ss-stay-moments" role="group" aria-label="Sun moment">
        {Object.entries(SUN_MOMENTS).map(([id, label]) => <button key={id} type="button" className="ss-chip ss-chip--selectable" aria-label={label} aria-pressed={moment === id} onClick={() => onMoment(id)}><ClayIcon name={id === 'coffee' ? 'coffee' : id === 'sunset' ? 'cocktail' : 'sun'} size={26} />{id === 'coffee' ? 'Morning' : id === 'sunset' ? 'Sunset' : label}</button>)}
      </div>
      {/* The name starts with the date it shows, so a speech user can say it (WCAG 2.5.3). */}
      <button type="button" className="ss-chip ss-chip--selectable" aria-label={`${selectedStayDateLabel(date)}, choose stay date`} aria-expanded={datesOpen} onClick={() => setDatesOpen(!datesOpen)}><ClayIcon name="clock" size={26} />{selectedStayDateLabel(date)} ▾</button>
      {comparing && <button type="button" className="ss-action ss-action--secondary" onClick={onCompare}>Compare ({compareCount}/3)</button>}
    </div>
    {datesOpen && <div className="ss-stay-dates">
      {[['today', 'Today'], ['tomorrow', 'Tomorrow'], ['saturday', 'This Saturday']].map(([id, label]) => <button key={id} type="button" className="ss-chip ss-chip--selectable" onClick={() => { onDate(id === 'today' ? null : id); setDatesOpen(false); }}>{label}</button>)}
      <label>Pick a date<input aria-label="Pick a date" type="date" value={/^\d{4}-/.test(date ?? '') ? date : quickStayDate('today')} onChange={e => { if (e.target.value) onDate(e.target.value); }} /></label>
    </div>}
    <p className="ss-discovery-source">Sun by side of the building · modelled, not reservation availability.</p>
  </div>;
}
