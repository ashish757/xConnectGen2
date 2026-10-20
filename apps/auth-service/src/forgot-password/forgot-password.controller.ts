import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { AUTH_PATTERNS } from '@xconnect/contracts';
import { ForgotPasswordRequestDto } from './dto/forgot-password-request.dto';
import { ForgotPasswordResetDto } from './dto/forgot-password-reset.dto';
import { ForgotPasswordService } from './forgot-password.service';

@Controller()
export class ForgotPasswordController {
  constructor(private readonly forgotPasswordService: ForgotPasswordService) {}

  @MessagePattern(AUTH_PATTERNS.PASSWORD.FORGOT.REQUEST)
  requestReset(@Payload() dto: ForgotPasswordRequestDto) {
    // Process lookup, rate limiting, and email dispatch in the background so response timing does not reveal existence
    setImmediate(() => {
      this.forgotPasswordService.processRequest(dto);
    });

    return { success: true };
  }

  @MessagePattern(AUTH_PATTERNS.PASSWORD.FORGOT.RESET)
  async resetPassword(@Payload() dto: ForgotPasswordResetDto) {
    await this.forgotPasswordService.resetPassword(dto);
    return { success: true };
  }
}
