import { Global, Module } from '@nestjs/common';
import { DaySettingsService } from './day-settings.service';
import { DaySettingsAdminController } from './day-settings-admin.controller';

@Global()
@Module({
  controllers: [DaySettingsAdminController],
  providers: [DaySettingsService],
  exports: [DaySettingsService],
})
export class DaySettingsModule {}
