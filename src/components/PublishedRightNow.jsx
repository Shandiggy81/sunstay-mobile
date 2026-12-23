import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { managedAreas, publishReport } from '../utils/venueReports.js';
import PartnerRightNow from './PartnerRightNow.jsx';

// Opt-in pilot only. The preview area editor has no authority over this list.
export default function PublishedRightNow({ venueId, updates, timeZone, refresh }) {
    const [areas, setAreas] = useState([]);
    const [user, setUser] = useState(null);
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');

    useEffect(() => {
        if (!supabase) return;
        const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user?.id ?? null));
        return () => data.subscription.unsubscribe();
    }, []);
    useEffect(() => {
        let active = true;
        setAreas([]);
        if (user) managedAreas(supabase, venueId).then(rows => {
            if (active) setAreas(rows);
        }).catch(() => { if (active) setMessage('Could not verify venue access.'); });
        return () => { active = false; };
    }, [venueId, user]);

    if (!supabase) return <p>Venue reporting is unavailable.</p>;
    const run = async (action) => {
        setBusy(true);
        setMessage('');
        try { await action(); }
        catch { setMessage('Could not confirm the change. Check your connection and venue access.'); }
        finally { setBusy(false); }
    };
    const authenticate = event => {
        event.preventDefault();
        run(async () => {
            const { error } = sent
                ? await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' })
                : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
            if (error) throw error;
            setSent(!sent);
            setCode('');
        });
    };
    const publish = (area, kind, minutes) => run(async () => {
        await publishReport(supabase, venueId, area, kind, minutes);
        if (!await refresh()) setMessage('Update sent. Current status unavailable; check again before posting.');
    });
    return <section className="ss-partner-card" aria-label="Venue reporting">
        {!user ? <form onSubmit={authenticate}>
            <label>Manager email<input type="email" autoComplete="email" value={email} required disabled={sent || busy}
                onChange={event => setEmail(event.target.value)} /></label>
            {sent && <label>Email code<input autoComplete="one-time-code" inputMode="numeric" required value={code}
                onChange={event => setCode(event.target.value)} /></label>}
            <button disabled={busy}>{sent ? 'Verify code' : 'Send sign-in code'}</button>
            {sent && <button type="button" disabled={busy} onClick={() => { setSent(false); setCode(''); }}>Start over</button>}
        </form> : <>
            <button type="button" disabled={busy} onClick={() => run(async () => {
                const { error } = await supabase.auth.signOut({ scope: 'local' });
                if (error) throw error;
            })}>Sign out</button>
            {areas.length ? <PartnerRightNow published areas={areas} updates={updates} timeZone={timeZone}
                kindsFor={area => area.kinds} busy={busy} onStart={publish} onStop={(area, kind) => publish(area, kind, 0)} />
                : <p>No verified reporting areas available for this account.</p>}
        </>}
        {message && <p role="status">{message}</p>}
    </section>;
}
