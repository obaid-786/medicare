import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { adminApi } from '../lib/api';
import { useAsyncData } from '../lib/useAsyncData';
import { downloadBlob, formatDateTime, parseTs, toCsv } from '../lib/utils';
import { useToast } from '../components/Toast';
import { EmptyState, ErrorState, PageHeader, Spinner } from '../components/ui';

const COLUMNS = [
  { key: 'timestamp', label: 'Timestamp' },
  { key: 'doctorId', label: 'Doctor ID' },
  { key: 'doctorName', label: 'Doctor' },
  { key: 'patientId', label: 'Patient ID' },
  { key: 'patientName', label: 'Patient' },
  { key: 'action', label: 'Action' },
  { key: 'ip', label: 'IP address' },
];

export default function AdminPanel() {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [sortDir, setSortDir] = useState('desc');

  const logs = useAsyncData((signal) => adminApi.listAuditLogs(undefined, { signal }), []);
  const doctors = useAsyncData((signal) => adminApi.listDoctors({ signal }), []);
  const patients = useAsyncData((signal) => adminApi.listPatients({ signal }), []);

  const doctorNames = useMemo(() => new Map((doctors.data || []).map((d) => [d.id, d.name])), [doctors.data]);
  const patientNames = useMemo(() => new Map((patients.data || []).map((p) => [p.id, p.name])), [patients.data]);

  const rows = useMemo(
    () =>
      (logs.data || []).map((log) => ({
        id: log.id,
        time: parseTs(log.timestamp),
        timestamp: log.timestamp,
        doctorId: log.doctor_id,
        doctorName: doctorNames.get(log.doctor_id) || '',
        patientId: log.patient_id || '',
        patientName: log.patient_id ? patientNames.get(log.patient_id) || '' : '',
        action: log.action,
        ip: log.ip_address,
      })),
    [logs.data, doctorNames, patientNames],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (doctorFilter !== 'all' && row.doctorId !== doctorFilter) return false;
      if (!needle) return true;
      const haystack = [formatDateTime(row.timestamp), row.doctorName, row.doctorId, row.patientName, row.patientId, row.action, row.ip]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
    const direction = sortDir === 'asc' ? 1 : -1;
    return filtered.sort((a, b) => ((a.time ? a.time.getTime() : 0) - (b.time ? b.time.getTime() : 0)) * direction);
  }, [rows, query, doctorFilter, sortDir]);

  const exportCsv = () => {
    const csv = toCsv(visible, COLUMNS);
    downloadBlob(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }), `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`);
    toast.success(`Exported ${visible.length} row${visible.length === 1 ? '' : 's'}.`);
  };

  const SortIcon = sortDir === 'asc' ? ArrowUp : ArrowDown;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ShieldCheck}
        title="Admin panel"
        subtitle="Doctor access audit log"
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={logs.reload}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </button>
            <button type="button" className="btn-primary" onClick={exportCsv} disabled={visible.length === 0}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Export CSV
            </button>
          </>
        }
      />

      <div className="card space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_16rem]">
          <div>
            <label htmlFor="audit-search" className="label">
              Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="audit-search"
                type="search"
                className="input !pl-9"
                placeholder="Doctor, patient, action, IP…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label htmlFor="audit-doctor" className="label">
              Doctor
            </label>
            <select id="audit-doctor" className="input" value={doctorFilter} onChange={(e) => setDoctorFilter(e.target.value)}>
              <option value="all">All doctors</option>
              {(doctors.data || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {logs.loading && <Spinner label="Loading audit logs…" />}
        {logs.error && <ErrorState message={logs.error} onRetry={logs.reload} />}
        {!logs.loading && !logs.error && (
          <>
            <p className="text-sm text-slate-500" aria-live="polite">
              Showing {visible.length} of {rows.length} entries
            </p>
            {visible.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No audit entries">
                Entries are created when a doctor opens a patient from the queue. Try that in the Doctor panel.
              </EmptyState>
            ) : (
              <div className="max-h-[32rem] overflow-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3" aria-sort={sortDir === 'asc' ? 'ascending' : 'descending'}>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 font-semibold uppercase"
                          onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                        >
                          Timestamp
                          <SortIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="sr-only">, click to reverse sort order</span>
                        </button>
                      </th>
                      <th scope="col" className="px-4 py-3">Doctor</th>
                      <th scope="col" className="px-4 py-3">Patient</th>
                      <th scope="col" className="px-4 py-3">Action</th>
                      <th scope="col" className="px-4 py-3">IP address</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {visible.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-4 py-2.5">{formatDateTime(row.timestamp)}</td>
                        <td className="px-4 py-2.5">
                          <span className="block font-medium text-slate-900">{row.doctorName || row.doctorId}</span>
                          {row.doctorName && <span className="block text-xs text-slate-400">{row.doctorId}</span>}
                        </td>
                        <td className="px-4 py-2.5">
                          {row.patientId ? (
                            <>
                              <span className="block text-slate-900">{row.patientName || row.patientId}</span>
                              {row.patientName && <span className="block text-xs text-slate-400">{row.patientId}</span>}
                            </>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{row.action}</code>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs">{row.ip}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}