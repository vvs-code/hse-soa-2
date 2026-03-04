import { HttpException } from '@nestjs/common';

export class BusinessException extends HttpException {
  constructor(
    public readonly errorCode: string,
    statusCode: number,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super({ error_code: errorCode, message, details: details ?? null }, statusCode);
  }
}

export class ProductNotFoundException extends BusinessException {
  constructor(productId: number) {
    super('PRODUCT_NOT_FOUND', 404, `Product ${productId} not found`);
  }
}

export class ProductInactiveException extends BusinessException {
  constructor(productId: number) {
    super('PRODUCT_INACTIVE', 409, `Product ${productId} is not active`);
  }
}

export class OrderNotFoundException extends BusinessException {
  constructor(orderId: number) {
    super('ORDER_NOT_FOUND', 404, `Order ${orderId} not found`);
  }
}

export class OrderLimitExceededException extends BusinessException {
  constructor() {
    super('ORDER_LIMIT_EXCEEDED', 429, 'Rate limit for order operations exceeded');
  }
}

export class OrderHasActiveException extends BusinessException {
  constructor() {
    super('ORDER_HAS_ACTIVE', 409, 'User already has an active order');
  }
}

export class InvalidStateTransitionException extends BusinessException {
  constructor(from: string, to: string) {
    super('INVALID_STATE_TRANSITION', 409, `Cannot transition from ${from} to ${to}`);
  }
}

export class InsufficientStockException extends BusinessException {
  constructor(details: Array<{ product_id: number; requested: number; available: number }>) {
    super('INSUFFICIENT_STOCK', 409, 'Not enough stock for one or more products', { items: details });
  }
}

export class PromoCodeInvalidException extends BusinessException {
  constructor(reason: string) {
    super('PROMO_CODE_INVALID', 422, `Promo code is invalid: ${reason}`);
  }
}

export class PromoCodeMinAmountException extends BusinessException {
  constructor(minAmount: number) {
    super('PROMO_CODE_MIN_AMOUNT', 422, `Order total is below minimum amount ${minAmount} for this promo code`);
  }
}

export class OrderOwnershipViolationException extends BusinessException {
  constructor() {
    super('ORDER_OWNERSHIP_VIOLATION', 403, 'Order belongs to another user');
  }
}

export class AccessDeniedException extends BusinessException {
  constructor() {
    super('ACCESS_DENIED', 403, 'Insufficient permissions');
  }
}

export class TokenExpiredException extends BusinessException {
  constructor() {
    super('TOKEN_EXPIRED', 401, 'Access token has expired');
  }
}

export class TokenInvalidException extends BusinessException {
  constructor() {
    super('TOKEN_INVALID', 401, 'Access token is invalid');
  }
}

export class RefreshTokenInvalidException extends BusinessException {
  constructor() {
    super('REFRESH_TOKEN_INVALID', 401, 'Refresh token is invalid');
  }
}

export class EmailAlreadyTakenException extends BusinessException {
  constructor() {
    super('EMAIL_ALREADY_TAKEN', 409, 'Email is already registered');
  }
}

export class InvalidCredentialsException extends BusinessException {
  constructor() {
    super('INVALID_CREDENTIALS', 401, 'Invalid email or password');
  }
}

export class ValidationErrorException extends BusinessException {
  constructor(details: Record<string, unknown>) {
    super('VALIDATION_ERROR', 400, 'Validation failed', details);
  }
}
