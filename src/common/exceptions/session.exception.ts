import { HttpException, HttpStatus } from '@nestjs/common';

export class SessionNotFoundException extends HttpException {
  constructor(sessionId: string) {
    super(
      { message: `Session not found: ${sessionId}`, error: 'SessionNotFoundError' },
      HttpStatus.NOT_FOUND,
    );
  }
}

export class SessionLockedException extends HttpException {
  constructor(sessionId: string) {
    super(
      { message: `Session is locked: ${sessionId}`, error: 'SessionLockedError' },
      HttpStatus.CONFLICT,
    );
  }
}

export class OptimisticLockException extends HttpException {
  constructor(sessionId: string) {
    super(
      {
        message: `Concurrent modification detected for session: ${sessionId}`,
        error: 'OptimisticLockError',
      },
      HttpStatus.CONFLICT,
    );
  }
}

export class SessionStateException extends HttpException {
  constructor(message: string) {
    super(
      { message: `Invalid session state: ${message}`, error: 'SessionStateError' },
      HttpStatus.BAD_REQUEST,
    );
  }
}
