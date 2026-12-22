import { useId, useState } from 'react';
import { X } from 'lucide-react';
import { usePartnerTools } from '../hooks/usePartnerTools.js';
import { AREA_KINDS, AREA_NAME_MAX } from '../utils/areaUpdates.js';
import { ALLERGEN_HANDLING, ALLERGY_CAVEAT, DOG_RULES, KID_RULES, MAX_AREAS, MENU_OPTIONS, PRAM_RULES } from '../utils/partnerTools.js';
import './PartnerToolsEditor.css';

const WAY_IN = [[true, 'Step-free'], [false, 'Steps'], [null, 'Not sure']];
const entries = rules => [...Object.entries(rules), [null, 'Not sure']];
const blankArea = area => ({ stepFree: null, steps: null, dogs: null, prams: null, kids: null, ...area });

/** Pressed buttons for one question, as the partner tools' other choices are. */
function Choice({ legend, options, value, onChange, stacked = false }) {
    return <fieldset className={`ss-partner-choice${stacked ? ' ss-partner-choice--stacked' : ''}`}><legend>{legend}</legend>
        <div>{options.map(([choice, label]) => <button key={label} type="button" aria-pressed={value === choice}
            onClick={() => onChange(choice)}>{label}</button>)}</div>
    </fieldset>;
}

function AreaFields({ area, index, canRemove, onChange, onRemove }) {
    const nameId = useId();
    const stepsId = useId();
    return <fieldset className="ss-partner-area-fields">
        <legend>Area {index + 1}</legend>
        <label htmlFor={nameId}>Area name</label>
        <input id={nameId} type="text" required maxLength={AREA_NAME_MAX} autoComplete="off" value={area.name}
            placeholder={index === 0 ? 'e.g. Main room' : 'e.g. Covered terrace'} onChange={event => onChange({ name: event.target.value })} />
        <Choice legend="What kind of area" options={Object.entries(AREA_KINDS).map(([kind, { label }]) => [kind, label])}
            value={area.kind} onChange={kind => onChange({ kind })} />
        <Choice legend="Way in to the seating, from the street" options={WAY_IN} value={area.stepFree}
            onChange={stepFree => onChange({ stepFree, steps: stepFree === false ? area.steps : null })} />
        {area.stepFree === false ? <>
            <label htmlFor={stepsId}>How many steps</label>
            <input id={stepsId} type="number" min={1} max={50} step={1} value={area.steps ?? ''}
                onChange={event => onChange({ steps: event.target.value === '' ? null : Number(event.target.value) })} />
        </> : null}
        <Choice legend="Dogs" options={entries(DOG_RULES)} value={area.dogs} onChange={dogs => onChange({ dogs })} />
        <Choice legend="Prams" options={entries(PRAM_RULES)} value={area.prams} onChange={prams => onChange({ prams })} />
        <Choice legend="Kids" options={entries(KID_RULES)} value={area.kids} onChange={kids => onChange({ kids })} />
        {canRemove ? <button type="button" className="ss-partner-button ss-partner-button--soft ss-partner-area-remove" onClick={onRemove}>
            <X size={18} aria-hidden="true" />Remove {area.name.trim() || `area ${index + 1}`}</button> : null}
    </fieldset>;
}

/**
 * The places guests sit, each with the way in to its seating and its own
 * rules. Right-now updates are posted per area. Until the manager saves, the
 * list starts from the listing's main room and outdoor space (`defaults`).
 */
export function PartnerAreasEditor({ venueId, defaults, labelledBy, onSaved }) {
    const { tools, update } = usePartnerTools(venueId);
    const [areas, setAreas] = useState(() => (tools?.areas ?? defaults).map(blankArea));
    const [status, setStatus] = useState({ saved: false, error: null });
    const edit = next => { setAreas(next); setStatus({ saved: false, error: null }); };
    const change = (index, patch) => edit(areas.map((area, at) => (at === index ? { ...area, ...patch } : area)));
    return <section className="ss-partner-card ss-partner-tools-card" aria-labelledby={labelledBy}>
        <p className="ss-partner-help">Name the places guests sit. Right now updates and these rules are per area, so a guest knows the dogs-welcome terrace from the 18+ bar.</p>
        <form onSubmit={event => {
            event.preventDefault();
            if (areas.some(area => !area.name.trim())) { setStatus({ saved: false, error: 'Give every area a name, or remove it.' }); return; }
            update('areas', areas);
            onSaved?.(areas);
            setStatus({ saved: true, error: null });
        }}>
            {areas.map((area, index) => <AreaFields key={area.id} area={area} index={index} canRemove={areas.length > 1}
                onChange={patch => change(index, patch)} onRemove={() => edit(areas.filter((_, at) => at !== index))} />)}
            {areas.length < MAX_AREAS ? <button type="button" className="ss-partner-button ss-partner-button--soft"
                onClick={() => edit([...areas, blankArea({ id: `area-${Date.now().toString(36)}-${areas.length}`, name: '', kind: 'open' })])}>Add an area</button>
                : <p className="ss-partner-help">Up to {MAX_AREAS} areas.</p>}
            {status.error ? <p role="alert" className="ss-partner-form-error">{status.error}</p> : null}
            <div className="ss-partner-form-actions">
                <button type="submit" className="ss-partner-button">Save</button>
                <button type="button" className="ss-partner-button ss-partner-button--soft" onClick={() => {
                    setAreas(defaults.map(blankArea)); update('areas', null); onSaved?.(defaults); setStatus({ saved: false, error: null });
                }}>Start again</button>
            </div>
        </form>
        <p role="status" className="ss-partner-save-status">{status.saved ? 'Saved on this device' : ''}</p>
    </section>;
}

/**
 * What's on the menu, kept apart from what staff can confirm about allergies.
 * A menu label is never an allergy promise, and guests are told so every time.
 */
export function PartnerMenuEditor({ venueId, labelledBy }) {
    const { tools, update } = usePartnerTools(venueId);
    const [menu, setMenu] = useState(() => ({ options: tools?.menu?.options ?? [], allergens: tools?.menu?.allergens ?? null }));
    const [saved, setSaved] = useState(false);
    const edit = patch => { setMenu(previous => ({ ...previous, ...patch })); setSaved(false); };
    const toggle = key => edit({ options: menu.options.includes(key) ? menu.options.filter(option => option !== key) : [...menu.options, key] });
    return <section className="ss-partner-card ss-partner-tools-card" aria-labelledby={labelledBy}>
        <form onSubmit={event => { event.preventDefault(); update('menu', menu); setSaved(true); }}>
            <fieldset className="ss-partner-days ss-partner-menu-options"><legend>On your menu</legend><div>
                {Object.entries(MENU_OPTIONS).map(([key, label]) => <button key={key} type="button" aria-pressed={menu.options.includes(key)}
                    onClick={() => toggle(key)}>{label}</button>)}
            </div></fieldset>
            <Choice legend="What your staff can confirm about allergies" options={[...Object.entries(ALLERGEN_HANDLING), [null, 'Not set']]}
                value={menu.allergens} onChange={allergens => edit({ allergens })} stacked />
            <p className="ss-partner-help">Guests always see: “{ALLERGY_CAVEAT}”</p>
            <div className="ss-partner-form-actions">
                <button type="submit" className="ss-partner-button">Save</button>
                <button type="button" className="ss-partner-button ss-partner-button--soft" onClick={() => {
                    setMenu({ options: [], allergens: null }); update('menu', null); setSaved(false);
                }}>Clear</button>
            </div>
        </form>
        <p role="status" className="ss-partner-save-status">{saved ? 'Saved on this device' : ''}</p>
    </section>;
}
