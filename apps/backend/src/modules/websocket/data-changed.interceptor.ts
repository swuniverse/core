import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { WsEventType } from '@swuniverse/shared';
import { Observable, tap } from 'rxjs';
import { GameGateway } from './game.gateway';

/** Reads, sign-in, tutorial progress and the front access check change nothing another view shows. */
const SILENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SILENT_PATH = /^\/api\/(auth\/|tutorial\/|front-missions\/access$)/;

/** After every successful write, tells all open tabs of the acting player to reload their data. */
@Injectable()
export class DataChangedInterceptor implements NestInterceptor {
  constructor(private readonly gateway: GameGateway) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<{
      method: string;
      path: string;
      user?: { sub?: number };
    }>();
    const userId = request.user?.sub;
    if (
      !userId ||
      SILENT_METHODS.has(request.method) ||
      SILENT_PATH.test(request.path)
    )
      return next.handle();
    return next.handle().pipe(
      tap({
        complete: () =>
          void this.gateway.emitToUser(userId, WsEventType.DATA_CHANGED, {}),
      }),
    );
  }
}
