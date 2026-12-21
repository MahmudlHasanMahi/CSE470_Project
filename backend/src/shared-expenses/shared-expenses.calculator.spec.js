import {
  equalShares,
  netBalanceForPair,
  parsePaisa,
} from './shared-expenses.calculator';

describe('shared-expenses calculator', () => {
  test('splits evenly in stable user order and distributes every remainder paisa', () => {
    expect(equalShares(300001, ['payer', 'nadia', 'rafi'])).toEqual({
      nadia: 100001,
      payer: 100000,
      rafi: 100000,
    });
  });

  test('parses decimal amounts without floating point arithmetic', () => {
    expect(parsePaisa('3000')).toBe(300000);
    expect(parsePaisa('12.3')).toBe(1230);
    expect(parsePaisa('1.234')).toBeNull();
    expect(parsePaisa('-1')).toBeNull();
  });

  test('nets reciprocal IOUs and settlements, ignoring cancelled entries', () => {
    expect(
      netBalanceForPair({
        aId: 'rafi',
        bId: 'nadia',
        entries: [
          { creditorId: 'rafi', debtorId: 'nadia', amount: '1000.00' },
          { creditorId: 'nadia', debtorId: 'rafi', amount: '400.00' },
          {
            creditorId: 'rafi',
            debtorId: 'nadia',
            amount: '900.00',
            status: 'cancelled',
          },
        ],
        settlements: [
          { fromUserId: 'nadia', toUserId: 'rafi', amount: '200.00' },
          { fromUserId: 'rafi', toUserId: 'nadia', amount: '50.00' },
        ],
      }),
    ).toBe(45000);
  });

  test('reports a zero net when settlements fully clear the balance', () => {
    expect(
      netBalanceForPair({
        aId: 'rafi',
        bId: 'nadia',
        entries: [{ creditorId: 'rafi', debtorId: 'nadia', amount: '600.00' }],
        settlements: [
          { fromUserId: 'nadia', toUserId: 'rafi', amount: '600.00' },
        ],
      }),
    ).toBe(0);
  });

  test('keeps the remaining amount open after a partial settlement', () => {
    expect(
      netBalanceForPair({
        aId: 'debtor',
        bId: 'creditor',
        entries: [
          {
            creditorId: 'creditor',
            debtorId: 'debtor',
            amount: '90.00',
          },
        ],
        settlements: [
          { fromUserId: 'debtor', toUserId: 'creditor', amount: '30.00' },
        ],
      }),
    ).toBe(-6000);
  });
});
