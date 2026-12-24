import { useRef } from 'react';
import SunSlider from './SunSlider.jsx';
import './VenueAnswer.css';

// Longer than this, and the line takes the smaller size so it still fits beside "Back to now".
const LONG = 32;

/**
 * The first answer on a venue's card, for now or the hour picked: a headline, one line about the
 * sun, and the card's one time slider (src/utils/venueAnswer.js). The line's row keeps its height
 * whatever it says, with the button or without, so the slider stays still under a finger.
 */
export default function VenueAnswer({ when, spokenWhen, headline = null, state = null, line, slider, onHour, onNow = null }) {
    const sliderRef = useRef(null);
    const backToNow = () => {
        onNow();
        // The button goes once the card is back on now, so the slider takes the focus.
        sliderRef.current?.focus({ preventScroll: true });
    };
    return (
        <div className="ss-answer" data-outside-today>
            {headline ? (
                <h3 className="ss-answer__headline" data-outside-verdict={state}>
                    {/* The pill below shows the time; read aloud, it comes first. */}
                    <span className="sr-only">{spokenWhen} </span>{headline}
                </h3>
            ) : null}
            <div className="ss-answer__sun">
                <span className="ss-outside__scene-pill" data-scene-pill>{when}</span>
                <p className="ss-answer__line" data-long={line.length > LONG || undefined} data-scene-title>{line}</p>
                {onNow ? <button type="button" className="ss-action ss-action--tertiary" onClick={backToNow}>Back to now</button> : null}
            </div>
            <SunSlider {...slider} onHour={onHour} inputRef={sliderRef} />
        </div>
    );
}
