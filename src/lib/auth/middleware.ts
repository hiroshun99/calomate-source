import { createMiddleware } from "@tanstack/react-start";

export const authMiddleware = createMiddleware({ type: "function" })
  .server(async ({ next }) => {
    const { assertSameSiteRequest, requireDemoUser } = await import("./isolation.server");
    assertSameSiteRequest();
    return next({ context: { userId: await requireDemoUser() } });
  });
