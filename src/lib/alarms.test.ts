import { describe, expect, it } from 'vitest';
import {
  alarmCsv,
  alarmPriority,
  buildAlarms,
  defaultAlarm,
  PRIORITY_MATRIX,
  reactionBandIndex,
  SEVERITY_ORDER,
  summarizeAlarms,
} from './alarms';
import { DISCLAIMER } from '../types';
import { alarmConfig, sensorAI, sensorDI } from '../test/fixtures';

describe('Tab 4 – ma trận ưu tiên', () => {
  it('ma trận đúng cấu hình hậu quả × thời gian phản ứng', () => {
    expect(PRIORITY_MATRIX).toEqual({
      critical: [1, 1, 1, 2],
      high: [1, 1, 2, 2],
      medium: [2, 2, 3, 3],
      low: [3, 3, 4, 4],
    });
  });

  it('phân dải thời gian phản ứng đúng các mốc', () => {
    expect(reactionBandIndex(0)).toBe(0);
    expect(reactionBandIndex(2)).toBe(0);
    expect(reactionBandIndex(2.1)).toBe(1);
    expect(reactionBandIndex(10)).toBe(1);
    expect(reactionBandIndex(10.1)).toBe(2);
    expect(reactionBandIndex(60)).toBe(2);
    expect(reactionBandIndex(60.1)).toBe(3);
  });

  it('tra đúng mức cho từng ô của ma trận', () => {
    const reactionSamples = [1, 5, 30, 120];
    for (const severity of SEVERITY_ORDER) {
      reactionSamples.forEach((reactionSec, bandIndex) => {
        expect(alarmPriority(severity, reactionSec)).toBe(
          PRIORITY_MATRIX[severity][bandIndex],
        );
      });
    }
  });

  it('cảnh báo khí nguy hiểm nhanh là mức 1', () => {
    expect(alarmPriority('critical', 2)).toBe(1);
  });
});

describe('Tab 4 – sinh cảnh báo từ thiết bị', () => {
  it('sinh cảnh báo mặc định cho cảm biến và dừng khẩn, bỏ qua động cơ', () => {
    const estopDevice = sensorDI('ESTOP', 'level');
    estopDevice.type = 'estop';
    const gas = sensorAI('GAS', 'gas', { min: 0, max: 100, unit: 'ppm' });
    const motor = sensorDI('MOTOR', 'level');
    motor.type = 'motor';
    const rows = buildAlarms([gas, estopDevice, motor]);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.device.tag === 'ESTOP')?.priority).toBe(1);
    expect(rows.find((row) => row.device.tag === 'GAS')?.priority).toBe(1);
  });

  it('cấu hình tay được giữ nguyên thay vì dùng mặc định', () => {
    const device = sensorDI('LEVEL_HIGH', 'level');
    device.alarm = alarmConfig({
      enabled: false,
      consequence: 'low',
      reactionSec: 120,
    });
    const rows = buildAlarms([device]);
    expect(rows[0].isDefault).toBe(false);
    expect(rows[0].priority).toBe(4);
    expect(rows[0].config.enabled).toBe(false);
  });

  it('defaultAlarm không sinh cho động cơ/van/đèn', () => {
    const motor = sensorDI('MOTOR');
    motor.type = 'motor';
    expect(defaultAlarm(motor)).toBeNull();
  });
});

function manyAlarms(criticalCount: number, lowCount: number) {
  const devices = [];
  for (let i = 0; i < criticalCount; i += 1) {
    const device = sensorDI(`CRIT_${i}`, 'gas');
    device.alarm = alarmConfig({ consequence: 'critical', reactionSec: 1 });
    devices.push(device);
  }
  for (let i = 0; i < lowCount; i += 1) {
    const device = sensorDI(`LOW_${i}`, 'presence');
    device.alarm = alarmConfig({ consequence: 'low', reactionSec: 120 });
    devices.push(device);
  }
  return buildAlarms(devices);
}

describe('Tab 4 – cảnh báo quá nhiều mức cao nhất', () => {
  it('cảnh báo khi mức 1 chiếm trên 20%', () => {
    const summary = summarizeAlarms(manyAlarms(3, 7));
    expect(summary.enabled).toBe(10);
    expect(summary.highCount).toBe(3);
    expect(summary.warning).toBe(true);
  });

  it('cảnh báo khi có hơn 5 cảnh báo mức 1', () => {
    const summary = summarizeAlarms(manyAlarms(6, 0));
    expect(summary.warning).toBe(true);
  });

  it('không cảnh báo khi tỷ lệ thấp và số lượng nhỏ', () => {
    const summary = summarizeAlarms(manyAlarms(1, 9));
    expect(summary.warning).toBe(false);
  });

  it('cảnh báo bị tắt không được tính', () => {
    const rows = manyAlarms(3, 7);
    rows[0].config = { ...rows[0].config, enabled: false };
    const summary = summarizeAlarms(rows);
    expect(summary.enabled).toBe(9);
    expect(summary.highCount).toBe(2);
  });
});

describe('Tab 4 – xuất CSV', () => {
  it('CSV có lưu ý an toàn và chỉ chứa cảnh báo đang bật', () => {
    const enabled = sensorDI('LEVEL_HIGH', 'level');
    enabled.alarm = alarmConfig({ enabled: true, consequence: 'high' });
    const disabled = sensorDI('LEVEL_LOW', 'level');
    disabled.alarm = alarmConfig({ enabled: false, consequence: 'low' });
    const csv = alarmCsv(buildAlarms([enabled, disabled]));
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(DISCLAIMER);
    expect(csv).toContain('LEVEL_HIGH');
    expect(csv).not.toContain('LEVEL_LOW');
  });

  it('CSV chứa đủ trường ưu tiên, hậu quả và thao tác', () => {
    const device = sensorDI('LEVEL_HIGH', 'level');
    device.alarm = alarmConfig({
      consequence: 'high',
      reactionSec: 5,
      consequenceText: 'Tràn bồn.',
      action: 'Đóng van.',
    });
    const csv = alarmCsv(buildAlarms([device]));
    expect(csv).toContain('muc_uu_tien');
    expect(csv).toContain('Tràn bồn.');
    expect(csv).toContain('Đóng van.');
    expect(csv).toContain('5');
  });
});
