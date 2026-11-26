export type BackendDriver = "node" | "laravel";

export type BackendConfig = {
  driver: BackendDriver;
  laravelApiUrl?: string;
};

export type BackendRequest = {
  path: string;
  method: string;
  headers?: HeadersInit;
  body?: BodyInit | null;
};

export type BackendResponse<T = unknown> = {
  ok: boolean;
  status: number;
  data: T;
};

export class BackendError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}