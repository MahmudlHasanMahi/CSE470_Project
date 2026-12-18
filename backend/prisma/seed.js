const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('Starting database seed...');

  // 1. Roles
  const managerRole = await prisma.role.upsert({
    where: { name: 'manager' },
    update: {
      permissions: [
        'wallet:read',
        'transaction:create',
        'transaction:read',
        'transaction:approve',
        'ledger:read:department',
      ],
    },
    create: {
      name: 'manager',
      permissions: [
        'wallet:read',
        'transaction:create',
        'transaction:read',
        'transaction:approve',
        'ledger:read:department',
      ],
    },
  });

  await prisma.role.upsert({
    where: { name: 'org_admin' },
    update: {
      permissions: [
        'wallet:read',
        'transaction:create',
        'transaction:read',
        'transaction:approve',
        'ledger:read:organization',
      ],
    },
    create: {
      name: 'org_admin',
      permissions: [
        'wallet:read',
        'transaction:create',
        'transaction:read',
        'transaction:approve',
        'ledger:read:organization',
      ],
    },
  });

  const employeeRole = await prisma.role.upsert({
    where: { name: 'employee' },
    update: {
      permissions: ['wallet:read', 'transaction:create'],
    },
    create: {
      name: 'employee',
      permissions: ['wallet:read', 'transaction:create'],
    },
  });

  // 2. Users
  const passwordHash = await bcrypt.hash('password123', 12);

  const manager = await prisma.user.upsert({
    where: { email: 'manager@example.com' },
    update: {
      name: 'John Manager',
      roleId: managerRole.id,
    },
    create: {
      name: 'John Manager',
      email: 'manager@example.com',
      roleId: managerRole.id,
    },
  });

  const employee = await prisma.user.upsert({
    where: { email: 'employee@example.com' },
    update: {
      name: 'Sarah Employee',
      roleId: employeeRole.id,
    },
    create: {
      name: 'Sarah Employee',
      email: 'employee@example.com',
      roleId: employeeRole.id,
    },
  });

  const rafi = await prisma.user.upsert({
    where: { email: 'rafi@example.com' },
    update: { name: 'Rafi Ahmed', roleId: employeeRole.id },
    create: {
      name: 'Rafi Ahmed',
      email: 'rafi@example.com',
      roleId: employeeRole.id,
    },
  });

  const nadia = await prisma.user.upsert({
    where: { email: 'nadia@example.com' },
    update: { name: 'Nadia Rahman', roleId: employeeRole.id },
    create: {
      name: 'Nadia Rahman',
      email: 'nadia@example.com',
      roleId: employeeRole.id,
    },
  });

  const michael = await prisma.user.upsert({
    where: { email: 'michael@example.com' },
    update: { name: 'Michael Chen', roleId: employeeRole.id },
    create: {
      name: 'Michael Chen',
      email: 'michael@example.com',
      roleId: employeeRole.id,
    },
  });

  const demoUsers = [manager, employee, rafi, nadia, michael];
  for (const user of demoUsers) {
    await prisma.passwordCredential.upsert({
      where: { userId: user.id },
      update: { passwordHash },
      create: {
        userId: user.id,
        passwordHash,
      },
    });
  }

  // 3. Department
  const department = await prisma.department.upsert({
    where: { name: 'Engineering' },
    update: {
      managerId: manager.id,
    },
    create: {
      name: 'Engineering',
      managerId: manager.id,
    },
  });

  await prisma.user.update({
    where: { id: manager.id },
    data: { departmentId: department.id },
  });

  await prisma.user.update({
    where: { id: employee.id },
    data: { departmentId: department.id },
  });
  for (const user of [rafi, nadia, michael]) {
    await prisma.user.update({
      where: { id: user.id },
      data: { departmentId: department.id },
    });
  }

  // 4. Wallets
  const departmentWallet = await prisma.wallet.upsert({
    where: { departmentId: department.id },
    update: {
      name: 'Engineering Wallet',
      balance: 100000,
      currency: 'BDT',
      status: 'active',
    },
    create: {
      name: 'Engineering Wallet',
      type: 'Department',
      departmentId: department.id,
      balance: 100000,
      currency: 'BDT',
    },
  });

  const managerWallet = await prisma.wallet.upsert({
    where: { userId: manager.id },
    update: {
      name: "John's Personal Wallet",
      balance: 25000,
      currency: 'BDT',
      status: 'active',
    },
    create: {
      name: "John's Personal Wallet",
      type: 'Personal',
      userId: manager.id,
      balance: 25000,
      currency: 'BDT',
    },
  });

  const employeeWallet = await prisma.wallet.upsert({
    where: { userId: employee.id },
    update: {
      name: "Sarah's Personal Wallet",
      balance: 12000,
      currency: 'BDT',
      status: 'active',
    },
    create: {
      name: "Sarah's Personal Wallet",
      type: 'Personal',
      userId: employee.id,
      balance: 12000,
      currency: 'BDT',
    },
  });

  async function personalWallet(user, name, balance) {
    return prisma.wallet.upsert({
      where: { userId: user.id },
      update: {
        name,
        balance,
        currency: 'BDT',
        status: 'active',
      },
      create: {
        name,
        type: 'Personal',
        userId: user.id,
        balance,
        currency: 'BDT',
      },
    });
  }

  const rafiWallet = await personalWallet(rafi, "Rafi's Personal Wallet", 8000);
  const nadiaWallet = await personalWallet(
    nadia,
    "Nadia's Personal Wallet",
    12000,
  );
  const michaelWallet = await personalWallet(
    michael,
    "Michael's Personal Wallet",
    6000,
  );

  const categorySeeds = [
    { name: 'Food', color: '#7743DB' },
    { name: 'Housing', color: '#2E7D32' },
    { name: 'Transportation', color: '#0288D1' },
    { name: 'Utilities', color: '#ED6C02' },
    { name: 'Healthcare', color: '#D32F2F' },
    { name: 'Entertainment', color: '#9C27B0' },
  ];
  const categories = {};
  for (const category of categorySeeds) {
    categories[category.name] = await prisma.category.upsert({
      where: {
        userId_name_type: {
          userId: employee.id,
          name: category.name,
          type: 'expense',
        },
      },
      update: { color: category.color },
      create: {
        userId: employee.id,
        name: category.name,
        type: 'expense',
        color: category.color,
      },
    });
  }

  // 5. Department wallet memberships
  const memberships = [
    {
      walletId: departmentWallet.id,
      userId: manager.id,
      canSpend: true,
      perTransactionLimit: 50000,
      dailyLimit: 100000,
      monthlyLimit: 500000,
    },
    {
      walletId: departmentWallet.id,
      userId: employee.id,
      canSpend: true,
      perTransactionLimit: 10000,
      dailyLimit: 20000,
      monthlyLimit: 100000,
    },
  ];

  for (const member of memberships) {
    await prisma.walletMember.upsert({
      where: {
        walletId_userId: {
          walletId: member.walletId,
          userId: member.userId,
        },
      },
      update: {
        canSpend: member.canSpend,
        perTransactionLimit: member.perTransactionLimit,
        dailyLimit: member.dailyLimit,
        monthlyLimit: member.monthlyLimit,
        status: 'active',
      },
      create: member,
    });
  }

  // 6. NEW: External accounts
  // ExternalAccount has no unique field except id, so we look it up by
  // owner + label first and only create it if it does not exist yet.
  // Look up by wallet + label; update if found, create if not.
  async function externalAccount(where, data) {
    const found = await prisma.externalAccount.findFirst({ where });
    if (found)
      return prisma.externalAccount.update({ where: { id: found.id }, data });
    return prisma.externalAccount.create({ data });
  }

  const supplierAccount = await externalAccount(
    { walletId: departmentWallet.id, label: 'Office Supplier Ltd' },
    {
      walletId: departmentWallet.id,
      label: 'Office Supplier Ltd',
      method: 'bank',
      providerName: 'BRAC Bank',
      accountHolder: 'Office Supplier Ltd',
      accountLast4: '4821',
      status: 'active',
    },
  );

  const companyBankAccount = await externalAccount(
    { walletId: departmentWallet.id, label: 'Company Bank Account' },
    {
      walletId: departmentWallet.id,
      label: 'Company Bank Account',
      method: 'bank',
      providerName: 'City Bank',
      accountHolder: 'Engineering Dept',
      accountLast4: '7305',
      status: 'active',
    },
  );

  const employeeBkash = await externalAccount(
    { walletId: employeeWallet.id, label: 'My bKash' },
    {
      walletId: employeeWallet.id,
      label: 'My bKash',
      method: 'mobile_wallet',
      providerName: 'bKash',
      accountHolder: 'Sarah Employee',
      accountLast4: '0192',
      status: 'active',
    },
  );

  // 7. Transaction helper (one object, so the order of values cannot be mixed up)
  const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  function transaction({
    reference,
    type,
    amount,
    status,
    categoryId = null,
    sourceWalletId = null,
    destinationWalletId = null,
    externalAccountId = null,
    description,
    createdBy,
    days,
    occurredAt,
  }) {
    return {
      reference,
      type,
      categoryId,
      amount,
      status,
      sourceWalletId,
      destinationWalletId,
      externalAccountId,
      description,
      createdBy,
      occurredAt: occurredAt || daysAgo(days),
    };
  }

  // 8. Sample transactions
  // type rules:
  //   expense  = source wallet only
  //   deposit  = destination wallet only
  //   transfer = source + destination wallet
  //   payout   = source wallet + external account
  //   payin    = destination wallet + external account
  const transactions = [
    // ---------- Employee personal wallet expenses ----------
    transaction({
      reference: 'SEED-E-001',
      type: 'expense',
      amount: 600,
      status: 'completed',
      sourceWalletId: employeeWallet.id,
      description: 'Lunch payment',
      createdBy: employee.id,
      days: 23,
    }),
    transaction({
      reference: 'SEED-E-002',
      type: 'expense',
      amount: 1200,
      status: 'completed',
      sourceWalletId: employeeWallet.id,
      description: 'Internet bill',
      createdBy: employee.id,
      days: 18,
    }),
    transaction({
      reference: 'SEED-E-003',
      type: 'expense',
      amount: 500,
      status: 'completed',
      sourceWalletId: employeeWallet.id,
      description: 'Transportation',
      createdBy: employee.id,
      days: 5,
    }),
    transaction({
      reference: 'SEED-E-004',
      type: 'expense',
      amount: 1000,
      status: 'pending',
      sourceWalletId: employeeWallet.id,
      description: 'Shopping payment',
      createdBy: employee.id,
      days: 1,
    }),

    // ---------- Employee top-up (destination wallet only) ----------
    transaction({
      reference: 'SEED-E-005',
      type: 'deposit',
      amount: 4000,
      status: 'completed',
      destinationWalletId: employeeWallet.id,
      description: 'Monthly allowance',
      createdBy: manager.id,
      days: 26,
    }),

    // ---------- Department wallet funding (destination wallet only) ----------
    transaction({
      reference: 'SEED-D-001',
      type: 'deposit',
      amount: 50000,
      status: 'completed',
      destinationWalletId: departmentWallet.id,
      description: 'Monthly department budget',
      createdBy: manager.id,
      days: 28,
    }),

    // ---------- Department wallet expenses ----------
    transaction({
      reference: 'SEED-D-003',
      type: 'expense',
      amount: 4500,
      status: 'completed',
      sourceWalletId: departmentWallet.id,
      description: 'Office equipment',
      createdBy: employee.id,
      days: 24,
    }),
    transaction({
      reference: 'SEED-D-004',
      type: 'expense',
      amount: 12000,
      status: 'completed',
      sourceWalletId: departmentWallet.id,
      description: 'Software subscriptions',
      createdBy: manager.id,
      days: 20,
    }),
    transaction({
      reference: 'SEED-D-005',
      type: 'expense',
      amount: 3500,
      status: 'completed',
      sourceWalletId: departmentWallet.id,
      description: 'Office supplies',
      createdBy: employee.id,
      days: 13,
    }),
    transaction({
      reference: 'SEED-D-006',
      type: 'expense',
      amount: 2000,
      status: 'completed',
      sourceWalletId: departmentWallet.id,
      description: 'Team lunch',
      createdBy: employee.id,
      days: 8,
    }),
    transaction({
      reference: 'SEED-D-007',
      type: 'expense',
      amount: 8000,
      status: 'pending',
      sourceWalletId: departmentWallet.id,
      description: 'New monitor purchase',
      createdBy: employee.id,
      days: 3,
    }),

    // ---------- Transfers: Department -> Employee ----------
    transaction({
      reference: 'SEED-T-001',
      type: 'transfer',
      amount: 3000,
      status: 'completed',
      sourceWalletId: departmentWallet.id,
      destinationWalletId: employeeWallet.id,
      description: 'Employee reimbursement',
      createdBy: manager.id,
      days: 17,
    }),
    transaction({
      reference: 'SEED-T-002',
      type: 'transfer',
      amount: 1500,
      status: 'completed',
      sourceWalletId: departmentWallet.id,
      destinationWalletId: employeeWallet.id,
      description: 'Travel allowance',
      createdBy: manager.id,
      days: 7,
    }),
    transaction({
      reference: 'SEED-T-003',
      type: 'transfer',
      amount: 2000,
      status: 'pending',
      sourceWalletId: departmentWallet.id,
      destinationWalletId: employeeWallet.id,
      description: 'Pending employee reimbursement',
      createdBy: manager.id,
      days: 2,
    }),

    // ---------- Transfers: Employee -> Department ----------
    transaction({
      reference: 'SEED-T-004',
      type: 'transfer',
      amount: 1000,
      status: 'completed',
      sourceWalletId: employeeWallet.id,
      destinationWalletId: departmentWallet.id,
      description: 'Returned unused advance',
      createdBy: employee.id,
      days: 4,
    }),

    // ---------- NEW: Payouts (wallet -> external account) ----------
    transaction({
      reference: 'SEED-P-001',
      type: 'payout',
      amount: 15000,
      status: 'completed',
      sourceWalletId: departmentWallet.id,
      externalAccountId: supplierAccount.id,
      description: 'Supplier invoice payment',
      createdBy: manager.id,
      days: 14,
    }),
    transaction({
      reference: 'SEED-P-002',
      type: 'payout',
      amount: 6000,
      status: 'pending',
      sourceWalletId: departmentWallet.id,
      externalAccountId: supplierAccount.id,
      description: 'Supplier advance payment',
      createdBy: employee.id,
      days: 2,
    }),
    transaction({
      reference: 'SEED-P-003',
      type: 'payout',
      amount: 2500,
      status: 'completed',
      sourceWalletId: employeeWallet.id,
      externalAccountId: employeeBkash.id,
      description: 'Cash out to bKash',
      createdBy: employee.id,
      days: 10,
    }),
    transaction({
      reference: 'SEED-P-004',
      type: 'payout',
      amount: 1800,
      status: 'failed',
      sourceWalletId: employeeWallet.id,
      externalAccountId: employeeBkash.id,
      description: 'Cash out to bKash (provider declined)',
      createdBy: employee.id,
      days: 6,
    }),

    // ---------- NEW: Payins (external account -> wallet) ----------
    transaction({
      reference: 'SEED-I-001',
      type: 'payin',
      amount: 25000,
      status: 'completed',
      destinationWalletId: departmentWallet.id,
      externalAccountId: companyBankAccount.id,
      description: 'Additional department funding from bank',
      createdBy: manager.id,
      days: 16,
    }),
    transaction({
      reference: 'SEED-I-002',
      type: 'payin',
      amount: 2000,
      status: 'completed',
      destinationWalletId: employeeWallet.id,
      externalAccountId: employeeBkash.id,
      description: 'Freelance income from bKash',
      createdBy: employee.id,
      days: 12,
    }),
    transaction({
      reference: 'SEED-I-003',
      type: 'payin',
      amount: 3000,
      status: 'pending',
      destinationWalletId: employeeWallet.id,
      externalAccountId: employeeBkash.id,
      description: 'Top-up from bKash (waiting for confirmation)',
      createdBy: employee.id,
      days: 1,
    }),
  ];

  for (const txn of transactions) {
    const { reference, ...data } = txn;

    await prisma.txn.upsert({
      where: { reference },
      update: data,
      create: txn,
    });
  }

  const dhakaOffsetMs = 6 * 60 * 60 * 1000;
  const nowInDhaka = new Date(Date.now() + dhakaOffsetMs);
  const todayInDhaka = new Date(
    Date.UTC(
      nowInDhaka.getUTCFullYear(),
      nowInDhaka.getUTCMonth(),
      nowInDhaka.getUTCDate(),
    ) - dhakaOffsetMs,
  );
  const currentDhakaDay = nowInDhaka.getUTCDate();

  function dateInDhakaMonth(monthOffset, day, hour = 0) {
    const firstOfMonth = new Date(
      Date.UTC(
        nowInDhaka.getUTCFullYear(),
        nowInDhaka.getUTCMonth() + monthOffset,
        1,
      ),
    );
    const daysInMonth = new Date(
      Date.UTC(
        firstOfMonth.getUTCFullYear(),
        firstOfMonth.getUTCMonth() + 1,
        0,
      ),
    ).getUTCDate();
    return new Date(
      Date.UTC(
        firstOfMonth.getUTCFullYear(),
        firstOfMonth.getUTCMonth(),
        Math.min(day, daysInMonth),
        hour,
      ) - dhakaOffsetMs,
    );
  }

  function dhakaMonthKey(monthOffset) {
    const monthStart = new Date(
      Date.UTC(
        nowInDhaka.getUTCFullYear(),
        nowInDhaka.getUTCMonth() + monthOffset,
        1,
      ),
    );
    const month = String(monthStart.getUTCMonth() + 1).padStart(2, '0');
    return `${monthStart.getUTCFullYear()}-${month}`;
  }

  const monthlyExpenses = [
    {
      offset: -4,
      amounts: {
        Food: 8200,
        Housing: 15000,
        Transportation: 2400,
        Utilities: 3000,
        Healthcare: 1000,
      },
    },
    {
      offset: -3,
      amounts: {
        Food: 9000,
        Housing: 15000,
        Transportation: 2700,
        Utilities: 3300,
        Healthcare: 1200,
      },
    },
    {
      offset: -2,
      amounts: {
        Food: 10000,
        Housing: 15000,
        Transportation: 3500,
        Utilities: 3500,
        Entertainment: 1600,
      },
    },
    {
      offset: -1,
      amounts: {
        Food: 11000,
        Housing: 15000,
        Transportation: 3000,
        Utilities: 3800,
        Healthcare: 1200,
      },
    },
    {
      offset: 0,
      amounts: {
        Food: 13500,
        Housing: 15000,
        Transportation: 4000,
        Utilities: 4000,
        Entertainment: 1800,
      },
    },
  ];

  const demoTransactions = [];
  for (const month of monthlyExpenses) {
    demoTransactions.push(
      transaction({
        reference: `SEED-DEMO-SALARY-${dhakaMonthKey(month.offset)}`,
        type: 'transfer',
        amount: 60000,
        status: 'posted',
        sourceWalletId: departmentWallet.id,
        destinationWalletId: employeeWallet.id,
        description: 'Monthly Engineering salary',
        createdBy: manager.id,
        occurredAt: dateInDhakaMonth(month.offset, 1, 9),
      }),
    );

    let expenseIndex = 0;
    for (const [categoryName, amount] of Object.entries(month.amounts)) {
      const requestedDay = [3, 6, 9, 12, 15][expenseIndex];
      const occurredAt =
        month.offset === 0
          ? dateInDhakaMonth(0, Math.min(requestedDay, currentDhakaDay), 12)
          : dateInDhakaMonth(month.offset, requestedDay, 12);
      demoTransactions.push(
        transaction({
          reference: `SEED-DEMO-EXPENSE-${dhakaMonthKey(month.offset)}-${categoryName.toUpperCase()}`,
          type: 'expense',
          amount,
          status: 'posted',
          categoryId: categories[categoryName].id,
          sourceWalletId: employeeWallet.id,
          description: `${categoryName} spending`,
          createdBy: employee.id,
          occurredAt,
        }),
      );
      expenseIndex += 1;
    }
  }

  for (const txn of demoTransactions) {
    const { reference, ...data } = txn;
    await prisma.txn.upsert({
      where: { reference },
      update: data,
      create: txn,
    });
  }

  async function seedBudget(month, limits) {
    const budget = await prisma.budget.upsert({
      where: {
        userId_month: { userId: employee.id, month },
      },
      update: {},
      create: { userId: employee.id, month },
    });
    for (const [categoryName, limitAmount] of Object.entries(limits)) {
      await prisma.budgetItem.upsert({
        where: {
          budgetId_categoryId: {
            budgetId: budget.id,
            categoryId: categories[categoryName].id,
          },
        },
        update: { limitAmount },
        create: {
          budgetId: budget.id,
          categoryId: categories[categoryName].id,
          limitAmount,
        },
      });
    }
  }

  await seedBudget(dhakaMonthKey(-1), {
    Food: 10000,
    Housing: 14000,
    Transportation: 3500,
  });
  await seedBudget(dhakaMonthKey(0), {
    Food: 12000,
    Housing: 16000,
    Transportation: 3000,
  });

  function calculateSeedSchedule({
    principal,
    annualInterestRate,
    termMonths,
    startMonthOffset,
    dueDay,
  }) {
    const principalPaisa = Math.round(principal * 100);
    const monthlyRate = annualInterestRate / 100 / 12;
    const regularPaymentPaisa = Math.round(
      monthlyRate === 0
        ? principalPaisa / termMonths
        : (principalPaisa * monthlyRate) /
            (1 - (1 + monthlyRate) ** -termMonths),
    );
    let remainingPaisa = principalPaisa;
    const schedule = [];

    for (let index = 0; index < termMonths; index += 1) {
      const interestDuePaisa = Math.round(remainingPaisa * monthlyRate);
      const principalDuePaisa =
        index === termMonths - 1
          ? remainingPaisa
          : Math.min(
              remainingPaisa,
              Math.max(regularPaymentPaisa - interestDuePaisa, 0),
            );
      schedule.push({
        number: index + 1,
        dueDate: dateInDhakaMonth(
          startMonthOffset + index + 1,
          dueDay,
        ),
        principalDuePaisa,
        interestDuePaisa,
        amountDuePaisa: principalDuePaisa + interestDuePaisa,
      });
      remainingPaisa -= principalDuePaisa;
    }

    return { principalPaisa, regularPaymentPaisa, schedule };
  }

  const firstLoanConfig = {
    id: 'a5299bd8-5cc1-4f3d-b8bd-9fe72f010101',
    lenderName: 'Demo City Bank',
    lenderType: 'bank',
    loanType: 'personal',
    principal: 100000,
    annualInterestRate: 12,
    termMonths: 12,
    startMonthOffset: -4,
    startDay: 1,
    dueDay: 1,
    paidInstallments: 3,
  };
  const secondLoanConfig = {
    id: 'a5299bd8-5cc1-4f3d-b8bd-9fe72f010102',
    lenderName: 'Demo Education Finance',
    lenderType: 'other',
    loanType: 'education',
    principal: 200000,
    annualInterestRate: 9,
    termMonths: 24,
    startMonthOffset: -1,
    startDay: 15,
    dueDay: Math.min(currentDhakaDay + 5, 28),
    paidInstallments: 0,
  };

  async function seedLoan(config, loanNumber) {
    const startDate = dateInDhakaMonth(
      config.startMonthOffset,
      config.startDay,
    );
    const { principalPaisa, regularPaymentPaisa, schedule } =
      calculateSeedSchedule({
        principal: config.principal,
        annualInterestRate: config.annualInterestRate,
        termMonths: config.termMonths,
        startMonthOffset: config.startMonthOffset,
        dueDay: config.dueDay,
      });
    const remainingPrincipalPaisa = schedule
      .slice(0, config.paidInstallments)
      .reduce(
        (remaining, installment) =>
          remaining - installment.principalDuePaisa,
        principalPaisa,
      );
    const loanData = {
      userId: employee.id,
      walletId: null,
      lenderName: config.lenderName,
      lenderType: config.lenderType,
      loanType: config.loanType,
      principal: (principalPaisa / 100).toFixed(2),
      annualInterestRate: config.annualInterestRate.toFixed(3),
      termMonths: config.termMonths,
      startDate,
      dueDay: config.dueDay,
      monthlyPayment: (regularPaymentPaisa / 100).toFixed(2),
      remainingPrincipal: (remainingPrincipalPaisa / 100).toFixed(2),
      status: 'active',
      disbursementTxnId: null,
    };
    const loan = await prisma.loan.upsert({
      where: { id: config.id },
      update: loanData,
      create: { id: config.id, ...loanData },
    });

    for (const installment of schedule) {
      const isPaid = installment.number <= config.paidInstallments;
      const installmentIsOverdue =
        !isPaid && installment.dueDate < todayInDhaka;
      let paymentTxnId = null;
      let paidAt = null;
      const amountDue = (installment.amountDuePaisa / 100).toFixed(2);

      if (isPaid) {
        paidAt = installment.dueDate;
        const txnReference = `SEED-DEMO-LOAN-${loanNumber}-PAY-${String(installment.number).padStart(2, '0')}`;
        const paymentTxn = await prisma.txn.upsert({
          where: { reference: txnReference },
          update: {
            type: 'loan_repayment',
            categoryId: null,
            amount: amountDue,
            status: 'posted',
            paymentMethod: 'WALLET',
            sourceWalletId: employeeWallet.id,
            destinationWalletId: null,
            externalAccountId: null,
            description: `${config.lenderName} installment ${installment.number}`,
            createdBy: employee.id,
            occurredAt: paidAt,
          },
          create: {
            reference: txnReference,
            type: 'loan_repayment',
            amount: amountDue,
            status: 'posted',
            paymentMethod: 'WALLET',
            sourceWalletId: employeeWallet.id,
            description: `${config.lenderName} installment ${installment.number}`,
            createdBy: employee.id,
            occurredAt: paidAt,
          },
        });
        paymentTxnId = paymentTxn.id;
      }

      const installmentData = {
        loanId: loan.id,
        number: installment.number,
        dueDate: installment.dueDate,
        principalDue: (installment.principalDuePaisa / 100).toFixed(2),
        interestDue: (installment.interestDuePaisa / 100).toFixed(2),
        amountDue,
        amountPaid: isPaid ? amountDue : '0.00',
        status: isPaid ? 'paid' : installmentIsOverdue ? 'overdue' : 'pending',
        paidAt,
        paymentTxnId,
      };
      const storedInstallment = await prisma.loanInstallment.upsert({
        where: {
          loanId_number: { loanId: loan.id, number: installment.number },
        },
        update: installmentData,
        create: installmentData,
      });

      if (isPaid) {
        await prisma.loanPayment.upsert({
          where: { installmentId: storedInstallment.id },
          update: {
            loanId: loan.id,
            walletId: employeeWallet.id,
            txnId: paymentTxnId,
            amount: amountDue,
            paidAt,
          },
          create: {
            loanId: loan.id,
            installmentId: storedInstallment.id,
            walletId: employeeWallet.id,
            txnId: paymentTxnId,
            amount: amountDue,
            paidAt,
          },
        });
      }
    }
  }

  await seedLoan(firstLoanConfig, 1);
  await seedLoan(secondLoanConfig, 2);

  async function seedSharedExpense({
    id,
    paidById,
    title,
    totalAmount,
    participants,
    dateOffset,
    expenseDay,
  }) {
    await prisma.sharedExpense.upsert({
      where: { id },
      update: {
        paidById,
        title,
        totalAmount,
        splitMethod: 'equal',
        expenseDate: dateInDhakaMonth(dateOffset, expenseDay),
      },
      create: {
        id,
        paidById,
        title,
        totalAmount,
        splitMethod: 'equal',
        expenseDate: dateInDhakaMonth(dateOffset, expenseDay),
      },
    });
    const share = totalAmount / (participants.length + 1);
    for (let index = 0; index < participants.length; index += 1) {
      const participant = participants[index];
      const entryId = `b5299bd8-5cc1-4f3d-b8bd-${String(sharedExpenseEntryId++).padStart(12, '0')}`;
      await prisma.iouEntry.upsert({
        where: { id: entryId },
        update: {
          creditorId: paidById,
          debtorId: participant.id,
          amount: share.toFixed(2),
          kind: 'shared_expense',
          sharedExpenseId: id,
          description: title,
          status: 'open',
          createdBy: paidById,
        },
        create: {
          id: entryId,
          creditorId: paidById,
          debtorId: participant.id,
          amount: share.toFixed(2),
          kind: 'shared_expense',
          sharedExpenseId: id,
          description: title,
          createdBy: paidById,
        },
      });
    }
  }

  let sharedExpenseEntryId = 1;
  const lunchId = 'c5299bd8-5cc1-4f3d-b8bd-9fe72f010101';
  const rafiDinnerId = 'c5299bd8-5cc1-4f3d-b8bd-9fe72f010102';
  const nadiaDinnerId = 'c5299bd8-5cc1-4f3d-b8bd-9fe72f010103';
  const michaelRideId = 'c5299bd8-5cc1-4f3d-b8bd-9fe72f010104';
  await seedSharedExpense({
    id: lunchId,
    paidById: employee.id,
    title: 'Team lunch at Demo Cafe',
    totalAmount: 1200,
    participants: [rafi, nadia, michael],
    dateOffset: -1,
    expenseDay: 17,
  });
  await seedSharedExpense({
    id: rafiDinnerId,
    paidById: rafi.id,
    title: 'Groceries for the team',
    totalAmount: 900,
    participants: [employee, nadia, michael],
    dateOffset: -1,
    expenseDay: 18,
  });
  await seedSharedExpense({
    id: nadiaDinnerId,
    paidById: nadia.id,
    title: 'Dinner after work',
    totalAmount: 1500,
    participants: [employee, rafi, michael],
    dateOffset: 0,
    expenseDay: 10,
  });
  await seedSharedExpense({
    id: michaelRideId,
    paidById: michael.id,
    title: 'Ride share home',
    totalAmount: 800,
    participants: [employee, rafi, nadia],
    dateOffset: 0,
    expenseDay: 12,
  });

  const demoIous = [
    {
      id: 'd5299bd8-5cc1-4f3d-b8bd-9fe72f010101',
      creditorId: employee.id,
      debtorId: rafi.id,
      amount: 100,
      description: 'Snacks paid by Sarah',
    },
    {
      id: 'd5299bd8-5cc1-4f3d-b8bd-9fe72f010102',
      creditorId: nadia.id,
      debtorId: employee.id,
      amount: 125,
      description: 'Book fair ticket',
    },
    {
      id: 'd5299bd8-5cc1-4f3d-b8bd-9fe72f010103',
      creditorId: michael.id,
      debtorId: employee.id,
      amount: 75,
      description: 'Coffee share',
    },
    {
      id: 'd5299bd8-5cc1-4f3d-b8bd-9fe72f010104',
      creditorId: employee.id,
      debtorId: michael.id,
      amount: 60,
      description: 'Parking change',
    },
  ];
  for (const iou of demoIous) {
    const { id, ...iouData } = iou;
    await prisma.iouEntry.upsert({
      where: { id },
      update: {
        ...iouData,
        amount: iou.amount.toFixed(2),
        kind: 'iou',
        status: 'open',
        createdBy: employee.id,
        sharedExpenseId: null,
      },
      create: {
        id,
        ...iouData,
        amount: iou.amount.toFixed(2),
        kind: 'iou',
        createdBy: employee.id,
      },
    });
  }

  await prisma.iouSettlement.upsert({
    where: { id: 'e5299bd8-5cc1-4f3d-b8bd-9fe72f010101' },
    update: {
      fromUserId: rafi.id,
      toUserId: employee.id,
      amount: '50.00',
      method: 'manual',
      txnId: null,
      note: 'Partial repayment for team lunch',
    },
    create: {
      id: 'e5299bd8-5cc1-4f3d-b8bd-9fe72f010101',
      fromUserId: rafi.id,
      toUserId: employee.id,
      amount: '50.00',
      method: 'manual',
      note: 'Partial repayment for team lunch',
    },
  });

  console.log('--------------------------------');
  console.log('Database seeded successfully!');
  console.log('--------------------------------');
  console.log('Manager: manager@example.com');
  console.log('Employee: employee@example.com');
  console.log('Password: password123');
  console.log('Demo participants: rafi@example.com, nadia@example.com, michael@example.com');
  console.log('Wallets:', 3 + 3);
  console.log('External accounts: 3');
  console.log('Transactions:', transactions.length + demoTransactions.length + 3);
  console.log('Demo loans: 2; shared expenses: 4; IOUs:', demoIous.length);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
