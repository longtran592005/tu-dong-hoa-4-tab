import { describe, expect, it } from 'vitest';
import {
  SAMPLE_CONVEYOR,
  SAMPLE_FAN,
  SAMPLE_PROJECTS,
  SAMPLE_PUMP,
} from './samples';
import type { Measurement } from '../types';
import { validateProject } from '../lib/project';
import { allocateSignals, assertUniqueAddresses } from '../lib/signals';
import { generateST } from '../lib/stcodegen';
import { evaluateSelector } from './selectorRules';
import { buildAlarms, alarmCsv, summarizeAlarms } from '../lib/alarms';
import { initSim, resetEstop, setSimInput, simScan } from '../lib/sim';
import { analyzeProject } from '../lib/lint';

const MEASUREMENTS: Measurement[] = [
  'level',
  'temperature',
  'pressure',
  'presence',
  'gas',
];

describe('Ba dự án mẫu – dữ liệu hợp lệ', () => {
  it('có đúng 3 mẫu và mọi mẫu đều qua kiểm tra dữ liệu', () => {
    expect(SAMPLE_PROJECTS).toHaveLength(3);
    for (const project of SAMPLE_PROJECTS) {
      const result = validateProject(project);
      expect(result.ok, project.name).toBe(true);
    }
  });
});

describe('Ba dự án mẫu – Tab 1 chọn thiết bị', () => {
  it.each(SAMPLE_PROJECTS.map((project) => [project.name, project] as const))(
    '%s trả về phương án cho mọi đại lượng',
    (_name, project) => {
      for (const measurement of MEASUREMENTS) {
        const result = evaluateSelector(project.environment, measurement);
        expect(result.blocked).toBe(false);
        expect(result.selected.length).toBeGreaterThanOrEqual(2);
        expect(result.ip.code).toMatch(/^IP\d{2}$/);
        expect(result.material.label.length).toBeGreaterThan(0);
      }
    },
  );
});

describe('Ba dự án mẫu – Tab 2 máy ảo', () => {
  it.each(SAMPLE_PROJECTS.map((project) => [project.name, project] as const))(
    '%s có bảng tín hiệu duy nhất và code ST từ cùng mô hình',
    (_name, project) => {
      const rows = allocateSignals(project.devices);
      expect(assertUniqueAddresses(rows)).toEqual([]);
      const st = generateST(project);
      expect(st).toContain('PROGRAM Main');
      expect(st).toContain(project.name);
      expect(st).toContain('Bản nháp để học và demo');
      for (const device of project.devices) {
        expect(st).toContain(device.tag);
      }
      for (const rule of project.rules.filter((item) => item.enabled)) {
        expect(st).toContain(rule.name);
      }
    },
  );

  it.each(SAMPLE_PROJECTS.map((project) => [project.name, project] as const))(
    '%s chạy được và dừng khẩn đưa mọi đầu ra về an toàn',
    (_name, project) => {
      let state = initSim(project);
      state = simScan(project, state);
      expect(state.scan).toBe(1);

      const estopDevice = project.devices.find((device) => device.type === 'estop');
      expect(estopDevice, 'mẫu phải có dừng khẩn').toBeDefined();
      state = setSimInput(project, state, estopDevice!.tag, { on: true });
      expect(state.estopLatched).toBe(true);

      for (const device of project.devices) {
        if (device.signal === 'DO') {
          expect(state.outputs[device.tag], device.tag).toBe(device.safeState);
        }
        if (device.signal === 'AO') {
          expect(state.outputs[device.tag], device.tag).toBe(device.safeValue);
        }
      }

      state = setSimInput(project, state, estopDevice!.tag, { on: false });
      expect(state.estopLatched).toBe(true);
      state = resetEstop(project, state);
      expect(state.estopLatched).toBe(false);
    },
  );
});

describe('Ba dự án mẫu – Tab 3 kiểm lỗi', () => {
  it.each(SAMPLE_PROJECTS.map((project) => [project.name, project] as const))(
    '%s phân tích xong và không thiếu cấu hình an toàn',
    (_name, project) => {
      const result = analyzeProject(project);
      expect(result.stats.statesVisited).toBeGreaterThan(0);
      expect(result.stats.stableStates).toBeGreaterThan(0);
      const kinds = result.findings.map((finding) => finding.kind);
      expect(kinds).not.toContain('estop-missing');
      expect(kinds).not.toContain('estop-unsafe');
      expect(kinds).not.toContain('state-limit');
    },
  );
});

describe('Ba dự án mẫu – Tab 4 cảnh báo', () => {
  it.each(SAMPLE_PROJECTS.map((project) => [project.name, project] as const))(
    '%s sinh được danh sách cảnh báo và CSV hợp lệ',
    (_name, project) => {
      const rows = buildAlarms(project.devices);
      expect(rows.length).toBeGreaterThan(0);
      const summary = summarizeAlarms(rows);
      expect(summary.enabled).toBeGreaterThan(0);
      const csv = alarmCsv(rows);
      expect(csv).toContain('Bản nháp để học và demo');
      for (const row of rows.filter((item) => item.config.enabled)) {
        expect(csv).toContain(row.device.tag);
        expect(row.priority).toBeGreaterThanOrEqual(1);
        expect(row.priority).toBeLessThanOrEqual(4);
      }
      for (const device of project.devices) {
        if (device.type === 'sensor' || device.type === 'estop') {
          expect(rows.some((row) => row.device.id === device.id)).toBe(true);
        }
      }
    },
  );
});

describe('Ba dự án mẫu – cấu hình riêng', () => {
  it('mẫu bơm có phao cao/thấp và luật xử lý cả hai cùng bật', () => {
    expect(SAMPLE_PUMP.devices.some((device) => device.tag === 'LS_LOW')).toBe(true);
    expect(SAMPLE_PUMP.devices.some((device) => device.tag === 'LS_HIGH')).toBe(true);
    expect(
      SAMPLE_PUMP.rules.some((rule) => rule.name.includes('Hai phao cùng báo')),
    ).toBe(true);
  });

  it('mẫu băng tải có nút dừng khẩn và xi lanh', () => {
    expect(SAMPLE_CONVEYOR.devices.some((device) => device.tag === 'PUSHER_1')).toBe(true);
    expect(SAMPLE_CONVEYOR.devices.some((device) => device.type === 'estop')).toBe(true);
  });

  it('mẫu quạt có cảm biến khí và hai quạt', () => {
    expect(SAMPLE_FAN.devices.some((device) => device.tag === 'GAS_PPM')).toBe(true);
    expect(SAMPLE_FAN.devices.filter((device) => device.tag.startsWith('FAN_'))).toHaveLength(2);
  });
});
