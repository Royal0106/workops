import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { emptyToNull } from '../../common/dto/pagination.dto';

export class CreateCustomerDto {
  @ApiPropertyOptional({ description: 'Required for corporate admins; ignored/validated for company admins' })
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fullName: string;

  @ApiPropertyOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(300)
  address?: string | null;
}

/** companyId is deliberately NOT updatable (whitelist + forbidNonWhitelisted rejects it). */
export class UpdateCustomerDto extends PartialType(OmitType(CreateCustomerDto, ['companyId'] as const)) {}
