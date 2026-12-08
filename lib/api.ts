/**
 * Typed API client for calling Moody Therapist Portal backend
 * Automatically includes Firebase ID tokens in all requests
 */

import { auth } from "./firebase";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/**
 * Get Firebase ID token for authenticated requests
 */
async function getAuthToken(): Promise<string> {
  if (!auth.currentUser) {
    throw new Error("User not authenticated");
  }
  return await auth.currentUser.getIdToken();
}

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const UPLOAD_REQUEST_TIMEOUT_MS = 90_000;

/**
 * fetch() with a deadline and readable network errors. The free Render API
 * can take ~a minute to wake, so a hung request must not spin forever.
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(
        "The server took too long to respond. It may be waking up; please try again in a minute."
      );
    }
    throw new Error(
      "Could not reach the server. Check your connection and try again."
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Make an API request with automatic token handling
 */
async function apiCall(
  endpoint: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET",
  body?: any,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS
): Promise<any> {
  const token = await getAuthToken();

  const options: RequestInit = {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetchWithTimeout(
    `${API_BASE_URL}${endpoint}`,
    options,
    timeoutMs
  );

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const detail = errorBody.detail;
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join(", ")
          : `API error: ${response.status}`;
    throw new Error(message || `API error: ${response.status}`);
  }

  return await response.json();
}

/**
 * Make a file upload request with automatic token handling
 */
async function uploadFile(
  endpoint: string,
  file: File,
  additionalData?: Record<string, string>
): Promise<any> {
  const token = await getAuthToken();

  const formData = new FormData();
  formData.append("file", file);

  if (additionalData) {
    Object.entries(additionalData).forEach(([key, value]) => {
      formData.append(key, value);
    });
  }

  const options: RequestInit = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  };

  const response = await fetchWithTimeout(
    `${API_BASE_URL}${endpoint}`,
    options,
    UPLOAD_REQUEST_TIMEOUT_MS
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const detail = error.detail;
    throw new Error(
      typeof detail === "string" && detail
        ? detail
        : response.status === 413
          ? "File too large (max 5 MB)"
          : `Upload failed: ${response.status}`
    );
  }

  return await response.json();
}

/**
 * Patients API
 */
export const patientAPI = {
  async list() {
    return apiCall("/api/patients/");
  },

  async get(patientId: string) {
    return apiCall(`/api/patients/${patientId}`);
  },

  async create(data: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    dateOfBirth?: string;
    address?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    emergencyContact?: string;
    insurance?: string;
  }) {
    return apiCall("/api/patients/", "POST", data);
  },

  async update(
    patientId: string,
    data: Record<string, any>
  ) {
    return apiCall(`/api/patients/${patientId}`, "PATCH", data);
  },

  async delete(patientId: string) {
    return apiCall(`/api/patients/${patientId}`, "DELETE");
  },

  /** Link using the patient's saved mobile-login email; UID resolution stays server-side. */
  async linkMobileAccount(patientId: string) {
    return apiCall(`/api/patients/${patientId}/link`, "PATCH");
  },

  /** Remove the mobile-account link from both patient records. */
  async unlinkMobileAccount(patientId: string) {
    return apiCall(`/api/patients/${patientId}/link`, "DELETE");
  },

  /** Fetch mood check-ins and journal entries from the mobile app for a patient. */
  async getMobileActivity(patientId: string, limit = 30) {
    return apiCall(
      `/api/patients/${patientId}/mobile-activity?limit=${limit}`
    );
  },
};

/**
 * Appointments API
 */
export const appointmentAPI = {
  async list(filters?: {
    patientId?: string;
    startDate?: string;
    endDate?: string;
  }) {
    let url = "/api/appointments/";
    if (filters) {
      const params = new URLSearchParams();
      if (filters.patientId) params.append("patient_id", filters.patientId);
      if (filters.startDate) params.append("start_date", filters.startDate);
      if (filters.endDate) params.append("end_date", filters.endDate);
      if (params.toString()) url += "?" + params.toString();
    }
    return apiCall(url);
  },

  async get(appointmentId: string) {
    return apiCall(`/api/appointments/${appointmentId}`);
  },

  async create(data: {
    patientId: string;
    scheduledAt: string;
    duration: number;
    type: string;
    notes?: string;
  }) {
    return apiCall("/api/appointments/", "POST", data);
  },

  async update(
    appointmentId: string,
    data: Record<string, any>
  ) {
    return apiCall(`/api/appointments/${appointmentId}`, "PATCH", data);
  },

  async confirm(appointmentId: string) {
    return apiCall(`/api/appointments/${appointmentId}/confirm`, "POST");
  },

  async cancel(appointmentId: string) {
    return apiCall(`/api/appointments/${appointmentId}/cancel`, "POST");
  },
};

/**
 * Services API
 */
export const serviceAPI = {
  async list() {
    return apiCall("/api/services/");
  },

  async create(data: {
    name: string;
    description: string;
    duration: number;
    price: number;
    specialization?: string;
    deliveryMode?: string;
  }) {
    return apiCall("/api/services/", "POST", data);
  },

  async update(serviceId: string, data: Record<string, any>) {
    return apiCall(`/api/services/${serviceId}`, "PATCH", data);
  },

  async delete(serviceId: string) {
    return apiCall(`/api/services/${serviceId}`, "DELETE");
  },
};

/**
 * Mood Entries API
 */
export const moodAPI = {
  async list(patientId: string, limit = 30) {
    return apiCall(`/api/mood/entries/${patientId}?limit=${limit}`);
  },

  async create(data: {
    patientId: string;
    moodScore: number;
    emotionalState: string;
    triggers?: string[];
    symptoms?: string[];
    notes?: string;
  }) {
    return apiCall("/api/mood/entries", "POST", data);
  },
};

/**
 * Clinical Notes API
 */
export const notesAPI = {
  async list(patientId: string) {
    return apiCall(`/api/notes/${patientId}`);
  },

  async create(data: {
    patientId: string;
    appointmentId?: string;
    content: string;
    confidential?: boolean;
    tags?: string[];
  }) {
    return apiCall("/api/notes/", "POST", data);
  },
};

/**
 * Risk Alerts API
 */
export const alertsAPI = {
  async list() {
    return apiCall("/api/alerts/");
  },

  async create(data: {
    patientId: string;
    title: string;
    description: string;
    riskLevel: "low" | "medium" | "high" | "critical";
  }) {
    return apiCall("/api/alerts/", "POST", data);
  },

  async acknowledge(alertId: string) {
    return apiCall(`/api/alerts/${alertId}/acknowledge`, "POST");
  },
};

/**
 * Notifications API
 */
export const notificationsAPI = {
  async list() {
    return apiCall("/api/notifications/");
  },

  async markAllRead() {
    return apiCall("/api/notifications/read-all", "PATCH");
  },
};

/**
 * File Uploads API
 */
export const uploadsAPI = {
  async uploadProfilePhoto(file: File) {
    return uploadFile("/api/uploads/profile-photo", file);
  },

  async uploadDocument(file: File, documentType: string) {
    return uploadFile("/api/uploads/document", file, { documentType });
  },

  async uploadAudioRecording(
    file: File,
    patientId: string,
    sessionDate: string
  ) {
    return uploadFile("/api/uploads/audio-recording", file, {
      patientId,
      sessionDate,
    });
  },

  async uploadSessionExport(file: File, appointmentId: string) {
    return uploadFile("/api/uploads/session-export", file, {
      appointmentId,
    });
  },

  async deleteFile(filePath: string) {
    return apiCall(`/api/uploads/${encodeURIComponent(filePath)}`, "DELETE");
  },
};

/**
 * AI Operations API
 */
export type NotesPurpose = "summarize" | "actions";
export type AITaskKind = "summarize" | "action_items" | "progress_report";

export const aiAPI = {
  async extractNotesFile(
    file: File,
    target?: { appointmentId: string; purpose: NotesPurpose }
  ) {
    return uploadFile(
      "/api/ai/extract-document",
      file,
      target ? { appointmentId: target.appointmentId, purpose: target.purpose } : undefined
    );
  },

  async getNotesDocument(appointmentId: string, purpose: NotesPurpose) {
    return apiCall(
      `/api/ai/notes-document/${encodeURIComponent(appointmentId)}?purpose=${purpose}`
    );
  },

  async saveNotesDocument(data: {
    appointmentId: string;
    purpose: NotesPurpose;
    content: string;
    filename?: string | null;
  }) {
    return apiCall("/api/ai/notes-document", "PUT", data);
  },

  async submitSummarizeTask(
    appointmentId: string,
    content: string,
    filename?: string | null
  ) {
    return apiCall("/api/ai/summarize", "POST", {
      appointmentId,
      content,
      filename: filename || null,
    });
  },

  async submitExtractItems(
    appointmentId: string,
    content: string,
    filename?: string | null
  ) {
    return apiCall("/api/ai/extract-items", "POST", {
      appointmentId,
      content,
      filename: filename || null,
    });
  },

  async submitProgressReport(patientId: string) {
    return apiCall("/api/ai/progress-report", "POST", {
      patientId,
    });
  },

  async getLatestTask(kind: AITaskKind, targetId: string) {
    return apiCall(
      `/api/ai/tasks/latest?kind=${kind}&targetId=${encodeURIComponent(targetId)}`
    );
  },

  async getTaskStatus(taskId: string) {
    return apiCall(`/api/ai/task-status/${encodeURIComponent(taskId)}`);
  },
};
