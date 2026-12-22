import { useEffect, useState } from 'react';
import { ChevronRight, Loader2, RefreshCw, Sparkles, Stethoscope, Users, Video, XCircle } from 'lucide-react';
import { DEMO, callRoomId, doctorApi } from '../lib/api';
import { useAsyncData } from '../lib/useAsyncData';
import { formatDateTime, initials } from '../lib/utils';
import Modal from '../components/Modal';
import PdfViewer from '../components/PdfViewer';
import { useToast } from '../components/Toast';
import { EmptyState, ErrorState, PageHeader, Spinner, StatusBadge } from '../components/ui';
import VideoCall from '../components/VideoCall';

const POLL_MS = 10000;
const DEFAULT_QUESTION = "Summarize this patient's history and highlight any abnormal results.";

function PatientDrawer({ item, doctorId, onCall }) {
  const { patient, lab_report: report } = item;
  const [question, setQuestion] = useState(DEFAULT_QUESTION);
  const [summary, setSummary] = useState({ loading: false, text: '', error: '' });

  const generate = async () => {
    if (!question.trim()) return;
    setSummary({ loading: true, text: '', error: '' });
    try {
      const result = await doctorApi.askAssistant({ doctorId, patientId: patient.id, question: question.trim() });
      setSummary({ loading: false, text: result.answer, error: '' });
    } catch (err) {
      setSummary({ loading: false, text: '', error: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">
            {patient.age} years - {patient.gender}
          </p>
          <p className="text-xs text-slate-400">Patient ID {patient.id}</p>
          <div className="mt-2 flex items-center gap-2">
            <StatusBadge status={report.status} />
            <span className="text-xs text-slate-500">Uploaded {formatDateTime(report.created_at)}</span>
          </div>
        </div>
        <button type="button" className="btn-primary" onClick={onCall}>
          <Video className="h-4 w-4" aria-hidden="true" />
          Start Video Call
        </button>
      </section>

      {patient.diagnosis_history.length > 0 && (
        <section aria-label="Diagnosis history">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Diagnosis history</h3>
          <ul className="space-y-1 text-sm text-slate-600">
            {patient.diagnosis_history.map((entry) => (
              <li key={entry}>- {entry}</li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="summary-heading" className="rounded-xl border border-teal-200 bg-teal-50/50 p-4">
        <h3 id="summary-heading" className="mb-2 flex items-center gap-2 text-sm font-semibold text-teal-900">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          AI Summary
        </h3>
        <label htmlFor="ai-question" className="sr-only">
          Question for the AI assistant
        </label>
        <textarea id="ai-question" rows={2} className="input" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={1000} />
        <button type="button" className="btn-primary mt-2" onClick={generate} disabled={summary.loading || !question.trim()}>
          {summary.loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
          Generate summary
        </button>
        <div aria-live="polite" className="mt-3">
          {summary.error && <ErrorState message={summary.error} onRetry={generate} />}
          {summary.text && <p className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800">{summary.text}</p>}
        </div>
      </section>

      <section aria-labelledby="pdf-heading">
        <h3 id="pdf-heading" className="mb-2 text-sm font-semibold text-slate-800">
          Lab report
        </h3>
        <PdfViewer
          key={report.id}
          loadBlob={(signal) => doctorApi.fetchLabReportPdf(report.id, { signal })}
          fileName={`lab-report-${report.id}.pdf`}
          height={420}
        />
      </section>
    </div>
  );
}

export default function DoctorPanel() {
  const toast = useToast();
  const [doctorId, setDoctorId] = useState(DEMO.doctorId);
  const [selected, setSelected] = useState(null);
  const [openingId, setOpeningId] = useState(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [calling, setCalling] = useState(false);

  const doctors = useAsyncData((signal) => doctorApi.listDoctors({ signal }), []);
  const queue = useAsyncData((signal) => doctorApi.getQueue(doctorId, { signal }), [doctorId], { pollMs: POLL_MS });

  const doctor = doctors.data ? doctors.data.find((d) => d.id === doctorId) : null;
  const items = queue.data || [];

  // Fall back to the first doctor if the demo doctor id does not exist in this database.
  useEffect(() => {
    const list = doctors.data;
    if (list && list.length > 0 && !list.some((d) => d.id === doctorId)) setDoctorId(list[0].id);
  }, [doctors.data, doctorId]);

  const openItem = async (item) => {
    setOpeningId(item.patient.id);
    try {
      await doctorApi.openPatient(doctorId, item.patient.id); // writes the AuditLog entry
      setSelected(item);
    } catch (err) {
      toast.error(`Could not log access, so the record was not opened: ${err.message}`);
    } finally {
      setOpeningId(null);
    }
  };

  const closeQueue = async () => {
    setClosing(true);
    try {
      const result = await doctorApi.closeQueue(doctorId);
      toast.success(`Queue closed. ${result.cleared} report${result.cleared === 1 ? '' : 's'} marked as reviewed.`);
      setConfirmClose(false);
      setSelected(null);
      queue.reload();
      doctors.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setClosing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Stethoscope}
        title={doctor ? doctor.name : 'Doctor panel'}
        subtitle={doctor ? `${doctor.specialty} - ${doctor.current_queue_count} waiting` : 'Loading doctor…'}
        actions={
          <>
            <label htmlFor="doctor-select" className="sr-only">
              Doctor
            </label>
            <select
              id="doctor-select"
              className="input !w-auto"
              value={doctorId}
              onChange={(e) => {
                setDoctorId(e.target.value);
                setSelected(null);
              }}
            >
              {(doctors.data || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              {!doctor && <option value={doctorId}>{doctorId}</option>}
            </select>
            <button type="button" className="btn-secondary" onClick={queue.reload}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </button>
            <button type="button" className="btn-danger" onClick={() => setConfirmClose(true)} disabled={items.length === 0}>
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Close Queue
            </button>
          </>
        }
      />

      {doctors.error && <ErrorState message={doctors.error} onRetry={doctors.reload} />}

      <section aria-labelledby="queue-heading" className="card">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="queue-heading" className="flex items-center gap-2 text-lg font-semibold">
            <Users className="h-5 w-5 text-teal-600" aria-hidden="true" />
            Patient queue <span className="text-sm font-normal text-slate-500">({items.length})</span>
          </h2>
          <p className="text-xs text-slate-400">Updates every {POLL_MS / 1000}s</p>
        </div>

        {queue.loading && <Spinner label="Loading queue…" />}
        {queue.error && <ErrorState message={queue.error} onRetry={queue.reload} />}
        {!queue.loading && !queue.error && items.length === 0 && (
          <EmptyState icon={Users} title="The queue is empty">
            When a patient clicks "Send to Doctor" on a lab report, they will show up here.
          </EmptyState>
        )}
        {!queue.loading && items.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li key={item.lab_report.id}>
                <button
                  type="button"
                  onClick={() => openItem(item)}
                  disabled={openingId !== null}
                  className="flex w-full items-center gap-4 rounded-lg px-2 py-3 text-left hover:bg-slate-50 disabled:opacity-60"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-100 text-sm font-semibold text-teal-800">
                    {initials(item.patient.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{item.patient.name}</span>
                    <span className="block text-xs text-slate-500">
                      {item.patient.age} y - {item.patient.gender} - sent {formatDateTime(item.lab_report.created_at)}
                    </span>
                  </span>
                  <StatusBadge status={item.lab_report.status} />
                  {openingId === item.patient.id ? (
                    <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? selected.patient.name : ''}
        side="right"
        size="lg"
        suspended={calling}
      >
        {selected && <PatientDrawer key={selected.lab_report.id} item={selected} doctorId={doctorId} onCall={() => setCalling(true)} />}
      </Modal>

      <Modal open={confirmClose} onClose={() => !closing && setConfirmClose(false)} title="Close the queue?">
        <p className="text-sm text-slate-600">
          This marks {items.length} waiting report{items.length === 1 ? '' : 's'} as <strong>Reviewed</strong> and clears the queue for{' '}
          {doctor ? doctor.name : 'this doctor'}. This cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => setConfirmClose(false)} disabled={closing}>
            Cancel
          </button>
          <button type="button" className="btn-danger" onClick={closeQueue} disabled={closing}>
            {closing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Close queue
          </button>
        </div>
      </Modal>

      {calling && selected && (
        <VideoCall roomId={callRoomId(selected.patient.id)} role="doctor" peerLabel={selected.patient.name} onClose={() => setCalling(false)} />
      )}
    </div>
  );
}