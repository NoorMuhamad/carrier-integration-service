export class AppError extends Error {
  public readonly details?: unknown;

  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        details: this.details,
      },
    };
  }
}