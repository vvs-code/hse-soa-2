import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import {
  EmailAlreadyTakenException,
  InvalidCredentialsException,
  RefreshTokenInvalidException,
} from '../../common/exceptions/business.exception';
import { UserRole } from '@prisma/client';

export interface TokenPair {
  access_token: string;
  refresh_token: string;
}

@Injectable()
export class AuthService {
  private readonly refreshSecret: string;
  private readonly refreshTtl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {
    this.refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.refreshTtl = this.config.get<string>('JWT_REFRESH_TTL', '7d');
  }

  async register(email: string, password: string, role: UserRole = UserRole.USER): Promise<TokenPair> {
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new EmailAlreadyTakenException();

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await this.prisma.user.create({
      data: { email, passwordHash, role },
    });

    return this.generateTokens(user.id, user.role);
  }

  async login(email: string, password: string): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new InvalidCredentialsException();

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new InvalidCredentialsException();

    return this.generateTokens(user.id, user.role);
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    try {
      const payload = this.jwt.verify<{ sub: number; role: string }>(refreshToken, {
        secret: this.refreshSecret,
      });
      return this.generateTokens(payload.sub, payload.role as UserRole);
    } catch {
      throw new RefreshTokenInvalidException();
    }
  }

  private generateTokens(userId: number, role: UserRole): TokenPair {
    const payload = { sub: userId, role };
    return {
      access_token: this.jwt.sign(payload),
      refresh_token: this.jwt.sign(payload, {
        secret: this.refreshSecret,
        expiresIn: this.refreshTtl as `${number}${'s' | 'm' | 'h' | 'd'}`,
      }),
    };
  }
}
