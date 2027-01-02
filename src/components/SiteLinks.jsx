/** Links to the pages outside the app (privacy.html, terms.html). They open beside it, so the map or a chat stays as it was. */
const PAGES = [['Privacy', '/privacy'], ['Terms', '/terms'], ['Data credits', '/terms#credits']];

export default function SiteLinks({ className = '' }) {
    return <p className={`ss-site-links ${className}`.trim()}>
        {PAGES.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noopener">{label}</a>)}
    </p>;
}
