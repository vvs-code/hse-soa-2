import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatus, OperationType, ProductStatus, UserRole, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../../common/decorators/current-user.decorator';
import {
  OrderNotFoundException,
  OrderLimitExceededException,
  OrderHasActiveException,
  OrderOwnershipViolationException,
  InvalidStateTransitionException,
  ProductNotFoundException,
  ProductInactiveException,
  InsufficientStockException,
  PromoCodeInvalidException,
  PromoCodeMinAmountException,
} from '../../common/exceptions/business.exception';
import { assertTransition } from './order-state-machine';

interface OrderItemInput {
  product_id: number;
  quantity: number;
}

@Injectable()
export class OrdersService {
  private readonly rateLimitMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.rateLimitMinutes = parseInt(this.config.get<string>('ORDER_RATE_LIMIT_MINUTES', '1'), 10);
  }

  async create(items: OrderItemInput[], promoCode: string | undefined, user: JwtPayload) {
    return this.prisma.$transaction(async (tx) => {
      await this.checkRateLimit(tx, user.sub, OperationType.CREATE_ORDER);
      await this.checkNoActiveOrders(tx, user.sub);

      const products = await this.validateAndLockProducts(tx, items);
      this.checkStock(products, items);
      await this.reserveStock(tx, items);

      const orderItems = items.map((item) => {
        const product = products.find((prod) => prod.id === item.product_id)!;
        return {
          productId: item.product_id,
          quantity: item.quantity,
          priceAtOrder: product.price,
        };
      });

      let totalAmount = orderItems.reduce(
        (sum, oi) => sum.add(new Prisma.Decimal(oi.priceAtOrder.toString()).mul(oi.quantity)),
        new Prisma.Decimal(0),
      );

      let discountAmount = new Prisma.Decimal(0);
      let promoCodeId: number | null = null;

      if (promoCode) {
        const promo = await this.validatePromoCode(tx, promoCode, totalAmount);
        discountAmount = this.calculateDiscount(promo.discountType, promo.discountValue, totalAmount);
        totalAmount = totalAmount.sub(discountAmount);
        promoCodeId = promo.id;
        await tx.promoCode.update({ where: { id: promo.id }, data: { currentUses: { increment: 1 } } });
      }

      const order = await tx.order.create({
        data: {
          userId: user.sub,
          status: OrderStatus.CREATED,
          promoCodeId,
          totalAmount,
          discountAmount,
          items: { create: orderItems },
        },
        include: { items: true },
      });

      await tx.userOperation.create({
        data: { userId: user.sub, operationType: OperationType.CREATE_ORDER },
      });

      return this.formatOrder(order);
    });
  }

  async findById(orderId: number, user: JwtPayload) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new OrderNotFoundException(orderId);
    this.checkOwnership(order.userId, user);
    return this.formatOrder(order);
  }

  async update(orderId: number, items: OrderItemInput[], user: JwtPayload) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!order) throw new OrderNotFoundException(orderId);
      this.checkOwnership(order.userId, user);

      if (order.status !== OrderStatus.CREATED) {
        throw new InvalidStateTransitionException(order.status, 'UPDATE');
      }

      await this.checkRateLimit(tx, user.sub, OperationType.UPDATE_ORDER);

      for (const oldItem of order.items) {
        await tx.product.update({
          where: { id: oldItem.productId },
          data: { stock: { increment: oldItem.quantity } },
        });
      }

      const products = await this.validateAndLockProducts(tx, items);
      this.checkStock(products, items);
      await this.reserveStock(tx, items);

      const newOrderItems = items.map((item) => {
        const product = products.find((prod) => prod.id === item.product_id)!;
        return {
          productId: item.product_id,
          quantity: item.quantity,
          priceAtOrder: product.price,
        };
      });

      let totalAmount = newOrderItems.reduce(
        (sum, oi) => sum.add(new Prisma.Decimal(oi.priceAtOrder.toString()).mul(oi.quantity)),
        new Prisma.Decimal(0),
      );

      let discountAmount = new Prisma.Decimal(0);
      let promoCodeId = order.promoCodeId;

      if (promoCodeId) {
        const promo = await tx.promoCode.findUnique({ where: { id: promoCodeId } });
        if (promo && this.isPromoStillValid(promo, totalAmount)) {
          discountAmount = this.calculateDiscount(promo.discountType, promo.discountValue, totalAmount);
          totalAmount = totalAmount.sub(discountAmount);
        } else {
          if (promo) {
            await tx.promoCode.update({ where: { id: promo.id }, data: { currentUses: { decrement: 1 } } });
          }
          promoCodeId = null;
        }
      }

      await tx.orderItem.deleteMany({ where: { orderId } });

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          promoCodeId,
          totalAmount,
          discountAmount,
          items: { create: newOrderItems },
        },
        include: { items: true },
      });

      await tx.userOperation.create({
        data: { userId: user.sub, operationType: OperationType.UPDATE_ORDER },
      });

      return this.formatOrder(updated);
    });
  }

  async cancel(orderId: number, user: JwtPayload) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!order) throw new OrderNotFoundException(orderId);
      this.checkOwnership(order.userId, user);

      assertTransition(order.status, OrderStatus.CANCELED);

      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }

      if (order.promoCodeId) {
        await tx.promoCode.update({
          where: { id: order.promoCodeId },
          data: { currentUses: { decrement: 1 } },
        });
      }

      const canceled = await tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.CANCELED },
        include: { items: true },
      });

      return this.formatOrder(canceled);
    });
  }

  async transition(orderId: number, newStatus: OrderStatus, user: JwtPayload) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new OrderNotFoundException(orderId);
    this.checkOwnership(order.userId, user);
    assertTransition(order.status, newStatus);

    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: { status: newStatus },
      include: { items: true },
    });
    return this.formatOrder(updated);
  }

  // ── Private helpers ──────────────────────────────

  private async checkRateLimit(
    tx: Prisma.TransactionClient,
    userId: number,
    opType: OperationType,
  ) {
    const lastOp = await tx.userOperation.findFirst({
      where: { userId, operationType: opType },
      orderBy: { createdAt: 'desc' },
    });
    if (lastOp) {
      const diffMs = Date.now() - lastOp.createdAt.getTime();
      if (diffMs < this.rateLimitMinutes * 60_000) {
        throw new OrderLimitExceededException();
      }
    }
  }

  private async checkNoActiveOrders(tx: Prisma.TransactionClient, userId: number) {
    const active = await tx.order.findFirst({
      where: {
        userId,
        status: { in: [OrderStatus.CREATED, OrderStatus.PAYMENT_PENDING] },
      },
    });
    if (active) throw new OrderHasActiveException();
  }

  private async validateAndLockProducts(tx: Prisma.TransactionClient, items: OrderItemInput[]) {
    const productIds = items.map((item) => item.product_id);
    const products = await tx.product.findMany({ where: { id: { in: productIds } } });

    for (const item of items) {
      const product = products.find((prod) => prod.id === item.product_id);
      if (!product) throw new ProductNotFoundException(item.product_id);
      if (product.status !== ProductStatus.ACTIVE) throw new ProductInactiveException(item.product_id);
    }
    return products;
  }

  private checkStock(
    products: Array<{ id: number; stock: number }>,
    items: OrderItemInput[],
  ) {
    const insufficient = items
      .map((item) => {
        const product = products.find((prod) => prod.id === item.product_id)!;
        return { product_id: item.product_id, requested: item.quantity, available: product.stock };
      })
      .filter((entry) => entry.requested > entry.available);

    if (insufficient.length > 0) throw new InsufficientStockException(insufficient);
  }

  private async reserveStock(tx: Prisma.TransactionClient, items: OrderItemInput[]) {
    for (const item of items) {
      await tx.product.update({
        where: { id: item.product_id },
        data: { stock: { decrement: item.quantity } },
      });
    }
  }

  private async validatePromoCode(
    tx: Prisma.TransactionClient,
    code: string,
    totalAmount: Prisma.Decimal,
  ) {
    const promo = await tx.promoCode.findUnique({ where: { code } });
    if (!promo) throw new PromoCodeInvalidException('not found');

    const now = new Date();
    if (!promo.active) throw new PromoCodeInvalidException('inactive');
    if (promo.currentUses >= promo.maxUses) throw new PromoCodeInvalidException('max uses reached');
    if (now < promo.validFrom || now > promo.validUntil) throw new PromoCodeInvalidException('expired');

    if (totalAmount.lt(promo.minOrderAmount)) {
      throw new PromoCodeMinAmountException(promo.minOrderAmount.toNumber());
    }

    return promo;
  }

  private isPromoStillValid(
    promo: { active: boolean; currentUses: number; maxUses: number; validFrom: Date; validUntil: Date; minOrderAmount: Prisma.Decimal },
    totalAmount: Prisma.Decimal,
  ): boolean {
    const now = new Date();
    return (
      promo.active &&
      promo.currentUses <= promo.maxUses &&
      now >= promo.validFrom &&
      now <= promo.validUntil &&
      totalAmount.gte(promo.minOrderAmount)
    );
  }

  private calculateDiscount(
    discountType: string,
    discountValue: Prisma.Decimal,
    totalAmount: Prisma.Decimal,
  ): Prisma.Decimal {
    if (discountType === 'PERCENTAGE') {
      const discount = totalAmount.mul(discountValue).div(100);
      const maxDiscount = totalAmount.mul(70).div(100);
      return discount.gt(maxDiscount) ? totalAmount : discount;
    }
    return Prisma.Decimal.min(discountValue, totalAmount);
  }

  private checkOwnership(orderUserId: number, user: JwtPayload) {
    if (user.role === UserRole.ADMIN) return;
    if (orderUserId !== user.sub) throw new OrderOwnershipViolationException();
  }

  private formatOrder(order: {
    id: number;
    userId: number;
    status: OrderStatus;
    promoCodeId: number | null;
    totalAmount: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    createdAt: Date;
    updatedAt: Date;
    items: Array<{ id: number; productId: number; quantity: number; priceAtOrder: Prisma.Decimal }>;
  }) {
    return {
      id: order.id,
      user_id: order.userId,
      status: order.status,
      promo_code_id: order.promoCodeId,
      total_amount: order.totalAmount.toNumber(),
      discount_amount: order.discountAmount.toNumber(),
      items: order.items.map((item) => ({
        id: item.id,
        product_id: item.productId,
        quantity: item.quantity,
        price_at_order: item.priceAtOrder.toNumber(),
      })),
      created_at: order.createdAt.toISOString(),
      updated_at: order.updatedAt.toISOString(),
    };
  }
}
