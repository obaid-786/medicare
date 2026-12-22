import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import DemoBanner from './components/DemoBanner';
import ErrorBoundary from './components/ErrorBoundary';
import Navbar from './components/Navbar';
import { Spinner } from './components/ui';

// Route-level code splitting keeps the first load small (Recharts only loads with the patient panel).
const Home = lazy(() => import('./pages/Home'));
const PatientPanel = lazy(() => import('./pages/PatientPanel'));
const DoctorPanel = lazy(() => import('./pages/DoctorPanel'));
const LabWorkerPanel = lazy(() => import('./pages/LabWorkerPanel'));
const EmployeePanel = lazy(() => import('./pages/EmployeePanel'));
const AdminPanel = lazy(() => import('./pages/AdminPanel'));

export default function App() {
  const location = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      <DemoBanner />
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <ErrorBoundary key={location.pathname}>
          <Suspense fallback={<Spinner label="Loading…" />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/patient" element={<PatientPanel />} />
              <Route path="/doctor" element={<DoctorPanel />} />
              <Route path="/lab" element={<LabWorkerPanel />} />
              <Route path="/employee" element={<EmployeePanel />} />
              <Route path="/admin" element={<AdminPanel />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        MediCare AI v3 - demo build. Not medical advice. Synthetic data only.
      </footer>
    </div>
  );
}