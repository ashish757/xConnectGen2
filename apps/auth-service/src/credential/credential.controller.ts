import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { AUTH_PATTERNS } from '@xconnect/contracts';
import { CredentialService } from './credential.service';
import { CreateCredentialDto } from './dto/create-credential.dto';
import { SetCredentialStatusDto } from './dto/set-credential-status.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyCredentialsDto } from './dto/verify-credentials.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateRecoveryEmailDto } from './dto/update-recovery-email.dto';
import { UpdateIdentifierDto } from './dto/update-identifier.dto';

@Controller()
export class CredentialController {
  constructor(private readonly credentialService: CredentialService) {}

  @MessagePattern(AUTH_PATTERNS.CREDENTIAL.CREATE)
  create(@Payload() dto: CreateCredentialDto) {
    return this.credentialService.create(dto);
  }

  @MessagePattern(AUTH_PATTERNS.CREDENTIAL.SET_STATUS)
  setStatus(@Payload() dto: SetCredentialStatusDto) {
    return this.credentialService.setStatus(dto);
  }

  @MessagePattern(AUTH_PATTERNS.CREDENTIAL.RESET_PASSWORD)
  resetPassword(@Payload() dto: ResetPasswordDto) {
    return this.credentialService.resetPassword(dto);
  }

  @MessagePattern(AUTH_PATTERNS.CREDENTIALS.VERIFY)
  verify(@Payload() dto: VerifyCredentialsDto) {
    return this.credentialService.verify(dto);
  }

  @MessagePattern(AUTH_PATTERNS.PASSWORD.CHANGE)
  changePassword(@Payload() dto: ChangePasswordDto) {
    return this.credentialService.changePassword(dto);
  }

  @MessagePattern(AUTH_PATTERNS.CREDENTIAL.UPDATE_RECOVERY_EMAIL)
  updateRecoveryEmail(@Payload() dto: UpdateRecoveryEmailDto) {
    return this.credentialService.updateRecoveryEmail(dto);
  }

  @MessagePattern(AUTH_PATTERNS.CREDENTIAL.UPDATE_IDENTIFIER)
  updateIdentifier(@Payload() dto: UpdateIdentifierDto) {
    return this.credentialService.updateIdentifier(dto);
  }
}
