import { Injectable } from '@nestjs/common';
import { DiscountType, PromoCode } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PromoCodesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: {
    code: string;
    discount_type: DiscountType;
    discount_value: number;
    min_order_amount: number;
    max_uses: number;
    valid_from: string;
    valid_until: string;
    active?: boolean;
  }) {
    const promo = await this.prisma.promoCode.create({
      data: {
        code: data.code,
        discountType: data.discount_type,
        discountValue: data.discount_value,
        minOrderAmount: data.min_order_amount,
        maxUses: data.max_uses,
        validFrom: new Date(data.valid_from),
        validUntil: new Date(data.valid_until),
        active: data.active ?? true,
      },
    });
    return this.formatPromoCode(promo);
  }

  private formatPromoCode(promo: PromoCode) {
    return {
      id: promo.id,
      code: promo.code,
      discount_type: promo.discountType,
      discount_value: promo.discountValue.toNumber(),
      min_order_amount: promo.minOrderAmount.toNumber(),
      max_uses: promo.maxUses,
      current_uses: promo.currentUses,
      valid_from: promo.validFrom.toISOString(),
      valid_until: promo.validUntil.toISOString(),
      active: promo.active,
    };
  }
}
