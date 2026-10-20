import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import ipaddr from 'ipaddr.js';

@Injectable()
export class IpAllowlistMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const rawAllowed = process.env.ADMIN_ALLOWED_IPS;
    if (!rawAllowed || rawAllowed.trim() === '') {
      return next();
    }

    const allowedEntries = rawAllowed
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);

    if (allowedEntries.length === 0) {
      return next();
    }

    const rawClientIp = req.ip || req.socket?.remoteAddress || '';
    if (!rawClientIp) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Forbidden: IP not allowed',
      });
    }

    try {
      // Process client IP (handles IPv4-mapped IPv6 like ::ffff:127.0.0.1)
      const parsedClient = ipaddr.process(rawClientIp);

      let isAllowed = false;
      for (const entry of allowedEntries) {
        if (entry.includes('/')) {
          const [rangeIp, prefix] = ipaddr.parseCIDR(entry);
          if (parsedClient.kind() === rangeIp.kind()) {
            if ((parsedClient as any).match([rangeIp, prefix])) {
              isAllowed = true;
              break;
            }
          }
        } else {
          const parsedEntry = ipaddr.process(entry);
          if (parsedClient.kind() === parsedEntry.kind()) {
            if (parsedClient.toString() === parsedEntry.toString()) {
              isAllowed = true;
              break;
            }
          }
        }
      }

      if (isAllowed) {
        return next();
      }
    } catch {
      // Parsing failure leads to denial
    }

    return res.status(403).json({
      code: 'FORBIDDEN',
      message: 'Forbidden: IP not allowed',
    });
  }
}
