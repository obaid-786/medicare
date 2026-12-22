import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error('UI crashed:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="card mx-auto max-w-lg text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-semibold">Something went wrong</h2>
        <p className="mt-1 text-sm text-slate-500">{error.message || 'An unexpected error occurred.'}</p>
        <button type="button" className="btn-primary mt-4" onClick={() => window.location.reload()}>
          Reload page
        </button>
      </div>
    );
  }
}