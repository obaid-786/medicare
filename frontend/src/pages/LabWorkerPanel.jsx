import { useEffect, useState } from 'react';
import { FileText, FileUp, FlaskConical, Loader2, Upload, X } from 'lucide-react';
import { DEMO, labApi } from '../lib/api';
import { useAsyncData } from '../lib/useAsyncData';
import { cn, formatBytes, formatDateTime } from '../lib/utils';
import { useToast } from '../components/Toast';
import { EmptyState, ErrorState, PageHeader, Spinner, StatusBadge } from '../components/ui';

const MAX_BYTES = 5 * 1024 * 1024;

/** Client-side PDF check: extension/type, size and the %PDF- magic bytes. Returns an error or ''. */
async function validatePdf(file) {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return 'Only PDF files are accepted.';
  if (file.size === 0) return 'The selected file is empty.';
  if (file.size > MAX_BYTES) return `File is too large (${formatBytes(file.size)}). The limit is 5 MB.`;
  const head = await file.slice(0, 5).text();
  if (head !== '%PDF-') return 'This file does not look like a valid PDF.';
  return '';
}

export default function LabWorkerPanel() {
  const toast = useToast();
  const patients = useAsyncData((signal) => labApi.listPatients({ signal }), []);
  const [patientId, setPatientId] = useState('');
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [inputKey, setInputKey] = useState(0);

  const reports = useAsyncData(
    (signal) => (patientId ? labApi.listLabReports(patientId, { signal }) : Promise.resolve([])),
    [patientId],
  );

  useEffect(() => {
    const list = patients.data;
    if (list && list.length > 0 && !patientId) {
      setPatientId(list.some((p) => p.id === DEMO.patientId) ? DEMO.patientId : list[0].id);
    }
  }, [patients.data, patientId]);

  const chooseFile = async (candidate) => {
    setFileError('');
    if (!candidate) {
      setFile(null);
      return;
    }
    const problem = await validatePdf(candidate);
    if (problem) {
      setFile(null);
      setFileError(problem);
      setInputKey((k) => k + 1);
      return;
    }
    setFile(candidate);
  };

  const clearFile = () => {
    setFile(null);
    setFileError('');
    setInputKey((k) => k + 1);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!patientId) {
      toast.error('Please select a patient.');
      return;
    }
    if (!file) {
      setFileError('Choose a PDF file to upload.');
      return;
    }
    const form = new FormData();
    form.append('patient_id', patientId);
    form.append('lab_worker_id', DEMO.labWorkerId);
    form.append('file', file);
    setUploading(true);
    setProgress(0);
    try {
      const report = await labApi.uploadLabReport(form, setProgress);
      toast.success(`Report ${report.id.slice(0, 8)} uploaded and linked to the patient.`);
      clearFile();
      reports.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader icon={FlaskConical} title="Lab worker panel" subtitle="Upload a PDF lab report and link it to a patient." />

      {patients.error && <ErrorState message={patients.error} onRetry={patients.reload} />}

      <form onSubmit={submit} noValidate className="card space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lab-patient" className="label">
              Patient
            </label>
            <select id="lab-patient" className="input" value={patientId} onChange={(e) => setPatientId(e.target.value)} disabled={patients.loading}>
              {patients.loading && <option>Loading…</option>}
              {(patients.data || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id.slice(0, 8)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lab-worker" className="label">
              Lab worker ID
            </label>
            <input id="lab-worker" className="input" value={DEMO.labWorkerId} readOnly />
          </div>
        </div>

        <div>
          <span className="label">PDF report (max 5 MB)</span>
          <label
            htmlFor="lab-file"
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              chooseFile(e.dataTransfer.files[0]);
            }}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors',
              dragging ? 'border-teal-500 bg-teal-50' : 'border-slate-300 hover:border-teal-400 hover:bg-slate-50',
            )}
          >
            <FileUp className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <span className="text-sm text-slate-600">
              <strong className="text-teal-700">Click to choose</strong> or drag a PDF here
            </span>
            <input
              key={inputKey}
              id="lab-file"
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => chooseFile(e.target.files[0])}
              aria-describedby={fileError ? 'lab-file-error' : undefined}
            />
          </label>
          {fileError && (
            <p id="lab-file-error" role="alert" className="field-error">
              {fileError}
            </p>
          )}
          {file && (
            <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{formatBytes(file.size)}</span>
              </span>
              <button type="button" onClick={clearFile} aria-label="Remove selected file" className="rounded p-1 text-slate-500 hover:bg-slate-200" disabled={uploading}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {uploading && (
          <div>
            <div className="mb-1 flex justify-between text-xs text-slate-600">
              <span>Uploading…</span>
              <span>{progress}%</span>
            </div>
            <div
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="h-2 overflow-hidden rounded-full bg-slate-200"
            >
              <div className="h-full bg-teal-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        <button type="submit" className="btn-primary" disabled={uploading || !patientId}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
          Upload report
        </button>
      </form>

      <section aria-labelledby="recent-heading" className="card">
        <h2 id="recent-heading" className="mb-4 text-lg font-semibold">
          Reports for the selected patient
        </h2>
        {reports.loading && <Spinner label="Loading reports…" />}
        {reports.error && <ErrorState message={reports.error} onRetry={reports.reload} />}
        {!reports.loading && !reports.error && reports.data && reports.data.length === 0 && (
          <EmptyState icon={FileText} title="No reports yet">
            Uploaded reports will be listed here.
          </EmptyState>
        )}
        {!reports.loading && !reports.error && reports.data && reports.data.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {reports.data.map((report) => (
              <li key={report.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="font-medium text-slate-900">Report {report.id.slice(0, 8)}</span>
                  <span className="ml-2 text-xs text-slate-500">{formatDateTime(report.created_at)}</span>
                </span>
                <StatusBadge status={report.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}