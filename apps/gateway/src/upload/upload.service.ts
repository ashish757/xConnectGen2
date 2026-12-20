import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
]);

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);
  private readonly uploadDir: string;

  constructor() {
    this.uploadDir = path.resolve(process.cwd(), 'uploads', 'quiz-images');
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  getUploadDir(): string {
    return this.uploadDir;
  }

  async uploadImageBuffer(
    buffer: Buffer,
    mimeType: string,
    _originalName?: string,
  ): Promise<string> {
    const normalizedMime = (mimeType || '').toLowerCase().trim();
    if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
      throw new BadRequestException(
        'Unsupported image format. Allowed types: JPEG, PNG, GIF, WebP, SVG',
      );
    }
    if (!buffer || buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image file must be non-empty and at most 10MB');
    }

    // 1. Try Cloudinary if environment variables are set
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (cloudName && apiKey && apiSecret) {
      try {
        const timestamp = Math.round(Date.now() / 1000);
        const folder = 'quiz-images';
        const signatureString = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
        const signature = crypto
          .createHash('sha1')
          .update(signatureString)
          .digest('hex');

        const base64Data = buffer.toString('base64');
        const dataUri = `data:${normalizedMime};base64,${base64Data}`;

        const formData = new URLSearchParams();
        formData.append('file', dataUri);
        formData.append('api_key', apiKey);
        formData.append('timestamp', timestamp.toString());
        formData.append('signature', signature);
        formData.append('folder', folder);

        const response = await fetch(
          `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
          {
            method: 'POST',
            body: formData,
          },
        );

        if (response.ok) {
          const result = (await response.json()) as any;
          this.logger.log(`Uploaded image to Cloudinary: ${result.secure_url}`);
          return result.secure_url;
        } else {
          const errText = await response.text();
          this.logger.warn(
            `Cloudinary upload returned non-200 (${response.status}): ${errText}; falling back to disk storage`,
          );
        }
      } catch (err: any) {
        this.logger.warn(
          `Cloudinary upload failed: ${err?.message}; falling back to disk storage`,
        );
      }
    }

    // 2. Fallback to local server disk storage
    const ext = this.getExtensionFromMime(normalizedMime);
    const filename = `${crypto.randomUUID()}${ext}`;
    const filePath = path.join(this.uploadDir, filename);

    await fs.promises.writeFile(filePath, buffer);
    this.logger.log(`Saved image to local disk: ${filePath}`);

    return `/uploads/quiz-images/${filename}`;
  }

  async uploadDataUri(dataUri: string, originalName?: string): Promise<string> {
    const matches = dataUri.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (!matches) {
      throw new Error('Invalid data URI format');
    }

    const mimeType = matches[1];
    const base64Content = matches[2];
    const buffer = Buffer.from(base64Content, 'base64');

    return this.uploadImageBuffer(buffer, mimeType, originalName);
  }

  private getExtensionFromMime(mime: string): string {
    switch (mime.toLowerCase()) {
      case 'image/jpeg':
      case 'image/jpg':
        return '.jpg';
      case 'image/png':
        return '.png';
      case 'image/gif':
        return '.gif';
      case 'image/webp':
        return '.webp';
      case 'image/svg+xml':
        return '.svg';
      default:
        return '.png';
    }
  }
}
