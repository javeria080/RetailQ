/**
 * RETAILQ - Report Upload, Attach, Generate & Filename Safety Tests
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const mockTempReportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'retailq-reports-test-'));

jest.mock('../src/config/env', () => {
  const actual = jest.requireActual('../src/config/env');
  return { ...actual, REPORTS_STORAGE_DIR: mockTempReportsDir };
});

const mockRepo = {
  findMany: jest.fn(),
  count: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

jest.mock('../src/modules/reports/reports.repository', () => mockRepo);
jest.mock('../src/config/db', () => ({ prisma: {} }));
jest.mock('../src/modules/reports/reports.generator', () => {
  const actual = jest.requireActual('../src/modules/reports/reports.generator');
  return {
    ...actual,
    generateSheets: jest.fn(async (type) => ({
      sheets: [
        { name: 'Summary', rows: [['Report', type], ['Status', 'OK']] },
        { name: 'Detail', rows: [['Col1', 'Col2'], ['Val1', 100]] },
      ],
    })),
  };
});

const reportsService = require('../src/modules/reports/reports.service');
const { sanitizeOriginalFilename } = require('../src/middlewares/reportUpload.middleware');

describe('reports upload & generation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    fs.rmSync(mockTempReportsDir, { recursive: true, force: true });
  });

  it('sanitizes filenames against path traversal and unsafe characters', () => {
    expect(sanitizeOriginalFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeOriginalFilename('..\\..\\secret<file>.pdf')).toBe('secret_file_.pdf');
  });

  it.each(['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT'])(
    'generates a real downloadable xlsx file for %s',
    async (type) => {
      const id = '11111111-1111-4111-8111-111111111111';
      let stored = null;
      mockRepo.create.mockImplementation(async (data) => {
        stored = { id, ...data };
        return stored;
      });
      mockRepo.update.mockImplementation(async (_id, data) => {
        stored = { ...stored, ...data };
        return stored;
      });

      const res = await reportsService.generate({ type, format: 'xlsx' }, 'user-1');

      expect(res.fileSource).toBe('GENERATED');
      expect(res.fileUrl).toContain(`/reports/${id}/download`);
      expect(fs.existsSync(path.join(mockTempReportsDir, `${id}.xlsx`))).toBe(true);
    }
  );

  it('stores uploaded PDF/Word/Image report files safely on server disk', async () => {
    const id = '22222222-2222-4222-8222-222222222222';
    let stored = null;
    mockRepo.create.mockImplementation(async (data) => {
      stored = { id, ...data };
      return stored;
    });
    mockRepo.update.mockImplementation(async (_id, data) => {
      stored = { ...stored, ...data };
      return stored;
    });

    const res = await reportsService.uploadReport(
      {
        originalname: '../unsafe/Q4 Audit.pdf',
        mimetype: 'application/pdf',
        size: 9,
        buffer: Buffer.from('%PDF-1.4\n'),
      },
      { title: 'Q4 Audit', type: 'CUSTOM' },
      'user-1'
    );

    expect(res.fileSource).toBe('UPLOADED');
    expect(res.originalFileName).toBe('Q4 Audit.pdf');
    expect(fs.existsSync(path.join(mockTempReportsDir, `${id}.pdf`))).toBe(true);
  });

  it('allows attaching/replacing a file on an existing "No file" report row', async () => {
    const id = '33333333-3333-4333-8333-333333333333';
    mockRepo.findById.mockResolvedValue({ id, title: 'Old Empty Row', type: 'CUSTOM', fileUrl: null });
    mockRepo.update.mockImplementation(async (_id, data) => ({ id, title: 'Old Empty Row', ...data }));

    const res = await reportsService.attachFile(id, {
      originalname: 'board-deck.docx',
      mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: 4,
      buffer: Buffer.from('PK\x03\x04'),
    });

    expect(res.fileSource).toBe('UPLOADED');
    expect(res.fileUrl).toContain(`/reports/${id}/download`);
    expect(fs.existsSync(path.join(mockTempReportsDir, `${id}.docx`))).toBe(true);
  });
});
