import './OutsideToday.css';
import './SunSlider.css';

const COLOURS = Object.freeze({
    sun: 'var(--ss-slider-sun)',
    // The hatching lies under the whole track, so it shows where nothing covers it.
    hidden: 'transparent',
    shade: 'var(--ss-slider-shade)',
    night: 'var(--ss-slider-night)',
});

/** Where the middle of the thumb sits, 0 to 1 along the slider. */
const thumbAt = at => `calc(var(--ss-slider-thumb) / 2 + (100% - var(--ss-slider-thumb)) * ${at.toFixed(4)})`;
// The first and last colours run on to the track's ends.
const edgeAt = at => (at <= 0 ? '0%' : at >= 1 ? '100%' : thumbAt(at));

const paint = track => (track.length
    ? `linear-gradient(90deg, ${track.map(({ from, to, tone }) => `${COLOURS[tone]} ${edgeAt(from)} ${edgeAt(to)}`).join(', ')}), var(--ss-slider-hatch)`
    : 'var(--ss-slider-shade)');

/**
 * The card's one time slider, in the day's colours (src/utils/sunSlider.js).
 * It moves the app's time, so the picture above it and everything below follow.
 */
export default function SunSlider({ range, value, valueText, track = [], hours = [], onHour, inputRef = null }) {
    return (
        <div className="ss-sun-slider" data-sun-slider data-sun-track={track.map(part => part.tone).join(' ')}>
            <input
                ref={inputRef}
                type="range"
                className="ss-outside__slider"
                min={range.start}
                max={range.end}
                step={1}
                value={value}
                onChange={event => onHour(Number(event.target.value))}
                aria-label="Time of day"
                aria-valuetext={valueText}
                style={{ '--ss-slider-track': paint(track) }}
            />
            <div className="ss-sun-slider__hours" aria-hidden="true">
                {hours.map(({ hour, at, label }) => <span key={hour} style={{ left: thumbAt(at) }}>{label}</span>)}
            </div>
        </div>
    );
}
