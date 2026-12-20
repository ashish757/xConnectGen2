import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PassThrough } from 'stream';
import { UploadController } from './upload.controller';
import { UploadService } from './upload.service';

describe('UploadService & UploadController security', () => {
  let service: UploadService;
  let controller: UploadController;
  const createdFiles: string[] = [];

  beforeEach(() => {
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
    service = new UploadService();
    controller = new UploadController(service);
  });

  afterEach(() => {
    for (const f of createdFiles.splice(0)) {
      if (fs.existsSync(f)) {
        fs.unlinkSync(f);
      }
    }
  });

  it('rejects disallowed non-image MIME types', async () => {
    await expect(
      service.uploadImageBuffer(Buffer.from('<script>alert(1)</script>'), 'text/html', 'evil.html'),
    ).rejects.toThrow(BadRequestException);
  });

  it('saves valid SVG and serves it with sandbox CSP and nosniff headers', async () => {
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
    const url = await service.uploadImageBuffer(svgBuf, 'image/svg+xml', 'diagram.svg');
    expect(url).toMatch(/^\/uploads\/quiz-images\/[0-9a-f-]+\.svg$/);

    const filename = path.basename(url);
    createdFiles.push(path.join(service.getUploadDir(), filename));

    const headers: Record<string, string> = {};
    const sink = new PassThrough();
    const chunks: Buffer[] = [];
    sink.on('data', (c: Buffer) => chunks.push(c));

    const resMock = Object.assign(sink, {
      headersSent: false,
      setHeader: (k: string, v: string) => {
        headers[k.toLowerCase()] = v;
      },
      status: () => resMock,
    }) as any;

    await new Promise<void>((resolve, reject) => {
      sink.on('finish', () => resolve());
      sink.on('error', reject);
      controller.serveQuizImage(filename, resMock).catch(reject);
    });

    expect(headers['content-type']).toBe('image/svg+xml');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toContain('sandbox');
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(Buffer.concat(chunks).toString('utf8')).toContain('<svg');
  });

  it('rejects traversal or malformed filenames on serveQuizImage', async () => {
    await expect(
      controller.serveQuizImage('../package.json', {} as any),
    ).rejects.toThrow(NotFoundException);
    await expect(
      controller.serveQuizImage('bad$name.png', {} as any),
    ).rejects.toThrow(NotFoundException);
  });
});
