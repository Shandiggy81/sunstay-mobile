import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import './join.css';
import { joinEndpoint, readSignup, sendSignup, validateSignup } from '../utils/joinSignup.js';

// The sign-up page at /join. Plain JavaScript, so it never loads React or the map.
const form = document.getElementById('join-form');
const venueField = document.getElementById('venue-field');
const button = form.querySelector('.join-submit');
const formError = document.getElementById('form-error');
const endpoint = joinEndpoint(import.meta.env);

const showKind = () => { venueField.hidden = form.elements.kind.value !== 'venue'; };

function showErrors(errors) {
    for (const name of ['venue', 'email', 'consent']) {
        const line = document.getElementById(`${name}-error`);
        line.textContent = errors[name] ?? '';
        line.hidden = !errors[name];
        if (errors[name]) form.elements[name].setAttribute('aria-invalid', 'true');
        else form.elements[name].removeAttribute('aria-invalid');
    }
    const first = ['venue', 'email', 'consent'].find(name => errors[name]);
    if (first) form.elements[first].focus();
    return !first;
}

function showDone(saved) {
    document.getElementById('done-title').textContent = saved ? "You're on the list" : 'Preview only';
    document.getElementById('done-text').textContent = saved
        ? "We'll email you when early access opens."
        : 'The form works, but sign-ups are not switched on yet. Nothing you entered was sent or saved.';
    document.getElementById('join-panel').hidden = true;
    document.getElementById('join-done').hidden = false;
    document.getElementById('done-title').focus();
}

form.addEventListener('change', event => { if (event.target.name === 'kind') showKind(); });
showKind(); // A reload can restore "A venue".

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    formError.textContent = '';
    const signup = readSignup(new FormData(form));
    if (!showErrors(validateSignup(signup))) return;

    button.disabled = true;
    button.textContent = 'Joining…';
    try {
        showDone(await sendSignup(signup, endpoint));
    } catch (error) {
        formError.textContent = error?.status === 429
            ? "We're getting a lot of sign-ups, so you're not on the list yet. Please try again later."
            : "That didn't go through, so you're not on the list yet. Please try again.";
        button.disabled = false;
        button.textContent = 'Join the list';
    }
});
