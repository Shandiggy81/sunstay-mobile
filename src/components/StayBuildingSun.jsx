import { SideCards } from './BuildingSunPlan.jsx';
import ClayIcon from './common/ClayIcon.jsx';
import { sidesWindLine } from '../utils/buildingSideWind.js';

/**
 * A stay's sides, one card each, for the date and hour at the top of its card.
 * The building itself, the headline and the slider are up there.
 *
 * @param {object} props
 * @param {object|null} props.day stayBuildingSunDay()
 * @param {object|null} props.view buildingSunView().view of that day
 * @param {{ from: number|null, kmh: number|null }|null} [props.wind] the wind now, when the date is today
 */
export default function StayBuildingSun({ day, view, wind = null }) {
    const modelled = day?.sides.filter(side => side.totalMinutes != null) ?? [];
    const level = modelled[0]?.level;
    const sharedLevel = level && modelled.every(side => side.level === level) ? level.toLowerCase() : null;
    const windLine = view && wind ? sidesWindLine(view.sides.map(side => ({ title: side.name, bearing: side.bearing })), wind) : null;

    return (
        <div className="ss-building-sun" data-stay-building-sun>
            {view ? <SideCards sides={view.sides} day={day} /> : <p className="ss-building-sun__empty">Sun estimate unavailable</p>}
            {windLine && <p className="ss-building-sun__note ss-building-sun__wind"><ClayIcon name="windsock" size={24} />{windLine}</p>}
            {modelled.length > 0 && <p className="ss-building-sun__note">
                Clear-sky estimate{sharedLevel ? ` at ${sharedLevel}` : ''} from the sun’s path and nearby buildings.
            </p>}
        </div>
    );
}
