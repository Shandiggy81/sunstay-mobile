import './OutsideToday.css';

/** Picks an hour on the app's one time of day; the current hour is no pick at all. */
export const pickHour = (model, onSelectMinutes, hour) => onSelectMinutes(hour === model.nowHour ? null : hour * 60);

/**
 * The slider under a day graph. It moves the app's one time of day (the one
 * the map and list read), so every day graph on the card follows it.
 */
export function DayChartSlider({ model, label, valueText, onSelectMinutes }) {
    return (
        <input
            type="range"
            className="ss-outside__slider"
            min={model.range.start}
            max={model.range.end}
            step={1}
            value={model.selectedHour}
            onChange={event => pickHour(model, onSelectMinutes, Number(event.target.value))}
            aria-label={label}
            aria-valuetext={valueText}
        />
    );
}
