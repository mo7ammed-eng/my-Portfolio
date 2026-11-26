export async function apiClient(path: string, init?: RequestInit): Promise<Response> {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const url = normalized.startsWith("/api") ? normalized : `/api${normalized}`;
  return fetch(url, init);
}