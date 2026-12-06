import * as argon2 from 'argon2';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';
import { loadConfiguration } from '../config/configuration';
import { createPrismaClient } from './prisma.service';
import { seedRbac } from './rbac';

/**
 * LOCAL DEMO ONLY. **Deletes every row in the database and every uploaded photo**, then builds a
 * complete, realistic data set by driving the real API (so audit logs, notifications, payments and
 * bids are all genuine):
 *
 *   - 1 super admin, 1 admin (head of Auction Management), 1 staff member (Finance + Registration),
 *     3 refund staff (reviewer, approver, payer) so the whole refund chain can be walked
 *   - 3 customers who register, pay Telebirr fees, get verified and bid
 *   - auctions in every state: completed (winner paid), live (with bids), upcoming, cancelled
 *     with a refund, and a draft
 *
 * Every account uses SHOWCASE_PASSWORD. Run it against a local stack only:
 *   docker compose exec -e SHOWCASE_SEED_CONFIRM=wipe-everything backend node dist/database/seed-showcase.js
 *
 * Photos are free-licence Unsplash images (https://unsplash.com/license), downloaded at run time.
 */
export const SHOWCASE_PASSWORD = 'Password123';

const API = `http://127.0.0.1:${process.env.PORT ?? 4000}/api/v1`;
const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}?w=1600&q=80&fm=jpg`;

const STAFF = [
  { key: 'superAdmin', email: 'superadmin@mella.test', phone: '+251911700001', fullName: 'Selam Tadesse', role: 'SUPER_ADMIN' },
  { key: 'admin', email: 'admin@mella.test', phone: '+251911700002', fullName: 'Dawit Bekele', role: 'ADMIN', departments: [{ key: 'AUCTIONS', position: 'HEAD' as const }] },
  { key: 'staff', email: 'staff@mella.test', phone: '+251911700011', fullName: 'Hana Girma', role: 'STAFF', departments: [{ key: 'FINANCE' }, { key: 'REGISTRATION' }] },
  // The refund chain needs different people at each step (review → approve → transfer → confirm).
  { key: 'refunds', email: 'refunds@mella.test', phone: '+251911700021', fullName: 'Meron Ayele', role: 'STAFF', departments: [{ key: 'REFUNDS' }] },
  { key: 'refundApprover', email: 'refund-approver@mella.test', phone: '+251911700022', fullName: 'Yonas Haile', role: 'STAFF', departments: [{ key: 'REFUNDS' }], permissions: ['refunds.approve'] },
  { key: 'refundPayer', email: 'refund-payer@mella.test', phone: '+251911700023', fullName: 'Tsion Worku', role: 'STAFF', departments: [{ key: 'FINANCE' }], permissions: ['refunds.read', 'refunds.process'] },
] as const;

const CUSTOMERS = [
  { key: 'abel', fullName: 'Abel Mesfin', email: 'customer1@mella.test', phone: '0912000001' },
  { key: 'bethlehem', fullName: 'Bethlehem Alemu', email: 'customer2@mella.test', phone: '0912000002' },
  { key: 'chala', fullName: 'Chala Gemechu', email: 'customer3@mella.test', phone: '0912000003' },
] as const;

// ------------------------------------------------------------------ tiny HTTP client with cookies

class Client {
  private cookies = new Map<string, string>();
  constructor(readonly name: string, private readonly origin: string) {}

  async call<T = any>(method: string, url: string, body?: unknown, expect = [200, 201]): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const isForm = body instanceof FormData;
      const res = await fetch(`${API}${url}`, {
        method,
        headers: {
          origin: this.origin,
          ...(this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          ...(body !== undefined && !isForm ? { 'content-type': 'application/json' } : {}),
        },
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        const value = pair.slice(i + 1);
        if (value) this.cookies.set(pair.slice(0, i), value);
        else this.cookies.delete(pair.slice(0, i));
      }
      const text = await res.text();
      const data = text ? JSON.parse(text) : undefined;
      if (res.status === 429 && attempt < 3) {
        console.log('   (rate limited – waiting a minute)');
        await new Promise((r) => setTimeout(r, 61_000));
        continue;
      }
      if (!expect.includes(res.status)) throw new Error(`${this.name}: ${method} ${url} → ${res.status} ${text}`);
      return data as T;
    }
  }
  get = <T = any>(url: string) => this.call<T>('GET', url);
  post = <T = any>(url: string, body: unknown = {}) => this.call<T>('POST', url, body);
  put = <T = any>(url: string, body: unknown) => this.call<T>('PUT', url, body);
}

// ------------------------------------------------------------------ helpers

const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
let refCounter = 0;
const telebirrRef = () => `CHK${Date.now().toString(36).toUpperCase().slice(-6)}${String(++refCounter).padStart(3, '0')}`;

async function photo(id: string): Promise<Blob> {
  const res = await fetch(unsplash(id));
  if (!res.ok) throw new Error(`Could not download photo ${id}: ${res.status}`);
  return new Blob([await res.arrayBuffer()], { type: 'image/jpeg' });
}

async function main() {
  if (process.env.SHOWCASE_SEED_CONFIRM !== 'wipe-everything') {
    throw new Error('This script deletes ALL data. Set SHOWCASE_SEED_CONFIRM=wipe-everything to run it (local stacks only).');
  }
  const config = loadConfiguration();
  // A Cloudinary-backed server is a hosted one: never wipe it or give it shared simple passwords.
  if (config.cloudinaryUrl) throw new Error('Refusing to run: CLOUDINARY_URL is set, which means a hosted deployment. This seed is for local stacks only.');
  const origin = config.corsOrigins[0] ?? 'http://localhost:3000';
  const prisma = new PrismaClient({ adapter: createPrismaClient(config.databaseUrl) });

  try {
    // ---------------------------------------------------------------- 1. wipe
    console.log('1. Wiping the database and uploaded photos…');
    // The running API (scheduler, session touches) can deadlock a TRUNCATE; it is atomic, so just retry.
    for (let attempt = 1; ; attempt++) {
      try {
        await prisma.$executeRawUnsafe('TRUNCATE "User", "ActivityLog", "Department", "Role", "Permission", "AuctionCategory", "SystemSetting" RESTART IDENTITY CASCADE');
        break;
      } catch (e) {
        if (attempt >= 5 || !String(e).includes('deadlock')) throw e;
        await new Promise((r) => setTimeout(r, 1_000 * attempt));
      }
    }
    await fs.mkdir(config.uploadDir, { recursive: true });
    for (const entry of await fs.readdir(config.uploadDir)) await fs.rm(path.join(config.uploadDir, entry), { recursive: true, force: true });
    await seedRbac(prisma);

    // ---------------------------------------------------------------- 2. staff accounts
    console.log('2. Creating staff accounts…');
    const passwordHash = await argon2.hash(SHOWCASE_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const staff = {} as Record<(typeof STAFF)[number]['key'], Client>;
    for (const s of STAFF) {
      const role = await prisma.role.findUniqueOrThrow({ where: { name: s.role } });
      const memberships = [];
      for (const d of 'departments' in s ? s.departments : []) {
        const dept = await prisma.department.findUniqueOrThrow({ where: { key: d.key } });
        memberships.push({ departmentId: dept.id, position: ('position' in d ? d.position : 'MEMBER') as 'HEAD' | 'MEMBER' });
      }
      const created = await prisma.user.create({
        data: {
          email: s.email, phone: s.phone, fullName: s.fullName, passwordHash, termsAcceptedAt: new Date(), mustChangePassword: false,
          profile: { create: {} }, roles: { create: { roleId: role.id } }, departmentMemberships: { create: memberships },
        },
      });
      for (const key of 'permissions' in s ? s.permissions : []) {
        const perm = await prisma.permission.findUniqueOrThrow({ where: { key } });
        await prisma.userPermission.create({ data: { userId: created.id, permissionId: perm.id, reason: 'Showcase refund role' } });
      }
      const c = new Client(s.email, origin);
      await c.post('/auth/login', { identifier: s.email, password: SHOWCASE_PASSWORD });
      await c.post('/admin/reauth', { password: SHOWCASE_PASSWORD });
      staff[s.key] = c;
      console.log(`   ${s.email.padEnd(24)} ${s.role}`);
    }
    const { superAdmin, admin, staff: finance } = staff;

    // ---------------------------------------------------------------- 3. settings & categories
    console.log('3. Publishing Telebirr instructions and categories…');
    await superAdmin.put('/admin/settings/telebirr', {
      accountName: 'Mella Auctions PLC',
      accountNumber: '0911700000',
      supportPhone: '0911700099',
      steps: [
        'Open the telebirr app and choose "Send money".',
        'Send the exact fee to 0911700000 (Mella Auctions PLC).',
        'Copy the transaction number from the confirmation SMS.',
        'Enter the transaction number on Mella. Our finance team checks every payment by hand.',
      ],
    });
    const category = async (name: string, description: string) => (await admin.post('/admin/categories', { name, description })).id as string;
    const electronics = await category('Electronics', 'Phones, laptops, TVs and audio.');
    const appliances = await category('Home appliances', 'Washing machines, fridges and kitchen machines.');
    const furniture = await category('Furniture', 'Sofas, tables and storage.');
    const sports = await category('Sports & outdoors', 'Bicycles, fitness and outdoor gear.');

    // ---------------------------------------------------------------- 4. customers
    console.log('4. Registering customers…');
    const customers = {} as Record<(typeof CUSTOMERS)[number]['key'], Client & { phone: string }>;
    for (const c of CUSTOMERS) {
      const client = Object.assign(new Client(c.email, origin), { phone: c.phone });
      await client.post('/auth/register', { ...c, key: undefined, password: SHOWCASE_PASSWORD, confirmPassword: SHOWCASE_PASSWORD, acceptTerms: true });
      customers[c.key] = client;
      console.log(`   ${c.email.padEnd(24)} ${c.fullName}`);
    }
    const { abel, bethlehem, chala } = customers;

    // ---------------------------------------------------------------- auction building blocks
    async function auction(spec: {
      title: string; summary: string; description: string; categoryId: string; condition: string; location: string;
      specifications: { label: string; value: string }[]; startingBid: number; minIncrement: number; registrationFee: number;
      registrationGoal: number; startsInHours: number; runsHours: number; photos: string[]; publish?: boolean;
    }) {
      const { photos, publish = true, startsInHours, runsHours, ...body } = spec;
      const startsAt = hours(startsInHours);
      const a = await admin.post('/admin/auctions', { ...body, startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + runsHours * 3_600_000).toISOString() });
      const form = new FormData();
      for (const [i, id] of photos.entries()) form.append('images', await photo(id), `photo-${i + 1}.jpg`);
      await admin.call('POST', `/admin/auctions/${a.id}/images`, form);
      if (publish) await admin.post(`/admin/auctions/${a.id}/publish`);
      console.log(`   ${publish ? 'published' : 'draft    '} ${spec.title}`);
      return a.id as string;
    }

    /** Registers, submits the Telebirr fee and (unless `verify` is false) has Finance verify it. */
    async function enter(customer: Client & { phone: string }, auctionId: string, fee: number, verify = true) {
      const reg = await customer.post(`/auctions/${auctionId}/register`);
      if (fee === 0) return reg.id as string;
      const pay = await customer.post('/me/payments', {
        category: 'REGISTRATION_FEE', registrationId: reg.id, reference: telebirrRef(), senderPhone: customer.phone, amount: fee,
        transactionDate: new Date(Date.now() - 10 * 60_000).toISOString(),
      });
      if (verify) {
        await finance.post(`/admin/payments/${pay.id}/claim`);
        await finance.post(`/admin/payments/${pay.id}/approve`, { referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Matched in the Telebirr statement.' });
      }
      return reg.id as string;
    }

    /** Moves the opening time into the past and opens bidding (the scheduler may beat us to it). */
    async function goLive(auctionId: string, endsInHours: number) {
      await prisma.auction.update({ where: { id: auctionId }, data: { startsAt: new Date(Date.now() - 5 * 60_000), endsAt: hours(endsInHours) } });
      await admin.call('POST', `/admin/auctions/${auctionId}/open`, {}, [200, 400]);
      const { status } = await prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
      if (status !== 'LIVE') throw new Error(`Auction ${auctionId} did not open (status ${status}).`);
    }

    const bid = (c: Client, auctionId: string, amount: number) => c.post(`/auctions/${auctionId}/bids`, { amount });

    // ---------------------------------------------------------------- 5. auctions
    console.log('5. Auctions…');

    // A. Completed: full lifecycle including the winner's final payment.
    const samsung = await auction({
      title: 'Samsung Galaxy S21+ 5G, 256 GB', categoryId: electronics, condition: 'LIKE_NEW', location: 'Bole, Addis Ababa',
      summary: 'Phantom Violet, 256 GB, boxed with charger. Battery health 94%.',
      description: 'Samsung Galaxy S21+ 5G in Phantom Violet. 8 GB RAM, 256 GB storage, dual SIM. Always used with a case and screen protector, no scratches. Comes in the original box with the USB-C cable.',
      specifications: [{ label: 'Storage', value: '256 GB' }, { label: 'RAM', value: '8 GB' }, { label: 'Battery health', value: '94%' }],
      startingBid: 18_000, minIncrement: 500, registrationFee: 200, registrationGoal: 2, startsInHours: 24, runsHours: 48,
      photos: ['1610945265064-0e34e5519bbf'],
    });
    await enter(abel, samsung, 200);
    await enter(bethlehem, samsung, 200);
    await goLive(samsung, 2);
    await bid(abel, samsung, 18_000);
    await bid(bethlehem, samsung, 19_000);
    await bid(abel, samsung, 20_000);
    await bid(bethlehem, samsung, 21_500);
    await admin.post(`/admin/auctions/${samsung}/close`, { reason: 'Bidding period finished.' });
    await admin.post(`/admin/auctions/${samsung}/finalize`);
    const finalPay = await bethlehem.post('/me/payments', {
      category: 'AUCTION_PAYMENT', auctionId: samsung, reference: telebirrRef(), senderPhone: bethlehem.phone, amount: 21_500,
      transactionDate: new Date(Date.now() - 5 * 60_000).toISOString(),
    });
    await finance.post(`/admin/payments/${finalPay.id}/claim`);
    await finance.post(`/admin/payments/${finalPay.id}/approve`, { referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Full amount received.' });
    console.log('   → completed: Bethlehem won at 21,500 ETB and her payment is verified');

    // B. Live with bids: try outbidding as any customer.
    const macbook = await auction({
      title: 'MacBook Pro 13" M1, 512 GB', categoryId: electronics, condition: 'USED_GOOD', location: 'Kazanchis, Addis Ababa',
      summary: 'Apple M1, 16 GB RAM, 512 GB SSD. 212 battery cycles, with charger.',
      description: 'MacBook Pro 13-inch (M1, 2020) with 16 GB unified memory and a 512 GB SSD. Keyboard and screen are in excellent condition; light wear on the bottom case. Freshly reset, ready to set up.',
      specifications: [{ label: 'Chip', value: 'Apple M1' }, { label: 'Memory', value: '16 GB' }, { label: 'Storage', value: '512 GB SSD' }, { label: 'Battery cycles', value: '212' }],
      startingBid: 45_000, minIncrement: 1_000, registrationFee: 300, registrationGoal: 2, startsInHours: 24, runsHours: 72,
      photos: ['1517336714731-489689fd1ca8', '1511707171634-5f897ff02aa9'],
    });
    await enter(abel, macbook, 300);
    await enter(bethlehem, macbook, 300);
    await enter(chala, macbook, 300);
    await goLive(macbook, 72);
    await bid(abel, macbook, 45_000);
    await bid(chala, macbook, 47_000);
    await bid(bethlehem, macbook, 48_000);
    await bid(abel, macbook, 50_000);
    console.log('   → live for 3 days: Abel leads at 50,000 ETB');

    // C. Upcoming: one approved bidder, one payment waiting for Finance.
    const washer = await auction({
      title: 'Front-load washing machine, 8 kg', categoryId: appliances, condition: 'USED_GOOD', location: 'CMC, Addis Ababa',
      summary: '8 kg front loader with 15 programmes and quick wash. Fully working.',
      description: 'White 8 kg front-load washing machine, 1400 rpm spin, 15 programmes including a 15-minute quick wash. Recently serviced; the door seal was replaced. Moving abroad, must go.',
      specifications: [{ label: 'Capacity', value: '8 kg' }, { label: 'Spin', value: '1400 rpm' }],
      startingBid: 12_000, minIncrement: 250, registrationFee: 150, registrationGoal: 2, startsInHours: 48, runsHours: 48,
      photos: ['1626806787461-102c1bfaaea1'],
    });
    await enter(abel, washer, 150);
    await enter(chala, washer, 150, false);
    console.log('   → opens in 2 days: Chala\'s fee is waiting in Telebirr payments for staff to verify');

    // D. Upcoming, nobody registered yet.
    await auction({
      title: 'Smart TV 55" 4K with soundbar', categoryId: electronics, condition: 'LIKE_NEW', location: 'Sarbet, Addis Ababa',
      summary: '55-inch 4K HDR smart TV with streaming apps, plus a matching soundbar.',
      description: '55-inch 4K UHD smart TV with HDR and built-in streaming apps. Sold with its wall bracket, remote and a matching 2.1 soundbar. Bought last year, used in a guest room.',
      specifications: [{ label: 'Screen', value: '55" 4K UHD' }, { label: 'Extras', value: 'Soundbar, wall bracket' }],
      startingBid: 30_000, minIncrement: 500, registrationFee: 250, registrationGoal: 1, startsInHours: 26, runsHours: 48,
      photos: ['1593359677879-a4bb92f829d1'],
    });
    await auction({
      title: 'Green velvet three-seater sofa', categoryId: furniture, condition: 'LIKE_NEW', location: 'Old Airport, Addis Ababa',
      summary: 'Mid-century style three-seater in deep green velvet with wooden legs.',
      description: 'Three-seater sofa upholstered in deep green velvet with solid wood legs and two bolster cushions. Smoke-free, pet-free home. Width 210 cm, depth 85 cm.',
      specifications: [{ label: 'Width', value: '210 cm' }, { label: 'Seats', value: '3' }],
      startingBid: 15_000, minIncrement: 500, registrationFee: 0, registrationGoal: 1, startsInHours: 72, runsHours: 48,
      photos: ['1555041469-a586c61ea9bc'],
    });

    // E. Cancelled after a paid registration → four-eyes approval → refund opened.
    const bike = await auction({
      title: 'Single-speed city bicycle', categoryId: sports, condition: 'USED_GOOD', location: 'Piassa, Addis Ababa',
      summary: 'Light steel-frame single-speed bike with leather saddle and grips.',
      description: 'White steel-frame single-speed city bicycle with a brown leather saddle and matching grips. New tyres fitted this year. 56 cm frame, suits riders 170–185 cm.',
      specifications: [{ label: 'Frame', value: '56 cm steel' }],
      startingBid: 6_000, minIncrement: 200, registrationFee: 100, registrationGoal: 1, startsInHours: 30, runsHours: 24,
      photos: ['1485965120184-e220f721d03e'],
    });
    await enter(chala, bike, 100);
    await admin.post(`/admin/auctions/${bike}/cancel`, { reason: 'The seller withdrew the bicycle before bidding opened.' });
    const approval = await prisma.approvalRequest.findFirstOrThrow({ where: { entityId: bike, status: 'PENDING' } });
    await superAdmin.post(`/admin/approvals/${approval.id}/approve`, { note: 'Seller withdrawal confirmed by phone.' });
    console.log('   → cancelled with super admin approval; Chala\'s 100 ETB refund is waiting in Refunds');

    // F. Draft, ready for an admin to publish.
    await auction({
      title: 'Wireless over-ear headphones', categoryId: electronics, condition: 'USED_GOOD', location: 'Megenagna, Addis Ababa',
      summary: 'Bluetooth headphones with noise cancelling and 30-hour battery.',
      description: 'Over-ear Bluetooth headphones with active noise cancelling, 30-hour battery life and a carry case. Ear cushions replaced recently.',
      specifications: [{ label: 'Battery', value: '30 hours' }],
      startingBid: 3_000, minIncrement: 100, registrationFee: 50, registrationGoal: 1, startsInHours: 96, runsHours: 24,
      photos: ['1585771724684-38269d6639fd'], publish: false,
    });

    console.log(`\nDone. Every account uses the password: ${SHOWCASE_PASSWORD}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
