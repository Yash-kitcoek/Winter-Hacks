import { Component, ErrorInfo, ReactNode } from 'react';

// Last line of defence: a render error shows a recoverable card instead of a blank white page.
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI crashed', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="bg-frost flex min-h-screen items-center justify-center px-4" role="alert">
        <div className="glass max-w-md rounded-3xl p-8 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">Something went wrong</h1>
          <p className="mt-2 text-sm text-slate-500">This page hit an unexpected error. Your data is safe; reload to continue.</p>
          <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">{this.state.error.message}</p>
          <div className="mt-6 flex justify-center gap-3">
            <button onClick={() => window.location.reload()} className="btn-gradient rounded-xl px-4 py-2.5 text-sm font-bold">Reload</button>
            <a href="/dashboard" className="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-700 ring-1 ring-slate-300">Go to dashboard</a>
          </div>
        </div>
      </div>
    );
  }
}
