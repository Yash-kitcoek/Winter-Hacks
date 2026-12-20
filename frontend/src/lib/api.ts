import { fetchAuthSession } from 'aws-amplify/auth';
import { DEMO_MODE, demoToken } from './demo';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export class ApiException extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;

  constructor(status: number, code: string, extra?: Record<string, unknown>) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export async function api<T = unknown>(
  path: string,
  method: string = 'GET',
  body?: unknown
): Promise<T> {
  try {
    const token = DEMO_MODE
      ? demoToken()
      : (await fetchAuthSession()).tokens?.idToken?.toString();

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const options: RequestInit = {
      method,
      headers,
    };

    if (body) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(`${API_BASE_URL}${path}`, options);
    // A proxy or gateway error page may not be JSON; keep the real status instead of reporting a network error.
    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new ApiException(
        response.status,
        data?.code || 'UNKNOWN_ERROR',
        data?.extra
      );
    }
    if (data === null) throw new ApiException(response.status, 'BAD_RESPONSE');

    return data as T;
  } catch (error) {
    if (error instanceof ApiException) {
      throw error;
    }
    throw new ApiException(500, 'NETWORK_ERROR');
  }
}
