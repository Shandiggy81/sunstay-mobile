import SunWindowsGraph from './SunWindowsGraph.jsx';
import './OutsideToday.css';

/**
 * The day's sun graph with the sentence that reads it, inside the card's own sun section. It has
 * no slider: it follows the one at the top of the card. `sun` is dayGraph.js dayModelSun(), and
 * `note` says when the buildings around the venue are averaged or not mapped.
 */
export default function DaySun({ sun, sentence = null, note = null }) {
    if (!sun) return null;
    return (
        <div className="ss-day-sun" data-day-sun>
            {sentence ? <p className="ss-outside__scene-sentence" data-scene-sentence>{sentence}</p> : null}
            <SunWindowsGraph bare {...sun} />
            {note ? <p className="ss-outside__note">{note}</p> : null}
        </div>
    );
}
