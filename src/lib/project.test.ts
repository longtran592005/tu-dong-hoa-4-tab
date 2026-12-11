import { describe, expect, it } from 'vitest';
import {
  cloneProject,
  describeErrors,
  parseProjectJson,
  serializeProject,
  validateProject,
} from './project';
import { SAMPLE_PUMP } from '../data/samples';
import { SCHEMA_VERSION } from '../types';

describe('Lưu và nhập/xuất JSON', () => {
  it('xuất file có meta, phiên bản và lưu ý an toàn', () => {
    const text = serializeProject(SAMPLE_PUMP);
    const parsed = JSON.parse(text) as {
      meta: { format: string; schemaVersion: number; disclaimer: string };
      project: { name: string };
    };
    expect(parsed.meta.format).toBe('tu-dong-hoa-4-tab');
    expect(parsed.meta.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.meta.disclaimer).toContain('Bản nháp để học');
    expect(parsed.project.name).toBe(SAMPLE_PUMP.name);
  });

  it('nhập lại file đã xuất thì giữ nguyên dữ liệu', () => {
    const text = serializeProject(SAMPLE_PUMP);
    const result = parseProjectJson(text);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.project.name).toBe(SAMPLE_PUMP.name);
      expect(result.project.devices).toHaveLength(SAMPLE_PUMP.devices.length);
      expect(result.project.rules).toHaveLength(SAMPLE_PUMP.rules.length);
    }
  });

  it('nhận cả file Project thuần không có lớp bọc meta', () => {
    const result = parseProjectJson(JSON.stringify(SAMPLE_PUMP));
    expect(result.ok).toBe(true);
  });

  it('trả lỗi rõ ràng khi JSON hỏng, không ném exception', () => {
    const result = parseProjectJson('{ khong phai json');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toBe('JSON');
      expect(result.errors[0].message).toContain('không phải JSON');
    }
  });

  it('trả lỗi khi sai phiên bản dữ liệu', () => {
    const bad = { ...cloneProject(SAMPLE_PUMP), schemaVersion: 99 };
    const result = parseProjectJson(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.path === 'schemaVersion')).toBe(true);
    }
  });

  it('trả lỗi khi tag thiết bị trùng (không phân biệt hoa thường)', () => {
    const bad = cloneProject(SAMPLE_PUMP);
    bad.devices.push({ ...bad.devices[0], id: 'dup-device', tag: 'ls_low' });
    const result = parseProjectJson(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.message.includes('Tag bị trùng'))).toBe(
        true,
      );
    }
  });

  it('trả lỗi khi luật ra lệnh cho thiết bị đầu vào', () => {
    const bad = cloneProject(SAMPLE_PUMP);
    bad.rules[0].action.tag = 'LS_LOW';
    const result = parseProjectJson(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(
        result.errors.some((error) => error.message.includes('Chỉ được ra lệnh')),
      ).toBe(true);
    }
  });

  it('trả lỗi khi giá trị hành động sai kiểu với DO', () => {
    const bad = cloneProject(SAMPLE_PUMP);
    bad.rules[0].action.value = 1;
    const result = parseProjectJson(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(
        result.errors.some((error) => error.message.includes('giá trị phải là true/false')),
      ).toBe(true);
    }
  });

  it('mô tả lỗi có giới hạn số dòng để không làm trắng giao diện', () => {
    const errors = Array.from({ length: 20 }, (_, i) => ({
      path: `devices[${i}]`,
      message: 'Lỗi thử.',
    }));
    const text = describeErrors(errors);
    expect(text.split('\n')).toHaveLength(12);
  });

  it('validateProject chấp nhận dự án mẫu', () => {
    expect(validateProject(SAMPLE_PUMP).ok).toBe(true);
  });
});
