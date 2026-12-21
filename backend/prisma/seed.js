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
    const personalWalletName = `${person.name}'s Personal Wallet`;
    const personalData = {
      name: personalWalletName,
      type: 'Personal',
      balance: person.personal.balance ?? 5000,
      perTransactionLimit: person.personal.perTransactionLimit ?? null,
      dailyLimit: person.personal.dailyLimit ?? null,
      monthlyLimit: person.personal.monthlyLimit ?? null,
      status: 'active',
    };
    const existingPersonal = await prisma.wallet.findFirst({
      where: { userId: user.id, type: 'Personal', name: personalWalletName },
    });
    const wallet = existingPersonal
      ? await prisma.wallet.update({
          where: { id: existingPersonal.id },
          data: personalData,
        })
      : await prisma.wallet.create({
          data: { ...personalData, userId: user.id },
        });
    personalWallets.set(person.key, wallet);
  }

  // Convenience aliases used by the demo financial data below.
  const manager = users.get('john');
  const employee = users.get('sarah');
  const rafi = users.get('rafi');
  const nadia = users.get('nadia');
  const michael = users.get('michael');
  const employeeWallet = personalWallets.get('sarah');

  const categorySeeds = [
    { name: 'Food', color: '#7743DB' },
    { name: 'Housing', color: '#2E7D32' },
    { name: 'Transportation', color: '#0288D1' },
    { name: 'Utilities', color: '#ED6C02' },
    { name: 'Healthcare', color: '#D32F2F' },
    { name: 'Entertainment', color: '#9C27B0' },
  ];
  // System default categories (userId = null). Same list as
  // DEFAULT_CATEGORIES in src/categories/categories.service.js. They are
  // created here so the demo data below can use them; the service only adds
  // defaults when none exist yet.
  const defaultCategorySeeds = [
    { name: 'Food', type: 'expense', color: '#7743DB' },
    { name: 'Transport', type: 'expense', color: '#9D6FE8' },
    { name: 'Shopping', type: 'expense', color: '#C3ACD0' },
    { name: 'Bills', type: 'expense', color: '#E07A5F' },
    { name: 'Health', type: 'expense', color: '#3D9970' },
    { name: 'Entertainment', type: 'expense', color: '#F2A65A' },
    { name: 'Other', type: 'expense', color: '#6B6080' },
    { name: 'Salary', type: 'income', color: '#2E7D32' },
    { name: 'Sales', type: 'income', color: '#0288D1' },
  ];
  const defaultCategories = {};
  for (const category of defaultCategorySeeds) {
    // Prisma cannot upsert on a unique key that contains null (userId).
    defaultCategories[`${category.type}:${category.name}`] =
      (await prisma.category.findFirst({
        where: { userId: null, name: category.name, type: category.type },
      })) ?? (await prisma.category.create({ data: { ...category, userId: null } }));
  }

  // A user category must not repeat a default name (the API blocks this too),
  // otherwise "Food" shows up twice. Older seeds created such copies, so move
  // their transactions and budget items to the default and delete the copy.
  for (const category of defaultCategorySeeds) {
    const target = defaultCategories[`${category.type}:${category.name}`];
    const copies = await prisma.category.findMany({
      where: {
        userId: { not: null },
        name: { equals: category.name, mode: 'insensitive' },
        type: category.type,
      },
    });
    for (const copy of copies) {
      await prisma.txn.updateMany({
        where: { categoryId: copy.id },
        data: { categoryId: target.id },
      });
      await prisma.recurringPayment.updateMany({
        where: { categoryId: copy.id },
        data: { categoryId: target.id },
      });
      await prisma.financialScenarioItem.updateMany({
        where: { categoryId: copy.id },
        data: { categoryId: target.id },
      });
      const items = await prisma.budgetItem.findMany({
        where: { categoryId: copy.id },
      });
      for (const item of items) {
        const clash = await prisma.budgetItem.findUnique({
          where: {
            budgetId_categoryId: { budgetId: item.budgetId, categoryId: target.id },
          },
        });
        if (clash) await prisma.budgetItem.delete({ where: { id: item.id } });
        else
          await prisma.budgetItem.update({
            where: { id: item.id },
            data: { categoryId: target.id },
          });
      }
      await prisma.category.delete({ where: { id: copy.id } });
    }
  }

  // Demo categories: the default one when the name exists, otherwise a
  // category owned by the demo employee.
  const categories = {};
  for (const category of categorySeeds) {
    const fallback = defaultCategories[`expense:${category.name}`];
    categories[category.name] =
      fallback ??
      (await prisma.category.upsert({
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
      }));
  }

  // 5. Department wallets
  const deptWallets = new Map();

  for (const dept of DEPARTMENTS) {
    const department = departments.get(dept.name);
    const deptData = {
      name: dept.wallet.name,
      type: 'Department',
      balance: dept.wallet.balance ?? 100000,
      perTransactionLimit: dept.wallet.perTransactionLimit ?? null,
      dailyLimit: dept.wallet.dailyLimit ?? null,
      monthlyLimit: dept.wallet.monthlyLimit ?? null,
      status: 'active',
    };
    const existingDept = await prisma.wallet.findFirst({
      where: {
        departmentId: department.id,
        type: 'Department',
        name: dept.wallet.name,
      },
    });
    const wallet = existingDept
      ? await prisma.wallet.update({
          where: { id: existingDept.id },
          data: deptData,
        })
      : await prisma.wallet.create({
          data: { ...deptData, departmentId: department.id },
        });
    deptWallets.set(dept.name, wallet);
  }

  const department = departments.get('Engineering');
  const departmentWallet = deptWallets.get('Engineering');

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

  // 7. Transaction helper (one object, so the order of values cannot be mixed up)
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

  // Personal external accounts, created for every person with a personal wallet.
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
        // Recorded as the employee's income so Income & Expenses, Reports and
        // Savings Goals count it (wallet-to-wallet transfers are not income).
        reference: `SEED-DEMO-SALARY-${dhakaMonthKey(month.offset)}`,
        type: 'income',
        amount: 60000,
        status: 'posted',
        categoryId: defaultCategories['income:Salary'].id,
        sourceWalletId: departmentWallet.id,
        destinationWalletId: employeeWallet.id,
        description: 'Monthly Engineering salary',
        createdBy: employee.id,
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
  console.log('  rafi@example.com, nadia@example.com, michael@example.com — demo participants');
  console.log(`Departments: ${DEPARTMENTS.length}`);
  console.log(`Wallets: ${personalWallets.size + deptWallets.size}`);
  console.log(`External accounts: ${externalCount}`);
  console.log(`Transactions: ${transactions.length + demoTransactions.length}`);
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
