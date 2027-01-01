import ForecastErrorBoundary from './common/ForecastErrorBoundary.jsx';
import './VenuePicture.css';

/**
 * The top of a venue's card: its picture, edge to edge, with the card's buttons
 * on it. The buttons stay on screen until the picture has scrolled away.
 *
 * @param {object} props
 * @param {boolean} [props.dark] the picture is a night one, so the handle turns light
 * @param {React.ReactNode} props.toolbar
 * @param {React.ReactNode} props.children the picture; if it can't be drawn, an empty sky stands in
 */
export default function VenuePicture({ dark = false, toolbar, children }) {
    return (
        <div className="ss-venue-picture" data-venue-picture data-dark={dark || undefined}>
            {toolbar}
            <ForecastErrorBoundary fallback={<div className="ss-venue-picture__empty" aria-hidden="true" />}>
                {children}
            </ForecastErrorBoundary>
        </div>
    );
}
