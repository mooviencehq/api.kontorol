import { IsString, IsOptional, IsUUID, IsNumber, IsInt, IsBoolean, IsDateString } from 'class-validator';

export class CreateTeamDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
  @IsOptional()
  @IsString()
  userName?: string;
  @IsOptional()
  @IsString()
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
}


export class UpdateTeamDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
  @IsOptional()
  @IsString()
  userName?: string;
  @IsOptional()
  @IsString()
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
}