/**
 * Unified API Response Pattern
 *
 * Every API endpoint returns a consistent envelope:
 * {
 *   status: 'success' | 'error',
 *   message: string,
 *   data?: T,
 *   errors?: Record<string, string[]>,
 *   meta?: { pagination, timestamps, requestId }
 * }
 */
import { ApiProperty } from '@nestjs/swagger';

export type ApiStatus = 'success' | 'error';

export interface ApiResponse<T = any> {
  status: ApiStatus;
  message: string;
  data?: T;
  errors?: Record<string, string[]>;
  meta?: ApiResponseMeta;
}

export interface ApiResponseMeta {
  requestId: string;
  timestamp: string;
  pagination?: PaginationMeta;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

// Swagger schema classes for OpenAPI generation

export class ApiResponseSuccessSchema<T = any> {
  @ApiProperty({ enum: ['success'], example: 'success' })
  status: 'success';

  @ApiProperty({ example: 'Operation completed successfully' })
  message: string;

  @ApiProperty({ required: false, type: Object })
  data?: T;

  @ApiProperty({ required: false, type: Object })
  errors?: never;

  @ApiProperty({ required: false, type: () => ApiResponseMetaSchema })
  meta?: ApiResponseMetaSchema;
}

export class ApiResponseErrorSchema {
  @ApiProperty({ enum: ['error'], example: 'error' })
  status: 'error';

  @ApiProperty({ example: 'Validation failed' })
  message: string;

  @ApiProperty({ required: false, type: Object })
  data?: never;

  @ApiProperty({ required: false, type: Object, description: 'Field-level errors' })
  errors?: Record<string, string[]>;

  @ApiProperty({ required: false, type: () => ApiResponseMetaSchema })
  meta?: ApiResponseMetaSchema;
}

export class ApiResponseMetaSchema {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  requestId: string;

  @ApiProperty({ example: '2024-06-24T10:00:00.000Z' })
  timestamp: string;

  @ApiProperty({ required: false, type: () => PaginationMetaSchema })
  pagination?: PaginationMetaSchema;
}

export class PaginationMetaSchema {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 100 })
  totalItems: number;

  @ApiProperty({ example: 5 })
  totalPages: number;
}
