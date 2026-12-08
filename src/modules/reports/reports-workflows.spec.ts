import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ReportsService } from './reports.service';

const service = Object.create(ReportsService.prototype) as any;

test('date-only comparison periods include the complete final day', () => {
  const range = service.validatedRange('2026-04-01', '2026-04-30', 'periodA');
  assert.equal(range.from.toISOString(), '2026-04-01T00:00:00.000Z');
  assert.equal(range.to.toISOString(), '2026-04-30T23:59:59.999Z');
});

test('report schedules reject invalid recurrence and clock configuration', () => {
  assert.doesNotThrow(() => service.validateSchedule({
    recurrence: 'weekly',
    timezone: 'Africa/Lagos',
    localTime: '09:30',
    dayOfWeek: 1,
  }));
  assert.throws(
    () => service.validateSchedule({
      recurrence: 'weekly',
      timezone: 'Not/A_Timezone',
      localTime: '25:30',
      dayOfWeek: 1,
    }),
    (error: any) => error.getStatus() === 400,
  );
});
