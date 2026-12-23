import React from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import './ConditionCards.css';

/**
 * One reading as a card: clay icon, the number and its word, and where it sits
 * on a labelled scale. `steps` are equal widths; `tone` picks their colours in
 * ConditionCards.css. The marker and the bold step say the same as the words.
 */
export default function ScaleCard({ icon, label, value = null, unit = null, word, tone, steps, index, position, note = null, source = null, spoken }) {
    return (
        <div className="ss-condition" data-condition-card={tone}>
            <div className="ss-condition__head">
                <ClayIcon name={icon} size={52} />
                <div>
                    <p className="ss-condition__label">{label}</p>
                    <p className="ss-condition__value">
                        {value != null ? <><strong>{value}</strong>{unit ? <>{' '}<small>{unit}</small></> : null}{' '}</> : null}<span>{word}</span>
                    </p>
                </div>
            </div>
            <div className="ss-condition__scale" role="img" aria-label={spoken}>
                {position != null ? <b style={{ left: `${position * 100}%` }} /> : null}
                {steps.map((step, i) => <span key={step.label} data-step={i} className={i === index ? 'is-now' : undefined}><i />{step.label}</span>)}
            </div>
            {note ? <p className="ss-condition__note">{note}</p> : null}
            {source ? <p className="ss-condition__source">{source}</p> : null}
        </div>
    );
}
