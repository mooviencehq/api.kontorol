import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { ProductCategory } from './product-category.entity';

/**
 * Product entity - core product/inventory item
 * Each product belongs to a tenant (multi-tenant isolation)
 * Can have multiple branch-specific stock entries
 */
@Entity('products')
@Index('idx_products_tenant', ['tenantId'])
@Index('idx_products_sku_outlet', ['tenantId', 'branchId', 'sku'], { unique: true })
@Index('idx_products_outlet_barcode_unique', ['tenantId', 'branchId', 'barcode'], { unique: true, where: '"barcode" IS NOT NULL' })
@Index('idx_products_branch', ['branchId'])
@Index('idx_products_category', ['categoryId'])
@Index('idx_products_brand', ['brandId'])
@Index('idx_products_online', ['isOnlineVisible'])
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  tenantId: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  branchId?: string;

  @Column({ type: 'varchar', length: 100 })
  @Index()
  sku: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  @Index()
  barcode?: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  categoryId?: string;

  @ManyToOne(() => ProductCategory, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'categoryId' })
  category?: ProductCategory;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  brandId?: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  unitId?: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  costPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  sellingPrice: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, default: 0 })
  markup: number;

  @Column({ type: 'int', default: 0 })
  @Index()
  stockQty: number;

  @Column({ type: 'int', default: 0 })
  reorderPoint: number;

  @Column({ type: 'int', default: 0 })
  minStockQty: number;

  @Column({ type: 'int', default: 0 })
  maxStockQty: number;

  @Column({ type: 'boolean', default: true })
  @Index('idx_products_active')
  isActive: boolean;

  @Column({ type: 'boolean', default: false })
  @Index()
  isOnlineVisible: boolean;

  @Column({ type: 'boolean', default: false })
  isOnlinePurchasable: boolean;

  @Column({ type: 'boolean', default: false })
  isPrescriptionRequired: boolean;

  @Column({ type: 'boolean', default: false })
  isFeatured: boolean;

  @Column({ type: 'decimal', precision: 8, scale: 2, nullable: true })
  weight?: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  weightUnit?: string;

  @Column({ type: 'jsonb', nullable: true })
  dimensions?: string;

  @Column({ type: 'date', nullable: true })
  expiryDate?: Date;

  @Column({ type: 'varchar', length: 100, nullable: true })
  batchNumber?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  serialNumber?: string;

  @Column({ type: 'jsonb', default: [] })
  images: string[];

  @Column({ type: 'jsonb', default: [] })
  tags: string[];

  @Column({ type: 'jsonb', default: {} })
  attributes: Record<string, any>;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @Column({ type: 'uuid', nullable: true })
  updatedBy?: string;

  @OneToMany('ProductVariant', (variant: any) => variant.product)
  variants: any[];

  @OneToMany('ProductBundle', (bundle: any) => bundle.product)
  bundles: any[];

  @OneToMany('StockTransaction', (tx: any) => tx.product)
  stockTransactions: any[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}

/**
 * Product variant for products with multiple options (size, color, etc.)
 */
@Entity('product_variants')
@Index('idx_variants_product', ['productId'])
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  productId: string;

  @ManyToOne('Product', (product: any) => product.variants, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productId' })
  product: any;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  sku?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  barcode?: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  costPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  sellingPrice: number;

  @Column({ type: 'int', default: 0 })
  stockQty: number;

  @Column({ type: 'jsonb', default: {} })
  attributes: Record<string, any>;
}

/**
 * Product bundle - group of products sold together
 */
@Entity('product_bundles')
@Index('idx_bundles_product', ['productId'])
export class ProductBundle {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  productId: string;

  @ManyToOne('Product', (product: any) => product.bundles, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productId' })
  product: any;

  @Column({ type: 'uuid' })
  bundleProductId: string;

  @Column({ type: 'int', default: 1 })
  quantity: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0 })
  discount: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  name?: string;
}
