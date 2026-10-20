import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { ActorContext } from '@xconnect/contracts';

export const Actor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ActorContext => {
    const tcpContext = ctx.switchToRpc().getContext();
    if (tcpContext && typeof tcpContext === 'object' && (tcpContext as any).actor) {
      return (tcpContext as any).actor;
    }
    return (ctx as any).actor;
  },
);
