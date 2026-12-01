/**
 * RETAILQ - AI Assistant Service RBAC Tests
 * Verifies Cashiers cannot query forecasts, anomalies, segments, or model diagnostics,
 * while Managers and Admins retain full access.
 */
jest.mock('../src/modules/ai-insights/ai.client', () => ({
  askAssistant: jest.fn(),
}));

jest.mock('../src/modules/ai-assistant/ai-assistant.repository', () => ({
  createMessage: jest.fn(),
  findByUser: jest.fn(),
  countByUser: jest.fn(),
  deleteByUser: jest.fn(),
}));

const aiClient = require('../src/modules/ai-insights/ai.client');
const aiAssistantRepository = require('../src/modules/ai-assistant/ai-assistant.repository');
const aiAssistantService = require('../src/modules/ai-assistant/ai-assistant.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('AiAssistantService RBAC', () => {
  it('blocks Cashiers from Sales Forecast questions before calling ai-service', async () => {
    const res = await aiAssistantService.ask('cashier-1', 'Sales Forecast', { role: 'CASHIER', name: 'Cashier' });

    expect(aiClient.askAssistant).not.toHaveBeenCalled();
    expect(aiAssistantRepository.createMessage).not.toHaveBeenCalled();
    expect(res.intent).toBe('restricted');
    expect(res.answer).toMatch(/restricted to Managers and Administrators/i);
  });

  it('blocks Cashiers if ai-service semantic router resolves a restricted intent or forecast RAG source', async () => {
    aiClient.askAssistant.mockResolvedValue({
      data: {
        answer: 'Total projected revenue PKR 159,214.61',
        intent: 'forecast',
        confidence: 0.85,
        data: {},
        sources: ['database'],
        llmBacked: false,
      },
    });

    const res = await aiAssistantService.ask('cashier-1', 'How much will we make next month?', { role: 'CASHIER' });

    expect(res.intent).toBe('restricted');
    expect(res.answer).not.toContain('159,214.61');
    expect(aiAssistantRepository.createMessage).not.toHaveBeenCalled();
  });

  it('allows Cashiers to ask floor operational questions like Today\'s Sales', async () => {
    aiClient.askAssistant.mockResolvedValue({
      data: {
        answer: 'Today, RETAILQ recorded 5 completed sale(s) totaling PKR 12,400.00.',
        intent: 'today_sales',
        confidence: 0.92,
        data: { sales_count: 5 },
        sources: ['database'],
        llmBacked: false,
      },
    });
    aiAssistantRepository.createMessage.mockResolvedValue({
      id: 'msg-1',
      question: "Today's Sales",
      answer: 'Today, RETAILQ recorded 5 completed sale(s) totaling PKR 12,400.00.',
      intent: 'today_sales',
      confidence: 0.92,
      data: { sales_count: 5 },
      llmBacked: false,
      createdAt: new Date('2026-12-01T12:00:00Z'),
    });

    const res = await aiAssistantService.ask('cashier-1', "Today's Sales", { role: 'CASHIER' });

    expect(res.intent).toBe('today_sales');
    expect(res.answer).toContain('PKR 12,400.00');
  });

  it('allows Managers to access Sales Forecast', async () => {
    aiClient.askAssistant.mockResolvedValue({
      data: {
        answer: 'Total projected revenue PKR 159,214.61',
        intent: 'forecast',
        confidence: 0.9,
        data: {},
        sources: ['database'],
        llmBacked: false,
      },
    });
    aiAssistantRepository.createMessage.mockResolvedValue({
      id: 'msg-2',
      question: 'Sales Forecast',
      answer: 'Total projected revenue PKR 159,214.61',
      intent: 'forecast',
      confidence: 0.9,
      data: {},
      llmBacked: false,
      createdAt: new Date('2026-12-01T12:00:00Z'),
    });

    const res = await aiAssistantService.ask('mgr-1', 'Sales Forecast', { role: 'MANAGER' });

    expect(res.intent).toBe('forecast');
    expect(res.answer).toContain('PKR 159,214.61');
  });
});
