export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterSeconds: number, message = "Too many requests. Please try again later.") {
    super("RATE_LIMITED", 429, message, retryAfterSeconds);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super("ACCOUNT_CONFLICT", 409, message);
  }
}
