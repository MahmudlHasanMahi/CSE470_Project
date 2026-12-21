import {
  BadRequestException,
  ConflictException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  fromPaisa,
  toPaisa,
} from '../financial-health/financial-health.calculator';
import { calculateLoanSchedule, dhakaDayStart } from './loans.calculator';
import { PrismaService } from '../prisma/prisma.service';

const LENDER_TYPES = ['bank', 'credit_card', 'person', 'other'];
const LOAN_TYPES = [
  'personal',
  'home',
  'auto',
  'education',
  'credit_card',
  'other',
];
const MIME_EXTENSIONS = new Map([
  ['application/pdf', ['.pdf']],
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/png', ['.png']],
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

const moneyString = (paisa) => fromPaisa(paisa).toFixed(2);
const moneyNumber = (value) => fromPaisa(toPaisa(value));

@Injectable()
@Dependencies(PrismaService)
export class LoansService {
  constructor(prisma) {
    this.prisma = prisma;
    this.uploadDirectory = path.resolve(
      process.cwd(),
      'uploads',
      'loan-documents',
    );
  }

  onModuleInit() {
    this.processOverdueInstallments().catch((error) =>
      console.error('processOverdueInstallments failed', error),
    );
    this.overdueTimer = setInterval(
      () =>
        this.processOverdueInstallments().catch((error) =>
          console.error('processOverdueInstallments failed', error),
        ),
      6 * 60 * 60 * 1000,
    );
  }

  onModuleDestroy() {
    clearInterval(this.overdueTimer);
  }

  async processOverdueInstallments() {
    const today = dhakaDayStart();
    // Updating only pending rows makes repeated scheduled checks idempotent.
    const result = await this.prisma.loanInstallment.updateMany({
      where: {
        status: 'pending',
        dueDate: { lt: today },
        loan: { status: 'active' },
      },
      data: { status: 'overdue' },
    });
    return { updated: result.count };
  }

  async create(userId, body, file) {
    const input = this.validateLoanInput(body);
    const upload = this.validateUpload(file);
    if (input.walletId) await this.assertOwnedActiveWallet(userId, input.walletId);

    const { storedName, originalName } = await this.saveUpload(upload);
    let loanId;
    try {
      loanId = await this.prisma.$transaction(async (tx) => {
        const { regularPaymentPaisa, schedule } = calculateLoanSchedule({
          principalPaisa: input.principalPaisa,
          annualInterestRate: input.annualInterestRate,
          termMonths: input.termMonths,
          startDate: input.startDate,
          dueDay: input.dueDay,
        });
        const loan = await tx.loan.create({
          data: {
            userId,
            walletId: input.walletId,
            lenderName: input.lenderName,
            lenderType: input.lenderType,
            loanType: input.loanType,
            principal: moneyString(input.principalPaisa),
            annualInterestRate: input.annualInterestRate.toFixed(3),
            termMonths: input.termMonths,
            startDate: input.startDate,
            dueDay: input.dueDay,
            monthlyPayment: moneyString(regularPaymentPaisa),
            remainingPrincipal: moneyString(input.principalPaisa),
            installments: {
              create: schedule.map((item) => ({
                number: item.number,
                dueDate: item.dueDate,
                principalDue: moneyString(item.principalDuePaisa),
                interestDue: moneyString(item.interestDuePaisa),
                amountDue: moneyString(item.amountDuePaisa),
              })),
            },
          },
        });

        if (input.walletId) {
          const walletUpdated = await tx.wallet.updateMany({
            where: {
              id: input.walletId,
              userId,
              departmentId: null,
              status: 'active',
            },
            data: {
              balance: { increment: moneyString(input.principalPaisa) },
            },
          });
          if (walletUpdated.count !== 1) {
            throw new NotFoundException('Personal wallet not found or inactive');
          }
          const txn = await tx.txn.create({
            data: {
              reference: `LN-${randomUUID()}`,
              type: 'loan_disbursement',
              amount: moneyString(input.principalPaisa),
              status: 'posted',
              destinationWalletId: input.walletId,
              sourceWalletId: null,
              paymentMethod: 'BANK_TRANSFER',
              description: `Loan from ${input.lenderName}`,
              createdBy: userId,
            },
          });
          await tx.loan.update({
            where: { id: loan.id },
            data: { disbursementTxnId: txn.id },
          });
        }

        await tx.loanDocument.create({
          data: {
            loanId: loan.id,
            originalName,
            storedPath: storedName,
            mime: upload.mimetype,
            size: upload.size,
          },
        });

        return loan.id;
      });
    } catch (error) {
      await this.removeStoredFile(storedName);
      throw error;
    }
    return this.getLoan(userId, loanId);
  }

  async list(userId) {
    const today = dhakaDayStart();
    const loans = await this.prisma.loan.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        installments: {
          where: { status: { in: ['pending', 'overdue'] } },
          orderBy: { number: 'asc' },
        },
      },
    });
    return loans.map(({ installments, ...loan }) => {
      const unpaid = installments.filter((item) => item.status !== 'paid');
      const nextDue = unpaid[0] || null;
      return {
        ...this.formatLoan(loan),
        nextDue: nextDue ? this.formatInstallment(nextDue) : null,
        overdueCount: unpaid.filter(
          (item) => item.status === 'overdue' || item.dueDate < today,
        ).length,
      };
    });
  }

  async getDebtSummary(userId) {
    const today = dhakaDayStart();
    const loans = await this.prisma.loan.findMany({
      where: { userId, status: 'active' },
      select: {
        remainingPrincipal: true,
        installments: {
          where: { status: { in: ['pending', 'overdue'] } },
          select: {
            amountDue: true,
            amountPaid: true,
            status: true,
            dueDate: true,
          },
        },
      },
    });
    let totalRemainingPaisa = 0;
    let totalRemainingWithInterestPaisa = 0;
    let overdueCount = 0;
    let overdueAmountPaisa = 0;

    for (const loan of loans) {
      totalRemainingPaisa += toPaisa(loan.remainingPrincipal);
      for (const installment of loan.installments) {
        const unpaidPaisa = Math.max(
          0,
          toPaisa(installment.amountDue) - toPaisa(installment.amountPaid),
        );
        totalRemainingWithInterestPaisa += unpaidPaisa;
        if (installment.status === 'overdue' || installment.dueDate < today) {
          overdueCount++;
          overdueAmountPaisa += unpaidPaisa;
        }
      }
    }

    return {
      totalRemaining: fromPaisa(totalRemainingPaisa),
      totalRemainingWithInterest: fromPaisa(
        totalRemainingWithInterestPaisa,
      ),
      activeCount: loans.length,
      overdueCount,
      overdueAmount: fromPaisa(overdueAmountPaisa),
    };
  }

  async getLoan(userId, id) {
    const loan = await this.prisma.loan.findFirst({
      where: { id, userId },
      include: {
        installments: { orderBy: { number: 'asc' } },
        documents: {
          select: { id: true, originalName: true, mime: true, size: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!loan) throw new NotFoundException('Loan not found');

    const today = dhakaDayStart();
    const now = new Date();
    const soon = new Date(now.getTime() + 7 * DAY_MS);
    const unpaid = loan.installments.filter((item) => item.status !== 'paid');
    const nextDue = unpaid[0] || null;
    const warnings = [];
    for (const installment of unpaid) {
      if (installment.status === 'overdue' || installment.dueDate < today) {
        warnings.push({
          type: 'overdue',
          installmentId: installment.id,
          message: `Installment ${installment.number} is overdue.`,
        });
      } else if (installment.dueDate <= soon) {
        warnings.push({
          type: 'due_soon',
          installmentId: installment.id,
          message: `Installment ${installment.number} is due within 7 days.`,
        });
      }
    }

    return {
      ...this.formatLoan(loan),
      installments: loan.installments.map((item) =>
        this.formatInstallment(item),
      ),
      nextDue: nextDue ? this.formatInstallment(nextDue) : null,
      warnings,
      documents: loan.documents,
    };
  }

  async addDocument(userId, loanId, file) {
    await this.assertOwnedLoan(userId, loanId);
    const upload = this.validateUpload(file);
    const { storedName, originalName } = await this.saveUpload(upload);
    try {
      return await this.prisma.loanDocument.create({
        data: {
          loanId,
          originalName,
          storedPath: storedName,
          mime: upload.mimetype,
          size: upload.size,
        },
        select: {
          id: true,
          originalName: true,
          mime: true,
          size: true,
          createdAt: true,
        },
      });
    } catch (error) {
      await this.removeStoredFile(storedName);
      throw error;
    }
  }

  async getDocument(userId, loanId, documentId) {
    const document = await this.prisma.loanDocument.findFirst({
      where: {
        id: documentId,
        loanId,
        loan: { userId },
      },
    });
    if (!document) throw new NotFoundException('Loan document not found');

    try {
      return {
        buffer: await readFile(this.resolveStoredPath(document.storedPath)),
        mime: document.mime,
        originalName: document.originalName,
      };
    } catch (error) {
      if (error.code === 'ENOENT') {
        throw new NotFoundException('Loan document file not found');
      }
      throw error;
    }
  }

  async payInstallment(userId, loanId, installmentId, walletId) {
    return this.prisma.$transaction(async (tx) => {
      const loan = await tx.loan.findFirst({
        where: { id: loanId, userId },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status !== 'active') {
        throw new BadRequestException('Loan is not active');
      }

      const requested = await tx.loanInstallment.findFirst({
        where: { id: installmentId, loanId },
      });
      if (!requested) throw new NotFoundException('Installment not found');
      if (requested.status === 'paid') {
        throw new ConflictException('Installment has already been paid');
      }

      const oldest = await tx.loanInstallment.findFirst({
        where: { loanId, status: { in: ['pending', 'overdue'] } },
        orderBy: { number: 'asc' },
      });
      // Requiring the earliest unpaid row prevents installments being skipped.
      if (!oldest || oldest.id !== requested.id) {
        throw new BadRequestException(
          'Only the oldest unpaid installment can be paid',
        );
      }

      const selectedWalletId =
        walletId ||
        (
          await tx.wallet.findFirst({
            where: { userId, departmentId: null },
            select: { id: true },
          })
        )?.id;
      if (!selectedWalletId) {
        throw new NotFoundException('Personal wallet not found');
      }
      const wallet = await tx.wallet.findFirst({
        where: {
          id: selectedWalletId,
          userId,
          departmentId: null,
          status: 'active',
        },
        select: { id: true },
      });
      if (!wallet) {
        throw new NotFoundException('Active personal wallet not found');
      }

      if (toPaisa(requested.amountPaid) !== 0) {
        throw new ConflictException(
          'Partially paid installments cannot be paid again',
        );
      }
      const amountPaisa = toPaisa(requested.amountDue);
      if (!amountPaisa) throw new BadRequestException('Installment amount is invalid');
      const amount = moneyString(amountPaisa);
      const balanceUpdated = await tx.wallet.updateMany({
        where: {
          id: wallet.id,
          userId,
          departmentId: null,
          status: 'active',
          balance: { gte: amount },
        },
        data: { balance: { decrement: amount } },
      });
      if (balanceUpdated.count !== 1) {
        throw new BadRequestException('Insufficient wallet balance');
      }

      const txn = await tx.txn.create({
        data: {
          reference: `LN-${randomUUID()}`,
          type: 'loan_repayment',
          amount,
          status: 'posted',
          sourceWalletId: wallet.id,
          paymentMethod: 'WALLET',
          description: `Loan repayment to ${loan.lenderName}`,
          createdBy: userId,
        },
      });
      const markedPaid = await tx.loanInstallment.updateMany({
        where: { id: requested.id, status: { not: 'paid' } },
        data: {
          amountPaid: amount,
          status: 'paid',
          paidAt: new Date(),
          paymentTxnId: txn.id,
        },
      });
      if (markedPaid.count !== 1) {
        throw new ConflictException('Installment has already been paid');
      }

      await tx.loanPayment.create({
        data: {
          loanId,
          installmentId: requested.id,
          walletId: wallet.id,
          txnId: txn.id,
          amount,
        },
      });

      const principalDuePaisa = toPaisa(requested.principalDue);
      const remainingInstallments = await tx.loanInstallment.count({
        where: { loanId, status: { not: 'paid' } },
      });
      const loanUpdated = await tx.loan.updateMany({
        where: {
          id: loanId,
          status: 'active',
          remainingPrincipal: { gte: moneyString(principalDuePaisa) },
        },
        data: {
          remainingPrincipal: { decrement: moneyString(principalDuePaisa) },
          status: remainingInstallments === 0 ? 'paid_off' : 'active',
        },
      });
      if (loanUpdated.count !== 1) {
        throw new ConflictException('Loan balance changed; retry the payment');
      }

      return {
        installmentId: requested.id,
        status: 'paid',
        amount: fromPaisa(amountPaisa),
        transactionId: txn.id,
      };
    });
  }

  async assertOwnedActiveWallet(userId, walletId) {
    const wallet = await this.prisma.wallet.findFirst({
      where: {
        id: walletId,
        userId,
        departmentId: null,
        status: 'active',
      },
      select: { id: true },
    });
    if (!wallet) {
      throw new NotFoundException('Active personal wallet not found');
    }
  }

  async assertOwnedLoan(userId, loanId) {
    const loan = await this.prisma.loan.findFirst({
      where: { id: loanId, userId },
      select: { id: true },
    });
    if (!loan) throw new NotFoundException('Loan not found');
  }

  validateLoanInput(body) {
    const lenderName = String(body?.lenderName || '').trim();
    const lenderType = String(body?.lenderType || '');
    const loanType = String(body?.loanType || '');
    const principalText = String(body?.principal || '').trim();
    const rateText = String(body?.annualInterestRate ?? '').trim();
    const termText = String(body?.termMonths || '').trim();
    const dueDayText = String(body?.dueDay || '').trim();
    const startDate = new Date(body?.startDate);
    if (!lenderName) throw new BadRequestException('lenderName is required');
    if (!LENDER_TYPES.includes(lenderType)) {
      throw new BadRequestException('lenderType is invalid');
    }
    if (!LOAN_TYPES.includes(loanType)) {
      throw new BadRequestException('loanType is invalid');
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(principalText)) {
      throw new BadRequestException('principal must be a positive amount');
    }
    const principalPaisa = toPaisa(principalText);
    if (principalPaisa <= 0) {
      throw new BadRequestException('principal must be a positive amount');
    }
    if (!/^\d+(?:\.\d{1,3})?$/.test(rateText)) {
      throw new BadRequestException(
        'annualInterestRate must be a non-negative percentage',
      );
    }
    const annualInterestRate = Number(rateText);
    if (!Number.isFinite(annualInterestRate) || annualInterestRate > 999.999) {
      throw new BadRequestException('annualInterestRate is out of range');
    }
    const termMonths = Number(termText);
    if (!/^\d+$/.test(termText) || termMonths < 1 || termMonths > 480) {
      throw new BadRequestException('termMonths must be between 1 and 480');
    }
    const dueDay = Number(dueDayText);
    if (!/^\d+$/.test(dueDayText) || dueDay < 1 || dueDay > 31) {
      throw new BadRequestException('dueDay must be between 1 and 31');
    }
    if (!Number.isFinite(startDate.getTime())) {
      throw new BadRequestException('startDate is invalid');
    }
    return {
      lenderName,
      lenderType,
      loanType,
      principalPaisa,
      annualInterestRate,
      termMonths,
      dueDay,
      startDate,
      walletId: body.walletId ? String(body.walletId) : null,
    };
  }

  validateUpload(file) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('A proof document is required');
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('Document must be 10 MB or smaller');
    }
    const extension = path
      .extname(String(file.originalname || '').toLowerCase())
      .toLowerCase();
    const allowedExtensions = MIME_EXTENSIONS.get(file.mimetype);
    if (!allowedExtensions?.includes(extension)) {
      throw new BadRequestException('Document must be a PDF, JPG, or PNG');
    }
    const originalName = path.posix
      .basename(String(file.originalname).replace(/\\/g, '/'))
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .slice(0, 255);
    if (!originalName) {
      throw new BadRequestException('Document filename is invalid');
    }
    return { ...file, originalname: originalName };
  }

  async saveUpload(file) {
    await mkdir(this.uploadDirectory, { recursive: true });
    const extension = path.extname(file.originalname).toLowerCase();
    const storedName = `${randomUUID()}${extension}`;
    await writeFile(this.resolveStoredPath(storedName), file.buffer, {
      flag: 'wx',
    });
    return { storedName, originalName: file.originalname };
  }

  resolveStoredPath(storedName) {
    const basename = path.basename(storedName);
    if (basename !== storedName) {
      throw new BadRequestException('Invalid stored document path');
    }
    return path.join(this.uploadDirectory, basename);
  }

  async removeStoredFile(storedName) {
    try {
      await unlink(this.resolveStoredPath(storedName));
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error('Failed to remove loan document after database error', error);
      }
    }
  }

  formatLoan(loan) {
    return {
      ...loan,
      principal: moneyNumber(loan.principal),
      annualInterestRate: Number(loan.annualInterestRate),
      monthlyPayment: moneyNumber(loan.monthlyPayment),
      remainingPrincipal: moneyNumber(loan.remainingPrincipal),
    };
  }

  formatInstallment(installment) {
    return {
      ...installment,
      principalDue: moneyNumber(installment.principalDue),
      interestDue: moneyNumber(installment.interestDue),
      amountDue: moneyNumber(installment.amountDue),
      amountPaid: moneyNumber(installment.amountPaid),
    };
  }
}
