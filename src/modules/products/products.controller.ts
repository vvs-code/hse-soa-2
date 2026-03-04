import { Controller, Get, Post, Put, Delete, Param, Query, Body, ParseIntPipe, HttpCode } from '@nestjs/common';
import { ProductStatus, UserRole } from '@prisma/client';
import { ProductsService } from './products.service';
import { CurrentUser, JwtPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(
    @Query('page') page?: string,
    @Query('size') size?: string,
    @Query('status') status?: ProductStatus,
    @Query('category') category?: string,
  ) {
    return this.productsService.findAll({
      page: page ? parseInt(page, 10) : 0,
      size: size ? parseInt(size, 10) : 20,
      status,
      category,
    });
  }

  @Get(':id')
  findById(@Param('id', ParseIntPipe) productId: number) {
    return this.productsService.findById(productId);
  }

  @Post()
  @Roles(UserRole.SELLER, UserRole.ADMIN)
  @HttpCode(201)
  create(
    @Body() body: { name: string; description?: string; price: number; stock: number; category: string; status?: ProductStatus },
    @CurrentUser() user: JwtPayload,
  ) {
    return this.productsService.create(body, user);
  }

  @Put(':id')
  @Roles(UserRole.SELLER, UserRole.ADMIN)
  update(
    @Param('id', ParseIntPipe) productId: number,
    @Body() body: { name?: string; description?: string; price?: number; stock?: number; category?: string; status?: ProductStatus },
    @CurrentUser() user: JwtPayload,
  ) {
    return this.productsService.update(productId, body, user);
  }

  @Delete(':id')
  @Roles(UserRole.SELLER, UserRole.ADMIN)
  softDelete(
    @Param('id', ParseIntPipe) productId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.productsService.softDelete(productId, user);
  }
}
