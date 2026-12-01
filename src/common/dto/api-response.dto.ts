import { ApiProperty } from '@nestjs/swagger';

export class ApiResponseDto<T = any> {
  @ApiProperty({ enum: ['success', 'error'], example: 'success' })
  status: 'success' | 'error';

  @ApiProperty({ example: 'Operation completed successfully' })
  message: string;

  @ApiProperty({ required: false, type: Object })
  data?: T;

  @ApiProperty({ required: false, type: Object })
  errors?: Record<string, string[]>;

  @ApiProperty({ required: false, type: () => ApiMetaDto })
  meta?: ApiMetaDto;
}

export class ApiMetaDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  requestId: string;

  @ApiProperty({ example: '2024-06-24T10:00:00.000Z' })
  timestamp: string;

  @ApiProperty({ required: false, type: () => ApiPaginationDto })
  pagination?: ApiPaginationDto;
}

export class ApiPaginationDto {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 100 })
  totalItems: number;

  @ApiProperty({ example: 5 })
  totalPages: number;
}
