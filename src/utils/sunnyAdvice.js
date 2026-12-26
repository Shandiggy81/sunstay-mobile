/**
 * What Sunny says in the mascot tooltip.
 *
 * Reads the same normalised weather as the header (via headerWeatherSummary),
 * so the temperature Sunny quotes is always the one the header shows. When live
 * weather is unavailable Sunny says so instead of inventing a reading.
 * Rain is the header's verdict too (citySkyNow): "raining" only with rain in
 * the current reading, otherwise "rain likely".
 */
import { headerWeatherSummary } from './headerWeatherSummary.js';
import { presentWind } from './presentWind.js';
import { citySkyNow } from './venueSun.js';
import { EXTREME_HEAT_FEELS_C } from '../data/windIntelligence.js';

function finite(value) {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

/**
 * @param {object|null} weather OpenWeather-shaped weather from WeatherContext.
 * @param {{ proTip?: string|null, now?: Date }} [options]
 * @returns {{ text: string, basis: 'tip'|'loading'|'unavailable'|'live' }}
 */
export function sunnyAdvice(weather, { proTip = null, now = new Date() } = {}) {
    const tip = typeof proTip === 'string' ? proTip.trim() : '';
    if (tip) return { text: `Pro tip: ${tip}`, basis: 'tip' };

    if (!weather) return { text: 'Checking the weather for you…', basis: 'loading' };

    if (weather.source === 'demo' || weather.unavailable) {
        return {
            text: "Live weather's unavailable right now. Venue sun times still work.",
            basis: 'unavailable',
        };
    }

    const windView = presentWind(weather);
    const summary = headerWeatherSummary(weather, { windView, now });
    const temp = finite(weather.main?.temp);
    if (temp == null) {
        return { text: "I can't read the temperature right now. Check the header for conditions.", basis: 'unavailable' };
    }

    // Same string as the header ("24°"), so the two can never disagree.
    const shown = summary.temperature;
    const condition = String(weather.weather?.[0]?.main || '').toLowerCase();
    // The header shows the description ("Mostly clear"), so the sky wording
    // here reads it first; `main` alone ("Clouds") made the two disagree.
    const sky = String(weather.weather?.[0]?.description || condition).toLowerCase();
    const cloud = finite(weather.clouds?.all);
    const wind = windView.speedKmh;
    const feels = finite(weather.apparentTemp ?? weather.main?.feels_like);
    const rain = citySkyNow(weather, { now })?.rain ?? null;
    const rounded = Math.round(temp);
    // Same day/night signal the header uses for its moon icon, so Sunny never
    // promises sun after sunset.
    const isNight = weather.isDay === false;
    const cosy = `A cosy spot with heaters suits ${isNight ? 'tonight' : 'today'}.`;

    let text;
    if (rain === 'raining' && condition.includes('thunder')) {
        text = `${shown} with storms about. Best to stay undercover.`;
    } else if (rain === 'raining') {
        text = `${shown} and raining. ${cosy}`;
    } else if (rain === 'likely') {
        text = `${shown} with rain likely. ${cosy}`;
    } else if (feels != null && feels >= EXTREME_HEAT_FEELS_C) {
        text = `${shown} and very hot. Somewhere shaded or inside is the better pick.`;
    } else if (wind != null && wind >= 30) {
        text = `${shown} but windy. Look for wind-sheltered spots.`;
    } else if (rounded >= 32) {
        text = isNight
            ? `${shown} and a hot night. Look for a breezy terrace and stay hydrated.`
            : `${shown} and hot. Find some shade and stay hydrated.`;
    } else if (rounded < 12) {
        text = isNight
            ? `A chilly ${shown} tonight. Fireplaces and heaters will feel best.`
            : `A chilly ${shown}. Sunny, sheltered spots will feel warmest.`;
    } else if (sky.includes('clear') || (cloud != null && cloud < 25)) {
        text = isNight
            ? `${shown} and a clear night. Good for a heated courtyard or rooftop.`
            : `${shown} and sunny. Great for an outdoor table.`;
    } else if (sky.includes('cloud') || sky.includes('overcast') || (cloud != null && cloud >= 60)) {
        text = isNight
            ? `${shown} and cloudy tonight. A cosy spot inside suits.`
            : `${shown} and cloudy. Check sun windows for the breaks.`;
    } else {
        text = `It's ${shown} right now.`;
    }
    return { text, basis: 'live' };
}
