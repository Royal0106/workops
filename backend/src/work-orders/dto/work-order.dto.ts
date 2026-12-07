import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { IsDateOnly } from '../../common/dto/date-only';
import { emptyToNull, PaginationQueryDto } from '../../common/dto/pagination.dto';
import { WorkOrderPriority, WorkOrderStatus } from '../../generated/prisma/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const notNullish = (_: unknown, v: unknown) => v !== null && v !== undefined;

export class CreateWorkOrderDto {
  @ApiPropertyOptional({ description: "Optional; corporate admins default to the property's company" })
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @ApiProperty()
  @IsUUID()
  propertyId: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  description: string;

  @ApiPropertyOptional({ enum: WorkOrderPriority })
  @IsOptional()
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  @ApiPropertyOptional({ example: '2026-12-31', nullable: true })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsDateOnly()
  scheduledDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsUUID()
  assignedTechnicianId?: string | null;
}

/** Admin edit. companyId and createdById are intentionally absent and therefore rejected. */
export class UpdateWorkOrderDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() propertyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ enum: WorkOrderPriority }) @IsOptional() @IsEnum(WorkOrderPriority) priority?: WorkOrderPriority;

  @ApiPropertyOptional({ enum: WorkOrderStatus }) @IsOptional() @IsEnum(WorkOrderStatus) status?: WorkOrderStatus;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsDateOnly()
  scheduledDate?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'null = unassign' })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsUUID()
  assignedTechnicianId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsString()
  @MaxLength(5000)
  technicianNotes?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsString()
  @MaxLength(5000)
  completionNotes?: string | null;
}

/** Field-work update usable by the assigned technician (and admins). No scheduling/assignment fields. */
export class WorkOrderProgressDto {
  @ApiPropertyOptional({ enum: [WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.COMPLETED] })
  @IsOptional()
  @IsEnum(WorkOrderStatus)
  status?: WorkOrderStatus;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsString()
  @MaxLength(5000)
  technicianNotes?: string | null;

  @ApiPropertyOptional({ description: 'Required when status = COMPLETED' })
  @Transform(emptyToNull)
  @ValidateIf(notNullish)
  @IsString()
  @MaxLength(5000)
  completionNotes?: string | null;
}

export class WorkOrderQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: WorkOrderStatus }) @IsOptional() @IsEnum(WorkOrderStatus) status?: WorkOrderStatus;
  @ApiPropertyOptional({ enum: WorkOrderPriority }) @IsOptional() @IsEnum(WorkOrderPriority) priority?: WorkOrderPriority;
  @ApiPropertyOptional() @IsOptional() @IsUUID() assignedTechnicianId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() propertyId?: string;

  @ApiPropertyOptional({ description: 'true = only unassigned work orders' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unassigned?: boolean;
}

