import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /** Point de contrôle pour Docker et la supervision (ENF-03). */
  @Get()
  check() {
    return { status: 'ok' };
  }
}
