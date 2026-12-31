import { useRef } from 'react';
import SunSlider from './SunSlider.jsx';
import './VenueAnswer.css';

// Longer than this, and the line takes the smaller size so it still fits beside "Back to now".
const LONG = 32;
const BACK = 'Back to now';

/**
 * The first answer on a venue's card, for now or the hour picked: a headline, one line about the
 * sun, and the card's one time slider (src/utils/venueAnswer.js, or stayAnswer.js for a stay).
 * The slider stays still under a finger: the line's row keeps its height, with the button or
 * without. A stay's words can wrap further, so it also passes `hold`: everything its day can say,
 * laid out unseen in the same place, which keeps room for the longest.
 */
export default function VenueAnswer({ when, spokenWhen, headline = null, state = null, line, slider, hold = null, onHour, onNow = null }) {
    const sliderRef = useRef(null);
    const backToNow = () => {
        onNow();
        // The button goes once the card is back on now, so the slider takes the focus.
        sliderRef.current?.focus({ preventScroll: true });
    };
    return (
        <div className={`ss-answer${hold ? ' ss-answer--stay' : ''}`} data-outside-today>
            <div className="ss-answer__stack">
                {hold?.headlines.map(text => <span key={text} className="ss-answer__headline" data-hold={text} aria-hidden="true" />)}
                {headline ? (
                    <h3 className="ss-answer__headline" data-outside-verdict={state}>
                        {/* The pill below shows the time; read aloud, it comes first. */}
                        <span className="sr-only">{spokenWhen} </span>{headline}
                    </h3>
                ) : null}
            </div>
            <div className="ss-answer__stack">
                {hold?.lines.map(text => (
                    <div key={text} className="ss-answer__sun" aria-hidden="true">
                        <span className="ss-outside__scene-pill" data-hold={hold.when} />
                        <span className="ss-answer__line" data-hold={text} />
                        {/* A real button, so it's exactly as wide as the one it keeps room for. */}
                        {hold.button ? <button type="button" disabled tabIndex={-1} className="ss-action ss-action--tertiary" data-hold={BACK} /> : null}
                    </div>
                ))}
                <div className="ss-answer__sun">
                    <span className="ss-outside__scene-pill" data-scene-pill>{when}</span>
                    <p className="ss-answer__line" data-long={line.length > LONG || undefined} data-scene-title>{line}</p>
                    {onNow ? <button type="button" className="ss-action ss-action--tertiary" onClick={backToNow}>{BACK}</button> : null}
                </div>
            </div>
            <SunSlider {...slider} onHour={onHour} inputRef={sliderRef} />
        </div>
    );
}
