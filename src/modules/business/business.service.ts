import { invalidateTenantAccess } from "../../common/access-cache";
import { Injectable, NotFoundException, ConflictException, BadRequestException } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { CreateBusinessCommand } from "./commands/create-business.command";
import { GetBusinessQuery } from "./queries/get-business.query";
import { CreateBusinessResult, BusinessCreatedEvent } from "./commands/create-business.command";
import { GetBusinessResult } from "./queries/get-business.query";
import { UpdateBusinessDto } from "./dto/create-business.dto";
import { Tenant, Branch, AuditLog } from "../../tenant/entities/tenant.entity";
import { BusinessProfile } from "./entities/business-profile.entity";
import { User } from "../../auth/entities/user.entity";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";
import { getPlanDefinition, normalizePlanName, PLAN_CATALOGUE, PlanName } from "../../core/plans/plans";
import { CompleteBusinessOnboardingDto } from "./dto/create-business.dto";
import { SubscriptionPayment } from "./entities/subscription-payment.entity";
import { PaymentService } from "../../integrations/payment/payment.service";

@Injectable()
export class BusinessService {
  constructor(
    private commandDispatcher: CommandBus,
    private queryDispatcher: QueryBus,
    @InjectRepository(Tenant) private tenantRepo: Repository<Tenant>,
    @InjectRepository(BusinessProfile) private profileRepo: Repository<BusinessProfile>,
    @InjectRepository(AuditLog) private auditLogRepo: Repository<AuditLog>,
    @InjectRepository(Branch) private branchRepo: Repository<Branch>,
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(SubscriptionPayment) private subscriptionPaymentRepo: Repository<SubscriptionPayment>,
    private paymentService: PaymentService,
  ) {}

  /** Current branch and team-member counts for plan enforcement. */
  private async getUsage(tenantId: string): Promise<{ branches: number; users: number }> {
    const [branches, users] = await Promise.all([
      this.branchRepo.count({ where: { tenantId } as any }),
      this.userRepo.count({ where: { tenantId } as any }),
    ]);
    return { branches, users };
  }

  async getBusiness(id?: string, slug?: string): Promise<GetBusinessResult> {
    return this.queryDispatcher.execute(new GetBusinessQuery(id, slug));
  }

  async updateSettings(tenantId: string, settings: UpdateBusinessDto, userId?: string, isPlatformStaff = false): Promise<Tenant> {
    if (!isPlatformStaff) {
      // Plan and account status are billing/admin decisions, never owner edits.
      delete (settings as any).plan;
      delete (settings as any).status;
    }
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException("Business not found");
    const updates: Partial<Tenant> = {};
    if (settings.name !== undefined) updates.name = settings.name;
    if (settings.legalName !== undefined) updates.legalName = settings.legalName;
    if (settings.description !== undefined) {
      const p = await this.profileRepo.findOne({ where: { tenantId } });
      if (p) { p.description = settings.description; await this.profileRepo.save(p); }
    }
    if (settings.email !== undefined) updates.email = settings.email;
    if (settings.phone !== undefined) updates.phone = settings.phone;
    if (settings.logoUrl !== undefined) updates.logoUrl = settings.logoUrl;
    if (settings.coverImageUrl !== undefined) updates.coverImageUrl = settings.coverImageUrl;
    if (settings.plan !== undefined) updates.plan = settings.plan;
    if (settings.status !== undefined) updates.status = settings.status;
    if (settings.branding !== undefined) updates.branding = JSON.stringify(settings.branding);
    if (settings.taxSettings !== undefined) {
      const p = await this.profileRepo.findOne({ where: { tenantId } });
      if (p) { p.metadata = JSON.stringify({ ...JSON.parse(p.metadata || "{}"), taxSettings: settings.taxSettings }); await this.profileRepo.save(p); }
    }
    if (settings.receiptSettings !== undefined) {
      const p = await this.profileRepo.findOne({ where: { tenantId } });
      if (p) { p.metadata = JSON.stringify({ ...JSON.parse(p.metadata || "{}"), receiptSettings: settings.receiptSettings }); await this.profileRepo.save(p); }
    }
    if (settings.posSettings !== undefined) {
      const p = await this.profileRepo.findOne({ where: { tenantId } });
      if (p) { p.metadata = JSON.stringify({ ...JSON.parse(p.metadata || "{}"), posSettings: settings.posSettings }); await this.profileRepo.save(p); }
    }
    await this.tenantRepo.update(tenantId, updates);
    invalidateTenantAccess(tenantId);
    return this.tenantRepo.findOne({ where: { id: tenantId } });
  }

  async getProfile(tenantId: string): Promise<BusinessProfile> {
    const p = await this.profileRepo.findOne({ where: { tenantId } });
    if (!p) throw new NotFoundException("Business profile not found");
    return p;
  }

  async getOnboarding(tenantId: string): Promise<any> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException("Business not found");
    const [profile, outlet] = await Promise.all([
      this.profileRepo.findOne({ where: { tenantId } }),
      this.branchRepo.findOne({ where: { tenantId, isPrimary: true } as any }),
    ]);
    return { business: tenant, profile, outlet };
  }

  async completeOnboarding(
    tenantId: string,
    userId: string,
    data: CompleteBusinessOnboardingDto,
  ): Promise<any> {
    return this.tenantRepo.manager.transaction(async (manager) => {
      const tenants = manager.getRepository(Tenant);
      const profiles = manager.getRepository(BusinessProfile);
      const branches = manager.getRepository(Branch);
      const tenant = await tenants.findOne({ where: { id: tenantId } });
      if (!tenant) throw new NotFoundException("Business not found");

      // Older tenants predate profile-row creation, so their first save must
      // create the profile instead of failing with a 404.
      let profile = await profiles.findOne({ where: { tenantId } });
      if (!profile) {
        profile = profiles.create({
          tenantId,
          name: tenant.name,
          email: tenant.email,
          createdBy: userId,
          updatedBy: userId,
        });
      }

      Object.assign(tenant, {
        name: data.businessName.trim(),
        legalName: data.legalName?.trim() || null,
        description: data.description?.trim() || null,
        email: data.email?.trim() || tenant.email,
        phone: data.phone?.trim() || null,
        logoUrl: data.logoUrl || null,
        coverImageUrl: data.coverImageUrl || null,
        currency: data.currency || tenant.currency || "NGN",
        branding: JSON.stringify({
          ...(tenant.branding ? JSON.parse(tenant.branding) : {}),
          primaryColor: data.primaryColor || "#6642c2",
        }),
        onboardingCompleted: true,
      });
      await tenants.save(tenant);

      Object.assign(profile, {
        name: tenant.name,
        legalName: tenant.legalName,
        description: tenant.description,
        email: tenant.email,
        phone: tenant.phone,
        address: data.address?.trim() || null,
        city: data.city?.trim() || null,
        state: data.state?.trim() || null,
        country: data.country?.trim() || "Nigeria",
        postalCode: data.postalCode?.trim() || null,
        timezone: data.timezone || "Africa/Lagos",
        logoUrl: tenant.logoUrl,
        coverImageUrl: tenant.coverImageUrl,
        updatedBy: userId,
        metadata: JSON.stringify({
          ...(profile.metadata ? JSON.parse(profile.metadata) : {}),
          industry: data.industry?.trim() || "",
          taxSettings: {
            currency: tenant.currency,
            taxRate: data.taxRate ?? 0,
            taxId: data.taxId?.trim() || "",
            timezone: data.timezone || "Africa/Lagos",
          },
          receiptSettings: { footer: data.receiptFooter?.trim() || "" },
        }),
      });
      await profiles.save(profile);

      let outlet = await branches.findOne({ where: { tenantId, isPrimary: true } as any });
      if (!outlet) {
        outlet = branches.create({ tenantId, isPrimary: true, active: true });
      }
      Object.assign(outlet, {
        name: data.outletName?.trim() || "Main outlet",
        code: data.outletCode?.trim() || "MAIN",
        address: data.address?.trim() || null,
        city: data.city?.trim() || null,
        state: data.state?.trim() || null,
        country: data.country?.trim() || "Nigeria",
        postalCode: data.postalCode?.trim() || null,
        phone: data.phone?.trim() || null,
        email: tenant.email,
        timezone: data.timezone || "Africa/Lagos",
        isPrimary: true,
        active: true,
      });
      await branches.save(outlet);
      invalidateTenantAccess(tenantId);

      return { business: tenant, profile, outlet };
    });
  }

  async updateProfile(tenantId: string, data: Partial<BusinessProfile>, userId?: string): Promise<BusinessProfile> {
    const p = await this.profileRepo.findOne({ where: { tenantId } });
    if (!p) throw new NotFoundException("Business profile not found");
    Object.assign(p, data);
    p.updatedBy = userId;
    return this.profileRepo.save(p);
  }

  async getPlanOverview(tenantId: string): Promise<any> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException("Business not found");
    const plan = getPlanDefinition(tenant.plan);
    const usage = await this.getUsage(tenantId);
    return {
      current: { name: plan.name, description: plan.description, price: plan.price, cycleDays: plan.cycleDays },
      subscription: { status: tenant.status || "Active", active: tenant.active, trial: tenant.trial, trialEndsAt: tenant.trialEndsAt || null, subscriptionEndsAt: tenant.subscriptionEndsAt || null },
      usage,
      limits: plan.limits,
      catalogue: PLAN_CATALOGUE,
    };
  }

  /**
   * Plan change. Platform staff can set any plan directly. An owner can move to
   * a free plan immediately, but a paid plan starts a checkout and only takes
   * effect once the payment is verified (see confirmPlanPayment).
   */
  async changePlan(
    tenantId: string,
    planName: PlanName,
    actor: { userId?: string; email?: string; roles?: string[] } = {},
  ): Promise<any> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException("Business not found");
    const next = getPlanDefinition(normalizePlanName(planName));
    await this.assertPlanFits(tenantId, next.name);
    const isPlatformStaff = (actor.roles || []).some((r) => ["platform_admin", "billing_admin"].includes(r));

    if (isPlatformStaff || next.price === 0) {
      await this.applyPlan(tenant, next.name, actor.userId || "system", null);
      return { ...(await this.getPlanOverview(tenantId)), requiresPayment: false };
    }
    if (next.price === null) {
      throw new BadRequestException("The Enterprise plan is priced per contract. Contact sales to switch.");
    }

    const email = actor.email || tenant.email;
    if (!email) throw new BadRequestException("Add a business email before paying for a plan");
    const reference = `SUB-${tenantId.slice(0, 8)}-${Date.now()}`;
    const frontendUrl = process.env.FRONTEND_URL || process.env.PRODUCTION_FRONTEND_URL || "http://localhost:3000";
    const callbackUrl = new URL(`/workspace/${encodeURIComponent(tenant.slug)}/dashboard/settings`, frontendUrl);
    callbackUrl.searchParams.set("tab", "plan");
    callbackUrl.searchParams.set("planRef", reference);

    const payment = await this.paymentService.initializeTransactionForProvider("paystack", {
      email,
      amount: next.price,
      currency: "NGN",
      reference,
      callbackUrl: callbackUrl.toString(),
      metadata: { type: "subscription", tenantId, plan: next.name },
    });
    await this.subscriptionPaymentRepo.save(this.subscriptionPaymentRepo.create({
      tenantId, reference: payment.reference, plan: next.name, amount: next.price,
      currency: "NGN", provider: "paystack", status: "pending", requestedBy: actor.userId,
    }));
    return {
      ...(await this.getPlanOverview(tenantId)),
      requiresPayment: true,
      checkout: { authorizationUrl: payment.authorizationUrl, reference: payment.reference, plan: next.name, amount: next.price },
    };
  }

  /** Verify a plan checkout with the provider and apply it once. Safe to call repeatedly. */
  async confirmPlanPayment(reference: string, tenantId?: string): Promise<any> {
    const record = await this.subscriptionPaymentRepo.findOne({ where: { reference } });
    if (!record || (tenantId && record.tenantId !== tenantId)) throw new NotFoundException("Plan payment not found");
    if (record.status === "paid") return { ...(await this.getPlanOverview(record.tenantId)), paymentStatus: "paid" };

    const result = await this.paymentService.verifyTransactionForProvider("paystack", reference);
    if (result.status !== "success") {
      if (result.status === "failed") { record.status = "failed"; await this.subscriptionPaymentRepo.save(record); }
      return { ...(await this.getPlanOverview(record.tenantId)), paymentStatus: result.status };
    }
    if (Math.abs(Number(result.amount) - Number(record.amount)) > 0.009 || String(result.currency).toUpperCase() !== record.currency) {
      throw new BadRequestException("The verified payment does not match the plan price");
    }

    // Claim the record atomically so a webhook and a browser verify can't both apply it.
    const claimed = await this.subscriptionPaymentRepo.update(
      { id: record.id, status: "pending" } as any,
      { status: "paid", paidAt: new Date() },
    );
    if (claimed.affected) {
      const tenant = await this.tenantRepo.findOne({ where: { id: record.tenantId } });
      if (tenant) await this.applyPlan(tenant, record.plan as PlanName, record.requestedBy || "system", reference);
    }
    return { ...(await this.getPlanOverview(record.tenantId)), paymentStatus: "paid" };
  }

  private async assertPlanFits(tenantId: string, plan: PlanName) {
    const next = getPlanDefinition(plan);
    const { branches: branchCount, users: userCount } = await this.getUsage(tenantId);
    const limitsOk = (next.limits.branches === null || branchCount <= next.limits.branches) && (next.limits.users === null || userCount <= next.limits.users);
    if (!limitsOk) throw new BadRequestException("This plan does not support the current number of outlets or team members.");
  }

  private async applyPlan(tenant: Tenant, plan: PlanName, userId: string, reference: string | null) {
    const next = getPlanDefinition(plan);
    const previous = tenant.plan;
    const base = tenant.subscriptionEndsAt && new Date(tenant.subscriptionEndsAt) > new Date() && previous === next.name
      ? new Date(tenant.subscriptionEndsAt).getTime()
      : Date.now();
    tenant.plan = next.name;
    tenant.trial = false;
    tenant.status = "Active";
    tenant.active = true;
    invalidateTenantAccess(tenant.id);
    tenant.subscriptionEndsAt = new Date(base + next.cycleDays * 24 * 60 * 60 * 1000);
    await this.tenantRepo.save(tenant);
    await this.auditLogRepo.save(this.auditLogRepo.create({
      id: uuidv4(), tenantId: tenant.id, userId,
      action: "SUBSCRIPTION_PLAN_CHANGED", entityType: "tenant", entityId: tenant.id,
      description: "Changed plan from " + previous + " to " + next.name,
      changes: JSON.stringify({ from: previous, to: next.name, price: next.price, reference }), success: true,
    }));
  }

  async listAll(): Promise<Tenant[]> {
    return this.tenantRepo.find({ order: { createdAt: "DESC" }, relations: ["owner"] });
  }

  async getCountsByStatus(): Promise<Record<string, number>> {
    const statuses = ["Active", "Trial", "Suspended", "Pending verification"];
    const counts: Record<string, number> = {};
    for (const s of statuses) counts[s] = await this.tenantRepo.count({ where: { status: s } });
    return counts;
  }

  async setStatus(tenantId: string, status: "Active" | "Suspended" | "Trial" | "Pending verification"): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException("Business not found");
    tenant.status = status;
    if (status === "Active") tenant.active = true;
    else if (status === "Suspended") tenant.active = false;
    return this.tenantRepo.save(tenant);
  }

  async emitBusinessCreatedEvent(event: BusinessCreatedEvent): Promise<void> {
    console.log(`Event emitted: BusinessCreated - ${event.slug}`);
  }
}
