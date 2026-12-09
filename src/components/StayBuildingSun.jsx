import { useMemo } from 'react';
import { stayBuildingSunDay } from '../utils/buildingSunPlan.js';
import { stayRoomTypesDisplay } from '../utils/stayRoomTypes.js';
import BuildingSunPlan from './BuildingSunPlan.jsx';

export default function StayBuildingSun({ rooms, venue, date, now, wind, sky, forecast, range, selectedMinutes, onSelectMinutes }) {
    const day = useMemo(() => stayBuildingSunDay({
        rooms, venue, date, display: stayRoomTypesDisplay(venue),
    }), [rooms, venue, date]);
    const modelled = day.sides.filter(side => side.totalMinutes != null);
    const level = modelled[0]?.level;
    const sharedLevel = level && modelled.every(side => side.level === level) ? level.toLowerCase() : null;

    return (
        <div className="ss-building-sun" data-stay-building-sun>
            <BuildingSunPlan key={date} day={day} now={now} sky={sky} forecast={forecast} range={range}
                selectedMinutes={selectedMinutes} onSelectMinutes={onSelectMinutes} wind={wind} />
            {modelled.length > 0 && <p className="ss-building-sun__note">
                Clear-sky estimate{sharedLevel ? ` at ${sharedLevel}` : ''} from the sun’s path and nearby buildings.
            </p>}
        </div>
    );
}
