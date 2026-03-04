import { Controller, Post, Body, HttpCode } from '@nestjs/common';
import { UserRole, DiscountType } from '@prisma/client';
import { PromoCodesService } from './promo-codes.service';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('promo-codes')
export class PromoCodesController {
  constructor(private readonly promoCodesService: PromoCodesService) {}

  @Post()
  @Roles(UserRole.SELLER, UserRole.ADMIN)
  @HttpCode(201)
  create(
    @Body() body: {
      code: string;
      discount_type: DiscountType;
      discount_value: number;
      min_order_amount: number;
      max_uses: number;
      valid_from: string;
      valid_until: string;
      active?: boolean;
    },
  ) {
    return this.promoCodesService.create(body);
  }
}
