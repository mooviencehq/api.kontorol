import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { ProductCategory } from './entities/product-category.entity';
import { ProductService } from './product.service';

const DEFAULT_CATEGORIES = [
  'Beverages',
  'Food & Groceries',
  'Snacks',
  'Household',
  'Personal Care',
  'Electronics',
  'Health & Wellness',
  'Baby & Kids',
];

@Injectable()
export class CatalogSeederService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>,
    @InjectRepository(ProductCategory) private readonly categoryRepo: Repository<ProductCategory>,
    private readonly productService: ProductService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const tenants = await this.tenantRepo.find();
      for (const tenant of tenants) {
        const count = await this.categoryRepo.count({ where: { tenantId: tenant.id } });
        if (count > 0) continue;
        for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
          try {
            await this.productService.createCategory(tenant.id, {
              name: DEFAULT_CATEGORIES[i],
              sortOrder: i,
            });
          } catch {
            // Ignore duplicate/seed races.
          }
        }
        console.log(`[Seed] Seeded default categories for tenant ${tenant.id}`);
      }
    } catch (error) {
      console.warn('[Seed] Category seeding skipped:', (error as Error)?.message);
    }
  }
}
