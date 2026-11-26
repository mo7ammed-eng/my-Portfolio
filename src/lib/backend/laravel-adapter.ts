export async function proxyToLaravel(request: Request, config: { laravelApiUrl: string }): Promise<Response> {
  const url = new URL(request.url);
  const target = `${config.laravelApiUrl.trim().replace(/\/+$/, "")}${url.pathname.replace(/^\/api/, "")}${url.search}`;

  const headers = new Headers();
  const allow = ["accept", "content-type", "authorization", "cookie", "user-agent", "x-forwarded-for", "x-real-ip"];
  for (const key of allow) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }

  const init: RequestInit = {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
  };

  const response = await fetch(target, init);
  const body = await response.arrayBuffer();
  return new Response(body, {
    status: response.status,
    headers: response.headers,
  });
}
