import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * Extracts tenant context from request.
 * Used for multi-tenant data isolation in queries.
 */
export const Tenant = createParamDecorator(
  (data: keyof any | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const tenant = request.tenant;

    if (data) {
      return tenant?.[data];
    }

    return tenant;
  },
);
