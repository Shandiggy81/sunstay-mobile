import React, { useId, useMemo } from 'react';
import ClayIcon, { clayIconUrl } from './common/ClayIcon.jsx';
import { GraphLegend } from './graphs/GraphParts.jsx';
import { layoutSunWindows } from '../utils/sunWindowsGraph.js';
import { skyPillWord } from '../utils/skyNow.js';

const pillWidth = label => Math.max(42, 18 + label.length * 7.4);

/** The hill itself: sky, night, rooflines, golden sun and the hatched parts the forecast hides. */
function SunHills({ id, layout, unavailable, mini }) {
  return <>
    <defs>
      {[['sky', 'sky'], ['hill', 'sun'], ['shade', 'shade'], ['night', 'night']].map(([key, token]) => (
        <linearGradient key={key} id={`${id}-${key}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`var(--ss-graph-${token}-top)`} />
          <stop offset="1" stopColor={`var(--ss-graph-${token}-low)`} />
        </linearGradient>
      ))}
      <pattern id={`${id}-hatch`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="8" height="8" fill="var(--ss-graph-hidden)" />
        <rect width="2" height="8" fill="var(--ss-graph-hatch)" />
      </pattern>
      <clipPath id={`${id}-band`}><rect x="0" y="12" width="360" height="104" rx={mini ? 0 : 18} /></clipPath>
      {!unavailable && layout.windows.flatMap((window, i) => window.hidden.map((part, j) => (
        <clipPath key={`${i}-${j}`} id={`${id}-hidden-${i}-${j}`}><rect x={part.xStart} y="0" width={Math.max(0, part.xEnd - part.xStart)} height="120" /></clipPath>
      )))}
    </defs>
    <g aria-hidden="true" clipPath={`url(#${id}-band)`}>
      <rect x="0" y="12" width="360" height="104" fill={`url(#${id}-sky)`} />
      {unavailable ? <rect x="0" y="96" width="360" height="20" fill={`url(#${id}-shade)`} /> : <>
        {layout.gaps.map((gap, index) => (
          <path key={index} data-gap={gap.kind ?? 'gap'} d={gap.path} fill={`url(#${id}-${gap.kind === 'night' ? 'night' : 'shade'})`} />
        ))}
        {layout.windows.map((window, i) => (
          <g key={window.start}>
            <path data-sun-hill="true" d={window.path} fill={`url(#${id}-hill)`} />
            {window.hidden.map((part, j) => (
              <path key={part.start} data-sun-hidden={part.kind} d={window.path} fill={`url(#${id}-hatch)`} clipPath={`url(#${id}-hidden-${i}-${j})`} />
            ))}
          </g>
        ))}
      </>}
      {layout?.now?.withinAxis && (
        <g data-now-marker="true">
          <path d={`M ${layout.now.x} 20 V 116`} stroke="var(--ss-graph-ink)" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect={mini ? 'non-scaling-stroke' : undefined} />
          {!mini && <circle cx={layout.now.x} cy="112" r="3" fill="var(--ss-graph-ink)" stroke="#fff" strokeWidth="1.5" />}
        </g>
      )}
    </g>
  </>;
}

/**
 * The one sun graph (docs/agents/graphs.md): golden hills where the sun reaches
 * the spot on a clear day, hatched where today's forecast hides it, rooflines
 * where buildings block it. Callers supply engine windows and a clock.
 *
 * `variant="mini"` is the list row's size, with `ribbon` (dayGraph.js
 * windRibbon) for the wind. `bare` drops the frame, date line and sun times,
 * for a card that already says them, and puts `children` (a time slider)
 * between the graph and its key. `weather` is today's forecastSpans, and
 * `markerLabel` names a chosen hour in place of "Now".
 * `showSummary={false}` drops the caption and total for a caller that shows
 * its own headline from layoutSunWindows on the same input.
 * `sky` is today's sky-now verdict (skyNow.js): while rain or cloud blocks the
 * sun, the "Now" pill says so instead of "in sun" (rain also replaces "in shade").
 */
export default function SunWindowsGraph({
  windows, date, timezone = 'Australia/Melbourne', now, axisStart, axisEnd, sunrise, sunset, weather = null,
  variant = 'full', bare = false, ribbon = null, markerLabel = 'Now', footer, className = '', showSummary = true, sky = null, children = null,
}) {
  const id = `sun-windows-${useId().replace(/:/g, '')}`;
  const mini = variant === 'mini';
  const layout = useMemo(() => {
    try { return layoutSunWindows({ windows, date, timezone, now, axisStart, axisEnd, sunrise, sunset, weather }); }
    catch { return null; }
  }, [windows, date, timezone, now, axisStart, axisEnd, sunrise, sunset, weather]);
  const unavailable = !layout || (layout.invalidWindowCount > 0 && layout.windowCount === 0);
  const noSun = !unavailable && layout.windowCount === 0;
  const noSunText = layout?.clippedByAxis ? 'No direct sun in the shown hours' : 'No direct sun on this date';
  const incomplete = !unavailable && layout.invalidWindowCount > 0;
  const summary = unavailable ? 'Sun times unavailable' : layout.accessibleSummary;
  const marker = !unavailable && layout.now;
  const icons = unavailable ? [] : layout.windows.flatMap(window => window.icons.map(icon => ({ ...icon, key: `${window.start}-${icon.name}` })));
  const skyWord = marker?.withinAxis ? skyPillWord(sky) : null;
  const blockedWord = skyWord && (sky.kind === 'rain' || marker.inWindow) ? skyWord : null;
  const inSunNow = Boolean(marker?.inWindow) && !blockedWord;

  if (mini) {
    const ticks = unavailable ? [] : layout.ticks;
    return <div className={`ss-graph-mini ${className}`}>
      <div className="ss-graph-mini__plot">
        <svg role="img" aria-label={summary} data-sun-graph="mini" viewBox="0 12 360 104" preserveAspectRatio="none">
          <SunHills id={id} layout={layout} unavailable={unavailable} mini />
        </svg>
        {icons.map(icon => <img key={icon.key} data-window-sun={icon.name} src={clayIconUrl(icon.name)} alt="" aria-hidden="true" width={30} height={30}
          style={{ left: `clamp(16px, ${icon.x / 360 * 100}%, calc(100% - 16px))`, top: `clamp(16px, ${(icon.y - 12) / 104 * 100}%, 28px)` }} />)}
      </div>
      {ribbon && <span className="ss-graph-mini__wind" data-row-wind aria-hidden="true">
        {ribbon.map(run => <i key={run.left} style={{ left: `${run.left}%`, width: `${run.width}%`, background: run.colour }} />)}
      </span>}
      {ticks.length > 1 && <div className="ss-graph-mini__hours" aria-hidden="true">
        <span>{ticks[0].label}</span>
        {ticks.length > 2 && <span>{ticks[Math.floor(ticks.length / 2)].label}</span>}
        <span>{ticks.at(-1).label}</span>
      </div>}
    </div>;
  }

  const pill = pillWidth(markerLabel);
  const graph = (
    <svg role="img" aria-label={summary} data-sun-graph="full" viewBox="0 -8 360 154" className="block h-auto w-full overflow-visible font-sans">
      <SunHills id={id} layout={layout} unavailable={unavailable} />
      {/* The clay icons stand proud of the hill, outside the band's clip. */}
      <g aria-hidden="true">
        {icons.map(icon => (
          <image key={icon.key} data-window-sun={icon.name} href={clayIconUrl(icon.name)} width={icon.size} height={icon.size}
            x={Math.max(0, Math.min(360 - icon.size, icon.x - icon.size / 2))} y={icon.y - icon.size / 2} preserveAspectRatio="xMidYMid meet" focusable="false" />
        ))}
      </g>
      {marker?.withinAxis && (
        <g aria-hidden="true" transform={`translate(${Math.max(pill / 2, Math.min(360 - pill / 2, marker.x))} 4)`}>
          <rect x={-pill / 2} y="-11" width={pill} height="22" rx="11" fill="var(--ss-graph-ink)" />
          <text textAnchor="middle" y="4" fontSize="12" fontWeight="700" fill="#fff">{markerLabel}</text>
        </g>
      )}
      {!unavailable && layout.ticks.map((tick, index) => (
        <g key={tick.time} aria-hidden="true">
          <path d={`M ${tick.x} 118 V 123`} stroke="var(--color-slate-300)" />
          <text x={tick.x} y="138" textAnchor={index === 0 ? 'start' : index === layout.ticks.length - 1 ? 'end' : 'middle'}
            fontSize="12" fontWeight="600" fill="var(--color-slate-600)">{tick.label}</text>
        </g>
      ))}
    </svg>
  );
  const legend = unavailable ? null : <GraphLegend items={layout.legend} data-sun-legend />;

  if (bare) return <div className={`ss-graph--bare ${className}`}>{graph}{children}{legend}</div>;

  return (
    <section className={`ss-graph--card ${className}`}>
      {showSummary && (
        <>
          <p className="text-caption font-semibold text-slate-600">
            {incomplete ? 'Known direct sun on a clear day' : layout?.clippedByAxis ? 'Direct sun in shown hours on a clear day' : 'Direct sun on a clear day'}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            {noSun ? (
              <p data-sun-total="none" className="text-title font-extrabold leading-tight tracking-normal">{noSunText}</p>
            ) : (
              <p data-sun-total="true" className="text-title font-extrabold leading-tight tracking-normal tabular-nums">
                {unavailable ? '—' : layout.totalLabel}
              </p>
            )}
            {!unavailable && !noSun && (
              <p className="inline-flex items-center gap-1.5 text-secondary font-bold text-amber-900">
                <ClayIcon name="sun" size={28} />
                {layout.windowCount} sun {layout.windowCount === 1 ? 'window' : 'windows'}
              </p>
            )}
          </div>
        </>
      )}
      {layout && (
        <div className={`mb-2 flex flex-wrap items-center justify-between gap-2 text-caption font-semibold text-slate-600 ${showSummary ? 'mt-1' : ''}`}>
          <p><time dateTime={layout.date}>{layout.dateLabel}</time> · {layout.timezoneLabel}</p>
          {marker && <span data-now-pill="true" className={`rounded-pill px-2 py-1 font-semibold ${inSunNow ? 'bg-amber-100 text-amber-900' : 'bg-slate-200 text-slate-700'}`}>
            {marker.withinAxis ? `Now · ${blockedWord ?? (marker.inWindow ? 'in sun' : 'in shade')}` : 'Now · outside shown hours'}
          </span>}
        </div>
      )}
      {graph}
      {legend}
      {unavailable ? (
        <p className="mt-2 text-secondary font-semibold text-slate-600">Sun times unavailable</p>
      ) : noSun ? null : (
        <ul aria-label="Direct sun windows" className="mt-3 flex flex-wrap gap-2">
          {layout.windows.map(window => (
            <li key={window.start} className="flex min-h-11 min-w-0 flex-1 basis-[230px] items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-900">
              <ClayIcon name="sun" size={28} />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span className="break-words text-secondary font-bold">{window.rangeLabel}</span>
                <span className="text-caption font-semibold">{window.durationLabel}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {incomplete && <p className="mt-2 text-caption font-semibold text-slate-600">Some invalid sun times could not be shown.</p>}
      {footer != null && <div className="mt-3 min-w-0 text-caption leading-relaxed text-slate-600">{footer}</div>}
    </section>
  );
}
