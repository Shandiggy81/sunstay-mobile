import { useId } from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import './ClayScene.css';

const WIDTH = 358;
const HEIGHT = 272;
const xAt = x => 18 + x * 322;
const yAt = y => 210 - y * 170;
const points = line => line.map(({ x, y }) => `${xAt(x)},${yAt(y)}`).join(' ');
const position = (x, y) => ({
    '--ss-clay-x': `${x / WIDTH * 100}cqw`,
    top: `${y / HEIGHT * 100}%`,
});

const BUILDINGS = [
    { x: 1, y: 159, w: 46, h: 63, windows: 2 },
    { x: 38, y: 142, w: 54, h: 80, windows: 3 },
    { x: 270, y: 153, w: 49, h: 69, windows: 2 },
    { x: 309, y: 170, w: 48, h: 52, windows: 2 },
];

const STARS = [[24, 27], [58, 75], [87, 39], [118, 59], [155, 21], [197, 52],
    [227, 23], [260, 60], [297, 30], [328, 48], [213, 96], [337, 111], [34, 115]];

function ClayBuildings({ fill, side }) {
    return BUILDINGS.map(({ x, y, w, h, windows }) => (
        <g key={x}>
            <rect x={x + 5} y={y + 4} width={w} height={h} rx="8" fill={side} />
            <rect x={x} y={y} width={w - 3} height={h} rx="8" fill={fill} />
            {Array.from({ length: windows * 2 }, (_, index) => (
                <rect key={index} x={x + 9 + (index % windows) * 13}
                    y={y + 13 + Math.floor(index / windows) * 16}
                    width="7" height="9" rx="2" fill="#9a8178" opacity=".36" />
            ))}
        </g>
    ));
}

/** `cover` fills the top of a venue's card: sky and ground run to both edges behind the same drawing. */
export default function ClayScene({ scene, cover = false }) {
    const id = `clay-${useId()}`;
    if (!scene) return null;
    // Without a place on the path the icon sits up on the left, clear of the card's close button.
    const sun = scene.sun ? { x: xAt(scene.sun.x), y: yAt(scene.sun.y) }
        : { x: cover ? 107 : 81, y: scene.phase === 'dawn' ? 121 : 57 };
    const beam = scene.light === 'full' || scene.light === 'half';
    const words = scene.label ? { role: 'img', 'aria-label': scene.label } : { 'aria-hidden': true };

    return (
        <div className={`ss-clay-scene${cover ? ' ss-clay-scene--cover' : ''}`} {...words} data-clay-scene
            data-scene-state={scene.state} data-scene-phase={scene.phase}>
            {cover && <span className="ss-clay-scene__ground" aria-hidden="true" />}
            <div className="ss-clay-scene__art" data-dim={scene.dim || undefined} aria-hidden="true">
                <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="ss-clay-scene__drawing">
                    <defs>
                        <pattern id={`${id}-hatch`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
                            <rect width="5" height="5" fill="#fbefd7" />
                            <rect width="1.5" height="5" fill="#bfae94" />
                        </pattern>
                        <linearGradient id={`${id}-block`} x2="1" y2="1" gradientUnits="objectBoundingBox">
                            <stop stopColor="#fff7e9" /><stop offset="1" stopColor="#d2b6a2" />
                        </linearGradient>
                        <linearGradient id={`${id}-ground`} x2="0" y2="1">
                            <stop stopColor="var(--ss-clay-ground-top)" />
                            <stop offset="1" stopColor="var(--ss-clay-ground-bottom)" />
                        </linearGradient>
                        <linearGradient id={`${id}-beam`} x2="0" y2="1">
                            <stop stopColor="#f2b741" stopOpacity=".25" />
                            <stop offset="1" stopColor="#f2b741" stopOpacity=".09" />
                        </linearGradient>
                        <radialGradient id={`${id}-pool`}>
                            <stop stopColor="#ffd66b" stopOpacity=".87" />
                            <stop offset="1" stopColor="#f4b535" stopOpacity="0" />
                        </radialGradient>
                    </defs>
                    {scene.stars && <g fill="#f4eee2">
                        {STARS.map(([x, y], index) => <circle key={x} cx={x} cy={y} r={index % 3 ? 1 : 1.65} opacity={index % 2 ? 0.55 : 0.9} />)}
                    </g>}
                    <ClayBuildings fill={`url(#${id}-block)`} side="#c5a38d" />
                    <path d="M0 216 Q86 209 179 215 T358 216 V272 H0Z" fill={`url(#${id}-ground)`} />
                    {scene.path.length > 1 && <polyline points={points(scene.path)} className="ss-clay-scene__path" />}
                    {scene.clear.map((line, index) => (
                        <polyline key={index} data-scene-clear points={points(line)}
                            className="ss-clay-scene__stretch" stroke={`url(#${id}-hatch)`} />
                    ))}
                    {scene.gold.map((line, index) => (
                        <polyline key={index} data-scene-gold points={points(line)}
                            className="ss-clay-scene__stretch" stroke="#e99d16" />
                    ))}
                    {beam && <g opacity={scene.light === 'half' ? 0.5 : 1}>
                        <path d={`M ${sun.x - 8},${sun.y} Q ${sun.x - 2},${sun.y - 4} ${sun.x + 8},${sun.y} L 267,237 Q 179,269 91,237 Z`}
                            fill={`url(#${id}-beam)`} />
                        <ellipse cx="179" cy="237" rx="88" ry="25" fill={`url(#${id}-pool)`} />
                    </g>}
                    {scene.light === 'shadow' && <ellipse cx="179" cy="238" rx="70" ry="10" fill="#475569" opacity=".24" />}
                </svg>
                <div className="ss-clay-scene__spot" data-scene-spot={scene.spot.icon}
                    data-muted={scene.muted || undefined}>
                    <ClayIcon name={scene.spot.icon} size={172} />
                </div>
                {scene.skyIcons.map((name, index) => (
                    <span key={name} className="ss-clay-scene__sky-icon" data-scene-icon={name}
                        style={position(sun.x + (index ? 9 : 0), sun.y + (index ? 7 : 0))}>
                        <ClayIcon name={name} size={62} />
                    </span>
                ))}
                {scene.ends.map(({ x, y, text, edge }) => (
                    <span key={`${edge}-${x}`} className="ss-clay-scene__end" data-scene-end={edge}
                        style={position(xAt(x), yAt(y))}>{text}</span>
                ))}
            </div>
        </div>
    );
}
