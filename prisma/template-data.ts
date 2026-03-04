import 'dotenv/config';
import { PrismaClient, UserRole, ProductStatus, DiscountType } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import * as bcrypt from 'bcrypt';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const hash = await bcrypt.hash('password123', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@market.com' },
    update: {},
    create: { email: 'admin@market.com', passwordHash: hash, role: UserRole.ADMIN },
  });

  const seller = await prisma.user.upsert({
    where: { email: 'seller@market.com' },
    update: {},
    create: { email: 'seller@market.com', passwordHash: hash, role: UserRole.SELLER },
  });

  const buyer = await prisma.user.upsert({
    where: { email: 'buyer@market.com' },
    update: {},
    create: { email: 'buyer@market.com', passwordHash: hash, role: UserRole.USER },
  });

  await prisma.product.createMany({
    skipDuplicates: true,
    data: [
      { name: 'Laptop', description: 'Good laptop', price: 120000.00, stock: 50, category: 'Electronics', status: ProductStatus.ACTIVE, sellerId: seller.id },
      { name: 'Mouse', description: 'Good mouse', price: 2599.00, stock: 200, category: 'Electronics', status: ProductStatus.ACTIVE, sellerId: seller.id },
      { name: 'Keyboard', description: null, price: 1000.00, stock: 100, category: 'Electronics', status: ProductStatus.ACTIVE, sellerId: seller.id },
      { name: 'Monitor', description: 'Good monitor', price: 80000.00, stock: 30, category: 'Electronics', status: ProductStatus.INACTIVE, sellerId: seller.id },
    ],
  });

  await prisma.promoCode.upsert({
    where: { code: 'SAVE10' },
    update: {},
    create: {
      code: 'SAVE10',
      discountType: DiscountType.PERCENTAGE,
      discountValue: 10,
      minOrderAmount: 50,
      maxUses: 100,
      validFrom: new Date('2025-01-01'),
      validUntil: new Date('2027-12-31'),
      active: true,
    },
  });

  await prisma.promoCode.upsert({
    where: { code: 'FLAT20' },
    update: {},
    create: {
      code: 'FLAT20',
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: 20,
      minOrderAmount: 100,
      maxUses: 50,
      validFrom: new Date('2025-01-01'),
      validUntil: new Date('2027-12-31'),
      active: true,
    },
  });

  console.log('Template data loaded:', { admin: admin.id, seller: seller.id, buyer: buyer.id });
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
