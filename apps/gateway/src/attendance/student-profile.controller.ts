import { Controller, Get, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import {
  Role,
  SERVICES,
  StudentResponse,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';

@Roles(Role.STUDENT)
@Controller('student/profile')
export class StudentProfileController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Get()
  async getProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentResponse> {
    return firstValueFrom(
      this.userClient
        .send<StudentResponse>(USER_ADMIN_PATTERNS.STUDENT.GET, {
          id: user.userId,
          actor: { userId: user.userId, role: user.role },
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
