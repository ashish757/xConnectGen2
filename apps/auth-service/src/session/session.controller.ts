import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { AUTH_PATTERNS } from '@xconnect/contracts';
import { SessionService } from './session.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { LogoutAllDto } from './dto/logout-all.dto';

@Controller()
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @MessagePattern(AUTH_PATTERNS.LOGIN)
  login(@Payload() dto: LoginDto) {
    return this.sessionService.login(dto);
  }

  @MessagePattern(AUTH_PATTERNS.TOKEN.REFRESH)
  refresh(@Payload() dto: RefreshTokenDto) {
    return this.sessionService.refresh(dto);
  }

  @MessagePattern(AUTH_PATTERNS.LOGOUT)
  logout(@Payload() dto: LogoutDto) {
    return this.sessionService.logout(dto);
  }

  @MessagePattern(AUTH_PATTERNS.LOGOUT_ALL)
  logoutAll(@Payload() dto: LogoutAllDto) {
    return this.sessionService.revokeAllUserSessions(dto.userId, 'LOGOUT');
  }
}
