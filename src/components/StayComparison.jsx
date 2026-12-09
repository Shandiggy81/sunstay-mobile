import React, { useEffect, useId, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { calculateMonthlySunSummary, formatGuestDate, formatGuestWindows } from '../utils/balconySunEngine.js';
import { bestStayForComparison, roomSunOptions, SUN_MOMENTS, UNAVAILABLE_STAY_SUN } from '../utils/stayRanking.js';
import { isEstimatedRoom } from '../utils/roomProfiles.js';
import { stayRoomDisplay, stayRoomTypesDisplay } from '../utils/stayRoomTypes.js';
import { formatSunDuration } from '../utils/formatSunDuration.js';
import ClayIcon from './common/ClayIcon.jsx';

const ROW_ICONS = Object.freeze({
  'Sun window': 'sun',
  'Total sun': 'sun',
  Coffee: 'coffee',
  Sunset: 'cocktail',
  'Best months': 'sun-calendar',
});

export default function StayComparison({ venues, moment, onClose, returnFocusRef }) {
  const sheet = useRef(null);
  const tableId = useId();
  const months = useMemo(() => venues.map(venue => {
    if (!venue.modelledRoom) return 'Unavailable';
    const summary = calculateMonthlySunSummary({ ...roomSunOptions(venue, venue.modelledRoom), year: Number(venue.daily.date.slice(0, 4)) });
    return summary.filter(m => m.totalMinutes > 0).sort((a, b) => b.totalMinutes - a.totalMinutes).slice(0, 3)
      .map(m => new Intl.DateTimeFormat('en', {month:'short',timeZone:'UTC'}).format(new Date(`${m.date}T12:00:00Z`))).join(', ') || 'No direct sun';
  }), [venues]);
  useEffect(() => {
    const panel = sheet.current;
    const previous = returnFocusRef?.current ?? document.activeElement;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    if (root) root.inert = true;
    sheet.current?.querySelector('button')?.focus({ preventScroll: true });
    const handleKeyDown = event => {
      if (event.defaultPrevented || !panel?.contains(event.target)) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Tab') {
        const controls = [...sheet.current.querySelectorAll('button, [tabindex="0"]')];
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
      if (root) root.inert = wasInert;
      const activeDialog = document.activeElement?.closest('[role="dialog"], [role="alertdialog"]');
      if (previous instanceof HTMLElement && previous.isConnected && (!activeDialog || activeDialog === panel || activeDialog.contains(previous))) previous.focus({ preventScroll: true });
    };
  }, [onClose, returnFocusRef]);
  // Facade-only stays compare their sunniest side; "Best room" only once every stay has room types.
  const facadeSides = venues.some(venue => stayRoomTypesDisplay(venue).mode === 'facade_sides');
  const bestStay = bestStayForComparison(venues);
  const rows = [
    ['Sun window', v => v.daily ? v.windowsText || 'No qualifying sun' : 'Unavailable'],
    ['Total sun', v => v.daily ? formatSunDuration(v.daily.totalMinutes) : 'Unavailable'],
    ['Coffee', v => v.daily ? formatGuestWindows(v.daily.morningCoffee.windows, v.daily.timeZone, v.daily.timeZone) || 'No morning sun' : 'Unavailable'],
    ['Sunset', v => v.daily ? formatGuestWindows(v.daily.sunsetDrinks.windows, v.daily.timeZone, v.daily.timeZone) || 'No sunset sun' : 'Unavailable'],
    ['Best months', (_, i) => months[i]],
  ];
  return createPortal(<motion.div className="ss-stay-overlay" initial={{opacity:0}} animate={{opacity:1}} onClick={onClose}>
    <motion.section ref={sheet} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="stay-compare-title" className="ss-stay-comparison" initial={{y:80}} animate={{y:0}} onClick={e => e.stopPropagation()}>
      <header><h2 id="stay-compare-title">Compare · {SUN_MOMENTS[moment]}</h2><button aria-label="Close comparison" onClick={onClose}>✕</button></header>
      <div className="ss-stay-table" role="region" aria-label="Stay comparison"><table>
        <caption>{facadeSides ? 'Sunniest side' : 'Best room'}</caption>
        <thead><tr>{venues.map((v, index) => <th scope="col" id={`${tableId}-stay-${index}`} key={v.id}>
          {bestStay && <span className="ss-stay-best-badge" aria-hidden={v !== bestStay || undefined}>{v === bestStay && <><ClayIcon name="sun" size={18} />Best stay</>}</span>}
          <span className="ss-stay-venue-name">{v.venueName}</span>
          <small>{v.modelledRoom ? stayRoomDisplay(v, v.modelledRoom).displayName : UNAVAILABLE_STAY_SUN}
            {isEstimatedRoom(v.modelledRoom) ? ' · Modelled' : ''}
            {v.daily && <><br />{formatGuestDate(`${v.daily.date}T12:00:00Z`, 'UTC')}</>}
          </small>
        </th>)}</tr></thead>
        {rows.map(([label, value], rowIndex) => <tbody key={label}>
          <tr><th id={`${tableId}-fact-${rowIndex}`} scope="rowgroup" colSpan={venues.length}><span className="ss-stay-row-label">{ROW_ICONS[label] && <ClayIcon name={ROW_ICONS[label]} size={20} />}{label}</span></th></tr>
          <tr>{venues.map((v, i) => <td key={v.id} headers={`${tableId}-stay-${i} ${tableId}-fact-${rowIndex}`}>{value(v, i)}</td>)}</tr>
        </tbody>)}
      </table></div>
      <p>Estimated from the sun’s path, not a weather forecast. Best months use representative days.</p>
    </motion.section>
  </motion.div>, document.body);
}
