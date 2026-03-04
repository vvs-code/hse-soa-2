import { Controller, Get, Post, Put, Param, Body, ParseIntPipe, HttpCode } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { OrdersService } from './orders.service';
import { CurrentUser, JwtPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @Roles(UserRole.USER, UserRole.ADMIN)
  @HttpCode(201)
  create(
    @Body() body: { items: Array<{ product_id: number; quantity: number }>; promo_code?: string },
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ordersService.create(body.items, body.promo_code, user);
  }

  @Get(':id')
  @Roles(UserRole.USER, UserRole.ADMIN)
  findById(
    @Param('id', ParseIntPipe) orderId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ordersService.findById(orderId, user);
  }

  @Put(':id')
  @Roles(UserRole.USER, UserRole.ADMIN)
  update(
    @Param('id', ParseIntPipe) orderId: number,
    @Body() body: { items: Array<{ product_id: number; quantity: number }> },
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ordersService.update(orderId, body.items, user);
  }

  @Post(':id/cancel')
  @Roles(UserRole.USER, UserRole.ADMIN)
  cancel(
    @Param('id', ParseIntPipe) orderId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.ordersService.cancel(orderId, user);
  }
}
