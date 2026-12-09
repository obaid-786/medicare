// Single wrapper for REST, uploads and WebSocket URLs.
// Every call sends the demo context headers X-Clinic-Id / X-Actor-Id / X-Actor-Role.
// When real auth is added, replace contextHeaders() with a token-based header.

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
export const WS_URL = (import.meta.env.VITE_WS_URL || API_URL.replace(/^http/, 'ws')).replace(/\/+$/, '');

export const DEMO = Object.freeze({
  clinicId: 'demo-clinic',
  patientId: 'p-demo-1',
  doctorId: 'd-demo-1',
  labWorkerId: 'lw-demo-1',
  employeeId: 'e-demo-1',
  adminId: 'a-demo-1',
});

const ACTORS = {
  patient: DEMO.patientId,
  doctor: DEMO.doctorId,
  lab: DEMO.labWorkerId,
  employee: DEMO.employeeId,
  admin: DEMO.adminId,
};

const OFFLINE_MESSAGE =
  'Cannot reach the server. On free hosting it may be waking up, so please retry in about a minute.';

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function contextHeaders(role) {
  return {
    'X-Clinic-Id': DEMO.clinicId,
    'X-Actor-Id': ACTORS[role] || 'anonymous',
    'X-Actor-Role': role,
  };
}

/** Browsers cannot set headers on WebSockets, so the context travels as query params. */
export function wsUrl(path, role) {
  const params = new URLSearchParams({
    clinic_id: DEMO.clinicId,
    actor_id: ACTORS[role] || 'anonymous',
    actor_role: role,
  });
  return `${WS_URL}${path}?${params.toString()}`;
}

/** Patient chat and doctor drawer both derive the same room id, so they meet in one call. */
export const callRoomId = (patientId) => `${DEMO.clinicId}-call-${patientId}`;

function detailMessage(body) {
  const detail = body && body.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => `${(d.loc || []).slice(1).join('.') || 'field'}: ${d.msg}`).join('; ');
  }
  return null;
}

async function readError(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return detailMessage(body) || `Request failed (${res.status})`;
}

async function request(role, path, { method = 'GET', body, signal, responseType = 'json' } = {}) {
  const headers = { ...contextHeaders(role) };
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new ApiError(OFFLINE_MESSAGE, 0);
  }
  if (!res.ok) throw new ApiError(await readError(res), res.status);
  return responseType === 'blob' ? res.blob() : res.json();
}

/** fetch() has no upload progress events, so multipart uploads use XMLHttpRequest. */
function uploadWithProgress(role, path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    Object.entries(contextHeaders(role)).forEach(([key, value]) => xhr.setRequestHeader(key, value));
    xhr.responseType = 'json';
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response);
        return;
      }
      reject(new ApiError(detailMessage(xhr.response) || `Upload failed (${xhr.status})`, xhr.status));
    };
    xhr.onerror = () => reject(new ApiError(OFFLINE_MESSAGE, 0));
    xhr.send(formData);
  });
}

const seg = encodeURIComponent;

/** Returns an API client bound to a role. GET methods accept an optional { signal }. */
export function createApi(role) {
  const call = (path, options) => request(role, path, options);
  return {
    health: (o) => call('/api/health', o),
    registerPatient: (body) => call('/api/register-patient', { method: 'POST', body }),
    listPatients: (o) => call('/api/patients', o),
    listDoctors: (o) => call('/api/doctors', o),
    getVitals: (patientId, o) => call(`/api/patients/${seg(patientId)}/vitals`, o),
    listLabReports: (patientId, o) =>
      call(`/api/lab-reports${patientId ? `?patient_id=${seg(patientId)}` : ''}`, o),
    fetchLabReportPdf: (reportId, o) =>
      call(`/api/lab-reports/${seg(reportId)}/pdf`, { ...o, responseType: 'blob' }),
    uploadLabReport: (formData, onProgress) =>
      uploadWithProgress(role, '/api/upload-lab-report', formData, onProgress),
    sendToDoctor: (labReportId, doctorId) =>
      call('/api/send-to-doctor', {
        method: 'POST',
        body: { lab_report_id: labReportId, doctor_id: doctorId },
      }),
    getQueue: (doctorId, o) => call(`/api/doctor/${seg(doctorId)}/queue`, o),
    openPatient: (doctorId, patientId) =>
      call(`/api/doctor/${seg(doctorId)}/open-patient/${seg(patientId)}`, { method: 'POST' }),
    closeQueue: (doctorId) => call(`/api/doctor/close-queue/${seg(doctorId)}`, { method: 'POST' }),
    askAssistant: ({ doctorId, patientId, question }) =>
      call('/api/doctor-assistant', {
        method: 'POST',
        body: { doctor_id: doctorId, patient_id: patientId, question },
      }),
    downloadPrescription: (patientId, o) =>
      call(`/api/generate-prescription/${seg(patientId)}`, { ...o, responseType: 'blob' }),
    listAuditLogs: (doctorId, o) =>
      call(doctorId ? `/api/audit-logs/${seg(doctorId)}` : '/api/audit-logs', o),
  };
}

export const patientApi = createApi('patient');
export const doctorApi = createApi('doctor');
export const labApi = createApi('lab');
export const adminApi = createApi('admin');