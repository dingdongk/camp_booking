export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export const httpError = (status: number, code: string, message: string) => new HttpError(status, code, message)
