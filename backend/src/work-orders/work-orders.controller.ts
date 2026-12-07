import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ADMIN_ROLES, Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/security/auth-user';
import { CreateWorkOrderDto, UpdateWorkOrderDto, WorkOrderProgressDto, WorkOrderQueryDto } from './dto/work-order.dto';
import { WorkOrdersService } from './work-orders.service';

@ApiTags('work-orders')
@ApiCookieAuth()
@Controller('work-orders')
export class WorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersService) {}

  /** All roles; technicians automatically only see their own assignments. */
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: WorkOrderQueryDto) {
    return this.workOrders.list(user, q);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.findOne(user, id);
  }

  @Roles(...ADMIN_ROLES)
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateWorkOrderDto) {
    return this.workOrders.create(user, dto);
  }

  /** Scheduling, assignment and detail edits: admins only. */
  @Roles(...ADMIN_ROLES)
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWorkOrderDto) {
    return this.workOrders.update(user, id, dto);
  }

  /** Status + notes: assigned technician or admins. */
  @Patch(':id/progress')
  progress(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: WorkOrderProgressDto) {
    return this.workOrders.progress(user, id, dto);
  }
}
