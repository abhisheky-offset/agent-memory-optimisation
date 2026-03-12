import { HttpException, HttpStatus } from '@nestjs/common';

export class MemoryStorageException extends HttpException {
  constructor(message: string, cause?: Error) {
    super(
      { message: `Memory storage failed: ${message}`, error: 'MemoryStorageError' },
      HttpStatus.INTERNAL_SERVER_ERROR,
      { cause },
    );
  }
}

export class MemoryRetrievalException extends HttpException {
  constructor(message: string, cause?: Error) {
    super(
      { message: `Memory retrieval failed: ${message}`, error: 'MemoryRetrievalError' },
      HttpStatus.INTERNAL_SERVER_ERROR,
      { cause },
    );
  }
}

export class TokenOverflowException extends HttpException {
  constructor(currentTokens: number, maxTokens: number) {
    super(
      {
        message: `Token overflow: ${currentTokens} exceeds limit of ${maxTokens}`,
        error: 'TokenOverflowError',
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}
