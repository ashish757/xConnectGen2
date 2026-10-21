import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  HEALTH_PATTERNS,
  HEALTH_STATUS,
  HealthResponse,
  SERVICES,
} from '@xconnect/contracts';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';

export interface ServiceHealthStatus {
  service: string;
  status: string;
  timestamp?: string;
}

export interface AggregateHealthResult {
  status: 'ok' | 'degraded';
  services: {
    [SERVICES.AUTH]: HealthResponse | ServiceHealthStatus;
    [SERVICES.USER]: HealthResponse | ServiceHealthStatus;
    [SERVICES.QUIZ]: HealthResponse | ServiceHealthStatus;
    [SERVICES.ACADEMIC]: HealthResponse | ServiceHealthStatus;
  };
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
    @Inject(SERVICES.QUIZ) private readonly quizClient: ClientProxy,
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {}

  private async pingService(
    client: ClientProxy,
    serviceName: string,
  ): Promise<HealthResponse | ServiceHealthStatus> {
    try {
      return await firstValueFrom(
        client.send<HealthResponse>(HEALTH_PATTERNS.PING, {}).pipe(
          timeout(2000),
          catchError(() => of({ service: serviceName, status: 'down' })),
        ),
      );
    } catch {
      return { service: serviceName, status: 'down' };
    }
  }

  async checkHealth(): Promise<AggregateHealthResult> {
    const [auth, user, quiz, academic] = await Promise.all([
      this.pingService(this.authClient, SERVICES.AUTH),
      this.pingService(this.userClient, SERVICES.USER),
      this.pingService(this.quizClient, SERVICES.QUIZ),
      this.pingService(this.academicClient, SERVICES.ACADEMIC),
    ]);

    const allOk =
      auth.status === HEALTH_STATUS.OK &&
      user.status === HEALTH_STATUS.OK &&
      quiz.status === HEALTH_STATUS.OK &&
      academic.status === HEALTH_STATUS.OK;

    return {
      status: allOk ? 'ok' : 'degraded',
      services: {
        [SERVICES.AUTH]: auth,
        [SERVICES.USER]: user,
        [SERVICES.QUIZ]: quiz,
        [SERVICES.ACADEMIC]: academic,
      },
    };
  }
}
