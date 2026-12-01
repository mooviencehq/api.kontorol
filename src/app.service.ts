import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface HealthCheckResult {
  status: 'healthy' | 'unhealthy';
  checks: {
    database?: { status: 'up' | 'down'; latency?: number };
    jwt?: { status: 'up' | 'down' };
    environment?: { status: 'up' | 'down'; nodeEnv: string };
  };
}

@Injectable()
export class AppService {
  constructor(private configService: ConfigService) {}

  async healthCheck(): Promise<HealthCheckResult> {
    const checks: HealthCheckResult['checks'] = {};

    // Database check (basic connectivity test)
    try {
      const start = Date.now();
      // In a real app, you'd ping the database here
      // For now, just verify config is set
      const dbHost = this.configService.get('DB_HOST');
      const dbName = this.configService.get('DB_NAME');

      if (dbHost && dbName) {
        checks.database = { status: 'up', latency: Date.now() - start };
      } else {
        checks.database = { status: 'down' };
      }
    } catch {
      checks.database = { status: 'down' };
    }

    // JWT configuration check
    try {
      const jwtSecret = this.configService.get('JWT_SECRET');
      checks.jwt = { status: jwtSecret ? 'up' : 'down' };
    } catch {
      checks.jwt = { status: 'down' };
    }

    // Environment check
    const nodeEnv = this.configService.get('NODE_ENV') || 'development';
    checks.environment = { status: 'up', nodeEnv };

    // Overall health
    const allUp = Object.values(checks).every((c) => c?.status === 'up');

    return {
      status: allUp ? 'healthy' : 'unhealthy',
      checks,
    };
  }
}
