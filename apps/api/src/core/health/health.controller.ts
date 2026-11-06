import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators.js';

@Controller('health')
export class HealthController {
  /** Point de contrôle pour Docker et la supervision (ENF-03). */
  @Public()
  @Get()
  check() {
    return { status: 'ok' };
  }
}
