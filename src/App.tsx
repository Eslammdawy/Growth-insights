import React, { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Dashboard } from './pages/Dashboard';

const MapPage = React.lazy(() =>
  import('./pages/MapPage').then((m) => ({ default: m.MapPage }))
);

function MapLoadingFallback() {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-slate-100 text-slate-700 dark:bg-slate-950 dark:text-slate-200">
      <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
      <p className="text-sm font-semibold">Loading Sales Map…</p>
    </div>
  );
}

export const App: React.FC = () => {
  const isMapView =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('view') === 'map';

  if (isMapView) {
    return (
      <ErrorBoundary title="Sales Map">
        <Suspense fallback={<MapLoadingFallback />}>
          <MapPage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return <Dashboard />;
};

export default App;
