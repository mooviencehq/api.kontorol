import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  IsEmail,
} from 'class-validator';

export class CreateTeamDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
  @IsOptional()
  @IsString()
  userName?: string;
  @IsOptional()
  @IsEmail()
  email?: string;
  @IsOptional()
  @IsString()
  role?: string;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsDateString()
  invitedAt?: Date;
  @IsOptional()
  @IsDateString()
  joinedAt?: Date;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  branchIds?: string[];
}


export class UpdateTeamDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
  @IsOptional()
  @IsString()
  userName?: string;
  @IsOptional()
  @IsEmail()
  email?: string;
  @IsOptional()
  @IsString()
  role?: string;
  @IsOptional()
  @IsString()
  status?: string;
  @IsOptional()
  @IsDateString()
  invitedAt?: Date;
  @IsOptional()
  @IsDateString()
  joinedAt?: Date;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  branchIds?: string[];
}

export class UpdateOutletsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  branchIds: string[];
}

export class UpdatePermissionsDto {
  @IsArray()
  @IsString({ each: true })
  permissions: string[];
}