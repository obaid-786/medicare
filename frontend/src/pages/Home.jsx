import { Link } from 'react-router-dom';
import { ChevronRight, FlaskConical, Headset, HeartPulse, RefreshCw, ShieldCheck, Stethoscope, User } from 'lucide-react';
import { DEMO, patientApi } from '../lib/api';
import { useAsyncData } from '../lib/useAsyncData';
import { cn } from '../lib/utils';
import { Spinner } from '../components/ui';

const CARDS = [
  { to: '/patient', title: 'Patient Panel', icon: User, tone: 'bg-teal-600', text: 'Register, view vitals, lab reports, prescriptions and chat with the AI assistant.' },
  { to: '/doctor', title: 'Doctor Panel', icon: Stethoscope, tone: 'bg-sky-600', text: 'Work through the patient queue, review lab PDFs, get AI summaries and start video calls.' },
  { to: '/lab', title: 'Lab Worker Panel', icon: FlaskConical, tone: 'bg-indigo-600', text: 'Upload a PDF lab report and link it to a patient.' },
  { to: '/employee', title: 'Employee Panel', icon: Headset, tone: 'bg-amber-600', text: 'Receive live chatbot handoff requests with the full chat transcript.' },
  { to: '/admin', title: 'Admin Panel', icon: ShieldCheck, tone: 'bg-rose-600', text: 'Search, sort and export the doctor access audit log.' },
];

function ServerStatus() {
  const health = useAsyncData((signal) => patientApi.health({ signal }), []);
  if (health.loading) return <Spinner label="Checking server…" className="!justify-start !py-0" />;
  if (health.error) {
    return (
      <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-amber-800">
        <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
        Server not reachable yet. On free hosting it can take about a minute to wake up.
        <button type="button" onClick={health.reload} className="btn-secondary !py-1">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  }
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-emerald-800">
      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
      Server online
    </p>
  );
}

export default function Home() {
  return (
    <div className="space-y-8">
      <section className="rounded-3xl bg-gradient-to-br from-teal-600 to-teal-800 px-6 py-10 text-white sm:px-10">
        <HeartPulse className="h-10 w-10" aria-hidden="true" />
        <h1 className="mt-4 text-3xl font-bold sm:text-4xl">MediCare AI v3</h1>
        <p className="mt-2 max-w-2xl text-teal-50">
          A demo-grade, multi-panel medical platform with a LangGraph multi-agent chatbot and WebRTC video calls. Pick a panel
          to explore.
        </p>
      </section>

      <div className="card flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <ServerStatus />
        <p className="text-xs text-slate-500">
          Demo IDs: patient <code>{DEMO.patientId}</code>, doctor <code>{DEMO.doctorId}</code>, lab worker{' '}
          <code>{DEMO.labWorkerId}</code>
        </p>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map(({ to, title, icon: Icon, tone, text }) => (
          <li key={to}>
            <Link
              to={to}
              className="card group flex h-full flex-col gap-3 transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md"
            >
              <span className={cn('flex h-11 w-11 items-center justify-center rounded-xl text-white', tone)}>
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
              <p className="flex-1 text-sm text-slate-600">{text}</p>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-teal-700">
                Open panel
                <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}