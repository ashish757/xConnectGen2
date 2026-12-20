import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { Public, Roles } from '@xconnect/common';
import { Role } from '@xconnect/contracts';
import { UploadService } from './upload.service';

@Controller()
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  @Roles(Role.TEACHER, Role.SUPER_ADMIN)
  @Post('upload/image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    }),
  )
  async uploadImage(
    @UploadedFile() file?: any,
    @Body() body?: { image?: string; dataUrl?: string; filename?: string },
  ): Promise<{ url: string }> {
    if (file && file.buffer) {
      const url = await this.uploadService.uploadImageBuffer(
        file.buffer,
        file.mimetype || 'image/png',
        file.originalname,
      );
      return { url };
    }

    const dataUri = body?.dataUrl || body?.image;
    if (dataUri && typeof dataUri === 'string' && dataUri.startsWith('data:image/')) {
      const url = await this.uploadService.uploadDataUri(dataUri, body?.filename);
      return { url };
    }

    throw new BadRequestException('No image file or valid image data URI provided');
  }

  @Public()
  @Get('uploads/quiz-images/:filename')
  async serveQuizImage(
    @Param('filename') filename: string,
    @Res() res: Response,
  ): Promise<void> {
    // Reject any traversal characters or non-filename input upfront
    const safeFilename = path.basename(filename);
    if (
      !safeFilename ||
      safeFilename !== filename ||
      !/^[a-zA-Z0-9._-]+$/.test(safeFilename)
    ) {
      throw new NotFoundException('Image not found');
    }

    const filePath = path.join(this.uploadService.getUploadDir(), safeFilename);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Image not found');
    }

    const ext = path.extname(safeFilename).toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.gif') contentType = 'image/gif';
    else if (ext === '.webp') contentType = 'image/webp';
    else if (ext === '.svg') contentType = 'image/svg+xml';

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    const readStream = fs.createReadStream(filePath);
    readStream.on('error', () => {
      if (!res.headersSent) {
        res.status(404).end();
      } else {
        res.destroy();
      }
    });
    readStream.pipe(res);
  }
}
