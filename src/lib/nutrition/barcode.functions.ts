import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { lookupBarcodeCached } from "./barcode.server";

export const lookupBarcode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({
    code: typeof (input as { code?: unknown } | null)?.code === "string"
      ? (input as { code: string }).code.slice(0, 65)
      : "",
  }))
  .handler(({ data }) => lookupBarcodeCached(data.code));
