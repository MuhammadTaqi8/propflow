import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** Pulls the org_id resolved by the JwtAuthGuard + OrgMemberGuard pipeline */
export const CurrentOrgId = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest().orgId,
);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest().user,
);
