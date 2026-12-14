export class ProviderError extends Error {
  public code: string;
  public providerId: string;
  public status?: number;

  constructor(message: string, code: string, providerId: string, status?: number) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.providerId = providerId;
    this.status = status;
  }
}

export const ErrorCodes = {
  CONNECTION_REFUSED: 'CONNECTION_REFUSED',
  TIMEOUT: 'TIMEOUT',
  MODEL_NOT_FOUND: 'MODEL_NOT_FOUND',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
  UNKNOWN: 'UNKNOWN'
};
