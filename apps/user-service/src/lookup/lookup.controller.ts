import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  LookupBatchesByCodesResponse,
  LookupTeachersByEmailsResponse,
  Role,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { LookupService } from './lookup.service';
import { LookupBatchesByCodesDto } from './dto/lookup-batches-by-codes.dto';
import { LookupTeachersByEmailsDto } from './dto/lookup-teachers-by-emails.dto';
import { AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.SUPER_ADMIN)
@Controller()
export class LookupController {
  constructor(private readonly lookupService: LookupService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.LOOKUP.BATCHES_BY_CODES)
  async lookupBatchesByCodes(
    @Payload() dto: LookupBatchesByCodesDto,
  ): Promise<LookupBatchesByCodesResponse> {
    return this.lookupService.lookupBatchesByCodes(dto.codes);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.LOOKUP.TEACHERS_BY_EMAILS)
  async lookupTeachersByEmails(
    @Payload() dto: LookupTeachersByEmailsDto,
  ): Promise<LookupTeachersByEmailsResponse> {
    return this.lookupService.lookupTeachersByEmails(dto.emails);
  }
}
