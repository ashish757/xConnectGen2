import { HealthController } from './health.controller';
import { HEALTH_STATUS, SERVICES } from '@xconnect/contracts';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(() => {
    controller = new HealthController();
  });

  it('should return health status ok for academic service', () => {
    const res = controller.ping();
    expect(res.service).toBe(SERVICES.ACADEMIC);
    expect(res.status).toBe(HEALTH_STATUS.OK);
    expect(res.timestamp).toBeDefined();
  });
});
