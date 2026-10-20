import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { ActorContext } from '@xconnect/contracts';

export const Actor = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): ActorContext | undefined => {
    const rpc = ctx.switchToRpc();
    const tcpContext = rpc.getContext();
    if (tcpContext && (tcpContext as any).actor) {
      return (tcpContext as any).actor;
    }
    return (ctx as any).actor;
  },
);
