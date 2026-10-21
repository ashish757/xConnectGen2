import { Controller } from '@nestjs/common';
import { MessagePattern } from '@nestjs/microservices';
import {
  HEALTH_PATTERNS,
  HEALTH_STATUS,
  HealthResponse,
  SERVICES,
} from '@xconnect/contracts';

@Controller()
export class HealthController {
  @MessagePattern(HEALTH_PATTERNS.PING)
  ping(): HealthResponse {
    return {
      service: SERVICES.ACADEMIC,
      status: HEALTH_STATUS.OK,
      timestamp: new Date().toISOString(),
    };
  }
}
