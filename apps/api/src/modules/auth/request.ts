import type { FastifyReply, FastifyRequest } from "fastify";

const unsafeMethods = new Set(["DELETE", "PATCH", "POST", "PUT"]);
const forwardedHeaders = [
  "forwarded",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-port",
  "x-forwarded-proto",
] as const;

export type RequestPolicy = {
  readonly baseUrl: string;
  readonly trustedOrigins: ReadonlySet<string>;
};

export const requestIsTrusted = (
  request: FastifyRequest,
  policy: RequestPolicy,
): boolean => {
  if (
    forwardedHeaders.some((header) => request.headers[header] !== undefined)
  ) {
    return false;
  }
  if (!unsafeMethods.has(request.method)) return true;
  const origin = request.headers.origin;
  if (origin === undefined || Array.isArray(origin)) return false;
  if (!policy.trustedOrigins.has(origin)) return false;
  const fetchSite = request.headers["sec-fetch-site"];
  return (
    fetchSite === undefined ||
    fetchSite === "same-origin" ||
    fetchSite === "same-site" ||
    fetchSite === "none"
  );
};

export const toAuthRequest = (
  request: FastifyRequest,
  baseUrl: string,
): Request => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) headers.append(name, entry);
    } else {
      headers.set(name, value);
    }
  }
  const body = unsafeMethods.has(request.method)
    ? JSON.stringify(request.body)
    : undefined;
  return new Request(new URL(request.url, baseUrl), {
    method: request.method,
    headers,
    ...(body === undefined ? {} : { body }),
  });
};

export const sendAuthResponse = async (
  response: Response,
  reply: FastifyReply,
): Promise<void> => {
  response.headers.forEach((value, name) => {
    if (name !== "set-cookie") reply.header(name, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) reply.header("set-cookie", cookies);
  reply.code(response.status).send(await response.text());
};
