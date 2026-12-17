import { getRequest } from "@tanstack/react-start/server";
import { auth } from "./server";

export function assertSameSiteRequest() {
  const request = getRequest();
  const site = request?.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new Error("Cross-origin requests are not allowed");
}

export async function requireDemoUser() {
  const request = getRequest();
  if (!request) throw new Error("Request required");
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user.id) throw new Error("Sign in required");
  return session.user.id;
}
