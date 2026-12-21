import { EXPENSE_TYPES, flowType } from './income-expense.service';

describe('income and expense transaction types', () => {
  test('classifies outgoing IOU settlements as expenses', () => {
    expect(EXPENSE_TYPES).toContain('settlement');
    expect(flowType('settlement')).toBe('expense');
  });
});
