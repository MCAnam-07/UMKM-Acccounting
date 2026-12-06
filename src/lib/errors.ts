export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DUPLICATE_ENTRY"
  | "INSUFFICIENT_STOCK"
  | "UNBALANCED_JOURNAL"
  | "PERIOD_CLOSED"
  | "IMMUTABLE_RECORD"
  | "OVERPAYMENT"
  | "INVALID_CONVERSION"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(code: ErrorCode, message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return Response.json(
      {
        ok: false,
        code: error.code,
        error: error.message,
        details: error.details ?? null,
      },
      { status: error.statusCode },
    );
  }

  if (error && typeof error === "object" && "issues" in error) {
    const zodErr = error as { issues: Array<{ path: PropertyKey[]; message: string }> };
    const firstIssue = zodErr.issues[0];
    const fieldPath = firstIssue?.path?.length ? `${firstIssue.path.map(String).join(".")}: ` : "";
    return Response.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: firstIssue ? `${fieldPath}${firstIssue.message}` : "Data formulir tidak valid.",
        details: zodErr.issues,
      },
      { status: 400 },
    );
  }

  const msg = error instanceof Error ? error.message : "Terjadi kesalahan internal pada server.";
  if (msg.includes("UNIQUE constraint failed")) {
    return Response.json(
      {
        ok: false,
        code: "DUPLICATE_ENTRY",
        error: "Nomor atau kode data sudah digunakan. Gunakan kode atau nomor transaksi yang unik.",
      },
      { status: 409 },
    );
  }

  console.error("[UMKM-Accounting Error]:", error);
  return Response.json(
    {
      ok: false,
      code: "INTERNAL_ERROR",
      error: msg,
    },
    { status: 500 },
  );
}
