import {
  Injectable,
  Dependencies,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_CATEGORIES = [
  { name: 'Food', type: 'expense', color: '#7743DB' },
  { name: 'Transport', type: 'expense', color: '#9D6FE8' },
  { name: 'Shopping', type: 'expense', color: '#C3ACD0' },
  { name: 'Bills', type: 'expense', color: '#E07A5F' },
  { name: 'Payroll', type: 'expense', color: '#3D9970' },
  { name: 'Health', type: 'expense', color: '#3D9970' },
  { name: 'Entertainment', type: 'expense', color: '#F2A65A' },
  { name: 'Other', type: 'expense', color: '#6B6080' },
  { name: 'Salary', type: 'income', color: '#2E7D32' },
  { name: 'Sales', type: 'income', color: '#0288D1' },
];

const MAX_NAME = 50;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function parseName(value) {
  const name = String(value ?? '').trim();
  if (!name) throw new BadRequestException('Category name is required');
  if (name.length > MAX_NAME) {
    throw new BadRequestException(`Category name must be ${MAX_NAME} characters or fewer`);
  }
  return name;
}

function parseColor(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const color = String(value).trim();
  if (!HEX_COLOR.test(color)) {
    throw new BadRequestException('Color must be a hex value like #7743DB');
  }
  return color.toUpperCase();
}

@Injectable()
@Dependencies(PrismaService)
export class CategoriesService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async ensureDefaults() {
    const existing = await this.prisma.category.findMany({
      where: { userId: null },
      select: { name: true, type: true },
    });
    const existingKeys = new Set(
      existing.map((category) => `${category.type}:${category.name.toLowerCase()}`),
    );
    const missing = DEFAULT_CATEGORIES.filter(
      (category) =>
        !existingKeys.has(`${category.type}:${category.name.toLowerCase()}`),
    );
    if (missing.length) {
      await this.prisma.category.createMany({
        data: missing.map((category) => ({ ...category, userId: null })),
      });
    }
  }

  async listForUser(userId, type) {
    await this.ensureDefaults();
    return this.prisma.category.findMany({
      where: {
        OR: [{ userId: null }, { userId }],
        ...(type ? { type } : {}),
      },
      orderBy: [{ userId: 'asc' }, { name: 'asc' }],
    });
  }

  async createForUser(userId, body) {
    const name = parseName(body.name);
    const type = body.type === 'income' ? 'income' : 'expense';
    const color = parseColor(body.color, '#7743DB');

    const existing = await this.prisma.category.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        type,
        OR: [{ userId: null }, { userId }],
      },
    });
    if (existing) {
      throw new ConflictException(`Category "${name}" already exists`);
    }

    return this.prisma.category.create({
      data: { name, type, color, userId },
    });
  }

  async updateForUser(userId, id, body) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    if (category.userId !== userId) {
      throw new ForbiddenException('Cannot modify default or other users’ categories');
    }

    const name = body.name !== undefined ? parseName(body.name) : category.name;
    const color = body.color !== undefined ? parseColor(body.color, category.color) : category.color;

    // Same duplicate rule as create (defaults included); avoids a raw DB
    // unique-constraint error when renaming onto an existing name.
    if (name.toLowerCase() !== category.name.toLowerCase()) {
      const existing = await this.prisma.category.findFirst({
        where: {
          id: { not: id },
          name: { equals: name, mode: 'insensitive' },
          type: category.type,
          OR: [{ userId: null }, { userId }],
        },
      });
      if (existing) {
        throw new ConflictException(`Category "${name}" already exists`);
      }
    }

    return this.prisma.category.update({
      where: { id },
      data: { name, color },
    });
  }

  async deleteForUser(userId, id) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    if (category.userId !== userId) {
      throw new ForbiddenException('Cannot delete default or other users’ categories');
    }

    const inBudget = await this.prisma.budgetItem.count({
      where: { categoryId: id },
    });
    if (inBudget > 0) {
      throw new BadRequestException(
        'Remove this category from your monthly budgets before deleting it',
      );
    }

    await this.prisma.category.delete({ where: { id } });
    return { deleted: true, id };
  }
}
