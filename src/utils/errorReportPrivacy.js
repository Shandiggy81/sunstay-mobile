/** What an error report may hold. The privacy page (privacy.html, "Sentry") describes it: change them together. */
export const ERROR_REPORT_DATA = {
    userInfo: false, // Tells Sentry not to work out or keep the IP address.
    httpHeaders: { request: { allow: ['user-agent'] } }, // The browser and device type, not the site someone came from.
};

/** A report lists the requests made just before it. Their queries go, as they can hold a typed place search and our map key. */
export function trimBreadcrumb(breadcrumb) {
    const url = breadcrumb?.data?.url;
    if (typeof url !== 'string') return breadcrumb;
    return { ...breadcrumb, data: { ...breadcrumb.data, url: url.replace(/[?#][\s\S]*$/, '') } };
}
