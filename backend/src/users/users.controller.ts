import { Controller, Get, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ADMIN_ROLES, Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/security/auth-user';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiCookieAuth()
@Roles(...ADMIN_ROLES)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('technicians')
  @ApiQuery({ name: 'companyId', required: false })
  technicians(
    @CurrentUser() user: AuthUser,
    @Query('companyId', new ParseUUIDPipe({ optional: true })) companyId?: string,
  ) {
    return this.users.technicians(user, companyId);
  }
}
