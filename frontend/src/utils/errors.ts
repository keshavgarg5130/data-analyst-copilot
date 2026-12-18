import { ApiClientError } from '../api/client';
import type { ApiClientErrorShape } from '../api/types';

export function toErrorShape(error: unknown, fallbackMessage: string): ApiClientErrorShape {
  if (error instanceof ApiClientError) {
    return {
      code: error.code,
      message: error.message,
      statusCode: error.statusCode,
      requestId: error.requestId,
    };
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: fallbackMessage,
    statusCode: 0,
  };
}
