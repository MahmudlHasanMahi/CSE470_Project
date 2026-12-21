jest.mock('@nestjs/common', () => {
  class BadRequestException extends Error {}
  class ConflictException extends Error {}
  class NotFoundException extends Error {}
  return {
    BadRequestException,
    ConflictException,
    NotFoundException,
    Dependencies: () => (target) => target,
    Injectable: () => (target) => target,
  };
});

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { LoansService } from './loans.service';

describe('LoansService', () => {
  test('rejects a later installment while an older installment is unpaid', async () => {
    const tx = {
      loan: {
        findFirst: jest.fn().mockResolvedValue({ status: 'active' }),
      },
      loanInstallment: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ id: 'installment-3', status: 'pending' })
          .mockResolvedValueOnce({ id: 'installment-1', status: 'pending' }),
      },
    };
    const prisma = {
      $transaction: (callback) => callback(tx),
    };
    const service = new LoansService(prisma);

    await expect(
      service.payInstallment('user-1', 'loan-1', 'installment-3'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.loanInstallment.findFirst).toHaveBeenCalledTimes(2);
  });

  test('does not disclose a loan owned by another user', async () => {
    const prisma = {
      loan: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new LoansService(prisma);

    await expect(service.getLoan('user-1', 'loan-2')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.loan.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'loan-2', userId: 'user-1' } }),
    );
  });
});
