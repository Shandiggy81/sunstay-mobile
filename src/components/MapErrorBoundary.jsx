import React from 'react';
import * as Sentry from '@sentry/react';
import ClayIcon from './common/ClayIcon';

/**
 * Keeps a map failure to the map: the search, list and venue cards carry on. A crash is
 * tried again once, by itself, after three seconds. After that it's the guest's choice.
 */
class MapErrorBoundary extends React.Component {
  state = { hasError: false, retried: false };
  retryTimer = null;

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Map error:', error, errorInfo);
    Sentry.captureException(error, { tags: { boundary: 'MapErrorBoundary' } });
    if (this.state.retried) return;
    this.retryTimer = setTimeout(() => this.setState({ hasError: false, retried: true }), 3000);
  }

  componentWillUnmount() {
    clearTimeout(this.retryTimer);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    if (!this.state.retried) return <div className="ss-map-loading" role="status">Loading map…</div>;
    return (
      <div role="alert" className="ss-map-loading ss-map-failed">
        <ClayIcon name="sun" size={64} />
        <p className="ss-map-failed__title">The map didn't load</p>
        <p>The venue list still works. Check your connection, then try again.</p>
        <button type="button" className="ss-action ss-action--primary" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }
}

export default MapErrorBoundary;
