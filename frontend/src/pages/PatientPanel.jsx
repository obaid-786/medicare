import { useEffect, useState } from 'react';
import { CalendarCheck, Download, Eye, FileText, FlaskConical, Loader2, Pill, RefreshCw, Send, User, UserPlus } from 'lucide-react';
import { DEMO, patientApi } from '../lib/api';
import { useAsyncData } from '../lib/useAsyncData';
import { cn, downloadBlob, formatDateTime, formatTime, todayISO } from '../lib/utils';
import ChatWidget from '../components/ChatWidget';
import Modal from '../components/Modal';
import PdfViewer from '../components/PdfViewer';
import { useToast } from '../components/Toast';
import { EmptyState, ErrorState, PageHeader, Spinner, StatusBadge } from '../components/ui';
import VitalsChart from '../components/VitalsChart';

const STORAGE_KEY = 'medicare.activePatientId';
const GENDERS = ['Female', 'Male', 'Other'];
const TIME_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30', '16:00'];
const LAB_TESTS = ['Complete Blood Count (CBC)', 'Lipid Panel', 'HbA1c', 'Thyroid (TSH)', 'Kidney Function', 'Liver Function'];
const MEDICINES = ['Sample vitamin D3 tablets', 'Oral rehydration salts', 'Saline nasal spray', 'Sample antacid tablets', 'Digital thermometer'];
const ACTIONS = [
  { id: 'appointment', title: 'Book Appointment', text: 'Pick a doctor, date and time slot.', icon: CalendarCheck, tone: 'bg-teal-50 text-teal-700' },
  { id: 'lab', title: 'Book Lab Test', text: 'Choose tests and a collection date.', icon: FlaskConical, tone: 'bg-indigo-50 text-indigo-700' },
  { id: 'medicine', title: 'Buy Medicine', text: 'Order sample items for delivery.', icon: Pill, tone: 'bg-rose-50 text-rose-700' },
];

function loadStoredPatientId() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || DEMO.patientId;
  } catch {
    return DEMO.patientId;
  }
}

function validateRegistration({ name, age, gender }) {
  const errors = {};
  const trimmed = name.trim();
  if (!trimmed) errors.name = 'Name is required.';
  else if (trimmed.length > 120) errors.name = 'Name must be 120 characters or fewer.';
  if (age === '') errors.age = 'Age is required.';
  else if (!/^\d{1,3}$/.test(age) || Number(age) > 120) errors.age = 'Enter a whole number between 0 and 120.';
  if (!GENDERS.includes(gender)) errors.gender = 'Please select a gender.';
  return errors;
}

function RegisterForm({ onRegistered }) {
  const toast = useToast();
  const [values, setValues] = useState({ name: '', age: '', gender: '' });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const update = (field) => (event) => setValues((v) => ({ ...v, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const found = validateRegistration(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    try {
      const patient = await patientApi.registerPatient({
        name: values.name.trim(),
        age: Number(values.age),
        gender: values.gender,
      });
      toast.success(`${patient.name} registered. You are now viewing this patient.`);
      setValues({ name: '', age: '', gender: '' });
      onRegistered(patient);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-4">
      <div className="sm:col-span-2">
        <label htmlFor="reg-name" className="label">
          Full name
        </label>
        <input
          id="reg-name"
          className="input"
          value={values.name}
          onChange={update('name')}
          maxLength={120}
          autoComplete="off"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? 'reg-name-error' : undefined}
        />
        {errors.name && (
          <p id="reg-name-error" className="field-error">
            {errors.name}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="reg-age" className="label">
          Age
        </label>
        <input
          id="reg-age"
          className="input"
          inputMode="numeric"
          value={values.age}
          onChange={update('age')}
          maxLength={3}
          aria-invalid={Boolean(errors.age)}
          aria-describedby={errors.age ? 'reg-age-error' : undefined}
        />
        {errors.age && (
          <p id="reg-age-error" className="field-error">
            {errors.age}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="reg-gender" className="label">
          Gender
        </label>
        <select
          id="reg-gender"
          className="input"
          value={values.gender}
          onChange={update('gender')}
          aria-invalid={Boolean(errors.gender)}
          aria-describedby={errors.gender ? 'reg-gender-error' : undefined}
        >
          <option value="">Select…</option>
          {GENDERS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        {errors.gender && (
          <p id="reg-gender-error" className="field-error">
            {errors.gender}
          </p>
        )}
      </div>
      <div className="sm:col-span-4">
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}
          Register patient
        </button>
      </div>
    </form>
  );
}

function FormActions({ onCancel, confirmLabel }) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <button type="button" className="btn-secondary" onClick={onCancel}>
        Cancel
      </button>
      <button type="submit" className="btn-primary">
        {confirmLabel}
      </button>
    </div>
  );
}

function AppointmentForm({ doctors, onConfirm, onCancel }) {
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState(TIME_SLOTS[0]);
  const [error, setError] = useState('');
  const list = doctors || [];
  const chosen = list.find((d) => d.id === (doctorId || (list[0] && list[0].id)));

  const submit = (event) => {
    event.preventDefault();
    if (!chosen) {
      setError('No doctors are available yet.');
      return;
    }
    if (!date) {
      setError('Please choose a date.');
      return;
    }
    onConfirm(`Appointment with ${chosen.name} on ${date} at ${slot}`);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <label htmlFor="appt-doctor" className="label">
          Doctor
        </label>
        <select id="appt-doctor" className="input" value={chosen ? chosen.id : ''} onChange={(e) => setDoctorId(e.target.value)}>
          {list.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} - {d.specialty}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="appt-date" className="label">
            Date
          </label>
          <input id="appt-date" type="date" className="input" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="appt-slot" className="label">
            Time slot
          </label>
          <select id="appt-slot" className="input" value={slot} onChange={(e) => setSlot(e.target.value)}>
            {TIME_SLOTS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <FormActions onCancel={onCancel} confirmLabel="Confirm booking" />
    </form>
  );
}

function LabTestForm({ onConfirm, onCancel }) {
  const [tests, setTests] = useState([]);
  const [date, setDate] = useState('');
  const [mode, setMode] = useState('Lab visit');
  const [error, setError] = useState('');
  const toggle = (test) => setTests((c) => (c.includes(test) ? c.filter((t) => t !== test) : [...c, test]));

  const submit = (event) => {
    event.preventDefault();
    if (tests.length === 0) {
      setError('Select at least one test.');
      return;
    }
    if (!date) {
      setError('Please choose a date.');
      return;
    }
    onConfirm(`Lab test booking (${tests.length} test${tests.length > 1 ? 's' : ''}, ${mode.toLowerCase()}) on ${date}`);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <fieldset>
        <legend className="label">Tests</legend>
        <div className="space-y-2">
          {LAB_TESTS.map((test) => (
            <label key={test} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={tests.includes(test)} onChange={() => toggle(test)} className="h-4 w-4 rounded border-slate-300 text-teal-600" />
              {test}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="lab-date" className="label">
            Date
          </label>
          <input id="lab-date" type="date" className="input" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="lab-mode" className="label">
            Collection
          </label>
          <select id="lab-mode" className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option>Lab visit</option>
            <option>Home collection</option>
          </select>
        </div>
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <FormActions onCancel={onCancel} confirmLabel="Book tests" />
    </form>
  );
}

function MedicineForm({ onConfirm, onCancel }) {
  const [quantities, setQuantities] = useState({});
  const [delivery, setDelivery] = useState('Home delivery');
  const [error, setError] = useState('');
  const setQty = (name, value) => setQuantities((q) => ({ ...q, [name]: Math.max(0, Math.min(5, Number(value) || 0)) }));

  const submit = (event) => {
    event.preventDefault();
    const total = Object.values(quantities).reduce((sum, n) => sum + n, 0);
    if (total === 0) {
      setError('Add at least one item.');
      return;
    }
    onConfirm(`Medicine order (${total} item${total > 1 ? 's' : ''}, ${delivery.toLowerCase()})`);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ul className="space-y-2">
        {MEDICINES.map((name, index) => (
          <li key={name} className="flex items-center justify-between gap-3">
            <label htmlFor={`med-${index}`} className="text-sm">
              {name}
            </label>
            <input
              id={`med-${index}`}
              type="number"
              min="0"
              max="5"
              className="input !w-20"
              value={quantities[name] || 0}
              onChange={(e) => setQty(name, e.target.value)}
            />
          </li>
        ))}
      </ul>
      <div>
        <label htmlFor="med-delivery" className="label">
          Delivery
        </label>
        <select id="med-delivery" className="input" value={delivery} onChange={(e) => setDelivery(e.target.value)}>
          <option>Home delivery</option>
          <option>Store pickup</option>
        </select>
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <FormActions onCancel={onCancel} confirmLabel="Place order" />
    </form>
  );
}

function LabReportRow({ report, doctors, onView, onSent }) {
  const toast = useToast();
  const [doctorId, setDoctorId] = useState('');
  const [sending, setSending] = useState(false);
  const list = doctors || [];
  const selected = doctorId || (list[0] ? list[0].id : '');
  const canSend = report.status === 'Pending';

  const sendToDoctor = async () => {
    setSending(true);
    try {
      const result = await patientApi.sendToDoctor(report.id, selected);
      toast.success(`Report sent to the doctor. Their queue now has ${result.queue_count} waiting.`);
      onSent();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          <FileText className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-medium text-slate-900">Lab report {report.id.slice(0, 8)}</p>
          <p className="text-xs text-slate-500">Uploaded {formatDateTime(report.created_at)}</p>
        </div>
        <StatusBadge status={report.status} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary" onClick={() => onView(report)}>
          <Eye className="h-4 w-4" aria-hidden="true" />
          View PDF
        </button>
        {canSend ? (
          <>
            <label htmlFor={`doc-${report.id}`} className="sr-only">
              Choose a doctor
            </label>
            <select id={`doc-${report.id}`} className="input !w-auto" value={selected} onChange={(e) => setDoctorId(e.target.value)}>
              {list.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.current_queue_count} waiting)
                </option>
              ))}
            </select>
            <button type="button" className="btn-primary" onClick={sendToDoctor} disabled={sending || !selected}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
              Send to Doctor
            </button>
          </>
        ) : (
          <span className="text-xs text-slate-500">{report.status === 'Reviewed' ? 'Reviewed by doctor' : 'Waiting in doctor queue'}</span>
        )}
      </div>
    </li>
  );
}

export default function PatientPanel() {
  const toast = useToast();
  const [patientId, setPatientId] = useState(loadStoredPatientId);
  const [modal, setModal] = useState(null); // 'appointment' | 'lab' | 'medicine' | null
  const [pdfReport, setPdfReport] = useState(null);
  const [activity, setActivity] = useState([]);
  const [downloading, setDownloading] = useState(false);

  const patients = useAsyncData((signal) => patientApi.listPatients({ signal }), []);
  const doctors = useAsyncData((signal) => patientApi.listDoctors({ signal }), []);
  const vitals = useAsyncData((signal) => patientApi.getVitals(patientId, { signal }), [patientId]);
  const reports = useAsyncData((signal) => patientApi.listLabReports(patientId, { signal }), [patientId]);

  const patient = patients.data ? patients.data.find((p) => p.id === patientId) : null;

  const selectPatient = (id) => {
    setPatientId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* storage unavailable: selection just won't persist */
    }
  };

  // If the stored patient no longer exists (fresh database), fall back to the first one.
  useEffect(() => {
    const list = patients.data;
    if (list && list.length > 0 && !list.some((p) => p.id === patientId)) selectPatient(list[0].id);
  }, [patients.data, patientId]);

  const confirmAction = (text) => {
    setActivity((current) => [{ id: Date.now(), text, at: new Date().toISOString() }, ...current].slice(0, 5));
    toast.success(`${text}. Demo only, nothing was actually booked.`);
    setModal(null);
  };

  const downloadPrescription = async () => {
    setDownloading(true);
    try {
      const blob = await patientApi.downloadPrescription(patientId);
      downloadBlob(blob, `prescription-${patientId}.pdf`);
      toast.success('Prescription downloaded.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDownloading(false);
    }
  };

  const reloadReportsAndDoctors = () => {
    reports.reload();
    doctors.reload();
  };

  return (
    <div className="space-y-8">
      <PageHeader
        icon={User}
        title={patient ? `Welcome, ${patient.name}` : 'Patient panel'}
        subtitle={patient ? `${patient.age} years - ${patient.gender} - ID ${patient.id}` : 'Loading patient…'}
        actions={
          <div>
            <label htmlFor="active-patient" className="sr-only">
              Active patient
            </label>
            <select id="active-patient" className="input !w-auto" value={patientId} onChange={(e) => selectPatient(e.target.value)}>
              {(patients.data || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id.slice(0, 8)})
                </option>
              ))}
              {!patient && <option value={patientId}>{patientId}</option>}
            </select>
          </div>
        }
      />

      {patients.error && <ErrorState message={patients.error} onRetry={patients.reload} />}

      {patient && patient.diagnosis_history.length > 0 && (
        <section aria-label="Diagnosis history" className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-600">History:</span>
          {patient.diagnosis_history.slice(0, 4).map((item) => (
            <span key={item} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">
              {item}
            </span>
          ))}
        </section>
      )}

      <section aria-labelledby="register-heading" className="card">
        <h2 id="register-heading" className="mb-4 text-lg font-semibold">
          Register a new patient
        </h2>
        <RegisterForm onRegistered={(created) => { selectPatient(created.id); patients.reload(); }} />
      </section>

      <section aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="mb-3 text-lg font-semibold">
          Quick actions
        </h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {ACTIONS.map(({ id, title, text, icon: Icon, tone }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => setModal(id)}
                className="card flex w-full flex-col items-start gap-3 text-left transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md"
              >
                <span className={cn('flex h-11 w-11 items-center justify-center rounded-xl', tone)}>
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="font-semibold text-slate-900">{title}</span>
                <span className="text-sm text-slate-500">{text}</span>
              </button>
            </li>
          ))}
        </ul>
        {activity.length > 0 && (
          <ul aria-label="Recent activity" className="mt-4 space-y-1 text-sm text-slate-600">
            {activity.map((item) => (
              <li key={item.id}>
                <span className="text-slate-400">{formatTime(item.at)}</span> - {item.text}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="vitals-heading" className="card">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="vitals-heading" className="text-lg font-semibold">
            Vitals dashboard
          </h2>
          <button type="button" className="btn-secondary" onClick={vitals.reload}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
        </div>
        {vitals.loading && <Spinner label="Loading vitals…" />}
        {vitals.error && <ErrorState message={vitals.error} onRetry={vitals.reload} />}
        {!vitals.loading && !vitals.error && vitals.data && <VitalsChart vitals={vitals.data} />}
      </section>

      <section aria-labelledby="reports-heading" className="card">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="reports-heading" className="text-lg font-semibold">
            Lab reports
          </h2>
          <button type="button" className="btn-secondary" onClick={reloadReportsAndDoctors}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
        </div>
        {reports.loading && <Spinner label="Loading lab reports…" />}
        {reports.error && <ErrorState message={reports.error} onRetry={reports.reload} />}
        {!reports.loading && !reports.error && reports.data && reports.data.length === 0 && (
          <EmptyState icon={FileText} title="No lab reports yet">
            Reports uploaded by the lab worker will appear here.
          </EmptyState>
        )}
        {!reports.loading && !reports.error && reports.data && reports.data.length > 0 && (
          <ul className="space-y-3">
            {reports.data.map((report) => (
              <LabReportRow key={report.id} report={report} doctors={doctors.data} onView={setPdfReport} onSent={reloadReportsAndDoctors} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="rx-heading" className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="rx-heading" className="text-lg font-semibold">
            Prescription
          </h2>
          <p className="text-sm text-slate-500">Download a sample prescription PDF with your latest vitals.</p>
        </div>
        <button type="button" className="btn-primary" onClick={downloadPrescription} disabled={downloading || !patientId}>
          {downloading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
          Download Prescription
        </button>
      </section>

      <Modal open={modal === 'appointment'} onClose={() => setModal(null)} title="Book appointment">
        <AppointmentForm doctors={doctors.data} onConfirm={confirmAction} onCancel={() => setModal(null)} />
      </Modal>
      <Modal open={modal === 'lab'} onClose={() => setModal(null)} title="Book lab test">
        <LabTestForm onConfirm={confirmAction} onCancel={() => setModal(null)} />
      </Modal>
      <Modal open={modal === 'medicine'} onClose={() => setModal(null)} title="Buy medicine">
        <MedicineForm onConfirm={confirmAction} onCancel={() => setModal(null)} />
      </Modal>
      <Modal open={Boolean(pdfReport)} onClose={() => setPdfReport(null)} title="Lab report" size="xl">
        {pdfReport && (
          <PdfViewer
            key={pdfReport.id}
            loadBlob={(signal) => patientApi.fetchLabReportPdf(pdfReport.id, { signal })}
            fileName={`lab-report-${pdfReport.id}.pdf`}
          />
        )}
      </Modal>

      <ChatWidget key={patientId} patientId={patientId} patientName={patient ? patient.name : ''} />
    </div>
  );
}