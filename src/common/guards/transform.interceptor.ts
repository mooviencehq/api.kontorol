import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ClassTransformer } from 'class-transformer';

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, any> {
  private classTransformer = new ClassTransformer();

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      map((data) => {
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          const hasClass = data.constructor && data.constructor.name !== 'Object';
          if (hasClass) {
            return this.classTransformer.plainToInstance(data.constructor as any, data);
          }
        }
        return data;
      }),
    );
  }
}
