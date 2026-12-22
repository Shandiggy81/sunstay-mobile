import ClayIcon from './common/ClayIcon.jsx';
import { bookingDemoHref } from '../utils/bookingDemo.js';

const DOORS = [
    { kind: 'hotel', label: 'Stays', note: 'Demo booking', icon: 'hotel-views' },
    { kind: 'property', label: 'Properties', note: 'Demo compare', icon: 'courtyard-terrace' },
];

/**
 * Doors from the home screen to the fictional stay and property demo
 * (BookingPreview). They open a separate page, so the demo listings never mix
 * with live venues; the venue list is the sheet these sit in.
 * Inside the draggable peek a tap must not also toggle the sheet.
 */
export default function HomeDemoLinks({ className = '' }) {
    return (
        <nav className={`ss-home-demo-links ${className}`} aria-label="Stays and properties demo"
            onClick={event => event.stopPropagation()}>
            {DOORS.map(door => (
                <a key={door.kind} href={bookingDemoHref(door.kind)}>
                    <ClayIcon name={door.icon} size={30} />
                    {/* The {' '} keeps the words apart in the link's name. */}
                    <span><strong>{door.label}</strong>{' '}<small>{door.note}</small></span>
                </a>
            ))}
        </nav>
    );
}
