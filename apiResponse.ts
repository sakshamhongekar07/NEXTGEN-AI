export interface ParsedApiPayload<T extends object> {
  ok: boolean;
  status: number;
  data: Partial<T> & { error?: string };
}

export async function parseJsonApiResponse<T extends object>(
  res: Response,
  actionLabel: string
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    (contentType.includes('text/html') && !contentType.includes('application/json'))
  ) {
    throw new Error(
      `${actionLabel} could not reach the API backend — the server returned an HTML page instead of JSON (HTTP ${res.status}). Ensure the full-stack server is running and reload the app.`
    );
  }

  let data: (Partial<T> & { error?: string }) | null = null;
  if (trimmed.length > 0) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        data = parsed as Partial<T> & { error?: string };
      }
    } catch {
      throw new Error(
        `${actionLabel} received an unexpected non-JSON response (HTTP ${res.status}).`
      );
    }
  }

  if (!res.ok) {
    throw new Error(data?.error || `${actionLabel} failed (${res.status}).`);
  }

  if (!data) {
    throw new Error(`${actionLabel} received an empty response (${res.status}).`);
  }

  return data as T;
}
