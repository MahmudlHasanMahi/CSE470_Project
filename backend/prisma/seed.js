const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const PASSWORD = 'password123';

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------
// `role` is the role name, `dept` is the department name (null = unassigned).
// `personal.limits` are optional; a missing value means "no limit".
const PEOPLE = [
  // Engineering
  { key: 'john', name: 'John Manager', email: 'manager@example.com', role: 'manager', dept: 'Engineering', personal: { balance: 25000, perTransactionLimit: 20000, dailyLimit: 50000, monthlyLimit: 200000 } },
  { key: 'sarah', name: 'Sarah Employee', email: 'employee@example.com', role: 'employee', dept: 'Engineering', personal: { balance: 12000 } },
  { key: 'michael', name: 'Michael Chen', email: 'michael@example.com', role: 'employee', dept: 'Engineering', personal: { balance: 9000 } },
  { key: 'priya', name: 'Priya Sharma', email: 'priya@example.com', role: 'employee', dept: 'Engineering', personal: { balance: 15000 } },

  // Finance
  { key: 'arif', name: 'Arif Hossain', email: 'arif@example.com', role: 'manager', dept: 'Finance', personal: { balance: 40000, perTransactionLimit: 30000, dailyLimit: 80000, monthlyLimit: 300000 } },
  { key: 'lina', name: 'Lina Rahman', email: 'lina@example.com', role: 'employee', dept: 'Finance', personal: { balance: 8000 } },
  { key: 'kamal', name: 'Kamal Uddin', email: 'kamal@example.com', role: 'employee', dept: 'Finance', personal: { balance: 11000 } },

  // Marketing
  { key: 'nadia', name: 'Nadia Islam', email: 'nadia@example.com', role: 'manager', dept: 'Marketing', personal: { balance: 18000, perTransactionLimit: 15000, dailyLimit: 40000, monthlyLimit: 150000 } },
  { key: 'emily', name: 'Emily Carter', email: 'emily@example.com', role: 'employee', dept: 'Marketing', personal: { balance: 7000 } },
  { key: 'rafi', name: 'Rafi Ahmed', email: 'rafi@example.com', role: 'employee', dept: 'Marketing', personal: { balance: 13000 } },

  // Human Resources
  { key: 'farhan', name: 'Farhan Kabir', email: 'farhan@example.com', role: 'manager', dept: 'Human Resources', personal: { balance: 22000, perTransactionLimit: 18000, dailyLimit: 45000, monthlyLimit: 160000 } },
  { key: 'jessica', name: 'Jessica Lee', email: 'jessica@example.com', role: 'employee', dept: 'Human Resources', personal: { balance: 6000 } },

  // Sales
  { key: 'tania', name: 'Tania Akter', email: 'tania@example.com', role: 'manager', dept: 'Sales', personal: { balance: 30000, perTransactionLimit: 25000, dailyLimit: 60000, monthlyLimit: 220000 } },
  { key: 'omar', name: 'Omar Faruk', email: 'omar@example.com', role: 'employee', dept: 'Sales', personal: { balance: 10000 } },
  { key: 'sofia', name: 'Sofia Khan', email: 'sofia@example.com', role: 'employee', dept: 'Sales', personal: { balance: 14000 } },

  // Operations
  { key: 'rahim', name: 'Rahim Chowdhury', email: 'rahim@example.com', role: 'manager', dept: 'Operations', personal: { balance: 27000, perTransactionLimit: 22000, dailyLimit: 55000, monthlyLimit: 200000 } },
  { key: 'hasan', name: 'Hasan Ali', email: 'hasan@example.com', role: 'employee', dept: 'Operations', personal: { balance: 8500 } },
  { key: 'meera', name: 'Meera Nair', email: 'meera@example.com', role: 'employee', dept: 'Operations', personal: { balance: 16000 } },

  // Research & Development
  { key: 'imran', name: 'Imran Sheikh', email: 'imran@example.com', role: 'manager', dept: 'Research & Development', personal: { balance: 35000, perTransactionLimit: 30000, dailyLimit: 80000, monthlyLimit: 300000 } },
  { key: 'aditi', name: 'Aditi Bose', email: 'aditi@example.com', role: 'employee', dept: 'Research & Development', personal: { balance: 19000 } },

  // Customer Support
  { key: 'sadia', name: 'Sadia Noor', email: 'sadia@example.com', role: 'manager', dept: 'Customer Support', personal: { balance: 21000, perTransactionLimit: 16000, dailyLimit: 40000, monthlyLimit: 140000 } },
  { key: 'bilal', name: 'Bilal Mahmud', email: 'bilal@example.com', role: 'employee', dept: 'Customer Support', personal: { balance: 9500 } },

  // Organization admin (not tied to a department)
  { key: 'olivia', name: 'Olivia Admin', email: 'admin@example.com', role: 'org_admin', dept: null, personal: { balance: 50000, perTransactionLimit: 40000, dailyLimit: 100000, monthlyLimit: 400000 } },
];

// ---------------------------------------------------------------------------
// Departments (with their wallets, members and external accounts)
// ---------------------------------------------------------------------------
const DEPARTMENTS = [
  {
    name: 'Engineering',
    managerKey: 'john',
    wallet: { name: 'Engineering Wallet', balance: 250000, perTransactionLimit: 75000, dailyLimit: 300000, monthlyLimit: 1500000 },
    externalAccounts: [
      { label: 'Office Supplier Ltd', method: 'bank', providerName: 'BRAC Bank', accountHolder: 'Office Supplier Ltd', accountLast4: '4821' },
      { label: 'Company Bank Account', method: 'bank', providerName: 'City Bank', accountHolder: 'Engineering Dept', accountLast4: '7305' },
      { label: 'Engineering bKash', method: 'mobile_wallet', providerName: 'bKash', accountHolder: 'John Manager', accountLast4: '5510' },
    ],
    members: [
      { key: 'john', canSpend: true, perTransactionLimit: 75000, dailyLimit: 300000, monthlyLimit: 1500000 },
      { key: 'sarah', canSpend: true, perTransactionLimit: 10000, dailyLimit: 20000, monthlyLimit: 100000 },
      { key: 'michael', canSpend: true, perTransactionLimit: 25000, dailyLimit: 60000, monthlyLimit: 250000 },
      { key: 'priya', canSpend: false },
    ],
  },
  {
    name: 'Finance',
    managerKey: 'arif',
    wallet: { name: 'Finance Wallet', balance: 400000, perTransactionLimit: 100000, dailyLimit: 400000, monthlyLimit: 2000000 },
    externalAccounts: [
      { label: 'Petty Cash Bank', method: 'bank', providerName: 'Dutch-Bangla Bank', accountHolder: 'Finance Dept', accountLast4: '2201' },
      { label: 'Finance bKash', method: 'mobile_wallet', providerName: 'bKash', accountHolder: 'Arif Hossain', accountLast4: '6642' },
    ],
    members: [
      { key: 'arif', canSpend: true, perTransactionLimit: 100000, dailyLimit: 400000, monthlyLimit: 2000000 },
      { key: 'lina', canSpend: true, perTransactionLimit: 20000, dailyLimit: 50000, monthlyLimit: 200000 },
      { key: 'kamal', canSpend: false },
    ],
  },
  {
    name: 'Marketing',
    managerKey: 'nadia',
    wallet: { name: 'Marketing Wallet', balance: 180000, perTransactionLimit: 60000, dailyLimit: 250000, monthlyLimit: 1000000 },
    externalAccounts: [
      { label: 'Ad Agency Bank', method: 'bank', providerName: 'Eastern Bank', accountHolder: 'Marketing Dept', accountLast4: '9910' },
      { label: 'Marketing Nagad', method: 'mobile_wallet', providerName: 'Nagad', accountHolder: 'Nadia Islam', accountLast4: '4417' },
    ],
    members: [
      { key: 'nadia', canSpend: true, perTransactionLimit: 60000, dailyLimit: 250000, monthlyLimit: 1000000 },
      { key: 'emily', canSpend: true, perTransactionLimit: 15000, dailyLimit: 40000, monthlyLimit: 150000 },
      { key: 'rafi', canSpend: true, perTransactionLimit: 15000, dailyLimit: 40000, monthlyLimit: 150000 },
    ],
  },
  {
    name: 'Human Resources',
    managerKey: 'farhan',
    wallet: { name: 'HR Wallet', balance: 120000, perTransactionLimit: 50000, dailyLimit: 200000, monthlyLimit: 800000 },
    externalAccounts: [
      { label: 'Payroll Bank', method: 'bank', providerName: 'BRAC Bank', accountHolder: 'HR Dept', accountLast4: '3355' },
      { label: 'HR bKash', method: 'mobile_wallet', providerName: 'bKash', accountHolder: 'Farhan Kabir', accountLast4: '7788' },
    ],
    members: [
      { key: 'farhan', canSpend: true, perTransactionLimit: 50000, dailyLimit: 200000, monthlyLimit: 800000 },
      { key: 'jessica', canSpend: true, perTransactionLimit: 12000, dailyLimit: 30000, monthlyLimit: 120000 },
    ],
  },
  {
    name: 'Sales',
    managerKey: 'tania',
    wallet: { name: 'Sales Wallet', balance: 300000, perTransactionLimit: 80000, dailyLimit: 300000, monthlyLimit: 1200000 },
    externalAccounts: [
      { label: 'Corporate Sales Bank', method: 'bank', providerName: 'City Bank', accountHolder: 'Sales Dept', accountLast4: '5566' },
      { label: 'Sales Rocket', method: 'mobile_wallet', providerName: 'Rocket', accountHolder: 'Tania Akter', accountLast4: '8899' },
    ],
    members: [
      { key: 'tania', canSpend: true, perTransactionLimit: 80000, dailyLimit: 300000, monthlyLimit: 1200000 },
      { key: 'omar', canSpend: true, perTransactionLimit: 18000, dailyLimit: 45000, monthlyLimit: 180000 },
      { key: 'sofia', canSpend: true, perTransactionLimit: 18000, dailyLimit: 45000, monthlyLimit: 180000 },
    ],
  },
  {
    name: 'Operations',
    managerKey: 'rahim',
    wallet: { name: 'Operations Wallet', balance: 220000, perTransactionLimit: 70000, dailyLimit: 280000, monthlyLimit: 1100000 },
    externalAccounts: [
      { label: 'Logistics Bank', method: 'bank', providerName: 'Dutch-Bangla Bank', accountHolder: 'Operations Dept', accountLast4: '1010' },
      { label: 'Ops bKash', method: 'mobile_wallet', providerName: 'bKash', accountHolder: 'Rahim Chowdhury', accountLast4: '2020' },
    ],
    members: [
      { key: 'rahim', canSpend: true, perTransactionLimit: 70000, dailyLimit: 280000, monthlyLimit: 1100000 },
      { key: 'hasan', canSpend: true, perTransactionLimit: 16000, dailyLimit: 40000, monthlyLimit: 160000 },
      { key: 'meera', canSpend: true, perTransactionLimit: 16000, dailyLimit: 40000, monthlyLimit: 160000 },
    ],
  },
  {
    name: 'Research & Development',
    managerKey: 'imran',
    wallet: { name: 'R&D Wallet', balance: 350000, perTransactionLimit: 120000, dailyLimit: 450000, monthlyLimit: 1800000 },
    externalAccounts: [
      { label: 'Research Grants Bank', method: 'bank', providerName: 'Eastern Bank', accountHolder: 'R&D Dept', accountLast4: '3030' },
      { label: 'Lab Equipment Bank', method: 'bank', providerName: 'BRAC Bank', accountHolder: 'R&D Dept', accountLast4: '4040' },
    ],
    members: [
      { key: 'imran', canSpend: true, perTransactionLimit: 120000, dailyLimit: 450000, monthlyLimit: 1800000 },
      { key: 'aditi', canSpend: true, perTransactionLimit: 30000, dailyLimit: 90000, monthlyLimit: 350000 },
    ],
  },
  {
    name: 'Customer Support',
    managerKey: 'sadia',
    wallet: { name: 'Support Wallet', balance: 90000, perTransactionLimit: 40000, dailyLimit: 150000, monthlyLimit: 600000 },
    externalAccounts: [
      { label: 'Support Refunds Bank', method: 'bank', providerName: 'City Bank', accountHolder: 'Support Dept', accountLast4: '5050' },
      { label: 'Support Nagad', method: 'mobile_wallet', providerName: 'Nagad', accountHolder: 'Sadia Noor', accountLast4: '6060' },
    ],
    members: [
      { key: 'sadia', canSpend: true, perTransactionLimit: 40000, dailyLimit: 150000, monthlyLimit: 600000 },
      { key: 'bilal', canSpend: true, perTransactionLimit: 10000, dailyLimit: 25000, monthlyLimit: 100000 },
    ],
  },
];

// Providers rotated for automatically created personal external accounts.
const PERSONAL_PROVIDERS = [
  { method: 'mobile_wallet', providerName: 'bKash' },
  { method: 'bank', providerName: 'BRAC Bank' },
  { method: 'mobile_wallet', providerName: 'Nagad' },
  { method: 'bank', providerName: 'City Bank' },
  { method: 'mobile_wallet', providerName: 'Rocket' },
  { method: 'bank', providerName: 'Eastern Bank' },
];

async function main() {
  console.log('Starting database seed...');

  // 1. Roles
  const managerRole = await prisma.role.upsert({
    where: { name: 'manager' },
    update: {
      permissions: ['wallet:read', 'transaction:create', 'transaction:read', 'transaction:approve', 'ledger:read:department'],
    },
    create: {
      name: 'manager',
      permissions: ['wallet:read', 'transaction:create', 'transaction:read', 'transaction:approve', 'ledger:read:department'],
    },
  });

  const orgAdminRole = await prisma.role.upsert({
    where: { name: 'org_admin' },
    update: {
      permissions: ['wallet:read', 'transaction:create', 'transaction:read', 'transaction:approve', 'ledger:read:organization'],
    },
    create: {
      name: 'org_admin',
      permissions: ['wallet:read', 'transaction:create', 'transaction:read', 'transaction:approve', 'ledger:read:organization'],
    },
  });

  const employeeRole = await prisma.role.upsert({
    where: { name: 'employee' },
    update: { permissions: ['wallet:read', 'transaction:create'] },
    create: { name: 'employee', permissions: ['wallet:read', 'transaction:create'] },
  });

  const roleByName = {
    manager: managerRole,
    org_admin: orgAdminRole,
    employee: employeeRole,
  };

  // 2. Users + password credentials
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const users = new Map();

  for (const person of PEOPLE) {
    const role = roleByName[person.role];
    const user = await prisma.user.upsert({
      where: { email: person.email },
      update: { name: person.name, roleId: role.id },
      create: { name: person.name, email: person.email, roleId: role.id },
    });
    users.set(person.key, user);

    await prisma.passwordCredential.upsert({
      where: { userId: user.id },
      update: { passwordHash },
      create: { userId: user.id, passwordHash },
    });
  }

  // 3. Departments (each with its own manager)
  const departments = new Map();

  for (const dept of DEPARTMENTS) {
    const manager = users.get(dept.managerKey);
    const department = await prisma.department.upsert({
      where: { name: dept.name },
      update: { managerId: manager.id },
      create: { name: dept.name, managerId: manager.id },
    });
    departments.set(dept.name, department);
  }

  // Attach every person to their department.
  for (const person of PEOPLE) {
    if (!person.dept) continue;
    const department = departments.get(person.dept);
    await prisma.user.update({
      where: { id: users.get(person.key).id },
      data: { departmentId: department.id },
    });
  }

  // 4. Personal wallets (one per person that has `personal` config)
  const personalWallets = new Map();

  for (const person of PEOPLE) {
    if (!person.personal) continue;
    const user = users.get(person.key);
    const wallet = await prisma.wallet.upsert({
      where: { userId: user.id },
      update: {
        name: `${person.name}'s Personal Wallet`,
        type: 'Personal',
        balance: person.personal.balance ?? 5000,
        perTransactionLimit: person.personal.perTransactionLimit ?? null,
        dailyLimit: person.personal.dailyLimit ?? null,
        monthlyLimit: person.personal.monthlyLimit ?? null,
        status: 'active',
      },
      create: {
        name: `${person.name}'s Personal Wallet`,
        type: 'Personal',
        userId: user.id,
        balance: person.personal.balance ?? 5000,
        perTransactionLimit: person.personal.perTransactionLimit ?? null,
        dailyLimit: person.personal.dailyLimit ?? null,
        monthlyLimit: person.personal.monthlyLimit ?? null,
        status: 'active',
      },
    });
    personalWallets.set(person.key, wallet);
  }

  // 5. Department wallets
  const deptWallets = new Map();

  for (const dept of DEPARTMENTS) {
    const department = departments.get(dept.name);
    const wallet = await prisma.wallet.upsert({
      where: { departmentId: department.id },
      update: {
        name: dept.wallet.name,
        type: 'Department',
        balance: dept.wallet.balance ?? 100000,
        perTransactionLimit: dept.wallet.perTransactionLimit ?? null,
        dailyLimit: dept.wallet.dailyLimit ?? null,
        monthlyLimit: dept.wallet.monthlyLimit ?? null,
        status: 'active',
      },
      create: {
        name: dept.wallet.name,
        type: 'Department',
        departmentId: department.id,
        balance: dept.wallet.balance ?? 100000,
        perTransactionLimit: dept.wallet.perTransactionLimit ?? null,
        dailyLimit: dept.wallet.dailyLimit ?? null,
        monthlyLimit: dept.wallet.monthlyLimit ?? null,
        status: 'active',
      },
    });
    deptWallets.set(dept.name, wallet);
  }

  // 6. Department wallet memberships
  for (const dept of DEPARTMENTS) {
    const wallet = deptWallets.get(dept.name);

    for (const member of dept.members) {
      const user = users.get(member.key);
      const limits = {
        canSpend: member.canSpend ?? false,
        perTransactionLimit: member.perTransactionLimit ?? null,
        dailyLimit: member.dailyLimit ?? null,
        monthlyLimit: member.monthlyLimit ?? null,
        status: 'active',
      };

      await prisma.walletMember.upsert({
        where: { walletId_userId: { walletId: wallet.id, userId: user.id } },
        update: limits,
        create: { walletId: wallet.id, userId: user.id, ...limits },
      });
    }
  }

  // 7. External accounts
  const externalsByWallet = new Map();
  const addExternal = (walletId, account) => {
    if (!externalsByWallet.has(walletId)) externalsByWallet.set(walletId, []);
    externalsByWallet.get(walletId).push(account);
  };

  async function upsertExternalAccount(walletId, data) {
    const found = await prisma.externalAccount.findFirst({
      where: { walletId, label: data.label },
    });
    if (found) {
      return prisma.externalAccount.update({ where: { id: found.id }, data });
    }
    return prisma.externalAccount.create({ data: { walletId, ...data } });
  }

  for (const dept of DEPARTMENTS) {
    const wallet = deptWallets.get(dept.name);
    for (const account of dept.externalAccounts) {
      const saved = await upsertExternalAccount(wallet.id, account);
      addExternal(wallet.id, saved);
    }
  }

  for (let index = 0; index < PEOPLE.length; index += 1) {
    const person = PEOPLE[index];
    const wallet = personalWallets.get(person.key);
    if (!wallet) continue;

    const count = person.role === 'manager' ? 2 : 1;
    for (let n = 0; n < count; n += 1) {
      const provider = PERSONAL_PROVIDERS[(index + n) % PERSONAL_PROVIDERS.length];
      const account = {
        label: `${person.name}'s ${provider.providerName}`,
        method: provider.method,
        providerName: provider.providerName,
        accountHolder: person.name,
        accountLast4: String(1000 + ((index * 137 + n * 53) % 9000)).padStart(4, '0'),
        status: 'active',
      };
      const saved = await upsertExternalAccount(wallet.id, account);
      addExternal(wallet.id, saved);
    }
  }

  // 8. Transactions
  const transactions = [];

  DEPARTMENTS.forEach((dept, d) => {
    const wallet = deptWallets.get(dept.name);
    const manager = users.get(dept.managerKey);
    const externals = externalsByWallet.get(wallet.id) || [];
    const memberKeys = dept.members.map((m) => m.key);
    const nonManagers = memberKeys.filter((k) => k !== dept.managerKey);
    const days = (n) => daysAgo(((d * 3 + n) % 40) + 1);

    // Budget funding
    transactions.push({
      reference: `SEED-D${d}-FUND`,
      type: 'deposit',
      amount: 60000 + d * 15000,
      status: 'posted',
      destinationWalletId: wallet.id,
      description: `${dept.name} quarterly budget allocation`,
      createdBy: manager.id,
      occurredAt: days(1),
    });

    // Manager expense
    transactions.push({
      reference: `SEED-D${d}-MGR`,
      type: 'expense',
      amount: 3500 + d * 400,
      status: 'posted',
      sourceWalletId: wallet.id,
      description: `${dept.name} operational expense`,
      createdBy: manager.id,
      occurredAt: days(2),
    });

    // Member expenses
    nonManagers.slice(0, 2).forEach((key, i) => {
      const member = users.get(key);
      transactions.push({
        reference: `SEED-D${d}-MEM${i}`,
        type: 'expense',
        amount: 1200 + d * 150 + i * 300,
        status: 'posted',
        sourceWalletId: wallet.id,
        description: `${dept.name} team purchase`,
        createdBy: member.id,
        occurredAt: days(3 + i),
      });
    });

    // Payout to the first external account
    if (externals[0]) {
      transactions.push({
        reference: `SEED-D${d}-PAYOUT`,
        type: 'payout',
        amount: 5000 + d * 500,
        status: 'posted',
        sourceWalletId: wallet.id,
        externalAccountId: externals[0].id,
        description: `${dept.name} supplier payment`,
        createdBy: manager.id,
        occurredAt: days(4),
      });
    }

    // Transfer to a member's personal wallet
    const targetKey = nonManagers[0] || dept.managerKey;
    const targetWallet = personalWallets.get(targetKey);
    if (targetWallet) {
      transactions.push({
        reference: `SEED-D${d}-TRANSFER`,
        type: 'transfer',
        amount: 2500 + d * 250,
        status: 'posted',
        sourceWalletId: wallet.id,
        destinationWalletId: targetWallet.id,
        description: `${dept.name} reimbursement`,
        createdBy: manager.id,
        occurredAt: days(5),
      });
    }

    // A limit breach waiting for the manager's approval
    const requester = users.get(targetKey);
    transactions.push({
      reference: `SEED-D${d}-APPROVAL`,
      type: 'expense',
      amount: 12000 + d * 1000,
      status: 'pending_approval',
      sourceWalletId: wallet.id,
      description: `${dept.name} large purchase awaiting approval`,
      createdBy: requester.id,
      occurredAt: days(6),
      approverId: manager.id,
      approvalReason: 'Amount is over the member per-transaction limit',
    });

    // A decided/failed payout for variety
    if (externals[1]) {
      transactions.push({
        reference: `SEED-D${d}-VENDOR`,
        type: 'payout',
        amount: 3000 + d * 200,
        status: d % 2 === 0 ? 'failed' : 'pending',
        sourceWalletId: wallet.id,
        externalAccountId: externals[1].id,
        description: `${dept.name} vendor payout`,
        createdBy: manager.id,
        occurredAt: days(7),
      });
    }
  });

  PEOPLE.forEach((person, p) => {
    const wallet = personalWallets.get(person.key);
    if (!wallet) return;

    const user = users.get(person.key);
    const externals = externalsByWallet.get(wallet.id) || [];
    const days = (n) => daysAgo(((p * 2 + n) % 30) + 1);

    transactions.push({
      reference: `SEED-P${p}-EXP`,
      type: 'expense',
      amount: 400 + (p % 7) * 120,
      status: 'posted',
      sourceWalletId: wallet.id,
      description: `${person.name} daily expense`,
      createdBy: user.id,
      occurredAt: days(1),
    });

    if (externals[0]) {
      transactions.push({
        reference: `SEED-P${p}-PAYIN`,
        type: 'payin',
        amount: 2000 + p * 75,
        status: 'posted',
        destinationWalletId: wallet.id,
        externalAccountId: externals[0].id,
        description: `${person.name} wallet top-up`,
        createdBy: user.id,
        occurredAt: days(2),
      });

      transactions.push({
        reference: `SEED-P${p}-PAYOUT`,
        type: 'payout',
        amount: 700 + (p % 5) * 150,
        status: 'posted',
        sourceWalletId: wallet.id,
        externalAccountId: externals[0].id,
        description: `${person.name} cash out`,
        createdBy: user.id,
        occurredAt: days(3),
      });
    }

    if (externals[1]) {
      transactions.push({
        reference: `SEED-P${p}-EXTRA`,
        type: 'payout',
        amount: 900 + (p % 4) * 100,
        status: 'posted',
        sourceWalletId: wallet.id,
        externalAccountId: externals[1].id,
        description: `${person.name} transfer to secondary account`,
        createdBy: user.id,
        occurredAt: days(4),
      });
    }
  });

  for (const txn of transactions) {
    const { reference, ...data } = txn;
    const paymentMethod =
      data.paymentMethod ??
      (data.externalAccountId
        ? 'BANK_TRANSFER'
        : data.sourceWalletId && data.destinationWalletId
          ? 'WALLET'
          : data.sourceWalletId
            ? 'CASH'
            : 'WALLET');
    const dataWithMethod = { ...data, paymentMethod };
    await prisma.txn.upsert({
      where: { reference },
      update: dataWithMethod,
      create: { ...txn, paymentMethod },
    });
  }

  const externalCount = Array.from(externalsByWallet.values()).reduce(
    (sum, list) => sum + list.length,
    0,
  );

  console.log('--------------------------------');
  console.log('Database seeded successfully!');
  console.log('--------------------------------');
  console.log(`Users: ${PEOPLE.length} (password: ${PASSWORD})`);
  console.log('  manager@example.com  — Engineering manager');
  console.log('  employee@example.com — Engineering employee');
  console.log('  admin@example.com    — organization admin');
  console.log(`Departments: ${DEPARTMENTS.length}`);
  console.log(`Wallets: ${personalWallets.size + deptWallets.size}`);
  console.log(`External accounts: ${externalCount}`);
  console.log(`Transactions: ${transactions.length}`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
