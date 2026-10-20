import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { Public } from '@xconnect/common';
import { Response } from 'express';
import { HealthService } from './health.service';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  async checkHealth(@Res({ passthrough: true }) res: Response) {
    const health = await this.healthService.checkHealth();
    if (health.status !== 'ok') {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    } else {
      res.status(HttpStatus.OK);
    }
    return health;
  }
}
