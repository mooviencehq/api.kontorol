import { ApiPropertyOptional } from '@nestjs/swagger';

export class HttpStatusResponseDto {
  @ApiPropertyOptional({ example: 200 })
  httpStatus?: number;

  @ApiPropertyOptional({ example: 1450 })
  durationMs?: number;
}

/**
 * Map of NestJS HttpStatus codes
 * document for frontend consumption
 */
export const HTTP_STATUS_MESSAGES: Record<number, string> = {
  200: 'OK - Request succeeded',
  201: 'Created - Resource created successfully',
  202: 'Accepted - Request accepted for processing',
  204: 'No Content - Success but no content returned',
  301: 'Moved Permanently',
  302: 'Found - Temporary redirect',
  304: 'Not Modified',
  400: 'Bad Request - Malformed request',
  401: 'Unauthorized - Authentication required',
  403: 'Forbidden - Insufficient permissions',
  404: 'Not Found - Resource does not exist',
  405: 'Method Not Allowed',
  409: 'Conflict - Resource conflict',
  410: 'Gone - Resource no longer available',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity - Validation error',
  429: 'Too Many Requests - Rate limited',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
};
