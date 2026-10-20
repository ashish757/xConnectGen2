import { ImportCleanupService } from './import-cleanup.service';

describe('ImportCleanupService', () => {
  let service: ImportCleanupService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      importJob: {
        findMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      importRow: {
        updateMany: jest.fn(),
      },
    };

    service = new ImportCleanupService(mockPrisma);
  });

  it('nulls raw and normalized data for jobs completed > 7 days ago, and deletes jobs > 90 days ago', async () => {
    mockPrisma.importJob.findMany.mockResolvedValue([
      { id: 'job-completed-old' },
      { id: 'job-cancelled-old' },
    ]);

    mockPrisma.importRow.updateMany.mockResolvedValue({ count: 15 });
    mockPrisma.importJob.deleteMany.mockResolvedValue({ count: 3 });

    const result = await service.runCleanup();

    expect(result.cleanedRows).toBe(15);
    expect(result.deletedJobs).toBe(3);

    expect(mockPrisma.importRow.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          jobId: { in: ['job-completed-old', 'job-cancelled-old'] },
        }),
      }),
    );

    expect(mockPrisma.importJob.deleteMany).toHaveBeenCalled();
  });

  it('nulls secrets for rows older than 24 hours even if never retrieved', async () => {
    mockPrisma.importJob.findMany
      .mockResolvedValueOnce([{ id: 'job-with-expired-secrets' }]) // for expired secrets
      .mockResolvedValueOnce([]); // for eligible jobs (raw/normalized)

    mockPrisma.importRow.updateMany.mockResolvedValueOnce({ count: 5 }); // for secrets
    mockPrisma.importJob.deleteMany.mockResolvedValue({ count: 0 });

    const result = await service.runCleanup();

    expect(result.expiredSecrets).toBe(5);
    expect(mockPrisma.importRow.updateMany).toHaveBeenCalledWith({
      where: {
        jobId: { in: ['job-with-expired-secrets'] },
        secret: { not: null },
      },
      data: {
        secret: null,
      },
    });
  });
});
