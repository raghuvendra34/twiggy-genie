export type AppErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "ALLERGEN_VIOLATION"
  | "DIET_VIOLATION"
  | "RESTAURANT_CLOSED"
  | "CART_RESTAURANT_CONFLICT"
  | "EMPTY_CART"
  | "CONFIRMATION_REQUIRED"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_ALREADY_USED"
  | "CART_MODIFIED_AFTER_PREVIEW"
  | "HIGH_VALUE_CONFIRMATION_REQUIRED"
  | "ORDER_NOT_CANCELLABLE"
  | "LLM_NOT_CONFIGURED"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: AppErrorCode,
    message: string,
    status = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }

  toJSON() {
    return {
      error: this.message,
      code: this.code,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export function errorToResponseInit(err: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  if (err instanceof AppError) {
    return { status: err.status, body: err.toJSON() };
  }
  const message = err instanceof Error ? err.message : "Unexpected server error";
  return {
    status: 500,
    body: { error: message, code: "INTERNAL_ERROR" },
  };
}
