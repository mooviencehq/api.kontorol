import { IsIn } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PLAN_NAMES, PlanName } from '../../../core/plans/plans';

export class ChangePlanDto {
  @ApiProperty({ enum: PLAN_NAMES, example: 'Growth' })
  @IsIn(PLAN_NAMES)
  plan: PlanName;
}
