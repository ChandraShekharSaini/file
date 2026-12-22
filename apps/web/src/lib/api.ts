import axios, { AxiosError } from "axios";

let csrfToken = "";
export const setCsrfToken = (t: string) => { csrfToken = t; };

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") || "";
/** For links the browser follows itself (downloads). */
export const apiUrl = (path: string) => `${apiBase}/api/v1${path}`;
export const api = axios.create({ baseURL: `${apiBase}/api/v1`, withCredentials: true });

api.interceptors.request.use((config) => {
  if (csrfToken && config.method && config.method.toLowerCase() !== "get") {
    config.headers["X-CSRF-Token"] = csrfToken;
  }
  return config;
});

/** Sent when the API refuses something because the brand's plan is full (see PlanLimitDialog). */
export const PLAN_LIMIT_EVENT = "plan-limit";
export type PlanLimit = { message: string; salesEmail: string | null };
export const showPlanLimit = (detail: PlanLimit) => { window.dispatchEvent(new CustomEvent<PlanLimit>(PLAN_LIMIT_EVENT, { detail })); };

export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;
  details: unknown;
  constructor(message: string, status: number, fields: Record<string, string> = {}, details?: unknown) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.details = details;
  }
}

api.interceptors.response.use(
  (r) => r,
  (e: AxiosError<{ error?: { code?: string; message: string; details?: unknown } }>) => {
    const err = e.response?.data?.error;
    if (err?.code === "plan_limit") {
      const salesEmail = (err.details as { sales_email?: string | null } | undefined)?.sales_email ?? null;
      showPlanLimit({ message: err.message, salesEmail });
    }
    const fields: Record<string, string> = {};
    if (Array.isArray(err?.details)) for (const d of err.details as { field: string; message: string }[]) fields[d.field] = d.message.replace(/^Value error, /, "");
    return Promise.reject(new ApiError(err?.message ?? "Network error. Please try again.", e.response?.status ?? 0, fields, err?.details));
  },
);

export async function get<T>(url: string, params?: object): Promise<T> {
  return (await api.get<{ data: T }>(url, { params })).data.data;
}
