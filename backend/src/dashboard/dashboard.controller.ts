import { Controller, Get, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/security/auth-user';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@ApiCookieAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @ApiQuery({ name: 'companyId', required: false })
  summary(@CurrentUser() user: AuthUser, @Query('companyId', new ParseUUIDPipe({ optional: true })) companyId?: string) {
    return this.dashboard.summary(user, companyId);
  }
}
