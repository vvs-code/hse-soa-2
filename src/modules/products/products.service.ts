import { Injectable } from '@nestjs/common';
import { Prisma, Product, ProductStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductNotFoundException, AccessDeniedException } from '../../common/exceptions/business.exception';
import { JwtPayload } from '../../common/decorators/current-user.decorator';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    data: { name: string; description?: string | null; price: number; stock: number; category: string; status?: ProductStatus },
    user: JwtPayload,
  ) {
    const product = await this.prisma.product.create({
      data: {
        name: data.name,
        description: data.description ?? null,
        price: data.price,
        stock: data.stock,
        category: data.category,
        status: data.status ?? ProductStatus.ACTIVE,
        sellerId: user.sub,
      },
    });
    return this.formatProduct(product);
  }

  async findById(productId: number) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new ProductNotFoundException(productId);
    return this.formatProduct(product);
  }

  async findAll(params: { page: number; size: number; status?: ProductStatus; category?: string }) {
    const where: Prisma.ProductWhereInput = {};
    if (params.status) where.status = params.status;
    if (params.category) where.category = params.category;

    const [items, totalElements] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip: params.page * params.size,
        take: params.size,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: items.map((item) => this.formatProduct(item)),
      totalElements,
      page: params.page,
      size: params.size,
    };
  }

  async update(
    productId: number,
    data: { name?: string; description?: string | null; price?: number; stock?: number; category?: string; status?: ProductStatus },
    user: JwtPayload,
  ) {
    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) throw new ProductNotFoundException(productId);
    this.checkOwnership(existing.sellerId, user);

    const product = await this.prisma.product.update({
      where: { id: productId },
      data,
    });
    return this.formatProduct(product);
  }

  async softDelete(productId: number, user: JwtPayload) {
    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) throw new ProductNotFoundException(productId);
    this.checkOwnership(existing.sellerId, user);

    const product = await this.prisma.product.update({
      where: { id: productId },
      data: { status: ProductStatus.ARCHIVED },
    });
    return this.formatProduct(product);
  }

  private checkOwnership(sellerId: number, user: JwtPayload) {
    if (user.role === UserRole.ADMIN) return;
    if (sellerId !== user.sub) throw new AccessDeniedException();
  }

  private formatProduct(product: Product) {
    return {
      id: product.id,
      name: product.name,
      description: product.description,
      price: product.price.toNumber(),
      stock: product.stock,
      category: product.category,
      status: product.status,
      seller_id: product.sellerId,
      created_at: product.createdAt.toISOString(),
      updated_at: product.updatedAt.toISOString(),
    };
  }
}
