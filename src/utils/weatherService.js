// src/utils/weatherService.js
import { firstFinite } from './finiteOrNull.js';
import { codeForClearness, currentSkyClearness, effectiveCloudCover, hourlySkyClearness } from './skyClearness.js';
import { parseVenueDateTime } from './venueTime.js';
import { fetchOpenMeteoResponse } from './openMeteoClient.js';
import { MS_TO_KMH, toWindKmh, windDegrees } from './windUnits.js';

export const toUnixTimestamp = (isoDateTime, timeZone) => {
    const instant = parseVenueDateTime(isoDateTime, timeZone);
    return instant ? Math.floor(instant.getTime() / 1000) : null;
};

export const getWeatherFromOpenMeteoCode = (code) => {
    if (code === 0) return { main: 'Clear', description: 'clear sky', icon: '01d' };
    if ([1].includes(code)) return { main: 'Clouds', description: 'mostly clear', icon: '02d' };
    if ([2].includes(code)) return { main: 'Clouds', description: 'partly cloudy', icon: '03d' };
    if ([3].includes(code)) return { main: 'Clouds', description: 'overcast', icon: '04d' };
    if ([45, 48].includes(code)) return { main: 'Fog', description: 'foggy', icon: '50d' };
    if ([51, 53, 55, 56, 57].includes(code)) return { main: 'Drizzle', description: 'drizzle', icon: '09d' };
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { main: 'Rain', description: 'rain showers', icon: '10d' };
    if ([71, 73, 75, 77, 85, 86].includes(code)) return { main: 'Snow', description: 'snow', icon: '13d' };
    if ([95, 96, 99].includes(code)) return { main: 'Thunderstorm', description: 'thunderstorm', icon: '11d' };
    return { main: 'Clouds', description: 'variable cloud', icon: '03d' };
};

export const getThemeFromCondition = (condition) => {
    if (condition.includes('rain') || condition.includes('drizzle')) return 'rainy';
    if (condition.includes('cloud') || condition.includes('fog')) return 'cloudy';
    if (condition.includes('wind') || condition.includes('gale')) return 'windy';
    return 'sunny';
};

const MELBOURNE_OFFSET_SECONDS = 36000;

/**
 * Open-Meteo hourly `time` strings are timezone-naive wall clock for the
 * requested zone (e.g. "2026-09-12T14:00" = 14:00 Australia/Melbourne).
 * Shift `now` by the response offset and read UTC getters to rebuild that key.
 */
export function wallClockHourKey(now, utcOffsetSeconds = MELBOURNE_OFFSET_SECONDS) {
    const shifted = new Date(now.getTime() + utcOffsetSeconds * 1000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const d = String(shifted.getUTCDate()).padStart(2, '0');
    const h = String(shifted.getUTCHours()).padStart(2, '0');
    return `${y}-${m}-${d}T${h}:00`;
}

export function parseOpenMeteoLocalTime(iso, utcOffsetSeconds = MELBOURNE_OFFSET_SECONDS) {
    if (!iso) return null;
    if (/Z$|[+-]\d{2}:\d{2}$/.test(iso)) {
        const ms = Date.parse(iso);
        return Number.isFinite(ms) ? ms : null;
    }
    const asUtc = Date.parse(`${iso}Z`);
    if (!Number.isFinite(asUtc)) return null;
    return asUtc - utcOffsetSeconds * 1000;
}

/**
 * Instant for an Open-Meteo hourly `time` string in the forecast timezone.
 * @param {string} iso
 * @param {number} [utcOffsetSeconds=36000]
 * @returns {Date|null}
 */
export function openMeteoLocalTimeToDate(iso, utcOffsetSeconds = MELBOURNE_OFFSET_SECONDS) {
    const ms = parseOpenMeteoLocalTime(iso, utcOffsetSeconds);
    return ms == null ? null : new Date(ms);
}

/**
 * Index of the hourly slot that contains `now`.
 * @param {object} hourly - Open-Meteo hourly block (`time` + parallel arrays)
 * @param {number} [utcOffsetSeconds=36000]
 * @param {Date} [now]
 * @returns {number}
 */
export function getCurrentHourlyIndex(hourly, utcOffsetSeconds = MELBOURNE_OFFSET_SECONDS, now = new Date()) {
    const times = hourly?.time;
    if (!Array.isArray(times) || times.length === 0) return 0;

    const key = wallClockHourKey(now, utcOffsetSeconds);
    const exact = times.indexOf(key);
    if (exact >= 0) return exact;

    let best = 0;
    const nowMs = now.getTime();
    for (let i = 0; i < times.length; i++) {
        const ms = parseOpenMeteoLocalTime(times[i], utcOffsetSeconds);
        if (ms != null && ms <= nowMs) best = i;
    }
    return best;
}

export const OPEN_METEO_CACHE_TTL_MS = 30 * 60 * 1000;
export const OPEN_METEO_FETCH_TIMEOUT_MS = 9000;
// Earlier entries can contain synthetic temperatures and precipitation probabilities.
export const OPEN_METEO_CACHE_PREFIX = 'sunstay_om_v4_';
const percentage = value => Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;

const openMeteoMemoryCache = new Map();

/** Geographic cache key: nearby venues share a payload at 2 decimal places. */
export function weatherCacheKey(lat, lon) {
    const la = Number(lat);
    const lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    return `${la.toFixed(2)}_${lo.toFixed(2)}`;
}

function openMeteoStorageKey(geoKey) {
    return `${OPEN_METEO_CACHE_PREFIX}${geoKey}`;
}

function readLocalStorageEntry(geoKey) {
    try {
        if (typeof localStorage === 'undefined') return null;
        const raw = localStorage.getItem(openMeteoStorageKey(geoKey));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.data || !Number.isFinite(parsed.timestamp)) return null;
        return parsed;
    } catch {
        return null;
    }
}

function writeLocalStorageEntry(geoKey, entry) {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(openMeteoStorageKey(geoKey), JSON.stringify(entry));
    } catch {
        // Quota / private mode — memory cache still works
    }
}

/** Cached `{ data, timestamp }` within the TTL, where timestamp is the original fetch time. */
export function readOpenMeteoCacheEntry(lat, lon, now = Date.now()) {
    const geoKey = weatherCacheKey(lat, lon);
    if (!geoKey) return null;

    const mem = openMeteoMemoryCache.get(geoKey);
    if (mem && now - mem.timestamp <= OPEN_METEO_CACHE_TTL_MS) return mem;
    if (mem) openMeteoMemoryCache.delete(geoKey);

    const stored = readLocalStorageEntry(geoKey);
    if (stored && now - stored.timestamp <= OPEN_METEO_CACHE_TTL_MS) {
        openMeteoMemoryCache.set(geoKey, stored);
        return stored;
    }
    return null;
}

export function readOpenMeteoCache(lat, lon, now = Date.now()) {
    return readOpenMeteoCacheEntry(lat, lon, now)?.data ?? null;
}

export function writeOpenMeteoCache(lat, lon, data, now = Date.now()) {
    const geoKey = weatherCacheKey(lat, lon);
    if (!geoKey || data == null) return;
    const entry = { data, timestamp: now };
    openMeteoMemoryCache.set(geoKey, entry);
    writeLocalStorageEntry(geoKey, entry);
}

export function clearOpenMeteoWeatherCache() {
    openMeteoMemoryCache.clear();
    try {
        if (typeof localStorage === 'undefined') return;
        const keys = [];
        for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i);
            if (key && key.startsWith(OPEN_METEO_CACHE_PREFIX)) keys.push(key);
        }
        keys.forEach((key) => localStorage.removeItem(key));
    } catch {
        // ignore
    }
}

function timeoutReason() {
    return typeof DOMException === 'function'
        ? new DOMException('Open-Meteo request timed out', 'TimeoutError')
        : Object.assign(new Error('Open-Meteo request timed out'), { name: 'TimeoutError' });
}

/**
 * Combine a caller abort with a hard timeout. Uses a ref'd timer so Node
 * scripts (verify) stay alive; AbortSignal.timeout() unrefs and can miss.
 */
export function openMeteoAbortSignal(userSignal, timeoutMs = OPEN_METEO_FETCH_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => {
        if (!controller.signal.aborted) controller.abort(timeoutReason());
    }, timeoutMs);

    const onUserAbort = () => {
        clearTimeout(timer);
        if (!controller.signal.aborted) {
            controller.abort(userSignal?.reason ?? (typeof DOMException === 'function'
                ? new DOMException('Aborted', 'AbortError')
                : Object.assign(new Error('Aborted'), { name: 'AbortError' })));
        }
    };
    if (userSignal) {
        if (userSignal.aborted) onUserAbort();
        else userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
    controller.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        userSignal?.removeEventListener?.('abort', onUserAbort);
    }, { once: true });
    return controller.signal;
}

export const fetchOpenMeteoWeatherLive = async (lat, lon, signal, { supabaseUrl, anonKey, fetchImpl } = {}) => {
    const params = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),
        current: [
            'temperature_2m',
            'apparent_temperature',
            'relative_humidity_2m',
            'precipitation',
            'weather_code',
            'wind_speed_10m',
            'wind_direction_10m',
            'wind_gusts_10m',
            'cloud_cover',
            'uv_index',
            'is_day',
            'shortwave_radiation',
            'surface_pressure',
        ].join(','),
        hourly: [
            'temperature_2m',
            'apparent_temperature',
            'precipitation_probability',
            'weather_code',
            'cloud_cover',
            'wind_speed_10m',
            'wind_direction_10m',
            'wind_gusts_10m',
            'shortwave_radiation',
            'uv_index',
            'is_day',
        ].join(','),
        daily: [
            'weather_code',
            'temperature_2m_max',
            'temperature_2m_min',
            'sunrise',
            'sunset',
            'uv_index_max',
            'precipitation_sum',
            'wind_speed_10m_max',
        ].join(','),
        timezone: 'Australia/Melbourne',
        forecast_days: '2',
        wind_speed_unit: 'kmh',
    });

    const url = `https://api.open-meteo.com/v1/forecast?${params}`;
    const response = await fetchOpenMeteoResponse('forecast', lat, lon, { signal, directUrl: url, supabaseUrl, anonKey, fetchImpl });
    if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
    const data = await response.json();

    const current = data?.current ?? {};
    const daily = data?.daily ?? {};
    const hourly = data?.hourly ?? {};
    const utcOffsetSeconds = Number.isFinite(data?.utc_offset_seconds)
        ? data.utc_offset_seconds
        : MELBOURNE_OFFSET_SECONDS;
    const now = new Date();
    const hourlyIndex = getCurrentHourlyIndex(hourly, utcOffsetSeconds, now);
    // An earlier or later slot cannot stand in for the current observation.
    const currentHour = hourly.time?.[hourlyIndex] === wallClockHourKey(now, utcOffsetSeconds) ? hourlyIndex : -1;
    const temperature = firstFinite(current.temperature_2m, hourly.temperature_2m?.[currentHour]);
    const readingCode = firstFinite(current.weather_code, hourly.weather_code?.[currentHour]);
    if (temperature == null || readingCode == null) throw new Error('Open-Meteo current weather is incomplete');

    const windKmh = toWindKmh(current.wind_speed_10m) ?? toWindKmh(hourly.wind_speed_10m?.[currentHour]);
    const windDirection = windDegrees(current.wind_direction_10m) ?? windDegrees(hourly.wind_direction_10m?.[currentHour]);
    const windGusts = toWindKmh(current.wind_gusts_10m) ?? toWindKmh(hourly.wind_gusts_10m?.[currentHour]);
    const precipProbability = percentage(hourly.precipitation_probability?.[currentHour]);
    const apparentTemp = firstFinite(current.apparent_temperature, hourly.apparent_temperature?.[currentHour]);
    const uvIndex = firstFinite(current.uv_index, hourly.uv_index?.[currentHour]);

    // Thin high cloud counts towards cloud_cover but barely dims the sun, so
    // judge the cloud codes by how much sunlight is forecast to reach the
    // ground (see skyClearness.js). Raw codes stay in weather_code_raw.
    const skyClearness = hourlySkyClearness(hourly, utcOffsetSeconds, lat, lon);
    const rawHourlyCodes = Array.isArray(hourly.weather_code) ? hourly.weather_code : null;
    const hourlyCodes = rawHourlyCodes
        ? rawHourlyCodes.map((code, i) => codeForClearness(code, skyClearness[i]))
        : rawHourlyCodes;
    const currentClearness = currentSkyClearness(current.shortwave_radiation, lat, lon)
        ?? skyClearness[currentHour] ?? null;
    const wmoCode = codeForClearness(readingCode, currentClearness) ?? readingCode;
    const rawCloudCover = percentage(current.cloud_cover) ?? percentage(hourly.cloud_cover?.[currentHour]);
    const cloudCover = effectiveCloudCover(rawCloudCover, currentClearness) ?? rawCloudCover;
    const rawHourlyCloud = Array.isArray(hourly.cloud_cover) ? hourly.cloud_cover : null;
    const hourlyCloud = rawHourlyCloud
        ? rawHourlyCloud.map((pct, i) => effectiveCloudCover(pct, skyClearness[i]))
        : rawHourlyCloud;
    const weatherDesc = getWeatherFromOpenMeteoCode(wmoCode);

    // Derive sunrise/sunset unix from daily ISO strings
    const sunriseUnix = toUnixTimestamp(daily.sunrise?.[0], data?.timezone);
    const sunsetUnix = toUnixTimestamp(daily.sunset?.[0], data?.timezone);

    return {
        main: {
            temp: temperature,
            feels_like: apparentTemp,
            humidity: percentage(current.relative_humidity_2m),
        },
        weather: [weatherDesc],
        wind: { speed: windKmh == null ? null : windKmh / MS_TO_KMH, deg: windDirection },
        clouds: { all: cloudCover },
        uvi: uvIndex,
        sys: {
            sunrise: sunriseUnix,
            sunset: sunsetUnix,
        },
        name: 'Melbourne',
        source: 'open-meteo',
        theme: getThemeFromCondition(weatherDesc.description),
        isDay: current.is_day === 1,
        shortwaveRadiation: firstFinite(current.shortwave_radiation, hourly.shortwave_radiation?.[currentHour]),
        windGusts,
        windDirection,
        windKmh,
        precipitation: firstFinite(current.precipitation),
        precipProbability,
        cloudCoverPct: cloudCover,
        apparentTemp,
        utcOffsetSeconds,
        skyClearness: currentClearness,
        cloudCoverRaw: rawCloudCover,
        hourly: {
            ...hourly,
            weather_code: hourlyCodes,
            weather_code_raw: rawHourlyCodes,
            sky_clearness: skyClearness,
            cloud_cover: hourlyCloud,
            cloud_cover_raw: rawHourlyCloud,
            precipitation_probability: hourly.precipitation_probability?.map(percentage),
            wind_speed_10m: hourly.wind_speed_10m?.map(speed => toWindKmh(speed)),
            wind_direction_10m: Array.isArray(hourly.time) ? hourly.time.map((_, i) => windDegrees(hourly.wind_direction_10m?.[i])) : [],
            wind_gusts_10m: Array.isArray(hourly.time) ? hourly.time.map((_, i) => toWindKmh(hourly.wind_gusts_10m?.[i])) : [],
            _tzOffsetSeconds: utcOffsetSeconds,
            _currentIndex: hourlyIndex,
        },
        daily,
    };
};

/**
 * Weather plus provenance for DataBadge: `kind` is 'live' for a fresh fetch and
 * for a cache hit alike, and `fetchedAt` (epoch ms) is when the data was actually
 * fetched, so a cache hit reports its original age.
 */
export const fetchOpenMeteoWeatherWithMeta = async (lat, lon, signal, options = {}) => {
    const cached = readOpenMeteoCacheEntry(lat, lon);
    if (cached) return { data: cached.data, kind: 'live', fetchedAt: cached.timestamp };

    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : OPEN_METEO_FETCH_TIMEOUT_MS;
    const data = await fetchOpenMeteoWeatherLive(lat, lon, openMeteoAbortSignal(signal, timeoutMs));
    const fetchedAt = Date.now();
    writeOpenMeteoCache(lat, lon, data, fetchedAt);
    return { data, kind: 'live', fetchedAt };
};

export const fetchOpenMeteoWeather = async (lat, lon, signal, options = {}) =>
    (await fetchOpenMeteoWeatherWithMeta(lat, lon, signal, options)).data;

export function mapWeatherCode(wmoCode) {
  if (wmoCode === 0) return { label: 'Clear', icon: '\u2600\uFE0F' };
  if (wmoCode === 1 || wmoCode === 2) return { label: 'Partly Cloudy', icon: '\u26C5' };
  if (wmoCode === 3) return { label: 'Overcast', icon: '\u2601\uFE0F' };
  if (wmoCode >= 45 && wmoCode <= 48) return { label: 'Fog', icon: '\uD83C\uDF2B\uFE0F' };
  if (wmoCode >= 51 && wmoCode <= 67) return { label: 'Rain', icon: '\uD83C\uDF27\uFE0F' };
  if (wmoCode >= 71 && wmoCode <= 77) return { label: 'Snow', icon: '\u2744\uFE0F' };
  if (wmoCode >= 80 && wmoCode <= 82) return { label: 'Showers', icon: '\uD83C\uDF26\uFE0F' };
  if (wmoCode >= 95) return { label: 'Thunderstorm', icon: '\u26C8\uFE0F' };
  return { label: 'Unknown', icon: '\uD83C\uDF24\uFE0F' };
}

export function getComfortLevel({ apparentTemp, precipProbability, windKmh }) {
  if (precipProbability > 60) return { label: 'Rain likely', icon: '\uD83C\uDF27\uFE0F', cozy: true };
  if (!Number.isFinite(apparentTemp)) return { label: 'Feels-like unavailable', cozy: false };
  if (apparentTemp < 12) return { label: 'Cold', icon: '\uD83E\uDDE5', cozy: true };
  // Windy only for sustained wind_speed_10m >= 20 km/h (same baseline as WIND_SOFT_KMH).
  // Light breeze (~6 km/h) falls through to Comfortable/Mild — do not label it Windy.
  const wind = toWindKmh(windKmh);
  if (wind == null) return { label: 'Wind unavailable', cozy: false };
  if (wind >= 20) return { label: 'Windy', icon: '\uD83D\uDCA8', cozy: false };
  if (apparentTemp >= 18 && apparentTemp <= 28) return { label: 'Comfortable', icon: '\uD83D\uDE0A', cozy: false };
  if (apparentTemp > 28) return { label: 'Hot', icon: '\uD83E\uDD75', cozy: false };
  return { label: 'Mild', icon: '\uD83C\uDF24\uFE0F', cozy: false };
}
