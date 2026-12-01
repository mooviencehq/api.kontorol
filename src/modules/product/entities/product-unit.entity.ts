import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';

/**
 * Unit of measurement - for product quantities
 * Examples: pieces, kg, litre, meter, box, etc.
 */
@Entity('product_units')
@Index('idx_units_tenant', ['tenantId'])
@Index('idx_units_abbreviation', ['abbreviation', 'tenantId'], { unique: true })
export class ProductUnit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  tenantId: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  @Index()
  abbreviation: string;

  @Column({ type: 'varchar', length: 50 })
  type: 'weight' | 'volume' | 'length' | 'area' | 'pieces' | 'custom';

  @Column({ type: 'decimal', precision: 10, scale: 4, nullable: true })
  conversionFactor?: number;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  baseUnitId?: string;

  @OneToMany('Product', (product: any) => product.unitId)
  products?: any[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
